import { tl, locale, plural } from '../i18n';
import { BellOff, Loader2, AlarmClock, Archive, CheckCircle2, FileText, Flag, FolderInput, Forward, Mail, MailOpen, MoreHorizontal, Pin, Reply, ReplyAll, Tag, Trash2 } from 'lucide-react';
import type { Account, Category, Message } from '../types';
import { colorFor, dueText, fullTime, initials } from '../util';
import logo from '../assets/nordmail-icon.svg';
import { EmailFrame } from './EmailFrame';
import type { Invite } from '../backend';
import { findJoin, joinLabel } from '../meeting';
import { dateFmt } from '../util';
import { CalendarCheck, Check, CircleHelp, MapPin, Video, X as XIcon } from 'lucide-react';

type MenuKind = 'flag' | 'snooze' | 'category' | 'move' | 'more';

interface Props {
  message: Message | null;
  account: Account | null;
  categories: Category[];
  multiCount: number;
  onReply: (mode: 'reply' | 'replyAll' | 'forward') => void;
  onToggle: (field: 'unread' | 'flagged' | 'pinned') => void;
  onArchive: () => void;
  onDelete: () => void;
  onMenu: (kind: MenuKind, e: React.MouseEvent) => void;
  onCompleteFlag: () => void;
  onOpenAttachment: (index: number) => void;
  onAttachmentContext: (index: number, e: React.MouseEvent) => void;
  onBulk: (action: 'read' | 'unread' | 'flag' | 'archive' | 'delete') => void;
  onClearSelection: () => void;
  onFindFrom: (email: string) => void;
  bodyHtml: string;
  /** Antall eksterne bilder som er skjult til brukeren trykker «Vis bilder» */
  bildeSkjult?: number;
  eksterneBilder?: boolean;
  onVisBilder?: () => void;
  bodyLoading: boolean;
  bodyError?: string;
  onUnsubscribe: () => void;
  onAttachmentHover: (index: number) => void;
  onAttachmentDrag: (index: number, e: React.DragEvent) => void;
  invite?: Invite | null;
  inviteResponse?: string | null;
  inviteBusy?: boolean;
  onRespond?: (r: 'accepted' | 'tentative' | 'declined') => void;
  myEmail?: string;
}

