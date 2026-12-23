import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { parseSize, rectCorners, sameName, zoneAt } from './geom';
import type { Group, LabelMode, Layer, Note, NoteKind, Paper, Placement, Project, Selection, SheetPage, SheetSettings, Vehicle, Zone, ColumnSetting, TableId } from './types';
import { clearGroupColumn, clearVehicleColumn, columnSettings, isCustom } from './columns';
import { layersOf, NEW_LAYER_RULES, pageLayerKey } from './layers';

/** Mappa web di sfondo: nessuna, OpenStreetMap o foto satellitare. */
export type Basemap = 'none' | 'pat' | 'osm' | 'hot' | 'street' | 'gray' | 'opentopo' | 'topo' | 'sat';

export const BASEMAP_CREDITS: Record<Exclude<Basemap, 'none'>, string> = {
  pat: 'Ortofoto 2015 © Provincia autonoma di Trento',
  osm: '© OpenStreetMap contributors',
  hot: '© OpenStreetMap contributors, stile Humanitarian (HOT), tiles OSM France',
  street: 'Mappa stradale © Esri e collaboratori',
  gray: 'Mappa © Esri e collaboratori',
  opentopo: '© OpenStreetMap contributors, SRTM · stile © OpenTopoMap (CC-BY-SA)',
  topo: 'Mappa © Esri e collaboratori',
  sat: 'Foto satellitare © Esri, Maxar, Earthstar Geographics',
};

export const ZONE_COLORS = ['#e8730c', '#1f7a1f', '#1f6fd1', '#c81fc8', '#4b2a9a', '#0aa39b', '#b8860b'];

export const DEFAULT_PAGE: SheetPage = { info: 'tr', title: 'bl' };

export function defaultSheet(): SheetSettings {
  return { logos: [], infoTitle: 'INFO ASSISTENZA', infoText: '', warning: '', pages: {} };
}

/** Tavola aperta in anteprima: zoneId null = complessivo. */
export interface SheetView {
  zoneId: string | null;
  paper: Paper;
}

export function emptyProject(): Project {
  return { version: 1, name: 'Nuovo progetto', crs: null, tiffName: null, zones: [], groups: [], vehicles: [] };
}

interface State {
  project: Project;
  /** Cambia ogni volta che si apre/crea/importa un progetto. */
  loadId: number;
  selection: Selection;
  labelMode: LabelMode;
  /** Vista principale: mappa con tabelle sotto, oppure solo tabelle a tutto schermo. */
  view: 'mappa' | 'tabelle';
  setView: (v: 'mappa' | 'tabelle') => void;
  photoOpacity: number;
  /** Mappa web di sfondo. */
  basemap: Basemap;
  setBasemap: (b: Basemap) => void;
  basemapOpacity: number;
  /** Crediti del server da cui arriva davvero la mappa di sfondo (per la stampa). */
  basemapCredit: string;
  setBasemapCredit: (c: string) => void;
  setBasemapOpacity: (o: number) => void;
  /** Aggancio magnetico tra piazzole attivo. */
  snap: boolean;
  setSnap: (v: boolean) => void;
  /** Anteprima tavola aperta (null = mappa normale). */
  sheetView: SheetView | null;
  setSheetView: (v: SheetView | null) => void;
  /** Apre una tavola in anteprima con il formato che le era stato assegnato. */
  openSheet: (zoneId: string | null) => void;
  /** Fattore per i testi della mappa: 1 a schermo, proporzionale al foglio in anteprima e stampa. */
  textScale: number;
  setTextScale: (k: number) => void;
  updateSheet: (patch: Partial<SheetSettings>) => void;
  addNote: (n: Note) => void;
  updateNote: (id: string, patch: Partial<Note>) => void;
  deleteNote: (id: string) => void;
  updatePage: (key: string, patch: Partial<SheetPage>) => void;
  /** Livello in cui finiscono i nuovi disegni (null = quello del loro tipo). */
  activeLayer: string | null;
  setActiveLayer: (id: string | null) => void;
  addLayer: (name: string) => string;
  updateLayer: (id: string, patch: Partial<Layer>) => void;
  /** Colonne delle tabelle: ordine, nomi, stampa. */
  setColumns: (t: TableId, cols: ColumnSetting[]) => void;
  /** Elimina una colonna e i dati scritti dentro. */
  removeColumn: (t: TableId, id: string) => void;
  /** Elimina un livello: i suoi disegni tornano nel livello del loro tipo. */
  deleteLayer: (id: string) => void;
  moveLayer: (id: string, dir: -1 | 1) => void;
  /** Accende/spegne un livello in una tavola per una versione (undefined = torna alla regola del livello). */
  setPageLayer: (key: string, layerId: string, mode: LabelMode, value: boolean | undefined) => void;
  setProject: (p: Project) => void;
  /** Aggiornamento arrivato dall'altro PC: cambia i dati senza ricentrare la mappa né togliere la selezione. */
  applyRemote: (p: Project) => void;
  rename: (name: string) => void;
  select: (s: Selection) => void;
  setLabelMode: (m: LabelMode) => void;
  setPhotoOpacity: (o: number) => void;
  setCrs: (crs: string | null, tiffName: string | null) => void;
  addZone: (z: Zone) => void;
  updateZone: (id: string, patch: Partial<Zone>) => void;
  deleteZone: (id: string) => void;
  addGroup: (g: Group) => void;
  updateGroup: (code: string, patch: Partial<Group>) => void;
  placeGroup: (code: string, pos: Placement | undefined) => void;
  deleteGroup: (code: string) => void;
  updateVehicle: (id: string, patch: Partial<Vehicle>) => void;
  addVehicle: (v: Vehicle) => void;
  /** Imposta il team di assistenza e mette la vettura nel gruppo di quel team (creandolo se manca). */
  setVehicleTeam: (id: string, team: string) => void;
  /** Assegna a un gruppo un'assistenza: tutte le vetture con quell'assistenza passano in quel gruppo. */
  setGroupTeam: (code: string, team: string) => void;
  deleteVehicle: (id: string) => void;
}

