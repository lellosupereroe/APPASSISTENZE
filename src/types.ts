export type Coord = [number, number];

/** Area del parco assistenze (es. ROSALPINA), disegnata come poligono sulla foto. */
export interface Zone {
  id: string;
  /** Nome della zona, usato anche per collegare i gruppi (colonna AREA dell'Excel). */
  name: string;
  /** Lettera mostrata nelle tavole (AREA A, AREA B…). */
  letter?: string;
  color: string;
  coords: Coord[];
  /** Posizione dell'etichetta "AREA X" nella mappa complessiva. */
  labelPos?: Coord;
}

export type Corner = 'tl' | 'tr' | 'bl' | 'br';

/** Impaginazione di una tavola (complessivo o singola zona). */
export interface SheetPage {
  info: Corner;
  title: Corner;
  /** Inquadratura scelta per la tavola: [minX, minY, maxX, maxY]. */
  extent?: [number, number, number, number];
}

/** Testi e loghi comuni a tutte le tavole. */
export interface SheetSettings {
  logos: string[];
  infoTitle: string;
  infoText: string;
  warning: string;
  /** Chiave: id della zona, oppure "all" per il complessivo. */
  pages: Record<string, SheetPage>;
}

export type Paper = 'A3' | 'A2';

/** Posizione di una piazzola: centro in coordinate mappa (metri) e rotazione in gradi (antioraria). */
export interface Placement {
  x: number;
  y: number;
  rot: number;
}

/** Gruppo assistenza (GRP): una piazzola condivisa da una o più vetture. */
export interface Group {
  /** Chiave unica (es. "004", "Z_G-1"). */
  code: string;
  /** Codice mostrato in tavola Dim (es. "004", "G"). */
  displayCode: string;
  /** Testo da mostrare in tavola Num al posto dei numeri (es. nome del gommista). */
  label?: string;
  team: string;
  /** Lunghezza (lato lungo, lungo la strada) in metri. */
  length: number;
  /** Profondità in metri. */
  width: number;
  area: string;
  note: string;
  /** Misure diverse trovate nelle righe Excel del gruppo. */
  sizeVariants?: string[];
  pos?: Placement;
  /** "jolly": piazzola di riserva non assegnata (blu). */
  kind?: 'jolly';
}

export type Priority = 'M' | 'S' | 'GM' | '';
export type VehicleStatus = 'attivo' | 'ritirato' | 'da verificare';

/** Una vettura iscritta (una riga del foglio Assistenze). */
export interface Vehicle {
  id: string;
  num: number | null;
  team: string;
  noleggiatore: string;
  priority: Priority;
  driver1: string;
  driver2: string;
  make: string;
  model: string;
  scuderia: string;
  size: string;
  groupCode: string;
  area: string;
  referente: string;
  tel: string;
  note: string;
  status: VehicleStatus;
}

export interface Project {
  version: 1;
  name: string;
  /** Sistema di coordinate delle geometrie (preso dal GeoTIFF). */
  crs: string | null;
  tiffName: string | null;
  zones: Zone[];
  groups: Group[];
  vehicles: Vehicle[];
  sheet?: SheetSettings;
}

export type Selection = { kind: 'group'; code: string } | { kind: 'zone'; id: string } | null;
export type LabelMode = 'dim' | 'num';
