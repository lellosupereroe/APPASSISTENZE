import { fromBlob, Pool } from 'geotiff';

/**
 * Ortofoto pesanti senza "piramidi" (versioni ridotte interne): OpenLayers, da lontano, dovrebbe
 * decodificare l'intera foto alla massima risoluzione, e ci mette minuti. Qui si prepara una sola
 * volta un'anteprima ridotta (salvata nel browser) da mostrare da lontano; la foto vera si usa
 * solo da vicino, dove servono pochi pezzi.
 */

/** Somma R+G+B (0..765) sotto la quale un pixel è riempimento nero: come nella foto vera. */
const BLACK_SUM_255 = 0.08 * 255;

/** Lato massimo dell'anteprima in pixel. */
const PREVIEW_MAX = 5000;
/** Sotto questa misura la foto è leggera e non serve l'anteprima. */
const SMALL = 4096;

export interface PhotoInfo {
  width: number;
  height: number;
  /** Ci sono già le piramidi interne: nessuna anteprima necessaria. */
  hasOverviews: boolean;
  /** Metri per pixel della foto. */
  nativeRes: number;
  extent: [number, number, number, number];
  /** Riduzione dell'anteprima (es. 4 = un pixel ogni 4). */
  factor: number;
  needsPreview: boolean;
  /**
   * File "a strisce" (non a riquadri) non troppo grande, es. quelli scaricati dal WMS della Provincia:
   * OpenLayers lo legge male a pezzi (resta bianco), quindi si converte tutto una volta, a piena risoluzione,
   * e si mostra solo quello.
   */
  previewOnly: boolean;
}

export async function analyzePhoto(file: File): Promise<PhotoInfo> {
  const tiff = await fromBlob(file);
  const count = await tiff.getImageCount();
  const img = await tiff.getImage(0);
  const width = img.getWidth();
  const height = img.getHeight();
  const [rx] = img.getResolution();
  const bb = img.getBoundingBox();
  const striped = !(img as unknown as { isTiled: boolean }).isTiled;
  const previewOnly = count === 1 && striped && Math.max(width, height) <= PREVIEW_MAX;
  const factor = previewOnly ? 1 : Math.max(2, Math.ceil(Math.max(width, height) / PREVIEW_MAX));
  return {
    width,
    height,
    hasOverviews: count > 1,
    nativeRes: Math.abs(rx),
    extent: [bb[0], bb[1], bb[2], bb[3]],
    factor,
    needsPreview: count === 1 && (Math.max(width, height) > SMALL || previewOnly),
    previewOnly,
  };
}

/** Risoluzione (m/px) sotto la quale si usa la foto vera invece dell'anteprima. */
export function fullResThreshold(info: PhotoInfo): number {
  return info.nativeRes * Math.max(2, info.factor / 2);
}

// ---------- Memoria nel browser (IndexedDB) ----------

const DB_NAME = 'appassistenze-foto';
const STORE = 'anteprime';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function cacheGet(key: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function cachePut(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      // Una sola anteprima per volta: le vecchie foto non servono più.
      tx.objectStore(STORE).clear();
      tx.objectStore(STORE).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Senza memoria del browser l'anteprima verrà rifatta la prossima volta: pazienza.
  }
}

// v2: anteprima con il vuoto trasparente.
const keyOf = (file: File) => `v3|${file.name}|${file.size}|${file.lastModified}`;

let pool: Pool | null = null;

/**
 * Anteprima ridotta della foto, come immagine JPEG. La prima volta la calcola (lento, con avanzamento),
 * le volte successive la riprende dalla memoria del browser.
 */
export async function photoPreview(
  file: File,
  info: PhotoInfo,
  onProgress: (fraction: number) => void,
  isCancelled: () => boolean,
): Promise<Blob | null> {
  const key = keyOf(file);
  const cached = await cacheGet(key);
  if (cached) return cached;

  const tiff = await fromBlob(file);
  const img = await tiff.getImage(0);
  const { width: w, height: h, factor } = info;
  const outW = Math.ceil(w / factor);
  const outH = Math.ceil(h / factor);
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  pool ??= new Pool();
  const nodata = img.getGDALNoData();

  // A fasce orizzontali allineate ai blocchi interni del file, per decodificarli una volta sola.
  const block = Math.min(img.getTileHeight() || 1, 1024);
  const outRows = Math.max(1, Math.ceil(256 / block)) * block;
  const bandSrc = outRows * factor;
  for (let y0 = 0, oy = 0; y0 < h; y0 += bandSrc, oy += outRows) {
    if (isCancelled()) return null;
    const y1 = Math.min(h, y0 + bandSrc);
    const rows = Math.min(outRows, outH - oy);
    const data = (await img.readRGB({
      window: [0, y0, w, y1],
      width: outW,
      height: rows,
      interleave: true,
      pool,
      resampleMethod: 'nearest',
      enableAlpha: true,
    })) as unknown as ArrayLike<number>;
    const ch = data.length >= outW * rows * 4 ? 4 : 3;
    const scale = data instanceof Uint16Array ? 1 / 257 : data instanceof Float32Array || data instanceof Float64Array ? 255 : 1;
    const px = ctx.createImageData(outW, rows);
    for (let i = 0, j = 0; i < outW * rows * ch; i += ch, j += 4) {
      const r = data[i] * scale;
      const g = data[i + 1] * scale;
      const b = data[i + 2] * scale;
      px.data[j] = r;
      px.data[j + 1] = g;
      px.data[j + 2] = b;
      // Vuoto trasparente: riempimento quasi nero, oppure trasparenza già nel file.
      const empty = r + g + b < BLACK_SUM_255 || (nodata !== null && data[i] === nodata && data[i + 1] === nodata && data[i + 2] === nodata);
      px.data[j + 3] = empty ? 0 : ch === 4 ? data[i + 3] * scale : 255;
    }
    ctx.putImageData(px, 0, oy);
    onProgress(y1 / h);
  }
  // WebP tiene la trasparenza ed è leggero (dove non c'è, il browser fa un PNG).
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
  canvas.width = canvas.height = 0;
  if (blob) await cachePut(key, blob);
  return blob;
}
