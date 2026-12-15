import { tl } from '../i18n';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, Check, ChevronDown, ChevronRight, Flag, Inbox, Mail, MailOpen, Paperclip, Pin, Trash2 } from 'lucide-react';
import type { Account, Category, Message } from '../types';
import { colorFor, dueText, groupMessages, initials, listTime } from '../util';

export type Filter = 'unread' | 'flagged' | 'attachments';

interface Props {
  title: string;
  messages: Message[];
  accounts: Account[];
  categories: Category[];
  showAccount: boolean;
  selectedIds: Set<string>;
  primaryId: string | null;
  filters: Set<Filter>;
  onToggleFilter: (f: Filter) => void;
  onRowClick: (id: string, e: React.MouseEvent) => void;
  onCheck: (id: string) => void;
  onContext: (id: string, e: React.MouseEvent) => void;
  onToggle: (id: string, field: 'unread' | 'flagged' | 'pinned') => void;
  onDelete: (id: string) => void;
  onSelectAll: () => void;
  emptyHint?: string;
  /** Tabell-oppsettet: én tett linje per e-post med kolonnene Fra, Emne og Dato. */
  tett?: boolean;
}

// Lista tegner bare radene som synes (virtualisert), så den er like rask med 50 000 meldinger som med 50.
const ROW_H = 76;   // .row: 72px høy + 2px marg over og under
const TETT_H = 32;  // .row.tett: én linje, ingen marg
const GROUP_H = 32; // .group
const OVERSCAN = 8;

type Item = { kind: 'group'; key: string; label: string; count: number; closed: boolean } | { kind: 'row'; m: Message };

