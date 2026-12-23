import { layerDefault, layersOf, pageLayerKey } from './layers';
import { BASEMAP_CREDITS, DEFAULT_PAGE, defaultSheet, useStore, type Basemap } from './store';
import { boxScale as boxScaleFor, DEFAULT_TEXT_MM, textMmOf } from './textSize';
import { defaultLabelPos, groupCorners, sameName, zoneTitle } from './geom';
import { useEffect, useState } from 'react';
import { FRAME_MM, mapApi, mapMm, PAPER_MM, PAPERS, resolutionFor, SCALES, scaleOf } from './mapApi';
import type { PrintPage } from './exportPages';
import type { Coord, Corner, Paper, Project, TextMm } from './types';

const CORNERS: [Corner, string][] = [
  ['tl', 'In alto a sinistra'],
  ['tr', 'In alto a destra'],
  ['bl', 'In basso a sinistra'],
  ['br', 'In basso a destra'],
];

export function pageKey(zoneId: string | null) {
  return zoneId ?? 'all';
}

/** Coordinate da inquadrare per una tavola: la zona, oppure tutto. */
export function sheetCoords(project: Project, zoneId: string | null): Coord[] {
  const zone = project.zones.find((z) => z.id === zoneId);
  if (zone) return zone.coords;
  return [
    ...project.zones.flatMap((z) => (z.coords.length >= 3 ? [...z.coords, z.labelPos ?? defaultLabelPos(z)] : [])),
    ...project.groups.flatMap((g) => groupCorners(g) ?? []),
    ...(project.notes ?? []).filter((n) => n.kind !== 'road').flatMap((n) => n.coords),
  ];
}

/**
 * Inquadra la mappa per una tavola: con la scala fissa (centro dell'inquadratura salvata),
 * altrimenti l'inquadratura salvata, altrimenti tutto il contenuto.
 */
export function framePage(zoneId: string | null, paper: Paper, padding = 60) {
  const map = mapApi.map;
  const size = map?.getSize();
  if (!map || !size) return;
  const s = useStore.getState();
  const page = s.project.sheet?.pages[pageKey(zoneId)];
  const view = map.getView();
  const e = page?.extent;
  if (page?.scale) {
    const c = sheetCoords(s.project, zoneId);
    const center = e ? [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2] : c.length ? [(Math.min(...c.map((p) => p[0])) + Math.max(...c.map((p) => p[0]))) / 2, (Math.min(...c.map((p) => p[1])) + Math.max(...c.map((p) => p[1]))) / 2] : view.getCenter();
    view.setResolution(resolutionFor(page.scale, size[0], paper));
    if (center) view.setCenter(center);
  } else if (e) view.fit(e, { padding: [0, 0, 0, 0] });
  else mapApi.fit(sheetCoords(s.project, zoneId), padding, 0);
}

/** Scala attuale della tavola in anteprima, aggiornata mentre si zooma. */
function useCurrentScale(paper: Paper) {
  const [scale, setScale] = useState<number | null>(null);
  useEffect(() => {
    const map = mapApi.map;
    if (!map) return;
    const update = () => {
      const size = map.getSize();
      const res = map.getView().getResolution();
      setScale(size && res ? scaleOf(res, size[0], paper) : null);
    };
    update();
    map.on('moveend', update);
    return () => map.un('moveend', update);
  }, [paper]);
  return scale;
}