const mapProject = (s: State, f: (p: Project) => Partial<Project>) => ({ project: { ...s.project, ...f(s.project) } });

export const useStore = create<State>()(
  persist(
    (set) => ({
      project: emptyProject(),
      loadId: 0,
      selection: null,
      labelMode: 'dim',
      view: 'mappa',
      setView: (view) => set({ view }),
      photoOpacity: 0.6,
      basemap: 'none',
      setBasemap: (basemap) => set({ basemap }),
      basemapOpacity: 1,
      basemapCredit: '',
      setBasemapCredit: (basemapCredit) => set({ basemapCredit }),
      setBasemapOpacity: (basemapOpacity) => set({ basemapOpacity }),
      snap: true,
      setSnap: (snap) => set({ snap }),
      sheetView: null,
      setSheetView: (sheetView) => set({ sheetView, selection: null }),
      openSheet: (zoneId) =>
        set((s) => ({ sheetView: { zoneId, paper: s.project.sheet?.pages[zoneId ?? 'all']?.paper ?? 'A3' }, selection: null })),
      textScale: 1,
      setTextScale: (textScale) => set({ textScale }),
      addNote: (n) => set((s) => ({ ...mapProject(s, (p) => ({ notes: [...(p.notes ?? []), n] })), selection: { kind: 'note', id: n.id } })),
      updateNote: (id, patch) =>
        set((s) => mapProject(s, (p) => ({ notes: (p.notes ?? []).map((n) => (n.id === id ? { ...n, ...patch } : n)) }))),
      deleteNote: (id) => set((s) => ({ ...mapProject(s, (p) => ({ notes: (p.notes ?? []).filter((n) => n.id !== id) })), selection: null })),
      updateSheet: (patch) => set((s) => mapProject(s, (p) => ({ sheet: { ...(p.sheet ?? defaultSheet()), ...patch } }))),
      updatePage: (key, patch) =>
        set((s) =>
          mapProject(s, (p) => {
            const sheet = p.sheet ?? defaultSheet();
            return { sheet: { ...sheet, pages: { ...sheet.pages, [key]: { ...DEFAULT_PAGE, ...sheet.pages[key], ...patch } } } };
          }),
        ),
      activeLayer: null,
      setActiveLayer: (activeLayer) => set({ activeLayer }),
      addLayer: (name) => {
        const id = `liv-${newId().slice(0, 8)}`;
        set((s) => ({
          ...mapProject(s, (p) => ({ layers: [...layersOf(p), { id, name, visible: true, locked: false, rules: { ...NEW_LAYER_RULES } }] })),
          activeLayer: id,
        }));
        return id;
      },
      setColumns: (t, cols) => set((s) => mapProject(s, (p) => ({ columns: { ...p.columns, [t]: cols } }))),
      removeColumn: (t, id) =>
        set((s) =>
          mapProject(s, (p) => {
            const cols = columnSettings(p, t)
              .filter((c) => !(isCustom(id) && c.id === id))
              .map((c) => (c.id === id ? { ...c, removed: true } : c));
            return t === 'vetture'
              ? { columns: { ...p.columns, [t]: cols }, vehicles: p.vehicles.map((v) => clearVehicleColumn(v, id)) }
              : { columns: { ...p.columns, [t]: cols }, groups: p.groups.map((g) => clearGroupColumn(g, id)) };
          }),
        ),
      updateLayer: (id, patch) => set((s) => mapProject(s, (p) => ({ layers: layersOf(p).map((l) => (l.id === id ? { ...l, ...patch } : l)) }))),
      deleteLayer: (id) =>
        set((s) => ({
          ...mapProject(s, (p) => ({
            layers: layersOf(p).filter((l) => l.id !== id || l.system),
            notes: (p.notes ?? []).map((n) => (n.layerId === id ? { ...n, layerId: undefined } : n)),
          })),
          activeLayer: s.activeLayer === id ? null : s.activeLayer,
        })),
      moveLayer: (id, dir) =>
        set((s) =>
          mapProject(s, (p) => {
            const ls = [...layersOf(p)];
            const i = ls.findIndex((l) => l.id === id);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= ls.length) return {};
            [ls[i], ls[j]] = [ls[j], ls[i]];
            return { layers: ls };
          }),
        ),
      setPageLayer: (key, layerId, mode, value) =>
        set((s) =>
          mapProject(s, (p) => {
            const sheet = p.sheet ?? defaultSheet();
            const page = { ...DEFAULT_PAGE, ...sheet.pages[key] };
            const layers = { ...page.layers };
            if (value === undefined) delete layers[pageLayerKey(layerId, mode)];
            else layers[pageLayerKey(layerId, mode)] = value;
            return { sheet: { ...sheet, pages: { ...sheet.pages, [key]: { ...page, layers } } } };
          }),
        ),
      setProject: (project) => set((s) => ({ project, selection: null, sheetView: null, loadId: s.loadId + 1, activeLayer: null })),
      applyRemote: (project) =>
        set((s) => {
          // Se l'elemento selezionato è stato eliminato dall'altro PC, si toglie la selezione.
          const sel = s.selection;
          const exists =
            !sel ||
            (sel.kind === 'group' && project.groups.some((g) => g.code === sel.code)) ||
            (sel.kind === 'zone' && project.zones.some((z) => z.id === sel.id)) ||
            (sel.kind === 'note' && (project.notes ?? []).some((n) => n.id === sel.id));
          return { project, selection: exists ? sel : null };
        }),
      rename: (name) => set((s) => mapProject(s, () => ({ name }))),
      select: (selection) => set({ selection }),
      setLabelMode: (labelMode) => set({ labelMode }),
      setPhotoOpacity: (photoOpacity) => set({ photoOpacity }),
      setCrs: (crs, tiffName) => set((s) => mapProject(s, () => ({ crs, tiffName }))),
      addZone: (z) => set((s) => ({ ...mapProject(s, (p) => ({ zones: [...p.zones, z] })), selection: { kind: 'zone', id: z.id } })),
      updateZone: (id, patch) =>
        set((s) =>
          mapProject(s, (p) => {
            const zones = p.zones.map((z) => (z.id === id ? { ...z, ...patch } : z));
            const old = p.zones.find((z) => z.id === id)?.name;
            const name = patch.name;
            // Rinominando una zona, chi ci stava dentro prende il nuovo nome.
            if (!old || name === undefined || !name.trim() || sameName(old, name)) return { zones };
            const rn = <T extends { area: string }>(x: T): T => (sameName(x.area, old) ? { ...x, area: name } : x);
            return { zones, groups: p.groups.map(rn), vehicles: p.vehicles.map(rn) };
          }),
        ),
      deleteZone: (id) =>
        set((s) => ({ ...mapProject(s, (p) => ({ zones: p.zones.filter((z) => z.id !== id) })), selection: null })),
      addGroup: (g) => set((s) => mapProject(s, (p) => ({ groups: [...p.groups, g] }))),
      updateGroup: (code, patch) =>
        set((s) =>
          mapProject(s, (p) => {
            const newCode = patch.code;
            const renamed = newCode !== undefined && newCode !== code;
            // Rinominare il team di un gruppo rinomina il team delle sue vetture.
            const team = patch.team;
            return {
              groups: p.groups.map((g) => (g.code === code ? { ...g, ...patch } : g)),
              vehicles: p.vehicles.map((v) =>
                v.groupCode !== code ? v : { ...v, ...(renamed ? { groupCode: newCode } : {}), ...(team !== undefined ? { team } : {}) },
              ),
            };
          }),
        ),
      // Posiziona la piazzola; se finisce dentro una zona, l'Area del gruppo e delle sue vetture diventa quella zona.
      placeGroup: (code, pos) =>
        set((s) =>
          mapProject(s, (p) => {
            const g = p.groups.find((gg) => gg.code === code);
            const zone = g && pos ? zoneAt(rectCorners(pos, g.length, g.width), p.zones) : null;
            const area = zone?.name;
            return {
              groups: p.groups.map((gg) => (gg.code === code ? { ...gg, pos, ...(area ? { area } : {}) } : gg)),
              vehicles: area ? p.vehicles.map((v) => (v.groupCode === code ? { ...v, area } : v)) : p.vehicles,
            };
          }),
        ),
      deleteGroup: (code) =>
        set((s) => ({
          ...mapProject(s, (p) => ({
            groups: p.groups.filter((g) => g.code !== code),
            vehicles: p.vehicles.map((v) => (v.groupCode === code ? { ...v, groupCode: '' } : v)),
          })),
          selection: null,
        })),
      updateVehicle: (id, patch) =>
        set((s) => mapProject(s, (p) => ({ vehicles: p.vehicles.map((v) => (v.id === id ? { ...v, ...patch } : v)) }))),
      addVehicle: (v) => set((s) => mapProject(s, (p) => ({ vehicles: [...p.vehicles, v] }))),
      setVehicleTeam: (id, team) => set((s) => mapProject(s, (p) => assignTeam(p, id, team))),
      setGroupTeam: (code, team) => set((s) => mapProject(s, (p) => assignGroupTeam(p, code, team))),
      deleteVehicle: (id) => set((s) => mapProject(s, (p) => ({ vehicles: p.vehicles.filter((v) => v.id !== id) }))),
    }),
    {
      name: 'appassistenze-progetto',
      partialize: (s) => ({ project: s.project, labelMode: s.labelMode, photoOpacity: s.photoOpacity, view: s.view, snap: s.snap, basemap: s.basemap, basemapOpacity: s.basemapOpacity }),
    },
  ),
);

