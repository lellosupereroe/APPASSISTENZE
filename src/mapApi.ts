import type OlMap from 'ol/Map';
import type BaseLayer from 'ol/layer/Base';
import type { Extent } from 'ol/extent';
import type { Coord, Paper } from './types';

/** Larghezza (px) del foglio a cui i testi della mappa hanno la loro misura base. */
export const SHEET_REF_WIDTH = 1100;

export const PAPER_MM: Record<Paper, [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
};
export const PAPERS: Paper[] = ['A4', 'A3', 'A2', 'A1', 'A0'];

/** Margine bianco (mm) tra il bordo del foglio e la cornice nera della tavola. */
export const FRAME_MM = 5;

/** Misura (mm) della parte di carta occupata dalla mappa: dentro la cornice. */
export function mapMm(paper: Paper): [number, number] {
  const [w, h] = PAPER_MM[paper];
  return [w - 2 * FRAME_MM, h - 2 * FRAME_MM];
}

/** Scala (il "500" di 1:500) data la risoluzione della mappa (m/px) e la larghezza del foglio in px. */
export function scaleOf(resolution: number, sheetPx: number, paper: Paper): number {
  return ((resolution * sheetPx) / mapMm(paper)[0]) * 1000;
}

/** Risoluzione (m/px) per ottenere una scala data. */
export function resolutionFor(scale: number, sheetPx: number, paper: Paper): number {
  return ((scale / 1000) * mapMm(paper)[0]) / sheetPx;
}

export const SCALES = [200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 5000];

/** Accesso alla mappa dal resto dell'app (centro vista, zoom, stampa). */
export const mapApi = {
  map: null as OlMap | null,
  /** Mappa di sfondo dal web attualmente mostrata. */
  basemapLayer: null as BaseLayer | null,

  center(): Coord {
    const c = this.map?.getView().getCenter();
    return c ? [c[0], c[1]] : [0, 0];
  },

  fit(coords: Coord[], padding = 60, duration = 250) {
    if (!this.map || coords.length === 0) return;
    const xs = coords.map((c) => c[0]);
    const ys = coords.map((c) => c[1]);
    const extent: Extent = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    this.map.getView().fit(extent, { padding: [padding, padding, padding, padding], maxZoom: 22, duration });
  },
};
