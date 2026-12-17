// E-postmotoren: synk med IMAP-servere, lesing, flagg, flytting, sletting og sending via SMTP.
const { tl } = require('../i18n.cjs');
const { ImapFlow } = require('imapflow');
const nodemailer = require('nodemailer');
const MailComposer = require('nodemailer/lib/mail-composer');
const { simpleParser } = require('mailparser');
const db = require('./db.cjs');
const secrets = require('./secrets.cjs');

const FULL_BODY_COUNT = 300;      // så mange av de nyeste meldingene per mappe lastes ned helt ved første synk
const MAX_ENVELOPES = 5000;       // øvre grense for antall meldinger per mappe ved første synk
const MAX_BODY_SIZE = 4 * 1024 * 1024;

let emit = () => {};
function onEvent(fn) { emit = fn; }

// ---------- Hjelpere ----------
const ROLE_BY_USE = { '\\Inbox': 'inbox', '\\Sent': 'sent', '\\Drafts': 'drafts', '\\Trash': 'trash', '\\Junk': 'junk', '\\Archive': 'archive', '\\All': 'all' };
const ROLE_BY_NAME = [
  [/^inbox$/i, 'inbox'],
  [/^(sent|sent items|sent mail|sent messages|sendte elementer|sendt|sendte)$/i, 'sent'],
  [/^(drafts|draft|kladd|utkast)$/i, 'drafts'],
  [/^(trash|deleted items|deleted messages|bin|papirkurv|slettede elementer|slettet)$/i, 'trash'],
  [/^(junk|junk e-mail|junk email|spam|søppelpost|uønsket e-post)$/i, 'junk'],
  [/^(archive|archives|arkiv)$/i, 'archive'],
];
const ROLE_NAME = { inbox: 'Innboks', sent: 'Sendte elementer', drafts: 'Kladd', trash: 'Slettede elementer', junk: 'Søppelpost', archive: 'Arkiv', all: 'All e-post' };

function roleOf(box) {
  if (box.specialUse && ROLE_BY_USE[box.specialUse]) return ROLE_BY_USE[box.specialUse];
  const last = box.name || box.path.split(box.delimiter || '/').pop();
  for (const [re, role] of ROLE_BY_NAME) if (re.test(last) || re.test(box.path)) return role;
  return 'custom';
}

const people = (list) => (list || []).map((a) => ({ name: a.name || a.address || '', email: a.address || '' }));
const parsedPeople = (v) => (v ? (Array.isArray(v) ? v : [v]).flatMap((x) => x.value || []).map((a) => ({ name: a.name || a.address || '', email: a.address || '' })) : []);
const clip = (s, n) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const stripHtml = (h) => (h || '')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
  .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

function account(id) {
  const a = db.get().prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!a) throw new Error(tl('Kontoen finnes ikke'));
  return { ...a, config: JSON.parse(a.config) };
}

function authFor(acc, secret) {
  const c = acc.config;
  if (c.auth === 'oauth') return { user: c.imap.user || acc.email, accessToken: secret };
  return { user: c.imap.user || acc.email, pass: secret };
}

async function secretFor(acc) {
  if (acc.config.auth === 'oauth') {
    const oauth = require('./oauth.cjs');
    return oauth.accessToken(acc);
  }
  return secrets.decrypt(acc.secret);
}

function imapClient(acc, secret, { idle = false } = {}) {
  const c = acc.config.imap;
  return new ImapFlow({
    host: c.host, port: c.port, secure: !!c.secure,
    auth: authFor(acc, secret),
    logger: false,
    tls: { rejectUnauthorized: !c.allowInvalidCert },
    emitLogs: false,
    disableAutoIdle: !idle,
  });
}

// Én tilkobling per konto for vanlige operasjoner
const pool = new Map();
async function client(accountId) {
  let c = pool.get(accountId);
  if (c && c.usable) return c;
  const acc = account(accountId);
  c = imapClient(acc, await secretFor(acc));
  c.on('error', () => { pool.delete(accountId); });
  c.on('close', () => { pool.delete(accountId); });
  await c.connect();
  pool.set(accountId, c);
  return c;
}

