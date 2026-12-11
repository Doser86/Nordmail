// Språk: norsk bokmål er kildespråket. Andre språk slås opp med den norske teksten som nøkkel.
// {0}, {1} … erstattes med argumentene. Mangler en oversettelse, vises den norske teksten.
import en from '../electron/locales/en.json';

export type Lang = 'nb' | 'en';
export const LANGS: { id: Lang; name: string }[] = [
  { id: 'nb', name: 'Norsk (bokmål)' },
  { id: 'en', name: 'English' },
];
const DICTS: Record<Lang, Record<string, string> | null> = { nb: null, en };

export function systemLang(): Lang {
  const l = (typeof navigator !== 'undefined' ? navigator.languages?.[0] || navigator.language : 'nb').toLowerCase();
  return /^(nb|no|nn)\b/.test(l) ? 'nb' : 'en';
}

const KEY = 'nordmail.lang';
const stored = (): Lang | 'auto' => { try { const v = localStorage.getItem(KEY); return v === 'nb' || v === 'en' ? v : 'auto'; } catch { return 'auto'; } };
let pref: Lang | 'auto' = stored();
let current: Lang = pref === 'auto' ? systemLang() : pref;
if (typeof document !== 'undefined') document.documentElement.lang = current;
export const getLang = () => current;
export const getLangPref = () => pref;
/** Bytter språk. Vinduet lastes på nytt så alle tekster byttes. */
export function setLang(l: Lang | 'auto') {
  pref = l;
  try { if (l === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, l); } catch { /* ingen lagring */ }
  const next = l === 'auto' ? systemLang() : l;
  if (next !== current) location.reload();
}
/** Locale for dato/tid og sortering. */
export const locale = (): string => (current === 'nb' ? 'nb-NO' : (typeof navigator !== 'undefined' && navigator.language?.startsWith('en') ? navigator.language : 'en-GB'));

export function tl(key: string, ...args: unknown[]): string {
  const d = DICTS[current];
  const s = (d && d[key]) || key;
  return args.length ? s.replace(/\{(\d+)\}/g, (_, i) => String(args[+i] ?? '')) : s;
}

/** Flertall: plural(n, 'melding', 'meldinger') – oversettes som to separate nøkler. */
export const plural = (n: number, one: string, many: string) => tl(n === 1 ? one : many, n);
