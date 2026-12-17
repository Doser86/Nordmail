// Electron-skall for ViddeMail.
// Grensesnittet lastes fra en egen app://-protokoll, og vinduet kjører isolert (ingen Node-tilgang i grensesnittet).
// All kontakt med e-postservere skjer her i hovedprosessen, via backend/-modulene.
const { tl } = require('./i18n.cjs');
const { app, BrowserWindow, protocol, net, shell, Menu, clipboard, ipcMain, dialog, Notification, Tray, nativeImage } = require('electron');
const { settOppMeny } = require('./meny.cjs');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');

// Programmet het Nordmail før 0.9.0. Finnes data fra da, kjører appen videre under det gamle interne navnet:
// samme datamappe (database, kontoer) og samme nøkkel i systemets nøkkelring, så ingen passord eller
// innloggingsnøkler må legges inn på nytt. Må skje før noe annet bruker app.getPath('userData').
{
  const gammel = path.join(app.getPath('appData'), 'Nordmail');
  if (fs.existsSync(path.join(gammel, 'nordmail.db'))) { app.setName('Nordmail'); app.setPath('userData', gammel); }
}

const DIST = path.join(__dirname, '..', 'dist');
const DEV_URL = process.env.NORDMAIL_DEV_URL; // f.eks. http://localhost:5173 under utvikling
const ATT_DIR = path.join(app.getPath('temp'), 'nordmail-vedlegg');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// Bare én ViddeMail om gangen; mailto:-lenker sendes til vinduet som allerede er åpent
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
let tray = null;
let backend = null;
let quitting = false;

function send(type, payload = {}) {
  if (win && !win.isDestroyed()) win.webContents.send('nm:event', { type, ...payload });
}

function mailtoFromArgs(argv) {
  const m = argv.find((a) => /^mailto:/i.test(a));
  if (!m) return null;
  const u = new URL(m);
  return { to: decodeURIComponent(u.pathname), subject: u.searchParams.get('subject') || '', body: u.searchParams.get('body') || '', cc: u.searchParams.get('cc') || '' };
}

function createWindow() {
  win = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1000,
    minHeight: 600,
    title: 'ViddeMail',
    backgroundColor: '#161925',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      plugins: true, // PDF-visning i forhåndsvisningen
      spellcheck: true,
    },
  });

  // Lenker åpnes i nettleseren, aldri inne i appen.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://') && !(DEV_URL && url.startsWith(DEV_URL))) {
      e.preventDefault();
      if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    }
  });

  try { win.webContents.session.setSpellCheckerLanguages(['nb', 'en-US']); } catch { /* ordbok ikke tilgjengelig */ }

  // Innebygd tekstmeny for tekstfelt og markert tekst. Appens egne menyer håndteres i grensesnittet.
  win.webContents.on('context-menu', (_e, p) => {
    const items = [];
    if (p.misspelledWord) {
      for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      if (!p.dictionarySuggestions.length) items.push({ label: tl('Ingen forslag'), enabled: false });
      items.push({ label: tl('Legg til i ordlisten'), click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
      items.push({ type: 'separator' });
    }
    if (p.linkURL && /^https?:|^mailto:/.test(p.linkURL)) {
      items.push({ label: tl('Åpne lenke i nettleseren'), click: () => shell.openExternal(p.linkURL) });
      items.push({ label: tl('Kopier lenkeadresse'), click: () => clipboard.writeText(p.linkURL.replace(/^mailto:/, '')) });
      items.push({ type: 'separator' });
    }
    if (p.isEditable) {
      items.push(
        { label: tl('Angre'), role: 'undo', enabled: p.editFlags.canUndo },
        { label: tl('Gjør om'), role: 'redo', enabled: p.editFlags.canRedo },
        { type: 'separator' },
        { label: tl('Klipp ut'), role: 'cut', enabled: p.editFlags.canCut },
        { label: tl('Kopier'), role: 'copy', enabled: p.editFlags.canCopy },
        { label: tl('Lim inn'), role: 'paste', enabled: p.editFlags.canPaste },
        { label: tl('Lim inn som ren tekst'), role: 'pasteAndMatchStyle', enabled: p.editFlags.canPaste },
        { type: 'separator' },
        { label: tl('Merk alt'), role: 'selectAll' },
      );
    } else if (p.selectionText && p.selectionText.trim()) {
      items.push({ label: tl('Kopier'), role: 'copy' }, { label: tl('Merk alt'), role: 'selectAll' });
    }
    while (items.length && items[items.length - 1].type === 'separator') items.pop();
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });

  win.on('close', (e) => {
    if (!quitting && tray && backend?.db.setting('minimizeToTray')) { e.preventDefault(); win.hide(); }
  });

  win.loadURL(DEV_URL || 'app://nordmail/index.html');
}

// Ytelsesmåling (kun når NORDMAIL_PERF=1): blokkering av hovedprosessen og tid per IPC-kall
const PERF = process.env.NORDMAIL_PERF === '1';
const perfLog = (m) => { try { require('fs').appendFileSync(process.env.NORDMAIL_PERF_LOG || '/tmp/nordmail-perf.log', `${Date.now()} ${m}\n`); } catch { /* */ } };
if (PERF) {
  const { monitorEventLoopDelay } = require('node:perf_hooks');
  const h = monitorEventLoopDelay({ resolution: 10 }); h.enable();
  setInterval(() => { perfLog(`loop max ${(h.max / 1e6).toFixed(0)}ms p99 ${(h.percentile(99) / 1e6).toFixed(0)}ms`); h.reset(); }, 1000).unref();
}

function setupTray() {
  try {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 22, height: 22 });
    tray = new Tray(icon);
    tray.setToolTip('ViddeMail');
    trayMenu();
    tray.on('click', () => { if (win?.isVisible()) win.focus(); else win?.show(); });
  } catch { tray = null; }
}