export function newId(): string {
  return crypto.randomUUID();
}

/** Numeri di gara (o etichetta) da mostrare nella piazzola in tavola Num. */
export function groupNumbers(g: Group, vehicles: Vehicle[]): string[] {
  if (g.kind === 'jolly') return [];
  if (g.label) return [g.label];
  return vehicles
    .filter((v) => v.groupCode === g.code && v.status !== 'ritirato')
    .map((v) => v.num)
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b)
    .map(String);
}

/** Lettere libere per una nuova zona (A, B, C…). */
export function nextLetter(zones: Zone[]): string {
  const used = new Set(zones.map((z) => (z.letter ?? '').toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const l = String.fromCharCode(65 + i);
    if (!used.has(l)) return l;
  }
  return '';
}

/** Valori iniziali di un nuovo disegno. */
export const NOTE_DEFAULTS: Record<NoteKind, Pick<Note, 'text' | 'color' | 'size'>> = {
  arrow: { text: '', color: '#e00000', size: 3 },
  road: { text: '', color: '#8f8f8f', size: 5 },
  label: { text: 'TESTO', color: '#111111', size: 16 },
  callout: { text: 'TESTO', color: '#1f6fd1', size: 16 },
  co: { text: 'C.O.', color: '#d81e1e', size: 14 },
  dim: { text: '', color: '#111111', size: 16 },
};

export const NOTE_NAMES: Record<NoteKind, string> = {
  arrow: 'Freccia',
  road: 'Strada',
  label: 'Etichetta',
  callout: 'Etichetta con freccia',
  co: 'Controllo orario',
  dim: 'Quota',
};

/** Gruppo "normale" (non jolly, non gommista): quelli che si formano per team di assistenza. */
const isTeamGroup = (g: Group) => g.kind !== 'jolly' && g.displayCode !== 'G';

/** Prossimo codice gruppo libero: 001, 002, … dopo il numero più alto già usato. */
export function nextGroupCode(groups: Group[]): string {
  const nums = groups.map((g) => parseInt(g.code, 10)).filter((n) => Number.isFinite(n));
  let n = (nums.length ? Math.max(...nums) : 0) + 1;
  while (groups.some((g) => g.code === String(n).padStart(3, '0'))) n++;
  return String(n).padStart(3, '0');
}

/**
 * Tutte le vetture con lo stesso team di assistenza stanno nello stesso gruppo (una piazzola):
 * scrivendo il team, la vettura entra nel gruppo di quel team, oppure ne nasce uno nuovo.
 * Un gruppo rimasto vuoto sparisce se non è ancora sulla mappa.
 */
function assignTeam(p: Project, id: string, rawTeam: string): Partial<Project> {
  const team = rawTeam.trim().replace(/\s+/g, ' ');
  const v = p.vehicles.find((x) => x.id === id);
  if (!v) return {};
  let groups = p.groups;
  const old = groups.find((g) => g.code === v.groupCode);
  const othersInOld = old ? p.vehicles.filter((x) => x.id !== id && x.groupCode === old.code).length : 0;
  let groupCode = v.groupCode;
  let area = v.area;
  let finalTeam = team;

  if (isGM(v)) {
    // I gommisti hanno ognuno la sua piazzola: il team ne cambia solo il nome.
    if (old) groups = groups.map((g) => (g.code === old.code ? { ...g, team, label: team || g.label } : g));
    else if (team) {
      // Gommista nuovo: gli si crea la sua piazzola.
      const code = nextGroupCode(groups);
      const size = parseSize(v.size) ?? [10, 8];
      groups = [...groups, { code, displayCode: code, team, label: team, length: size[0], width: size[1], area: '', note: '' }];
      groupCode = code;
    }
  } else if (!team) {
    groupCode = '';
  } else {
    const target = groups.find((g) => isTeamGroup(g) && sameName(g.team, team));
    if (target) {
      groupCode = target.code;
      area = target.area || area;
      finalTeam = target.team; // scritto come nel gruppo
    } else if (old && isTeamGroup(old) && othersInOld === 0) {
      // Era da sola nel suo gruppo: si rinomina il gruppo (tiene codice e posizione sulla mappa).
      groups = groups.map((g) => (g.code === old.code ? { ...g, team } : g));
    } else {
      const code = nextGroupCode(groups);
      const size = parseSize(v.size) ?? [10, 8];
      groups = [...groups, { code, displayCode: code, team, length: size[0], width: size[1], area: v.area, note: '' }];
      groupCode = code;
    }
  }
  // Il vecchio gruppo, se ora è vuoto e non ancora disegnato, si toglie.
  if (old && old.code !== groupCode && othersInOld === 0 && !old.pos && isTeamGroup(old)) {
    groups = groups.filter((g) => g.code !== old.code);
  }
  return {
    groups,
    vehicles: p.vehicles.map((x) => (x.id === id ? { ...x, team: finalTeam, groupCode, area } : x)),
  };
}

/**
 * Il gruppo diventa la piazzola dell'assistenza scelta: le vetture con quell'assistenza ci entrano
 * (lasciando gli altri gruppi); quelle che c'erano con un'altra assistenza vanno nel gruppo della loro.
 */
function assignGroupTeam(p: Project, code: string, team: string): Partial<Project> {
  const g = p.groups.find((x) => x.code === code);
  if (!g) return {};
  let groups = p.groups.map((x) => (x.code === code ? { ...x, team } : x));
  const emptied = new Set<string>();
  let vehicles = p.vehicles.map((v) => {
    if (isGM(v)) return v;
    if (team && sameName(v.team, team) && v.groupCode !== code) {
      if (v.groupCode) emptied.add(v.groupCode);
      return { ...v, team, groupCode: code, area: g.area || v.area };
    }
    return v;
  });
  // Chi era nel gruppo con un'altra assistenza si riassegna in base alla propria.
  let proj: Project = { ...p, groups, vehicles };
  for (const v of vehicles.filter((x) => x.groupCode === code && !isGM(x) && !sameName(x.team, team))) {
    proj = { ...proj, ...assignTeam({ ...proj, vehicles: proj.vehicles.map((x) => (x.id === v.id ? { ...x, groupCode: '' } : x)) }, v.id, v.team) };
  }
  groups = proj.groups;
  vehicles = proj.vehicles;
  // I gruppi rimasti vuoti e non ancora sulla mappa si tolgono.
  groups = groups.filter((x) => !emptied.has(x.code) || x.code === code || x.pos || vehicles.some((v) => v.groupCode === x.code));
  return { groups, vehicles };
}

/** Gommista: nel campionato c'è scritto "GM". Ha sempre la sua piazzola. */
export const isGM = (v: { priority: string }) => v.priority.trim().toUpperCase() === 'GM';
