import { useEffect, useMemo, useRef, useState } from 'react';
import OlMap from 'ol/Map';
import View from 'ol/View';
import Feature from 'ol/Feature';
import Polygon from 'ol/geom/Polygon';
import Point from 'ol/geom/Point';
import LineString from 'ol/geom/LineString';
import MultiPoint from 'ol/geom/MultiPoint';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import GeoTIFF from 'ol/source/GeoTIFF';
import LayerGroup from 'ol/layer/Group';
import ImageLayer from 'ol/layer/Image';
import ImageStatic from 'ol/source/ImageStatic';
import TileLayer from 'ol/layer/Tile';
import XYZ from 'ol/source/XYZ';
import TileWMS from 'ol/source/TileWMS';
import { PAT_CRS, PAT_LAYER, PAT_WMS } from './pat';
import Draw from 'ol/interaction/Draw';
import Translate from 'ol/interaction/Translate';
import Modify from 'ol/interaction/Modify';
import Snap from 'ol/interaction/Snap';
import MouseWheelZoom from 'ol/interaction/MouseWheelZoom';
import DoubleClickZoom from 'ol/interaction/DoubleClickZoom';
import PinchZoom from 'ol/interaction/PinchZoom';
import KeyboardZoom from 'ol/interaction/KeyboardZoom';
import DragZoom from 'ol/interaction/DragZoom';
import Collection from 'ol/Collection';
import ScaleLine from 'ol/control/ScaleLine';
import { defaults as defaultControls } from 'ol/control/defaults';
import { Circle, Fill, Stroke, Style, Text } from 'ol/style';
import { get as getProjection, getTransformFromProjections, Projection } from 'ol/proj';
import type { FeatureLike } from 'ol/Feature';
import 'ol/ol.css';

import { useStore, groupNumbers, newId, nextLetter, NOTE_DEFAULTS, ZONE_COLORS } from './store';
import { planAll, type SideDims } from './dimPlacement';
import { dimensionStyles, dimText, noteStyle, roadStyle, type NoteCtx } from './noteStyles';
import { centroid, defaultLabelPos, findProblems, formatDim, setDimDecimals, groupCorners, smoothLine, nearestOnPolygon, rectCorners, snapPlacement, zoneTitle, type Problems } from './geom';
import type { Coord, Group, LabelMode, Layer, Note, NoteKind, Paper, Placement, Project, Selection, TextMm } from './types';
import { mapApi, resolutionFor, scaleOf } from './mapApi';
import { analyzePhoto, fullResThreshold, photoPreview } from './photoPreview';
import { BASEMAP_CREDITS, type Basemap } from './store';
import { textMmOf, textMultiplier } from './textSize';
import { layerLocked, layersOf, layerShown, LAYER_GROUPS, LAYER_ZONE_LABELS, LAYER_ZONES, noteLayerId, noteShown, type SheetCtx } from './layers';

export type MapMode = 'select' | 'draw-zone' | `draw-${NoteKind}`;

interface Props {
  tiffFile: File | null;
  mode: MapMode;
  onModeChange: (m: MapMode) => void;
  onMessage: (msg: string) => void;
}

/** Coordinate di un punto o di una linea. */
function featureCoords(f: Feature | FeatureLike): Coord[] {
  const g = f.getGeometry();
  if (g instanceof Point) {
    const c = g.getCoordinates();
    return [[c[0], c[1]]];
  }
  if (g instanceof LineString) return g.getCoordinates().map((c) => [c[0], c[1]] as Coord);
  return [];
}

interface BasemapServer {
  name: string;
  url: string;
  maxZoom: number;
  credit: string;
}

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const OSM_FR: BasemapServer = { name: 'OpenStreetMap France', url: 'https://{a-c}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', maxZoom: 19, credit: '© OpenStreetMap contributors, tiles OSM France' };
const ESRI_STREET: BasemapServer = { name: 'Esri', url: `${ESRI}/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, maxZoom: 19, credit: BASEMAP_CREDITS.street };

/**
 * Server per ogni mappa di sfondo, in ordine: se il primo non risponde si passa da soli al successivo.
 * OpenStreetMap ufficiale rifiuta le pagine aperte da file (senza "referer") e CARTO ora vuole una chiave
 * (risponde con l'immagine "API key required", che non si riconosce come errore): nessuno dei due è in elenco.
 */
const BASEMAP_SERVERS: Record<Exclude<Basemap, 'none'>, BasemapServer[]> = {
  pat: [{ name: 'Provincia di Trento', url: PAT_WMS, maxZoom: 21, credit: BASEMAP_CREDITS.pat }],
  osm: [OSM_FR, ESRI_STREET],
  hot: [{ name: 'OpenStreetMap HOT', url: 'https://{a-c}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', maxZoom: 19, credit: BASEMAP_CREDITS.hot }, OSM_FR, ESRI_STREET],
  street: [ESRI_STREET, OSM_FR],
  gray: [{ name: 'Esri', url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, maxZoom: 16, credit: BASEMAP_CREDITS.gray }],
  opentopo: [
    { name: 'OpenTopoMap', url: 'https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png', maxZoom: 17, credit: BASEMAP_CREDITS.opentopo },
    { name: 'Esri', url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`, maxZoom: 19, credit: BASEMAP_CREDITS.topo },
  ],
  topo: [{ name: 'Esri', url: `${ESRI}/World_Topo_Map/MapServer/tile/{z}/{y}/{x}`, maxZoom: 19, credit: BASEMAP_CREDITS.topo }],
  sat: [{ name: 'Esri', url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, maxZoom: 19, credit: BASEMAP_CREDITS.sat }],
};