async function closeAll() {
  for (const c of pool.values()) { try { await c.logout(); } catch { /* */ } }
  pool.clear();
  for (const w of watchers.values()) { try { await w.logout(); } catch { /* */ } }
  watchers.clear();
}

// ---------- Tolking av meldinger ----------
async function parseSource(source) {
  const p = await simpleParser(source, { skipTextToHtml: false });
  let html = p.html || p.textAsHtml || '';
  const atts = [];
  (p.attachments || []).forEach((a, i) => {
    const inline = a.contentId && a.related;
    if (inline && a.contentType?.startsWith('image/') && a.size < 3 * 1024 * 1024) {
      const cid = a.contentId.replace(/^<|>$/g, '');
      const uri = `data:${a.contentType};base64,${a.content.toString('base64')}`;
      html = html.split(`cid:${cid}`).join(uri);
    } else {
      atts.push({ index: i, name: a.filename || (/text\/calendar/i.test(a.contentType || '') ? 'invitasjon.ics' : `vedlegg-${i + 1}`), type: a.contentType || 'application/octet-stream', bytes: a.size || a.content?.length || 0 });
    }
  });
  const text = p.text || stripHtml(html);
  return { parsed: p, html, text, atts };
}

function sizeText(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} kB`;
  return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

function attsFromStructure(node, out = []) {
  if (!node) return out;
  if (node.childNodes) node.childNodes.forEach((n) => attsFromStructure(n, out));
  const disp = node.disposition;
  const name = node.dispositionParameters?.filename || node.parameters?.name;
  if ((disp === 'attachment' || (name && disp !== 'inline')) && name) out.push({ index: -1, name, type: node.type || 'application/octet-stream', bytes: node.size || 0 });
  return out;
}

// ---------- Synk ----------
const syncing = new Map();

async function syncAccount(accountId, opts = {}) {
  if (syncing.has(accountId)) return syncing.get(accountId);
  const job = (async () => {
    const d = db.get();
    emit('sync', { accountId, state: 'start' });
    try {
      let c = await client(accountId);
      const boxes = await c.list();
      const now = new Set();
      db.tx(() => {
        for (const b of boxes) {
          if (b.flags?.has('\\Noselect') || b.flags?.has('\\NonExistent')) continue;
          const id = `${accountId}:${b.path}`;
          now.add(id);
          const role = roleOf(b);
          const parentPath = b.parentPath || (b.delimiter && b.path.includes(b.delimiter) ? b.path.slice(0, b.path.lastIndexOf(b.delimiter)) : '');
          const parentId = parentPath ? `${accountId}:${parentPath}` : null;
          const name = ROLE_NAME[role] && role !== 'custom' ? ROLE_NAME[role] : b.name;
          d.prepare(`INSERT INTO folders(id, account_id, path, name, role, parent_id, delimiter) VALUES(?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name, role=excluded.role, parent_id=excluded.parent_id, delimiter=excluded.delimiter`)
            .run(id, accountId, b.path, name, role, parentId, b.delimiter || '/');
        }
        // mapper som er borte fra serveren
        for (const f of d.prepare('SELECT id FROM folders WHERE account_id = ?').all(accountId)) if (!now.has(f.id)) d.prepare('DELETE FROM folders WHERE id = ?').run(f.id);
        // undermapper som peker på mapper uten valgbarhet
        d.prepare('UPDATE folders SET parent_id = NULL WHERE account_id = ? AND parent_id IS NOT NULL AND parent_id NOT IN (SELECT id FROM folders)').run(accountId);
      });
      emit('folders', { accountId });

      const folders = d.prepare('SELECT * FROM folders WHERE account_id = ? ORDER BY CASE role WHEN \'inbox\' THEN 0 ELSE 1 END').all(accountId);
      const only = opts.folderIds ? new Set(opts.folderIds) : null;
      let newInInbox = []; const folderErrors = [];
      for (const f of folders) {
        if (only && !only.has(f.id)) continue;
        if (f.role === 'all') continue; // Gmail «All e-post» er bare en kopi av alt annet
        // én mappe som feiler skal ikke stoppe resten av kontoen, og en brutt forbindelse kobles opp igjen
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            if (!c.usable) { pool.delete(accountId); await new Promise((r) => setTimeout(r, 1500 * attempt)); c = await client(accountId); }
            const added = await syncFolder(c, accountId, f);
            if (f.role === 'inbox') newInInbox = added;
            emit('messages', { accountId, folderId: f.id });
            break;
          } catch (fe) {
            if (!c.usable && attempt < 2) continue; // serveren brøt forbindelsen: prøv igjen med ny tilkobling
            folderErrors.push(`«${f.name}»: ${friendlyError(fe)}${fe?.serverResponseCode ? ` [${fe.serverResponseCode}]` : ''}`);
            break;
          }
        }
      }
      d.prepare('UPDATE accounts SET last_sync = ?, last_error = ? WHERE id = ?').run(Date.now(), folderErrors.length ? folderErrors.join(' · ').slice(0, 500) : null, accountId);
      emit('sync', { accountId, state: 'done', newInInbox: newInInbox.length });
      return { newInInbox };
    } catch (e) {
      // imapflow skriver bare «Command failed»; selve svaret fra serveren ligger i responseText
      const detail = [friendlyError(e), e?.serverResponseCode && `[${e.serverResponseCode}]`, e?.executedCommand && `(${String(e.executedCommand).split(' ').slice(1, 3).join(' ')})`].filter(Boolean).join(' ');
      d.prepare('UPDATE accounts SET last_error = ? WHERE id = ?').run(detail.slice(0, 500), accountId);
      emit('sync', { accountId, state: 'error', error: friendlyError(e) });
      throw e;
    } finally {
      syncing.delete(accountId);
    }
  })();
  syncing.set(accountId, job);
  return job;
}

async function syncFolder(c, accountId, f) {
  const d = db.get();
  const lock = await c.getMailboxLock(f.path);
  const added = [];
  try {
    const mb = c.mailbox;
    const uidValidity = String(mb.uidValidity);
    if (f.uidvalidity && f.uidvalidity !== uidValidity) {
      db.unindexWhere('m.folder_id = ?', f.id); d.prepare('DELETE FROM messages WHERE folder_id = ?').run(f.id);
    }
    const known = new Map(d.prepare('SELECT uid, id FROM messages WHERE folder_id = ?').all(f.id).map((r) => [Number(r.uid), r.id]));

    if (!mb.exists) {
      if (known.size) { db.unindexWhere('m.folder_id = ?', f.id); d.prepare('DELETE FROM messages WHERE folder_id = ?').run(f.id); }
    } else {
      const serverUids = (await c.search({ all: true }, { uid: true })) || [];
      const serverSet = new Set(serverUids);
      // slettet på serveren
      const gone = [...known.keys()].filter((u) => !serverSet.has(u));
      if (gone.length) db.tx(() => { for (const u of gone) { const id = known.get(u); db.unindex(id); d.prepare('DELETE FROM messages WHERE id = ?').run(id); } });

      // nye meldinger
      const fresh = serverUids.filter((u) => !known.has(u)).sort((a, b) => b - a).slice(0, MAX_ENVELOPES);
      if (fresh.length) {
        const rows = [];
        for await (const m of c.fetch(fresh, { uid: true, flags: true, envelope: true, bodyStructure: true, internalDate: true, size: true, headers: ['list-unsubscribe'] }, { uid: true })) rows.push(m);
        rows.sort((a, b) => b.uid - a.uid);
        // Lagres i biter, med pause imellom, så appen svarer mens tusenvis av meldinger kommer inn
        for (let b0 = 0; b0 < rows.length; b0 += 250) {
        if (b0) await new Promise((r) => setImmediate(r));
        db.tx(() => {
          for (const m of rows.slice(b0, b0 + 250)) {
            const e = m.envelope || {};
            const id = `${f.id}:${m.uid}`;
            const from = (e.from || [])[0] || {};
            const atts = attsFromStructure(m.bodyStructure);
            const lu = m.headers ? m.headers.toString().replace(/^list-unsubscribe:\s*/i, '').replace(/\r?\n\s+/g, ' ').trim() : null;
            d.prepare(`INSERT OR REPLACE INTO messages(id, account_id, folder_id, uid, message_id, in_reply_to, subject, from_name, from_email, to_json, cc_json, bcc_json, reply_to_json, date, size, unread, flagged, answered, att_json, list_unsubscribe)
              VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
              id, accountId, f.id, m.uid, e.messageId || null, e.inReplyTo || null, e.subject || '(uten emne)',
              from.name || from.address || '', from.address || '',
              JSON.stringify(people(e.to)), JSON.stringify(people(e.cc)), JSON.stringify(people(e.bcc)), JSON.stringify(people(e.replyTo)),
              (e.date || m.internalDate || new Date()).getTime(), m.size || 0,
              m.flags?.has('\\Seen') ? 0 : 1, m.flags?.has('\\Flagged') ? 1 : 0, m.flags?.has('\\Answered') ? 1 : 0,
              JSON.stringify(atts.map((a) => ({ ...a, size: sizeText(a.bytes) }))), lu || null,
            );
            db.indexMessage({ id, subject: e.subject, from_name: from.name, from_email: from.address, recipients: [...people(e.to), ...people(e.cc)].map((p) => `${p.name} ${p.email}`).join(' '), attachments: atts.map((a) => a.name).join(' ') });
            added.push(id);
          }
        });
        }
        // hent hele innholdet for de nyeste, så forhåndstekst og søk virker uten nett
        const wantBody = rows.filter((m) => (m.size || 0) < MAX_BODY_SIZE).slice(0, FULL_BODY_COUNT).map((m) => m.uid);
        if (wantBody.length) {
          for await (const m of c.fetch(wantBody, { uid: true, source: true }, { uid: true })) {
            try { await storeBody(`${f.id}:${m.uid}`, m.source); } catch { /* en ødelagt melding skal ikke stoppe synken */ }
          }
        }
      }

      // oppdater flagg for kjente meldinger
      const keep = [...known.keys()].filter((u) => serverSet.has(u));
      if (keep.length) {
        const flagRows = [];
        const opts = { uid: true };
        if (f.highestmodseq && c.enabled?.has('CONDSTORE')) opts.changedSince = BigInt(f.highestmodseq);
        for await (const m of c.fetch(opts.changedSince ? '1:*' : keep, { uid: true, flags: true }, opts)) flagRows.push(m);
        db.tx(() => {
          for (const m of flagRows) {
            d.prepare('UPDATE messages SET unread = ?, flagged = ?, answered = ? WHERE folder_id = ? AND uid = ?')
              .run(m.flags?.has('\\Seen') ? 0 : 1, m.flags?.has('\\Flagged') ? 1 : 0, m.flags?.has('\\Answered') ? 1 : 0, f.id, m.uid);
          }
        });
      }
    }
    d.prepare('UPDATE folders SET uidvalidity = ?, highestmodseq = ? WHERE id = ?').run(uidValidity, mb.highestModseq ? String(mb.highestModseq) : null, f.id);
  } finally {
    lock.release();
  }
  return added;
}

