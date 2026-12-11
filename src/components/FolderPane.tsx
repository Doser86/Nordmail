import { tl, locale } from '../i18n';
import { useRef, useState } from 'react';
import { Building2, Loader2, AlarmClock, Archive, Ban, ChevronDown, ChevronRight, FilePen, Flag, Folder as FolderIcon, Inbox, Mail, Send, SquarePen, Star, Trash2 } from 'lucide-react';
import type { Account, Folder, FolderRole, Message } from '../types';

const roleIcon: Record<FolderRole | 'all', typeof Inbox> = {
  inbox: Inbox, drafts: FilePen, sent: Send, archive: Archive, junk: Ban, trash: Trash2, custom: FolderIcon, all: Archive,
};
const ROLE_ORDER: Record<string, number> = { inbox: 0, drafts: 1, sent: 2, archive: 3, junk: 4, trash: 5, all: 6, custom: 7 };

interface Props {
  accounts: Account[];
  folders: Folder[];
  messages: Message[];
  selected: string;
  onSelect: (id: string) => void;
  onDropMessages: (messageIds: string[], folderId: string) => void;
  onCompose: () => void;
  onFolderContext: (folder: Folder, e: React.MouseEvent) => void;
  onAccountContext: (account: Account, e: React.MouseEvent) => void;
  onGroupContext: (group: string, e: React.MouseEvent) => void;
  onMoveAccount: (dragId: string, target: { accountId?: string; group?: string | null; place: 'before' | 'after' | 'end' }) => void;
  onMoveGroup: (group: string, beforeGroup: string | null) => void;
  syncing?: Set<string>;
}

const isActive = (m: Message) => !(m.snoozedUntil && m.snoozedUntil > new Date());

