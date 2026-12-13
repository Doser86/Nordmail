// Import og eksport: .eml, mbox, hele kontoer (ViddeMail-arkiv), Outlook .pst og .msg.
const { tl } = require('../i18n.cjs');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const fflate = require('fflate');
const MailComposer = require('nodemailer/lib/mail-composer');
const db = require('./db.cjs');
const mail = require('./mail.cjs');
const secrets = require('./secrets.cjs');

const safeName = (s) => (s || 'uten emne').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80);
const stamp = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ').replace(':', '.');

// ---------- mbox ----------
function mboxFromLine(date) {
  const d = new Date(date || Date.now());
  return `From MAILER-DAEMON ${d.toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+) ([\d:]+) GMT$/, '$1 $3 $2 $5 $4')}\n`;
}
function toMboxEntry(source, date) {
  const body = source.toString('binary').replace(/\r\n/g, '\n').replace(/^(>*From )/gm, '>$1');
  return mboxFromLine(date) + body + (body.endsWith('\n') ? '\n' : '\n\n');
}
function* parseMbox(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('From ') && (i === 0 || lines[i - 1] === '')) {
      if (cur) yield finish(cur);
      cur = [];
      continue;
    }
    if (cur) cur.push(l.replace(/^>(>*From )/, '$1'));
  }
  if (cur) yield finish(cur);
  function finish(a) {
    while (a.length && a[a.length - 1] === '') a.pop();
    return Buffer.from(a.join('\r\n') + '\r\n', 'binary');
  }
}
const headerDate = (raw) => {
  const m = raw.toString('binary', 0, Math.min(raw.length, 20000)).match(/^Date:\s*(.+)$/im);
  const d = m ? new Date(m[1].trim()) : null;
  return d && !isNaN(d.getTime()) ? d : undefined;
};

// ---------- Eksport ----------
async function exportEml(ids, dir) {
  let n = 0;
  for (const id of ids) {
    const m = db.get().prepare('SELECT subject, date FROM messages WHERE id = ?').get(id);
    const src = await mail.fetchSource(id);
    let file = path.join(dir, `${stamp(m?.date)} ${safeName(m?.subject)}.eml`);
    let k = 1;
    while (fs.existsSync(file)) file = path.join(dir, `${stamp(m?.date)} ${safeName(m?.subject)} (${++k}).eml`);
    fs.writeFileSync(file, src);
    n++;
  }
  return n;
}

async function exportMbox(folderId, file, progress = () => {}) {
  const rows = db.get().prepare('SELECT id, date FROM messages WHERE folder_id = ? ORDER BY date').all(folderId);
  const out = fs.createWriteStream(file);
  let i = 0;
  for (const r of rows) {
    out.write(toMboxEntry(await mail.fetchSource(r.id), r.date), 'binary');
    progress(++i, rows.length);
  }
  await new Promise((res) => out.end(res));
  return rows.length;
}

/** Hele kontoen i én fil: mapper som mbox + manifest med lokale felt, regler og signaturer. */
async function exportAccount(accountId, file, { passphrase } = {}, progress = () => {}) {
  const d = db.get();
  const acc = d.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId);
  if (!acc) throw new Error(tl('Kontoen finnes ikke'));
  const folders = d.prepare('SELECT * FROM folders WHERE account_id = ?').all(accountId);
  const total = d.prepare('SELECT COUNT(*) AS n FROM messages WHERE account_id = ?').get(accountId).n;
  const local = d.prepare("SELECT message_id, flag_due, pinned, snoozed_until, categories FROM messages WHERE account_id = ? AND message_id IS NOT NULL AND (flag_due IS NOT NULL OR pinned = 1 OR snoozed_until IS NOT NULL OR categories != '[]')").all(accountId);

  const out = fs.createWriteStream(file);
  const zip = new fflate.Zip((err, chunk, final) => { if (err) throw err; out.write(Buffer.from(chunk)); if (final) out.end(); });
  const addText = (name, text) => { const f = new fflate.ZipDeflate(name, { level: 6 }); zip.add(f); f.push(new TextEncoder().encode(text), true); };

  const manifest = {
    format: 'nordmail-arkiv', version: 1, created: new Date().toISOString(),
    account: { name: acc.name, email: acc.email, kind: acc.kind, color: acc.color, config: JSON.parse(acc.config) },
    folders: folders.map((f, i) => ({ path: f.path, name: f.name, role: f.role, delimiter: f.delimiter, file: `mapper/${String(i).padStart(3, '0')}-${safeName(f.path)}.mbox`, messages: d.prepare('SELECT COUNT(*) AS n FROM messages WHERE folder_id = ?').get(f.id).n })),
    local, rules: d.prepare('SELECT * FROM rules WHERE account_id = ? OR account_id IS NULL').all(accountId), signatures: d.prepare('SELECT * FROM signatures').all(),
    hasCredentials: !!passphrase,
  };
  addText('manifest.json', JSON.stringify(manifest, null, 2));
  addText(tl('LES MEG.txt'), [
    tl('ViddeMail-arkiv for {0}', acc.email),
    tl('Laget {0}', new Date().toLocaleString(require('../i18n.cjs').current() === 'nb' ? 'nb-NO' : 'en-GB')),
    '',
    tl('Mappene ligger som mbox-filer i mappen «mapper» og kan også åpnes i Thunderbird og andre e-postprogram.'),
    passphrase ? tl('Innloggingen er kryptert med passordfrasen du valgte.') : tl('Passord er ikke med i arkivet.'),
    '',
  ].join('\n'));

  if (passphrase && acc.secret) {
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(passphrase, salt, 32);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([c.update(secrets.decrypt(acc.secret), 'utf8'), c.final()]);
    addText('innlogging.json', JSON.stringify({ salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: enc.toString('base64') }));
  }

  let done = 0;
  for (const [i, f] of folders.entries()) {
    const entry = new fflate.ZipDeflate(manifest.folders[i].file, { level: 6 });
    zip.add(entry);
    const rows = d.prepare('SELECT id, date FROM messages WHERE folder_id = ? ORDER BY date').all(f.id);
    for (const r of rows) {
      try { entry.push(Buffer.from(toMboxEntry(await mail.fetchSource(r.id), r.date), 'binary')); } catch { /* hopp over meldinger som er borte */ }
      progress(++done, total);
    }
    entry.push(new Uint8Array(0), true);
  }
  zip.end();
  await new Promise((res) => out.on('finish', res));
  return { messages: done, folders: folders.length };
}

