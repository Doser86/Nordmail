// Kontakter (Microsoft, CardDAV eller bare lokalt) og kontaktgrupper.
const { tl } = require('../i18n.cjs');
const crypto = require('node:crypto');
const db = require('./db.cjs');
const dav = require('./dav.cjs');
const graph = require('./graph.cjs');

function account(id) {
  const a = db.get().prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  return a ? { ...a, config: JSON.parse(a.config) } : null;
}
const isGraph = (acc) => acc?.config.auth === 'oauth' && acc.config.provider === 'microsoft';

/** Henter kontaktene for en konto fra serveren (Microsoft eller CardDAV). */
async function sync(accountId) {
  const acc = account(accountId);
  if (!acc) return 0;
  if (isGraph(acc)) {
    try { return await graph.syncContacts(accountId); } catch (e) { if (e.code === 'CONSENT') return 0; throw e; }
  }
  if (acc.config.dav?.url) return dav.syncContacts(accountId);
  return 0;
}

function list() {
  return db.get().prepare("SELECT id, account_id AS accountId, name, email, phone, company, title, notes, provider FROM contacts ORDER BY name COLLATE NOCASE").all();
}

/** Ny kontakt lagres der kontoen har kontakter; ellers bare i ViddeMail. */
async function create(accountId, c) {
  const acc = accountId ? account(accountId) : null;
  if (isGraph(acc)) { await graph.createContact(accountId, c); return true; }
  if (acc?.config.dav?.url) { await dav.createContact(accountId, c); return true; }
  db.get().prepare("INSERT INTO contacts(id, account_id, name, email, phone, company, title, notes, provider, updated) VALUES(?,?,?,?,?,?,?,?,'local',?)")
    .run(`local:${crypto.randomUUID()}`, accountId || null, c.name, c.email || '', c.phone || '', c.company || '', c.title || '', c.notes || '', Date.now());
  return true;
}

async function update(id, c) {
  const row = db.get().prepare('SELECT * FROM contacts WHERE id = ?').get(id);
  if (!row) throw new Error(tl('Kontakten finnes ikke lenger'));
  if (row.provider === 'graph') return graph.updateContact(row, c);
  if (row.provider === 'carddav' && row.remote_href) return dav.updateContact(row, c);
  db.get().prepare('UPDATE contacts SET name = ?, email = ?, phone = ?, company = ?, title = ?, notes = ?, updated = ? WHERE id = ?')
    .run(c.name, c.email || '', c.phone || '', c.company || '', c.title || '', c.notes || '', Date.now(), id);
  return true;
}

async function remove(id) {
  const row = db.get().prepare('SELECT * FROM contacts WHERE id = ?').get(id);
  if (!row) return true;
  if (row.provider === 'graph') await graph.deleteContact(row);
  else if (row.provider === 'carddav' && row.remote_href) await dav.deleteContact(row);
  else db.get().prepare('DELETE FROM contacts WHERE id = ?').run(id);
  return true;
}

// ---------- grupper (lagres i ViddeMail; medlemmer er e-postadresser, så de virker med alle kontoer) ----------
function groups() {
  const d = db.get();
  return d.prepare('SELECT id, name, color FROM contact_groups ORDER BY name COLLATE NOCASE').all()
    .map((g) => ({ ...g, members: d.prepare('SELECT email, name FROM group_members WHERE group_id = ? ORDER BY name COLLATE NOCASE, email').all(g.id) }));
}

function saveGroup(g) {
  if (!g.name?.trim()) throw new Error(tl('Gruppen må ha et navn'));
  const id = g.id || `grp:${crypto.randomUUID()}`;
  db.tx((d) => {
    d.prepare('INSERT INTO contact_groups(id, name, color, created) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color')
      .run(id, g.name.trim(), g.color || null, Date.now());
    d.prepare('DELETE FROM group_members WHERE group_id = ?').run(id);
    const seen = new Set();
    for (const m of g.members || []) {
      const e = String(m.email || '').trim().toLowerCase();
      if (!e || seen.has(e)) continue;
      seen.add(e);
      d.prepare('INSERT INTO group_members(group_id, email, name) VALUES(?,?,?)').run(id, String(m.email).trim(), m.name || '');
    }
  });
  return id;
}

function removeGroup(id) { db.get().prepare('DELETE FROM contact_groups WHERE id = ?').run(id); db.get().prepare('DELETE FROM group_members WHERE group_id = ?').run(id); return true; }

module.exports = { sync, list, create, update, remove, groups, saveGroup, removeGroup };
