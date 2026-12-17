import { useMeny } from './meny';
import { STILER, OPPSETT, type Stil, type Oppsett } from './stiler';
import { tl, plural, locale } from './i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock, Archive, Bell, CalendarDays, CheckCircle2, Copy, Eye, Download, ExternalLink, FilePlus2, Flag, FlagOff, FolderInput, FolderPlus,
  Forward, HelpCircle, Mail, MailOpen, Moon, Pencil, Pin, PinOff, RefreshCw, Reply, ReplyAll, Search, Settings, Sun, Tag,
  Trash2, UserPlus, Users, Workflow, Ban, Code2, Eraser, Loader2, FileDown, FileUp, Plus, Building2, ArrowUp, ArrowDown, EyeOff, Palette, Share2,
  ArrowLeft,
  FolderOpen,
} from 'lucide-react';
import * as data from './data/mock';
import logo from './assets/nordmail-icon.svg';
import { loadBg, saveBg, bgUrl, type BgPref } from './backgrounds';
import type { Account, Attachment, CalendarEvent, Contact, ContactGroup, Draft, Folder, Message, Person, Signature, Theme, View } from './types';
import { nm, toMessage, type AccountInfo, type Invite, type LiveCalendar, type LiveEvent, type NmEvent } from './backend';
import { FolderPane } from './components/FolderPane';
import { MessageList, type Filter } from './components/MessageList';
import { ReadingPane } from './components/ReadingPane';
import { Compose, type ComposeMode } from './components/Compose';
import { CalendarView } from './components/CalendarView';
import { ContactsView } from './components/ContactsView';
import { UpdateBanner, type UpdateInfo } from './components/UpdateBanner';
import { SettingsView, type ThemePref } from './components/SettingsView';
import { ContextMenu, type MenuItem, type MenuState } from './components/ContextMenu';
import { Dialog, type DialogState } from './components/Dialog';
import { AttachmentPreview } from './components/AttachmentPreview';
import { AccountWizard } from './components/AccountWizard';
import { EventDialog } from './components/EventDialog';
import { ShareDialog } from './components/ShareDialog';
import { dueChoices, parseSearch, snoozeChoices } from './util';