/** Riquadri di una tavola: loghi + info assistenza, titolo dell'area. */
export function SheetBoxes({ zoneId, paper, info = true, title = true }: { zoneId: string | null; paper: Paper; info?: boolean; title?: boolean }) {
  const project = useStore((s) => s.project);
  const sheet = project.sheet ?? defaultSheet();
  const page = { ...DEFAULT_PAGE, ...sheet.pages[pageKey(zoneId)] };
  const zone = project.zones.find((z) => z.id === zoneId);
  const hasInfo = info && (sheet.logos.length > 0 || sheet.infoTitle || sheet.infoText || sheet.warning);
  const boxScale = boxScaleFor(textMmOf(sheet).boxes, paper);
  // Ingrandisce il riquadro restando attaccato al suo angolo.
  const scaled = (corner: Corner) => ({
    transform: Math.abs(boxScale - 1) < 0.005 ? undefined : `scale(${boxScale})`,
    transformOrigin: `${corner[0] === 't' ? 'top' : 'bottom'} ${corner[1] === 'l' ? 'left' : 'right'}`,
  });
  return (
    <>
      {hasInfo && (
        <div className={`sheet-box info ${page.info}`} style={scaled(page.info)}>
          {sheet.logos.length > 0 && (
            <div className="logos">
              {sheet.logos.map((src, i) => (
                <img key={i} src={src} alt="" />
              ))}
            </div>
          )}
          {sheet.infoTitle && <div className="i-title">{sheet.infoTitle}</div>}
          {sheet.infoText && <div className="i-text">{sheet.infoText}</div>}
          {sheet.warning && <div className="i-warn">{sheet.warning}</div>}
        </div>
      )}
      {zone && title && (
        <div className={`sheet-box title ${page.title}`} style={scaled(page.title)}>
          {zoneTitle(zone).map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      )}
    </>
  );
}

/** Riquadri sopra la mappa nell'anteprima tavola. */
export function SheetOverlay() {
  const sv = useStore((s) => s.sheetView);
  const page = useStore((s) => (sv ? s.project.sheet?.pages[pageKey(sv.zoneId)] : undefined));
  if (!sv) return null;
  return (
    <>
      <SheetBoxes zoneId={sv.zoneId} paper={sv.paper} />
      <div className="sheet-badge">
        {sv.paper}
        {page?.scale ? ` · 1:${page.scale.toLocaleString('it-IT')}` : ' · scala libera'}
        {page?.scale && page.scaleLocked ? ' 🔒' : ''}
      </div>
    </>
  );
}

/** Scala grafica in millimetri di carta, con una lunghezza "tonda" (1, 2, 5, 10, 20, 50… m). */
function ScaleBar({ metersPerMm, scale, widthMm }: { metersPerMm: number; scale?: number; widthMm: number }) {
  const ratio = scale ?? Math.round(metersPerMm * 100) * 10;
  // Lunga circa il 14% del foglio, come in A3, su qualsiasi formato.
  const target = 0.14 * widthMm * metersPerMm;
  const pow = Math.pow(10, Math.floor(Math.log10(target)));
  const nice = [1, 2, 5, 10].map((f) => f * pow).filter((v) => v <= target).pop() ?? pow;
  const mm = nice / metersPerMm;
  const fmt = (v: number) => `${Math.round(v * 100) / 100} m`;
  return (
    <div className="scale-bar" style={{ width: `${mm}mm` }}>
      <div className="bars">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={i % 2 ? 'dark' : ''} />
        ))}
      </div>
      <div className="labels">
        <span>0</span>
        <span>{fmt(nice / 2)}</span>
        <span>{fmt(nice)}</span>
      </div>
      <div className="ratio">Scala 1:{ratio.toLocaleString('it-IT')} · misure in metri</div>
    </div>
  );
}

/** Pagine pronte per la stampa (visibili solo nella stampa). */
export function PrintPages({ pages }: { pages: PrintPage[] }) {
  const basemap = useStore((s) => s.basemap);
  const credit = useStore((s) => s.basemapCredit);
  return (
    <div className="print-pages">
      {pages.map((p, i) => (
        <PrintSheet key={i} p={p} basemap={basemap} credit={credit} />
      ))}
    </div>
  );
}

