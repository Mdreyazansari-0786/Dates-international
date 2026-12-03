import { formatINR } from '@shared';
export { formatINR };

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export const uid = () =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9-]/g, '');

export const genderLabel = (g: string) => ({ men: 'Men', women: 'Women', kids: 'Kids' })[g] ?? g;

export function formatDate(ms: number, withTime = false) {
  return new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}

/** Image URL for a colour: first image tagged with that colour, else the first image. */
export function imageFor(p: { images: { url: string; colour?: string | null }[] }, colour?: string | null) {
  return (colour && p.images.find((i) => i.colour === colour)?.url) || p.images[0]?.url || '/brand/dates-badge-512.png';
}

const RV_KEY = 'dates.recentlyViewed';
export function pushRecentlyViewed(id: string) {
  try {
    const list = JSON.parse(localStorage.getItem(RV_KEY) || '[]') as string[];
    localStorage.setItem(RV_KEY, JSON.stringify([id, ...list.filter((x) => x !== id)].slice(0, 12)));
  } catch { /* storage unavailable */ }
}
export function getRecentlyViewed(): string[] {
  try { return JSON.parse(localStorage.getItem(RV_KEY) || '[]'); } catch { return []; }
}

export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v);
    // neutralise spreadsheet formula injection
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
