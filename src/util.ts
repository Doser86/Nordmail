import { tl, locale } from './i18n';
import type { Message } from './types';

const palette = ['#7c5cf0', '#2f7de1', '#0e9f8a', '#d9822b', '#c2417a', '#5b6bd8', '#3d8f3d', '#b5532f', '#8a4fc7', '#2b8fb3'];

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function colorFor(key: string): string {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// Intl-formatene er dyre å lage, så de lages én gang per språk og gjenbrukes.
const fmtCache = new Map<string, Intl.DateTimeFormat>();
export function dateFmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale() + JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) { f = new Intl.DateTimeFormat(locale(), opts); fmtCache.set(key, f); }
  return f;
}
const HM: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
export function listTime(d: Date): string {
  const now = new Date();
  if (sameDay(d, now)) return dateFmt(HM).format(d);
  const diff = (now.getTime() - d.getTime()) / 86400000;
  if (diff < 7) return dateFmt({ weekday: 'short' }).format(d) + ' ' + dateFmt(HM).format(d);
  return dateFmt({ day: 'numeric', month: 'short' }).format(d);
}

export function fullTime(d: Date): string {
  return d.toLocaleString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export type Group = { key: string; label: string; items: Message[] };

export function groupMessages(list: Message[]): Group[] {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const startWeek = startToday - ((now.getDay() + 6) % 7) * 86400000;
  const groups: Group[] = [
    { key: 'pinned', label: tl("Festet"), items: [] },
    { key: 'today', label: tl("I dag"), items: [] },
    { key: 'yesterday', label: tl("I går"), items: [] },
    { key: 'week', label: tl("Tidligere denne uken"), items: [] },
    { key: 'older', label: tl("Eldre"), items: [] },
  ];
  for (const m of list) {
    const t = m.date.getTime();
    if (m.pinned) groups[0].items.push(m);
    else if (t >= startToday) groups[1].items.push(m);
    else if (t >= startYesterday) groups[2].items.push(m);
    else if (t >= startWeek) groups[3].items.push(m);
    else groups[4].items.push(m);
  }
  return groups.filter((g) => g.items.length);
}

// ---------- Datoer for flagg og utsettelse ----------
const atHour = (d: Date, h: number) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfDay = (d: Date) => atHour(d, 0);

/** Fristvalg i Outlook-stil. Frist settes til slutten av arbeidsdagen (kl. 16). */
export function dueChoices(now = new Date()): { label: string; date: Date }[] {
  const friday = addDays(now, (5 - now.getDay() + 7) % 7);
  const nextMonday = addDays(now, ((8 - now.getDay()) % 7) || 7);
  return [
    { label: tl("I dag"), date: atHour(now, 16) },
    { label: tl("I morgen"), date: atHour(addDays(now, 1), 16) },
    { label: tl("Denne uken"), date: atHour(friday, 16) },
    { label: tl("Neste uke"), date: atHour(nextMonday, 16) },
  ];
}

export function snoozeChoices(now = new Date()): { label: string; date: Date }[] {
  const later = new Date(now.getTime() + 3 * 3600000);
  const saturday = addDays(now, ((6 - now.getDay() + 7) % 7) || 7);
  const nextMonday = addDays(now, ((8 - now.getDay()) % 7) || 7);
  const t = (d: Date) => d.toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const items = [
    // «Senere i dag» bare hvis det fortsatt er i dag om tre timer
    ...(later.getDate() === now.getDate() ? [{ label: tl("Senere i dag"), date: later }] : []),
    { label: tl("I morgen"), date: atHour(addDays(now, 1), 8) },
    { label: tl("I helgen"), date: atHour(saturday, 9) },
    { label: tl("Neste uke"), date: atHour(nextMonday, 8) },
  ];
  return items.map((i) => ({ ...i, label: `${i.label} (${t(i.date)})` }));
}

/** «Forfaller i dag», «Forfalt 8. des.» osv. */
export function dueText(due: Date, now = new Date()): { text: string; overdue: boolean } {
  const d0 = startOfDay(due).getTime();
  const n0 = startOfDay(now).getTime();
  const days = Math.round((d0 - n0) / 86400000);
  if (days < 0) return { text: tl("Forfalt {0}", due.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })), overdue: true };
  if (days === 0) return { text: tl("Forfaller i dag"), overdue: false };
  if (days === 1) return { text: tl("Forfaller i morgen"), overdue: false };
  if (days < 7) return { text: tl("Forfaller {0}", due.toLocaleDateString(locale(), { weekday: 'long' })), overdue: false };
  return { text: tl("Forfaller {0}", due.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })), overdue: false };
}

// ---------- Søk med operatorer ----------
export interface ParsedSearch {
  text: string[];
  from: string[];
  to: string[];
  subject: string[];
  hasAttachment: boolean;
  unread: boolean;
  flagged: boolean;
}

/** Forstår fra:, til:, emne:, har:vedlegg, er:ulest, er:flagget. Anførselstegn holder ord sammen. */
export function parseSearch(q: string): ParsedSearch {
  const r: ParsedSearch = { text: [], from: [], to: [], subject: [], hasAttachment: false, unread: false, flagged: false };
  const tokens = q.match(/(\w+:)?("[^"]*"|\S+)/g) ?? [];
  for (const tok of tokens) {
    const m = tok.match(/^(\w+):(.*)$/);
    const val = (m ? m[2] : tok).replace(/^"|"$/g, '').toLowerCase();
    if (!val) continue;
    const key = m?.[1].toLowerCase();
    if (key === 'fra' || key === 'from') r.from.push(val);
    else if (key === 'til' || key === 'to') r.to.push(val);
    else if (key === 'emne' || key === 'subject') r.subject.push(val);
    else if ((key === 'har' || key === 'has') && /^(vedlegg|attachment)/.test(val)) r.hasAttachment = true;
    else if ((key === 'er' || key === 'is') && /^(ulest|unread)$/.test(val)) r.unread = true;
    else if ((key === 'er' || key === 'is') && /^(flagget|flagged)$/.test(val)) r.flagged = true;
    else r.text.push(m ? tok.toLowerCase() : val);
  }
  return r;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Leser et bilde, skalerer det ned til maks bredde og gir det tilbake som data-adresse. */
export async function imageToDataUrl(file: File, maxWidth = 600): Promise<{ src: string; width: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(tl("Kunne ikke lese bildet"))); i.src = url; });
    const scale = Math.min(1, maxWidth / img.naturalWidth);
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    // SVG og GIF beholdes som de er (GIF kan være animert)
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') {
      const src = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(file); });
      return { src, width: Math.min(w, maxWidth) };
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(img, 0, 0, w, h);
    const png = file.type === 'image/png' || file.type === 'image/webp';
    return { src: c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.9), width: w };
  } finally { URL.revokeObjectURL(url); }
}
