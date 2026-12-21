import type OlMap from 'ol/Map';
import type { Extent } from 'ol/extent';
import { useStore } from './store';
import type { Coord, Paper } from './types';

/** Larghezza (px) del foglio a cui i testi della mappa hanno la loro misura base. */
export const SHEET_REF_WIDTH = 1100;

export const PAPER_MM: Record<Paper, [number, number]> = { A3: [420, 297], A2: [594, 420] };

/** Accesso alla mappa dal resto dell'app (centro vista, zoom, stampa). */
export const mapApi = {
  map: null as OlMap | null,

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

  /**
   * Stampa il foglio dell'anteprima così come lo si vede: lo porta alla misura della carta,
   * mantiene la stessa inquadratura e ingrandisce i testi in proporzione.
   */
  print(paper: Paper, onDone: () => void) {
    const map = this.map;
    const sheetEl = document.querySelector<HTMLElement>('.print-sheet');
    if (!map || !sheetEl) return;
    const [w, h] = PAPER_MM[paper];
    const style = document.createElement('style');
    style.textContent = `@page { size: ${w}mm ${h}mm; margin: 0; }
      body.printing .print-sheet { width: ${w}mm !important; height: ${h}mm !important; }`;
    document.head.appendChild(style);

    const view = map.getView();
    const center = view.getCenter();
    const res = view.getResolution() ?? 1;
    const prevW = sheetEl.clientWidth;

    document.body.classList.add('printing');
    map.updateSize();
    const newW = sheetEl.clientWidth;
    useStore.getState().setTextScale(newW / SHEET_REF_WIDTH);
    view.setResolution((res * prevW) / newW);
    view.setCenter(center);

    const cleanup = () => {
      window.removeEventListener('afterprint', cleanup);
      document.body.classList.remove('printing');
      style.remove();
      map.updateSize();
      useStore.getState().setTextScale(prevW / SHEET_REF_WIDTH);
      view.setResolution(res);
      view.setCenter(center);
      onDone();
    };
    map.once('rendercomplete', () => {
      window.addEventListener('afterprint', cleanup);
      setTimeout(() => window.print(), 50);
    });
    map.render();
  },
};