const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ikke tilgjengelig */ } },
};
const loadOppsett = (): Oppsett => {
  try { const v = localStorage.getItem('viddemail.oppsett'); return OPPSETT.some((x) => x.id === v) ? (v as Oppsett) : 'klassisk'; } catch { return 'klassisk'; }
};
const loadStil = (): Stil => {
  try { const v = localStorage.getItem('viddemail.stil'); return STILER.some((x) => x.id === v) ? (v as Stil) : 'standard'; } catch { return 'standard'; }
};
const loadThemePref = (): ThemePref => {
  try { const v = localStorage.getItem('nordmail.theme'); return v === 'light' || v === 'system' || v === 'dark' ? v : 'dark'; } catch { return 'dark'; }
};
const systemTheme = (): Theme => (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

// Standardmappene får navn på valgt språk (motoren lagrer dem på norsk).
const ROLE_NB: Record<string, string> = { inbox: 'Innboks', sent: 'Sendte elementer', drafts: 'Kladd', trash: 'Slettede elementer', junk: 'Søppelpost', archive: 'Arkiv', all: 'All e-post' };
const localFolderName = <F extends { role: string; name: string }>(f: F): F => (ROLE_NB[f.role] === f.name ? { ...f, name: tl(f.name) } : f);

export const SHORTCUTS: [string, string][] = [
  ['Ctrl+N', tl('Ny e-post')], ['Ctrl+R', tl('Svar')], ['Ctrl+Shift+R', tl('Svar alle')], ['Ctrl+F', tl('Videresend')],
  ['Ctrl+Enter', tl('Send')], [tl("Ctrl+Shift+C / Ctrl+Shift+B"), tl("Vis Kopi / Blindkopi (i skrivevinduet)")],
  [tl("Ctrl+B / Ctrl+I / Ctrl+U"), tl("Fet / kursiv / understrek (i skrivevinduet)")], ['Ctrl+K', tl("Sett inn lenke (i skrivevinduet)")],
  ['Delete', tl('Slett')], [tl("Backspace / E"), tl('Arkiver')], ['Insert', tl("Flagg / fjern flagg")], ['Ctrl+Shift+V', tl('Flytt til mappe')],
  [tl("Ctrl+Q / Ctrl+U"), tl("Merk som lest / ulest")], ['↑ ↓', tl("Forrige / neste melding")], [tl("Shift+↑ ↓"), tl('Utvid valget')],
  [tl("Ctrl+klikk / Shift+klikk"), tl('Velg flere meldinger')], ['Ctrl+A', tl('Velg alle i listen')], ['Esc', tl('Fjern valg')],
  ['F5', tl('Synkroniser alle kontoer')], [tl("Ctrl+E eller /"), tl("Søk")], ['Ctrl+,', tl('Innstillinger')], ['?', tl('Vis hurtigtaster')],
];

const SEARCH_HELP = tl("Søk: fra:navn  til:navn  emne:ord  har:vedlegg  er:ulest  er:flagget");
const UNDO_MS = 6000;

type AnyAccount = Account & Partial<AccountInfo>;

export default function App() {
  // ---------- Tema ----------
  const [themePref, setThemePref] = useState<ThemePref>(loadThemePref);
  const [sysTheme, setSysTheme] = useState<Theme>(systemTheme);
  const theme: Theme = themePref === 'system' ? sysTheme : themePref;
  const [bg, setBgState] = useState<BgPref>(loadBg);
  const setBg = (p: BgPref) => { setBgState(p); if (!saveBg(p)) setToast({ text: tl('Bildet er for stort til å lagres. Velg et mindre bilde.') }); };
  const bgImage = bgUrl(bg, theme);
  const [stil, setStil] = useState<Stil>(loadStil);
  const [oppsett, setOppsett] = useState<Oppsett>(loadOppsett);
  const [lesApen, setLesApen] = useState(false);
  const [fokusMapper, setFokusMapper] = useState(false);

  // ---------- Modus: ekte kontoer (skrivebordsappen) eller testdata ----------
  const [live, setLive] = useState<boolean>(!!nm);
  const [ready, setReady] = useState<boolean>(!nm);
  const srv = live && nm ? nm : null;

  // ---------- Data ----------
  const [accounts, setAccounts] = useState<AnyAccount[]>(nm ? [] : data.accounts);
  const [messages, setMessages] = useState<Message[]>(nm ? [] : data.messages);
  const [folders, setFolders] = useState<Folder[]>(nm ? [] : data.folders.map(localFolderName));
  const [contacts, setContacts] = useState<Contact[]>(nm ? [] : data.contacts);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [updProgress, setUpdProgress] = useState<number | null>(null);
  const [signatures, setSignaturesState] = useState<Signature[]>(data.signatures);
  const [sigDefaults, setSigDefaultsState] = useState<Record<string, string>>(nm ? {} : { jobb: 'jobb', firma: 'firma', hotmail: 'kort', gmail: 'kort' });
  const sigSaveTimer = useRef<number | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>(nm ? [] : data.events.map((e) => ({ ...e, calendarId: e.calendarId ?? `demo:${e.accountId}` })));
  const [calendars, setCalendars] = useState<LiveCalendar[]>(nm ? [] : data.accounts.map((a) => ({ id: `demo:${a.id}`, accountId: a.id, name: tl('Kalender'), color: a.color, visible: true, canEdit: true, canShare: false, isDefault: true })));
  const [calStatus, setCalStatus] = useState<Record<string, string | null>>({});
  const [shareCal, setShareCal] = useState<LiveCalendar | null>(null);
  const [bodies, setBodies] = useState<Record<string, { html: string; loading?: boolean; error?: string; invite?: Invite | null; inviteResponse?: string | null; responding?: boolean; blokkert?: number; eksterne?: boolean }>>({});
  // «Vis bilder» i en e-post der de er skjult (søppelpost, eller «Spør først» i innstillingene)
  const visBilder = (id: string) => { srv?.mail.body(id, true).then((r) => setBodies((b) => ({ ...b, [id]: { ...b[id], html: r.html, blokkert: 0, eksterne: r.eksterne } }))).catch(() => {}); };
  const [syncing, setSyncing] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ label: string; done: number; total?: number } | null>(null);
  const categories = data.categories;

  // ---------- Visning ----------
  const [view, setView] = useState<View>('mail');
  const [folderId, setFolderId] = useState('smart:all-inbox');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [primaryId, setPrimaryId] = useState<string | null>(null);
  const anchorRef = useRef<string | null>(null);
  const [filters, setFilters] = useState<Set<Filter>>(new Set());
  const [search, setSearch] = useState('');
  const [ftsIds, setFtsIds] = useState<Set<string> | null>(null);
  const [compose, setCompose] = useState<{ mode: ComposeMode; source: Message | null; to?: string; draft?: Draft } | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void; undoLabel?: string; ms?: number } | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [preview, setPreview] = useState<{ atts: Attachment[]; index: number } | null>(null);
  const [help, setHelp] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [eventDialog, setEventDialog] = useState<{ start: Date; allDay?: boolean; edit?: CalendarEvent } | null>(null);
  const [widths, setWidths] = useState(() => store.get('nordmail.widths', { folders: 270, list: 430 }));
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingSend = useRef<{ timer: number; draft: Draft } | null>(null);
  const pendingOp = useRef<{ timer: number; run: () => Promise<unknown> } | null>(null);
  const attFiles = useRef<Record<string, { url: string; file?: string; type?: string }>>({});

  const err = (e: unknown) => setToast({ text: String((e as Error)?.message || e), ms: 8000 });

  // ---------- Lasting fra motoren ----------
  const loadMail = useCallback(async () => {
    if (!nm) return;
    const [f, m] = await Promise.all([nm.mail.folders(), nm.mail.messages()]);
    setFolders(f.map(localFolderName));
    setMessages(m.map(toMessage));
  }, []);
  const toEvents = (evs: LiveEvent[]): CalendarEvent[] => evs.map((e) => ({ id: e.id, accountId: e.accountId, calendarId: e.calendarId, title: e.title, start: new Date(e.start), end: new Date(e.end),
    location: e.location, allDay: !!e.allDay, description: e.description, attendees: e.attendees, organizer: e.organizer, webLink: e.webLink, joinUrl: e.joinUrl, meetingProvider: e.meetingProvider, myResponse: e.myResponse }));
  const loadCalendar = useCallback(async () => {
    if (!nm) return;
    const [c, evs, st] = await Promise.all([nm.calendar.list(), nm.calendar.events(), nm.calendar.status()]);
    setCalendars(c); setEvents(toEvents(evs)); setCalStatus(Object.fromEntries(st.map((x) => [x.id, x.status])));
  }, []);
  const loadAll = useCallback(async () => {
    if (!nm) return;
    const [acc, sigs, tr, ct, cals, evs] = await Promise.all([
      nm.accounts.list(), nm.signatures.list(), nm.trusted.list(), nm.contacts.list(), nm.calendar.list(), nm.calendar.events(),
    ]);
    setAccounts(acc);
    if (sigs.length) setSignaturesState(sigs);
    else if (acc[0]) { const s = [{ id: 'standard', name: 'Standard', html: `${tl('Mvh')}<br>${acc[0].name}` }]; setSignaturesState(s); nm.signatures.save(s); }
    void tr;
    nm.settings.get('sigDefaults').then((d) => setSigDefaultsState((d as Record<string, string>) || {})).catch(() => {});
    setContacts(ct);
    nm.groups.list().then(setGroups).catch(() => {});
    setCalendars(cals);
    setEvents(toEvents(evs));
    nm.calendar.status().then((st) => setCalStatus(Object.fromEntries(st.map((x) => [x.id, x.status])))).catch(() => {});
    await loadMail();
  }, [loadMail]);

  useEffect(() => {
    if (!nm) return;
    nm.accounts.list().then(async (acc) => {
      if (acc.length) { await loadAll(); }
      setReady(true);
    }).catch((e) => { err(e); setReady(true); });
  }, [loadAll]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hendelser fra motoren (synk, ny e-post, fremdrift, mailto-lenker)
  const reloadTimer = useRef<number | null>(null);
  const orderSeq = useRef(0); // øker for hver flytting av kontoer
  const reloadSoon = useCallback(() => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => { loadMail().catch(() => {}); const seq = orderSeq.current; nm?.accounts.list().then((a) => { if (seq === orderSeq.current) setAccounts(a); }).catch(() => {}); }, 250);
  }, [loadMail]);
  useEffect(() => {
    if (!srv) return;
    return srv.on((e: NmEvent) => {
      if (e.type === 'folders' || e.type === 'messages') reloadSoon();
      else if (e.type === 'sync') {
        const id = String(e.accountId);
        setSyncing((s) => { const n = new Set(s); if (e.state === 'start') n.add(id); else n.delete(id); return n; });
        if (e.state === 'error') setToast({ text: tl("Synk feilet for {0}: {1}", accounts.find((a) => a.id === id)?.email ?? 'en konto', e.error), ms: 9000 });
        if (e.state !== 'start') reloadSoon();
      } else if (e.type === 'calendar') {
        loadCalendar().catch(() => {});
        if (e.status === 'error' && e.error && e.accountId) setToast({ text: tl('Kalenderen for {0} kunne ikke hentes: {1}', accounts.find((a) => a.id === e.accountId)?.email ?? '', String(e.error)), ms: 8000 });
      } else if (e.type === 'contacts') { srv.contacts.list().then(setContacts); srv.groups.list().then(setGroups); }
      else if (e.type === 'update') setUpdate(e as unknown as UpdateInfo);
      else if (e.type === 'update-progress') setUpdProgress(Number((e as unknown as { p: number }).p));
      else if (e.type === 'progress') { const p = e as unknown as { label: string; done: number; total?: number }; setProgress(p.total && p.done >= p.total ? null : p); }
      else if (e.type === 'compose') {
        const c = e as unknown as { to?: string; cc?: string; subject?: string; body?: string };
        setView('mail');
        setCompose({ mode: 'new', source: null, to: c.to, draft: c.subject || c.body || c.cc ? { accountId: accounts[0]?.id ?? '', to: c.to || '', cc: c.cc || '', bcc: '', subject: c.subject || '', html: `<div>${(c.body || '').replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]!)).replace(/\n/g, '<br>')}</div><div class="c-sig"></div>`, attachments: [] } : undefined });
      } else if (e.type === 'open-message') {
        const id = String(e.id);
        setView('mail'); setFolderId('smart:all-inbox'); setSearch(''); setSelectedIds(new Set([id])); setPrimaryId(id);
      }
    });
  }, [srv, reloadSoon, accounts]);

  // ---------- Tema, lagring, toasts ----------
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('nordmail.theme', themePref); } catch { /* */ }
  }, [theme, themePref]);
  useEffect(() => {
    document.documentElement.dataset.stil = stil;
    try { localStorage.setItem('viddemail.stil', stil); } catch { /* */ }
  }, [stil]);
  useEffect(() => {
    try { localStorage.setItem('viddemail.oppsett', oppsett); } catch { /* */ }
  }, [oppsett]);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    if (!mq) return;
    const on = () => setSysTheme(mq.matches ? 'light' : 'dark');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  useEffect(() => { store.set('nordmail.widths', widths); }, [widths]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.ms ?? UNDO_MS);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const stop = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop); };
  }, []);
  // Utsatte meldinger kommer tilbake som uleste når tiden er inne
  useEffect(() => {
    const t = setInterval(() => {
      const now = new Date();
      const due = messages.filter((m) => m.snoozedUntil && m.snoozedUntil <= now).map((m) => m.id);
      if (!due.length) return;
      setMessages((ms) => ms.map((m) => (due.includes(m.id) ? { ...m, snoozedUntil: null, unread: true } : m)));
      srv?.mail.setLocal(due, { snoozedUntil: null }).catch(() => {});
      srv?.mail.setFlags(due, { seen: false }).catch(() => {});
    }, 30000);
    return () => clearInterval(t);
  }, [messages, srv]);

  const setSignatures = (s: Signature[]) => {
    setSignaturesState(s);
    if (!srv) return;
    if (sigSaveTimer.current) clearTimeout(sigSaveTimer.current);
    sigSaveTimer.current = window.setTimeout(() => srv.signatures.save(s).catch(err), 400);
  };
  const setSigDefaults = (d: Record<string, string>) => { setSigDefaultsState(d); srv?.settings.set('sigDefaults', d).catch(err); };

  // ---------- Hjelpere ----------
  const folderById = useCallback((id: string) => folders.find((f) => f.id === id), [folders]);
  const roleFolder = (accountId: string, role: Folder['role']) => folders.find((f) => f.accountId === accountId && f.role === role);
  const accountOf = (id: string) => accounts.find((a) => a.id === id) ?? { id, name: '?', email: '', kind: 'imap' as const, color: '#888' };
  const isSnoozed = (m: Message) => !!(m.snoozedUntil && m.snoozedUntil > new Date());

  const people = useMemo<Person[]>(() => {
    const map = new Map<string, Person>();
    const own = new Set(accounts.map((a) => a.email.toLowerCase()));
    for (const c of contacts) if (c.email) map.set(c.email.toLowerCase(), { name: c.name, email: c.email });
    for (const m of messages) for (const p of [m.from, ...m.to, ...(m.cc ?? [])]) {
      const k = p.email.toLowerCase();
      if (k && !own.has(k) && !map.has(k)) map.set(k, p);
    }
    const ppl = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, locale()));
    const grp = groups.filter((g) => g.members.length).map((g) => ({ name: g.name, email: `group:${g.id}`, members: g.members.map((m) => m.email) }));
    return [...grp, ...ppl];
  }, [contacts, messages, accounts, groups]);

  const folderTitle = useMemo(() => {
    if (search.trim()) return tl("Søkeresultater");
    const smart: Record<string, string> = { 'smart:all-inbox': tl('Alle innbokser'), 'smart:unread': tl('Uleste'), 'smart:flagged': tl('Flagget'), 'smart:snoozed': tl('Utsatt') };
    if (smart[folderId]) return smart[folderId];
    if (folderId.startsWith('group:')) return tl("{0} · alle innbokser", folderId.slice(6));
    const f = folderById(folderId);
    if (!f) return '';
    return f.role === 'inbox' ? tl("Innboks · {0}", accountOf(f.accountId).name) : f.name;
  }, [folderId, search, folderById, accounts]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fulltekstsøk i hele meldingsteksten (lokal database) i skrivebordsappen
  useEffect(() => {
    if (!srv) { setFtsIds(null); return; }
    const ps = parseSearch(search);
    if (!search.trim() || !ps.text.length) { setFtsIds(null); return; }
    const t = setTimeout(() => { srv.mail.search(ps.text.join(' ')).then((ids) => setFtsIds(new Set(ids))).catch(() => setFtsIds(null)); }, 200);
    return () => clearTimeout(t);
  }, [search, srv]);

  const visible = useMemo(() => {
    const inboxIds = new Set(folders.filter((f) => f.role === 'inbox').map((f) => f.id));
    const hidden = new Set(folders.filter((f) => f.role === 'trash' || f.role === 'junk').map((f) => f.id));
    const q = search.trim();
    const ps = q ? parseSearch(q) : null;
    const has = (hay: string, needles: string[]) => needles.every((n) => hay.includes(n));
    return messages
      .filter((m) => {
        if (ps) {
          if (hidden.has(m.folderId)) return false;
          const from = `${m.from.name} ${m.from.email}`.toLowerCase();
          const to = [...m.to, ...(m.cc ?? [])].map((t) => `${t.name} ${t.email}`).join(' ').toLowerCase();
          const all = `${m.subject} ${from} ${to} ${m.preview} ${m.attachments.map((a) => a.name).join(' ')}`.toLowerCase();
          const textOk = ps.text.length === 0 || (ftsIds ? ftsIds.has(m.id) || has(all, ps.text) : has(all, ps.text));
          return textOk && has(from, ps.from) && has(to, ps.to) && has(m.subject.toLowerCase(), ps.subject)
            && (!ps.hasAttachment || m.attachments.length > 0) && (!ps.unread || m.unread) && (!ps.flagged || m.flagged);
        }
        if (folderId === 'smart:snoozed') return isSnoozed(m);
        if (isSnoozed(m)) return false;
        if (folderId === 'smart:all-inbox') return inboxIds.has(m.folderId);
        if (folderId.startsWith('group:')) { const g = folderId.slice(6); return inboxIds.has(m.folderId) && accounts.find((a) => a.id === m.accountId)?.group === g; }
        if (folderId === 'smart:unread') return m.unread && !hidden.has(m.folderId);
        if (folderId === 'smart:flagged') return m.flagged && !hidden.has(m.folderId);
        return m.folderId === folderId;
      })
      .filter((m) => (!filters.has('unread') || m.unread) && (!filters.has('flagged') || m.flagged) && (!filters.has('attachments') || m.attachments.length > 0))
      .sort((a, b) => {
        if (folderId === 'smart:flagged') {
          const ad = a.flagDue?.getTime() ?? Infinity, bd = b.flagDue?.getTime() ?? Infinity;
          if (ad !== bd) return ad - bd;
        }
        return b.date.getTime() - a.date.getTime();
      });
  }, [messages, folders, folderId, filters, search, ftsIds, accounts]);

  const selected = selectedIds.size <= 1 ? messages.find((m) => m.id === primaryId) ?? null : null;
  const showAccount = (folderId.startsWith('smart:') || folderId.startsWith('group:') || !!search.trim()) && accounts.length > 1;

  // Innholdet i valgt melding hentes ved behov (ekte e-post)
  useEffect(() => {
    if (!srv || !selected) return;
    const id = selected.id;
    if (bodies[id]) return;
    setBodies((b) => ({ ...b, [id]: { html: '', loading: true } }));
    srv.mail.body(id).then((r) => {
      setBodies((b) => ({ ...b, [id]: { html: r.html || `<pre>${r.text.replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]!))}</pre>`, invite: r.invite, inviteResponse: r.inviteResponse , blokkert: r.blokkert ?? 0, eksterne: !!r.eksterne } }));
      const fresh = toMessage(r.message);
      setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, preview: fresh.preview, attachments: fresh.attachments } : m)));
    }).catch((e) => setBodies((b) => ({ ...b, [id]: { html: '', error: String(e.message || e) } })));
  }, [selected, srv, bodies]);

  // Uleste i vindustittelen og statusfeltet
  useEffect(() => {
    const inboxIds = new Set(folders.filter((f) => f.role === 'inbox').map((f) => f.id));
    const n = messages.filter((m) => inboxIds.has(m.folderId) && m.unread && !isSnoozed(m)).length;
    document.title = n > 0 ? tl("ViddeMail ({0})", n) : 'ViddeMail';
    nm?.setUnread(n);
  }, [messages, folders]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Endringer: lokalt med en gang, mot serveren etter angrefristen ----------
  const flushPending = () => {
    const p = pendingOp.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingOp.current = null;
    p.run().catch(err).finally(reloadSoon);
  };
  const withUndo = (text: string, change: (ms: Message[]) => Message[], serverOp?: () => Promise<unknown>) => {
    const before = messages;
    setMessages(change);
    if (srv && serverOp) {
      flushPending();
      const timer = window.setTimeout(() => {
        pendingOp.current = null;
        serverOp().catch((e) => { err(e); setMessages(before); }).finally(reloadSoon);
      }, UNDO_MS);
      pendingOp.current = { timer, run: serverOp };
    }
    setToast({ text, undo: () => {
      if (pendingOp.current) { clearTimeout(pendingOp.current.timer); pendingOp.current = null; }
      setMessages(before);
    } });
  };
  const patch = (ids: string[], p: Partial<Message> | ((m: Message) => Partial<Message>)) =>
    setMessages((ms) => ms.map((m) => (ids.includes(m.id) ? { ...m, ...(typeof p === 'function' ? p(m) : p) } : m)));

  const clearSel = () => { setSelectedIds(new Set()); setPrimaryId(null); };
  const afterRemoval = (ids: string[]) => {
    if (primaryId && ids.includes(primaryId)) {
      const i = visible.findIndex((m) => m.id === primaryId);
      const next = visible.slice(i + 1).find((m) => !ids.includes(m.id)) ?? visible.slice(0, i).reverse().find((m) => !ids.includes(m.id));
      if (next && ids.length === 1) { setSelectedIds(new Set([next.id])); setPrimaryId(next.id); }
      else clearSel();
    } else setSelectedIds((s) => new Set([...s].filter((x) => !ids.includes(x))));
  };

  const setRead = (ids: string[], read: boolean) => {
    const changed = ids.filter((id) => messages.find((m) => m.id === id)?.unread === read);
    if (!changed.length) return;
    patch(changed, { unread: !read });
    srv?.mail.setFlags(changed, { seen: read }).catch(err);
  };
  const setFlag = (ids: string[], due: Date | null) => {
    patch(ids, { flagged: true, flagDue: due });
    srv?.mail.setFlags(ids, { flagged: true }).catch(err);
    srv?.mail.setLocal(ids, { flagDue: due ? due.getTime() : null }).catch(err);
    setToast({ text: due ? tl("Flagget · frist {0}", due.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'short' })) : tl("Flagget") });
  };
  const clearFlag = (ids: string[], done: boolean) => {
    const before = messages;
    patch(ids, { flagged: false, flagDue: null });
    srv?.mail.setFlags(ids, { flagged: false }).catch(err);
    srv?.mail.setLocal(ids, { flagDue: null }).catch(err);
    setToast({ text: done ? tl("Merket som fullført") : tl('Flagg fjernet'), undo: () => {
      setMessages(before);
      const was = ids.filter((id) => before.find((m) => m.id === id)?.flagged);
      srv?.mail.setFlags(was, { flagged: true }).catch(err);
      was.forEach((id) => { const d = before.find((m) => m.id === id)?.flagDue; if (d) srv?.mail.setLocal([id], { flagDue: d.getTime() }).catch(err); });
    } });
  };
  const toggleFlag = (ids: string[]) => {
    const all = ids.every((id) => messages.find((m) => m.id === id)?.flagged);
    if (all) clearFlag(ids, false); else { patch(ids, { flagged: true }); srv?.mail.setFlags(ids, { flagged: true }).catch(err); }
  };
  const toggleCategory = (ids: string[], cat: string) => {
    const all = ids.every((id) => messages.find((m) => m.id === id)?.categories?.includes(cat));
    const next = new Map(ids.map((id) => {
      const cur = messages.find((m) => m.id === id)?.categories ?? [];
      return [id, all ? cur.filter((c) => c !== cat) : [...new Set([...cur, cat])]];
    }));
    patch(ids, (m) => ({ categories: next.get(m.id) }));
    if (srv) next.forEach((c, id) => srv.mail.setLocal([id], { categories: c }).catch(err));
  };
  const setPinned = (ids: string[], pinned: boolean) => { patch(ids, { pinned }); srv?.mail.setLocal(ids, { pinned }).catch(err); };
  const snooze = (ids: string[], until: Date) => {
    afterRemoval(ids);
    withUndo(tl('Utsatt til {0}', until.toLocaleString(locale(), { weekday: 'long', hour: '2-digit', minute: '2-digit' })),
      (ms) => ms.map((m) => (ids.includes(m.id) ? { ...m, snoozedUntil: until } : m)),
      () => srv!.mail.setLocal(ids, { snoozedUntil: until.getTime() }));
  };
  const unsnooze = (ids: string[]) => { patch(ids, { snoozedUntil: null }); srv?.mail.setLocal(ids, { snoozedUntil: null }).catch(err); };

  const moveTo = (ids: string[], targetId: string, verb = 'Flyttet') => {
    const target = folderById(targetId);
    if (!target) return;
    const movable = ids.filter((id) => { const m = messages.find((x) => x.id === id); return m && m.accountId === target.accountId && m.folderId !== targetId; });
    const skipped = ids.length - movable.length;
    if (!movable.length) {
      if (skipped) setToast({ text: tl("Meldinger kan bare flyttes innenfor samme konto") });
      return;
    }
    afterRemoval(movable);
    const base = movable.length > 1 ? tl(verb === 'Arkivert' ? "Arkiverte {0} meldinger til «{1}»" : "Flyttet {0} meldinger til «{1}»", movable.length, target.name)
      : tl(verb === 'Arkivert' ? "Arkivert til «{1}»" : "Flyttet til «{1}»", movable.length, target.name);
    withUndo(base + (skipped ? ' ' + tl('({0} fra andre kontoer ble ikke flyttet)', skipped) : ''),
      (ms) => ms.map((m) => (movable.includes(m.id) ? { ...m, folderId: targetId } : m)),
      () => srv!.mail.move(movable, targetId));
  };
  const archive = (ids: string[]) => {
    const targets = ids.map((id) => { const m = messages.find((x) => x.id === id); return m ? { id, to: roleFolder(m.accountId, 'archive')?.id } : null; }).filter(Boolean) as { id: string; to?: string }[];
    const missing = targets.filter((t) => !t.to);
    const ok = targets.filter((t) => t.to) as { id: string; to: string }[];
    if (missing.length) setToast({ text: tl("Kontoen har ingen Arkiv-mappe. Lag en mappe som heter «Arkiv» eller «Archive».") });
    if (!ok.length) return;
    afterRemoval(ok.map((t) => t.id));
    withUndo(ok.length > 1 ? tl("{0} meldinger arkivert", ok.length) : tl("Arkivert"),
      (ms) => ms.map((m) => { const t = ok.find((x) => x.id === m.id); return t ? { ...m, folderId: t.to } : m; }),
      async () => { const by = new Map<string, string[]>(); ok.forEach((t) => by.set(t.to, [...(by.get(t.to) ?? []), t.id])); for (const [to, list] of by) await srv!.mail.move(list, to); });
  };
  const del = (ids: string[]) => {
    const inTrash = ids.filter((id) => { const m = messages.find((x) => x.id === id); return m && folderById(m.folderId)?.role === 'trash'; });
    const toTrash = ids.filter((id) => !inTrash.includes(id));
    afterRemoval(ids);
    withUndo(inTrash.length ? (inTrash.length > 1 ? tl('{0} meldinger slettet permanent', inTrash.length) : tl('Meldingen er slettet permanent')) : ids.length > 1 ? tl('{0} meldinger flyttet til Slettede elementer', ids.length) : tl('Flyttet til Slettede elementer'),
      (ms) => ms.filter((m) => !inTrash.includes(m.id)).map((m) => { if (!toTrash.includes(m.id)) return m; const t = roleFolder(m.accountId, 'trash'); return t ? { ...m, folderId: t.id } : m; }),
      () => srv!.mail.remove(ids));
  };

  // ---------- Mapper ----------
  const newFolder = (accountId: string, parentId?: string) => setDialog({
    title: parentId ? tl("Ny undermappe i «{0}»", folderById(parentId)?.name) : tl('Ny mappe i {0}', accountOf(accountId).name),
    input: '', placeholder: tl("Navn på mappen"), confirmLabel: tl("Opprett"),
    onConfirm: async (name) => {
      if (srv) { try { await srv.folder.create(accountId, name, parentId); await loadMail(); } catch (e) { err(e); return; } }
      else setFolders((fs) => [...fs, { id: `${accountId}:${Date.now()}`, accountId, name, role: 'custom', parentId }]);
      setToast({ text: tl("Mappen «{0}» er opprettet", name) });
    },
  });
  const renameFolder = (f: Folder) => setDialog({
    title: tl("Gi nytt navn"), input: f.name, confirmLabel: tl("Lagre"),
    onConfirm: async (name) => {
      if (srv) { try { await srv.folder.rename(f.id, name); await loadMail(); } catch (e) { err(e); } }
      else setFolders((fs) => fs.map((x) => (x.id === f.id ? { ...x, name } : x)));
    },
  });
  const descendants = (id: string): string[] => folders.filter((f) => f.parentId === id).flatMap((f) => [f.id, ...descendants(f.id)]);
  const deleteFolder = (f: Folder) => {
    const ids = [f.id, ...descendants(f.id)];
    const inside = messages.filter((m) => ids.includes(m.folderId)).map((m) => m.id);
    setDialog({
      title: tl("Slette mappen «{0}»?", f.name),
      message: inside.length ? (ids.length > 1 ? plural(inside.length, "1 melding i mappen og undermappene flyttes til Slettede elementer.", "{0} meldinger i mappen og undermappene flyttes til Slettede elementer.") : plural(inside.length, "1 melding i mappen flyttes til Slettede elementer.", "{0} meldinger i mappen flyttes til Slettede elementer.")) : tl('Mappen er tom.'),
      confirmLabel: tl("Slett mappe"), danger: true,
      onConfirm: async () => {
        const trash = roleFolder(f.accountId, 'trash')?.id;
        if (srv) {
          try {
            if (inside.length && trash) await srv.mail.move(inside, trash);
            for (const id of [...ids].reverse()) await srv.folder.delete(id);
            await loadMail();
          } catch (e) { err(e); return; }
        } else {
          setMessages((ms) => ms.map((m) => (ids.includes(m.folderId) && trash ? { ...m, folderId: trash } : m)));
          setFolders((fs) => fs.filter((x) => !ids.includes(x.id)));
        }
        if (ids.includes(folderId)) setFolderId('smart:all-inbox');
        setToast({ text: tl("Mappen «{0}» er slettet", f.name) });
      },
    });
  };
  const emptyFolder = (f: Folder) => {
    const n = messages.filter((m) => m.folderId === f.id).length;
    if (!n) { setToast({ text: tl("«{0}» er allerede tom", f.name) }); return; }
    setDialog({
      title: tl("Tømme «{0}»?", f.name), message: plural(n, "1 melding slettes permanent. Dette kan ikke angres.", "{0} meldinger slettes permanent. Dette kan ikke angres."),
      confirmLabel: tl("Tøm mappen"), danger: true,
      onConfirm: async () => {
        if (srv) { try { await srv.mail.emptyFolder(f.id); } catch (e) { err(e); return; } }
        setMessages((ms) => ms.filter((m) => m.folderId !== f.id)); clearSel(); setToast({ text: tl("«{0}» er tømt", f.name) });
      },
    });
  };
  const markAllRead = (pred: (m: Message) => boolean, label: string) => {
    const ids = messages.filter((m) => pred(m) && m.unread).map((m) => m.id);
    if (!ids.length) { setToast({ text: tl("Ingen uleste meldinger") }); return; }
    patch(ids, { unread: false });
    srv?.mail.setFlags(ids, { seen: true }).catch(err);
    setToast({ text: tl(ids.length === 1 ? "1 melding i {1} merket som lest" : "{0} meldinger i {1} merket som lest", ids.length, label), undo: () => { patch(ids, { unread: true }); srv?.mail.setFlags(ids, { seen: false }).catch(err); } });
  };

  // ---------- Kontoer: navn, avsendernavn, farge og gruppe ----------
  const updateAccount = (id: string, p: { name?: string; displayName?: string; group?: string | null; color?: string }) => {
    setAccounts((as) => as.map((a) => (a.id === id ? { ...a, ...p } : a)));
    srv?.accounts.update(id, p).catch(err);
  };
  const groupsList = [...new Set(accounts.map((a) => a.group).filter(Boolean))] as string[];
  /** Rekkefølgen slik den vises i sidepanelet: grupper først (i rekkefølge), så kontoer uten gruppe. */
  const displayOrder = (list: AnyAccount[]) => {
    const gs = [...new Set(list.map((a) => a.group).filter(Boolean))] as string[];
    return [...gs.flatMap((g) => list.filter((a) => a.group === g)), ...list.filter((a) => !a.group)];
  };
  // Ny rekkefølge vises med en gang. Den lagres i riktig rekkefølge (gruppe først, så plassering),
  // og lista leses inn på nytt etterpå, så en synk som leste lista samtidig ikke legger den gamle tilbake.
  const saveOrder = (list: AnyAccount[], groupChange?: { id: string; group: string | null }) => {
    const ordered = displayOrder(list);
    setAccounts(ordered);
    if (!srv) return;
    const seq = ++orderSeq.current;
    (async () => {
      if (groupChange) await srv.accounts.update(groupChange.id, { group: groupChange.group });
      await srv.accounts.reorder(ordered.map((a) => a.id));
      const fresh = await srv.accounts.list();
      if (seq === orderSeq.current) setAccounts(fresh);
    })().catch(err);
  };
  /** Flytt en konto foran/bak en annen (den tar da den andres gruppe), eller inn i en gruppe. */
  const moveAccount = (dragId: string, target: { accountId?: string; group?: string | null; place: 'before' | 'after' | 'end' }) => {
    const dragged = accounts.find((a) => a.id === dragId); if (!dragged) return;
    const rest = displayOrder(accounts).filter((a) => a.id !== dragId);
    let group: string | null; let at: number;
    if (target.accountId) {
      if (target.accountId === dragId) return;
      const i = rest.findIndex((a) => a.id === target.accountId); if (i < 0) return;
      group = rest[i].group ?? null; at = target.place === 'after' ? i + 1 : i;
    } else {
      group = target.group ?? null;
      const idx = rest.map((a, i) => ((a.group ?? null) === group ? i : -1)).filter((i) => i >= 0);
      at = idx.length ? idx[idx.length - 1] + 1 : rest.length;
    }
    const moved = { ...dragged, group };
    rest.splice(at, 0, moved);
    saveOrder(rest, (dragged.group ?? null) !== group ? { id: dragId, group } : undefined);
  };
  const moveGroup = (g: string, beforeGroup: string | null) => {
    if (g === beforeGroup) return;
    const ordered = displayOrder(accounts);
    const members = ordered.filter((a) => a.group === g);
    const rest = ordered.filter((a) => a.group !== g);
    const at = beforeGroup ? rest.findIndex((a) => a.group === beforeGroup) : rest.findIndex((a) => !a.group);
    rest.splice(at < 0 ? rest.length : at, 0, ...members);
    saveOrder(rest);
  };
  /** Ett steg opp eller ned innenfor samme nivå (gruppe eller uten gruppe). */
  const stepAccount = (id: string, dir: -1 | 1) => {
    const ordered = displayOrder(accounts);
    const a = ordered.find((x) => x.id === id); if (!a) return;
    const peers = ordered.filter((x) => (x.group ?? null) === (a.group ?? null));
    const j = peers.findIndex((x) => x.id === id) + dir;
    if (j < 0 || j >= peers.length) return;
    moveAccount(id, { accountId: peers[j].id, place: dir < 0 ? 'before' : 'after' });
  };
  const stepGroup = (g: string, dir: -1 | 1) => {
    const gs = groupsList; const i = gs.indexOf(g); const j = i + dir;
    if (j < 0 || j >= gs.length) return;
    if (dir < 0) moveGroup(g, gs[j]); else moveGroup(g, gs[j + 1] ?? null);
  };
  const renameAccount = (a: AnyAccount) => setDialog({
    title: tl("Gi kontoen nytt navn"), message: tl("Navnet vises bare i ViddeMail. Navnet mottakerne ser, endrer du under Innstillinger → Kontoer."),
    input: a.name, confirmLabel: tl("Lagre"), onConfirm: (name) => updateAccount(a.id, { name }),
  });
  const newGroupFor = (ids: string[]) => setDialog({
    title: tl("Ny gruppe"), message: tl("For eksempel navnet på bedriften. Kontoene i gruppen får en felles innboks."),
    input: '', placeholder: tl("Navn på gruppen"), confirmLabel: tl("Lag gruppe"),
    onConfirm: (g) => ids.forEach((id) => updateAccount(id, { group: g })),
  });
  const renameGroup = (g: string) => setDialog({
    title: tl("Gi gruppen «{0}» nytt navn", g), input: g, confirmLabel: tl("Lagre"),
    onConfirm: (n) => { accounts.filter((a) => a.group === g).forEach((a) => updateAccount(a.id, { group: n })); if (folderId === `group:${g}`) setFolderId(`group:${n}`); },
  });

  // ---------- Kontakter, utklippstavle, avsendere ----------
  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text).then(() => setToast({ text: tl("{0} kopiert", what) }), () => setToast({ text: tl("Kunne ikke kopiere") }));
  };
  const addContact = async (p: Person, accountId: string) => {
    if (contacts.some((c) => c.email?.toLowerCase() === p.email.toLowerCase())) { setToast({ text: tl("{0} finnes allerede i kontakter", p.name) }); return; }
    if (srv) { try { await srv.contacts.create(accountId, { name: p.name, email: p.email }); setContacts(await srv.contacts.list()); } catch (e) { err(e); return; } }
    else setContacts((cs) => [...cs, { id: `c-${Date.now()}`, accountId, name: p.name, email: p.email }]);
    setToast({ text: tl("{0} er lagt til i kontakter", p.name) });
  };
  const findFrom = (email: string) => { setView('mail'); setSearch(`fra:${email}`); clearSel(); };


  // ---------- Vedlegg ----------
  const resolveAttachment = async (a: Attachment): Promise<Attachment> => {
    if (a.url || !srv || a.messageId === undefined || a.index === undefined) return a;
    const key = `${a.messageId}:${a.index}`;
    if (!attFiles.current[key]) {
      const r = await srv.mail.attachment(a.messageId, a.index, 'preview');
      if (r?.url) attFiles.current[key] = { url: r.url, file: r.file, type: r.type };
    }
    const f = attFiles.current[key];
    return f ? { ...a, url: f.url, type: a.type || f.type } : a;
  };
  const openPreview = async (atts: Attachment[], index: number) => {
    try {
      setProgress({ label: tl("Henter vedlegg"), done: 0 });
      const resolved = await Promise.all(atts.map(resolveAttachment));
      setPreview({ atts: resolved, index });
    } catch (e) { err(e); } finally { setProgress(null); }
  };

  // ---------- Skrive og sende ----------
  const openCompose = (mode: ComposeMode, source: Message | null = selected) => {
    if (mode !== 'new' && !source) return;
    if (srv && source && mode !== 'new' && !bodies[source.id]?.html) {
      // sørg for at innholdet er hentet før vi siterer
      srv.mail.body(source.id).then((r) => {
        setBodies((b) => ({ ...b, [source.id]: { html: r.html } }));
        setCompose({ mode, source: { ...source, body: r.html } });
      }).catch(err);
      return;
    }
    setCompose({ mode: mode === 'new' ? 'new' : mode, source: mode === 'new' ? null : source ? { ...source, body: bodies[source.id]?.html ?? source.body } : null });
  };
  const defaultAccountId = folderId.startsWith('group:') ? accounts.find((a) => a.group === folderId.slice(6))?.id ?? accounts[0]?.id ?? ''
    : folderId.startsWith('smart:') ? accounts[0]?.id ?? '' : folderById(folderId)?.accountId ?? accounts[0]?.id ?? '';

  const finishSendDemo = (d: Draft) => {
    const acc = accountOf(d.accountId);
    const list = (v: string) => v.split(/[,;]/).map((x) => x.trim()).filter(Boolean).map((x) => people.find((p) => p.email.toLowerCase() === x.toLowerCase()) ?? { name: x, email: x });
    const text = d.html.replace(/<div class="c-sig"[\s\S]*$/, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const sentF = roleFolder(acc.id, 'sent');
    if (!sentF) return;
    setMessages((ms) => [...ms, {
      id: `sent-${Date.now()}`, accountId: acc.id, folderId: sentF.id,
      from: { name: acc.name, email: acc.email }, to: list(d.to), cc: list(d.cc), bcc: list(d.bcc),
      subject: d.subject || tl("(uten emne)"), preview: text.slice(0, 160), body: d.html, date: new Date(),
      unread: false, flagged: false, pinned: false, attachments: d.attachments,
    }]);
    setToast({ text: tl("Sendt fra {0} · testmodus, ingenting ble faktisk sendt", acc.email) });
  };
  const finishSendLive = async (d: Draft) => {
    try {
      setProgress({ label: tl("Sender"), done: 0 });
      const atts = [];
      for (const a of d.attachments) {
        const r = await resolveAttachment(a);
        if (!r.url) throw new Error(tl("Fant ikke innholdet i vedlegget «{0}»", a.name));
        atts.push({ name: a.name, type: a.type, data: new Uint8Array(await (await fetch(r.url)).arrayBuffer()) });
      }
      await srv!.mail.send(d.accountId, { ...d, attachments: atts });
      setToast({ text: tl("Sendt fra {0}", accountOf(d.accountId).email) });
      if (d.replyToId) patch([d.replyToId], { answered: true });
    } catch (e) {
      setToast({ text: tl("Sending feilet: {0}. Meldingen er åpnet igjen.", (e as Error).message), ms: 10000 });
      setCompose({ mode: 'new', source: null, draft: d });
    } finally { setProgress(null); }
  };
  const send = (d: Draft) => {
    setCompose(null);
    const timer = window.setTimeout(() => { pendingSend.current = null; if (srv) finishSendLive(d); else finishSendDemo(d); }, 5000);
    pendingSend.current = { timer, draft: d };
    setToast({
      text: tl("Sender om 5 sekunder …"), ms: 5000, undoLabel: tl('Angre sending'),
      undo: () => {
        if (!pendingSend.current) return;
        clearTimeout(pendingSend.current.timer);
        const draft = pendingSend.current.draft;
        pendingSend.current = null;
        setCompose({ mode: 'new', source: null, draft });
      },
    });
  };

  // ---------- Valg i listen ----------
  const onRowClick = (id: string, e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      setSelectedIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
      setPrimaryId(id); anchorRef.current = id;
      return;
    }
    if (e.shiftKey && anchorRef.current) {
      const a = visible.findIndex((m) => m.id === anchorRef.current), b = visible.findIndex((m) => m.id === id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        setSelectedIds(new Set(visible.slice(lo, hi + 1).map((m) => m.id)));
        setPrimaryId(id);
        return;
      }
    }
    setSelectedIds(new Set([id])); setPrimaryId(id); anchorRef.current = id;
    setRead([id], true);
  };
  const onCheck = (id: string) => {
    setSelectedIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    setPrimaryId(id); anchorRef.current = id;
  };
  const selectAll = () => { setSelectedIds(new Set(visible.map((m) => m.id))); setPrimaryId(visible[0]?.id ?? null); };
  const targetIds = (): string[] => (selectedIds.size ? [...selectedIds] : primaryId ? [primaryId] : []);

  // ---------- Menyer ----------
  const openMenu = (e: { clientX: number; clientY: number } | React.MouseEvent, items: MenuItem[]) => {
    const target = (e as React.MouseEvent).currentTarget as HTMLElement | undefined;
    if ((e as React.MouseEvent).type === 'click' && target?.getBoundingClientRect) {
      const r = target.getBoundingClientRect();
      setMenu({ x: r.left, y: r.bottom + 4, items });
    } else setMenu({ x: e.clientX, y: e.clientY, items });
  };

  const flagItems = (ids: string[]): MenuItem[] => [
    ...dueChoices().map((c) => ({ label: c.label, icon: Flag, hint: c.date.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' }), onClick: () => setFlag(ids, c.date) })),
    { label: tl("Velg dato …"), icon: CalendarDays, onClick: () => setDialog({
      title: tl("Frist for oppfølging"), input: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10), placeholder: tl("ÅÅÅÅ-MM-DD"), confirmLabel: tl("Sett frist"),
      onConfirm: (v) => { const d = new Date(`${v}T16:00`); if (isNaN(d.getTime())) setToast({ text: tl("Ugyldig dato. Bruk formatet ÅÅÅÅ-MM-DD.") }); else setFlag(ids, d); },
    }) },
    { label: tl("Uten dato"), icon: Flag, onClick: () => setFlag(ids, null) },
    'sep',
    { label: tl("Merk som fullført"), icon: CheckCircle2, onClick: () => clearFlag(ids, true) },
    { label: tl("Fjern flagg"), icon: FlagOff, onClick: () => clearFlag(ids, false) },
  ];
  const snoozeItems = (ids: string[]): MenuItem[] => {
    const any = ids.some((id) => { const m = messages.find((x) => x.id === id); return m && isSnoozed(m); });
    return [
      ...snoozeChoices().map((c) => ({ label: c.label, icon: AlarmClock, onClick: () => snooze(ids, c.date) })),
      ...(any ? ['sep' as const, { label: tl("Avbryt utsettelse"), icon: Eraser, onClick: () => unsnooze(ids) }] : []),
    ];
  };
  const categoryItems = (ids: string[]): MenuItem[] => categories.map((c) => ({
    label: c.name, color: c.color, checked: ids.length > 0 && ids.every((id) => messages.find((m) => m.id === id)?.categories?.includes(c.id)),
    onClick: () => toggleCategory(ids, c.id),
  }));
  const moveItems = (ids: string[]): MenuItem[] => {
    const accs = new Set(ids.map((id) => messages.find((m) => m.id === id)?.accountId));
    if (accs.size !== 1) return [{ label: tl("Meldingene er fra ulike kontoer"), disabled: true }];
    const acc = [...accs][0]!;
    const current = new Set(ids.map((id) => messages.find((m) => m.id === id)?.folderId));
    const depth = (f: Folder): number => (f.parentId && folderById(f.parentId) ? 1 + depth(folderById(f.parentId)!) : 0);
    const order = (pid?: string): Folder[] => folders.filter((f) => f.accountId === acc && (f.parentId ?? undefined) === pid).flatMap((f) => [f, ...order(f.id)]);
    return [
      ...order(undefined).map((f) => ({ label: `${'   '.repeat(depth(f))}${f.name}`, disabled: current.size === 1 && current.has(f.id), onClick: () => moveTo(ids, f.id) })),
      'sep',
      { label: tl("Ny mappe …"), icon: FolderPlus, onClick: () => newFolder(acc) },
    ];
  };

  const messageMenu = (id: string, e: React.MouseEvent) => {
    let ids: string[];
    if (selectedIds.has(id)) ids = [...selectedIds];
    else { ids = [id]; setSelectedIds(new Set([id])); setPrimaryId(id); anchorRef.current = id; }
    const one = ids.length === 1 ? messages.find((m) => m.id === ids[0])! : null;
    const msgs = ids.map((x) => messages.find((m) => m.id === x)!).filter(Boolean);
    const anyUnread = msgs.some((m) => m.unread);
    const allPinned = msgs.every((m) => m.pinned);
    openMenu(e, [
      ...(one ? [
        { label: tl("Svar"), icon: Reply, shortcut: 'Ctrl+R', onClick: () => openCompose('reply', one) },
        { label: tl("Svar alle"), icon: ReplyAll, shortcut: 'Ctrl+Shift+R', onClick: () => openCompose('replyAll', one) },
        { label: tl("Videresend"), icon: Forward, shortcut: 'Ctrl+F', onClick: () => openCompose('forward', one) },
        'sep' as const,
      ] : [{ label: tl("{0} meldinger valgt", ids.length), disabled: true }, 'sep' as const]),
      anyUnread
        ? { label: tl("Merk som lest"), icon: MailOpen, shortcut: 'Ctrl+Q', onClick: () => setRead(ids, true) }
        : { label: tl("Merk som ulest"), icon: Mail, shortcut: 'Ctrl+U', onClick: () => setRead(ids, false) },
      { label: tl("Flagg"), icon: Flag, submenu: flagItems(ids) },
      { label: tl("Kategori"), icon: Tag, submenu: categoryItems(ids) },
      { label: tl("Utsett"), icon: AlarmClock, submenu: snoozeItems(ids) },
      { label: allPinned ? tl("Løsne") : tl("Fest øverst"), icon: allPinned ? PinOff : Pin, onClick: () => setPinned(ids, !allPinned) },
      'sep',
      { label: tl("Flytt til"), icon: FolderInput, shortcut: 'Ctrl+Shift+V', submenu: moveItems(ids) },
      { label: tl("Arkiver"), icon: Archive, shortcut: 'Backspace', onClick: () => archive(ids) },
      { label: tl("Slett"), icon: Trash2, shortcut: 'Delete', danger: true, onClick: () => del(ids) },
      'sep',
      { label: ids.length > 1 ? tl("Lagre {0} meldinger som .eml …", ids.length) : tl('Lagre som .eml …'), icon: FileDown, disabled: !srv, hint: srv ? undefined : tl('skrivebordsappen'), onClick: () => srv!.archive.exportEml(ids).then((r) => r && setToast({ text: tl(r.count === 1 ? "1 fil lagret i {1}" : "{0} filer lagret i {1}", r.count, r.dir) })).catch(err) },
      ...(one ? [
        { label: tl("Kopier avsenderadresse"), icon: Copy, onClick: () => copy(one.from.email, tl("Adressen")) },
        { label: tl("Legg avsender til i kontakter"), icon: UserPlus, onClick: () => addContact(one.from, one.accountId) },
        { label: tl("Vis all e-post fra avsender"), icon: Search, onClick: () => findFrom(one.from.email) },
        { label: tl("Lag regel fra meldingen …"), icon: Workflow, disabled: !srv, onClick: () => quickRule(one) },
      ] : []),
    ]);
  };

  const quickRule = (m: Message) => {
    const sameAcc = folders.filter((f) => f.accountId === m.accountId && f.role !== 'inbox');
    setDialog({
      title: tl("Flytt e-post fra {0} automatisk", m.from.email),
      message: tl("Skriv navnet på mappen (finnes: {0}{1}). Finnes den ikke, opprettes den.", sameAcc.map((f) => f.name).slice(0, 8).join(', '), sameAcc.length > 8 ? ' …' : ''),
      input: '', placeholder: tl("Mappenavn"), confirmLabel: tl("Lag regel"),
      onConfirm: async (name) => {
        try {
          let target = sameAcc.find((f) => f.name.toLowerCase() === name.toLowerCase())?.id;
          if (!target) { target = await srv!.folder.create(m.accountId, name); await loadMail(); }
          await srv!.rules.save({ name: tl("Fra {0} → {1}", m.from.email, name), accountId: m.accountId, enabled: true, matchAll: true, conditions: [{ field: 'from', op: 'contains', value: m.from.email }], actions: [{ type: 'move', value: target }], stop: false });
          const inbox = roleFolder(m.accountId, 'inbox');
          const n = inbox ? await srv!.rules.run(inbox.id) : 0;
          setToast({ text: plural(n, 'Regelen er laget og flyttet 1 melding', "Regelen er laget og flyttet {0} meldinger") });
          reloadSoon();
        } catch (e) { err(e); }
      },
    });
  };

  const folderMenu = (f: Folder, e: React.MouseEvent) => openMenu(e, [
    { label: tl("Merk alle som lest"), icon: MailOpen, onClick: () => markAllRead((m) => m.folderId === f.id, `«${f.name}»`) },
    { label: tl("Ny undermappe …"), icon: FolderPlus, onClick: () => newFolder(f.accountId, f.id) },
    ...(f.role === 'custom' ? [{ label: tl("Gi nytt navn …"), icon: Pencil, onClick: () => renameFolder(f) }] : []),
    ...(srv ? [
      'sep' as const,
      { label: tl("Synkroniser mappen"), icon: RefreshCw, onClick: () => srv.mail.sync(f.accountId).catch(err) },
      { label: tl("Eksporter som mbox …"), icon: FileDown, onClick: () => srv.archive.exportMbox(f.id).then((r) => r && setToast({ text: tl("{0} meldinger eksportert", r.count) })).catch(err) },
      { label: tl("Importer e-post hit …"), icon: FileUp, onClick: () => srv.archive.importFiles(f.id).then((r) => r && setToast({ text: tl("Importert {0} meldinger{1}", r.imported, r.failed ? `, ${r.failed} feilet` : '') })).catch(err) },
      { label: tl('Kjør regler på mappen'), icon: Workflow, onClick: () => srv.rules.run(f.id).then((n) => setToast({ text: plural(n, 'Reglene traff 1 melding', "Reglene traff {0} meldinger") })).catch(err) },
    ] : []),
    ...(f.role === 'trash' || f.role === 'junk' ? ['sep' as const, { label: tl("Tøm mappen"), icon: Trash2, danger: true, onClick: () => emptyFolder(f) }] : []),
    ...(f.role === 'custom' ? ['sep' as const, { label: tl("Slett mappe"), icon: Trash2, danger: true, onClick: () => deleteFolder(f) }] : []),
  ]);

  const sigFor = (accountId: string) => signatures.find((s) => s.id === sigDefaults[accountId]) ?? signatures[0];
  const accountMenu = (a: AnyAccount, e: React.MouseEvent) => openMenu(e, [
    { label: tl("Gi nytt navn …"), icon: Pencil, onClick: () => renameAccount(a) },
    { label: tl("Flytt opp"), icon: ArrowUp, onClick: () => stepAccount(a.id, -1) },
    { label: tl("Flytt ned"), icon: ArrowDown, onClick: () => stepAccount(a.id, 1) },
    { label: tl("Gruppe"), icon: Building2, submenu: [
      ...groupsList.map((g) => ({ label: g, checked: a.group === g, onClick: () => updateAccount(a.id, { group: g }) })),
      ...(groupsList.length ? ['sep' as const] : []),
      { label: tl("Ny gruppe …"), icon: Plus, onClick: () => newGroupFor([a.id]) },
      ...(a.group ? [{ label: tl("Ta ut av gruppen"), icon: Eraser, onClick: () => updateAccount(a.id, { group: null }) }] : []),
    ] },
    'sep',
    { label: tl("Synkroniser nå"), icon: RefreshCw, onClick: () => (srv ? srv.mail.sync(a.id).catch(err) : setToast({ text: tl("{0}: testdata, ingenting å synkronisere", a.name) })) },
    { label: tl("Merk alle som lest"), icon: MailOpen, onClick: () => markAllRead((m) => m.accountId === a.id, a.name) },
    { label: tl("Ny mappe …"), icon: FolderPlus, onClick: () => newFolder(a.id) },
    'sep',
    { label: tl("Skriv ny fra denne kontoen"), icon: FilePlus2, onClick: () => setCompose({ mode: 'new', source: null, draft: { accountId: a.id, to: '', cc: '', bcc: '', subject: '', html: `<div><br></div><div class="c-sig">${sigFor(a.id)?.html ?? ''}</div>`, attachments: [] } }) },
    { label: tl("Kontoinnstillinger"), icon: Settings, onClick: () => setView('settings') },
  ]);

  const groupMenu = (g: string, e: React.MouseEvent) => {
    const members = accounts.filter((a) => a.group === g);
    openMenu(e, [
      { label: tl("Skriv ny"), icon: FilePlus2, onClick: () => { setFolderId(`group:${g}`); setCompose({ mode: 'new', source: null }); } },
      { label: tl("Merk alle som lest"), icon: MailOpen, onClick: () => markAllRead((m) => members.some((a) => a.id === m.accountId), g) },
      ...(srv ? [{ label: tl("Synkroniser gruppen"), icon: RefreshCw, onClick: () => members.forEach((a) => srv.mail.sync(a.id).catch(err)) }] : []),
      'sep',
      { label: tl("Gi gruppen nytt navn …"), icon: Pencil, onClick: () => renameGroup(g) },
      { label: tl("Flytt gruppen opp"), icon: ArrowUp, onClick: () => stepGroup(g, -1) },
      { label: tl("Flytt gruppen ned"), icon: ArrowDown, onClick: () => stepGroup(g, 1) },
      { label: tl("Fjern gruppen"), icon: Eraser, onClick: () => { members.forEach((a) => updateAccount(a.id, { group: null })); if (folderId === `group:${g}`) setFolderId('smart:all-inbox'); setToast({ text: tl("Gruppen «{0}» er fjernet. Kontoene er beholdt.", g) }); } },
    ]);
  };

  const attachmentMenu = (atts: Attachment[], i: number, e: React.MouseEvent) => {
    const a = atts[i];
    const msgId = a.messageId;
    const saveLocal = (x: Attachment) => { if (!x.url) return; const link = document.createElement('a'); link.href = x.url; link.download = x.name; link.click(); };
    openMenu(e, [
      { label: tl("Forhåndsvis"), icon: Eye, onClick: () => openPreview(atts, i) },
      ...(srv && msgId && a.index !== undefined ? [
        { label: tl("Åpne i standardprogram"), icon: ExternalLink, onClick: () => srv.mail.attachment(msgId, a.index!, 'open').catch(err) },
        { label: tl("Lagre som …"), icon: Download, onClick: () => srv.mail.attachment(msgId, a.index!, 'save').then((r) => r?.saved && setToast({ text: tl("Lagret i {0}", r.saved) })).catch(err) },
        ...(atts.length > 1 ? [{ label: tl("Lagre alle ({0}) …", atts.length), icon: Download, onClick: () => srv.mail.saveAllAttachments(msgId).then((r) => r && setToast({ text: tl("{0} vedlegg lagret i {1}", r.saved, r.dir) })).catch(err) }] : []),
      ] : [
        { label: tl("Lagre som …"), icon: Download, disabled: !a.url, onClick: () => saveLocal(a) },
      ]),
      'sep',
      { label: tl("Kopier filnavn"), icon: Copy, onClick: () => copy(a.name, tl("Filnavnet")) },
    ]);
  };

  const readerMenu = (kind: 'flag' | 'snooze' | 'category' | 'move' | 'more', e: React.MouseEvent) => {
    const ids = targetIds();
    if (!ids.length) return;
    const one = messages.find((m) => m.id === ids[0])!;
    if (kind === 'flag') return openMenu(e, flagItems(ids));
    if (kind === 'snooze') return openMenu(e, snoozeItems(ids));
    if (kind === 'category') return openMenu(e, categoryItems(ids));
    if (kind === 'move') return openMenu(e, moveItems(ids));
    openMenu(e, [
      { label: tl("Kopier avsenderadresse"), icon: Copy, onClick: () => copy(one.from.email, tl("Adressen")) },
      { label: tl("Kopier emne"), icon: Copy, onClick: () => copy(one.subject, tl("Emnet")) },
      { label: tl("Legg avsender til i kontakter"), icon: UserPlus, onClick: () => addContact(one.from, one.accountId) },
      { label: tl("Vis all e-post fra avsender"), icon: Search, onClick: () => findFrom(one.from.email) },
      'sep',
      { label: tl("Lagre som .eml …"), icon: FileDown, disabled: !srv, onClick: () => srv!.archive.exportEml([one.id]).then((r) => r && setToast({ text: tl("Lagret i {0}", r.dir) })).catch(err) },
      { label: tl("Vis kilde"), icon: Code2, disabled: !srv, onClick: () => srv!.mail.source(one.id).then((src) => {
        const url = URL.createObjectURL(new Blob([src], { type: 'text/plain' }));
        setPreview({ atts: [{ name: `${one.subject}.eml.txt`, size: `${Math.round(src.length / 1024)} kB`, type: 'text/plain', url }], index: 0 });
      }).catch(err) },
      { label: tl("Lag regel fra meldingen …"), icon: Workflow, disabled: !srv, onClick: () => quickRule(one) },
      ...(one.listUnsubscribe ? [{ label: tl("Meld av nyhetsbrevet"), icon: Ban, onClick: () => unsubscribe(one) }] : []),
    ]);
  };

  const unsubscribe = (m: Message) => {
    srv?.mail.unsubscribe(m.id).then((r) => {
      if (r && typeof r === 'object' && 'mailto' in r) {
        const u = new URL(String((r as { mailto: string }).mailto));
        setCompose({ mode: 'new', source: null, draft: { accountId: m.accountId, to: decodeURIComponent(u.pathname), cc: '', bcc: '', subject: u.searchParams.get('subject') || 'unsubscribe', html: '<div>unsubscribe</div>', attachments: [] } });
      } else setToast({ text: tl("Avmeldingssiden er åpnet i nettleseren") });
    }).catch(err);
  };

  const contactMenu = (c: Contact, e: React.MouseEvent) => openMenu(e, [
    ...(c.email ? [
      { label: tl("Send e-post"), icon: Mail, onClick: () => setCompose({ mode: 'new', source: null, to: c.email }) },
      { label: tl("Vis e-post fra kontakten"), icon: Search, onClick: () => findFrom(c.email) },
      'sep' as const,
      { label: tl("Kopier e-postadresse"), icon: Copy, onClick: () => copy(c.email, tl("Adressen")) },
    ] : []),
    ...(c.phone ? [{ label: tl("Kopier telefonnummer"), icon: Copy, onClick: () => copy(c.phone!, tl("Nummeret")) }] : []),
    'sep',
    { label: tl("Slett kontakt"), icon: Trash2, danger: true, onClick: () => deleteContact(c) },
  ]);

  const installUpdate = async () => {
    if (!srv) return;
    setUpdProgress(0);
    try {
      const r = await srv.update.install();
      if (r.upToDate) setToast({ text: tl("Du har siste versjon") });
      else if (r.how === 'opened') setToast({ text: tl("Installasjonen er startet. Følg veiledningen, og start ViddeMail på nytt etterpå."), ms: 15000 });
      else if (r.how === 'appimage') setToast({ text: tl("Den nye versjonen ligger i Nedlastinger. Start den derfra."), ms: 15000 });
      else if (r.file) setToast({ text: tl("Filen er lastet ned til Nedlastinger. Dobbeltklikk den for å installere."), ms: 15000 });
      setUpdate(null);
    } catch (e) { err(e); }
    setUpdProgress(null);
  };
  const checkUpdate = async () => {
    if (!srv) return;
    try { const u = await srv.update.check(true); if (u) setUpdate(u); else setToast({ text: tl("Du har siste versjon") }); } catch (e) { err(e); }
  };

  const deleteContact = (c: Contact) => setDialog({
    title: tl("Slette {0}?", c.name),
    message: c.provider === 'graph' ? tl("Kontakten slettes også fra Microsoft-kontoen.") : c.provider === 'carddav' ? tl("Kontakten slettes også fra kontaktserveren.") : undefined,
    confirmLabel: tl("Slett"), danger: true,
    onConfirm: async () => {
      if (srv) { try { await srv.contacts.delete(c.id); setContacts(await srv.contacts.list()); } catch (e) { err(e); return; } }
      else setContacts((cs) => cs.filter((x) => x.id !== c.id));
      setToast({ text: tl("{0} er slettet fra kontakter", c.name) });
    },
  });
  const saveContact = async (id: string | null, accountId: string | null, c: Partial<Contact>) => {
    try {
      if (srv) { if (id) await srv.contacts.update(id, c); else await srv.contacts.create(accountId, c); setContacts(await srv.contacts.list()); }
      else if (id) setContacts((cs) => cs.map((x) => (x.id === id ? { ...x, ...c } : x)));
      else setContacts((cs) => [...cs, { id: `c-${Date.now()}`, accountId: accountId ?? '', name: c.name!, email: c.email ?? '', ...c, provider: 'local' } as Contact]);
      setToast({ text: id ? tl("Kontakten er lagret") : tl("{0} er lagt til i kontakter", c.name ?? '') });
      return true;
    } catch (e) { err(e); return false; }
  };
  const saveGroup = async (g: Partial<ContactGroup>) => {
    try {
      let id = g.id ?? null;
      if (srv) { id = await srv.groups.save(g); setGroups(await srv.groups.list()); }
      else { id = id ?? `grp-${Date.now()}`; const ng = { id, name: g.name!, color: g.color ?? null, members: g.members ?? [] }; setGroups((x) => [...x.filter((y) => y.id !== id), ng]); }
      setToast({ text: tl("Gruppen «{0}» er lagret", g.name ?? '') });
      return id;
    } catch (e) { err(e); return null; }
  };
  const deleteGroup = (g: ContactGroup) => setDialog({
    title: tl("Slette gruppen «{0}»?", g.name), message: tl("Kontaktene i gruppen slettes ikke."), confirmLabel: tl("Slett"), danger: true,
    onConfirm: async () => { if (srv) { try { await srv.groups.remove(g.id); setGroups(await srv.groups.list()); } catch (e) { err(e); } } else setGroups((x) => x.filter((y) => y.id !== g.id)); },
  });

  const deleteEvent = (ev: CalendarEvent) => setDialog({
    title: tl("Slette «{0}»?", ev.title), message: tl("Avtalen slettes fra kalenderen på serveren."), confirmLabel: tl("Slett"), danger: true,
    onConfirm: () => srv!.calendar.delete(ev.id).then(() => { setEvents((x) => x.filter((y) => y.id !== ev.id)); setToast({ text: tl("Avtalen er slettet") }); loadCalendar().catch(() => {}); }).catch(err),
  });
  const eventMenu = (ev: CalendarEvent, e: React.MouseEvent) => openMenu(e, [
    { label: ev.title, disabled: true },
    'sep',
    ...(ev.webLink ? [{ label: tl('Åpne i Outlook på nett'), icon: ExternalLink, onClick: () => window.open(ev.webLink!, '_blank') }] : []),
    { label: tl("Slett avtale"), icon: Trash2, danger: true, disabled: !srv, onClick: () => deleteEvent(ev) },
  ]);
  const toggleCalendar = (id: string, visible: boolean) => { setCalendars((cs) => cs.map((c) => (c.id === id ? { ...c, visible } : c))); srv?.calendar.setLocal(id, { visible }).catch(err); };
  const CAL_COLORS: [string, string][] = [['#6366f1', 'Indigo'], ['#8b5cf6', 'Lilla'], ['#3b82f6', 'Blå'], ['#14b8a6', 'Turkis'], ['#10b981', 'Grønn'], ['#f59e0b', 'Oransje'], ['#ef4444', 'Rød'], ['#ec4899', 'Rosa']];
  const calendarMenu = (c: LiveCalendar, e: React.MouseEvent) => openMenu(e, [
    { label: c.name, disabled: true },
    'sep',
    { label: c.visible ? tl('Skjul kalenderen') : tl('Vis kalenderen'), icon: c.visible ? EyeOff : Eye, onClick: () => toggleCalendar(c.id, !c.visible) },
    { label: tl('Vis bare denne'), icon: Eye, onClick: () => calendars.forEach((x) => toggleCalendar(x.id, x.id === c.id)) },
    { label: tl('Farge'), icon: Palette, submenu: CAL_COLORS.map(([col, name]) => ({ label: tl(name), color: col, checked: c.color === col, onClick: () => { setCalendars((cs) => cs.map((x) => (x.id === c.id ? { ...x, color: col } : x))); srv?.calendar.setLocal(c.id, { color: col }).catch(err); } })) },
    ...(c.canShare ? ['sep' as const, { label: tl('Del kalenderen …'), icon: Share2, onClick: () => setShareCal(c) }] : []),
  ]);
  const respondInvite = (id: string, r: 'accepted' | 'tentative' | 'declined') => {
    if (!srv) { setBodies((b) => ({ ...b, [id]: { ...b[id], inviteResponse: r } })); return; }
    setBodies((b) => ({ ...b, [id]: { ...b[id], responding: true } }));
    srv.mail.respondInvite(id, r).then((res) => {
      setBodies((b) => ({ ...b, [id]: { ...b[id], responding: false, inviteResponse: r } }));
      const what = { accepted: tl('Du har godtatt invitasjonen'), tentative: tl('Du har svart kanskje'), declined: tl('Du har avslått invitasjonen') }[r];
      setToast({ text: res.added ? `${what}. ${tl('Avtalen ligger i kalenderen.')}` : `${what}. ${tl('Arrangøren har fått svaret.')}` });
      loadCalendar().catch(() => {});
    }).catch((e) => { setBodies((b) => ({ ...b, [id]: { ...b[id], responding: false } })); err(e); });
  };
  const connectCalendar = (accountId: string) => {
    const a = accounts.find((x) => x.id === accountId); if (!a || !srv) return;
    setToast({ text: tl('Logg inn i nettleseren for å gi ViddeMail tilgang til kalenderen …'), ms: 8000 });
    // e-posten ligger et annet sted: bare kalenderen kobles til Microsoft, e-postinnloggingen røres ikke
    (a.auth === 'oauth' ? srv.accounts.oauth('microsoft', a.email, a.id) : srv.calendar.connectMicrosoft(a.id)).then(() => setToast({ text: tl('Kalenderen er koblet til. Henter avtaler …') })).catch(err);
  };

  // ---------- Hurtigtaster ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (compose || dialog || preview || menu || wizard || eventDialog) return;
      const t = e.target as HTMLElement;
      const typing = t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'e') { e.preventDefault(); searchRef.current?.focus(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); setView('settings'); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'n') { e.preventDefault(); openCompose('new'); return; }
      if (e.key === 'F5') { e.preventDefault(); srv?.mail.sync().catch(err); return; }
      if (typing) { if (e.key === 'Escape') t.blur(); return; }
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); return; }
      if (e.key === '?') { setHelp((h) => !h); return; }
      if (e.key === 'Escape') { if (help) setHelp(false); else if (selectedIds.size > 1) { setSelectedIds(new Set(primaryId ? [primaryId] : [])); } else if (search) setSearch(''); return; }
      if (view !== 'mail') return;
      if ((e.ctrlKey || e.metaKey) && k === 'a') { e.preventDefault(); selectAll(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k') {
        e.preventDefault();
        const i = visible.findIndex((m) => m.id === primaryId);
        const n = e.key === 'ArrowDown' || e.key === 'j' ? Math.min(visible.length - 1, i + 1) : Math.max(0, i - 1);
        const next = visible[n];
        if (!next) return;
        if (e.shiftKey) { setSelectedIds((s) => new Set([...s, next.id])); setPrimaryId(next.id); }
        else { setSelectedIds(new Set([next.id])); setPrimaryId(next.id); anchorRef.current = next.id; setRead([next.id], true); }
        return;
      }
      const ids = targetIds();
      if (!ids.length) return;
      const one = ids.length === 1 ? messages.find((m) => m.id === ids[0]) ?? null : null;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 'r') { e.preventDefault(); if (one) openCompose('replyAll', one); }
      else if ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 'v') {
        e.preventDefault();
        const el = document.querySelector('.reader .msg-bar, .reader .bulk') as HTMLElement | null;
        const r = el?.getBoundingClientRect();
        setMenu({ x: r ? r.left + r.width / 2 - 100 : 400, y: r ? r.top + 50 : 200, items: moveItems(ids) });
      }
      else if ((e.ctrlKey || e.metaKey) && k === 'r') { e.preventDefault(); if (one) openCompose('reply', one); }
      else if ((e.ctrlKey || e.metaKey) && k === 'f') { e.preventDefault(); if (one) openCompose('forward', one); }
      else if ((e.ctrlKey || e.metaKey) && k === 'q') { e.preventDefault(); setRead(ids, true); }
      else if ((e.ctrlKey || e.metaKey) && k === 'u') { e.preventDefault(); setRead(ids, false); }
      else if (e.key === 'Delete') del(ids);
      else if (e.key === 'Backspace' || k === 'e') archive(ids);
      else if (e.key === 'Insert') toggleFlag(ids);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---------- Justerbare paneler ----------
  const splitter = (key: 'folders' | 'list', min: number, max: number) => (
    <div
      className="splitter"
      title={tl("Dra for å endre bredden · dobbeltklikk for standard")}
      onDoubleClick={() => setWidths((w) => ({ ...w, [key]: key === 'folders' ? 270 : 430 }))}
      onPointerDown={(e) => {
        const startX = e.clientX, start = widths[key];
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        const move = (ev: PointerEvent) => setWidths((w) => ({ ...w, [key]: Math.min(max, Math.max(min, start + ev.clientX - startX)) }));
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing'); };
        document.body.classList.add('resizing');
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      }}
    />
  );

  const toggleFilter = (f: Filter) => setFilters((s) => { const n = new Set(s); if (n.has(f)) n.delete(f); else n.add(f); return n; });
  const ids = targetIds();
  const noAccounts = live && ready && accounts.length === 0;
  const calColor = (e: CalendarEvent) => (e.calendarId ? calendars.find((c) => c.id === e.calendarId)?.color : undefined) ?? accountOf(e.accountId).color;
  const body = selected ? (srv ? bodies[selected.id] : { html: selected.body }) : undefined;

  const menyEn = ids.length === 1 ? messages.find((m) => m.id === ids[0]) ?? null : null;
  useMeny({
    ny: () => { setView('mail'); openCompose('new'); }, svar: !!menyEn && (() => openCompose('reply', menyEn)), svarAlle: !!menyEn && (() => openCompose('replyAll', menyEn)),
    videresend: !!menyEn && (() => openCompose('forward', menyEn)), synk: !!srv && (() => { srv.mail.sync().catch(err); }),
    importer: () => setView('settings'), innstillinger: () => setView('settings'), sok: () => { setView('mail'); setTimeout(() => searchRef.current?.focus(), 0); },
    epost: () => setView('mail'), kalender: () => setView('calendar'), kontakter: () => setView('contacts'), hurtigtaster: () => setHelp(true),
  });

  if (!ready) {
    return <div className="boot"><img src={logo} alt="" width={64} height={64} /><Loader2 size={20} className="spin" /></div>;
  }

  // De tre delene av e-postvisningen. Oppsettet (Innstillinger → Utseende) bestemmer bare hvor de står.
  const mappeDel = (
    <FolderPane
      accounts={accounts} folders={folders} messages={messages} selected={folderId} syncing={syncing}
      onSelect={(id) => { setFolderId(id); clearSel(); setSearch(''); setLesApen(false); setFokusMapper(false); }}
      onDropMessages={(mids, fid) => moveTo(mids, fid)}
      onCompose={() => openCompose('new')}
      onFolderContext={folderMenu}
      onAccountContext={accountMenu}
      onGroupContext={groupMenu}
      onMoveAccount={moveAccount}
      onMoveGroup={moveGroup}
    />
  );
  const listeDel = (
    <MessageList
      title={folderTitle} messages={visible} accounts={accounts} categories={categories} showAccount={showAccount}
      selectedIds={selectedIds} primaryId={primaryId} filters={filters} onToggleFilter={toggleFilter}
      onRowClick={(id, e) => { onRowClick(id, e); if (!e.ctrlKey && !e.metaKey && !e.shiftKey) setLesApen(true); }} tett={oppsett === 'tabell'} onCheck={onCheck} onContext={messageMenu}
      onToggle={(id, f) => (f === 'flagged' ? toggleFlag([id]) : f === 'unread' ? setRead([id], !!messages.find((m) => m.id === id)?.unread) : setPinned([id], !messages.find((m) => m.id === id)?.pinned))}
      onDelete={(id) => del([id])} onSelectAll={selectAll}
      emptyHint={srv && syncing.size ? tl("Henter e-post …") : undefined}
    />
  );
  const leseDel = (
    <ReadingPane
      invite={selected ? bodies[selected.id]?.invite : null}
      inviteResponse={selected ? bodies[selected.id]?.inviteResponse : null}
      inviteBusy={selected ? !!bodies[selected.id]?.responding : false}
      myEmail={selected ? accountOf(selected.accountId).email : undefined}
      onRespond={(r) => respondInvite(selected!.id, r)}
      message={selected}
      account={selected ? accountOf(selected.accountId) : null}
      categories={categories}
      multiCount={selectedIds.size}
      bodyHtml={body?.html ?? ''}
      bildeSkjult={body?.blokkert ?? 0}
      eksterneBilder={!!body?.eksterne}
      onVisBilder={() => selected && visBilder(selected.id)}
      bodyLoading={!!body?.loading}
      bodyError={body?.error}
      onUnsubscribe={() => selected && unsubscribe(selected)}
      onReply={(mode) => openCompose(mode)}
      onToggle={(f) => selected && (f === 'flagged' ? toggleFlag([selected.id]) : f === 'unread' ? setRead([selected.id], selected.unread) : setPinned([selected.id], !selected.pinned))}
      onArchive={() => archive(ids)}
      onDelete={() => del(ids)}
      onMenu={readerMenu}
      onCompleteFlag={() => selected && clearFlag([selected.id], true)}
      onOpenAttachment={(i) => selected && openPreview(selected.attachments, i)}
      onAttachmentContext={(i, e) => selected && attachmentMenu(selected.attachments, i, e)}
      onAttachmentHover={(i) => { if (selected && srv) resolveAttachment(selected.attachments[i]).catch(() => {}); }}
      onAttachmentDrag={(i, e) => {
        const a = selected?.attachments[i];
        const f = a && a.messageId !== undefined && attFiles.current[`${a.messageId}:${a.index}`]?.file;
        if (f && nm?.startDrag) { e.preventDefault(); nm.startDrag(f); }
      }}
      onBulk={(a) => {
        if (a === 'read') setRead(ids, true);
        else if (a === 'unread') setRead(ids, false);
        else if (a === 'flag') { patch(ids, { flagged: true }); srv?.mail.setFlags(ids, { flagged: true }).catch(err); }
        else if (a === 'archive') archive(ids);
        else del(ids);
      }}
      onClearSelection={() => setSelectedIds(new Set(primaryId ? [primaryId] : []))}
      onFindFrom={findFrom}
    />
  );
  return (
    <div className={`app ${bgImage ? 'has-bg' : ''}`} style={bgImage ? ({ '--app-bg': `url("${bgImage}")`, '--bg-dim': bg.dim / 100 } as React.CSSProperties) : undefined}>
      <aside className="rail">
        <button className={`rail-btn ${view === 'mail' ? 'active' : ''}`} title={tl("E-post")} onClick={() => setView('mail')}><Mail size={21} /></button>
        <button className={`rail-btn ${view === 'calendar' ? 'active' : ''}`} title={tl("Kalender")} onClick={() => setView('calendar')}><CalendarDays size={21} /></button>
        <button className={`rail-btn ${view === 'contacts' ? 'active' : ''}`} title={tl("Kontakter")} onClick={() => setView('contacts')}><Users size={21} /></button>
        <span className="spacer" />
        <button className="rail-btn" title={theme === 'dark' ? tl('Lyst tema') : tl("Mørkt tema")} onClick={() => setThemePref(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
        <button className={`rail-btn ${view === 'settings' ? 'active' : ''}`} title={tl("Innstillinger (Ctrl+,)")} onClick={() => setView('settings')}><Settings size={20} /></button>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="brand"><img src={logo} alt="" width={26} height={26} /> ViddeMail</div>
          <label className="search">
            <Search size={16} color="var(--text-3)" />
            <input ref={searchRef} value={search} onChange={(e) => { setSearch(e.target.value); if (view !== 'contacts') { setView('mail'); clearSel(); } }}
              placeholder={view === 'contacts' ? tl("Søk i kontakter") : tl("Søk")} />
            {search ? <button className="mini" title={tl("Tøm søket (Esc)")} onClick={() => setSearch('')}>×</button> : <kbd>Ctrl+E</kbd>}
          </label>
          <span className="grow" />
          {srv && accounts.length > 0 && (
            <button className="icon-btn" title={syncing.size ? tl("Synkroniserer …") : tl("Synkroniser alle kontoer (F5)")} onClick={() => srv.mail.sync().catch(err)}>
              {syncing.size ? <Loader2 size={18} className="spin" /> : <RefreshCw size={18} />}
            </button>
          )}
          <button className="icon-btn" title={tl("Hurtigtaster (?)")} onClick={() => setHelp(true)}><HelpCircle size={19} /></button>
          <button className="icon-btn" title={accounts.some((a) => a.lastError) ? tl("Noen kontoer har problemer – se Innstillinger") : tl("Varsler")} onClick={() => accounts.some((a) => a.lastError) && setView('settings')}>
            <Bell size={19} />{accounts.some((a) => a.lastError) && <span className="bell-dot" />}
          </button>
          <div className="avatar-me" title={accounts[0]?.name}>{(accounts[0]?.name || 'N').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase()}</div>
        </header>
        <div style={{ height: 10 }} />

        <div className={`content ${view === 'mail' && !noAccounts ? 'mail' : ''}`}>
          {view === 'mail' && noAccounts && (
            <section className="pane reader">
              <div className="empty">
                <div className="welcome">
                  <img src={logo} alt="" width={88} height={88} />
                  <h1>{tl("Velkommen til ViddeMail")}</h1>
                  <p>{tl("Your mail. Your way. Legg til e-postkontoen din for å komme i gang. ViddeMail finner innstillingene selv.")}</p>
                  <button className="s-btn primary big" onClick={() => setWizard(true)}><Plus size={17} /> {tl("Legg til konto")}</button>
                  <button className="link-btn" onClick={() => { setLive(false); setAccounts(data.accounts); setFolders(data.folders.map(localFolderName)); setMessages(data.messages); setContacts(data.contacts); setEvents(data.events); }}>{tl("Utforsk med testdata først")}</button>
                </div>
              </div>
            </section>
          )}
          {view === 'mail' && !noAccounts && oppsett === 'klassisk' && (
            <>
              <div style={{ width: widths.folders, flex: 'none', display: 'flex', minHeight: 0 }}>{mappeDel}</div>
              {splitter('folders', 200, 420)}
              <div style={{ width: widths.list, flex: 'none', display: 'flex', minHeight: 0 }}>{listeDel}</div>
              {splitter('list', 320, 720)}
              {leseDel}
            </>
          )}
          {view === 'mail' && !noAccounts && oppsett === 'tabell' && (
            <>
              <div style={{ width: widths.folders, flex: 'none', display: 'flex', minHeight: 0 }}>{mappeDel}</div>
              {splitter('folders', 200, 420)}
              <div className="oppsett-stabel">
                <div className="oppsett-tabell-liste">{listeDel}</div>
                {leseDel}
              </div>
            </>
          )}
          {view === 'mail' && !noAccounts && oppsett === 'enkolonne' && (
            <>
              <div style={{ width: widths.folders, flex: 'none', display: 'flex', minHeight: 0 }}>{mappeDel}</div>
              {splitter('folders', 200, 420)}
              {lesApen && selected ? (
                <div className="oppsett-stabel">
                  <button className="oppsett-tilbake" onClick={() => setLesApen(false)}><ArrowLeft size={16} /> {tl('Tilbake til listen')}</button>
                  {leseDel}
                </div>
              ) : <div style={{ flex: 1, minWidth: 0, display: 'flex', minHeight: 0 }}>{listeDel}</div>}
            </>
          )}
          {view === 'mail' && !noAccounts && oppsett === 'fokus' && (
            <>
              <button className={`oppsett-mapper-knapp ${fokusMapper ? 'on' : ''}`} title={tl('Mapper')} onClick={() => setFokusMapper((x) => !x)}><FolderOpen size={18} /></button>
              {fokusMapper && <div className="oppsett-mapper-lag">{mappeDel}</div>}
              <div style={{ width: 360, flex: 'none', display: 'flex', minHeight: 0 }}>{listeDel}</div>
              <div style={{ width: 10, flex: 'none' }} />
              {leseDel}
            </>
          )}
          {view === 'calendar' && (
            <CalendarView events={events} calendars={calendars} accounts={accounts} calStatus={calStatus} colorOf={calColor} live={!!srv}
              canCreate={!srv || calendars.some((c) => c.canEdit !== false)}
              onCreate={(start, allDay) => (srv ? setEventDialog({ start, allDay }) : setToast({ text: tl("Nye avtaler lagres i skrivebordsappen med tilkoblet kalender") }))}
              onEventContext={eventMenu} onDelete={deleteEvent} onToggleCalendar={toggleCalendar} onCalendarContext={calendarMenu}
              onEdit={(e) => setEventDialog({ start: e.start, allDay: e.allDay, edit: e })}
              onRespond={(e, r) => { setToast({ text: tl('Sender svaret …') }); srv?.calendar.respond(e.id, r).then(() => { setToast({ text: tl('Svaret er sendt') }); loadCalendar().catch(() => {}); }).catch(err); }}
              onCopyLink={(url) => { navigator.clipboard.writeText(url).then(() => setToast({ text: tl('Møtelenken er kopiert') })).catch(err); }}
              onShare={(c) => setShareCal(c)} onConnect={connectCalendar}
              onRefresh={() => { setToast({ text: tl('Henter kalendere …') }); srv?.calendar.sync().catch(err); }} />
          )}
          {view === 'settings' && (
            <SettingsView live={!!srv} accounts={accounts} folders={folders} categories={categories} signatures={signatures} onSignatures={setSignatures} sigDefaults={sigDefaults} onSigDefaults={setSigDefaults}
              themePref={themePref} onThemePref={setThemePref} oppsett={oppsett} onOppsett={setOppsett} stil={stil} onStil={(x) => { setStil(x); if (x !== 'standard' && bg.id !== 'eget') setBg({ ...bg, id: 'rolig' }); }} theme={theme} bg={bg} onBg={setBg} shortcuts={SHORTCUTS} version={__APP_VERSION__} syncing={syncing}
              onAddAccount={() => setWizard(true)} onAccountsChanged={() => loadAll()} onUpdateAccount={updateAccount} onCheckUpdate={checkUpdate} toast={(text) => setToast({ text, ms: 8000 })} />
          )}
          {view === 'contacts' && (
            <ContactsView contacts={contacts} groups={groups} accounts={accounts} people={people} search={search}
              onMail={(to) => setCompose({ mode: 'new', source: null, to })}
              onContext={contactMenu} onSaveContact={saveContact} onDeleteContact={deleteContact} onSaveGroup={saveGroup} onDeleteGroup={deleteGroup} />
          )}
        </div>
      </div>

      {compose && (
        <Compose
          mode={compose.mode} source={compose.source} prefillTo={compose.to} draft={compose.draft}
          accounts={accounts} defaultAccountId={defaultAccountId} signatures={signatures} people={people} sigDefaults={sigDefaults}
          onClose={() => setCompose(null)} onSend={send}
          onPreview={(atts, index) => openPreview(atts, index)}
        />
      )}

      {help && (
        <div className="compose-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setHelp(false)}>
          <div className="help">
            <h3>{tl("Hurtigtaster")}</h3>
            <table><tbody>{SHORTCUTS.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
            <p className="help-search">{SEARCH_HELP}</p>
          </div>
        </div>
      )}

      {wizard && <AccountWizard onClose={() => setWizard(false)}
        onAdded={async () => { setWizard(false); setLive(true); setToast({ text: tl("Kontoen er lagt til. Henter e-post …") }); await loadAll(); setView('mail'); }} />}
      {eventDialog && <EventDialog start={eventDialog.start} allDay={eventDialog.allDay} edit={eventDialog.edit} calendars={calendars} people={people} onClose={() => setEventDialog(null)}
        onSave={(cal, ev) => {
          const endres = eventDialog.edit;
          setEventDialog(null);
          if (endres) {
            setToast({ text: tl('Lagrer endringene …') });
            srv?.calendar.update(endres.id, ev).then(() => { setToast({ text: tl('Avtalen er endret') }); loadCalendar().catch(() => {}); }).catch(err);
            return;
          }
          setToast({ text: ev.attendees?.length ? tl('Lagrer og sender invitasjoner …') : tl('Lagrer avtalen …') });
          srv?.calendar.create(cal, ev).then(() => { setToast({ text: ev.attendees?.length ? tl('Avtalen er lagret, og invitasjonene er sendt') : tl("Avtalen er lagret") }); loadCalendar().catch(() => {}); }).catch(err);
        }} />}
      {shareCal && <ShareDialog calendar={shareCal} onClose={() => setShareCal(null)} toast={(t) => setToast({ text: t })} />}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {dialog && <Dialog d={dialog} onClose={() => setDialog(null)} />}
      {preview && <AttachmentPreview attachments={preview.atts} index={preview.index} onClose={() => setPreview(null)} />}

      {progress && (
        <div className="progress-pill"><Loader2 size={15} className="spin" /> {progress.label}{progress.total ? tl(" {0} av {1}", progress.done, progress.total) : progress.done ? ` ${progress.done}` : ' …'}</div>
      )}
      {update && (
        <UpdateBanner info={update} progress={updProgress} onInstall={installUpdate} onLater={() => setUpdate(null)}
          onSkip={() => { srv?.update.skip(update.version); setUpdate(null); }} />
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && <button onClick={() => { toast.undo!(); setToast(null); }}>{toast.undoLabel ?? tl("Angre")}</button>}
        </div>
      )}
    </div>
  );
}