function trayMenu() {
  if (!tray) return;
  {
    const menu = Menu.buildFromTemplate([
      { label: tl('Åpne ViddeMail'), click: () => { win?.show(); win?.focus(); } },
      { label: tl('Skriv ny e-post'), click: () => { win?.show(); win?.focus(); send('compose', {}); } },
      { label: tl('Synkroniser nå'), click: () => syncAll() },
      { type: 'separator' },
      { label: tl('Avslutt'), click: () => { quitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(menu);
  }
}

// ---------- Motor ----------
function loadBackend() {
  const db = require('./backend/db.cjs');
  db.open(app.getPath('userData'));
  const mail = require('./backend/mail.cjs');
  const accounts = require('./backend/accounts.cjs');
  const rules = require('./backend/rules.cjs');
  const archive = require('./backend/archive.cjs');
  const dav = require('./backend/dav.cjs');
  const oauth = require('./backend/oauth.cjs');
  const secrets = require('./backend/secrets.cjs');
  const calendar = require('./backend/calendar.cjs');
  backend = { db, mail, accounts, rules, archive, dav, oauth, secrets, calendar };

  mail.onEvent(async (type, p) => {
    send(type, p);
    if (type === 'sync' && p.state === 'done' && p.newInInbox) {
      // nye meldinger: kjør regler og varsle
      const rows = db.get().prepare(`SELECT id, subject, from_name, from_email FROM messages WHERE folder_id IN (SELECT id FROM folders WHERE account_id = ? AND role = 'inbox') ORDER BY rowid DESC LIMIT ?`).all(p.accountId, p.newInInbox);
      if (!rows.length) return;
      try { if (await rules.apply(rows.map((r) => r.id))) send('messages', { accountId: p.accountId }); } catch { /* */ }
      const first = initialSyncDone.has(p.accountId);
      initialSyncDone.add(p.accountId);
      if (!first || db.setting('notifications') === false) return;
      const still = rows.filter((r) => db.get().prepare("SELECT 1 FROM messages m JOIN folders f ON f.id = m.folder_id WHERE m.id = ? AND f.role = 'inbox' AND m.unread = 1").get(r.id));
      if (!still.length || !Notification.isSupported()) return;
      const n = new Notification({
        title: still.length === 1 ? (still[0].from_name || still[0].from_email) : tl('{0} nye e-poster', still.length),
        body: still.length === 1 ? still[0].subject : still.slice(0, 3).map((r) => `${r.from_name || r.from_email}: ${r.subject}`).join('\n'),
        icon: path.join(__dirname, 'icon.png'),
      });
      n.on('click', () => { win?.show(); win?.focus(); if (still.length === 1) send('open-message', { id: still[0].id }); });
      n.show();
    }
  });
  return backend;
}

const initialSyncDone = new Set();
// Kalender hentes automatisk for alle kontoer (Microsoft via Graph, andre via CalDAV hvis den finnes)
const ctSynced = new Map();
function syncContacts(accountId, force = true) {
  if (!force && Date.now() - (ctSynced.get(accountId) || 0) < 10 * 60000) return Promise.resolve();
  ctSynced.set(accountId, Date.now());
  return require('./backend/contacts.cjs').sync(accountId).then(() => send('contacts')).catch(() => {});
}
const calSynced = new Map();
function syncCalendar(accountId, force = true) {
  // den faste synken hvert 3. minutt henter kalenderen høyst hvert 10. minutt
  if (!force && Date.now() - (calSynced.get(accountId) || 0) < 10 * 60000) return Promise.resolve();
  calSynced.set(accountId, Date.now());
  return backend.calendar.sync(accountId).then((r) => send('calendar', { accountId, ...r }))
    .catch((e) => send('calendar', { accountId, status: 'error', error: backend.mail.friendlyError(e) }));
}
async function syncAll() {
  if (!backend) return;
  for (const a of backend.accounts.list()) {
    backend.mail.syncAccount(a.id).then(() => backend.mail.watch(a.id)).catch(() => {});
    syncCalendar(a.id, false);
    syncContacts(a.id, false);
  }
}

// ---------- Oversetting mellom database og grensesnitt ----------
const J = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
function msgDTO(r) {
  return {
    id: r.id, accountId: r.account_id, folderId: r.folder_id, messageId: r.message_id,
    from: { name: r.from_name || r.from_email || '', email: r.from_email || '' },
    to: J(r.to_json, []), cc: J(r.cc_json, []), bcc: J(r.bcc_json, []), replyTo: J(r.reply_to_json, []),
    subject: r.subject || '(uten emne)', preview: r.preview || '', date: r.date, unread: !!r.unread, flagged: !!r.flagged, answered: !!r.answered,
    flagDue: r.flag_due, pinned: !!r.pinned, snoozedUntil: r.snoozed_until, categories: J(r.categories, []),
    attachments: J(r.att_json, []).map((a) => ({ name: a.name, size: a.size, type: a.type, index: a.index })),
    hasBody: !!r.has_body, listUnsubscribe: r.list_unsubscribe || null,
  };
}
const LIST_COLS = 'id, account_id, folder_id, message_id, from_name, from_email, to_json, cc_json, bcc_json, reply_to_json, subject, preview, date, unread, flagged, answered, flag_due, pinned, snoozed_until, categories, att_json, has_body, list_unsubscribe';

function writeTempAttachment(a) {
  fs.mkdirSync(ATT_DIR, { recursive: true });
  const token = crypto.randomBytes(12).toString('hex');
  const dir = path.join(ATT_DIR, token);
  fs.mkdirSync(dir);
  const name = (a.name || 'vedlegg').replace(/[\\/]/g, '_');
  const file = path.join(dir, name);
  fs.writeFileSync(file, a.content);
  return { file, url: `app://nordmail/__att/${token}/${encodeURIComponent(name)}`, name, type: a.type };
}

function registerIpc() {
  const h = (name, fn) => ipcMain.handle(`nm:${name}`, async (_e, ...args) => {
    const t0 = PERF ? performance.now() : 0;
    try { const data = await fn(...args); if (PERF) perfLog(`ipc ${name} ${(performance.now() - t0).toFixed(1)}ms ${Array.isArray(data) ? data.length + ' rader' : ''}`); return { ok: true, data }; }
    catch (e) { return { ok: false, error: backend?.mail.friendlyError(e) || String(e.message || e) }; }
  });
  const { db, mail, accounts, rules, archive, dav, oauth, secrets, calendar } = backend;

  h('app.info', () => ({ version: app.getVersion(), secureStorage: secrets.isSecure(), storageBackend: secrets.backend(), userData: app.getPath('userData'), mailto: app.isDefaultProtocolClient('mailto') }));
  h('app.setDefaultMail', (on) => (on ? app.setAsDefaultProtocolClient('mailto') : app.removeAsDefaultProtocolClient('mailto')));
  const updater = require('./updater.cjs');
  h('update.check', async (manual) => {
    const u = await updater.check();
    if (u && (manual || db.setting('update.skip') !== u.version)) return u;
    return null;
  });
  h('update.install', () => updater.install((p) => send('update-progress', { p })));
  h('update.skip', (v) => { db.setting('update.skip', v); return true; });
  h('settings.get', (k) => db.setting(k));
  h('settings.set', (k, v) => { db.setting(k, v); if (k === 'language') { require('./i18n.cjs').setLang(); trayMenu(); } return true; });

  h('accounts.list', () => accounts.list());
  h('accounts.discover', (email) => accounts.discover(email));
  h('accounts.test', (email, config, password) => mail.testConfig(email, config, password));
  h('accounts.add', async (p) => {
    const r = await accounts.add(p);
    if (r.ok) { mail.syncAccount(r.id).then(() => mail.watch(r.id)).catch(() => {}); syncCalendar(r.id); syncContacts(r.id); }
    return r;
  });
  h('accounts.update', (id, p) => accounts.update(id, p));
  h('accounts.reorder', (ids) => accounts.reorder(ids));
  h('accounts.remove', async (id) => { await accounts.remove(id); syncAll(); return true; });
  h('accounts.oauth', async (provider, email, existingId) => {
    const t = await oauth.signIn(provider, email);
    const addr = t.email || email;
    const config = provider === 'microsoft'
      ? { provider, auth: 'oauth', serverSavesSent: true, displayName: t.name || undefined, imap: { host: 'outlook.office365.com', port: 993, secure: true, user: addr }, smtp: { host: 'smtp.office365.com', port: 587, secure: false, starttls: true, user: addr } }
      : { provider, auth: 'oauth', serverSavesSent: true, imap: { host: 'imap.gmail.com', port: 993, secure: true, user: addr }, smtp: { host: 'smtp.gmail.com', port: 465, secure: true, user: addr } };
    if (existingId) {
      db.get().prepare('UPDATE accounts SET secret = ? WHERE id = ?').run(secrets.encrypt(t.refreshToken), existingId);
      oauth.forget(existingId); syncCalendar(existingId); syncContacts(existingId);
      return { ok: true, id: existingId };
    }
    const r = await accounts.add({ name: t.name || addr, email: addr, kind: provider === 'microsoft' ? (/@(outlook|hotmail|live|msn)\./i.test(addr) ? 'outlook' : 'microsoft365') : 'gmail', config, password: t.refreshToken, skipTest: true });
    if (r.ok) mail.syncAccount(r.id).then(() => mail.watch(r.id)).catch(() => {});
    return r;
  });
  h('calendar.connectMicrosoft', async (accountId) => {
    const acc = accounts.list().find((a) => a.id === accountId);
    if (!acc) throw new Error(tl('Kontoen finnes ikke'));
    const t = await oauth.signIn('microsoft', acc.email, { graphOnly: true });
    accounts.update(accountId, { config: { msGraph: secrets.encrypt(t.refreshToken).toString('base64') } });
    oauth.forget(accountId);
    await syncCalendar(accountId);
    return true;
  });
  h('oauth.ready', () => ({ microsoft: oauth.isConfigured('microsoft'), google: oauth.isConfigured('google') }));
  h('oauth.get', () => ({ microsoft: db.setting('oauth.microsoft') || {}, google: db.setting('oauth.google') || {} }));
  h('oauth.set', (provider, v) => { db.setting(`oauth.${provider}`, v); return true; });

  h('mail.folders', () => db.get().prepare('SELECT id, account_id AS accountId, path, name, role, parent_id AS parentId FROM folders ORDER BY account_id, path').all().map((f) => ({ ...f, parentId: f.parentId || undefined })));
  h('mail.messages', () => db.get().prepare(`SELECT ${LIST_COLS} FROM messages ORDER BY date DESC`).all().map(msgDTO));
  h('mail.message', (id) => { const r = db.get().prepare(`SELECT ${LIST_COLS} FROM messages WHERE id = ?`).get(id); return r ? msgDTO(r) : null; });
  h('mail.body', async (id, visBilder) => {
    const r = await mail.getBody(id);
    const invite = J(r.invite_json, null); if (invite) delete invite.raw;
    // Eksterne bilder: «beskyttet» (standard) viser dem fra lageret via proxyen, «spor» venter på «Vis bilder», «alltid» henter dem
    // rett fra avsenderen. Søppelpost viser dem aldri av seg selv.
    const valg = db.setting('eksterneBilder') || 'beskyttet';
    const soppel = db.get().prepare('SELECT role FROM folders WHERE id = ?').get(r.folder_id)?.role === 'junk';
    const modus = visBilder ? 'beskyttet' : soppel ? 'spor' : valg;
    const b = modus === 'alltid' ? { html: r.body_html || '', blokkert: 0 } : require('./backend/bilder.cjs').skrivOm(r.body_html || '', modus);
    return { html: b.html, text: r.body_text || '', message: msgDTO(r), invite, inviteResponse: r.invite_response || null, blokkert: b.blokkert, eksterne: modus === 'alltid' };
  });
  h('mail.respondInvite', async (id, response, comment) => { const r = await require('./backend/invites.cjs').respond(id, response, comment); send('calendar', {}); setTimeout(() => syncCalendar(db.get().prepare('SELECT account_id FROM messages WHERE id = ?').get(id)?.account_id), 1500); return r; });
  h('mail.sync', (accountId) => (accountId ? mail.syncAccount(accountId) : syncAll()));
  h('mail.setFlags', (ids, change) => mail.setFlags(ids, change));
  h('mail.setLocal', (ids, p) => mail.setLocal(ids, p));
  h('mail.move', (ids, folderId) => mail.move(ids, folderId));
  h('mail.remove', (ids) => mail.remove(ids));
  h('mail.emptyFolder', (folderId) => mail.emptyFolder(folderId));
  h('folder.create', (accountId, name, parentId) => mail.createFolder(accountId, name, parentId));
  h('folder.rename', (id, name) => mail.renameFolder(id, name));
  h('folder.delete', (id) => mail.deleteFolder(id));
  h('mail.send', (accountId, draft) => mail.send(accountId, draft));
  h('mail.saveDraft', (accountId, draft) => mail.saveDraft(accountId, draft));
  h('mail.search', (q) => {
    const terms = String(q).trim().split(/\s+/).filter(Boolean).map((t) => `"${t.replace(/"/g, '')}"*`);
    if (!terms.length) return [];
    return db.get().prepare('SELECT id FROM msg_fts WHERE msg_fts MATCH ? LIMIT 2000').all(terms.join(' ')).map((r) => r.id);
  });
  h('mail.attachment', async (id, index, mode) => {
    const a = await mail.getAttachment(id, index);
    if (mode === 'save') {
      const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), a.name) });
      if (r.canceled || !r.filePath) return null;
      fs.writeFileSync(r.filePath, a.content);
      return { saved: r.filePath };
    }
    const t = writeTempAttachment(a);
    if (mode === 'open') { await shell.openPath(t.file); return { opened: t.file }; }
    return t;
  });
  h('mail.saveAllAttachments', async (id) => {
    const r = await dialog.showOpenDialog(win, { title: tl('Velg mappe for vedleggene'), properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('downloads') });
    if (r.canceled || !r.filePaths[0]) return null;
    const row = db.get().prepare('SELECT att_json FROM messages WHERE id = ?').get(id);
    let n = 0;
    for (const a of J(row?.att_json, [])) {
      const x = await mail.getAttachment(id, a.index);
      fs.writeFileSync(path.join(r.filePaths[0], x.name.replace(/[\\/]/g, '_')), x.content);
      n++;
    }
    return { saved: n, dir: r.filePaths[0] };
  });
  h('mail.source', async (id) => (await mail.fetchSource(id)).toString('utf8'));
  h('mail.unsubscribe', async (id) => {
    const r = db.get().prepare('SELECT list_unsubscribe FROM messages WHERE id = ?').get(id);
    const links = (r?.list_unsubscribe || '').match(/<([^>]+)>/g)?.map((x) => x.slice(1, -1)) || [];
    const http = links.find((l) => /^https:/i.test(l));
    const mailto = links.find((l) => /^mailto:/i.test(l));
    if (http) { await shell.openExternal(http); return 'web'; }
    if (mailto) return { mailto };
    throw new Error(tl('Avsenderen har ikke lagt inn avmelding'));
  });
  h('trusted.list', () => db.get().prepare('SELECT email FROM trusted_senders').all().map((r) => r.email));
  h('trusted.add', (email) => { db.get().prepare('INSERT OR IGNORE INTO trusted_senders(email) VALUES(?)').run(String(email).toLowerCase()); return true; });

  h('signatures.list', () => db.get().prepare('SELECT * FROM signatures ORDER BY sort, name').all());
  h('signatures.save', (list) => db.tx((d) => { d.exec('DELETE FROM signatures'); list.forEach((s, i) => d.prepare('INSERT INTO signatures(id, name, html, sort) VALUES(?,?,?,?)').run(s.id, s.name, s.html, i)); return true; }));

  h('rules.list', () => rules.list());
  h('rules.save', (r) => rules.save(r));
  h('rules.remove', (id) => rules.remove(id));
  h('rules.run', async (folderId, ruleId) => { const n = await rules.runOnFolder(folderId, ruleId); send('messages', {}); return n; });

  const progress = (label) => (done, total) => send('progress', { label, done, total });
  h('archive.exportEml', async (ids) => {
    const r = await dialog.showOpenDialog(win, { title: tl('Velg mappe for .eml-filene'), properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') });
    if (r.canceled) return null;
    return { count: await archive.exportEml(ids, r.filePaths[0]), dir: r.filePaths[0] };
  });
  h('archive.exportMbox', async (folderId) => {
    const f = db.get().prepare('SELECT name FROM folders WHERE id = ?').get(folderId);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `${f?.name || 'mappe'}.mbox`), filters: [{ name: 'mbox', extensions: ['mbox'] }] });
    if (r.canceled || !r.filePath) return null;
    return { count: await archive.exportMbox(folderId, r.filePath, progress(tl('Eksporterer'))), file: r.filePath };
  });
  h('archive.exportAccount', async (accountId, passphrase) => {
    const a = db.get().prepare('SELECT email FROM accounts WHERE id = ?').get(accountId);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `${a?.email || 'konto'} ${new Date().toISOString().slice(0, 10)}.nordmail`), filters: [{ name: tl('ViddeMail-arkiv'), extensions: ['nordmail'] }] });
    if (r.canceled || !r.filePath) return null;
    return { ...(await archive.exportAccount(accountId, r.filePath, { passphrase }, progress(tl('Eksporterer konto')))), file: r.filePath };
  });
  h('archive.importFiles', async (folderId) => {
    const r = await dialog.showOpenDialog(win, { title: tl('Velg filer å importere'), properties: ['openFile', 'multiSelections'], filters: [{ name: 'E-post', extensions: ['eml', 'mbox', 'msg', 'mbx'] }, { name: tl('Alle filer'), extensions: ['*'] }] });
    if (r.canceled || !r.filePaths.length) return null;
    const p = progress(tl('Importerer'));
    const eml = r.filePaths.filter((f) => /\.eml$/i.test(f));
    const msg = r.filePaths.filter((f) => /\.msg$/i.test(f));
    const mbox = r.filePaths.filter((f) => !/\.(eml|msg)$/i.test(f));
    let imported = 0, failed = 0;
    const results = [];
    if (eml.length) results.push(await archive.importEml(eml, folderId, p));
    if (msg.length) results.push(await archive.importMsg(msg, folderId, p));
    for (const f of mbox) results.push(await archive.importMbox(f, folderId, p));
    for (const res of results) { imported += res.imported; failed += res.failed; }
    return { imported, failed };
  });
  h('archive.importPst', async (accountId) => {
    const r = await dialog.showOpenDialog(win, { title: tl('Velg Outlook-fil (.pst)'), properties: ['openFile'], filters: [{ name: tl('Outlook-datafil'), extensions: ['pst', 'ost'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return archive.importPst(r.filePaths[0], accountId, progress(tl('Importerer fra Outlook')));
  });
  h('archive.importAccount', async (accountId) => {
    const r = await dialog.showOpenDialog(win, { title: tl('Velg ViddeMail-arkiv'), properties: ['openFile'], filters: [{ name: tl('ViddeMail-arkiv'), extensions: ['nordmail', 'zip'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return archive.importAccount(r.filePaths[0], accountId, progress(tl('Importerer konto')));
  });

  h('dav.test', (url, user, password) => dav.testDav(url, user, password));
  h('dav.configure', async (accountId, cfg) => {
    const p = { dav: { url: cfg.url, user: cfg.user, ...(cfg.password ? { secret: secrets.encrypt(cfg.password).toString('base64') } : {}) } };
    accounts.update(accountId, { config: p });
    await calendar.sync(accountId); await dav.syncContacts(accountId);
    send('calendar', {}); send('contacts');
    return true;
  });
  h('dav.sync', async (accountId) => { await dav.syncCalendars(accountId); await dav.syncContacts(accountId); send('calendar'); send('contacts'); return true; });
  h('calendar.list', () => db.get().prepare(`SELECT c.id, c.account_id AS accountId, c.name, COALESCE(c.user_color, c.color) AS color, c.provider, c.can_edit AS canEdit,
    c.can_share AS canShare, c.is_default AS isDefault, c.visible, c.owner, c.meeting_providers AS meetingProviders FROM calendars c JOIN accounts a ON a.id = c.account_id ORDER BY a.sort, c.is_default DESC, c.name`).all()
    .map((c) => ({ ...c, canEdit: !!c.canEdit, canShare: c.provider === 'graph' && !!c.canShare, isDefault: !!c.isDefault, visible: c.visible !== 0, meetingProviders: J(c.meetingProviders, []) })));
  h('calendar.events', () => db.get().prepare('SELECT id, calendar_id AS calendarId, account_id AS accountId, title, start, end, all_day AS allDay, location, description, attendees, organizer, web_link AS webLink, join_url AS joinUrl, meeting_provider AS meetingProvider, my_response AS myResponse FROM events').all()
    .map((e) => ({ ...e, attendees: J(e.attendees, []) })));
  h('calendar.status', () => db.get().prepare('SELECT id, cal_status AS status FROM accounts').all());
  h('calendar.sync', async (accountId) => { if (accountId) await syncCalendar(accountId); else await Promise.all(accounts.list().map((a) => syncCalendar(a.id))); return true; });
  h('calendar.create', async (calendarId, e) => { const r = await calendar.createEvent(calendarId, e); send('calendar', {}); return r; });
  h('calendar.delete', async (id) => { await calendar.deleteEvent(id); send('calendar', {}); return true; });
  h('calendar.update', async (id, e) => { await calendar.updateEvent(id, e); send('calendar', {}); return true; });
  h('calendar.respond', async (id, response) => { await calendar.respondEvent(id, response); send('calendar', {}); return true; });
  h('calendar.setLocal', (id, p) => calendar.setLocal(id, p));
  h('calendar.shares', (id) => calendar.listShares(id));
  h('calendar.share', (id, email, role) => calendar.share(id, email, role));
  h('calendar.unshare', (id, permId) => calendar.unshare(id, permId));
  const contacts = require('./backend/contacts.cjs');
  const ctDone = (r) => { send('contacts'); return r; };
  h('contacts.list', () => contacts.list());
  h('contacts.create', async (accountId, c) => ctDone(await contacts.create(accountId, c)));
  h('contacts.update', async (id, c) => ctDone(await contacts.update(id, c)));
  h('contacts.delete', async (id) => ctDone(await contacts.remove(id)));
  h('contacts.sync', async () => { await Promise.all(accounts.list().map((a) => contacts.sync(a.id).catch(() => 0))); send('contacts'); return true; });
  h('groups.list', () => contacts.groups());
  h('groups.save', (g) => ctDone(contacts.saveGroup(g)));
  h('groups.remove', (id) => ctDone(contacts.removeGroup(id)));

  // Dra vedlegg ut av ViddeMail til skrivebordet eller filbehandleren
  ipcMain.on('nm:drag', (e, file) => {
    if (typeof file !== 'string' || !path.normalize(file).startsWith(ATT_DIR) || !fs.existsSync(file)) return;
    e.sender.startDrag({ file, icon: nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 48, height: 48 }) });
  });

  ipcMain.on('nm:unread', (_e, n) => {
    tray?.setToolTip(n ? tl('ViddeMail – {0} uleste', n) : 'ViddeMail');
    try { app.setBadgeCount(n); } catch { /* ikke støttet på alle skrivebord */ }
  });
}

app.whenReady().then(() => {
  setTimeout(() => require('./backend/bilder.cjs').rydd(), 60000);
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith('/__bilde/')) return require('./backend/bilder.cjs').svarPa(pathname);
    if (pathname.startsWith('/__att/')) {
      const file = path.normalize(path.join(ATT_DIR, decodeURIComponent(pathname.slice('/__att/'.length))));
      if (!file.startsWith(ATT_DIR)) return new Response(tl('Ikke tillatt'), { status: 403 });
      return net.fetch(pathToFileURL(file).toString());
    }
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    if (!file.startsWith(DIST)) return new Response(tl('Ikke tillatt'), { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // Ctrl+Q merker som lest og Ctrl+F videresender i ViddeMail, så Avslutt har ingen snarvei og Søk viser Ctrl+E
  settOppMeny({
    navn: 'ViddeMail', nettside: 'https://github.com/Doser86/ViddeMail', oppdater: require('./updater.cjs'),
    visOppdatering: (u) => send('update', u), avslutt: () => { quitting = true; app.quit(); }, avsluttTast: null, sokTast: 'CmdOrCtrl+E', bareVisTaster: true,
    fil: [{ id: 'ny', tekst: 'Ny e-post', tast: 'CmdOrCtrl+N' }, '-', { id: 'svar', tekst: 'Svar', tast: 'CmdOrCtrl+R' }, { id: 'svarAlle', tekst: 'Svar alle', tast: 'Shift+CmdOrCtrl+R' },
      { id: 'videresend', tekst: 'Videresend', tast: 'CmdOrCtrl+F' }, '-', { id: 'synk', tekst: 'Synkroniser alle kontoer', tast: 'F5' }, '-',
      { id: 'importer', tekst: 'Importer og eksporter e-post …' }, { id: 'innstillinger', tekst: 'Innstillinger', tast: 'CmdOrCtrl+,' }],
    vis: [{ id: 'epost', tekst: 'E-post' }, { id: 'kalender', tekst: 'Kalender' }, { id: 'kontakter', tekst: 'Kontakter' }],
    hjelp: [{ id: 'hurtigtaster', tekst: 'Hurtigtaster', tast: '?' }],
    ord: {
      'Ny e-post': { en: 'New email' }, Svar: { en: 'Reply' }, 'Svar alle': { en: 'Reply all' }, Videresend: { en: 'Forward' },
      'Synkroniser alle kontoer': { en: 'Sync all accounts' }, 'Importer og eksporter e-post …': { en: 'Import and export email …' }, Innstillinger: { en: 'Settings' },
      'E-post': { en: 'Mail' }, Kalender: { en: 'Calendar' }, Kontakter: { en: 'Contacts' }, Hurtigtaster: { en: 'Keyboard shortcuts' },
    },
  });
  try { loadBackend(); registerIpc(); } catch (e) { console.error(tl('Kunne ikke starte motoren:'), e); }
  createWindow();
  setupTray();
  win.webContents.once('did-finish-load', () => {
    const m = mailtoFromArgs(process.argv);
    if (m) send('compose', m);
    syncAll();
    // Ny versjon? Sjekkes litt etter oppstart og deretter hver 6. time
    const checkUpdate = () => require('./updater.cjs').check().then((u) => { if (u && backend?.db.setting('update.skip') !== u.version) send('update', u); }).catch(() => {});
    setTimeout(checkUpdate, 8000);
    setInterval(checkUpdate, 6 * 3600 * 1000);
  });
  setInterval(syncAll, 3 * 60 * 1000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  const m = mailtoFromArgs(argv);
  if (m) send('compose', m);
});

app.on('before-quit', () => { quitting = true; try { backend?.mail.closeAll(); } catch { /* */ } try { fs.rmSync(ATT_DIR, { recursive: true, force: true }); } catch { /* */ } });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
