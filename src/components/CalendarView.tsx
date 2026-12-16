import { tl } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Copy, ExternalLink, LogIn, MapPin, Pencil, Plus, RefreshCw, Share2, Trash2, Users, Video, X } from 'lucide-react';
import { joinLabel } from '../meeting';
import type { Account, CalendarEvent } from '../types';
import type { AccountInfo, LiveCalendar } from '../backend';
import { dateFmt } from '../util';

export type CalMode = 'day' | 'week' | 'month';
const HOUR_PX = 52;

interface Props {
  events: CalendarEvent[];
  calendars: LiveCalendar[];
  accounts: (Account | AccountInfo)[];
  calStatus: Record<string, string | null>;
  colorOf: (e: CalendarEvent) => string;
  canCreate: boolean;
  live: boolean;
  onCreate: (start: Date, allDay?: boolean) => void;
  onEventContext: (e: CalendarEvent, ev: React.MouseEvent) => void;
  onDelete: (e: CalendarEvent) => void;
  onEdit: (e: CalendarEvent) => void;
  onRespond: (e: CalendarEvent, response: 'accepted' | 'tentative' | 'declined') => void;
  onCopyLink: (url: string) => void;
  onToggleCalendar: (id: string, visible: boolean) => void;
  onCalendarContext: (c: LiveCalendar, e: React.MouseEvent) => void;
  onShare: (c: LiveCalendar) => void;
  onConnect: (accountId: string) => void;
  onRefresh: () => void;
}

// ---------- datohjelpere ----------
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const DAY = 86400000;
/** Treffer avtalen dagen d? (heldag: slutt er eksklusiv) */
const hitsDay = (e: CalendarEvent, d: Date) => { const s = startOfDay(d).getTime(); return e.start.getTime() < s + DAY && e.end.getTime() > s && !(e.end.getTime() === s && !e.allDay); };
const hm = (d: Date) => dateFmt({ hour: '2-digit', minute: '2-digit' }).format(d);

function weekNumber(d: Date): number {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  return Math.ceil(((x.getTime() - yearStart.getTime()) / DAY + 1) / 7);
}

/** Legger overlappende avtaler side om side: gir kolonne og antall kolonner for hver. */
function layoutDay(list: CalendarEvent[]) {
  const sorted = [...list].sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
  const out = new Map<string, { col: number; cols: number }>();
  let cluster: CalendarEvent[] = []; let clusterEnd = 0; let colsEnd: number[] = [];
  const flush = () => { const n = colsEnd.length; cluster.forEach((e) => { out.get(e.id)!.cols = n; }); cluster = []; colsEnd = []; };
  for (const e of sorted) {
    if (cluster.length && e.start.getTime() >= clusterEnd) flush();
    let col = colsEnd.findIndex((end) => end <= e.start.getTime());
    if (col < 0) { col = colsEnd.length; colsEnd.push(0); }
    colsEnd[col] = e.end.getTime();
    out.set(e.id, { col, cols: 1 });
    cluster.push(e); clusterEnd = Math.max(clusterEnd, e.end.getTime());
  }
  flush();
  return out;
}