function basemapSource(s: BasemapServer) {
  if (s.url === PAT_WMS) {
    // Senza crossOrigin: il server della Provincia non lo permette (per questo non va nelle stampe).
    return new TileWMS({
      url: PAT_WMS,
      params: { LAYERS: PAT_LAYER, FORMAT: 'image/jpeg', VERSION: '1.3.0' },
      projection: PAT_CRS,
      attributions: s.credit,
    });
  }
  // crossOrigin: le immagini devono poter finire nel PDF delle tavole.
  return new XYZ({ url: s.url, crossOrigin: 'anonymous', maxZoom: s.maxZoom, attributions: s.credit });
}

/**
 * Colori della foto con il "vuoto" trasparente: i pixel quasi neri (il riempimento attorno alle ortofoto)
 * e quelli segnati come nodata nel file.
 */
function photoStyle(source: GeoTIFF) {
  const n = source.bandCount;
  const alphaBand = source.nodataBandIndex ?? (n === 2 || n >= 4 ? n : undefined);
  const r = ['band', 1];
  const g = n >= 3 ? ['band', 2] : r;
  const b = n >= 3 ? ['band', 3] : r;
  const alpha = alphaBand ? ['band', alphaBand] : 1;
  const empty = ['<', ['+', r, g, b], BLACK_SUM];
  return { color: ['array', r, g, b, ['case', empty, 0, alpha]] };
}

/** Somma R+G+B (0..3, circa 20/765) sotto la quale un pixel è considerato riempimento nero. */
const BLACK_SUM = 0.08;

/** Proiezione locale in metri, usata finché non si carica una foto GeoTIFF. */
function projectionFor(crs: string | null): Projection {
  const code = crs ?? 'LOCALE-METRI';
  return (
    getProjection(code) ??
    new Projection({ code, units: 'm', extent: [-1e7, -1e7, 1e7, 1e7] })
  );
}

/** Angolo leggibile (testo mai capovolto), restituito come rotazione OpenLayers (oraria). */
function textRotation(a: Coord, b: Coord): number {
  let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (ang > Math.PI / 2) ang -= Math.PI;
  if (ang <= -Math.PI / 2) ang += Math.PI;
  return -ang;
}

const lerp = (a: Coord, b: Coord, t: number): Coord => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

interface StyleCtx {
  project: Project;
  labelMode: LabelMode;
  selection: Selection;
  problems: Problems;
  /** Fattore dei testi (1 a schermo, maggiore in anteprima/stampa). */
  k: number;
  /** Moltiplicatori della dimensione dei testi (dai mm scelti). */
  t: { groups: number; zones: number; dims: number };
  textMm: Required<TextMm>;
  paper: Paper;
  /** Disegni visibili qui (livelli ed eccezioni per tavola). */
  noteVisible: (n: Note) => boolean;
  /** Livelli bloccati: non si selezionano né si spostano. */
  locked: (layerId: string) => boolean;
  layers: Layer[];
}

const font = (px: number, k: number, weight = '') => `${weight} ${Math.round(px * k * 10) / 10}px sans-serif`.trim();

