import type OlMap from 'ol/Map';
import { useStore } from './store';
import { mapApi, mapMm, SHEET_REF_WIDTH } from './mapApi';
import { framePage } from './Sheet';
import type { LabelMode, Paper } from './types';

/** Una tavola pronta per la stampa: immagine della mappa più i dati per riquadri e scala. */
export interface PrintPage {
  zoneId: string | null;
  mode: LabelMode;
  image: string;
  /** Metri per millimetro di carta. */
  metersPerMm: number;
  /** Scala fissa scelta per la tavola, se c'è. */
  scale?: number;
  paper: Paper;
}

/** Una tavola da stampare, con il suo formato. */
export interface PrintJob {
  zoneId: string | null;
  mode: LabelMode;
  paper: Paper;
}

const MM_TO_PX = 96 / 25.4;
/** Fattore di risoluzione: il foglio viene disegnato più grande dello schermo per una stampa nitida. */
// Circa 3200-4500 px di larghezza per pagina: nitido senza superare i limiti del browser.
const QUALITY: Record<Paper, number> = { A4: 3, A3: 2, A2: 1.5, A1: 1.25, A0: 1 };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function rendered(map: OlMap): Promise<void> {
  return new Promise((resolve) => {
    map.once('rendercomplete', () => resolve());
    map.render();
  });
}

/** Unisce i livelli della mappa in un'unica immagine (ricetta ufficiale di OpenLayers). */
function snapshot(map: OlMap): string {
  const size = map.getSize()!;
  const out = document.createElement('canvas');
  out.width = size[0];
  out.height = size[1];
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  const canvases = (map.getViewport() as HTMLElement).querySelectorAll<HTMLCanvasElement>('.ol-layer canvas, canvas.ol-layer');
  canvases.forEach((canvas) => {
      if (canvas.width === 0) return;
      const parent = canvas.parentElement as HTMLElement;
      const opacity = parent.style.opacity || canvas.style.opacity;
      ctx.globalAlpha = opacity === '' ? 1 : Number(opacity);
      const t = canvas.style.transform;
      const m = t?.match(/^matrix\(([^(]*)\)$/);
      const matrix = m
        ? m[1].split(',').map(Number)
        : [parseFloat(canvas.style.width) / canvas.width, 0, 0, parseFloat(canvas.style.height) / canvas.height, 0, 0];
      ctx.setTransform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
      ctx.drawImage(canvas, 0, 0);
  });
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return out.toDataURL('image/jpeg', 0.92);
}

/**
 * Prepara le immagini di più tavole, una dopo l'altra, con l'inquadratura salvata per ciascuna.
 * Alla fine rimette la mappa com'era.
 */
export async function renderPages(
  jobs: PrintJob[],
  onProgress: (done: number, total: number) => void,
  onNotice?: (text: string) => void,
): Promise<PrintPage[]> {
  const map = mapApi.map;
  const sheetEl = document.querySelector<HTMLElement>('.print-sheet');
  if (!map || !sheetEl) return [];
  const st = useStore.getState();
  const before = { sheetView: st.sheetView, labelMode: st.labelMode, textScale: st.textScale };
  const view = map.getView();
  const center = view.getCenter();
  const res = view.getResolution();

  const style = document.createElement('style');
  document.head.appendChild(style);
  document.body.classList.add('exporting');

  // Sfondi che il browser non lascia copiare (es. ortofoto WMS della Provincia): in stampa si saltano.
  const hidden = mapApi.basemapLayer?.get('noPrint') && mapApi.basemapLayer.getVisible() ? mapApi.basemapLayer : null;
  if (hidden) {
    hidden.setVisible(false);
    onNotice?.(
      "L'ortofoto della Provincia vista dal web non può andare in stampa (il loro server non lo permette): per stamparla scaricala come GeoTIFF da “🗺 Sfondi” e caricala con “Foto GeoTIFF…”.",
    );
  }

  const pages: PrintPage[] = [];
  try {
    for (let i = 0; i < jobs.length; i++) {
      onProgress(i, jobs.length);
      const job = jobs[i];
      const paper = job.paper;
      // Il foglio prende la misura (in pixel) del formato di questa tavola.
      const [wmm, hmm] = mapMm(paper);
      const w = Math.round(wmm * MM_TO_PX * QUALITY[paper]);
      const h = Math.round(hmm * MM_TO_PX * QUALITY[paper]);
      style.textContent = `body.exporting .print-sheet { width: ${w}px !important; height: ${h}px !important; }`;
      const s = useStore.getState();
      s.setSheetView({ zoneId: job.zoneId, paper });
      s.setLabelMode(job.mode);
      s.setTextScale(w / SHEET_REF_WIDTH);
      await wait(60);
      map.updateSize();
      framePage(job.zoneId, paper, 60 * QUALITY[paper]);
      await rendered(map);
      pages.push({
        zoneId: job.zoneId,
        mode: job.mode,
        image: snapshot(map),
        metersPerMm: ((view.getResolution() ?? 1) * w) / wmm,
        scale: s.project.sheet?.pages[job.zoneId ?? 'all']?.scale,
        paper,
      });
    }
    onProgress(jobs.length, jobs.length);
  } finally {
    // Mentre la mappa torna com'era, i movimenti non vanno salvati come nuova inquadratura.
    document.body.classList.add('restoring');
    document.body.classList.remove('exporting');
    style.remove();
    const s = useStore.getState();
    s.setSheetView(before.sheetView);
    s.setLabelMode(before.labelMode);
    s.setTextScale(before.textScale);
    await wait(60);
    map.updateSize();
    if (center) view.setCenter(center);
    if (res) view.setResolution(res);
    await rendered(map);
    await wait(50);
    document.body.classList.remove('restoring');
    hidden?.setVisible(true);
  }
  return pages;
}