/** Finner en kalenderinvitasjon (text/calendar) i en tolket e-post. */
function inviteFrom(parsed, html, text) {
  const cal = (parsed.attachments || []).find((a) => /text\/calendar/i.test(a.contentType || '') || /\.ics$/i.test(a.filename || ''));
  if (!cal) return null;
  return require('./meeting.cjs').parseInvite(cal.content.toString('utf8'), html, text);
}

async function storeBody(id, source) {
  const { parsed, html, text, atts } = await parseSource(source);
  const d = db.get();
  const invite = inviteFrom(parsed, html, text);
  d.prepare('UPDATE messages SET body_html = ?, body_text = ?, preview = ?, has_body = 1, att_json = ?, invite_json = ? WHERE id = ?')
    .run(html, text, clip(text, 220), JSON.stringify(atts.map((a) => ({ ...a, size: sizeText(a.bytes) }))), invite ? JSON.stringify(invite) : '', id);
  // Bildene hentes nå, mens e-posten lastes ned, så avsenderen ikke får vite når den åpnes. Ikke for søppelpost
  // (det ville bekreftet adressen) eller når brukeren vil bli spurt først.
  try {
    const valg = db.setting('eksterneBilder') || 'beskyttet';
    const soppel = d.prepare('SELECT f.role FROM messages m JOIN folders f ON f.id = m.folder_id WHERE m.id = ?').get(id)?.role === 'junk';
    if (valg === 'beskyttet' && !soppel) require('./bilder.cjs').forhandsHent(html);
  } catch { /* bildene hentes når e-posten åpnes */ }
  const row = d.prepare('SELECT * FROM messages WHERE id = ?').get(id);
  if (row) {
    const rec = [...JSON.parse(row.to_json || '[]'), ...JSON.parse(row.cc_json || '[]')].map((p) => `${p.name} ${p.email}`).join(' ');
    db.indexMessage({ ...row, recipients: rec, body_text: text, attachments: atts.map((a) => a.name).join(' ') });
  }
  return parsed;
}

