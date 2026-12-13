// Lokal database (SQLite innebygd i Electron/Node). All e-post lagres lokalt,
// slik at ViddeMail er raskt og virker uten nett. Fulltekstsøk via FTS5.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

let db;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  kind TEXT NOT NULL,
  color TEXT NOT NULL,
  config TEXT NOT NULL,          -- JSON: imap/smtp-oppsett, uten passord
  secret BLOB,                   -- kryptert passord/token (safeStorage)
  sort INTEGER DEFAULT 0,
  created INTEGER NOT NULL,
  last_sync INTEGER,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,           -- accountId + ':' + path
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  parent_id TEXT,
  delimiter TEXT,
  uidvalidity TEXT,
  highestmodseq TEXT,
  subscribed INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,           -- folderId + ':' + uid
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL,
  message_id TEXT,
  in_reply_to TEXT,
  subject TEXT,
  from_name TEXT, from_email TEXT,
  to_json TEXT, cc_json TEXT, bcc_json TEXT, reply_to_json TEXT,
  date INTEGER,
  preview TEXT,
  size INTEGER,
  unread INTEGER DEFAULT 1,
  flagged INTEGER DEFAULT 0,
  answered INTEGER DEFAULT 0,
  att_json TEXT DEFAULT '[]',
  body_html TEXT,
  body_text TEXT,
  has_body INTEGER DEFAULT 0,
  list_unsubscribe TEXT,
  -- lokale felt som ikke finnes i IMAP
  flag_due INTEGER,
  pinned INTEGER DEFAULT 0,
  snoozed_until INTEGER,
  categories TEXT DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS msg_folder ON messages(folder_id, date DESC);
CREATE INDEX IF NOT EXISTS msg_msgid ON messages(message_id);

CREATE VIRTUAL TABLE IF NOT EXISTS msg_fts USING fts5(id UNINDEXED, subject, sender, recipients, body, attachments, tokenize = 'unicode61 remove_diacritics 0');

