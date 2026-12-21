import { DEFAULT_PAGE, defaultSheet, useStore } from './store';
import { defaultLabelPos, groupCorners, sameName, zoneTitle } from './geom';
import { mapApi } from './mapApi';
import type { Coord, Corner, Paper, Project } from './types';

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

/** Riquadri disegnati sopra la mappa nella tavola: loghi + info assistenza, titolo dell'area. */
export function SheetOverlay() {
  const sv = useStore((s) => s.sheetView);
  const project = useStore((s) => s.project);
  if (!sv) return null;
  const sheet = project.sheet ?? defaultSheet();
  const page = { ...DEFAULT_PAGE, ...sheet.pages[pageKey(sv.zoneId)] };
  const zone = project.zones.find((z) => z.id === sv.zoneId);
  const hasInfo = sheet.logos.length > 0 || sheet.infoTitle || sheet.infoText || sheet.warning;
  return (
    <>
      {hasInfo && (
        <div className={`sheet-box info ${page.info}`}>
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
      {zone && (
        <div className={`sheet-box title ${page.title}`}>
          {zoneTitle(zone).map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      )}
    </>
  );
}

/** Pannello laterale dell'anteprima tavola. */
export function SheetPanel({ onPrint }: { onPrint: () => void }) {
  const sv = useStore((s) => s.sheetView);
  const project = useStore((s) => s.project);
  const labelMode = useStore((s) => s.labelMode);
  const st = useStore.getState();
  if (!sv) return null;
  const sheet = project.sheet ?? defaultSheet();
  const key = pageKey(sv.zoneId);
  const page = { ...DEFAULT_PAGE, ...sheet.pages[key] };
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
    <aside className="inspector sheet-panel">
      <h3>Tavola</h3>
      <label>
        Quale tavola
        <select value={sv.zoneId ?? ''} onChange={(e) => st.setSheetView({ ...sv, zoneId: e.target.value || null })}>
          <option value="">Complessivo</option>
          {sorted.map((z) => (
            <option key={z.id} value={z.id}>
              {zoneTitle(z).join(' ')} ({project.groups.filter((g) => g.pos && sameName(g.area, z.name)).length} piazzole)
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
          <select value={sv.paper} onChange={(e) => st.setSheetView({ ...sv, paper: e.target.value as Paper })}>
            <option value="A3">A3</option>
            <option value="A2">A2</option>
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
      <p className="muted">Sposta e zooma la mappa per scegliere l'inquadratura: viene ricordata per ogni tavola.</p>
      <div className="buttons">
        <button onClick={() => mapApi.fit(sheetCoords(project, sv.zoneId), 60)}>Reinquadra</button>
        <button className="primary" onClick={onPrint}>
          Stampa / PDF
        </button>
      </div>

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
