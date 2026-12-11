// Bakgrunner bak vinduet. Fjelltopper med snø er standard. Valget lagres på maskinen.
import fjellNatt from './assets/bg/fjell-natt.svg';
import fjellDag from './assets/bg/fjell-dag.svg';
import nordlys from './assets/bg/nordlys.svg';
import fjordNatt from './assets/bg/fjord-natt.svg';
import fjordDag from './assets/bg/fjord-dag.svg';
import type { Theme } from './types';

export type BgId = 'fjell' | 'nordlys' | 'fjord' | 'rolig' | 'eget';
export interface BgPref { id: BgId; dim: number; image: string | null }

export const BACKGROUNDS: { id: Exclude<BgId, 'eget'>; name: string; preview: (t: Theme) => string | null }[] = [
  { id: 'fjell', name: 'Fjelltopper', preview: (t) => (t === 'dark' ? fjellNatt : fjellDag) },
  { id: 'nordlys', name: 'Nordlys', preview: () => nordlys },
  { id: 'fjord', name: 'Fjord', preview: (t) => (t === 'dark' ? fjordNatt : fjordDag) },
  { id: 'rolig', name: 'Rolig', preview: () => null },
];

const KEY = 'nordmail.background';
export function loadBg(): BgPref {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && typeof v.id === 'string') return { id: v.id, dim: Number(v.dim) || 0, image: v.image || null };
  } catch { /* */ }
  return { id: 'fjell', dim: 0, image: null };
}
export function saveBg(p: BgPref): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}
export function bgUrl(p: BgPref, theme: Theme): string | null {
  if (p.id === 'eget') return p.image;
  return BACKGROUNDS.find((b) => b.id === p.id)?.preview(theme) ?? null;
}

/** Eget bilde: skaleres ned til maks 2560 px bredde og lagres som JPEG, så det tar lite plass. */
export function imageFileToBg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 2560 / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bilde')); };
    img.src = url;
  });
}
