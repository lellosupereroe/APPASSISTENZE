import type { Coord, Group, Placement, Zone } from './types';

const DEG = Math.PI / 180;

/** Angoli del rettangolo della piazzola, in senso antiorario, a partire da quello in basso a sinistra. */
export function rectCorners(p: Placement, length: number, width: number): Coord[] {
  const c = Math.cos(p.rot * DEG);
  const s = Math.sin(p.rot * DEG);
  const hl = length / 2;
  const hw = width / 2;
  const local: Coord[] = [
    [-hl, -hw],
    [hl, -hw],
    [hl, hw],
    [-hl, hw],
  ];
  return local.map(([lx, ly]) => [p.x + lx * c - ly * s, p.y + lx * s + ly * c]);
}

export function groupCorners(g: Group): Coord[] | null {
  return g.pos ? rectCorners(g.pos, g.length, g.width) : null;
}

/** Legge una misura tipo "42x8,5", "26X10", "8 x 25" → [lunghezza, profondità]. */
export function parseSize(text: string | null | undefined): [number, number] | null {
  if (!text) return null;
  const m = String(text)
    .replace(/,/g, '.')
    .match(/(\d+(?:\.\d+)?)\s*[xX×*]\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const a = parseFloat(m[1]);
  const b = parseFloat(m[2]);
  if (!(a > 0 && b > 0)) return null;
  // Il lato lungo è la lunghezza (lungo la strada).
  return a >= b ? [a, b] : [b, a];
}

export function formatM(n: number): string {
  return n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatSize(length: number, width: number): string {
  const f = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
  return `${f(length)}x${f(width)}`;
}

export function polygonArea(coords: Coord[]): number {
  let a = 0;
  for (let i = 0; i < coords.length; i++) {
    const [x1, y1] = coords[i];
    const [x2, y2] = coords[(i + 1) % coords.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

export function centroid(coords: Coord[]): Coord {
  const n = coords.length || 1;
  const sx = coords.reduce((s, c) => s + c[0], 0);
  const sy = coords.reduce((s, c) => s + c[1], 0);
  return [sx / n, sy / n];
}

export function pointInPolygon([x, y]: Coord, poly: Coord[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Sovrapposizione tra due poligoni convessi (teorema dell'asse separatore). Tolleranza in metri. */
export function convexOverlap(a: Coord[], b: Coord[], tol = 0.05): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const nx = y1 - y2;
      const ny = x2 - x1;
      const len = Math.hypot(nx, ny) || 1;
      const proj = (p: Coord[]) => {
        let min = Infinity;
        let max = -Infinity;
        for (const [x, y] of p) {
          const v = (x * nx + y * ny) / len;
          if (v < min) min = v;
          if (v > max) max = v;
        }
        return [min, max];
      };
      const [amin, amax] = proj(a);
      const [bmin, bmax] = proj(b);
      if (amax - tol <= bmin || bmax - tol <= amin) return false;
    }
  }
  return true;
}

export interface Problems {
  overlaps: Map<string, string[]>;
  outside: Set<string>;
}

/** Controlla piazzole sovrapposte e piazzole fuori dalla propria zona. */
export function findProblems(groups: Group[], zones: Zone[]): Problems {
  const placed = groups
    .map((g) => ({ g, c: groupCorners(g) }))
    .filter((x): x is { g: Group; c: Coord[] } => x.c !== null);
  const overlaps = new Map<string, string[]>();
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      if (convexOverlap(placed[i].c, placed[j].c)) {
        const a = placed[i].g.code;
        const b = placed[j].g.code;
        overlaps.set(a, [...(overlaps.get(a) ?? []), b]);
        overlaps.set(b, [...(overlaps.get(b) ?? []), a]);
      }
    }
  }
  const outside = new Set<string>();
  for (const { g, c } of placed) {
    const zone = zones.find((z) => sameName(z.name, g.area));
    if (!zone || zone.coords.length < 3) continue;
    if (!c.every((p) => pointInPolygon(p, zone.coords))) outside.add(g.code);
  }
  return { overlaps, outside };
}

/**
 * Zona in cui sta una piazzola: quella che la contiene tutta, altrimenti quella che contiene il centro.
 * null se è fuori da tutte le zone.
 */
export function zoneAt(corners: Coord[], zones: Zone[]): Zone | null {
  const valid = zones.filter((z) => z.coords.length >= 3);
  const center = centroid(corners);
  return (
    valid.find((z) => corners.every((p) => pointInPolygon(p, z.coords))) ??
    valid.find((z) => pointInPolygon(center, z.coords)) ??
    null
  );
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toUpperCase() === b.trim().toUpperCase();
}

/** Punto del bordo del poligono più vicino a p. */
export function nearestOnPolygon(p: Coord, poly: Coord[]): Coord {
  let best: Coord = poly[0];
  let bestD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / (abx * abx + aby * aby || 1)));
    const q: Coord = [a[0] + abx * t, a[1] + aby * t];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

/** Testo dell'etichetta di una zona: AREA A + “NOME”. */
export function zoneTitle(z: Zone): [string, string] {
  return [z.letter ? `AREA ${z.letter}` : 'AREA', `“${z.name}”`];
}

/** Posizione predefinita dell'etichetta: sopra la zona. */
export function defaultLabelPos(z: Zone): Coord {
  const ys = z.coords.map((c) => c[1]);
  const xs = z.coords.map((c) => c[0]);
  const [cx] = centroid(z.coords);
  const h = Math.max(...ys) - Math.min(...ys);
  const w = Math.max(...xs) - Math.min(...xs);
  return [cx, Math.max(...ys) + Math.max(15, Math.min(h, w) * 0.4)];
}

/**
 * Aggancio magnetico di una piazzola alle altre: se un vertice arriva vicino a un vertice
 * di un'altra piazzola, la ruota parallela a quella (se l'angolo è simile) e fa coincidere i vertici,
 * scartando le posizioni in cui le due piazzole si sovrapporrebbero.
 */
export function snapPlacement(
  moving: Group,
  raw: Placement,
  others: Group[],
  tolerance: number,
  maxAngle = 30,
): Placement | null {
  let best: { pos: Placement; d: number } | null = null;
  for (const o of others) {
    if (!o.pos || o.code === moving.code) continue;
    const oc = rectCorners(o.pos, o.length, o.width);
    // Rotazione allineata: quella dell'altra piazzola + multipli di 90°, la più vicina all'attuale.
    let rot = raw.rot;
    const diff = (((raw.rot - o.pos.rot) % 90) + 90) % 90; // 0..90
    const delta = diff > 45 ? 90 - diff : -diff;
    if (Math.abs(delta) <= maxAngle) rot = raw.rot + delta;
    const mc = rectCorners({ ...raw, rot }, moving.length, moving.width);
    for (const a of mc) {
      for (const b of oc) {
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (d > tolerance || (best && d >= best.d)) continue;
        const pos = { x: raw.x + b[0] - a[0], y: raw.y + b[1] - a[1], rot };
        if (convexOverlap(rectCorners(pos, moving.length, moving.width), oc, 0.05)) continue;
        best = { pos, d };
      }
    }
  }
  return best?.pos ?? null;
}
