import { useEffect, useMemo, useRef, useState } from 'react';
import OlMap from 'ol/Map';
import View from 'ol/View';
import Feature from 'ol/Feature';
import Polygon from 'ol/geom/Polygon';
import Point from 'ol/geom/Point';
import MultiPoint from 'ol/geom/MultiPoint';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import GeoTIFF from 'ol/source/GeoTIFF';
import Draw from 'ol/interaction/Draw';
import Translate from 'ol/interaction/Translate';
import Modify from 'ol/interaction/Modify';
import Collection from 'ol/Collection';
import ScaleLine from 'ol/control/ScaleLine';
import { defaults as defaultControls } from 'ol/control/defaults';
import { Circle, Fill, Stroke, Style, Text } from 'ol/style';
import { get as getProjection, Projection } from 'ol/proj';
import type { FeatureLike } from 'ol/Feature';
import 'ol/ol.css';

import { useStore, groupNumbers, newId, ZONE_COLORS } from './store';
import { centroid, findProblems, formatM, groupCorners, type Problems } from './geom';
import type { Coord, Group, LabelMode, Project, Selection } from './types';
import { mapApi } from './mapApi';

export type MapMode = 'select' | 'draw-zone';

interface Props {
  tiffFile: File | null;
  mode: MapMode;
  onModeChange: (m: MapMode) => void;
  onMessage: (msg: string) => void;
}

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
}