export function FolderPane({ accounts, folders, messages, selected, onSelect, onDropMessages, onCompose, onFolderContext, onAccountContext, onGroupContext, onMoveAccount, onMoveGroup, syncing }: Props) {
  // Flytting av kontoer og grupper med musa. Bruker vanlige musehendelser, ikke systemets dra og slipp,
  // så det virker likt på alle Linux-skrivebord (X11 og Wayland).
  const [accDrop, setAccDrop] = useState<{ id: string; place: 'before' | 'after' | 'into' } | null>(null);
  const [dragging, setDragging] = useState<{ kind: 'account' | 'group'; id: string; label: string; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const startMove = (e: React.PointerEvent, kind: 'account' | 'group', id: string, label: string) => {
    if (e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY; let active = false; let target: { id: string; place: 'before' | 'after' | 'into' } | null = null;
    const findTarget = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y) as HTMLElement | null;
      if (!el) return null;
      const end = el.closest('[data-drop-end]');
      if (end) return { id: '__end', place: 'into' as const };
      if (kind === 'account') {
        const blk = el.closest('[data-acc-id]') as HTMLElement | null;
        if (blk) { const r = blk.getBoundingClientRect(); return { id: blk.dataset.accId!, place: (y < r.top + r.height / 2 ? 'before' : 'after') as 'before' | 'after' }; }
        const grp = el.closest('[data-group]') as HTMLElement | null;
        if (grp) return { id: 'group:' + grp.dataset.group, place: 'into' as const };
      } else {
        const grp = el.closest('[data-group]') as HTMLElement | null;
        if (grp) { const r = grp.getBoundingClientRect(); return { id: 'group:' + grp.dataset.group, place: (y < r.top + r.height / 2 ? 'before' : 'after') as 'before' | 'after' }; }
      }
      return null;
    };
    const move = (ev: PointerEvent) => {
      if (!active && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      active = true;
      target = findTarget(ev.clientX, ev.clientY);
      if (target && kind === 'account' && target.id === id) target = null;
      setAccDrop(target);
      setDragging({ kind, id, label, x: ev.clientX, y: ev.clientY });
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', esc);
      document.body.classList.remove('moving-account');
      setDragging(null); setAccDrop(null);
      if (!active) return;
      suppressClick.current = true; setTimeout(() => { suppressClick.current = false; }, 0);
      if (!target) return;
      if (kind === 'account') {
        if (target.id === '__end') onMoveAccount(id, { group: null, place: 'end' });
        else if (target.id.startsWith('group:')) onMoveAccount(id, { group: target.id.slice(6), place: 'end' });
        else onMoveAccount(id, { accountId: target.id, place: target.place as 'before' | 'after' });
      } else {
        const order = [...new Set(accounts.map((a) => a.group).filter(Boolean))] as string[];
        if (target.id === '__end') onMoveGroup(id, null);
        else if (target.id.startsWith('group:')) {
          const g = target.id.slice(6); const i = order.indexOf(g);
          onMoveGroup(id, target.place === 'before' ? g : (order[i + 1] ?? null));
        }
      }
    };
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { active = false; target = null; up(); } };
    document.body.classList.add('moving-account');
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', esc);
  };
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dropOver, setDropOver] = useState<string | null>(null);

  const unreadIn = (folderId: string) => messages.filter((m) => m.folderId === folderId && m.unread && isActive(m)).length;
  const totalIn = (folderId: string) => messages.filter((m) => m.folderId === folderId).length;
  const inboxIds = folders.filter((f) => f.role === 'inbox').map((f) => f.id);
  const hidden = new Set(folders.filter((f) => f.role === 'trash' || f.role === 'junk').map((f) => f.id));
  const smart = [
    { id: 'smart:all-inbox', name: tl('Alle innbokser'), icon: Inbox, count: messages.filter((m) => inboxIds.includes(m.folderId) && m.unread && isActive(m)).length },
    { id: 'smart:unread', name: tl('Uleste'), icon: Mail, count: messages.filter((m) => m.unread && !hidden.has(m.folderId) && isActive(m)).length },
    { id: 'smart:flagged', name: tl('Flagget'), icon: Flag, count: messages.filter((m) => m.flagged && !hidden.has(m.folderId)).length },
    { id: 'smart:snoozed', name: tl('Utsatt'), icon: AlarmClock, count: messages.filter((m) => !isActive(m)).length },
  ];

  const item = (f: Folder, depth = 0) => {
    const Icon = roleIcon[f.role] ?? FolderIcon;
    // Søppelpost og kladd viser totalt antall, som de fleste e-postprogram
    const count = f.role === 'junk' || f.role === 'drafts' ? totalIn(f.id) : f.role === 'sent' || f.role === 'trash' ? 0 : unreadIn(f.id);
    return (
      <button
        key={f.id}
        className={`f-item ${selected === f.id ? 'active' : ''} ${dropOver === f.id ? 'drop-target' : ''}`}
        style={{ ['--pl' as string]: `${10 + depth * 24}px`, paddingLeft: 'var(--pl)' } as React.CSSProperties}
        onClick={() => onSelect(f.id)}
        onContextMenu={(e) => { e.preventDefault(); onFolderContext(f, e); }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('text/message-ids')) { e.preventDefault(); setDropOver(f.id); } }}
        onDragLeave={() => setDropOver(null)}
        onDrop={(e) => { setDropOver(null); const ids = e.dataTransfer.getData('text/message-ids'); if (ids) onDropMessages(ids.split(','), f.id); }}
      >
        <Icon size={17} strokeWidth={1.7} />
        <span className="name">{f.name}</span>
        {count > 0 && <span className={`count ${f.role === 'junk' || f.role === 'drafts' ? 'muted' : ''}`}>{count}</span>}
      </button>
    );
  };

  const tree = (accountFolders: Folder[], parentId: string | undefined, depth: number): React.ReactNode[] =>
    accountFolders.filter((f) => (f.parentId ?? undefined) === parentId).sort((a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || a.name.localeCompare(b.name, locale())).flatMap((f) => [item(f, depth), ...tree(accountFolders, f.id, depth + 1)]);

  return (
    <nav className="pane folders" style={{ width: '100%' }}>
      <button className="compose-btn" onClick={onCompose} title={tl("Ny e-post (Ctrl+N)")}>
        <SquarePen size={18} /> {tl("Skriv ny")}
      </button>
      <div className="folders-scroll">
        <div className="f-section" onClick={() => setCollapsed((c) => ({ ...c, fav: !c.fav }))}>
          {collapsed.fav ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          <Star size={14} /> {tl("Favoritter")}
        </div>
        {!collapsed.fav && smart.map((s) => (
          <button key={s.id} className={`f-item ${selected === s.id ? 'active' : ''}`} onClick={() => onSelect(s.id)}>
            <s.icon size={17} strokeWidth={1.7} />
            <span className="name">{s.name}</span>
            {s.count > 0 && <span className="count">{s.count}</span>}
          </button>
        ))}

        {(() => {
          const groups = [...new Set(accounts.map((a) => a.group).filter(Boolean))] as string[];
          const accountBlock = (a: Account, nested: boolean) => {
            const own = folders.filter((f) => f.accountId === a.id);
            return (
              <div key={a.id} data-acc-id={a.id} className={`acc-block ${accDrop?.id === a.id ? 'drop-' + accDrop.place : ''} ${dragging?.kind === 'account' && dragging.id === a.id ? 'dragging' : ''}`} style={{ marginTop: nested ? 2 : 10 }}>
                <div className={`f-section acc-head ${nested ? 'nested' : ''}`} onClick={() => { if (suppressClick.current) return; setCollapsed((c) => ({ ...c, [a.id]: !c[a.id] })); }}
                  title={`${a.name} · ${a.email}`} onContextMenu={(e) => { e.preventDefault(); onAccountContext(a, e); }}
                  onPointerDown={(e) => startMove(e, 'account', a.id, a.name)}>
                  {collapsed[a.id] ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                  <span className="acc-dot" style={{ background: a.color }} />
                  <span className="acc-name">{a.name}</span>
                  {syncing?.has(a.id) && <Loader2 size={13} className="spin acc-sync" />}
                </div>
                {!collapsed[a.id] && <div className={nested ? 'nested-folders' : ''}>{tree(own, undefined, 0)}</div>}
              </div>
            );
          };
          return (
            <>
              {groups.map((g) => {
                const members = accounts.filter((a) => a.group === g);
                const inboxes = new Set(folders.filter((f) => f.role === 'inbox' && members.some((a) => a.id === f.accountId)).map((f) => f.id));
                const unread = messages.filter((m) => inboxes.has(m.folderId) && m.unread && isActive(m)).length;
                const key = `group:${g}`;
                return (
                  <div key={key} data-group={g} className={`acc-group ${accDrop?.id === key ? 'drop-' + accDrop.place : ''} ${dragging?.kind === 'group' && dragging.id === g ? 'dragging' : ''}`}>
                    <div className="f-section group-head" onClick={() => { if (suppressClick.current) return; setCollapsed((c) => ({ ...c, [key]: !c[key] })); }} onContextMenu={(e) => { e.preventDefault(); onGroupContext(g, e); }}
                      onPointerDown={(e) => startMove(e, 'group', g, g)}>
                      {collapsed[key] ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                      <Building2 size={15} />
                      <span className="acc-name">{g}</span>
                      <span className="group-n">{members.length}</span>
                    </div>
                    {!collapsed[key] && (
                      <>
                        <button className={`f-item ${selected === key ? 'active' : ''}`} style={{ paddingLeft: 24 }} onClick={() => onSelect(key)}>
                          <Inbox size={17} strokeWidth={1.7} />
                          <span className="name" title={`${tl("Alle innbokser i")} ${g}`}>{tl("Alle innbokser")}</span>
                          {unread > 0 && <span className="count">{unread}</span>}
                        </button>
                        {members.map((a) => accountBlock(a, true))}
                      </>
                    )}
                  </div>
                );
              })}
              {accounts.filter((a) => !a.group).map((a) => accountBlock(a, false))}
              {/* Slipp her for å ta en konto ut av gruppen, eller legge en gruppe nederst */}
              <div data-drop-end="1" className={`acc-dropzone ${accDrop?.id === '__end' ? 'on' : ''} ${dragging ? 'visible' : ''}`} />
              {dragging && <div className="move-ghost" style={{ left: dragging.x + 14, top: dragging.y + 10 }}>{dragging.label}</div>}
            </>
          );
        })()}
      </div>
      {/* Fjellryggen fra logoen, som en stille signatur nederst i panelet */}
      <svg className="ridge" viewBox="0 0 260 70" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 70 L0 52 L38 30 L58 40 L96 12 L122 32 L146 22 L184 46 L212 28 L260 50 L260 70 Z" fill="var(--ridge-back)" />
        <path d="M0 70 L0 60 L30 48 L70 58 L110 36 L150 56 L196 44 L230 58 L260 52 L260 70 Z" fill="var(--ridge-front)" />
      </svg>
    </nav>
  );
}
