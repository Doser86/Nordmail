// Møtelenker: gjenkjenning og navn. Samme mønstre som i motoren (electron/backend/meeting.cjs).
import { tl } from './i18n';

export type MeetingProvider = 'teams' | 'meet' | 'zoom' | 'jitsi' | 'webex' | 'skype';
export interface Join { provider: MeetingProvider; url: string }

const PATTERNS: { provider: MeetingProvider; re: RegExp }[] = [
  { provider: 'teams', re: /https:\/\/teams\.(?:microsoft|live)\.com\/(?:l\/meetup-join|meet)\/[^\s"'<>)\]]+/i },
  { provider: 'meet', re: /https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(?:\?[^\s"'<>)\]]*)?/i },
  { provider: 'zoom', re: /https:\/\/(?:[\w-]+\.)?zoom\.us\/(?:j|my|w|s)\/[^\s"'<>)\]]+/i },
  { provider: 'jitsi', re: /https:\/\/meet\.jit\.si\/[^\s"'<>)\]]+/i },
  { provider: 'webex', re: /https:\/\/[\w-]+\.webex\.com\/(?:meet|join|[\w-]+\/j\.php)[^\s"'<>)\]]*/i },
];

export function findJoin(...texts: (string | null | undefined)[]): Join | null {
  for (const t of texts) {
    if (!t) continue;
    const s = t.replace(/&amp;/g, '&');
    for (const p of PATTERNS) { const m = s.match(p.re); if (m) return { provider: p.provider, url: m[0].replace(/[.,;]+$/, '') }; }
  }
  return null;
}

export const providerName = (p?: string | null) => ({ teams: 'Microsoft Teams', meet: 'Google Meet', zoom: 'Zoom', jitsi: 'Jitsi', webex: 'Webex', skype: 'Skype' } as Record<string, string>)[p || ''] || tl('videomøte');
export const joinLabel = (p?: string | null) => tl('Bli med i {0}', providerName(p));

/** Gratis Jitsi-møte uten konto: et tilfeldig, vanskelig å gjette romnavn. */
export function newJitsiUrl(title: string): string {
  const slug = (title || 'Mote').normalize('NFKD').replace(/[^\w]+/g, '').slice(0, 24) || 'Mote';
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(36).padStart(2, '0')).join('');
  return `https://meet.jit.si/ViddeMail-${slug}-${rnd}`;
}