function groupStyle(g: Group, ctx: StyleCtx, res: number, shown?: Coord[]): Style[] {
  const corners = shown ?? groupCorners(g);
  if (!corners) return [];
  const k = ctx.k;
  const tk = k * ctx.t.groups;
  const jolly = g.kind === 'jolly';
  const selected = ctx.selection?.kind === 'group' && ctx.selection.code === g.code;
  const overlap = ctx.problems.overlaps.has(g.code);
  const outside = ctx.problems.outside.has(g.code);
  const center = centroid(corners);
  const rot = textRotation(corners[0], corners[1]);
  const base = jolly ? '#1a1ad6' : '#e00000';

  const styles: Style[] = [
    new Style({
      fill: new Fill({ color: overlap ? 'rgba(255,0,255,0.35)' : jolly ? 'rgba(70,70,255,0.35)' : 'rgba(255,60,60,0.28)' }),
      stroke: new Stroke({
        color: selected ? '#00b3ff' : overlap ? '#d000d0' : base,
        width: (selected || overlap ? 3 : 1.6) * k,
        lineDash: outside ? [6 * k, 4 * k] : undefined,
      }),
    }),
  ];

  if (ctx.labelMode === 'dim') {
    // Misure con lo stesso stile delle quote. Fuori dalla piazzola, sul lato libero (catena delle vetture
    // e totale), oppure dentro se fuori c'è un'altra piazzola, il bordo di un'area o un disegno.
    const dk = (k * ctx.t.dims * 10) / 16;
    const inset = 5 * k * res;
    const dim = (a: Coord, b: Coord, v: number) =>
      dimensionStyles(a, b, inset, { color: '#000', res: res, k, tk: dk, text: formatDim(v), ext: false, textTowardOffset: true });
    const textH = 16 * dk * 1.08;
    const first = 8 * k;
    const rowH = textH + 7 * k;
    const p = ctx.project;
    // Mentre la piazzola si trascina (angoli diversi da quelli salvati) le quote restano dentro.
    const saved = groupCorners(g);
    const moving = !saved || corners.some((c, i) => Math.abs(c[0] - saved[i][0]) + Math.abs(c[1] - saved[i][1]) > 1e-6);
    const plan = moving
      ? null
      : planAll(
          p,
          (rows) => (first + (rows - 1) * rowH + textH + 4 * k) * res,
          5 * k * res,
          (id) => {
            const n = (p.notes ?? []).find((x) => x.id === id);
            return !!n && ctx.noteVisible(n);
          },
          `${res.toPrecision(6)}|${k}|${dk}`,
        ).get(g.code);
    const outer = (sd: SideDims, v: number, row: number, chain: number[] | null) => {
      const off = sd.sign * (first + row * rowH) * res;
      const o = { color: '#000', res, k, tk: dk, ext: true, textTowardOffset: true };
      if (!chain) return dimensionStyles(sd.a, sd.b, off, { ...o, text: formatDim(v) });
      const len = Math.hypot(sd.b[0] - sd.a[0], sd.b[1] - sd.a[1]);
      const ux = (sd.b[0] - sd.a[0]) / len, uy = (sd.b[1] - sd.a[1]) / len;
      const out: Style[] = [];
      let t = 0;
      for (const part of chain) {
        const a: Coord = [sd.a[0] + ux * t, sd.a[1] + uy * t];
        t += part;
        const b: Coord = [sd.a[0] + ux * t, sd.a[1] + uy * t];
        out.push(...dimensionStyles(a, b, off, { ...o, text: formatDim(part) }));
      }
      return out;
    };
    const lengthDims = plan?.length
      ? plan.chain
        ? [...outer(plan.length, g.length, 0, plan.chain), ...outer(plan.length, g.length, 1, null)]
        : outer(plan.length, g.length, 0, null)
      : dim(corners[0], corners[1], g.length);
    const widthDims = plan?.width ? outer(plan.width, g.width, 0, null) : dim(corners[1], corners[2], g.width);
    styles.push(
      new Style({
        geometry: new Point(center),
        text: new Text({
          text: g.displayCode,
          font: font(14, tk, 'bold'),
          rotation: rot,
          fill: new Fill({ color: jolly ? base : '#222' }),
          stroke: new Stroke({ color: 'rgba(255,255,255,0.95)', width: 3.5 * tk }),
        }),
      }),
      ...lengthDims,
      ...widthDims,
    );
  } else if (!jolly) {
    const nums = groupNumbers(g, ctx.project.vehicles);
    if (g.label) {
      styles.push(
        new Style({
          geometry: new Point(center),
          text: new Text({
            text: g.label,
            font: font(10, tk),
            rotation: rot,
            fill: new Fill({ color: '#d00000' }),
            backgroundFill: new Fill({ color: '#fff' }),
            backgroundStroke: new Stroke({ color: '#d00000', width: k }),
            padding: [tk, 3 * tk, tk, 3 * tk],
          }),
        }),
      );
    } else {
      nums.forEach((n, i) => {
        const t = (i + 0.5) / nums.length;
        const p = lerp(lerp(corners[0], corners[3], 0.5), lerp(corners[1], corners[2], 0.5), t);
        styles.push(
          new Style({
            geometry: new Point(p),
            image: new Circle({ radius: 13 * tk, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: '#d00000', width: 1.2 * k }) }),
            text: new Text({ text: n, font: font(14, tk), fill: new Fill({ color: '#d00000' }) }),
          }),
        );
      });
    }
  }
  return styles;
}

function zoneStyle(feature: FeatureLike, ctx: StyleCtx): Style[] {
  const zone = ctx.project.zones.find((z) => z.id === feature.get('zoneId'));
  if (!zone) return [];
  const k = ctx.k;
  const selected = ctx.selection?.kind === 'zone' && ctx.selection.id === zone.id;
  const styles = [
    new Style({
      stroke: new Stroke({ color: zone.color, width: (selected ? 5 : 4) * k, lineDash: [16 * k, 6 * k, 3 * k, 6 * k] }),
      fill: new Fill({ color: selected ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0)' }),
    }),
  ];
  if (selected) {
    styles.push(
      new Style({
        geometry: new MultiPoint(zone.coords),
        image: new Circle({ radius: 5, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: zone.color, width: 2 }) }),
      }),
    );
  }
  return styles;
}

/** Etichetta "AREA X" con il becco colorato che punta al bordo della zona. */
function zoneLabelStyle(feature: FeatureLike, resolution: number, ctx: StyleCtx): Style[] {
  const zone = ctx.project.zones.find((z) => z.id === feature.get('zoneId'));
  if (!zone || zone.coords.length < 3) return [];
  const k = ctx.k;
  const tk = k * ctx.t.zones;
  const p = (feature.getGeometry() as Point).getCoordinates() as Coord;
  const tip = nearestOnPolygon(p, zone.coords);
  const dx = tip[0] - p[0];
  const dy = tip[1] - p[1];
  const len = Math.hypot(dx, dy) || 1;
  const half = 14 * k * resolution;
  const nx = (-dy / len) * half;
  const ny = (dx / len) * half;
  const [l1, l2] = zoneTitle(zone);
  return [
    new Style({
      geometry: new Polygon([[[p[0] + nx, p[1] + ny], tip, [p[0] - nx, p[1] - ny], [p[0] + nx, p[1] + ny]]]),
      fill: new Fill({ color: zone.color }),
    }),
    new Style({
      geometry: new Point(p),
      text: new Text({
        text: `${l1}\n${l2}`,
        font: font(12, tk, 'bold'),
        textAlign: 'center',
        fill: new Fill({ color: '#111' }),
        backgroundFill: new Fill({ color: '#fff' }),
        backgroundStroke: new Stroke({ color: '#111', width: 1.2 * tk }),
        padding: [4 * tk, 10 * tk, 3 * tk, 10 * tk],
      }),
    }),
  ];
}