export function ReadingPane(p: Props) {
  const m = p.message;

  if (p.multiCount > 1) {
    return (
      <section className="pane reader">
        <div className="empty">
          <div className="bulk">
            <div className="bulk-num">{p.multiCount}</div>
            <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--text)' }}>{tl("meldinger valgt")}</div>
            <div className="bulk-actions">
              <button className="s-btn" onClick={() => p.onBulk('read')}><MailOpen size={16} /> {tl("Merk som lest")}</button>
              <button className="s-btn" onClick={() => p.onBulk('unread')}><Mail size={16} /> {tl("Merk som ulest")}</button>
              <button className="s-btn" onClick={() => p.onBulk('flag')}><Flag size={16} /> {tl("Flagg")}</button>
              <button className="s-btn" onClick={(e) => p.onMenu('move', e)}><FolderInput size={16} /> {tl("Flytt til …")}</button>
              <button className="s-btn" onClick={(e) => p.onMenu('category', e)}><Tag size={16} /> {tl("Kategori …")}</button>
              <button className="s-btn" onClick={() => p.onBulk('archive')}><Archive size={16} /> {tl("Arkiver")}</button>
              <button className="s-btn danger" onClick={() => p.onBulk('delete')}><Trash2 size={16} /> {tl("Slett")}</button>
            </div>
            <button className="link-btn" onClick={p.onClearSelection}>{tl("Fjern valg (Esc)")}</button>
          </div>
        </div>
      </section>
    );
  }

  if (!m || !p.account) {
    return (
      <section className="pane reader">
        <div className="empty">
          <div>
            <img src={logo} alt="" width={64} height={64} style={{ opacity: 0.9, marginBottom: 10 }} />
            <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--text)' }}>{tl("Your mail. Your way.")}</div>
            <div style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 6 }}>{tl("Velg en e-post for å lese den")}</div>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>{tl("Høyreklikk for flere valg · Trykk")}{' '}<b>?</b> {tl("for hurtigtaster")}</div>
          </div>
        </div>
      </section>
    );
  }

  const due = m.flagged ? (m.flagDue ? dueText(m.flagDue) : { text: tl("Flagget for oppfølging"), overdue: false }) : null;
  const cats = (m.categories ?? []).map((id) => p.categories.find((c) => c.id === id)).filter(Boolean) as Category[];
  const snoozed = m.snoozedUntil && m.snoozedUntil > new Date();

  return (
    <section className="pane reader">
      <div className="msg-bar">
        <div className="seg">
          <button onClick={() => p.onReply('reply')} title={tl("Svar (Ctrl+R)")}><Reply size={16} /> {tl("Svar")}</button>
          <button onClick={() => p.onReply('replyAll')} title={tl("Svar alle (Ctrl+Shift+R)")}><ReplyAll size={16} /> {tl("Svar alle")}</button>
          <button onClick={() => p.onReply('forward')} title={tl("Videresend (Ctrl+F)")}><Forward size={16} /> {tl("Videresend")}</button>
        </div>
        <span style={{ flex: 1 }} />
        <button className="icon-btn" title={tl("Arkiver (Backspace)")} onClick={p.onArchive}><Archive size={18} /></button>
        <button className="icon-btn" title={tl("Flytt til mappe (Ctrl+Shift+V)")} onClick={(e) => p.onMenu('move', e)}><FolderInput size={18} /></button>
        <button className="icon-btn" title={tl("Slett (Delete)")} onClick={p.onDelete}><Trash2 size={18} /></button>
        <span className="bar-sep" />
        <button className="icon-btn" title={m.unread ? tl("Merk som lest (Ctrl+Q)") : tl("Merk som ulest (Ctrl+U)")} onClick={() => p.onToggle('unread')}>
          {m.unread ? <MailOpen size={18} /> : <Mail size={18} />}
        </button>
        <button className={`icon-btn ${m.flagged ? 'is-flag' : ''}`} title={tl("Flagg med frist")} onClick={(e) => p.onMenu('flag', e)}>
          <Flag size={18} fill={m.flagged ? 'currentColor' : 'none'} />
        </button>
        <button className={`icon-btn ${snoozed ? 'is-pin' : ''}`} title={tl("Utsett")} onClick={(e) => p.onMenu('snooze', e)}><AlarmClock size={18} /></button>
        <button className="icon-btn" title={tl("Kategori")} onClick={(e) => p.onMenu('category', e)}><Tag size={18} /></button>
        <button className={`icon-btn ${m.pinned ? 'is-pin' : ''}`} title={m.pinned ? tl("Løsne") : tl("Fest")} onClick={() => p.onToggle('pinned')}>
          <Pin size={18} fill={m.pinned ? 'currentColor' : 'none'} />
        </button>
        <button className="icon-btn" title={tl("Flere valg")} onClick={(e) => p.onMenu('more', e)}><MoreHorizontal size={18} /></button>
      </div>

      <div className="reader-scroll">
        {due && (
          <div className={`due-banner ${due.overdue ? 'over' : ''}`}>
            <Flag size={15} fill="currentColor" /> <span>{due.text}{m.flagDue ? ` · ${m.flagDue.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}</span>
            <span style={{ flex: 1 }} />
            <button onClick={p.onCompleteFlag}><CheckCircle2 size={15} /> {tl("Merk som fullført")}</button>
          </div>
        )}
        {snoozed && (
          <div className="due-banner snooze"><AlarmClock size={15} /> {tl("Utsatt til")}{' '}{m.snoozedUntil!.toLocaleString(locale(), { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
        )}
        <h1>{m.subject}</h1>
        {cats.length > 0 && (
          <div className="cat-row">{cats.map((c) => <span key={c.id} className="cat" style={{ color: c.color, borderColor: c.color + '66', background: c.color + '14' }}>{c.name}</span>)}</div>
        )}
        <div className="sender">
          <div className="av" style={{ background: colorFor(m.from.email) }}>{initials(m.from.name)}</div>
          <div className="who">
            <b>{m.from.name} <button className="addr" onClick={() => p.onFindFrom(m.from.email)} title={tl("Vis all e-post fra denne avsenderen")}>&lt;{m.from.email}&gt;</button></b>
            <span>{tl("Til:")}{' '}{m.to.map((t) => t.name).join(', ')}{m.cc && m.cc.length > 0 ? tl(" · Kopi: {0}", m.cc.map((t) => t.name).join(', ')) : ''}{m.bcc && m.bcc.length > 0 ? tl(" · Blindkopi: {0}", m.bcc.map((t) => t.name).join(', ')) : ''}</span>
            <span>{fullTime(m.date)}</span>
          </div>
          <span className="acc-badge" style={{ color: p.account.color, borderColor: p.account.color + '66' }}>{p.account.name}</span>
        </div>
        {m.attachments.length > 0 && (
          <div className="att-list">
            {m.attachments.map((a, i) => (
              <button className="att" key={`${a.name}${i}`} onClick={() => p.onOpenAttachment(i)} onContextMenu={(e) => { e.preventDefault(); p.onAttachmentContext(i, e); }}
                onMouseEnter={() => p.onAttachmentHover(i)} draggable onDragStart={(e) => p.onAttachmentDrag(i, e)}
                title={tl("Klikk for forhåndsvisning · dra ut for å lagre · høyreklikk for flere valg")}>
                <FileText size={20} />
                <div>{a.name}<small>{a.size}</small></div>
              </button>
            ))}
          </div>
        )}
        {m.listUnsubscribe && (
          <div className="unsub"><span>{tl("Dette er et nyhetsbrev.")}</span><button onClick={p.onUnsubscribe}><BellOff size={14} /> {tl("Meld av")}</button></div>
        )}
        {p.bodyLoading && <div className="body-loading"><Loader2 size={18} className="spin" /> {tl("Henter meldingen …")}</div>}
        {p.bodyError && <div className="c-error" style={{ margin: '16px 0' }}>{tl("Kunne ikke hente meldingen:")}{' '}{p.bodyError}</div>}
        {!p.bodyLoading && !p.bodyError && p.invite && <InviteCard invite={p.invite} response={p.inviteResponse} busy={!!p.inviteBusy} onRespond={p.onRespond} myEmail={p.myEmail} />}
        {!p.bodyLoading && !p.bodyError && !p.invite && (() => {
          const j = findJoin(p.bodyHtml);
          return j && (
            <div className="join-banner"><Video size={16} /><span style={{ flex: 1 }}>{tl('E-posten inneholder en møtelenke.')}</span>
              <button className="join-btn" onClick={() => window.open(j.url, '_blank')}><Video size={15} /> {joinLabel(j.provider)}</button></div>
          );
        })()}
        {!p.bodyLoading && !p.bodyError && !!p.bildeSkjult && (
          <div className="unsub"><span>{plural(p.bildeSkjult, 'Ett bilde er skjult for å beskytte deg.', '{0} bilder er skjult for å beskytte deg.')}</span><button onClick={p.onVisBilder}>{tl("Vis bilder")}</button></div>
        )}
        {!p.bodyLoading && !p.bodyError && (
          <EmailFrame html={p.bodyHtml} eksterne={p.eksterneBilder} />
        )}
      </div>
    </section>
  );
}

/** Kort for en kalenderinvitasjon i e-posten: tid, sted, møtelenke og svarknapper. */
function InviteCard({ invite: i, response, busy, onRespond, myEmail }: { invite: Invite; response?: string | null; busy: boolean; onRespond?: (r: 'accepted' | 'tentative' | 'declined') => void; myEmail?: string }) {
  const start = i.start ? new Date(i.start) : null;
  const end = i.end ? new Date(i.end) : null;
  const iAmOrganizer = !!myEmail && i.organizer?.email.toLowerCase() === myEmail.toLowerCase();
  const isRequest = i.method === 'REQUEST' && !iAmOrganizer;
  const cancelled = i.method === 'CANCEL';
  const isReply = i.method === 'REPLY';
  const when = start ? (i.allDay
    ? dateFmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(start)
    : `${dateFmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(start)} · ${dateFmt({ hour: '2-digit', minute: '2-digit' }).format(start)}${end ? `–${dateFmt({ hour: '2-digit', minute: '2-digit' }).format(end)}` : ''}`) : '';
  const label = { accepted: tl('Du har godtatt'), tentative: tl('Du har svart kanskje'), declined: tl('Du har avslått') } as Record<string, string>;
  const replier = isReply ? i.attendees[0] : null;
  return (
    <div className="invite-card">
      <div className="invite-date">{start && <><small>{dateFmt({ month: 'short' }).format(start)}</small><b>{start.getDate()}</b></>}</div>
      <div className="invite-title">{cancelled ? `${tl('Avlyst')}: ` : ''}{i.title}</div>
      <div className="invite-meta">
        {when && <span><CalendarCheck size={14} /> <span className="cap">{when}</span></span>}
        {i.location && !/^https:\/\//.test(i.location) && <span><MapPin size={14} /> {i.location}</span>}
        {i.organizer && <span>{tl('Fra')} {i.organizer.name || i.organizer.email}</span>}
        {i.recurring && <span>{tl('Gjentas')}</span>}
      </div>
      <div className="invite-actions">
        {i.join && !cancelled && <button className="join-btn" onClick={() => window.open(i.join!.url, '_blank')}><Video size={15} /> {joinLabel(i.join.provider)}</button>}
        {isRequest && !cancelled && onRespond && (
          <>
            <button className={`s-btn ${response === 'accepted' ? 'on' : ''}`} disabled={busy} onClick={() => onRespond('accepted')}><Check size={14} /> {tl('Godta')}</button>
            <button className={`s-btn ${response === 'tentative' ? 'on' : ''}`} disabled={busy} onClick={() => onRespond('tentative')}><CircleHelp size={14} /> {tl('Kanskje')}</button>
            <button className={`s-btn ${response === 'declined' ? 'on' : ''}`} disabled={busy} onClick={() => onRespond('declined')}><XIcon size={14} /> {tl('Avslå')}</button>
            {busy ? <span className="invite-status"><Loader2 size={13} className="spin" /> {tl('Sender svar …')}</span> : response && <span className="invite-status">{label[response]}</span>}
          </>
        )}
        {replier && <span className="invite-status">{tl('{0} har svart: {1}', replier.name || replier.email, ({ accepted: tl('Godtatt'), tentative: tl('Kanskje'), declined: tl('Avslått') } as Record<string, string>)[replier.status || ''] || replier.status || '')}</span>}
      </div>
      {i.attendees.length > 1 && !isReply && <div className="invite-note">{tl('{0} deltakere', i.attendees.length)}</div>}
    </div>
  );
}
