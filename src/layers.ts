import type { Layer, LabelMode, Note, NoteKind, Project } from './types';

/**
 * Livelli: ogni elemento grafico sta in un livello; ogni tavola decide quali livelli mostrare.
 * I livelli di sistema riproducono le regole di prima (quote solo nelle Dimensioni, "AREA X" solo nel complessivo…).
 */

const ALL = { overview: true, areas: true, dim: true, num: true };

export const LAYER_GROUPS = 'piazzole';
export const LAYER_ZONES = 'zone';
export const LAYER_ZONE_LABELS = 'etichette-aree';

export const DEFAULT_LAYERS: Layer[] = [
  { id: LAYER_GROUPS, name: 'Piazzole', visible: true, locked: false, rules: ALL, system: true },
  { id: LAYER_ZONES, name: 'Zone (contorni)', visible: true, locked: false, rules: ALL, system: true },
  { id: LAYER_ZONE_LABELS, name: 'Etichette “AREA”', visible: true, locked: false, rules: { ...ALL, areas: false }, system: true },
  { id: 'strade', name: 'Strade', visible: true, locked: false, rules: ALL, system: true },
  { id: 'frecce', name: 'Frecce', visible: true, locked: false, rules: ALL, system: true },
  { id: 'testi', name: 'Testi ed etichette', visible: true, locked: false, rules: ALL, system: true },
  { id: 'simboli', name: 'Simboli (C.O.)', visible: true, locked: false, rules: ALL, system: true },
  { id: 'quote', name: 'Quote', visible: true, locked: false, rules: { ...ALL, num: false }, system: true },
];

export const NEW_LAYER_RULES = ALL;

/** Livello predefinito per ogni tipo di disegno. */
export const KIND_LAYER: Record<NoteKind, string> = {
  road: 'strade',
  arrow: 'frecce',
  label: 'testi',
  callout: 'testi',
  co: 'simboli',
  dim: 'quote',
};

/** Livelli del progetto: quelli salvati, più quelli di sistema che mancano (progetti vecchi). */
export function layersOf(p: Project): Layer[] {
  const saved = p.layers ?? [];
  const missing = DEFAULT_LAYERS.filter((d) => !saved.some((l) => l.id === d.id));
  if (!saved.length) return DEFAULT_LAYERS;
  // I livelli di sistema mancanti vanno nella loro posizione naturale (in fondo va bene).
  return [...saved, ...missing];
}

export function noteLayerId(n: Note, layers: Layer[]): string {
  return n.layerId && layers.some((l) => l.id === n.layerId) ? n.layerId : KIND_LAYER[n.kind];
}

/** Dove si guarda: tavola ("all" o id zona; null = mappa di lavoro) e versione Dimensioni/Numeri. */
export interface SheetCtx {
  key: string | null;
  mode: LabelMode;
}

export const pageLayerKey = (layerId: string, mode: LabelMode) => `${layerId}|${mode}`;

/** Il livello compare? Sulla mappa di lavoro conta l'occhio; in una tavola le sue regole o la scelta della tavola. */
/** Il livello è bloccato (non selezionabile né spostabile)? */
export function layerLocked(layers: Layer[], id: string): boolean {
  return !!layers.find((l) => l.id === id)?.locked;
}

export function layerShown(p: Project, layer: Layer | undefined, sheet: SheetCtx): boolean {
  if (!layer) return true;
  // Mappa di lavoro: l'occhio del livello e la versione (le quote, per esempio, solo con "Dimensioni").
  if (sheet.key === null) return layer.visible && (sheet.mode === 'dim' ? layer.rules.dim : layer.rules.num);
  const chosen = p.sheet?.pages[sheet.key]?.layers?.[pageLayerKey(layer.id, sheet.mode)];
  if (chosen !== undefined) return chosen;
  return layerDefault(layer, { key: sheet.key, mode: sheet.mode });
}

export function layerDefault(layer: Layer, sheet: { key: string; mode: LabelMode }): boolean {
  const r = layer.rules;
  return (sheet.key === 'all' ? r.overview : r.areas) && (sheet.mode === 'dim' ? r.dim : r.num);
}

/** Eccezione del singolo disegno (compresa la vecchia opzione "solo complessivo"). */
export function noteSheets(n: Note): Note['sheets'] {
  if (n.sheets) return n.sheets;
  return n.overviewOnly ? { mode: 'only', keys: ['all'] } : undefined;
}

/** Il disegno compare? Livello + eccezione per tavola. */
export function noteShown(p: Project, layers: Layer[], n: Note, sheet: SheetCtx): boolean {
  const layer = layers.find((l) => l.id === noteLayerId(n, layers));
  if (!layerShown(p, layer, sheet)) return false;
  const ex = noteSheets(n);
  if (!ex || sheet.key === null) return true;
  const inList = ex.keys.includes(sheet.key);
  return ex.mode === 'only' ? inList : !inList;
}
