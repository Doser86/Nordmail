// Svar på invitasjoner som kommer på e-post (Godta, Kanskje, Avslå).
const { tl } = require('../i18n.cjs');
const db = require('./db.cjs');

const icsDate = (t) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsDay = (t) => { const d = new Date(t); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const PARTSTAT = { accepted: 'ACCEPTED', tentative: 'TENTATIVE', declined: 'DECLINED' };

function account(id) {
  const a = db.get().prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!a) throw new Error(tl('Kontoen finnes ikke'));
  return { ...a, config: JSON.parse(a.config) };
}

/** iCalendar-svar (METHOD:REPLY) som arrangørens e-postprogram oppdaterer avtalen sin med. */
function replyIcs(inv, me, response) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ViddeMail//NO', 'METHOD:REPLY', 'BEGIN:VEVENT', `UID:${inv.uid}`, `DTSTAMP:${icsDate(Date.now())}`,
    `SEQUENCE:${inv.sequence || 0}`,
    inv.allDay ? `DTSTART;VALUE=DATE:${icsDay(inv.start)}` : `DTSTART:${icsDate(inv.start)}`,
    inv.end ? (inv.allDay ? `DTEND;VALUE=DATE:${icsDay(inv.end)}` : `DTEND:${icsDate(inv.end)}`) : null,
    `SUMMARY:${esc(inv.title)}`,
    inv.organizer ? `ORGANIZER;CN=${esc(inv.organizer.name || inv.organizer.email)}:mailto:${inv.organizer.email}` : null,
    `ATTENDEE;CN=${esc(me.name || me.email)};PARTSTAT=${PARTSTAT[response]}:mailto:${me.email}`,
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}

async function respond(messageId, response, comment) {
  if (!PARTSTAT[response]) throw new Error('Ugyldig svar');
  const d = db.get();
  const m = d.prepare('SELECT id, account_id, invite_json FROM messages WHERE id = ?').get(messageId);
  if (!m) throw new Error(tl('Meldingen finnes ikke lenger'));
  const inv = m.invite_json ? JSON.parse(m.invite_json) : null;
  if (!inv?.uid) throw new Error(tl('Fant ingen invitasjon i meldingen'));
  const acc = account(m.account_id);
  const me = { email: acc.email, name: acc.config.displayName || acc.name };
  const calendar = require('./calendar.cjs');
  let via = 'email'; let added = false;

  // Microsoft legger invitasjonen i kalenderen selv; da svarer vi der, så kalenderen og arrangøren oppdateres
  if (calendar.providerOf(acc) === 'graph') {
    try { if (await require('./graph.cjs').respond(acc.id, inv.uid, response, comment)) { via = 'graph'; added = response !== 'declined'; } } catch (e) { if (e.code !== 'CONSENT') throw e; }
  }
  if (via === 'email') {
    if (!inv.organizer?.email) throw new Error(tl('Invitasjonen mangler arrangør, så svaret kan ikke sendes'));
    const prefix = { accepted: tl('Godtatt'), tentative: tl('Foreløpig'), declined: tl('Avslått') }[response];
    await require('./mail.cjs').send(acc.id, {
      to: inv.organizer.email, subject: `${prefix}: ${inv.title}`,
      html: `<p>${{ accepted: tl('{0} har godtatt invitasjonen.', me.name), tentative: tl('{0} kommer kanskje.', me.name), declined: tl('{0} har avslått invitasjonen.', me.name) }[response]}</p>${comment ? `<p>${comment}</p>` : ''}`,
      icalEvent: { method: 'REPLY', filename: 'svar.ics', content: replyIcs(inv, me, response) },
    });
    // legg avtalen i kalenderen (CalDAV) når du godtar
    if (response !== 'declined' && calendar.providerOf(acc) === 'caldav') {
      const cal = d.prepare("SELECT id FROM calendars WHERE account_id = ? AND provider = 'caldav' AND can_edit = 1 ORDER BY is_default DESC, name LIMIT 1").get(acc.id);
      const exists = cal && d.prepare('SELECT 1 FROM events WHERE ical_uid = ? LIMIT 1').get(inv.uid);
      if (cal && !exists) {
        await calendar.createEvent(cal.id, {
          uid: inv.uid, sequence: inv.sequence, title: inv.title, start: inv.start, end: inv.end || inv.start + 3600000, allDay: inv.allDay, location: inv.location,
          description: inv.description, organizer: inv.organizer, noInvite: true, meeting: inv.join ? { url: inv.join.url } : undefined,
          attendees: [...(inv.attendees || []).filter((a) => a.email.toLowerCase() !== me.email.toLowerCase()), { ...me, partstat: PARTSTAT[response] }],
        });
        added = true;
      }
    }
  }
  d.prepare('UPDATE messages SET invite_response = ? WHERE id = ?').run(response, messageId);
  return { via, added };
}

module.exports = { respond, replyIcs };
