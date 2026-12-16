import { tl } from '../i18n';
import { useState } from 'react';
import type { LiveCalendar, NewEvent } from '../backend';
import type { CalendarEvent, Person } from '../types';
import { RecipientInput } from './RecipientInput';
import { findJoin, newJitsiUrl, providerName } from '../meeting';
import { Video } from 'lucide-react';

interface Props {
  start: Date;
  allDay?: boolean;
  calendars: LiveCalendar[];
  people: Person[];
  onClose: () => void;
  onSave: (calendarId: string, e: NewEvent) => void;
  /** Avtalen som endres. Deltakerne beholdes som de er; kalenderen kan ikke byttes. */
  edit?: CalendarEvent;
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDT = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const localD = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export function EventDialog({ start, allDay: initialAllDay, calendars, people, onClose, onSave, edit }: Props) {
  const writable = calendars.filter((c) => c.canEdit !== false);
  const [title, setTitle] = useState(edit?.title ?? '');
  const [allDay, setAllDay] = useState(edit ? !!edit.allDay : !!initialAllDay);
  const [s, setS] = useState(localDT(edit?.start ?? start));
  const [e, setE] = useState(localDT(edit?.end ?? new Date(start.getTime() + 3600000)));
  const [sd, setSd] = useState(localD(edit?.start ?? start));
  const [ed, setEd] = useState(localD(edit ? new Date(edit.end.getTime() - (edit.allDay ? 86400000 : 0)) : start));
  const [location, setLocation] = useState(edit?.location && !edit.location.startsWith('https://') ? edit.location : '');
  const [description, setDescription] = useState(edit?.description ?? '');
  const [guests, setGuests] = useState('');
  const [cal, setCal] = useState(edit?.calendarId ?? (writable.find((c) => c.isDefault && c.visible) ?? writable.find((c) => c.visible) ?? writable[0])?.id ?? '');
  const [meeting, setMeeting] = useState<'none' | 'teams' | 'jitsi' | 'link'>(edit?.joinUrl ? 'link' : 'none');
  const [link, setLink] = useState(edit?.joinUrl ?? '');
  const calObj = writable.find((c) => c.id === cal);
  // Teams lages av Microsoft når kalenderen tillater det (jobbkontoer med Teams); ellers Jitsi eller egen lenke
  const teamsOk = calObj?.provider === 'graph' && (calObj.meetingProviders || []).some((x) => /teams/i.test(x));
  const linkJoin = meeting === 'link' ? findJoin(link) : null;
  const linkBad = meeting === 'link' && link.trim() !== '' && !/^https:\/\//i.test(link.trim());
  const guestList = guests.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  const badGuest = guestList.find((g) => !EMAIL.test(g));
  const startT = allDay ? new Date(`${sd}T00:00`).getTime() : new Date(s).getTime();
  const endT = allDay ? new Date(`${ed}T00:00`).getTime() + 86400000 : new Date(e).getTime();
  const valid = title.trim() && cal && endT > startT && !badGuest && !linkBad && !(meeting === 'link' && !link.trim());
  const save = () => {
    if (!valid) return;
    const byEmail = new Map(people.map((p) => [p.email.toLowerCase(), p.name]));
    onSave(cal, { title: title.trim(), start: startT, end: endT, allDay, location: location.trim() || undefined, description: description.trim() || undefined,
      attendees: guestList.map((g) => ({ email: g, name: byEmail.get(g.toLowerCase()) || '' })),
      meeting: meeting === 'teams' ? { type: 'teams' } : meeting === 'jitsi' ? { type: 'jitsi', url: newJitsiUrl(title) } : meeting === 'link' ? { type: 'link', url: link.trim() } : undefined });
  };
  return (
    <div className="compose-backdrop dialog-backdrop" onMouseDown={(x) => x.target === x.currentTarget && onClose()} onKeyDown={(x) => { if (x.key === 'Escape') onClose(); }}>
      <form className="dialog ev-dialog" onSubmit={(x) => { x.preventDefault(); save(); }}>
        <h3>{edit ? tl('Endre avtale') : tl('Ny avtale')}</h3>
        <input className="s-input ev-title" autoFocus placeholder={tl('Tittel')} value={title} onChange={(x) => setTitle(x.target.value)} />
        <label className="s-check" style={{ marginTop: 10 }}><input type="checkbox" checked={allDay} onChange={(x) => setAllDay(x.target.checked)} /> {tl('Hele dagen')}</label>
        <div className="srv-grid two" style={{ marginTop: 6 }}>
          {allDay ? (
            <>
              <label>{tl('Fra')}<input className="s-input" type="date" value={sd} onChange={(x) => { setSd(x.target.value); if (x.target.value > ed) setEd(x.target.value); }} /></label>
              <label>{tl('Til')}<input className="s-input" type="date" value={ed} min={sd} onChange={(x) => setEd(x.target.value)} /></label>
            </>
          ) : (
            <>
              <label>{tl('Start')}<input className="s-input" type="datetime-local" value={s} onChange={(x) => { const old = new Date(e).getTime() - new Date(s).getTime(); setS(x.target.value); const d = new Date(x.target.value); setE(localDT(new Date(d.getTime() + (old > 0 ? old : 3600000)))); }} /></label>
              <label>{tl('Slutt')}<input className="s-input" type="datetime-local" value={e} onChange={(x) => setE(x.target.value)} /></label>
            </>
          )}
        </div>
        <input className="s-input" style={{ marginTop: 10 }} placeholder={tl('Sted')} value={location} onChange={(x) => setLocation(x.target.value)} />
        <label className="s-label"><Video size={14} style={{ verticalAlign: -2 }} /> {tl('Videomøte')}</label>
        <div className="seg-choice ev-meeting">
          <button type="button" className={meeting === 'none' ? 'on' : ''} onClick={() => setMeeting('none')}>{tl('Ingen')}</button>
          <button type="button" className={meeting === 'teams' ? 'on' : ''} disabled={!teamsOk} title={teamsOk ? '' : tl('Teams-møter kan lages fra en Microsoft 365-kalender med Teams')} onClick={() => setMeeting('teams')}>Teams</button>
          <button type="button" className={meeting === 'jitsi' ? 'on' : ''} onClick={() => setMeeting('jitsi')} title={tl('Gratis videomøte uten konto')}>Jitsi</button>
          <button type="button" className={meeting === 'link' ? 'on' : ''} onClick={() => setMeeting('link')}>{tl('Lim inn lenke')}</button>
        </div>
        {meeting === 'teams' && <small className="hint">{tl('Microsoft lager Teams-møtet og legger lenken i invitasjonen.')}</small>}
        {meeting === 'jitsi' && <small className="hint">{tl('ViddeMail lager en møtelenke hos Jitsi. Ingen trenger konto for å bli med.')}</small>}
        {meeting === 'link' && (
          <>
            <input className="s-input" style={{ marginTop: 6 }} placeholder={tl('Møtelenke fra Google Meet, Zoom, Teams …')} value={link} onChange={(x) => setLink(x.target.value)} />
            {linkBad ? <small className="err">{tl('Lenken må starte med https://')}</small> : linkJoin && <small className="hint">{tl('Gjenkjent: {0}', providerName(linkJoin.provider))}</small>}
          </>
        )}
        {!edit && <>
          <label className="s-label">{tl('Inviter personer')}</label>
          <div className="ev-guests"><RecipientInput value={guests} onChange={setGuests} people={people} placeholder={tl('Navn eller e-postadresse')} /></div>
          {badGuest && <small className="err">{tl('Ugyldig adresse: {0}', badGuest)}</small>}
          {guestList.length > 0 && !badGuest && <small className="hint">{tl('Deltakerne får en invitasjon på e-post som de kan svare ja eller nei på.')}</small>}
        </>}
        <textarea className="s-input" style={{ marginTop: 10, minHeight: 70 }} placeholder={tl('Beskrivelse')} value={description} onChange={(x) => setDescription(x.target.value)} />
        <label className="s-label">{tl('Kalender')}</label>
        <select className="s-input" value={cal} disabled={!!edit} onChange={(x) => setCal(x.target.value)}>{writable.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <div className="dialog-actions"><button type="button" className="s-btn" onClick={onClose}>{tl('Avbryt')}</button><button className="s-btn primary" disabled={!valid}>{edit ? tl('Lagre endringer') : guestList.length ? tl('Lagre og send invitasjon') : tl('Lagre')}</button></div>
      </form>
    </div>
  );
}
