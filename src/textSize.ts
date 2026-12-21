import { mapMm, SHEET_REF_WIDTH } from './mapApi';
import { NOTE_DEFAULTS } from './store';
import type { Note, Paper, SheetSettings, TextMm } from './types';

/**
 * Dimensioni dei testi in millimetri sulla carta stampata: altezza delle lettere maiuscole e dei numeri.
 * Restano uguali su ogni formato (un testo da 4 mm è alto 4 mm in A4 come in A0).
 */

/** Altezza delle maiuscole rispetto alla dimensione del carattere. */
const CAP = 0.72;

export const DEFAULT_TEXT_MM: TextMm = { groups: 4, zones: 3.5, notes: 4, boxes: 8 };

/** Dimensione base (px a foglio di riferimento) dei testi principali di ogni tipo. */
const BASE_PX = { groups: 14, zones: 12, notes: 16 };
/** Il titolo dell'area nel riquadro è alto 2,6% della larghezza del foglio. */
const TITLE_CQW = 2.6;

export function textMmOf(sheet: SheetSettings | undefined): TextMm {
  return { ...DEFAULT_TEXT_MM, ...sheet?.textMm };
}

/** mm di carta per px del foglio di riferimento. */
const refMmPerPx = (paper: Paper) => mapMm(paper)[0] / SHEET_REF_WIDTH;

/** Moltiplicatore da applicare ai testi della mappa per ottenere l'altezza voluta. */
export function textMultiplier(kind: 'groups' | 'zones', mm: number, paper: Paper): number {
  return mm / (CAP * BASE_PX[kind] * refMmPerPx(paper));
}

/** Ingrandimento dei riquadri (info e titolo), tarato sul titolo dell'area. */
export function boxScale(mm: number, paper: Paper): number {
  return mm / ((CAP * TITLE_CQW * mapMm(paper)[0]) / 100);
}

/** Altezza (mm) della scritta di un disegno: la sua, oppure quella predefinita. */
export function noteTextMm(n: Note, notesMm: number): number {
  return n.textMm ?? Math.round(((notesMm * n.size) / NOTE_DEFAULTS[n.kind].size) * 10) / 10;
}

/** Dimensione del carattere (px a foglio di riferimento) per un'altezza in mm. */
export function fontPxForMm(mm: number, paper: Paper): number {
  return mm / CAP / refMmPerPx(paper);
}
