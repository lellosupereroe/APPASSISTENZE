export type Coord = [number, number];

/** Area del parco assistenze (es. ROSALPINA), disegnata come poligono sulla foto. */
export interface Zone {
  id: string;
  name: string;
  color: string;
  coords: Coord[];
}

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
}

export type Selection = { kind: 'group'; code: string } | { kind: 'zone'; id: string } | null;
export type LabelMode = 'dim' | 'num';