CREATE TABLE IF NOT EXISTS rules (
  id TEXT PRIMARY KEY,
  account_id TEXT,               -- null = alle kontoer
  name TEXT NOT NULL,
  enabled INTEGER DEFAULT 1,
  match_all INTEGER DEFAULT 1,
  conditions TEXT NOT NULL,      -- JSON
  actions TEXT NOT NULL,         -- JSON
  stop INTEGER DEFAULT 0,
  sort INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS signatures (id TEXT PRIMARY KEY, name TEXT NOT NULL, html TEXT NOT NULL, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS trusted_senders (email TEXT PRIMARY KEY);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  account_id TEXT,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  company TEXT,
  title TEXT,
  remote_href TEXT,
  etag TEXT,
  vcard TEXT
);

CREATE TABLE IF NOT EXISTS calendars (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT,
  url TEXT,
  ctag TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  title TEXT,
  start INTEGER NOT NULL,
  end INTEGER NOT NULL,
  all_day INTEGER DEFAULT 0,
  location TEXT,
  description TEXT,
  remote_href TEXT,
  etag TEXT,
  ics TEXT
);
`;

function open(dir) {
  fs.mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(path.join(dir, 'nordmail.db'));
  db.exec(SCHEMA);
  migrate();
  return db;
}

function migrate() {
  const cols = db.prepare('PRAGMA table_info(accounts)').all().map((c) => c.name);
  if (!cols.includes('grp')) db.exec('ALTER TABLE accounts ADD COLUMN grp TEXT');
  // Kalender (fra 0.6.0): Microsoft-kalendere, deling, deltakere og synlighet
  const calCols = db.prepare('PRAGMA table_info(calendars)').all().map((c) => c.name);
  for (const [c, t] of [['provider', "TEXT DEFAULT 'caldav'"], ['remote_id', 'TEXT'], ['can_edit', 'INTEGER DEFAULT 1'], ['can_share', 'INTEGER DEFAULT 0'], ['is_default', 'INTEGER DEFAULT 0'], ['owner', 'TEXT'], ['visible', 'INTEGER DEFAULT 1'], ['user_color', 'TEXT']]) {
    if (!calCols.includes(c)) db.exec(`ALTER TABLE calendars ADD COLUMN ${c} ${t}`);
  }
  const evCols = db.prepare('PRAGMA table_info(events)').all().map((c) => c.name);
  for (const [c, t] of [['remote_id', 'TEXT'], ['attendees', 'TEXT'], ['organizer', 'TEXT'], ['web_link', 'TEXT'], ['series_id', 'TEXT']]) {
    if (!evCols.includes(c)) db.exec(`ALTER TABLE events ADD COLUMN ${c} ${t}`);
  }
  if (!cols.includes('cal_status')) db.exec('ALTER TABLE accounts ADD COLUMN cal_status TEXT');
  // Invitasjoner i e-post og møtelenker (fra 0.7.0)
  const msgCols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
  for (const [c, t] of [['invite_json', 'TEXT'], ['invite_response', 'TEXT']]) if (!msgCols.includes(c)) db.exec(`ALTER TABLE messages ADD COLUMN ${c} ${t}`);
  for (const [c, t] of [['join_url', 'TEXT'], ['meeting_provider', 'TEXT'], ['ical_uid', 'TEXT'], ['my_response', 'TEXT']]) {
    if (!db.prepare('PRAGMA table_info(events)').all().some((x) => x.name === c)) db.exec(`ALTER TABLE events ADD COLUMN ${c} ${t}`);
  }
  if (!db.prepare('PRAGMA table_info(calendars)').all().some((x) => x.name === 'meeting_providers')) db.exec('ALTER TABLE calendars ADD COLUMN meeting_providers TEXT');
  // Kontakter fra Microsoft og grupper (fra 0.8.0)
  const ctCols = db.prepare('PRAGMA table_info(contacts)').all().map((c) => c.name);
  for (const [c, t] of [['provider', "TEXT DEFAULT 'local'"], ['remote_id', 'TEXT'], ['notes', 'TEXT'], ['updated', 'INTEGER']]) if (!ctCols.includes(c)) db.exec(`ALTER TABLE contacts ADD COLUMN ${c} ${t}`);
  db.exec(`CREATE TABLE IF NOT EXISTS contact_groups (id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT, created INTEGER);
           CREATE TABLE IF NOT EXISTS group_members (group_id TEXT NOT NULL REFERENCES contact_groups(id) ON DELETE CASCADE, email TEXT NOT NULL, name TEXT, PRIMARY KEY (group_id, email));`);
  // Søkeindeks med raskt oppslag (fra 0.5.1). Eldre databaser bygges om én gang.
  const hasMap = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'fts_ids'").get();
  if (!hasMap) {
    db.exec('BEGIN');
    try {
      db.exec('DROP TABLE IF EXISTS msg_fts');
      db.exec("CREATE VIRTUAL TABLE msg_fts USING fts5(id UNINDEXED, subject, sender, recipients, body, attachments, tokenize = 'unicode61 remove_diacritics 0')");
      db.exec('CREATE TABLE fts_ids (rid INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL)');
      const rows = db.prepare('SELECT id, subject, from_name, from_email, to_json, cc_json, body_text, att_json FROM messages').all();
      const insId = db.prepare('INSERT INTO fts_ids(id) VALUES(?)');
      const insF = db.prepare('INSERT INTO msg_fts(rowid, id, subject, sender, recipients, body, attachments) VALUES(?, ?, ?, ?, ?, ?, ?)');
      const names = (j) => { try { return JSON.parse(j || '[]').map((p) => `${p.name || ''} ${p.email || ''}`).join(' '); } catch { return ''; } };
      for (const m of rows) {
        const rid = Number(insId.run(m.id).lastInsertRowid);
        let atts = ''; try { atts = JSON.parse(m.att_json || '[]').map((a) => a.name).join(' '); } catch { /* */ }
        insF.run(rid, m.id, m.subject || '', `${m.from_name || ''} ${m.from_email || ''}`, `${names(m.to_json)} ${names(m.cc_json)}`, (m.body_text || '').slice(0, 200000), atts);
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  // Engangsopprydding: tidlige testversjoner la inn ferdige signaturer med utviklerens navn.
  // De fjernes; signaturer brukeren har laget selv blir liggende.
  db.exec(`DELETE FROM signatures WHERE id IN ('jobb','firma','kort')
           AND (html LIKE '%Magnus%' OR html LIKE '%hoveautomasjon%' OR name LIKE '%Høve%')`);
}

function get() {
  if (!db) throw new Error('Databasen er ikke åpnet');
  return db;
}

/** Kjør flere setninger som én transaksjon */
function tx(fn) {
  const d = get();
  d.exec('BEGIN');
  try {
    const r = fn(d);
    d.exec('COMMIT');
    return r;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}

function setting(key, value) {
  const d = get();
  if (value === undefined) {
    const r = d.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return r ? JSON.parse(r.value) : undefined;
  }
  d.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}

// Søkeindeksen (FTS5) slås opp via fts_ids, som har indeks på meldings-id.
// Uten den måtte hver sletting lete gjennom hele søketabellen (veldig tregt med mange meldinger).
function indexMessage(m) {
  const d = get();
  const r = d.prepare('SELECT rid FROM fts_ids WHERE id = ?').get(m.id);
  let rid = r?.rid;
  if (rid != null) d.prepare('DELETE FROM msg_fts WHERE rowid = ?').run(rid);
  else rid = Number(d.prepare('INSERT INTO fts_ids(id) VALUES(?)').run(m.id).lastInsertRowid);
  d.prepare('INSERT INTO msg_fts(rowid, id, subject, sender, recipients, body, attachments) VALUES(?, ?, ?, ?, ?, ?, ?)').run(
    rid, m.id, m.subject || '', `${m.from_name || ''} ${m.from_email || ''}`, m.recipients || '', (m.body_text || '').slice(0, 200000), m.attachments || '',
  );
}
function unindex(id) {
  const d = get();
  const r = d.prepare('SELECT rid FROM fts_ids WHERE id = ?').get(id);
  if (!r) return;
  d.prepare('DELETE FROM msg_fts WHERE rowid = ?').run(r.rid);
  d.prepare('DELETE FROM fts_ids WHERE rid = ?').run(r.rid);
}
/** Fjern søkeindeks for alle meldinger som treffer et utvalg i messages (f.eks. en mappe eller konto). */
function unindexWhere(where, ...params) {
  const d = get();
  const rids = d.prepare(`SELECT f.rid FROM fts_ids f JOIN messages m ON m.id = f.id WHERE ${where}`).all(...params).map((r) => r.rid);
  for (const rid of rids) { d.prepare('DELETE FROM msg_fts WHERE rowid = ?').run(rid); d.prepare('DELETE FROM fts_ids WHERE rid = ?').run(rid); }
}
function renameIndexed(oldId, newId) {
  const d = get();
  const r = d.prepare('SELECT rid FROM fts_ids WHERE id = ?').get(oldId);
  if (!r) return;
  d.prepare('UPDATE fts_ids SET id = ? WHERE rid = ?').run(newId, r.rid);
  d.prepare('UPDATE msg_fts SET id = ? WHERE rowid = ?').run(newId, r.rid);
}

module.exports = { open, get, tx, setting, indexMessage, unindex, unindexWhere, renameIndexed };
