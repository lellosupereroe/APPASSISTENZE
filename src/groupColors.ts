import type { Group } from './types';

/**
 * Colori dei gruppi di assistenza per le liste: tinte chiare e ben distinguibili, assegnate in automatico
 * nell'ordine dei gruppi; ognuno si può cambiare a mano.
 */
export const PALETTE = [
  '#ffd6d6', '#ffe4c2', '#fff2a8', '#dff5c4', '#c8f0dc', '#c4ecf2', '#cfe0ff', '#dcd4ff',
  '#f4d0f0', '#ffd0e2', '#e8dcc8', '#d9e8a8', '#b8e6cf', '#bfd8f0', '#e6c9f5', '#f5e0d0',
];

export function groupColor(g: Group | undefined, groups: Group[]): string | null {
  if (!g || g.kind === 'jolly') return null;
  if (g.color) return g.color;
  const i = groups.filter((x) => x.kind !== 'jolly').indexOf(g);
  return i < 0 ? null : PALETTE[i % PALETTE.length];
}

/** Stessa tinta, più piena e scura: per il pallino accanto al codice. */
export function darker(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  if (max !== min) {
    const d = max - min;
    h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return `hsl(${Math.round(h)} ${max === min ? 0 : 65}% 52%)`;
}