function groupStyle(g: Group, ctx: StyleCtx): Style[] {
  const corners = groupCorners(g);
  if (!corners) return [];
  const selected = ctx.selection?.kind === 'group' && ctx.selection.code === g.code;
  const overlap = ctx.problems.overlaps.has(g.code);
  const outside = ctx.problems.outside.has(g.code);
  const center = centroid(corners);
  const rot = textRotation(corners[0], corners[1]);

  const styles: Style[] = [
    new Style({
      fill: new Fill({ color: overlap ? 'rgba(255,0,255,0.35)' : 'rgba(255,60,60,0.28)' }),
      stroke: new Stroke({
        color: selected ? '#1a4bff' : overlap ? '#d000d0' : '#e00000',
        width: selected || overlap ? 3 : 1.6,
        lineDash: outside ? [6, 4] : undefined,
      }),
    }),
  ];

  if (ctx.labelMode === 'dim') {
    styles.push(
      new Style({
        geometry: new Point(center),
        text: new Text({ text: g.displayCode, font: '14px sans-serif', rotation: rot, fill: new Fill({ color: '#222' }) }),
      }),
      new Style({
        geometry: new Point(lerp(lerp(corners[0], corners[1], 0.5), center, 0.55)),
        text: new Text({ text: formatM(g.length), font: '10px sans-serif', rotation: rot, fill: new Fill({ color: '#000' }) }),
      }),
      new Style({
        geometry: new Point(lerp(lerp(corners[1], corners[2], 0.5), center, 0.3)),
        text: new Text({
          text: formatM(g.width),
          font: '10px sans-serif',
          rotation: textRotation(corners[1], corners[2]),
          fill: new Fill({ color: '#000' }),
        }),
      }),
    );
  } else {
    const nums = groupNumbers(g, ctx.project.vehicles);
    if (g.label) {
      styles.push(
        new Style({
          geometry: new Point(center),
          text: new Text({
            text: g.label,
            font: '10px sans-serif',
            rotation: rot,
            fill: new Fill({ color: '#d00000' }),
            backgroundFill: new Fill({ color: '#fff' }),
            backgroundStroke: new Stroke({ color: '#d00000', width: 1 }),
            padding: [1, 3, 1, 3],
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
            image: new Circle({ radius: 11, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: '#d00000', width: 1.2 }) }),
            text: new Text({ text: n, font: '11px sans-serif', fill: new Fill({ color: '#d00000' }) }),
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
  const selected = ctx.selection?.kind === 'zone' && ctx.selection.id === zone.id;
  const styles = [
    new Style({
      stroke: new Stroke({ color: zone.color, width: selected ? 5 : 4, lineDash: [16, 6, 3, 6] }),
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

export default function MapView({ tiffFile, mode, onModeChange, onMessage }: Props) {
  const targetRef = useRef<HTMLDivElement>(null);
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const labelMode = useStore((s) => s.labelMode);
  const photoOpacity = useStore((s) => s.photoOpacity);
  const loadId = useStore((s) => s.loadId);
  const problems = useMemo(() => findProblems(project.groups, project.zones), [project.groups, project.zones]);

  const ctxRef = useRef<StyleCtx>({ project, labelMode, selection, problems });
  ctxRef.current = { project, labelMode, selection, problems };

  const [layers] = useState(() => {
    const zoneSource = new VectorSource();
    const groupSource = new VectorSource();
    return {
      zoneSource,
      groupSource,
      zoneLayer: new VectorLayer({ source: zoneSource, style: (f) => zoneStyle(f, ctxRef.current), zIndex: 1 }),
      groupLayer: new VectorLayer({
        source: groupSource,
        style: (f) => {
          const g = ctxRef.current.project.groups.find((x) => x.code === f.get('code'));
          return g ? groupStyle(g, ctxRef.current) : [];
        },
        zIndex: 2,
        declutter: false,
      }),
      photoLayer: null as WebGLTileLayer | null,
      zoneModifyFeatures: new Collection<Feature>(),
    };
  });
  const mapRef = useRef<OlMap | null>(null);

  // Creazione mappa.
  useEffect(() => {
    const st = useStore.getState();
    const map = new OlMap({
      target: targetRef.current!,
      layers: [layers.zoneLayer, layers.groupLayer],
      view: new View({ projection: projectionFor(st.project.crs), center: [0, 0], resolution: 0.5 }),
      controls: defaultControls({ rotate: false }).extend([new ScaleLine({ units: 'metric', bar: true, steps: 4, text: true, minWidth: 140 })]),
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
      if ((map.get('mode') as MapMode) === 'draw-zone') return;
      let sel: Selection = null;
      map.forEachFeatureAtPixel(
        e.pixel,
        (f, layer) => {
          if (layer === layers.groupLayer) {
            sel = { kind: 'group', code: f.get('code') };
            return true;
          }
          if (layer === layers.zoneLayer && !sel) sel = { kind: 'zone', id: f.get('zoneId') };
          return false;
        },
        { hitTolerance: 3 },
      );
      useStore.getState().select(sel);
    });

    // Trascinamento piazzole.
    const translate = new Translate({ layers: [layers.groupLayer], hitTolerance: 2 });
    translate.on('translatestart', (e) => {
      const f = e.features.item(0);
      if (f) useStore.getState().select({ kind: 'group', code: f.get('code') });
    });
    translate.on('translateend', (e) => {
      const f = e.features.item(0);
      if (!f) return;
      const code = f.get('code') as string;
      const ring = (f.getGeometry() as Polygon).getCoordinates()[0].slice(0, 4) as Coord[];
      const [x, y] = centroid(ring);
      const g = useStore.getState().project.groups.find((gg) => gg.code === code);
      if (g?.pos) useStore.getState().placeGroup(code, { ...g.pos, x, y });
    });
    map.addInteraction(translate);

    // Modifica vertici della zona selezionata.
    const modify = new Modify({ features: layers.zoneModifyFeatures });
    modify.on('modifyend', (e) => {
      const f = e.features.item(0);
      if (!f) return;
      const ring = (f.getGeometry() as Polygon).getCoordinates()[0] as Coord[];
      useStore.getState().updateZone(f.get('zoneId'), { coords: ring.slice(0, -1) });
    });
    map.addInteraction(modify);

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
    const layer = new WebGLTileLayer({ source, opacity: useStore.getState().photoOpacity, zIndex: 0 });
    let cancelled = false;
    source
      .getView()
      .then((opts) => {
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

  // Sincronizza le geometrie con i dati.
  useEffect(() => {
    layers.zoneSource.clear();
    layers.zoneModifyFeatures.clear();
    for (const z of project.zones) {
      if (z.coords.length < 3) continue;
      const f = new Feature({ geometry: new Polygon([[...z.coords, z.coords[0]]]), zoneId: z.id });
      layers.zoneSource.addFeature(f);
      if (selection?.kind === 'zone' && selection.id === z.id) layers.zoneModifyFeatures.push(f);
    }
    layers.groupSource.clear();
    for (const g of project.groups) {
      const c = groupCorners(g);
      if (!c) continue;
      layers.groupSource.addFeature(new Feature({ geometry: new Polygon([[...c, c[0]]]), code: g.code }));
    }
  }, [project.zones, project.groups, selection, layers]);

  useEffect(() => {
    layers.groupLayer.changed();
    layers.zoneLayer.changed();
  }, [labelMode, selection, problems, project.vehicles, layers]);

  // Disegno nuova zona.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.set('mode', mode);
    if (mode !== 'draw-zone') return;
    const draw = new Draw({ type: 'Polygon', source: new VectorSource() });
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
      st.addZone({ id: newId(), name, color: ZONE_COLORS[st.project.zones.length % ZONE_COLORS.length], coords: ring.slice(0, -1) });
      onModeChange('select');
    });
    map.addInteraction(draw);
    return () => {
      map.removeInteraction(draw);
    };
  }, [mode, onModeChange]);

  return <div ref={targetRef} className="map" />;
}