function folderOf(id) {
  const f = db.get().prepare('SELECT * FROM folders WHERE id = ?').get(id);
  if (!f) throw new Error(tl('Mappen finnes ikke'));
  return f;
}
function msgRow(id) {
  const m = db.get().prepare('SELECT * FROM messages WHERE id = ?').get(id);
  if (!m) throw new Error(tl('Meldingen finnes ikke lenger'));
  return m;
}

async function fetchSource(id) {
  const m = msgRow(id);
  const f = folderOf(m.folder_id);
  const c = await client(m.account_id);
  const lock = await c.getMailboxLock(f.path);
  try {
    const r = await c.fetchOne(String(m.uid), { source: true }, { uid: true });
    if (!r || !r.source) throw new Error(tl('Fant ikke meldingen på serveren'));
    return r.source;
  } finally { lock.release(); }
}

async function getBody(id) {
  const m = msgRow(id);
  // invite_json NULL = lagret før 0.7.0: tolk på nytt hvis meldingen kan inneholde en invitasjon
  const maybeInvite = m.invite_json == null && /text\/calendar|\.ics"/i.test(m.att_json || '');
  if (!m.has_body || maybeInvite) await storeBody(id, await fetchSource(id));
  return db.get().prepare('SELECT * FROM messages WHERE id = ?').get(id);
}

