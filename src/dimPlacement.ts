import type { Coord, Group, Project } from './types';
import { groupCorners, parseSize } from './geom';

/**
 * Dove mettere le quote di una piazzola: fuori, sul lato libero, oppure dentro.
 * Un lato è libero se la fascia che occuperebbero le quote (linee + scritte) non tocca
 * altre piazzole, i bordi delle aree o i disegni.
 */

type Seg = [Coord, Coord];

const cross = (o: Coord, a: Coord, b: Coord) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function segsCross(p1: Coord, p2: Coord, q1: Coord, q2: Coord): boolean {
  const d1 = cross(q1, q2, p1);
  const d2 = cross(q1, q2, p2);
  const d3 = cross(p1, p2, q1);
  const d4 = cross(p1, p2, q2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Punto dentro un quadrilatero convesso. */
function inside(p: Coord, quad: Coord[]): boolean {
  let sign = 0;
  for (let i = 0; i < quad.length; i++) {
    const c = cross(quad[i], quad[(i + 1) % quad.length], p);
    if (c === 0) continue;
    const s = Math.sign(c);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function hits(band: Coord[], segs: Seg[], points: Coord[]): boolean {
  const xs = band.map((p) => p[0]);
  const ys = band.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  for (const p of points) if (p[0] >= minX && p[0] <= maxX && p[1] >= minY && p[1] <= maxY && inside(p, band)) return true;
  for (const [a, b] of segs) {
    if (Math.max(a[0], b[0]) < minX || Math.min(a[0], b[0]) > maxX || Math.max(a[1], b[1]) < minY || Math.min(a[1], b[1]) > maxY) continue;
    if (inside(a, band) || inside(b, band)) return true;
    for (let i = 0; i < 4; i++) if (segsCross(a, b, band[i], band[(i + 1) % 4])) return true;
  }
  return false;
}

/** Ostacoli: lati delle piazzole, bordi delle aree, linee e punti dei disegni (con la piazzola a cui appartengono). */
interface Obstacles {
  segs: Seg[];
  points: Coord[];
  owner: (string | null)[];
  pointOwner: (string | null)[];
}

function obstacles(project: Project, notesShown: (id: string) => boolean): Obstacles {
  const o: Obstacles = { segs: [], points: [], owner: [], pointOwner: [] };
  const ring = (c: Coord[], closed: boolean, who: string | null) => {
    for (let i = 0; i < c.length - (closed ? 0 : 1); i++) {
      o.segs.push([c[i], c[(i + 1) % c.length]]);
      o.owner.push(who);
    }
  };
  for (const g of project.groups) {
    const c = groupCorners(g);
    if (c) ring(c, true, g.code);
  }
  for (const z of project.zones) if (z.coords.length > 2) ring(z.coords, true, null);
  for (const n of project.notes ?? []) {
    if (!notesShown(n.id) || !n.coords.length) continue;
    if (n.coords.length > 1) ring(n.coords, false, null);
    for (const p of n.coords) {
      o.points.push(p);
      o.pointOwner.push(null);
    }
  }
  return o;
}

export interface SideDims {
  /** Lato misurato, da a a b. */
  a: Coord;
  b: Coord;
  /** Spostamento verso l'esterno, a sinistra di a→b (metri, con segno). */
  sign: number;
  /** Fascia occupata dalle quote. */
  band: Coord[];
}

export interface DimPlan {
  /** Lato lungo all'esterno (null = dentro). */
  length: SideDims | null;
  /** Lato corto all'esterno (null = dentro). */
  width: SideDims | null;
  /** Misure delle singole vetture lungo il lato lungo, se tornano col totale. */
  chain: number[] | null;
}

/** Misure delle vetture del gruppo, se in fila riempiono esattamente la lunghezza. */
export function chainOf(g: Group, project: Project): number[] | null {
  if (g.kind === 'jolly') return null;
  const vs = project.vehicles.filter((v) => v.groupCode === g.code && v.status !== 'ritirato').sort((x, y) => (x.num ?? 0) - (y.num ?? 0));
  if (vs.length < 2) return null;
  // Della misura della vettura conta il lato lungo la fila: quello che non è la profondità del gruppo.
  const parts = vs.map((v) => {
    const s = parseSize(v.size);
    if (!s) return NaN;
    return Math.abs(s[0] - g.width) < 0.05 && Math.abs(s[1] - g.width) >= 0.05 ? s[1] : s[0];
  });
  if (parts.some((p) => !(p > 0))) return null;
  const sum = parts.reduce((s, p) => s + p, 0);
  return Math.abs(sum - g.length) < 0.05 ? parts : null;
}

const plans = new WeakMap<Project, Map<string, Map<string, DimPlan>>>();

/**
 * Quote di tutte le piazzole, una dopo l'altra: le fasce già usate diventano ostacoli,
 * così due gruppi vicini non mettono le quote nello stesso spazio.
 * `depth(rows)` = profondità della fascia in metri per 1 o 2 file di quote; `along` = margine ai lati.
 */
export function planAll(project: Project, depth: (rows: number) => number, along: number, notesShown: (id: string) => boolean, key: string): Map<string, DimPlan> {
  let byKey = plans.get(project);
  if (!byKey) plans.set(project, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;
  const obs = obstacles(project, notesShown);
  const out = new Map<string, DimPlan>();
  // Prima i gruppi più grandi: hanno più bisogno dello spazio fuori.
  const order = [...project.groups].filter((g) => g.pos).sort((a, b) => b.length * b.width - a.length * a.width);
  for (const g of order) {
    const corners = groupCorners(g)!;
    const plan = planDims(g, corners, project, depth, along, obs);
    out.set(g.code, plan);
    for (const sd of [plan.length, plan.width]) if (sd) for (let i = 0; i < 4; i++) {
      obs.segs.push([sd.band[i], sd.band[(i + 1) % 4]]);
      obs.owner.push(null);
    }
  }
  byKey.clear();
  byKey.set(key, out);
  return out;
}

/**
 * Sceglie i lati: per la lunghezza preferisce quello verso l'alto della tavola, per la profondità
 * quello a destra; se il preferito è occupato prova l'opposto, altrimenti la quota resta dentro.
 * `depth(rows)` = profondità della fascia in metri per 1 o 2 file di quote.
 */
function planDims(g: Group, corners: Coord[], project: Project, depth: (rows: number) => number, along: number, all: Obstacles): DimPlan {
  const obs = { segs: all.segs.filter((_, i) => all.owner[i] !== g.code), points: all.points };
  const chain = chainOf(g, project);
  const center: Coord = [(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2];
  const side = (a: Coord, b: Coord, rows: number): SideDims | null => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) return null;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    let nx = -uy, ny = ux;
    const mid: Coord = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const sign = (mid[0] - center[0]) * nx + (mid[1] - center[1]) * ny > 0 ? 1 : -1;
    nx *= sign;
    ny *= sign;
    const d = depth(rows);
    const e = along;
    const gap = d * 0.04;
    const band: Coord[] = [
      [a[0] - ux * e + nx * gap, a[1] - uy * e + ny * gap],
      [b[0] + ux * e + nx * gap, b[1] + uy * e + ny * gap],
      [b[0] + ux * e + nx * d, b[1] + uy * e + ny * d],
      [a[0] - ux * e + nx * d, a[1] - uy * e + ny * d],
    ];
    return hits(band, obs.segs, obs.points) ? null : { a, b, sign, band };
  };
  const [c0, c1, c2, c3] = corners;
  // Prima il lato "in alto" (normale verso nord) e "a destra" (verso est).
  const up = (p: Coord, q: Coord) => (p[1] + q[1]) / 2 - center[1];
  const right = (p: Coord, q: Coord) => (p[0] + q[0]) / 2 - center[0];
  const longSides: [Coord, Coord][] = up(c0, c1) >= up(c3, c2) ? [[c0, c1], [c3, c2]] : [[c3, c2], [c0, c1]];
  const shortSides: [Coord, Coord][] = right(c1, c2) >= right(c0, c3) ? [[c1, c2], [c0, c3]] : [[c0, c3], [c1, c2]];
  const rows = chain ? 2 : 1;
  let length: SideDims | null = null;
  let usedChain = chain;
  for (const [a, b] of longSides) if ((length = side(a, b, rows))) break;
  if (!length && chain) {
    // Senza spazio per catena + totale, almeno il totale fuori.
    usedChain = null;
    for (const [a, b] of longSides) if ((length = side(a, b, 1))) break;
  }
  let width: SideDims | null = null;
  for (const [a, b] of shortSides) if ((width = side(a, b, 1))) break;
  return { length, width, chain: length ? usedChain : null };
}