/** Freccia o strada mentre la si disegna: si vede già la curva morbida. */
function curveSketchStyle(kind: 'arrow' | 'road') {
  const d = NOTE_DEFAULTS[kind];
  return (f: FeatureLike, res: number): Style[] => {
    const g = f.getGeometry();
    if (g instanceof Point) {
      return [new Style({ image: new Circle({ radius: 5, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: d.color, width: 2 }) }) })];
    }
    if (!(g instanceof LineString)) return [];
    const pts = g.getCoordinates() as Coord[];
    return [
      new Style({
        geometry: new LineString(smoothLine(pts)),
        stroke: new Stroke({ color: d.color, width: kind === 'road' ? Math.max(2, d.size / res) : d.size, lineCap: 'round', lineJoin: 'round' }),
      }),
      new Style({ geometry: new MultiPoint(pts), image: new Circle({ radius: 3, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: '#333', width: 1 }) }) }),
    ];
  };
}

/** Quota mentre la si disegna: linea tratteggiata e misura che segue il mouse. */
function dimSketchStyle(f: FeatureLike): Style[] {
  const g = f.getGeometry();
  if (g instanceof Point) {
    return [new Style({ image: new Circle({ radius: 5, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: '#111', width: 2 }) }) })];
  }
  if (!(g instanceof LineString)) return [];
  const c = g.getCoordinates() as Coord[];
  const styles = [new Style({ stroke: new Stroke({ color: '#111', width: 2, lineDash: [6, 4] }) })];
  if (c.length >= 2 && c[0] !== c[c.length - 1]) {
    const note = { text: '', coords: [c[0], c[c.length - 1]] } as Note;
    styles.push(
      new Style({
        geometry: new Point(c[c.length - 1]),
        text: new Text({
          text: dimText(note),
          font: 'bold 15px sans-serif',
          offsetY: -18,
          fill: new Fill({ color: '#111' }),
          stroke: new Stroke({ color: '#fff', width: 4 }),
        }),
      }),
    );
  }
  return styles;
}