async function getAttachment(id, index) {
  const { parsed } = await parseSource(await fetchSource(id));
  const a = (parsed.attachments || [])[index];
  if (!a) throw new Error(tl('Fant ikke vedlegget'));
  return { name: a.filename || `vedlegg-${index + 1}`, type: a.contentType, content: a.content };
}

// ---------- Endringer mot serveren ----------
function byFolder(ids) {
  const groups = new Map();
  for (const id of ids) {
    const m = db.get().prepare('SELECT id, uid, folder_id, account_id FROM messages WHERE id = ?').get(id);
    if (!m) continue;
    const g = groups.get(m.folder_id) || { accountId: m.account_id, folderId: m.folder_id, uids: [], ids: [] };
    g.uids.push(m.uid); g.ids.push(m.id);
    groups.set(m.folder_id, g);
  }
  return [...groups.values()];
}

async function setFlags(ids, change) {
  for (const g of byFolder(ids)) {
    const c = await client(g.accountId);
    const f = folderOf(g.folderId);
    const lock = await c.getMailboxLock(f.path);
    try {
      const uids = g.uids.join(',');
      if (change.seen === true) await c.messageFlagsAdd(uids, ['\\Seen'], { uid: true });
      if (change.seen === false) await c.messageFlagsRemove(uids, ['\\Seen'], { uid: true });
      if (change.flagged === true) await c.messageFlagsAdd(uids, ['\\Flagged'], { uid: true });
      if (change.flagged === false) await c.messageFlagsRemove(uids, ['\\Flagged'], { uid: true });
      if (change.answered === true) await c.messageFlagsAdd(uids, ['\\Answered'], { uid: true });
    } finally { lock.release(); }
    const d = db.get();
    for (const id of g.ids) {
      if (change.seen !== undefined) d.prepare('UPDATE messages SET unread = ? WHERE id = ?').run(change.seen ? 0 : 1, id);
      if (change.flagged !== undefined) d.prepare('UPDATE messages SET flagged = ? WHERE id = ?').run(change.flagged ? 1 : 0, id);
      if (change.answered) d.prepare('UPDATE messages SET answered = 1 WHERE id = ?').run(id);
    }
  }
}

