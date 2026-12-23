import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import MultiPoint from 'ol/geom/MultiPoint';
import { Circle, Fill, Icon, Stroke, Style, Text } from 'ol/style';
import type { Coord, Note, Paper, TextMm } from './types';
import { formatDim, smoothLine, trimEnd } from './geom';
import { fontPxForMm, noteTextMm } from './textSize';

export interface NoteCtx {
  k: number;
  /** Altezze predefinite delle scritte (mm) e formato della tavola. */
  textMm: Required<TextMm>;
  paper: Paper;
  selectedId: string | null;
  /** Il disegno compare qui? (livello acceso, eccezioni della tavola) */
  shown: (n: Note) => boolean;
}

const font = (px: number, k: number) => `bold ${Math.round(px * k * 10) / 10}px sans-serif`;
/** Carattere stretto da disegno tecnico per le quote (con ripieghi presenti su Windows e Linux). */
const dimFont = (px: number, k: number) => `500 ${Math.round(px * 1.08 * k * 10) / 10}px "Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", "Helvetica Neue", sans-serif`;

/** Simbolo del controllo orario: cerchio rosso con cronometro bianco. */
function coIcon(color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
<circle cx="50" cy="50" r="47" fill="${color}" stroke="#fff" stroke-width="4"/>
<circle cx="50" cy="55" r="26" fill="none" stroke="#fff" stroke-width="6"/>
<rect x="44" y="18" width="12" height="9" rx="2" fill="#fff"/>
<line x1="50" y1="55" x2="50" y2="38" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
<line x1="50" y1="55" x2="62" y2="62" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
<line x1="72" y1="30" x2="78" y2="24" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const boxText = (text: string, size: number, k: number, offsetY = 0) =>
  new Text({
    text,
    font: font(size, k),
    textAlign: 'center',
    offsetY: offsetY * k,
    fill: new Fill({ color: '#111' }),
    backgroundFill: new Fill({ color: '#fff' }),
    backgroundStroke: new Stroke({ color: '#111', width: 1.2 * k }),
    padding: [4 * k, 9 * k, 3 * k, 9 * k],
  });

/** Triangolo (becco o punta di freccia) dalla base in `from` fino a `tip`, largo `half` per lato. */
function wedge(from: Coord, tip: Coord, half: number): Polygon {
  const dx = tip[0] - from[0];
  const dy = tip[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * half;
  const ny = (dx / len) * half;
  return new Polygon([[[from[0] + nx, from[1] + ny], tip, [from[0] - nx, from[1] - ny], [from[0] + nx, from[1] + ny]]]);
}

/** Punta di freccia con la coda incavata, dalla base in `from` fino a `tip`. */
function arrowHead(from: Coord, tip: Coord, half: number): Polygon {
  const dx = tip[0] - from[0];
  const dy = tip[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * half;
  const ny = (dx / len) * half;
  const notch: Coord = [from[0] + dx * 0.25, from[1] + dy * 0.25];
  return new Polygon([[[from[0] + nx, from[1] + ny], tip, [from[0] - nx, from[1] - ny], notch, [from[0] + nx, from[1] + ny]]]);
}

/** Stile delle strade: va su un livello sotto le zone. */
export function roadStyle(n: Note, resolution: number, ctx: NoteCtx): Style[] {
  if (n.kind !== 'road' || !ctx.shown(n)) return [];
  const selected = ctx.selectedId === n.id;
  const line = new LineString(n.smooth ? smoothLine(n.coords) : n.coords);
  const w = Math.max(1, n.size / resolution);
  const styles = [
    // Bordo leggermente più scuro, poi il nastro della strada.
    new Style({ geometry: line, stroke: new Stroke({ color: 'rgba(0,0,0,0.28)', width: w + 2 * ctx.k, lineCap: 'round', lineJoin: 'round' }) }),
    new Style({ geometry: line, stroke: new Stroke({ color: n.color, width: w, lineCap: 'round', lineJoin: 'round' }) }),
  ];
  if (selected) styles.push(vertexStyle(n));
  return styles;
}

function vertexStyle(n: Note): Style {
  return new Style({
    geometry: new MultiPoint(n.coords),
    image: new Circle({ radius: 5, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: '#00b3ff', width: 2 }) }),
  });
}

/** Stile di frecce, etichette e simboli. */
export function noteStyle(n: Note, resolution: number, ctx: NoteCtx): Style[] {
  if (n.kind === 'road' || !ctx.shown(n)) return [];
  const k = ctx.k;
  const selected = ctx.selectedId === n.id;
  // Scala della scritta: carattere base 16 portato all'altezza in mm voluta.
  const tk = (fontPxForMm(noteTextMm(n, ctx.textMm), ctx.paper) * k) / 16;
  const styles: Style[] = [];

  if (n.kind === 'arrow' && n.coords.length >= 2) {
    const pts = n.smooth ? smoothLine(n.coords) : n.coords;
    const last = pts[pts.length - 1];
    // Punta proporzionata allo spessore; la linea si ferma alla base della punta.
    const headLen = Math.max(14, n.size * 4.5) * k * resolution;
    const { line } = trimEnd(pts, headLen * 0.85);
    const dir = trimEnd(pts, headLen).base;
    styles.push(
      new Style({
        geometry: new LineString(line),
        stroke: new Stroke({ color: n.color, width: n.size * k, lineCap: 'round', lineJoin: 'round' }),
      }),
      new Style({ geometry: arrowHead(dir, last, Math.max(6, n.size * 2) * k * resolution), fill: new Fill({ color: n.color }) }),
      new Style({
        geometry: new Point(n.coords[0]),
        image: new Circle({ radius: n.size * 2.2 * k, fill: new Fill({ color: n.color }) }),
      }),
    );
  } else if (n.kind === 'label') {
    styles.push(new Style({ geometry: new Point(n.coords[0]), text: boxText(n.text, 16, tk) }));
  } else if (n.kind === 'callout' && n.coords.length >= 2) {
    styles.push(
      new Style({ geometry: wedge(n.coords[0], n.coords[1], 13 * k * resolution), fill: new Fill({ color: n.color }) }),
      new Style({ geometry: new Point(n.coords[0]), text: boxText(n.text, 16, tk) }),
    );
  } else if (n.kind === 'co') {
    styles.push(
      new Style({ geometry: new Point(n.coords[0]), image: new Icon({ src: coIcon(n.color), scale: 0.42 * k }) }),
    );
    if (n.text) styles.push(new Style({ geometry: new Point(n.coords[0]), text: boxText(n.text, 16, tk, (24 * k) / tk + 16) }));
  } else if (n.kind === 'dim' && n.coords.length >= 2) {
    styles.push(...dimStyle(n, resolution, k, tk));
  }
  if (selected) styles.push(vertexStyle(n));
  return styles;
}

/** Lunghezza misurata da una quota, in metri. */
export const dimLength = (n: Note) => (n.coords.length >= 2 ? Math.hypot(n.coords[1][0] - n.coords[0][0], n.coords[1][1] - n.coords[0][1]) : 0);

/** Testo della quota: quello scritto, oppure la misura in metri. */
export const dimText = (n: Note) => n.text.trim() || formatDim(dimLength(n));

/** Quota disegnata: linea di misura (con richiami se scostata) e la misura sopra. */
function dimStyle(n: Note, res: number, k: number, tk: number): Style[] {
  return dimensionStyles(n.coords[0], n.coords[1], n.offset ?? 0, { color: n.color, res, k, tk, text: dimText(n), ext: true });
}

export interface DimOpts {
  color: string;
  res: number;
  k: number;
  /** Scala della scritta rispetto al carattere base da 16 px. */
  tk: number;
  text: string;
  /** Linee di richiamo dai punti misurati alla linea di misura. */
  ext: boolean;
  /** Scritta dal lato verso cui è scostata la linea (es. verso l'interno della piazzola) invece che sopra. */
  textTowardOffset?: boolean;
}

/**
 * Quota tra a e b: linea di misura spostata di `off` metri a sinistra di a→b,
 * frecce alle estremità (trattini se è corta) e la misura scritta dritta accanto alla linea.
 * Usata dalle quote disegnate e dalle misure delle piazzole, così hanno lo stesso stile.
 */
export function dimensionStyles(a: Coord, b: Coord, off: number, o: DimOpts): Style[] {
  const { res, k, tk, color } = o;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len === 0) return [];
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const nx = -uy;
  const ny = ux;
  const a2: Coord = [a[0] + nx * off, a[1] + ny * off];
  const b2: Coord = [b[0] + nx * off, b[1] + ny * off];
  // Stile da tavola architettonica: linee sottili, tratti obliqui a 45° alle estremità.
  const thin = new Stroke({ color, width: 0.8 * k, lineCap: 'butt' });
  const styles: Style[] = [];

  // Linee di richiamo: dai punti misurati fino a poco oltre la linea di misura.
  if (o.ext && Math.abs(off) > 0) {
    const s = Math.sign(off);
    const gap = Math.min(2 * k * res, Math.abs(off) / 2);
    const over = 4 * k * res;
    for (const p of [a, b]) {
      styles.push(
        new Style({
          geometry: new LineString([
            [p[0] + nx * s * gap, p[1] + ny * s * gap],
            [p[0] + nx * (off + s * over), p[1] + ny * (off + s * over)],
          ]),
          stroke: thin,
        }),
      );
    }
  }

  // Linea di misura: con i richiami sborda un poco oltre, dentro le piazzole si ferma ai tratti.
  const run = o.ext ? 4 * k * res : 0;
  styles.push(new Style({ geometry: new LineString([[a2[0] - ux * run, a2[1] - uy * run], [b2[0] + ux * run, b2[1] + uy * run]]), stroke: thin }));
  const t = 3.6 * k * res;
  const tick = (p: Coord): Coord[] => [
    [p[0] - ((ux + nx) * t) / Math.SQRT2 * 1.4, p[1] - ((uy + ny) * t) / Math.SQRT2 * 1.4],
    [p[0] + ((ux + nx) * t) / Math.SQRT2 * 1.4, p[1] + ((uy + ny) * t) / Math.SQRT2 * 1.4],
  ];
  const heavy = new Stroke({ color, width: 1.9 * k, lineCap: 'butt' });
  styles.push(new Style({ geometry: new LineString(tick(a2)), stroke: heavy }), new Style({ geometry: new LineString(tick(b2)), stroke: heavy }));

  // Scritta sempre dritta, appoggiata sopra la linea.
  let ang = Math.atan2(uy, ux);
  if (ang > Math.PI / 2) ang -= Math.PI;
  if (ang <= -Math.PI / 2) ang += Math.PI;
  let sx = -Math.sin(ang);
  let sy = Math.cos(ang);
  if (o.textTowardOffset && off !== 0 && (sx * nx + sy * ny) * off < 0) {
    sx = -sx;
    sy = -sy;
  }
  const lift = (16 * tk * 0.5 + 2 * k) * res;
  const mid: Coord = [(a2[0] + b2[0]) / 2 + sx * lift, (a2[1] + b2[1]) / 2 + sy * lift];
  styles.push(
    new Style({
      geometry: new Point(mid),
      text: new Text({
        text: o.text,
        font: dimFont(16, tk),
        rotation: -ang,
        fill: new Fill({ color }),
        // Alone sottile: si legge anche sopra la foto senza sembrare un'etichetta.
        stroke: new Stroke({ color: 'rgba(255,255,255,0.85)', width: 2.4 * tk }),
        overflow: true,
      }),
    }),
  );
  return styles;
}