export default function MapView({ tiffFile, mode, onModeChange, onMessage }: Props) {
  const targetRef = useRef<HTMLDivElement>(null);
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const labelMode = useStore((s) => s.labelMode);
  const photoOpacity = useStore((s) => s.photoOpacity);
  const loadId = useStore((s) => s.loadId);
  const textScale = useStore((s) => s.textScale);
  const sheetView = useStore((s) => s.sheetView);
  // Dove si guarda: mappa di lavoro o tavola, in versione Dimensioni o Numeri.
  const sheetCtx: SheetCtx = { key: sheetView ? (sheetView.zoneId ?? 'all') : null, mode: labelMode };
  const projLayers = useMemo(() => layersOf(project), [project]);
  const shownLayer = (id: string) => layerShown(project, projLayers.find((l) => l.id === id), sheetCtx);
  const showGroups = shownLayer(LAYER_GROUPS);
  const showZones = shownLayer(LAYER_ZONES);
  const showZoneLabels = shownLayer(LAYER_ZONE_LABELS);
  const noteVisible = (n: Note) => noteShown(project, projLayers, n, sheetCtx);
  const locked = (id: string) => layerLocked(projLayers, id);
  const problems = useMemo(() => findProblems(project.groups, project.zones), [project.groups, project.zones]);

  setDimDecimals(project.sheet?.dimDecimals ?? 2);
  const paper: Paper = sheetView?.paper ?? 'A3';
  const mm = textMmOf(project.sheet);
  const t = { groups: textMultiplier('groups', mm.groups, paper), zones: textMultiplier('zones', mm.zones, paper), dims: textMultiplier('dims', mm.dims, paper) };
  const ctxRef = useRef<StyleCtx>({ project, labelMode, selection, problems, k: textScale, t, textMm: mm, paper, noteVisible, locked, layers: projLayers });
  ctxRef.current = { project, labelMode, selection, problems, k: textScale, t, textMm: mm, paper, noteVisible, locked, layers: projLayers };

  const noteCtx = (): NoteCtx => {
    const c = ctxRef.current;
    return { k: c.k, textMm: c.textMm, paper: c.paper, selectedId: c.selection?.kind === 'note' ? c.selection.id : null, shown: c.noteVisible };
  };
  const findNote = (f: FeatureLike): Note | undefined => (ctxRef.current.project.notes ?? []).find((n) => n.id === f.get('noteId'));
  // Il disegno con i punti della geometria mostrata: mentre lo si sposta o modifica, segue il mouse.
  const liveNote = (f: FeatureLike): Note | undefined => {
    const n = findNote(f);
    if (!n) return undefined;
    const coords = featureCoords(f);
    return coords.length === n.coords.length ? { ...n, coords } : n;
  };

  const [layers] = useState(() => {
    const zoneSource = new VectorSource();
    const groupSource = new VectorSource();
    const labelSource = new VectorSource();
    const noteSource = new VectorSource();
    return {
      noteSource,
      noteLayer: new VectorLayer({
        source: noteSource,
        style: (f, res) => {
          const n = liveNote(f);
          return n ? noteStyle(n, res, noteCtx()) : [];
        },
        zIndex: 4,
      }),
      roadLayer: new VectorLayer({
        source: noteSource,
        style: (f, res) => {
          const n = liveNote(f);
          return n ? roadStyle(n, res, noteCtx()) : [];
        },
        zIndex: 1,
      }),
      zoneSource,
      groupSource,
      labelSource,
      labelLayer: new VectorLayer({ source: labelSource, style: (f, res) => zoneLabelStyle(f, res, ctxRef.current), zIndex: 5 }),
      zoneLayer: new VectorLayer({ source: zoneSource, style: (f) => zoneStyle(f, ctxRef.current), zIndex: 2 }),
      groupLayer: new VectorLayer({
        source: groupSource,
        style: (f, res) => {
          const g = ctxRef.current.project.groups.find((x) => x.code === f.get('code'));
          // Gli angoli vengono dalla geometria mostrata: durante il trascinamento le scritte la seguono.
          const ring = (f.getGeometry() as Polygon).getCoordinates()[0].slice(0, 4) as Coord[];
          return g ? groupStyle(g, ctxRef.current, res, ring) : [];
        },
        zIndex: 3,
        declutter: false,
      }),
      photoLayer: null as LayerGroup | null,
      basemapLayer: null as TileLayer | null,
      modifyFeatures: new Collection<Feature>(),
    };
  });
  const mapRef = useRef<OlMap | null>(null);

  // Creazione mappa.
  useEffect(() => {
    const st = useStore.getState();
    const map = new OlMap({
      target: targetRef.current!,
      layers: [layers.roadLayer, layers.zoneLayer, layers.groupLayer, layers.noteLayer, layers.labelLayer],
      view: new View({ projection: projectionFor(st.project.crs), center: [0, 0], resolution: 0.5 }),
      controls: defaultControls({ rotate: false }).extend([new ScaleLine({ units: 'metric', bar: true, steps: 4, text: false, minWidth: 140 })]),
    });
    mapRef.current = map;
    mapApi.map = map;

    // Inquadra le geometrie esistenti.
    const coords: Coord[] = [
      ...st.project.zones.flatMap((z) => z.coords),
      ...st.project.groups.flatMap((g) => groupCorners(g) ?? []),
    ];
    if (coords.length) {
      const xs = coords.map((c) => c[0]);
      const ys = coords.map((c) => c[1]);
      map.getView().fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: [40, 40, 40, 40] });
    }

    // Clic: selezione.
    map.on('click', (e) => {
      if ((map.get('mode') as MapMode) !== 'select') return;
      let sel: Selection = null;
      map.forEachFeatureAtPixel(
        e.pixel,
        (f, layer) => {
          const c = ctxRef.current;
          const note = findNote(f);
          if (note && c.locked(noteLayerId(note, c.layers))) return false;
          if (layer === layers.labelLayer) {
            if (c.locked(LAYER_ZONE_LABELS)) return false;
            sel = { kind: 'zone', id: f.get('zoneId') };
            return true;
          }
          if (layer === layers.noteLayer && note?.kind !== 'road') {
            sel = { kind: 'note', id: f.get('noteId') };
            return true;
          }
          if (layer === layers.groupLayer) {
            if (c.locked(LAYER_GROUPS)) return false;
            sel = { kind: 'group', code: f.get('code') };
            return true;
          }
          if (layer === layers.roadLayer && note?.kind === 'road' && sel?.kind !== 'group') {
            sel = { kind: 'note', id: f.get('noteId') };
            return true;
          }
          if (layer === layers.zoneLayer && !sel && !c.locked(LAYER_ZONES)) sel = { kind: 'zone', id: f.get('zoneId') };
          return false;
        },
        { hitTolerance: 3 },
      );
      useStore.getState().select(sel);
    });

    // Trascinamento piazzole.
    const translate = new Translate({ layers: [layers.groupLayer], hitTolerance: 2, filter: () => !ctxRef.current.locked(LAYER_GROUPS) });
    // Durante il trascinamento la posizione "grezza" segue il mouse; quella mostrata può agganciarsi alle vicine.
    let drag: { code: string; start: Coord; startPos: Placement; result: Placement; snappedTo?: string } | null = null;
    translate.on('translatestart', (e) => {
      const f = e.features.item(0);
      if (!f) return;
      const code = f.get('code') as string;
      useStore.getState().select({ kind: 'group', code });
      const g = useStore.getState().project.groups.find((gg) => gg.code === code);
      if (g?.pos) drag = { code, start: [e.coordinate[0], e.coordinate[1]], startPos: g.pos, result: g.pos };
    });
    translate.on('translating', (e) => {
      const f = e.features.item(0);
      if (!f || !drag) return;
      const s = useStore.getState();
      const g = s.project.groups.find((gg) => gg.code === drag!.code);
      if (!g) return;
      const raw = { ...drag.startPos, x: drag.startPos.x + e.coordinate[0] - drag.start[0], y: drag.startPos.y + e.coordinate[1] - drag.start[1] };
      const noSnap = !s.snap || (e.mapBrowserEvent.originalEvent as PointerEvent).altKey;
      const res = map.getView().getResolution() ?? 1;
      // Aggancio entro ~20 px dello schermo, qualunque sia lo zoom.
      const snapped = noSnap ? null : snapPlacement(g, raw, s.project.groups, 20 * res, { sticky: drag.snappedTo });
      drag.result = snapped?.pos ?? raw;
      drag.snappedTo = snapped?.to;
      const c = rectCorners(drag.result, g.length, g.width);
      f.setGeometry(new Polygon([[...c, c[0]]]));
    });
    translate.on('translateend', () => {
      if (!drag) return;
      useStore.getState().placeGroup(drag.code, drag.result);
      drag = null;
    });
    map.addInteraction(translate);

    // Trascinamento dei disegni liberi (solo quello selezionato, per non spostarli per sbaglio).
    const moveNote = new Translate({
      layers: [layers.noteLayer, layers.roadLayer],
      hitTolerance: 4,
      filter: (f) => {
        const sel = useStore.getState().selection;
        const n = findNote(f);
        return sel?.kind === 'note' && sel.id === f.get('noteId') && !!n && !ctxRef.current.locked(noteLayerId(n, ctxRef.current.layers));
      },
    });
    moveNote.on('translateend', (e) => {
      const f = e.features.item(0);
      if (!f) return;
      useStore.getState().updateNote(f.get('noteId'), { coords: featureCoords(f) });
    });
    map.addInteraction(moveNote);

    // Trascinamento etichette "AREA X".
    const moveLabel = new Translate({ layers: [layers.labelLayer], hitTolerance: 6, filter: () => !ctxRef.current.locked(LAYER_ZONE_LABELS) });
    moveLabel.on('translateend', (e) => {
      const f = e.features.item(0);
      if (!f) return;
      const c = (f.getGeometry() as Point).getCoordinates() as Coord;
      useStore.getState().updateZone(f.get('zoneId'), { labelPos: [c[0], c[1]] });
    });
    map.addInteraction(moveLabel);

    // In anteprima tavola: ricorda l'inquadratura scelta per quella tavola.
    map.on('moveend', () => {
      const s = useStore.getState();
      const busy = ['printing', 'exporting', 'restoring'].some((c) => document.body.classList.contains(c));
      if (!s.sheetView || busy) return;
      const size = map.getSize();
      if (!size) return;
      const e = map.getView().calculateExtent(size);
      const key = s.sheetView.zoneId ?? 'all';
      const page = s.project.sheet?.pages[key];
      const fixed = page?.scale;
      const now = scaleOf(map.getView().getResolution() ?? 1, size[0], s.sheetView.paper);
      if (fixed && page?.scaleLocked && Math.abs(now - fixed) / fixed >= 0.01) {
        // Scala bloccata: qualunque cambio di zoom viene annullato.
        map.getView().setResolution(resolutionFor(fixed, size[0], s.sheetView.paper));
        return;
      }
      // Se si zooma via da una scala fissa (non bloccata), la tavola torna "libera".
      const keep = fixed && Math.abs(now - fixed) / fixed < 0.01;
      s.updatePage(key, { extent: [e[0], e[1], e[2], e[3]], scale: keep ? fixed : undefined });
    });

    // Modifica vertici della zona o del disegno selezionato.
    const modify = new Modify({ features: layers.modifyFeatures });
    // Le estremità delle quote si agganciano a piazzole e zone mentre le si trascina.
    const modifySnaps = [layers.groupSource, layers.zoneSource].map((source) => new Snap({ source, pixelTolerance: 12 }));
    modify.on('modifystart', (e) => {
      const n = findNote(e.features.item(0));
      modifySnaps.forEach((s) => s.setActive(n?.kind === 'dim'));
    });
    modify.on('modifyend', (e) => {
      modifySnaps.forEach((s) => s.setActive(false));
      const f = e.features.item(0);
      if (!f) return;
      if (f.get('noteId')) {
        useStore.getState().updateNote(f.get('noteId'), { coords: featureCoords(f) });
        return;
      }
      const ring = (f.getGeometry() as Polygon).getCoordinates()[0] as Coord[];
      useStore.getState().updateZone(f.get('zoneId'), { coords: ring.slice(0, -1) });
    });
    map.addInteraction(modify);
    modifySnaps.forEach((s) => {
      s.setActive(false);
      map.addInteraction(s);
    });

    return () => {
      map.setTarget(undefined);
      mapApi.map = null;
    };
  }, [layers]);

  // Foto aerea GeoTIFF.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !tiffFile) return;
    const source = new GeoTIFF({ sources: [{ blob: tiffFile }], convertToRGB: 'auto', normalize: true });
    const full = new WebGLTileLayer({ source });
    // Gruppo foto: foto vera (da vicino) + eventuale anteprima ridotta (da lontano).
    const layer = new LayerGroup({ layers: [full], opacity: useStore.getState().photoOpacity, zIndex: 0 });
    let cancelled = false;
    Promise.all([source.getView(), analyzePhoto(tiffFile).catch(() => null)])
      .then(([opts, info]) => {
        if (cancelled) return;
        const proj = getProjection(opts.projection as Projection | string) as Projection;
        const code = proj.getCode();
        const st = useStore.getState();
        const hasGeom = st.project.zones.length > 0 || st.project.groups.some((g) => g.pos);
        if (st.project.crs && st.project.crs !== code && hasGeom) {
          onMessage(`Attenzione: il progetto è in ${st.project.crs}, la foto in ${code}. Le geometrie potrebbero non coincidere.`);
        } else if (proj.getUnits() !== 'm') {
          onMessage(`Attenzione: la foto è in ${code} (unità: ${proj.getUnits()}), le misure in metri non saranno corrette.`);
        } else {
          onMessage(`Foto caricata (${code}).`);
        }
        st.setCrs(code, tiffFile.name);
        const view = new View({ projection: proj, center: opts.center, resolution: 0.5 });
        map.setView(view);
        if (layers.photoLayer) map.removeLayer(layers.photoLayer);
        layers.photoLayer = layer;
        map.getLayers().insertAt(0, layer);
        full.setStyle(photoStyle(source));
        if (info?.needsPreview) {
          // Foto pesante senza piramidi: da lontano si mostra un'anteprima ridotta, preparata una volta sola.
          // Se l'anteprima è a piena risoluzione, la lettura a pezzi del file non serve proprio.
          const threshold = info.previewOnly ? 0 : fullResThreshold(info);
          if (info.previewOnly) full.setVisible(false);
          else full.setMaxResolution(threshold);
          const t0 = Date.now();
          photoPreview(
            tiffFile,
            info,
            (f) =>
              onMessage(
                `${info.previewOnly ? 'Preparo la foto' : "Preparo l'anteprima della foto"} (${info.width}×${info.height} px, solo la prima volta)… ${Math.round(f * 100)}%`,
              ),
            () => cancelled,
          )
            .then((blob) => {
              if (!blob || cancelled) return;
              const url = URL.createObjectURL(blob);
              const preview = new ImageLayer({
                source: new ImageStatic({ url, imageExtent: info.extent, projection: proj }),
                minResolution: threshold,
              });
              layer.getLayers().insertAt(0, preview);
              if (Date.now() - t0 > 1500) onMessage('Foto pronta. La prossima volta che apri questa foto si vedrà subito.');
            })
            .catch((err: unknown) => onMessage(`Anteprima della foto non riuscita: ${err instanceof Error ? err.message : String(err)}. La foto si vede solo da vicino.`));
        }
        if (!hasGeom && opts.extent) view.fit(opts.extent);
        else {
          const coords: Coord[] = [...st.project.zones.flatMap((z) => z.coords), ...st.project.groups.flatMap((g) => groupCorners(g) ?? [])];
          if (coords.length) {
            const xs = coords.map((c) => c[0]);
            const ys = coords.map((c) => c[1]);
            view.fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], { padding: [40, 40, 40, 40] });
          } else if (opts.extent) view.fit(opts.extent);
        }
      })
      .catch((err: unknown) => onMessage(`Impossibile leggere il GeoTIFF: ${err instanceof Error ? err.message : String(err)}`));
    return () => {
      cancelled = true;
    };
  }, [tiffFile, layers, onMessage]);

  // Mappa web di sfondo (sotto la foto). Va rifatta quando cambia la proiezione della vista.
  const basemap = useStore((s) => s.basemap);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      if (layers.basemapLayer) map.removeLayer(layers.basemapLayer);
      layers.basemapLayer = null;
      if (basemap === 'none') return;
      const proj = map.getView().getProjection();
      if (!getTransformFromProjections(proj, getProjection('EPSG:3857')!)) {
        onMessage(
          proj.getCode() === 'LOCALE-METRI'
            ? basemap === 'pat'
              ? 'Ortofoto della Provincia: premi “📍 Vai a San Martino di Castrozza” qui sotto, oppure carica prima la tua foto GeoTIFF.'
              : 'Mappa di sfondo: serve un progetto in coordinate reali. Carica prima la foto GeoTIFF (basta una volta, poi il progetto le ricorda).'
            : `Mappa di sfondo non disponibile per il sistema di coordinate ${proj.getCode()}.`,
        );
        return;
      }
      const servers = BASEMAP_SERVERS[basemap];
      const tryServer = (i: number) => {
        const server = servers[i];
        const source = basemapSource(server);
        // Se il server rifiuta tutte le prime immagini (bloccato, irraggiungibile) si prova il successivo.
        let ok = 0;
        let failed = 0;
        const current = () => layers.basemapLayer?.getSource() === source;
        source.on('tileloadend', () => {
          if (!current()) return;
          ok++;
          if (ok === 1 && i > 0) onMessage(`Mappa di sfondo: ${servers[0].name} non risponde, uso ${server.name}.`);
        });
        source.on('tileloaderror', () => {
          if (!current()) return;
          failed++;
          if (ok > 0 || failed !== 4) return;
          if (i + 1 < servers.length) tryServer(i + 1);
          else
            onMessage(
              'La mappa dal web non si carica: nessun server risponde. Controlla la connessione a internet; se sei su una rete aziendale o pubblica, potrebbe bloccare queste mappe.',
            );
        });
        if (layers.basemapLayer) map.removeLayer(layers.basemapLayer);
        mapApi.basemapLayer = null;
        layers.basemapLayer = new TileLayer({ source, zIndex: -1, opacity: useStore.getState().basemapOpacity });
        // Immagini senza permesso CORS: la stampa deve saltare questo livello.
        layers.basemapLayer.set('noPrint', server.url === PAT_WMS);
        map.addLayer(layers.basemapLayer);
        mapApi.basemapLayer = layers.basemapLayer;
        useStore.getState().setBasemapCredit(server.credit);
      };
      tryServer(0);
    };
    apply();
    map.on('change:view', apply);
    return () => map.un('change:view', apply);
  }, [basemap, layers, onMessage]);

  // Progetto aperto/nuovo senza foto: allinea la proiezione della vista e inquadra le geometrie.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tiffFile) return;
    if (layers.photoLayer) {
      map.removeLayer(layers.photoLayer);
      layers.photoLayer = null;
    }
    const proj = projectionFor(project.crs);
    if (map.getView().getProjection().getCode() !== proj.getCode()) {
      map.setView(new View({ projection: proj, center: [0, 0], resolution: 0.5 }));
    }
    const st = useStore.getState();
    const coords: Coord[] = [...st.project.zones.flatMap((z) => z.coords), ...st.project.groups.flatMap((g) => groupCorners(g) ?? [])];
    if (coords.length) mapApi.fit(coords, 40);
  }, [project.crs, loadId, tiffFile, layers]);

  useEffect(() => {
    layers.photoLayer?.setOpacity(photoOpacity);
  }, [photoOpacity, layers]);
  const basemapOpacity = useStore((s) => s.basemapOpacity);
  useEffect(() => {
    layers.basemapLayer?.setOpacity(basemapOpacity);
  }, [basemapOpacity, basemap, layers]);

  // Sincronizza le geometrie con i dati. Solo quando cambiano i dati, non la selezione:
  // ricreare gli oggetti mentre li si trascina li lascerebbe fermi fino al rilascio.
  useEffect(() => {
    layers.zoneSource.clear();
    layers.noteSource.clear();
    for (const n of project.notes ?? []) {
      if (!n.coords.length) continue;
      const geom = n.coords.length === 1 ? new Point(n.coords[0]) : new LineString(n.coords);
      layers.noteSource.addFeature(new Feature({ geometry: geom, noteId: n.id }));
    }
    for (const z of project.zones) {
      if (z.coords.length < 3) continue;
      layers.zoneSource.addFeature(new Feature({ geometry: new Polygon([[...z.coords, z.coords[0]]]), zoneId: z.id }));
    }
    layers.labelSource.clear();
    for (const z of project.zones) {
      if (z.coords.length < 3) continue;
      layers.labelSource.addFeature(new Feature({ geometry: new Point(z.labelPos ?? defaultLabelPos(z)), zoneId: z.id }));
    }
    layers.groupSource.clear();
    for (const g of project.groups) {
      const c = groupCorners(g);
      if (!c) continue;
      layers.groupSource.addFeature(new Feature({ geometry: new Polygon([[...c, c[0]]]), code: g.code }));
    }
  }, [project.zones, project.groups, project.notes, layers]);

  // Scala bloccata nella tavola in anteprima: zoom della mappa spento (si può solo spostare).
  const zoomLocked = useStore((s) => {
    const sv = s.sheetView;
    const page = sv ? s.project.sheet?.pages[sv.zoneId ?? 'all'] : undefined;
    return !!(page?.scale && page.scaleLocked);
  });
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getInteractions().forEach((i) => {
      if (i instanceof MouseWheelZoom || i instanceof DoubleClickZoom || i instanceof PinchZoom || i instanceof KeyboardZoom || i instanceof DragZoom) {
        i.setActive(!zoomLocked);
      }
    });
    map.getTargetElement()?.classList.toggle('zoom-locked', zoomLocked);
  }, [zoomLocked]);

  // Zona o disegno selezionato: i suoi vertici si possono modificare.
  useEffect(() => {
    layers.modifyFeatures.clear();
    const f =
      selection?.kind === 'note'
        ? layers.noteSource.getFeatures().find((x) => x.get('noteId') === selection.id)
        : selection?.kind === 'zone'
          ? layers.zoneSource.getFeatures().find((x) => x.get('zoneId') === selection.id)
          : undefined;
    // Livello bloccato: niente modifica dei vertici.
    const c = ctxRef.current;
    const note = f && findNote(f);
    const isLocked = note ? c.locked(noteLayerId(note, c.layers)) : selection?.kind === 'zone' && c.locked(LAYER_ZONES);
    if (f && !isLocked) layers.modifyFeatures.push(f);
  }, [selection, project.zones, project.notes, project.layers, layers]);

  useEffect(() => {
    layers.groupLayer.changed();
    layers.zoneLayer.changed();
    layers.labelLayer.changed();
    layers.noteLayer.changed();
    layers.roadLayer.changed();
  }, [labelMode, selection, problems, project.vehicles, project.sheet, project.layers, sheetView, textScale, layers]);

  // Livelli piazzole / zone / etichette: acceso o spento qui (spento = né visibile né cliccabile).
  useEffect(() => {
    layers.groupLayer.setVisible(showGroups);
    layers.zoneLayer.setVisible(showZones);
    layers.labelLayer.setVisible(showZoneLabels);
  }, [showGroups, showZones, showZoneLabels, layers]);

  // Disegno di una nuova zona o di un disegno libero.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.set('mode', mode);
    if (mode === 'select') return;
    let draw: Draw;
    if (mode === 'draw-zone') {
      draw = new Draw({ type: 'Polygon', source: new VectorSource() });
      draw.on('drawend', (e) => {
        const ring = (e.feature.getGeometry() as Polygon).getCoordinates()[0] as Coord[];
        const st = useStore.getState();
        let typed: string | null = null;
        try {
          typed = window.prompt('Nome della zona (es. ROSALPINA):', '');
        } catch {
          // Alcuni ambienti (anteprime) bloccano prompt(): si usa un nome provvisorio.
        }
        const name = (typed ?? '').trim().toUpperCase() || `ZONA ${st.project.zones.length + 1}`;
        st.addZone({ id: newId(), name, letter: nextLetter(st.project.zones), color: ZONE_COLORS[st.project.zones.length % ZONE_COLORS.length], coords: ring.slice(0, -1) });
        onModeChange('select');
      });
    } else {
      const kind = mode.slice('draw-'.length) as NoteKind;
      const isPoint = kind === 'label' || kind === 'co';
      draw = new Draw({
        type: isPoint ? 'Point' : 'LineString',
        maxPoints: kind === 'callout' || kind === 'dim' ? 2 : undefined,
        source: new VectorSource(),
        style: kind === 'dim' ? dimSketchStyle : kind === 'arrow' || kind === 'road' ? curveSketchStyle(kind) : undefined,
      });
      draw.on('drawend', (e) => {
        const st = useStore.getState();
        st.addNote({
          id: newId(),
          kind,
          coords: featureCoords(e.feature),
          ...NOTE_DEFAULTS[kind],
          ...(kind === 'arrow' || kind === 'road' ? { smooth: true } : {}),
          // Nel livello attivo, se scelto; altrimenti in quello del suo tipo.
          ...(st.activeLayer ? { layerId: st.activeLayer } : {}),
        });
        onModeChange('select');
      });
    }
    map.addInteraction(draw);
    // Aggancio ad angoli e lati di piazzole e zone (va aggiunto dopo il disegno). Alt lo sospende.
    const snaps = [layers.groupSource, layers.zoneSource, layers.noteSource].map((source) => new Snap({ source, pixelTolerance: 12 }));
    snaps.forEach((s) => map.addInteraction(s));
    const onKey = (e: KeyboardEvent) => snaps.forEach((s) => s.setActive(!e.altKey));
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    return () => {
      map.removeInteraction(draw);
      snaps.forEach((s) => map.removeInteraction(s));
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
    };
  }, [mode, onModeChange, layers]);

  return <div ref={targetRef} className="map" />;
}
