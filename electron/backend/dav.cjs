// Kalender og kontakter via CalDAV/CardDAV (Nextcloud, Fastmail, iCloud, webhotell m.fl.).
const { tl } = require('../i18n.cjs');
const crypto = require('node:crypto');
const ICAL = require('ical.js');
const db = require('./db.cjs');
const { findJoin } = require('./meeting.cjs');
const secrets = require('./secrets.cjs');

async function davClient(acc, type) {
  const { DAVClient } = require('tsdav');
  const dav = acc.config.dav;
  if (!dav?.url) return null;
  const password = dav.secret ? secrets.decrypt(Buffer.from(dav.secret, 'base64')) : secrets.decrypt(acc.secret);
  return loggInn(DAVClient, dav.url, { username: dav.user || acc.email, password }, type);
}

async function loggInn(DAVClient, serverUrl, credentials, type) {
  const c = new DAVClient({ serverUrl, credentials, authMethod: 'Basic', defaultAccountType: type });
  try { await c.login(); }
  catch (e) {
    // cPanel (cpdavd) svarer på principal-oppslaget med href «/» i stedet for principal-adressen, så tsdav finner ikke
    // kalendermappen («cannot find homeUrl»). Da slår vi opp principal og mappe selv og tar svaret uansett href.
    if (!/homeUrl|principalUrl/.test(String(e?.message))) throw e;
    c.account = { accountType: type, serverUrl, credentials, ...(await finnMapper(serverUrl, credentials, type)) };
  }
  return c;
}