function PrintSheet({ p, basemap, credit }: { p: PrintPage; basemap: Basemap; credit: string }) {
  const paper = p.paper;
  const [w, h] = PAPER_MM[paper];
  const s = p.show;
  // Vettoriale: SVG con lo sfondo come immagine sotto e i disegni come linee e testi veri.
  const map = p.svg ? (
    <svg
      className="page-map"
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${p.width} ${p.height}`}
      preserveAspectRatio="none"
      dangerouslySetInnerHTML={{
        __html: (p.image ? `<image href="${p.image}" x="0" y="0" width="${p.width}" height="${p.height}" preserveAspectRatio="none"/>` : '') + p.svg,
      }}
    />
  ) : p.image ? (
    <img className="page-map" src={p.image} alt="" />
  ) : null;
  return (
        <div className="print-page" data-paper={paper} style={{ width: `${w}mm`, height: `${h}mm` }}>
          <div className={`page-frame ${s.frame ? '' : 'no-frame'}`} style={{ inset: `${FRAME_MM}mm` }}>
            {map}
            <SheetBoxes zoneId={p.zoneId} paper={paper} info={s.info} title={s.title} />
            {s.scaleBar && <ScaleBar metersPerMm={p.metersPerMm} scale={p.scale} widthMm={mapMm(paper)[0]} />}
            {s.credits && basemap !== 'none' && <div className="credits">{credit || BASEMAP_CREDITS[basemap]}</div>}
          </div>
          {s.folds && (
            <>
              <span className="fold top" style={{ height: `${FRAME_MM}mm` }} />
              <span className="fold bottom" style={{ height: `${FRAME_MM}mm` }} />
              <span className="fold left" style={{ width: `${FRAME_MM}mm` }} />
              <span className="fold right" style={{ width: `${FRAME_MM}mm` }} />
            </>
          )}
        </div>
  );
}

/** Pannello laterale dell'anteprima tavola. */
export function SheetPanel({ onExport }: { onExport: () => void }) {
  const sv = useStore((s) => s.sheetView);
  const project = useStore((s) => s.project);
  const labelMode = useStore((s) => s.labelMode);
  const st = useStore.getState();
  const current = useCurrentScale(sv?.paper ?? 'A3');
  if (!sv) return null;
  const sheet = project.sheet ?? defaultSheet();
  const key = pageKey(sv.zoneId);
  const page = { ...DEFAULT_PAGE, ...sheet.pages[key] };
  const setScale = (v: number | undefined) => {
    st.updatePage(key, { scale: v });
    const map = mapApi.map;
    const size = map?.getSize();
    if (v && map && size) map.getView().setResolution(resolutionFor(v, size[0], sv.paper));
  };
  const locked = !!(page.scale && page.scaleLocked);
  const [mw, mh] = mapMm(sv.paper);
  const sorted = [...project.zones].sort((a, b) => (a.letter ?? '~').localeCompare(b.letter ?? '~'));

  const addLogos = async (files: FileList | null) => {
    if (!files) return;
    const urls = await Promise.all(
      [...files].map(
        (f) =>
          new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(String(r.result));
            r.onerror = () => reject(r.error);
            r.readAsDataURL(f);
          }),
      ),
    );
    st.updateSheet({ logos: [...sheet.logos, ...urls] });
  };

  return (
    <aside className="side inspector sheet-panel">
      <h3>Tavola</h3>
      <label>
        Quale tavola
        <select value={sv.zoneId ?? ''} onChange={(e) => st.openSheet(e.target.value || null)}>
          <option value="">Complessivo — {sheet.pages.all?.paper ?? 'A3'}</option>
          {sorted.map((z) => (
            <option key={z.id} value={z.id}>
              {zoneTitle(z).join(' ')} ({project.groups.filter((g) => g.pos && sameName(g.area, z.name)).length} piazzole) — {sheet.pages[z.id]?.paper ?? 'A3'}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <label>
          Versione
          <select value={labelMode} onChange={(e) => st.setLabelMode(e.target.value as 'dim' | 'num')}>
            <option value="num">Numeri</option>
            <option value="dim">Dimensioni</option>
          </select>
        </label>
        <label>
          Formato
          <select
            value={sv.paper}
            onChange={(e) => {
              const paper = e.target.value as Paper;
              st.updatePage(key, { paper });
              st.setSheetView({ ...sv, paper });
            }}
          >
            {PAPERS.map((p) => (
              <option key={p} value={p}>
                {p} ({PAPER_MM[p][0]}×{PAPER_MM[p][1]} mm)
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Riquadro info
        <select value={page.info} onChange={(e) => st.updatePage(key, { info: e.target.value as Corner })}>
          {CORNERS.map(([c, t]) => (
            <option key={c} value={c}>
              {t}
            </option>
          ))}
        </select>
      </label>
      {sv.zoneId && (
        <label>
          Titolo dell'area
          <select value={page.title} onChange={(e) => st.updatePage(key, { title: e.target.value as Corner })}>
            {CORNERS.map(([c, t]) => (
              <option key={c} value={c}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="row">
        <label>
          Scala
          <select
            value={page.scale ? String(page.scale) : ''}
            disabled={locked}
            onChange={(e) => setScale(e.target.value ? Number(e.target.value) : undefined)}
          >
            <option value="">Libera{current ? ` (ora 1:${Math.round(current).toLocaleString('it-IT')})` : ''}</option>
            {[...new Set([...SCALES, ...(page.scale ? [page.scale] : [])])]
              .sort((a, b) => a - b)
              .map((v) => (
                <option key={v} value={v}>
                  1:{v.toLocaleString('it-IT')}
                </option>
              ))}
          </select>
        </label>
        <label>
          Altra scala 1:
          <input
            type="number"
            min={50}
            step={50}
            placeholder="es. 600"
            disabled={locked}
            key={page.scale ?? 'libera'}
            defaultValue={page.scale ?? ''}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            onBlur={(e) => {
              const v = Math.round(Number(e.target.value));
              if (v >= 50 && v !== page.scale) setScale(v);
            }}
          />
        </label>
      </div>
      <label className={`check-row lock-row ${locked ? 'on' : ''}`}>
        <input
          type="checkbox"
          checked={locked}
          onChange={(e) => {
            if (!e.target.checked) return st.updatePage(key, { scaleLocked: false });
            // Senza una scala scelta, blocca quella attuale arrotondata.
            const v = page.scale ?? (current ? Math.max(50, Math.round(current / 10) * 10) : undefined);
            if (!v) return;
            setScale(v);
            st.updatePage(key, { scale: v, scaleLocked: true });
          }}
        />
        🔒 Blocca la scala {locked ? `(1:${page.scale!.toLocaleString('it-IT')})` : ''}
      </label>
      {current && (
        <p className="muted">
          A questa scala la mappa copre {Math.round((current * mw) / 1000)} × {Math.round((current * mh) / 1000)} m (dentro la cornice).
        </p>
      )}
      <p className="muted">
        Sposta la mappa per scegliere l'inquadratura: viene ricordata per ogni tavola, insieme al formato e alla scala.
        {locked
          ? ' Scala bloccata: lo zoom è spento, puoi solo spostare la mappa. Togli il lucchetto per cambiarla.'
          : ' Con una scala scelta, se zoomi a mano la tavola torna “libera”: bloccala col lucchetto per evitarlo.'}
      </p>
      <div className="buttons">
        <button
          title={page.scale ? 'Centra il contenuto mantenendo la scala scelta' : 'Inquadra tutto il contenuto'}
          onClick={() => {
            if (page.scale) {
              // Con una scala scelta si ricentra soltanto.
              st.updatePage(key, { extent: undefined });
              framePage(sv.zoneId, sv.paper);
            } else {
              st.updatePage(key, { extent: undefined });
              mapApi.fit(sheetCoords(project, sv.zoneId), 60);
            }
          }}
        >
          {page.scale ? 'Ricentra' : 'Reinquadra'}
        </button>
        <button className="primary" onClick={onExport} title="Stampa o PDF di questa tavola o di tutte, vettoriale o immagine, con le impostazioni">
          Esporta / stampa…
        </button>
      </div>
      <SheetLayers sheetKey={key} />

      <TextSizePanel />

      <h4>Testi e loghi (uguali in tutte le tavole)</h4>
      <div className="logo-list">
        {sheet.logos.map((src, i) => (
          <div key={i} className="logo-item">
            <img src={src} alt="" />
            <button className="danger small" onClick={() => st.updateSheet({ logos: sheet.logos.filter((_, j) => j !== i) })}>
              ✕
            </button>
          </div>
        ))}
        <label className="file-btn">
          + Logo
          <input type="file" accept="image/*" multiple hidden onChange={(e) => (addLogos(e.target.files), (e.target.value = ''))} />
        </label>
      </div>
      <label>
        Titolo riquadro
        <input value={sheet.infoTitle} onChange={(e) => st.updateSheet({ infoTitle: e.target.value })} />
      </label>
      <label>
        Testo (contatti)
        <textarea rows={3} value={sheet.infoText} placeholder={'Nome +39 …\nNome +39 …'} onChange={(e) => st.updateSheet({ infoText: e.target.value })} />
      </label>
      <label>
        Avviso in rosso
        <textarea rows={3} value={sheet.warning} onChange={(e) => st.updateSheet({ warning: e.target.value })} />
      </label>
      <button onClick={() => st.setSheetView(null)}>Chiudi anteprima</button>
    </aside>
  );
}

const TEXT_ROWS: [keyof TextMm, string][] = [
  ['groups', 'Piazzole: numeri di gara e codici'],
  ['zones', 'Etichette “AREA” (complessivo)'],
  ['dims', 'Misure delle piazzole e quote'],
  ['notes', 'Scritte dei disegni (predefinita)'],
  ['boxes', 'Titolo dell\'area (il riquadro info segue)'],
];

/** Altezza dei testi in mm sulla carta: uguale in mappa, anteprima e stampa, su ogni formato. */
function TextSizePanel() {
  const saved = useStore((s) => s.project.sheet?.textMm);
  const decimals = useStore((s) => s.project.sheet?.dimDecimals ?? 2);
  const mm = { ...DEFAULT_TEXT_MM, ...saved } as Required<TextMm>;
  const st = useStore.getState();
  const set = (key: keyof TextMm, v: number) => {
    if (!(v >= 0.5 && v <= 200)) return;
    st.updateSheet({ textMm: { ...mm, [key]: Math.round(v * 10) / 10 } });
  };
  return (
    <>
      <h4>Altezza dei testi in stampa (mm)</h4>
      <div className="text-mm">
        {TEXT_ROWS.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <span className="mm-input">
              <input type="number" min={0.5} max={200} step={0.5} value={mm[key]} onChange={(e) => set(key, parseFloat(e.target.value))} />
              mm
            </span>
          </label>
        ))}
      </div>
      <label className="inline-select">
        <span>Decimali delle quote</span>
        <select value={decimals} onChange={(e) => st.updateSheet({ dimDecimals: Number(e.target.value) as 1 | 2 })}>
          <option value={2}>2 (10,00)</option>
          <option value={1}>1 (10,0)</option>
        </select>
      </label>
      <button className="small" onClick={() => st.updateSheet({ textMm: { ...DEFAULT_TEXT_MM } })}>
        Valori iniziali
      </button>
      <p className="muted">
        È l\'altezza delle lettere maiuscole e dei numeri sul foglio stampato, uguale in A4 come in A0. Le misure delle piazzole
        sono un po\' più piccole dei numeri. Ogni scritta disegnata può avere la sua altezza (selezionala sulla mappa).
      </p>
    </>
  );
}

/** Livelli accesi/spenti in questa tavola, per la versione mostrata. */
function SheetLayers({ sheetKey }: { sheetKey: string }) {
  const project = useStore((s) => s.project);
  const mode = useStore((s) => s.labelMode);
  const st = useStore.getState();
  const page = project.sheet?.pages[sheetKey];
  const version = mode === 'dim' ? 'Dimensioni' : 'Numeri';
  return (
    <>
      <h4>Cosa compare in questa tavola ({version})</h4>
      <ul className="sheet-layers">
        {layersOf(project).map((l) => {
          const own = page?.layers?.[pageLayerKey(l.id, mode)];
          const def = layerDefault(l, { key: sheetKey, mode });
          return (
            <li key={l.id} className={own !== undefined ? 'changed' : ''}>
              <label className="check-row">
                <input type="checkbox" checked={own ?? def} onChange={(e) => st.setPageLayer(sheetKey, l.id, mode, e.target.checked === def ? undefined : e.target.checked)} />
                <span>{l.name}</span>
              </label>
              {own !== undefined && (
                <button className="reset" title="Torna alla regola del livello" onClick={() => st.setPageLayer(sheetKey, l.id, mode, undefined)}>
                  ↺
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted">
        Vale per questa tavola, versione {version}. In grassetto le scelte diverse dalla regola del livello (le regole si cambiano dal pannello Livelli
        della mappa).
      </p>
    </>
  );
}