/** Lokale felt (frist, fest, utsett, kategorier) lagres bare i ViddeMail */
function setLocal(ids, p) {
  const d = db.get();
  for (const id of ids) {
    if ('flagDue' in p) d.prepare('UPDATE messages SET flag_due = ? WHERE id = ?').run(p.flagDue ?? null, id);
    if ('pinned' in p) d.prepare('UPDATE messages SET pinned = ? WHERE id = ?').run(p.pinned ? 1 : 0, id);
    if ('snoozedUntil' in p) d.prepare('UPDATE messages SET snoozed_until = ? WHERE id = ?').run(p.snoozedUntil ?? null, id);
    if ('categories' in p) d.prepare('UPDATE messages SET categories = ? WHERE id = ?').run(JSON.stringify(p.categories || []), id);
  }
}

async function move(ids, targetFolderId) {
  const target = folderOf(targetFolderId);
  const d = db.get();
  const moved = {};
  for (const g of byFolder(ids)) {
    if (g.accountId !== target.account_id) throw new Error(tl('Meldinger kan bare flyttes innenfor samme konto'));
    if (g.folderId === targetFolderId) continue;
    const c = await client(g.accountId);
    const f = folderOf(g.folderId);
    const lock = await c.getMailboxLock(f.path);
    let res;
    try { res = await c.messageMove(g.uids.join(','), target.path, { uid: true }); } finally { lock.release(); }
    db.tx(() => {
      g.uids.forEach((uid, i) => {
        const oldId = g.ids[i];
        const newUid = res?.uidMap?.get(uid);
        if (newUid) {
          const newId = `${targetFolderId}:${newUid}`;
          d.prepare('UPDATE messages SET id = ?, folder_id = ?, uid = ? WHERE id = ?').run(newId, targetFolderId, newUid, oldId);
          db.renameIndexed(oldId, newId);
          moved[oldId] = newId;
        } else {
          d.prepare('DELETE FROM messages WHERE id = ?').run(oldId);
          db.unindex(oldId);
        }
      });
    });
  }
  if (Object.values(moved).length < ids.length) syncAccount(target.account_id, { folderIds: [targetFolderId] }).catch(() => {});
  return moved;
}

async function remove(ids) {
  const d = db.get();
  for (const g of byFolder(ids)) {
    const f = folderOf(g.folderId);
    const trash = d.prepare("SELECT id FROM folders WHERE account_id = ? AND role = 'trash'").get(g.accountId);
    if (f.role === 'trash' || !trash) {
      const c = await client(g.accountId);
      const lock = await c.getMailboxLock(f.path);
      try { await c.messageDelete(g.uids.join(','), { uid: true }); } finally { lock.release(); }
      db.tx(() => { for (const id of g.ids) { db.unindex(id); d.prepare('DELETE FROM messages WHERE id = ?').run(id); } });
    } else {
      await move(g.ids, trash.id);
    }
  }
}

async function emptyFolder(folderId) {
  const f = folderOf(folderId);
  const c = await client(f.account_id);
  const lock = await c.getMailboxLock(f.path);
  try { await c.messageDelete('1:*'); } finally { lock.release(); }
  db.unindexWhere('m.folder_id = ?', folderId); db.get().prepare('DELETE FROM messages WHERE folder_id = ?').run(folderId);
}

async function createFolder(accountId, name, parentId) {
  const c = await client(accountId);
  let path = name;
  if (parentId) { const p = folderOf(parentId); path = `${p.path}${p.delimiter || '/'}${name}`; }
  await c.mailboxCreate(path);
  try { await c.mailboxSubscribe(path); } catch { /* */ }
  await syncAccount(accountId, { folderIds: [] });
  return `${accountId}:${path}`;
}

async function renameFolder(folderId, name) {
  const f = folderOf(folderId);
  const c = await client(f.account_id);
  const base = f.path.includes(f.delimiter) ? f.path.slice(0, f.path.lastIndexOf(f.delimiter) + 1) : '';
  await c.mailboxRename(f.path, base + name);
  db.get().prepare('DELETE FROM folders WHERE account_id = ? AND (id = ? OR path LIKE ?)').run(f.account_id, folderId, `${f.path}${f.delimiter}%`);
  await syncAccount(f.account_id);
}

