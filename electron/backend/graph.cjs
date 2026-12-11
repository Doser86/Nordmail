// Microsoft-kalendere via Microsoft Graph (Outlook.com, Hotmail og Microsoft 365).
const { tl } = require('../i18n.cjs');
const crypto = require('node:crypto');
const db = require('./db.cjs');
const oauth = require('./oauth.cjs');
const { findJoin } = require('./meeting.cjs');

const BASE = process.env.NORDMAIL_GRAPH_BASE || 'https://graph.microsoft.com/v1.0';
const PALETTE = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];
const OUTLOOK_COLORS = { lightBlue: '#3b82f6', lightGreen: '#10b981', lightOrange: '#f59e0b', lightGray: '#94a3b8', lightYellow: '#eab308', lightTeal: '#14b8a6', lightPink: '#ec4899', lightBrown: '#a16207', lightRed: '#ef4444', maxColor: '#8b5cf6' };

function account(id) {
  const a = db.get().prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!a) throw new Error(tl('Kontoen finnes ikke'));
  return { ...a, config: JSON.parse(a.config) };
}

const fetchImpl = () => (process.versions.electron ? require('electron').net.fetch : fetch);

async function g(acc, path, opts = {}, retry = true) {
  const token = await oauth.accessToken(acc, 'graph');
  const url = path.startsWith('http') ? path : BASE + path;
  const r = await fetchImpl()(url, {
    method: opts.method || 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'outlook.timezone="UTC"', ...(opts.headers || {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 401 && retry) { oauth.forget(acc.id); return g(acc, path, opts, false); }
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message || `Microsoft Graph ${r.status}`;
    const err = new Error(msg); err.status = r.status; err.code = j?.error?.code;
    if (r.status === 403 && /AccessDenied|scope|consent/i.test(`${err.code} ${msg}`)) err.code = 'CONSENT';
    throw err;
  }
  return j;
}

async function all(acc, path) {
  const out = []; let next = path;
  while (next) { const j = await g(acc, next); out.push(...(j.value || [])); next = j['@odata.nextLink'] || null; if (out.length > 5000) break; }
  return out;
}

// Graph gir tid i UTC når vi ber om det. Heldagsavtaler er bare en dato.
const parseTime = (dt, allDay) => {
  const s = String(dt.dateTime || '').replace(/\.\d+$/, '');
  if (allDay) { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d).getTime(); }
  return new Date(s.endsWith('Z') ? s : s + 'Z').getTime();
};
const escHtml = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const localTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function syncCalendars(accountId) {
  const acc = account(accountId);
  const d = db.get();
  const from = new Date(Date.now() - 120 * 86400000), to = new Date(Date.now() + 400 * 86400000);
  const cals = await all(acc, '/me/calendars?$top=100&$select=id,name,color,hexColor,canEdit,canShare,isDefaultCalendar,owner,allowedOnlineMeetingProviders,defaultOnlineMeetingProvider');
  const seen = new Set(); let n = 0;
  for (const [i, cal] of cals.entries()) {
    const id = `${accountId}:g:${crypto.createHash('sha1').update(cal.id).digest('hex').slice(0, 12)}`;
    seen.add(id);
    const color = (cal.hexColor && /^#/.test(cal.hexColor) ? cal.hexColor : OUTLOOK_COLORS[cal.color]) || PALETTE[i % PALETTE.length];
    // hvilke nettmøter Microsoft tillater i denne kalenderen (Teams for jobbkontoer, ofte ingen for private kontoer)
    const providers = (cal.allowedOnlineMeetingProviders || []).filter((x) => x && x !== 'unknown');
    d.prepare(`INSERT INTO calendars(id, account_id, name, color, url, provider, remote_id, can_edit, can_share, is_default, owner, meeting_providers)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, color=excluded.color, remote_id=excluded.remote_id,
      can_edit=excluded.can_edit, can_share=excluded.can_share, is_default=excluded.is_default, owner=excluded.owner, meeting_providers=excluded.meeting_providers`)
      .run(id, accountId, cal.name || tl('Kalender'), color, null, 'graph', cal.id, cal.canEdit ? 1 : 0, cal.canShare ? 1 : 0, cal.isDefaultCalendar ? 1 : 0, cal.owner?.address || null, JSON.stringify(providers));
    const evs = await all(acc, `/me/calendars/${encodeURIComponent(cal.id)}/calendarView?startDateTime=${from.toISOString()}&endDateTime=${to.toISOString()}&$top=250`
      + '&$select=id,subject,start,end,isAllDay,location,bodyPreview,attendees,organizer,webLink,seriesMasterId,isCancelled,isOnlineMeeting,onlineMeeting,onlineMeetingProvider,iCalUId,responseStatus');
    db.tx(() => {
      d.prepare('DELETE FROM events WHERE calendar_id = ?').run(id);
      for (const e of evs) {
        if (e.isCancelled) continue;
        const allDay = !!e.isAllDay;
        const att = (e.attendees || []).map((a) => ({ name: a.emailAddress?.name || '', email: a.emailAddress?.address || '', status: a.status?.response || 'none', type: a.type }));
        const join = e.onlineMeeting?.joinUrl ? { provider: /teams/i.test(e.onlineMeetingProvider || e.onlineMeeting.joinUrl) ? 'teams' : 'skype', url: e.onlineMeeting.joinUrl }
          : findJoin(e.location?.displayName, e.bodyPreview);
        d.prepare(`INSERT OR REPLACE INTO events(id, calendar_id, account_id, title, start, end, all_day, location, description, remote_id, attendees, organizer, web_link, series_id, join_url, meeting_provider, ical_uid, my_response)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          `${id}:${crypto.createHash('sha1').update(e.id).digest('hex').slice(0, 16)}`, id, accountId, e.subject || tl('(uten tittel)'),
          parseTime(e.start, allDay), parseTime(e.end, allDay), allDay ? 1 : 0, e.location?.displayName || '', e.bodyPreview || '', e.id,
          JSON.stringify(att), e.organizer?.emailAddress?.address || null, e.webLink || null, e.seriesMasterId || null,
          join?.url || null, join?.provider || null, e.iCalUId || null, e.responseStatus?.response || null);
        n++;
      }
    });
  }
  for (const c of d.prepare("SELECT id FROM calendars WHERE account_id = ? AND provider = 'graph'").all(accountId)) if (!seen.has(c.id)) d.prepare('DELETE FROM calendars WHERE id = ?').run(c.id);
  return n;
}

function calRow(calendarId) {
  const cal = db.get().prepare('SELECT * FROM calendars WHERE id = ?').get(calendarId);
  if (!cal) throw new Error(tl('Kalenderen finnes ikke'));
  return cal;
}

async function createEvent(calendarId, e) {
  const cal = calRow(calendarId); const acc = account(cal.account_id);
  const tz = localTz();
  const body = {
    subject: e.title,
    start: e.allDay ? { dateTime: `${ymd(e.start)}T00:00:00`, timeZone: tz } : { dateTime: new Date(e.start).toISOString().replace('Z', ''), timeZone: 'UTC' },
    end: e.allDay ? { dateTime: `${ymd(e.end)}T00:00:00`, timeZone: tz } : { dateTime: new Date(e.end).toISOString().replace('Z', ''), timeZone: 'UTC' },
    isAllDay: !!e.allDay,
    location: e.location ? { displayName: e.location } : undefined,
    body: e.description ? { contentType: 'text', content: e.description } : undefined,
    // Microsoft sender invitasjonene selv når avtalen har deltakere
    attendees: (e.attendees || []).map((a) => ({ emailAddress: { address: a.email, name: a.name || a.email }, type: 'required' })),
  };
  // Teams-møte lages av Microsoft; andre møtelenker (Jitsi, Meet, Zoom) legges i teksten og som sted
  if (e.meeting?.type === 'teams') {
    const allowed = JSON.parse(cal.meeting_providers || '[]');
    body.isOnlineMeeting = true;
    body.onlineMeetingProvider = allowed.includes('teamsForBusiness') ? 'teamsForBusiness' : (allowed[0] || 'teamsForBusiness');
  } else if (e.meeting?.url) {
    body.location = { displayName: e.location || e.meeting.url };
    body.body = { contentType: 'html', content: `${e.description ? `<p>${escHtml(e.description)}</p>` : ''}<p>${tl('Bli med i videomøtet')}: <a href="${escHtml(e.meeting.url)}">${escHtml(e.meeting.url)}</a></p>` };
  }
  const r = await g(acc, `/me/calendars/${encodeURIComponent(cal.remote_id)}/events`, { method: 'POST', body });
  await syncCalendars(cal.account_id);
  return r?.id;
}

async function deleteEvent(ev) {
  const acc = account(ev.account_id);
  await g(acc, `/me/events/${encodeURIComponent(ev.remote_id)}`, { method: 'DELETE' });
  db.get().prepare('DELETE FROM events WHERE id = ?').run(ev.id);
}

// Deling: hovedkalenderen har en egen adresse hos Microsoft; andre kalendere adresseres med id.
const permPath = (cal) => (cal.is_default ? '/me/calendar/calendarPermissions' : `/me/calendars/${encodeURIComponent(cal.remote_id)}/calendarPermissions`);

async function listShares(calendarId) {
  const cal = calRow(calendarId); const acc = account(cal.account_id);
  const j = await g(acc, permPath(cal));
  return (j.value || []).filter((p) => p.emailAddress?.address && p.isRemovable !== false).map((p) => ({ id: p.id, email: p.emailAddress.address, name: p.emailAddress.name || '', role: p.role }));
}

async function share(calendarId, email, role) {
  const cal = calRow(calendarId); const acc = account(cal.account_id);
  const myDomain = acc.email.split('@')[1]?.toLowerCase(); const theirs = email.split('@')[1]?.toLowerCase();
  const personal = /^(outlook|hotmail|live|msn)\./.test(myDomain || '');
  await g(acc, permPath(cal), { method: 'POST', body: { emailAddress: { address: email, name: email }, isInsideOrganization: !personal && myDomain === theirs, isRemovable: true, role } });
  return listShares(calendarId);
}

async function unshare(calendarId, permId) {
  const cal = calRow(calendarId); const acc = account(cal.account_id);
  await g(acc, `${permPath(cal)}/${encodeURIComponent(permId)}`, { method: 'DELETE' });
  return listShares(calendarId);
}

/** Svar på en invitasjon som Microsoft allerede har lagt i kalenderen. Gir false hvis avtalen ikke finnes der. */
async function respond(accountId, uid, response, comment) {
  const acc = account(accountId);
  const q = `/me/events?$filter=${encodeURIComponent(`iCalUId eq '${String(uid).replace(/'/g, "''")}'`)}&$select=id,subject&$top=5`;
  const found = (await g(acc, q)).value || [];
  if (!found.length) return false;
  const action = response === 'accepted' ? 'accept' : response === 'tentative' ? 'tentativelyAccept' : 'decline';
  await g(acc, `/me/events/${encodeURIComponent(found[0].id)}/${action}`, { method: 'POST', body: { sendResponse: true, ...(comment ? { comment } : {}) } });
  return true;
}

// ---------- Kontakter ----------
const contactBody = (c) => ({
  displayName: c.name, givenName: c.name.split(' ').slice(0, -1).join(' ') || c.name, surname: c.name.split(' ').length > 1 ? c.name.split(' ').slice(-1)[0] : undefined,
  emailAddresses: c.email ? [{ address: c.email, name: c.name }] : [],
  businessPhones: c.phone ? [c.phone] : [], companyName: c.company || null, jobTitle: c.title || null, personalNotes: c.notes || null,
});

async function syncContacts(accountId) {
  const acc = account(accountId);
  const d = db.get();
  const list = await all(acc, '/me/contacts?$top=500&$select=id,displayName,emailAddresses,businessPhones,mobilePhone,homePhones,companyName,jobTitle,personalNotes');
  db.tx(() => {
    d.prepare("DELETE FROM contacts WHERE account_id = ? AND provider = 'graph'").run(accountId);
    for (const c of list) {
      const email = c.emailAddresses?.[0]?.address || '';
      const name = c.displayName || email;
      if (!name) continue;
      d.prepare(`INSERT OR REPLACE INTO contacts(id, account_id, name, email, phone, company, title, notes, provider, remote_id, updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
        .run(`${accountId}:gc:${crypto.createHash('sha1').update(c.id).digest('hex').slice(0, 14)}`, accountId, name, email, c.mobilePhone || c.businessPhones?.[0] || c.homePhones?.[0] || '',
          c.companyName || '', c.jobTitle || '', c.personalNotes || '', 'graph', c.id, Date.now());
    }
  });
  return list.length;
}
async function createContact(accountId, c) { await g(account(accountId), '/me/contacts', { method: 'POST', body: contactBody(c) }); return syncContacts(accountId); }
async function updateContact(row, c) { await g(account(row.account_id), `/me/contacts/${encodeURIComponent(row.remote_id)}`, { method: 'PATCH', body: contactBody(c) }); return syncContacts(row.account_id); }
async function deleteContact(row) { await g(account(row.account_id), `/me/contacts/${encodeURIComponent(row.remote_id)}`, { method: 'DELETE' }); db.get().prepare('DELETE FROM contacts WHERE id = ?').run(row.id); }

module.exports = { syncCalendars, createEvent, deleteEvent, listShares, share, unshare, respond, syncContacts, createContact, updateContact, deleteContact };
