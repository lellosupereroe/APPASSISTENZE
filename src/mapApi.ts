import type OlMap from 'ol/Map';
import type { Extent } from 'ol/extent';
import type { Coord } from './types';

/** Accesso alla mappa dal resto dell'app (centro vista, zoom, stampa). */
export const mapApi = {
  map: null as OlMap | null,

  center(): Coord {
    const c = this.map?.getView().getCenter();
    return c ? [c[0], c[1]] : [0, 0];
  },

  fit(coords: Coord[], padding = 60) {
    if (!this.map || coords.length === 0) return;
    const xs = coords.map((c) => c[0]);
    const ys = coords.map((c) => c[1]);
    const extent: Extent = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    this.map.getView().fit(extent, { padding: [padding, padding, padding, padding], maxZoom: 22, duration: 250 });
  },

  /** Stampa la mappa su un foglio della misura indicata, inquadrando le coordinate date. */
  print(coords: Coord[], paper: 'A3' | 'A2', onDone: () => void) {
    const map = this.map;
    if (!map) return;
    const [w, h] = paper === 'A3' ? [420, 297] : [594, 420];
    const style = document.createElement('style');
    style.textContent = `@page { size: ${w}mm ${h}mm; margin: 0; } body.printing .print-sheet { width: ${w}mm; height: ${h}mm; }`;
    document.head.appendChild(style);
    const view = map.getView();
    const oldCenter = view.getCenter();
    const oldRes = view.getResolution();
    document.body.classList.add('printing');
    map.updateSize();
    const xs = coords.map((c) => c[0]);
    const ys = coords.map((c) => c[1]);
    if (coords.length) view.fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: [30, 30, 30, 30] });

    const cleanup = () => {
      window.removeEventListener('afterprint', cleanup);
      document.body.classList.remove('printing');
      style.remove();
      map.updateSize();
      view.setCenter(oldCenter);
      view.setResolution(oldRes);
      onDone();
    };
    map.once('rendercomplete', () => {
      window.addEventListener('afterprint', cleanup);
      setTimeout(() => window.print(), 50);
    });
    map.render();
  },
};