async function deleteFolder(folderId) {
  const f = folderOf(folderId);
  const c = await client(f.account_id);
  await c.mailboxDelete(f.path);
  db.get().prepare('DELETE FROM folders WHERE account_id = ? AND (id = ? OR path LIKE ?)').run(f.account_id, folderId, `${f.path}${f.delimiter}%`);
}

async function append(accountId, role, raw, flags = ['\\Seen']) {
  const f = db.get().prepare('SELECT * FROM folders WHERE account_id = ? AND role = ?').get(accountId, role);
  if (!f) return null;
  const c = await client(accountId);
  const r = await c.append(f.path, raw, flags);
  return { folderId: f.id, uid: r?.uid };
}

async function appendTo(folderId, raw, flags = ['\\Seen'], date) {
  const f = folderOf(folderId);
  const c = await client(f.account_id);
  return c.append(f.path, raw, flags, date);
}

// ---------- Sending ----------
async function buildRaw(acc, draft) {
  const list = (v) => (v || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  let html = (draft.html || '').replace(/ contenteditable="(true|false)"/g, '');
  // Bilder som ligger direkte i teksten (signaturlogo, innlimte bilder) sendes som innebygde vedlegg.
  // Gmail og Outlook viser ikke data:-bilder, men viser cid:-bilder.
  const inline = [];
  html = html.replace(/(<img\b[^>]*?\bsrc=")data:(image\/[a-z0-9.+-]+);base64,([^"]+)"/gi, (_m, pre, type, b64) => {
    const cid = `bilde${inline.length + 1}.${Date.now().toString(36)}@nordmail`;
    const ext = (type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    inline.push({ filename: `bilde${inline.length + 1}.${ext}`, contentType: type, content: Buffer.from(b64, 'base64'), cid, contentDisposition: 'inline' });
    return `${pre}cid:${cid}"`;
  });
  const mail = new MailComposer({
    from: { name: acc.config.displayName || acc.name, address: acc.email },
    to: list(draft.to), cc: list(draft.cc), bcc: list(draft.bcc),
    subject: draft.subject || '',
    html: `<!doctype html><html><body style="font-family:Inter,Segoe UI,Arial,sans-serif;font-size:14px;line-height:1.5">${html}</body></html>`,
    text: stripHtml(html.replace(/<img[^>]*>/gi, '')).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    inReplyTo: draft.inReplyTo || undefined,
    references: draft.references || undefined,
    attachments: [...inline, ...(draft.attachments || []).map((a) => ({ filename: a.name, contentType: a.type || undefined, content: Buffer.from(a.data) }))],
    headers: { 'X-Mailer': 'ViddeMail' },
    ...(draft.icalEvent ? { icalEvent: draft.icalEvent } : {}),
  });
  mail.keepBcc = false;
  const raw = await mail.compile().build();
  return { raw, rcpt: [...list(draft.to), ...list(draft.cc), ...list(draft.bcc)] };
}

function smtpTransport(acc, secret) {
  const s = acc.config.smtp;
  return nodemailer.createTransport({
    host: s.host, port: s.port, secure: !!s.secure, requireTLS: !s.secure && s.starttls !== false,
    auth: acc.config.auth === 'oauth' ? { type: 'OAuth2', user: s.user || acc.email, accessToken: secret } : { user: s.user || acc.email, pass: secret },
    tls: { rejectUnauthorized: !s.allowInvalidCert },
  });
}

async function send(accountId, draft) {
  const acc = account(accountId);
  const secret = await secretFor(acc);
  const { raw, rcpt } = await buildRaw(acc, draft);
  await smtpTransport(acc, secret).sendMail({ envelope: { from: acc.email, to: rcpt }, raw });
  // Gmail og Microsoft lagrer sendt e-post selv; for andre legger vi en kopi i Sendte elementer
  if (!acc.config.serverSavesSent) {
    try { await append(accountId, 'sent', raw, ['\\Seen']); } catch { /* sendt likevel */ }
  }
  if (draft.replyToId) { try { await setFlags([draft.replyToId], { answered: true }); } catch { /* */ } }
  const sent = db.get().prepare("SELECT id FROM folders WHERE account_id = ? AND role = 'sent'").get(accountId);
  if (sent) syncAccount(accountId, { folderIds: [sent.id] }).catch(() => {});
  return true;
}