// ---------- Import ----------
async function importRawList(folderId, raws, progress = () => {}) {
  let n = 0, failed = 0;
  for (const raw of raws) {
    try { await mail.appendTo(folderId, raw, ['\\Seen'], headerDate(raw)); n++; } catch { failed++; }
    progress(n + failed);
  }
  const f = db.get().prepare('SELECT account_id FROM folders WHERE id = ?').get(folderId);
  if (f) await mail.syncAccount(f.account_id, { folderIds: [folderId] }).catch(() => {});
  return { imported: n, failed };
}

async function importMbox(file, folderId, progress) {
  return importRawList(folderId, parseMbox(fs.readFileSync(file).toString('binary')), progress);
}

async function importEml(files, folderId, progress) {
  return importRawList(folderId, files.map((f) => fs.readFileSync(f)), progress);
}

async function importMsg(files, folderId, progress) {
  const MsgReader = require('@kenjiuno/msgreader').default;
  const raws = [];
  for (const f of files) {
    const r = new MsgReader(fs.readFileSync(f));
    const m = r.getFileData();
    const atts = (m.attachments || []).map((a) => { const x = r.getAttachment(a); return { filename: x.fileName, content: Buffer.from(x.content) }; });
    raws.push(await new MailComposer({
      from: m.senderEmail ? { name: m.senderName || '', address: m.senderEmail } : undefined,
      to: (m.recipients || []).filter((x) => x.recipType !== 'cc').map((x) => ({ name: x.name, address: x.email || x.smtpAddress })),
      cc: (m.recipients || []).filter((x) => x.recipType === 'cc').map((x) => ({ name: x.name, address: x.email || x.smtpAddress })),
      subject: m.subject, text: m.body, html: m.bodyHtml || undefined, date: m.messageDeliveryTime ? new Date(m.messageDeliveryTime) : undefined, attachments: atts,
    }).compile().build());
  }
  return importRawList(folderId, raws, progress);
}

/** Outlook .pst: lager mappene på kontoen og legger meldingene inn. */
async function importPst(file, accountId, progress = () => {}) {
  const { PSTFile } = require('pst-extractor');
  const pst = new PSTFile(fs.readFileSync(file));
  let imported = 0, failed = 0;
  const walk = async (folder, parentId) => {
    let targetId = parentId;
    const name = folder.displayName;
    if (name && folder.contentCount + folder.subFolderCount > 0 && parentId !== undefined) {
      const existing = db.get().prepare('SELECT id FROM folders WHERE account_id = ? AND name = ? AND (parent_id IS ? OR parent_id = ?)').get(accountId, name, parentId, parentId);
      targetId = existing?.id || await mail.createFolder(accountId, name, parentId || undefined);
    }
    if (folder.contentCount > 0 && targetId) {
      let m = folder.getNextChild();
      while (m) {
        try {
          const atts = [];
          for (let i = 0; i < (m.numberOfAttachments || 0); i++) {
            const a = m.getAttachment(i);
            const s = a.fileInputStream;
            if (!s) continue;
            const buf = Buffer.alloc(a.filesize);
            s.readCompletely(buf);
            atts.push({ filename: a.longFilename || a.filename, content: buf });
          }
          const raw = await new MailComposer({
            from: { name: m.senderName || '', address: m.senderEmailAddress || 'ukjent@pst.import' },
            to: m.displayTo, cc: m.displayCC || undefined, subject: m.subject,
            text: m.body || undefined, html: m.bodyHTML || undefined,
            date: m.clientSubmitTime || m.messageDeliveryTime || undefined, attachments: atts,
          }).compile().build();
          await mail.appendTo(targetId, raw, m.isRead ? ['\\Seen'] : [], m.messageDeliveryTime || undefined);
          imported++;
        } catch { failed++; }
        progress(imported + failed);
        m = folder.getNextChild();
      }
    }
    if (folder.hasSubfolders) for (const sub of folder.getSubFolders()) await walk(sub, targetId ?? null);
  };
  await walk(pst.getRootFolder(), undefined);
  await mail.syncAccount(accountId).catch(() => {});
  return { imported, failed };
}

