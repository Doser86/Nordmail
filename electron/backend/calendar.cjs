// Felles inngang for kalendere: Microsoft (Graph) og CalDAV. Finner kalenderen automatisk når det går.
const { tl } = require('../i18n.cjs');
const db = require('./db.cjs');
const dav = require('./dav.cjs');
const graph = require('./graph.cjs');

function account(id) {
  const a = db.get().prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!a) throw new Error(tl('Kontoen finnes ikke'));
  return { ...a, config: JSON.parse(a.config) };
}
const setStatus = (id, s) => db.get().prepare('UPDATE accounts SET cal_status = ? WHERE id = ?').run(s, id);

/** Kontoens hovedkalender. En Microsoft 365-kalender koblet til i tillegg (config.msGraph) synkes ved siden av. */
function providerOf(acc) {
  if (acc.config.auth === 'oauth' && acc.config.provider === 'microsoft') return 'graph';
  if (acc.config.dav?.url) return 'caldav';
  return null;
}

// Vanlige steder å finne CalDAV med samme innlogging som e-posten
function davCandidates(acc) {
  const domain = acc.email.split('@')[1]?.toLowerCase() || '';
  const host = (acc.config.imap?.host || '').toLowerCase();
  const out = [];
  if (/fastmail/.test(host)) out.push('https://caldav.fastmail.com/');
  if (/mail\.me\.com|icloud/.test(host)) out.push('https://caldav.icloud.com/');
  if (/zoho/.test(host)) out.push('https://calendar.zoho.eu/');
  out.push(`https://${domain}/.well-known/caldav`, `https://caldav.${domain}/`, `https://${domain}/remote.php/dav`);
  return [...new Set(out)];
}

/** Prøver å finne CalDAV automatisk for en vanlig IMAP-konto. Én gang per konto. */
async function autodiscover(acc) {
  if (acc.config.davTried || acc.config.auth === 'oauth') return false;
  const secrets = require('./secrets.cjs');
  const password = secrets.decrypt(acc.secret);
  const user = acc.config.imap?.user || acc.email;
  let found = null;
  for (const url of davCandidates(acc)) {
    const r = await Promise.race([dav.testDav(url, user, password), new Promise((res) => setTimeout(() => res({}), 12000))]);
    if (typeof r.caldav === 'number' && r.caldav > 0) { found = url; break; }
  }
  const cfg = { ...acc.config, davTried: true, ...(found ? { dav: { url: found, user } } : {}) };
  db.get().prepare('UPDATE accounts SET config = ? WHERE id = ?').run(JSON.stringify(cfg), acc.id);
  return !!found;
}

/** Synker kalenderne for en konto. Status: ok | consent (må logge inn på nytt) | none (ingen kalender funnet) | error */
async function sync(accountId) {
  let acc = account(accountId);
  let p = providerOf(acc);
  if (!p && await autodiscover(acc)) { acc = account(accountId); p = providerOf(acc); }
  const ms = p !== 'graph' && !!acc.config.msGraph;
  if (!p && !ms) { setStatus(accountId, 'none'); return { status: 'none' }; }
  try {
    let n = 0;
    if (p) n += p === 'graph' ? await graph.syncCalendars(accountId) : await dav.syncCalendars(accountId);
    if (ms) n += await graph.syncCalendars(accountId);
    setStatus(accountId, 'ok');
    return { status: 'ok', events: n };
  } catch (e) {
    const consent = e.code === 'CONSENT';
    setStatus(accountId, consent ? 'consent' : 'error');
    if (!consent) throw e;
    return { status: 'consent' };
  }
}

function calRow(id) {
  const c = db.get().prepare('SELECT * FROM calendars WHERE id = ?').get(id);
  if (!c) throw new Error(tl('Kalenderen finnes ikke'));
  return c;
}

async function createEvent(calendarId, e) {
  const cal = calRow(calendarId);
  return cal.provider === 'graph' ? graph.createEvent(calendarId, e) : dav.createEvent(calendarId, e);
}

function hendelse(eventId) {
  const ev = db.get().prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!ev) throw new Error(tl('Avtalen finnes ikke lenger'));
  return { ev, cal: calRow(ev.calendar_id) };
}
async function updateEvent(eventId, e) {
  const { cal } = hendelse(eventId);
  if (cal.provider === 'graph') throw new Error(tl('Avtaler i Microsoft-kalenderen endres foreløpig i Outlook'));
  return dav.updateEvent(eventId, e);
}
async function respondEvent(eventId, response) {
  const { ev, cal } = hendelse(eventId);
  if (cal.provider === 'graph') { await graph.respond(ev.account_id, ev.ical_uid, response); await graph.syncCalendars(ev.account_id); return true; }
  return dav.respondEvent(eventId, response);
}

async function deleteEvent(eventId) {
  const ev = db.get().prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!ev) return;
  const cal = calRow(ev.calendar_id);
  return cal.provider === 'graph' ? graph.deleteEvent(ev) : dav.deleteEvent(eventId);
}

function notShareable() { const e = new Error(tl('Denne kalenderen kan ikke deles fra ViddeMail. Del den fra leverandørens nettside.')); e.code = 'NOSHARE'; return e; }
async function listShares(calendarId) { const c = calRow(calendarId); if (c.provider !== 'graph') throw notShareable(); return graph.listShares(calendarId); }
async function share(calendarId, email, role) { const c = calRow(calendarId); if (c.provider !== 'graph') throw notShareable(); return graph.share(calendarId, email, role); }
async function unshare(calendarId, permId) { const c = calRow(calendarId); if (c.provider !== 'graph') throw notShareable(); return graph.unshare(calendarId, permId); }

function setLocal(calendarId, p) {
  const d = db.get();
  if ('visible' in p) d.prepare('UPDATE calendars SET visible = ? WHERE id = ?').run(p.visible ? 1 : 0, calendarId);
  if ('color' in p) d.prepare('UPDATE calendars SET user_color = ? WHERE id = ?').run(p.color || null, calendarId);
  return true;
}

module.exports = { sync, providerOf, createEvent, updateEvent, respondEvent, deleteEvent, listShares, share, unshare, setLocal, autodiscover };
