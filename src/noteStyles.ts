import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import Polygon from 'ol/geom/Polygon';
import MultiPoint from 'ol/geom/MultiPoint';
import { Circle, Fill, Icon, Stroke, Style, Text } from 'ol/style';
import type { Coord, Note, Paper } from './types';
import { fontPxForMm, noteTextMm } from './textSize';

export interface NoteCtx {
  k: number;
  /** Altezza predefinita delle scritte (mm) e formato della tavola. */
  notesMm: number;
  paper: Paper;
  selectedId: string | null;
  /** In una tavola di singola zona i disegni "solo complessivo" sono nascosti. */
  hideOverviewOnly: boolean;
}

const font = (px: number, k: number) => `bold ${Math.round(px * k * 10) / 10}px sans-serif`;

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

/** Stile delle strade: va su un livello sotto le zone. */
export function roadStyle(n: Note, resolution: number, ctx: NoteCtx): Style[] {
  if (n.kind !== 'road' || (n.overviewOnly && ctx.hideOverviewOnly)) return [];
  const selected = ctx.selectedId === n.id;
  const styles = [
    new Style({
      geometry: new LineString(n.coords),
      stroke: new Stroke({ color: n.color, width: Math.max(1, n.size / resolution), lineCap: 'round', lineJoin: 'round' }),
    }),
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
  if (n.kind === 'road' || (n.overviewOnly && ctx.hideOverviewOnly)) return [];
  const k = ctx.k;
  const selected = ctx.selectedId === n.id;
  // Scala della scritta: carattere base 16 portato all'altezza in mm voluta.
  const tk = (fontPxForMm(noteTextMm(n, ctx.notesMm), ctx.paper) * k) / 16;
  const styles: Style[] = [];

  if (n.kind === 'arrow' && n.coords.length >= 2) {
    const last = n.coords[n.coords.length - 1];
    const prev = n.coords[n.coords.length - 2];
    const headLen = 14 * k * resolution;
    const d = Math.hypot(last[0] - prev[0], last[1] - prev[1]) || 1;
    const base: Coord = [last[0] - ((last[0] - prev[0]) / d) * headLen, last[1] - ((last[1] - prev[1]) / d) * headLen];
    styles.push(
      new Style({
        geometry: new LineString([...n.coords.slice(0, -1), base]),
        stroke: new Stroke({ color: n.color, width: n.size * k, lineCap: 'round', lineJoin: 'round' }),
      }),
      new Style({ geometry: wedge(base, last, 6 * k * resolution), fill: new Fill({ color: n.color }) }),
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
  }
  if (selected) styles.push(vertexStyle(n));
  return styles;
}