export function CalendarView(p: Props) {
  const [mode, setMode] = useState<CalMode>(() => { try { return (localStorage.getItem('nordmail.calMode') as CalMode) || 'week'; } catch { return 'week'; } });
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [open, setOpen] = useState<{ e: CalendarEvent; x: number; y: number } | null>(null);
  const now = new Date();
  useEffect(() => { try { localStorage.setItem('nordmail.calMode', mode); } catch { /* */ } }, [mode]);

  const hidden = useMemo(() => new Set(p.calendars.filter((c) => !c.visible).map((c) => c.id)), [p.calendars]);
  const events = useMemo(() => p.events.filter((e) => !e.calendarId || !hidden.has(e.calendarId)), [p.events, hidden]);

  const step = (dir: number) => setCursor((c) => (mode === 'month' ? new Date(c.getFullYear(), c.getMonth() + dir, 1) : addDays(c, dir * (mode === 'week' ? 7 : 1))));
  const goDay = (d: Date) => { setCursor(startOfDay(d)); setMode('day'); };

  const title = mode === 'month'
    ? dateFmt({ month: 'long', year: 'numeric' }).format(cursor)
    : mode === 'week'
      ? dateFmt({ month: 'long', year: 'numeric' }).format(mondayOf(cursor))
      : dateFmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(cursor);

  const calName = (id?: string) => p.calendars.find((c) => c.id === id)?.name;

  return (
    <section className="pane cal" onClick={() => setOpen(null)}>
      <div className="cal-layout">
        {/* ---------- sidepanel ---------- */}
        <aside className="cal-side">
          {p.canCreate && <button className="compose-btn cal-new" onClick={() => { const s = new Date(cursor); s.setHours(Math.max(8, now.getHours() + 1), 0, 0, 0); p.onCreate(s); }}><Plus size={17} /> {tl('Ny avtale')}</button>}
          <MiniMonth cursor={cursor} events={events} onPick={(d) => { setCursor(d); if (mode === 'month') setMode('day'); }} />
          <div className="cal-list">
            <div className="cal-list-head"><span>{tl('Kalendere')}</span>{p.live && <button className="icon-btn small" title={tl('Hent kalendere på nytt')} onClick={p.onRefresh}><RefreshCw size={14} /></button>}</div>
            {p.accounts.map((a) => {
              const cals = p.calendars.filter((c) => c.accountId === a.id);
              const st = p.calStatus[a.id];
              const info = a as AccountInfo;
              const kanMs = p.live && info.auth !== 'oauth' && !info.msCalendar && !!cals.length;
              if (!cals.length && st !== 'consent') return null;
              return (
                <div key={a.id} className="cal-acc">
                  <div className="cal-acc-name" title={a.email}>{a.name}</div>
                  {st === 'consent' && (
                    <button className="cal-connect" onClick={() => p.onConnect(a.id)}><LogIn size={14} /> {tl('Koble til kalender')}</button>
                  )}
                  {kanMs && st !== 'consent' && (
                    <button className="cal-connect" onClick={() => p.onConnect(a.id)}><LogIn size={14} /> {tl('Koble til Microsoft 365-kalender')}</button>
                  )}
                  {cals.map((c) => (
                    <label key={c.id} className="cal-item" onContextMenu={(e) => { e.preventDefault(); p.onCalendarContext(c, e); }}>
                      <input type="checkbox" checked={c.visible} onChange={(e) => p.onToggleCalendar(c.id, e.target.checked)} style={{ accentColor: c.color }} />
                      <span className="cal-dot" style={{ background: c.color }} />
                      <span className="cal-item-name">{c.name}</span>
                      {c.canShare && <button className="icon-btn small cal-share" title={tl('Del kalenderen …')} onClick={(e) => { e.preventDefault(); p.onShare(c); }}><Share2 size={13} /></button>}
                    </label>
                  ))}
                </div>
              );
            })}
            {p.live && !p.calendars.length && !Object.values(p.calStatus).includes('consent') && <p className="cal-empty-hint">{tl('Ingen kalendere funnet. Microsoft-kontoer får kalenderen automatisk. For andre kontoer: Innstillinger → Kontoer → kalender-knappen.')}</p>}
          </div>
        </aside>

        {/* ---------- hovedvisning ---------- */}
        <div className="cal-main">
          <div className="cal-head">
            <h2 className="cal-title">{title}</h2>
            {mode !== 'month' && <span className="cal-week">{tl('Uke')} {weekNumber(mode === 'week' ? mondayOf(cursor) : cursor)}</span>}
            <span style={{ flex: 1 }} />
            <button className="chip" onClick={() => setCursor(startOfDay(new Date()))}>{tl('I dag')}</button>
            <button className="icon-btn" title={tl('Forrige')} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
            <button className="icon-btn" title={tl('Neste')} onClick={() => step(1)}><ChevronRight size={18} /></button>
            <div className="seg-choice cal-modes">
              {(['day', 'week', 'month'] as CalMode[]).map((m) => (
                <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m === 'day' ? tl('Dag') : m === 'week' ? tl('Uke') : tl('Måned')}</button>
              ))}
            </div>
          </div>
          {mode === 'month'
            ? <MonthGrid cursor={cursor} events={events} colorOf={p.colorOf} onDay={goDay}
                onCreate={(d) => { if (!p.canCreate) return; const s = new Date(d); s.setHours(9, 0, 0, 0); p.onCreate(s); }}
                onOpen={(e, x, y) => setOpen({ e, x, y })} onContext={p.onEventContext} />
            : <TimeGrid days={mode === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(cursor), i)) : [cursor]} events={events} colorOf={p.colorOf}
                canCreate={p.canCreate} onCreate={p.onCreate} onDay={goDay} onOpen={(e, x, y) => setOpen({ e, x, y })} onContext={p.onEventContext} />}
        </div>
      </div>

      {open && (
        <div className="ev-pop" style={{ left: Math.min(open.x, window.innerWidth - 360), top: Math.min(open.y, window.innerHeight - 320) }} onClick={(e) => e.stopPropagation()}>
          <div className="ev-pop-head">
            <span className="cal-dot big" style={{ background: p.colorOf(open.e) }} />
            <h3>{open.e.title}</h3>
            <button className="icon-btn small" onClick={() => setOpen(null)} title={tl('Lukk')}><X size={15} /></button>
          </div>
          {open.e.joinUrl && (
            <div className="ev-pop-join">
              <button className="join-btn" onClick={() => window.open(open.e.joinUrl || undefined, '_blank')}><Video size={16} /> {joinLabel(open.e.meetingProvider)}</button>
              <button className="s-btn" title={tl('Kopier møtelenke')} onClick={() => p.onCopyLink(open.e.joinUrl!)}><Copy size={14} /> {tl('Kopier lenke')}</button>
            </div>
          )}
          <div className="ev-pop-row"><CalendarDays size={15} />
            <span>{open.e.allDay
              ? (sameDay(open.e.start, new Date(open.e.end.getTime() - 1)) ? dateFmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(open.e.start) + ` · ${tl('Hele dagen')}`
                : `${dateFmt({ day: 'numeric', month: 'short' }).format(open.e.start)} – ${dateFmt({ day: 'numeric', month: 'short' }).format(new Date(open.e.end.getTime() - 1))}`)
              : `${dateFmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(open.e.start)} · ${hm(open.e.start)}–${hm(open.e.end)}`}</span>
          </div>
          {open.e.location && !open.e.location.startsWith('https://') && <div className="ev-pop-row"><MapPin size={15} /><span>{open.e.location}</span></div>}
          {open.e.myResponse && open.e.myResponse !== 'organizer' && open.e.myResponse !== 'none' && <div className="ev-pop-row"><Users size={15} /><span>{tl('Ditt svar')}: {attStatus(open.e.myResponse)}</span></div>}
          {!!open.e.attendees?.length && (
            <div className="ev-pop-row top"><Users size={15} />
              <div className="ev-att">{open.e.attendees.map((a) => (
                <div key={a.email}><span className={`att-st ${a.status}`} title={attStatus(a.status)} />{a.name || a.email}<small>{attStatus(a.status)}</small></div>
              ))}</div>
            </div>
          )}
          {open.e.description && <p className="ev-pop-desc">{open.e.description}</p>}
          {p.live && open.e.myResponse && open.e.myResponse !== 'organizer' && (
            <div className="ev-pop-svar">
              {(['accepted', 'tentative', 'declined'] as const).map((r) => (
                <button key={r} className={`s-btn${open.e.myResponse === r || (r === 'tentative' && open.e.myResponse === 'tentativelyAccepted') ? ' primary' : ''}`} onClick={() => { p.onRespond(open.e, r); setOpen(null); }}>
                  {r === 'accepted' ? tl('Godta') : r === 'tentative' ? tl('Kanskje') : tl('Avslå')}
                </button>
              ))}
            </div>
          )}
          <div className="ev-pop-foot">
            <small>{calName(open.e.calendarId)}</small>
            <span style={{ flex: 1 }} />
            {open.e.webLink && <button className="s-btn" onClick={() => window.open(open.e.webLink || undefined, '_blank')}><ExternalLink size={14} /> Outlook</button>}
            {p.live && (() => { const c = p.calendars.find((x) => x.id === open.e.calendarId); return c && c.provider !== 'graph' && c.canEdit !== false; })() &&
              <button className="s-btn" onClick={() => { p.onEdit(open.e); setOpen(null); }}><Pencil size={14} /> {tl('Endre')}</button>}
            {p.live && <button className="s-btn danger" onClick={() => { p.onDelete(open.e); setOpen(null); }}><Trash2 size={14} /> {tl('Slett')}</button>}
          </div>
        </div>
      )}
    </section>
  );
}

