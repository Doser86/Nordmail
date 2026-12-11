// Møtelenker (Teams, Google Meet, Zoom, Jitsi, Webex) og kalenderinvitasjoner i e-post.
const ICAL = require('ical.js');

const PATTERNS = [
  { provider: 'teams', re: /https:\/\/teams\.(?:microsoft|live)\.com\/(?:l\/meetup-join|meet)\/[^\s"'<>)\]]+/i },
  { provider: 'meet', re: /https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\?[^\s"'<>)\]]*)?/i },
  { provider: 'zoom', re: /https:\/\/(?:[\w-]+\.)?zoom\.us\/(?:j|my|w|s)\/[^\s"'<>)\]]+/i },
  { provider: 'jitsi', re: /https:\/\/meet\.jit\.si\/[^\s"'<>)\]]+/i },
  { provider: 'webex', re: /https:\/\/[\w-]+\.webex\.com\/(?:meet|join|[\w-]+\/j\.php)[^\s"'<>)\]]*/i },
];

/** Finner første møtelenke i en tekst (HTML eller vanlig tekst). */
function findJoin(...texts) {
  for (const t of texts) {
    if (!t) continue;
    const s = String(t).replace(/&amp;/g, '&');
    for (const p of PATTERNS) { const m = s.match(p.re); if (m) return { provider: p.provider, url: m[0].replace(/[.,;]+$/, '') }; }
  }
  return null;
}

const mailto = (v) => String(v || '').replace(/^mailto:/i, '').trim();

/** Leser en invitasjon (text/calendar) fra en e-post. Gir null hvis det ikke er en invitasjon. */
function parseInvite(ics, html, text) {
  let comp;
  try { comp = new ICAL.Component(ICAL.parse(String(ics))); } catch { return null; }
  const method = String(comp.getFirstPropertyValue('method') || 'PUBLISH').toUpperCase();
  const ve = comp.getFirstSubcomponent('vevent');
  if (!ve) return null;
  const ev = new ICAL.Event(ve);
  const org = ve.getFirstProperty('organizer');
  const attendees = ve.getAllProperties('attendee').map((p) => ({ email: mailto(p.getFirstValue()), name: p.getParameter('cn') || '', status: String(p.getParameter('partstat') || 'NEEDS-ACTION').toLowerCase() }));
  const desc = ev.description || '';
  const teamsProp = ve.getFirstPropertyValue('x-microsoft-skypeteamsmeetingurl') || ve.getFirstPropertyValue('x-microsoft-onlinemeetingconflink');
  const urlProp = ve.getFirstPropertyValue('url');
  const join = (teamsProp && { provider: 'teams', url: String(teamsProp) }) || findJoin(urlProp, ev.location, desc, html, text);
  const allDay = !!ev.startDate?.isDate;
  return {
    method, uid: ev.uid, sequence: Number(ve.getFirstPropertyValue('sequence') || 0), title: ev.summary || '',
    start: ev.startDate ? ev.startDate.toJSDate().getTime() : null, end: (ev.endDate || ev.startDate) ? (ev.endDate || ev.startDate).toJSDate().getTime() : null, allDay,
    location: ev.location || '', description: desc.slice(0, 4000), recurring: ev.isRecurring(),
    organizer: org ? { email: mailto(org.getFirstValue()), name: org.getParameter('cn') || '' } : null,
    attendees, join, raw: String(ics).slice(0, 200000),
  };
}

module.exports = { findJoin, parseInvite };
