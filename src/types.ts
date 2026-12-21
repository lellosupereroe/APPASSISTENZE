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

/**
 * Disegno libero sopra la mappa:
 * - arrow: freccia del senso di marcia (linea con pallino all'inizio e punta alla fine)
 * - road: strada (linea grigia larga in metri)
 * - label: etichetta di testo
 * - callout: etichetta con becco che punta a un punto (coords = [etichetta, punta])
 * - co: simbolo controllo orario, con testo sotto
 * - dim: quota (coords = [inizio, fine]), con la misura scritta sopra
 */
export type NoteKind = 'arrow' | 'road' | 'label' | 'callout' | 'co' | 'dim';

export interface Note {
  id: string;
  kind: NoteKind;
  coords: Coord[];
  text: string;
  color: string;
  /** Strada: larghezza in metri. Freccia: spessore in px. Etichetta: dimensione del testo in px. */
  size: number;
  /** Mostra solo nella tavola complessiva. */
  overviewOnly?: boolean;
  /** Altezza della scritta in mm; assente = quella predefinita per i disegni. */
  textMm?: number;
  /** Freccia e strada: linea curva (spline) che passa morbida per i punti. */
  smooth?: boolean;
  /** Quota: distanza (m) della linea di misura dai punti misurati; il segno sceglie il lato. */
  offset?: number;
}

/** Impaginazione di una tavola (complessivo o singola zona). */
export interface SheetPage {
  info: Corner;
  title: Corner;
  /** Inquadratura scelta per la tavola: [minX, minY, maxX, maxY]. */
  extent?: [number, number, number, number];
  /** Scala fissa della tavola (es. 500 = 1:500); assente = libera, decide lo zoom. */
  scale?: number;
  /** Scala bloccata: lo zoom della mappa è disattivato finché non la si sblocca. */
  scaleLocked?: boolean;
  /** Formato di carta scelto per questa tavola (assente = A3). */
  paper?: Paper;
}

/** Testi e loghi comuni a tutte le tavole. */
export interface SheetSettings {
  logos: string[];
  infoTitle: string;
  infoText: string;
  warning: string;
  /** Chiave: id della zona, oppure "all" per il complessivo. */
  pages: Record<string, SheetPage>;
  /** Altezza dei testi in mm sulla carta, uguale su ogni formato. */
  textMm?: TextMm;
}

/** Altezza delle maiuscole e dei numeri, in mm sulla carta stampata. */
export interface TextMm {
  /** Numeri di gara e codici delle piazzole (le misure sono un po' più piccole). */
  groups: number;
  /** Etichette "AREA X" nel complessivo. */
  zones: number;
  /** Scritte di etichette, fumetti e simboli disegnati (predefinita). */
  notes: number;
  /** Titolo dell'area; il riquadro info cresce in proporzione. */
  boxes: number;
  /** Misure delle piazzole e scritte delle quote. */
  dims?: number;
}

export type Paper = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';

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
  notes?: Note[];
}

export type Selection = { kind: 'group'; code: string } | { kind: 'zone'; id: string } | { kind: 'note'; id: string } | null;
export type LabelMode = 'dim' | 'num';