/** Les et ViddeMail-arkiv. Mappene opprettes på målkontoen og meldingene legges inn. */
async function importAccount(file, accountId, progress = () => {}) {
  const files = fflate.unzipSync(new Uint8Array(fs.readFileSync(file)));
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  if (manifest.format !== 'nordmail-arkiv') throw new Error(tl('Filen er ikke et ViddeMail-arkiv'));
  const d = db.get();
  await mail.syncAccount(accountId).catch(() => {});
  let imported = 0, failed = 0;
  // lag mappene i riktig rekkefølge (foreldre først)
  const sorted = [...manifest.folders].sort((a, b) => a.path.split(a.delimiter || '/').length - b.path.split(b.delimiter || '/').length);
  for (const f of sorted) {
    let target = f.role !== 'custom' ? d.prepare('SELECT id FROM folders WHERE account_id = ? AND role = ?').get(accountId, f.role)?.id : null;
    if (!target) {
      const parts = f.path.split(f.delimiter || '/');
      const parentPath = parts.slice(0, -1).join(f.delimiter || '/');
      const parent = parentPath ? sorted.find((x) => x.path === parentPath) : null;
      const parentTarget = parent ? parent._target : undefined;
      target = d.prepare('SELECT id FROM folders WHERE account_id = ? AND name = ?').get(accountId, parts[parts.length - 1])?.id
        || await mail.createFolder(accountId, parts[parts.length - 1], parentTarget);
    }
    f._target = target;
    const data = files[f.file];
    if (!data) continue;
    for (const raw of parseMbox(Buffer.from(data).toString('binary'))) {
      try { await mail.appendTo(target, raw, ['\\Seen'], headerDate(raw)); imported++; } catch { failed++; }
      progress(imported + failed);
    }
  }
  await mail.syncAccount(accountId).catch(() => {});
  // gjenopprett lokale felt (frister, festet, kategorier) via Message-ID
  for (const l of manifest.local || []) {
    d.prepare('UPDATE messages SET flag_due = ?, pinned = ?, snoozed_until = ?, categories = ? WHERE account_id = ? AND message_id = ?')
      .run(l.flag_due, l.pinned, l.snoozed_until, l.categories, accountId, l.message_id);
  }
  for (const r of manifest.rules || []) {
    d.prepare('INSERT OR IGNORE INTO rules(id, account_id, name, enabled, match_all, conditions, actions, stop, sort) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(r.id, r.account_id ? accountId : null, r.name, r.enabled, r.match_all, r.conditions, r.actions, r.stop, r.sort);
  }
  for (const s of manifest.signatures || []) d.prepare('INSERT OR IGNORE INTO signatures(id, name, html, sort) VALUES(?,?,?,?)').run(s.id, s.name, s.html, s.sort);
  return { imported, failed, folders: manifest.folders.length };
}

function readArchiveInfo(file) {
  const files = fflate.unzipSync(new Uint8Array(fs.readFileSync(file)), { filter: (f) => f.name === 'manifest.json' });
  return JSON.parse(new TextDecoder().decode(files['manifest.json']));
}

function decryptArchiveLogin(file, passphrase) {
  const files = fflate.unzipSync(new Uint8Array(fs.readFileSync(file)), { filter: (f) => f.name === 'innlogging.json' });
  const j = JSON.parse(new TextDecoder().decode(files['innlogging.json']));
  const key = crypto.scryptSync(passphrase, Buffer.from(j.salt, 'base64'), 32);
  const dc = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(j.iv, 'base64'));
  dc.setAuthTag(Buffer.from(j.tag, 'base64'));
  return Buffer.concat([dc.update(Buffer.from(j.data, 'base64')), dc.final()]).toString('utf8');
}

module.exports = { exportEml, exportMbox, exportAccount, importMbox, importEml, importMsg, importPst, importAccount, readArchiveInfo, decryptArchiveLogin, parseMbox, toMboxEntry };