const attStatus = (s?: string) => ({ accepted: tl('Godtatt'), declined: tl('Avslått'), tentativelyAccepted: tl('Kanskje'), tentative: tl('Kanskje'), organizer: tl('Arrangør') } as Record<string, string>)[s || ''] || tl('Ikke svart');

// ---------- minikalender ----------
function MiniMonth({ cursor, events, onPick }: { cursor: Date; events: CalendarEvent[]; onPick: (d: Date) => void }) {
  const [month, setMonth] = useState(() => new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  useEffect(() => { setMonth(new Date(cursor.getFullYear(), cursor.getMonth(), 1)); }, [cursor.getFullYear(), cursor.getMonth()]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = mondayOf(month);
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const busy = useMemo(() => new Set(events.map((e) => startOfDay(e.start).getTime())), [events]);
  const today = new Date();
  const wd = Array.from({ length: 7 }, (_, i) => dateFmt({ weekday: 'narrow' }).format(addDays(mondayOf(today), i)));
  return (
    <div className="mini-month">
      <div className="mini-head">
        <button className="icon-btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={15} /></button>
        <span>{dateFmt({ month: 'long', year: 'numeric' }).format(month)}</span>
        <button className="icon-btn small" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={15} /></button>
      </div>
      <div className="mini-grid">
        {wd.map((w, i) => <span key={i} className="mini-wd">{w}</span>)}
        {days.map((d) => (
          <button key={d.getTime()} onClick={() => onPick(d)}
            className={`mini-day ${d.getMonth() !== month.getMonth() ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''} ${sameDay(d, cursor) ? 'sel' : ''} ${busy.has(d.getTime()) ? 'busy' : ''}`}>
            {d.getDate()}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- månedsvisning ----------
function MonthGrid({ cursor, events, colorOf, onDay, onCreate, onOpen, onContext }: {
  cursor: Date; events: CalendarEvent[]; colorOf: (e: CalendarEvent) => string; onDay: (d: Date) => void; onCreate: (d: Date) => void;
  onOpen: (e: CalendarEvent, x: number, y: number) => void; onContext: (e: CalendarEvent, ev: React.MouseEvent) => void;
}) {
  const first = mondayOf(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
  const weeks = Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(first, w * 7 + i)));
  const today = new Date();
  const ref = useRef<HTMLDivElement>(null);
  const [perCell, setPerCell] = useState(3);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => { const h = el.clientHeight / 6; setPerCell(Math.max(1, Math.floor((h - 30) / 22))); });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  return (
    <div className="month">
      <div className="month-wd">{weeks[0].map((d) => <span key={d.getDay()}>{dateFmt({ weekday: 'short' }).format(d)}</span>)}</div>
      <div className="month-grid" ref={ref}>
        {weeks.flat().map((d) => {
          const list = events.filter((e) => hitsDay(e, d)).sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.start.getTime() - b.start.getTime());
          const extra = list.length - perCell;
          return (
            <div key={d.getTime()} className={`month-cell ${d.getMonth() !== cursor.getMonth() ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''}`}
              onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('.m-ev')) onCreate(d); }}>
              <button className="month-num" onClick={() => onDay(d)}>{d.getDate() === 1 ? dateFmt({ day: 'numeric', month: 'short' }).format(d) : d.getDate()}</button>
              {list.slice(0, extra > 0 ? perCell - 1 : perCell).map((e) => {
                const c = colorOf(e);
                return e.allDay || e.end.getTime() - e.start.getTime() >= DAY
                  ? <div key={e.id} className="m-ev bar" style={{ background: c }} onClick={(ev) => { ev.stopPropagation(); onOpen(e, ev.clientX, ev.clientY); }} onContextMenu={(ev) => { ev.preventDefault(); onContext(e, ev); }}>{e.title}</div>
                  : <div key={e.id} className="m-ev" onClick={(ev) => { ev.stopPropagation(); onOpen(e, ev.clientX, ev.clientY); }} onContextMenu={(ev) => { ev.preventDefault(); onContext(e, ev); }}>
                      <span className="cal-dot" style={{ background: c }} /><span className="m-time">{hm(e.start)}</span>{e.joinUrl && <Video size={12} className="ev-video" />}<span className="m-title">{e.title}</span>
                    </div>;
              })}
              {extra > 0 && <button className="m-more" onClick={() => onDay(d)}>{tl('+{0} flere', extra + 1)}</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- uke- og dagsvisning ----------
function TimeGrid({ days, events, colorOf, canCreate, onCreate, onDay, onOpen, onContext }: {
  days: Date[]; events: CalendarEvent[]; colorOf: (e: CalendarEvent) => string; canCreate: boolean; onCreate: (s: Date, allDay?: boolean) => void;
  onDay: (d: Date) => void; onOpen: (e: CalendarEvent, x: number, y: number) => void; onContext: (e: CalendarEvent, ev: React.MouseEvent) => void;
}) {
  const now = new Date();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
  const cols = `56px repeat(${days.length}, 1fr)`;
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = HOUR_PX * 7.5; }, [days.length]);
  const allDayFor = (d: Date) => events.filter((e) => (e.allDay || e.end.getTime() - e.start.getTime() >= DAY) && hitsDay(e, d));
  const timedFor = (d: Date) => events.filter((e) => !e.allDay && e.end.getTime() - e.start.getTime() < DAY && sameDay(e.start, d));
  const maxAllDay = Math.max(0, ...days.map((d) => allDayFor(d).length));
  return (
    <div className="tg">
      <div className="tg-head" style={{ gridTemplateColumns: cols }}>
        <div className="tg-corner"><small>{tl('Hele dagen')}</small></div>
        {days.map((d) => (
          <div key={d.getTime()} className={`tg-dayhead ${sameDay(d, now) ? 'today' : ''}`}>
            <button className="tg-daylabel" onClick={() => onDay(d)}>
              <span>{dateFmt({ weekday: 'short' }).format(d)}</span><b>{d.getDate()}</b>
            </button>
            <div className="tg-allday" style={{ minHeight: maxAllDay * 22 }} onDoubleClick={() => canCreate && onCreate(startOfDay(d), true)}>
              {allDayFor(d).map((e) => (
                <div key={e.id} className="m-ev bar" style={{ background: colorOf(e) }} onClick={(ev) => { ev.stopPropagation(); onOpen(e, ev.clientX, ev.clientY); }} onContextMenu={(ev) => { ev.preventDefault(); onContext(e, ev); }}>{e.title}</div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="tg-body" ref={scroller}>
        <div className="tg-grid" style={{ gridTemplateColumns: cols, height: HOUR_PX * 24 }}>
          <div className="tg-hours">{Array.from({ length: 24 }, (_, h) => <div key={h} className="tg-hour" style={{ height: HOUR_PX }}>{h > 0 ? `${String(h).padStart(2, '0')}:00` : ''}</div>)}</div>
          {days.map((d) => {
            const list = timedFor(d); const lay = layoutDay(list);
            return (
              <div key={d.getTime()} className={`tg-col ${sameDay(d, now) ? 'today' : ''}`} style={{ backgroundSize: `100% ${HOUR_PX}px` }}
                onDoubleClick={(ev) => {
                  if (!canCreate || (ev.target as HTMLElement).closest('.tg-ev')) return;
                  const y = ev.clientY - (ev.currentTarget as HTMLElement).getBoundingClientRect().top;
                  const s = new Date(d); s.setHours(Math.floor(y / HOUR_PX), y % HOUR_PX >= HOUR_PX / 2 ? 30 : 0, 0, 0);
                  onCreate(s);
                }}>
                {sameDay(d, now) && <div className="tg-now" style={{ top: (now.getHours() + now.getMinutes() / 60) * HOUR_PX }} />}
                {list.map((e) => {
                  const c = colorOf(e); const l = lay.get(e.id)!;
                  const top = (e.start.getHours() + e.start.getMinutes() / 60) * HOUR_PX;
                  const h = Math.max(22, ((Math.min(e.end.getTime(), startOfDay(addDays(d, 1)).getTime()) - e.start.getTime()) / 3600000) * HOUR_PX - 2);
                  return (
                    <div key={e.id} className="tg-ev" style={{ top, height: h, left: `calc(${(l.col / l.cols) * 100}% + 3px)`, width: `calc(${100 / l.cols}% - 6px)`, background: c + '2e', borderColor: c }}
                      onClick={(ev) => { ev.stopPropagation(); onOpen(e, ev.clientX, ev.clientY); }}
                      onContextMenu={(ev) => { ev.preventDefault(); onContext(e, ev); }}>
                      <b>{e.joinUrl && <Video size={12} className="ev-video" />}{e.title}</b>
                      {h > 34 && <span>{hm(e.start)}–{hm(e.end)}{e.location && !e.location.startsWith('https://') ? ` · ${e.location}` : ''}</span>}
                      {h > 56 && e.joinUrl && <button className="join-mini" onClick={(ev) => { ev.stopPropagation(); window.open(e.joinUrl || undefined, '_blank'); }}>{joinLabel(e.meetingProvider)}</button>}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
