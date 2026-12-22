import { transformExtent } from 'ol/proj';
import type { Extent } from 'ol/extent';

/**
 * Ortofoto 2015 della Provincia autonoma di Trento (20 cm/pixel), dal servizio WMS pubblico del SIAT.
 * Il server non dà il permesso CORS: nel browser si vede, ma non può finire nelle stampe. Per stampare
 * si scarica l'area come GeoTIFF e la si carica come ortofoto del progetto.
 */
export const PAT_WMS = 'https://siat.provincia.tn.it/geoserver/stem/ecw-rgb-2015/wms';
export const PAT_LAYER = 'ecw-rgb-2015';
export const PAT_CRS = 'EPSG:25832';
/** Risoluzione nativa (m/pixel). */
export const PAT_RES = 0.2;
/** Il server rifiuta immagini oltre ~64 MB: si resta sotto i 4000 pixel per lato. */
const MAX_PX = 4000;
/** Area coperta (lon/lat): fuori dalla provincia il servizio è vuoto. */
export const PAT_LONLAT: Extent = [10.405, 45.626, 12.021, 46.576];
/** San Martino di Castrozza (lon/lat). */
export const SAN_MARTINO: [number, number] = [11.8015, 46.2615];

export interface PatDownload {
  url: string;
  widthM: number;
  heightM: number;
  res: number;
}

/** Link per scaricare come GeoTIFF l'area `extent` (nella proiezione `proj` della mappa). */
export function patDownload(extent: Extent, proj: string): PatDownload | null {
  const e = transformExtent(extent, proj, PAT_CRS);
  const limit = transformExtent(PAT_LONLAT, 'EPSG:4326', PAT_CRS);
  const x0 = Math.max(e[0], limit[0]);
  const y0 = Math.max(e[1], limit[1]);
  const x1 = Math.min(e[2], limit[2]);
  const y1 = Math.min(e[3], limit[3]);
  if (x1 <= x0 || y1 <= y0) return null;
  const w = x1 - x0;
  const h = y1 - y0;
  // Massimo dettaglio possibile restando sotto il limite del server (a passi di 5 cm).
  const res = Math.max(PAT_RES, Math.ceil((Math.max(w, h) / MAX_PX) * 20) / 20);
  const width = Math.round(w / res);
  const height = Math.round(h / res);
  const params = new URLSearchParams({
    service: 'WMS',
    version: '1.3.0',
    request: 'GetMap',
    layers: PAT_LAYER,
    styles: '',
    crs: PAT_CRS,
    bbox: [x0, y0, x0 + width * res, y0 + height * res].map((v) => v.toFixed(2)).join(','),
    width: String(width),
    height: String(height),
    format: 'image/geotiff',
  });
  return { url: `${PAT_WMS}?${params}`, widthM: width * res, heightM: height * res, res };
}