async function saveDraft(accountId, draft) {
  const acc = account(accountId);
  const { raw } = await buildRaw(acc, draft);
  return append(accountId, 'drafts', raw, ['\\Seen', '\\Draft']);
}

// ---------- Test av oppsett ----------
function friendlyError(e) {
  // Node samler flere mislykkede tilkoblingsforsøk (IPv4 + IPv6) i en AggregateError uten egen melding
  if (e && Array.isArray(e.errors) && e.errors.length) e = e.errors.find((x) => x?.code !== 'ECONNREFUSED') || e.errors[0];
  const m = String(e?.responseText || e?.response || e?.message || e?.code || e);
  if (/EHOSTUNREACH|ENETUNREACH/i.test(m)) return tl('Fikk ikke kontakt med serveren. Sjekk servernavn og nettverk.');
  if (/ALREADYEXISTS|already exists/i.test(m)) return tl('Det finnes allerede en mappe med det navnet.');
  if (/Connection not available|NoConnection|ECONNRESET|socket hang up|Unexpected close/i.test(m)) return tl('Serveren brøt forbindelsen. ViddeMail kobler til igjen ved neste synkronisering.');
  if (/AUTHENTICATIONFAILED|Invalid credentials|authentication failed|535|LOGIN failed|auth/i.test(m)) return tl('Feil brukernavn eller passord.');
  if (/ENOTFOUND|getaddrinfo/i.test(m)) return tl('Fant ikke serveren. Sjekk servernavnet.');
  if (/ECONNREFUSED/i.test(m)) return tl('Serveren avviste tilkoblingen. Sjekk port og kryptering.');
  if (/ETIMEDOUT|timeout/i.test(m)) return tl('Tidsavbrudd mot serveren. Sjekk nettverk, port og brannmur.');
  if (/certificate|self.signed|CERT_/i.test(m)) return tl('Serverens sertifikat er ikke gyldig.');
  if (/wrong version number|SSL routines/i.test(m)) return tl('Feil krypteringsvalg for porten (SSL/TLS eller STARTTLS).');
  return m.slice(0, 300);
}

async function testConfig(email, config, password) {
  const acc = { email, name: email, config };
  const result = { imap: null, smtp: null };
  try {
    const c = imapClient(acc, password);
    await c.connect();
    await c.logout();
    result.imap = 'ok';
  } catch (e) { result.imap = friendlyError(e); }
  try {
    await smtpTransport(acc, password).verify();
    result.smtp = 'ok';
  } catch (e) { result.smtp = friendlyError(e); }
  return result;
}

// ---------- Varsel om ny e-post (IDLE) ----------
const watchers = new Map();
async function watch(accountId) {
  if (watchers.has(accountId)) return;
  const acc = account(accountId);
  const inbox = db.get().prepare("SELECT * FROM folders WHERE account_id = ? AND role = 'inbox'").get(accountId);
  if (!inbox) return;
  try {
    const w = imapClient(acc, await secretFor(acc), { idle: true });
    watchers.set(accountId, w);
    w.on('exists', () => { syncAccount(accountId, { folderIds: [inbox.id] }).catch(() => {}); });
    w.on('close', () => { watchers.delete(accountId); setTimeout(() => watch(accountId).catch(() => {}), 30000); });
    w.on('error', () => {});
    await w.connect();
    // imapflow går automatisk i IDLE når tilkoblingen er ledig
    await w.mailboxOpen(inbox.path);
  } catch {
    watchers.delete(accountId);
  }
}

module.exports = {
  onEvent, syncAccount, getBody, getAttachment, fetchSource, setFlags, setLocal, move, remove, emptyFolder,
  createFolder, renameFolder, deleteFolder, send, saveDraft, append, appendTo, testConfig, watch, closeAll, friendlyError, storeBody, parseSource,
};