async function propfind(url, auth, body) {
  const r = await fetch(url, { method: 'PROPFIND', headers: { Authorization: auth, Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' }, body });
  if (r.status === 401) throw new Error(tl('Feil brukernavn eller passord'));
  if (!r.ok && r.status !== 207) throw new Error(`PROPFIND ${url}: HTTP ${r.status}`);
  return r.text();
}
const hrefI = (xml, tag) => { const m = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, 'i').exec(xml); const h = m && /<(?:[\w-]+:)?href[^>]*>\s*([^<\s]+)\s*</i.exec(m[1]); return h ? h[1] : null; };

async function finnMapper(serverUrl, credentials, type) {
  const auth = `Basic ${Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64')}`;
  const p = hrefI(await propfind(serverUrl, auth, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>'), 'current-user-principal');
  if (!p) throw new Error(tl('Fant ikke kalenderen på serveren. Sjekk serveradressen.'));
  const principalUrl = new URL(p, serverUrl).href;
  const hjem = type === 'caldav'
    ? hrefI(await propfind(principalUrl, auth, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>'), 'calendar-home-set')
    : hrefI(await propfind(principalUrl, auth, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:card="urn:ietf:params:xml:ns:carddav"><d:prop><card:addressbook-home-set/></d:prop></d:propfind>'), 'addressbook-home-set');
  if (!hjem) throw new Error(tl('Fant ikke kalenderen på serveren. Sjekk serveradressen.'));
  return { rootUrl: new URL('/', serverUrl).href, principalUrl, homeUrl: new URL(hjem, principalUrl).href };
}

const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];

function eventsFromIcs(ics, from, to) {
  const out = [];
  let comp;
  try { comp = new ICAL.Component(ICAL.parse(ics)); } catch { return out; }
  for (const ve of comp.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(ve);
    if (ev.isRecurrenceException()) continue;
    const att = ve.getAllProperties('attendee').map((p) => ({ email: String(p.getFirstValue() || '').replace(/^mailto:/i, ''), name: p.getParameter('cn') || '', status: String(p.getParameter('partstat') || 'needs-action').toLowerCase() }));
    const org = ve.getFirstProperty('organizer');
    const join = findJoin(ve.getFirstPropertyValue('x-microsoft-skypeteamsmeetingurl'), ve.getFirstPropertyValue('url'), ev.location, ev.description);
    const base = { uid: ev.uid, title: ev.summary || '(uten tittel)', location: ev.location || '', description: ev.description || '', allDay: ev.startDate?.isDate,
      attendees: att, organizer: org ? String(org.getFirstValue() || '').replace(/^mailto:/i, '') : null, join };
    if (ev.isRecurring()) {
      const it = ev.iterator();
      let next, n = 0;
      while ((next = it.next()) && n < 400) {
        const d = next.toJSDate();
        if (d > to) break;
        const occ = ev.getOccurrenceDetails(next);
        if (occ.endDate.toJSDate() >= from) out.push({ ...base, start: occ.startDate.toJSDate().getTime(), end: occ.endDate.toJSDate().getTime(), key: `${ev.uid}:${d.getTime()}` });
        n++;
      }
    } else if (ev.startDate) {
      const s = ev.startDate.toJSDate().getTime();
      const e = (ev.endDate || ev.startDate).toJSDate().getTime();
      out.push({ ...base, start: s, end: e > s ? e : s + 3600000, key: ev.uid });
    }
  }
  return out;
}

// Svaret ditt på avtalen, i samme form som Microsoft-kalenderen gir (organizer, accepted, tentative, declined, none)
function mittSvar(e, meg) {
  const m = String(meg || '').toLowerCase();
  if (!(e.attendees || []).length) return null;
  if (String(e.organizer || '').toLowerCase() === m) return 'organizer';
  const a = e.attendees.find((x) => x.email.toLowerCase() === m);
  return a ? ({ accepted: 'accepted', tentative: 'tentative', declined: 'declined' }[a.status] || 'none') : null;
}

async function syncCalendars(accountId) {
  const acc = account(accountId);
  const c = await davClient(acc, 'caldav');
  if (!c) return 0;
  const d = db.get();
  const from = new Date(Date.now() - 90 * 86400000), to = new Date(Date.now() + 365 * 86400000);
  const cals = await c.fetchCalendars();
  let n = 0;
  for (const [i, cal] of cals.entries()) {
    if (cal.components && !cal.components.includes('VEVENT')) continue;
    const id = `${accountId}:cal:${crypto.createHash('sha1').update(cal.url).digest('hex').slice(0, 12)}`;
    const name = typeof cal.displayName === 'string' && cal.displayName && !cal.displayName.includes('/') ? cal.displayName : decodeURIComponent(cal.url.replace(/\/$/, '').split('/').pop() || tl('Kalender'));
    d.prepare(`INSERT INTO calendars(id, account_id, name, color, url, ctag, provider, can_edit, can_share) VALUES(?,?,?,?,?,?,'caldav',1,0) ON CONFLICT(id) DO UPDATE SET name=excluded.name, ctag=excluded.ctag`)
      .run(id, accountId, name, cal.calendarColor || PALETTE[i % PALETTE.length], cal.url, cal.ctag || null);
    const objs = await c.fetchCalendarObjects({ calendar: cal, timeRange: { start: from.toISOString(), end: to.toISOString() } });
    db.tx(() => {
      d.prepare('DELETE FROM events WHERE calendar_id = ?').run(id);
      for (const o of objs) {
        for (const e of eventsFromIcs(o.data, from, to)) {
          d.prepare('INSERT OR REPLACE INTO events(id, calendar_id, account_id, title, start, end, all_day, location, description, remote_href, etag, ics, attendees, organizer, join_url, meeting_provider, ical_uid, my_response) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(`${id}:${e.key}`, id, accountId, e.title, e.start, e.end, e.allDay ? 1 : 0, e.location, e.description, o.url, o.etag || null, o.data, JSON.stringify(e.attendees || []), e.organizer, e.join?.url || null, e.join?.provider || null, e.uid, mittSvar(e, acc.email));
          n++;
        }
      }
    });
  }
  return n;
}

function vcardValue(card, name) {
  const p = card.getFirstProperty(name);
  if (!p) return '';
  const v = p.getFirstValue();
  return Array.isArray(v) ? v.filter(Boolean).join(' ') : String(v ?? '');
}

async function syncContacts(accountId) {
  const acc = account(accountId);
  const c = await davClient(acc, 'carddav');
  if (!c) return 0;
  const d = db.get();
  const books = await c.fetchAddressBooks();
  let n = 0;
  d.prepare('DELETE FROM contacts WHERE account_id = ? AND remote_href IS NOT NULL').run(accountId);
  for (const book of books) {
    const cards = await c.fetchVCards({ addressBook: book });
    db.tx(() => {
      for (const v of cards) {
        let card;
        try { card = new ICAL.Component(ICAL.parse(v.data)); } catch { continue; }
        const name = vcardValue(card, 'fn') || vcardValue(card, 'n') || vcardValue(card, 'email');
        if (!name) continue;
        d.prepare("INSERT OR REPLACE INTO contacts(id, account_id, name, email, phone, company, title, remote_href, etag, vcard, provider) VALUES(?,?,?,?,?,?,?,?,?,?,'carddav')")
          .run(`${accountId}:card:${crypto.createHash('sha1').update(v.url).digest('hex').slice(0, 12)}`, accountId, name,
            vcardValue(card, 'email').replace(/^mailto:/i, ''), vcardValue(card, 'tel').replace(/^tel:/i, ''), vcardValue(card, 'org'), vcardValue(card, 'title'), v.url, v.etag || null, v.data);
        n++;
      }
    });
  }
  return n;
}

const icsDate = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

const icsDay = (t) => { const d = new Date(t); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };

/** Lager iCalendar-tekst for en avtale. method = 'REQUEST' gir en invitasjon som e-postprogram forstår. */
function buildIcs(e, uid, organizer, method) {
  const att = (e.attendees || []).map((a) => `ATTENDEE;CN=${esc(a.name || a.email)};ROLE=REQ-PARTICIPANT;PARTSTAT=${(a.partstat || 'NEEDS-ACTION').toUpperCase()};RSVP=TRUE${method ? '' : ';SCHEDULE-AGENT=CLIENT'}:mailto:${a.email}`);
  const joinUrl = e.meeting?.url || null;
  const desc = [e.description, joinUrl ? `${tl('Bli med i videomøtet')}: ${joinUrl}` : null].filter(Boolean).join('\n\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ViddeMail//NO', method ? `METHOD:${method}` : null, 'BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${icsDate(Date.now())}`,
    e.allDay ? `DTSTART;VALUE=DATE:${icsDay(e.start)}` : `DTSTART:${icsDate(e.start)}`,
    e.allDay ? `DTEND;VALUE=DATE:${icsDay(e.end)}` : `DTEND:${icsDate(e.end)}`,
    `SUMMARY:${esc(e.title)}`, (e.location || joinUrl) ? `LOCATION:${esc(e.location || joinUrl)}` : null, desc ? `DESCRIPTION:${esc(desc)}` : null,
    joinUrl ? `URL:${joinUrl}` : null, e.sequence ? `SEQUENCE:${e.sequence}` : null,
    att.length && organizer ? `ORGANIZER;CN=${esc(organizer.name || organizer.email)}${method ? '' : ';SCHEDULE-AGENT=CLIENT'}:mailto:${organizer.email}` : null, ...att,
    method ? 'SEQUENCE:0' : null, 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}

async function createEvent(calendarId, e) {
  const d = db.get();
  const cal = d.prepare('SELECT * FROM calendars WHERE id = ?').get(calendarId);
  if (!cal) throw new Error(tl('Kalenderen finnes ikke'));
  const acc = account(cal.account_id);
  const c = await davClient(acc, 'caldav');
  const uid = e.uid || `${crypto.randomUUID()}@nordmail`;
  const organizer = e.organizer || { email: acc.email, name: acc.config.displayName || acc.name };
  // SCHEDULE-AGENT=CLIENT: ViddeMail sender invitasjonen selv, så serveren ikke sender en ekstra
  await c.createCalendarObject({ calendar: { url: cal.url }, filename: `${uid}.ics`, iCalString: buildIcs(e, uid, organizer, null) });
  if ((e.attendees || []).length && !e.noInvite) {
    const mail = require('./mail.cjs');
    const when = e.allDay ? new Date(e.start).toLocaleDateString() : new Date(e.start).toLocaleString();
    await mail.send(cal.account_id, {
      to: e.attendees.map((a) => a.email).join(', '),
      subject: tl('Invitasjon: {0}', e.title),
      html: `<p>${tl('Du er invitert til «{0}».', e.title)}</p><p><b>${tl('Når')}:</b> ${when}${e.location ? `<br><b>${tl('Sted')}:</b> ${e.location}` : ''}</p>`
        + (e.meeting?.url ? `<p><a href="${e.meeting.url}" style="display:inline-block;background:#6366f1;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">${tl('Bli med i videomøtet')}</a><br><small>${e.meeting.url}</small></p>` : '')
        + (e.description ? `<p>${e.description}</p>` : ''),
      icalEvent: { method: 'REQUEST', filename: 'invitasjon.ics', content: buildIcs(e, uid, organizer, 'REQUEST') },
    });
  }
  await syncCalendars(cal.account_id);
  return uid;
}

const iTid = (t, heleDagen) => { const x = ICAL.Time.fromJSDate(new Date(t), !heleDagen); if (heleDagen) x.isDate = true; return x; };
function hovedVevent(comp) { const v = comp.getAllSubcomponents('vevent'); return v.find((x) => !x.hasProperty('recurrence-id')) || v[0]; }

// Endrer avtalen i ICS-en som ligger på serveren, så gjentakelse, alarmer og deltakernes svar ikke går tapt
async function updateEvent(eventId, e) {
  const d = db.get(); const ev = d.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!ev?.ics) throw new Error(tl('Avtalen finnes ikke lenger'));
  const acc = account(ev.account_id); const c = await davClient(acc, 'caldav');
  const comp = new ICAL.Component(ICAL.parse(ev.ics)); const ve = hovedVevent(comp); if (!ve) throw new Error(tl('Avtalen kan ikke leses'));
  const x = new ICAL.Event(ve);
  x.summary = e.title; x.startDate = iTid(e.start, e.allDay); x.endDate = iTid(e.end, e.allDay);
  if (e.location !== undefined) x.location = e.location || ''; if (e.description !== undefined) x.description = e.description || '';
  if (e.meeting?.url) ve.updatePropertyWithValue('url', e.meeting.url); else if (e.meeting === null) ve.removeAllProperties('url');
  x.sequence = (x.sequence || 0) + 1; ve.updatePropertyWithValue('dtstamp', ICAL.Time.now());
  await c.updateCalendarObject({ calendarObject: { url: ev.remote_href, etag: ev.etag || undefined, data: comp.toString() } });
  const att = JSON.parse(ev.attendees || '[]');
  if (att.length && String(ev.organizer || '').toLowerCase() === acc.email.toLowerCase()) {
    const inv = new ICAL.Component(ICAL.parse(comp.toString())); inv.updatePropertyWithValue('method', 'REQUEST');
    await require('./mail.cjs').send(acc.id, { to: att.map((a) => a.email).filter((m) => m.toLowerCase() !== acc.email.toLowerCase()).join(', '),
      subject: tl('Endret: {0}', e.title), html: `<p>${tl('Avtalen «{0}» er endret.', e.title)}</p>`, icalEvent: { method: 'REQUEST', filename: 'invitasjon.ics', content: inv.toString() } });
  }
  await syncCalendars(ev.account_id);
}

// Svar på en avtale du er invitert til: svaret lagres i kalenderen og sendes til arrangøren
async function respondEvent(eventId, response) {
  const PARTSTAT = { accepted: 'ACCEPTED', tentative: 'TENTATIVE', declined: 'DECLINED' };
  if (!PARTSTAT[response]) throw new Error('Ugyldig svar');
  const d = db.get(); const ev = d.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!ev?.ics) throw new Error(tl('Avtalen finnes ikke lenger'));
  const acc = account(ev.account_id); const meg = acc.email.toLowerCase(); const c = await davClient(acc, 'caldav');
  const comp = new ICAL.Component(ICAL.parse(ev.ics)); let funnet = false;
  for (const ve of comp.getAllSubcomponents('vevent')) for (const p of ve.getAllProperties('attendee')) {
    if (String(p.getFirstValue() || '').replace(/^mailto:/i, '').toLowerCase() === meg) { p.setParameter('partstat', PARTSTAT[response]); funnet = true; }
  }
  if (!funnet) throw new Error(tl('Du står ikke som deltaker på denne avtalen'));
  await c.updateCalendarObject({ calendarObject: { url: ev.remote_href, etag: ev.etag || undefined, data: comp.toString() } });
  if (ev.organizer) {
    const x = new ICAL.Event(hovedVevent(comp)); const me = { email: acc.email, name: acc.config.displayName || acc.name };
    const prefix = { accepted: tl('Godtatt'), tentative: tl('Foreløpig'), declined: tl('Avslått') }[response];
    await require('./mail.cjs').send(acc.id, { to: ev.organizer, subject: `${prefix}: ${ev.title}`,
      html: `<p>${{ accepted: tl('{0} har godtatt invitasjonen.', me.name), tentative: tl('{0} kommer kanskje.', me.name), declined: tl('{0} har avslått invitasjonen.', me.name) }[response]}</p>`,
      icalEvent: { method: 'REPLY', filename: 'svar.ics', content: require('./invites.cjs').replyIcs({ uid: x.uid, sequence: x.sequence, start: ev.start, end: ev.end, allDay: !!ev.all_day, title: ev.title, organizer: { email: ev.organizer, name: '' } }, me, response) } });
  }
  await syncCalendars(ev.account_id);
}

async function deleteEvent(eventId) {
  const d = db.get();
  const ev = d.prepare('SELECT * FROM events WHERE id = ?').get(eventId);
  if (!ev) return;
  const c = await davClient(account(ev.account_id), 'caldav');
  await c.deleteCalendarObject({ calendarObject: { url: ev.remote_href, etag: ev.etag || undefined } });
  d.prepare('DELETE FROM events WHERE remote_href = ?').run(ev.remote_href);
}

async function createContact(accountId, ct) {
  const acc = account(accountId);
  const c = await davClient(acc, 'carddav');
  if (!c) throw new Error(tl('Kontoen har ikke kontaktsynk'));
  const books = await c.fetchAddressBooks();
  if (!books.length) throw new Error(tl('Fant ingen adressebok'));
  const uid = crypto.randomUUID();
  const v = ['BEGIN:VCARD', 'VERSION:3.0', `UID:${uid}`, `FN:${esc(ct.name)}`, `N:${esc(ct.name)};;;;`, ct.email ? `EMAIL;TYPE=INTERNET:${ct.email}` : null,
    ct.phone ? `TEL:${ct.phone}` : null, ct.company ? `ORG:${esc(ct.company)}` : null, ct.title ? `TITLE:${esc(ct.title)}` : null, 'END:VCARD'].filter(Boolean).join('\r\n');
  await c.createVCard({ addressBook: books[0], filename: `${uid}.vcf`, vCardString: v });
  await syncContacts(accountId);
}

function account(id) {
  const a = db.get().prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!a) throw new Error(tl('Kontoen finnes ikke'));
  return { ...a, config: JSON.parse(a.config) };
}

async function testDav(url, user, password) {
  const { DAVClient } = require('tsdav');
  const res = {};
  for (const type of ['caldav', 'carddav']) {
    try {
      const c = await loggInn(DAVClient, url, { username: user, password }, type);
      res[type] = type === 'caldav' ? (await c.fetchCalendars()).length : (await c.fetchAddressBooks()).length;
    } catch (e) { res[type] = String(e.message || e).slice(0, 200); }
  }
  return res;
}

function vcardFor(uid, ct) {
  return ['BEGIN:VCARD', 'VERSION:3.0', `UID:${uid}`, `FN:${esc(ct.name)}`, `N:${esc(ct.name)};;;;`, ct.email ? `EMAIL;TYPE=INTERNET:${ct.email}` : null,
    ct.phone ? `TEL:${ct.phone}` : null, ct.company ? `ORG:${esc(ct.company)}` : null, ct.title ? `TITLE:${esc(ct.title)}` : null, ct.notes ? `NOTE:${esc(ct.notes)}` : null, 'END:VCARD'].filter(Boolean).join('\r\n');
}
async function updateContact(row, ct) {
  const c = await davClient(account(row.account_id), 'carddav');
  const uid = (String(row.vcard || '').match(/^UID:(.+)$/m) || [])[1]?.trim() || crypto.randomUUID();
  await c.updateVCard({ vCard: { url: row.remote_href, etag: row.etag || undefined, data: vcardFor(uid, ct) } });
  await syncContacts(row.account_id);
}
async function deleteContact(row) {
  const c = await davClient(account(row.account_id), 'carddav');
  await c.deleteVCard({ vCard: { url: row.remote_href, etag: row.etag || undefined } });
  db.get().prepare('DELETE FROM contacts WHERE id = ?').run(row.id);
}

module.exports = { updateContact, deleteContact, syncCalendars, syncContacts, createEvent, updateEvent, respondEvent, deleteEvent, createContact, testDav, eventsFromIcs, buildIcs };