export function MessageList(p: Props) {
  const rowH = p.tett ? TETT_H : ROW_H;
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const groups = useMemo(() => groupMessages(p.messages), [p.messages]);
  const multi = p.selectedIds.size > 1;
  const body = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ top: 0, h: 800 });

  // Flat liste med posisjon for hvert element
  const { items, tops, total } = useMemo(() => {
    const items: Item[] = []; const tops: number[] = []; let y = 0;
    for (const g of groups) {
      items.push({ kind: 'group', key: g.key, label: g.label, count: g.items.length, closed: !!closed[g.key] }); tops.push(y); y += GROUP_H;
      if (!closed[g.key]) for (const m of g.items) { items.push({ kind: 'row', m }); tops.push(y); y += rowH; }
    }
    return { items, tops, total: y };
  }, [groups, closed, rowH]);

  useEffect(() => {
    const el = body.current; if (!el) return;
    const upd = () => setScroll({ top: el.scrollTop, h: el.clientHeight });
    upd();
    el.addEventListener('scroll', upd, { passive: true });
    const ro = new ResizeObserver(upd); ro.observe(el);
    return () => { el.removeEventListener('scroll', upd); ro.disconnect(); };
  }, []);

  // Hold valgt melding synlig når man blar med piltastene
  useEffect(() => {
    const el = body.current; if (!el || !p.primaryId) return;
    const i = items.findIndex((it) => it.kind === 'row' && it.m.id === p.primaryId);
    if (i < 0) return;
    const y = tops[i];
    if (y < el.scrollTop) el.scrollTop = y - GROUP_H;
    else if (y + rowH > el.scrollTop + el.clientHeight) el.scrollTop = y + rowH - el.clientHeight + 8;
  }, [p.primaryId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Binærsøk etter første synlige element
  let lo = 0, hi = items.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (tops[mid] + (items[mid].kind === 'row' ? rowH : GROUP_H) < scroll.top) lo = mid + 1; else hi = mid; }
  const first = Math.max(0, lo - OVERSCAN);
  let last = lo; while (last < items.length && tops[last] < scroll.top + scroll.h) last++;
  last = Math.min(items.length, last + OVERSCAN);

  const accById = useMemo(() => new Map(p.accounts.map((a) => [a.id, a])), [p.accounts]);
  const catById = useMemo(() => new Map(p.categories.map((c) => [c.id, c])), [p.categories]);
  const chip = (f: Filter, label: string, Icon: typeof Mail) => (
    <button className={`chip ${p.filters.has(f) ? 'on' : ''}`} onClick={() => p.onToggleFilter(f)}>
      <Icon size={13} /> {label}
    </button>
  );

  return (
    <section className={`pane list ${p.tett ? 'tett' : ''}`} style={{ width: '100%' }}>
      <div className="list-head">
        <h2>{p.title}</h2>
        <span className="list-count">{p.messages.length}</span>
      </div>
      <div className="chips">
        {chip('unread', tl("Uleste"), Mail)}
        {chip('flagged', tl("Flagget"), Flag)}
        {chip('attachments', tl("Med vedlegg"), Paperclip)}
        {p.messages.length > 0 && <button className="chip ghost" onClick={p.onSelectAll} title="Ctrl+A">{tl("Velg alle")}</button>}
      </div>
      {p.tett && <div className="list-cols"><span /><span>{tl('Fra')}</span><span>{tl('Emne')}</span><span /><span>{tl('Dato')}</span></div>}
      <div className="list-body" role="listbox" aria-multiselectable="true" ref={body}>
        {groups.length === 0 && (
          <div className="empty" style={{ height: '100%' }}>
            <div><Inbox size={40} strokeWidth={1.3} /><div>{p.emptyHint ?? tl("Ingen meldinger her")}</div></div>
          </div>
        )}
        {groups.length > 0 && (
          <div className="vlist" style={{ height: total + 8 }}>
            {items.slice(first, last).map((it, k) => {
              const top = tops[first + k];
              if (it.kind === 'group') return (
                <div key={'g:' + it.key} className="group" style={{ top }} onClick={() => setClosed((c) => ({ ...c, [it.key]: !c[it.key] }))}>
                  {it.closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />} {it.label}
                  <span className="group-count">{it.count}</span>
                </div>
              );
              const m = it.m;
              const sel = p.selectedIds.has(m.id);
              return (
                <Row key={m.id} m={m} top={top} tett={!!p.tett} sel={sel} multi={multi} primary={p.primaryId === m.id}
                  acc={accById.get(m.accountId)} showAccount={p.showAccount}
                  cats={(m.categories ?? []).map((id) => catById.get(id)).filter(Boolean) as Category[]}
                  selectedIds={p.selectedIds} onRowClick={p.onRowClick} onCheck={p.onCheck} onContext={p.onContext} onToggle={p.onToggle} onDelete={p.onDelete} />
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

interface RowProps {
  m: Message; top: number; tett: boolean; sel: boolean; multi: boolean; primary: boolean; acc?: Account; showAccount: boolean; cats: Category[]; selectedIds: Set<string>;
  onRowClick: Props['onRowClick']; onCheck: Props['onCheck']; onContext: Props['onContext']; onToggle: Props['onToggle']; onDelete: Props['onDelete'];
}

const Row = memo(function Row({ m, top, tett, sel, multi, primary, acc, showAccount, cats, selectedIds, onRowClick, onCheck, onContext, onToggle, onDelete }: RowProps) {
  const due = m.flagged && m.flagDue ? dueText(m.flagDue) : null;
  return (
    <div
      role="option"
      aria-selected={sel}
      style={{ top }}
      className={`row ${tett ? 'tett' : ''} ${m.unread ? 'unread' : ''} ${sel ? 'selected' : ''} ${multi && sel ? 'multi' : ''} ${primary ? 'primary' : ''}`}
      onClick={(e) => onRowClick(m.id, e)}
      onContextMenu={(e) => { e.preventDefault(); onContext(m.id, e); }}
      draggable
      onDragStart={(e) => {
        const ids = sel ? [...selectedIds] : [m.id];
        e.dataTransfer.setData('text/message-ids', ids.join(','));
        e.dataTransfer.effectAllowed = 'move';
        const ghost = document.createElement('div');
        ghost.className = 'drag-ghost';
        ghost.textContent = ids.length > 1 ? tl("{0} meldinger", ids.length) : m.subject;
        document.body.appendChild(ghost);
        e.dataTransfer.setDragImage(ghost, 12, 12);
        setTimeout(() => ghost.remove());
      }}
    >
      <div
        className={`av ${sel && multi ? 'checked' : ''}`}
        style={{ background: sel && multi ? undefined : colorFor(m.from.email) }}
        onClick={(e) => { e.stopPropagation(); onCheck(m.id); }}
        title={tl("Velg")}
      >
        {sel && multi ? <Check size={18} strokeWidth={3} /> : <><span className="ini">{initials(m.from.name)}</span><span className="chk"><Check size={16} strokeWidth={3} /></span></>}
      </div>
      <div className="from">{m.unread && <span className="unread-dot" />}{m.from.name}</div>
      <div className="meta">
        <span className="icons">
          {m.attachments.length > 0 && <Paperclip size={13} />}
          {m.snoozedUntil && m.snoozedUntil > new Date() && <AlarmClock size={13} />}
          {m.flagged && <Flag size={13} className="flag-on" fill="currentColor" />}
          {m.pinned && <Pin size={13} className="pin-on" fill="currentColor" />}
        </span>
      </div>
      <div className="subj">{m.subject}</div>
      <div className="meta">
        {showAccount && acc && <span className="acc-tag" title={acc.email} style={{ background: acc.color }} />}
        <span className="time">{listTime(m.date)}</span>
      </div>
      <div className="prev">
        {cats.map((c) => <span key={c.id} className="cat" style={{ color: c.color, borderColor: c.color + '66', background: c.color + '14' }}>{c.name}</span>)}
        {due && <span className={`due ${due.overdue ? 'over' : ''}`}>{due.text}</span>}
        {m.preview}
      </div>
      <div className="acts" onClick={(e) => e.stopPropagation()}>
        <button className="mini" title={m.unread ? tl("Merk som lest") : tl("Merk som ulest")} onClick={() => onToggle(m.id, 'unread')}>
          {m.unread ? <MailOpen size={15} /> : <Mail size={15} />}
        </button>
        <button className={`mini ${m.flagged ? 'on' : ''}`} title={tl("Flagg")} onClick={() => onToggle(m.id, 'flagged')}><Flag size={15} /></button>
        <button className={`mini pin ${m.pinned ? 'on' : ''}`} title={tl("Fest")} onClick={() => onToggle(m.id, 'pinned')}><Pin size={15} /></button>
        <button className="mini" title={tl("Slett")} onClick={() => onDelete(m.id)}><Trash2 size={15} /></button>
      </div>
    </div>
  );
});
