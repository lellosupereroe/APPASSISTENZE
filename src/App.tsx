import { useCallback, useEffect, useRef, useState } from 'react';
import MapView, { type MapMode } from './MapView';
import DrawTools from './DrawTools';
import LayersPanel from './LayersPanel';
import { Icon } from './icons';
import { desktop, flushShared, openShared, resumeShared, shareCurrent, stopShared, useShared } from './shared';
import { patDownload, PAT_CRS, SAN_MARTINO } from './pat';
import { fromLonLat } from 'ol/proj';
import Tables from './Tables';
import Inspector from './Inspector';
import { emptyProject, useStore, type Basemap } from './store';
import { exportExcel, importExcel } from './excel';
import { FRAME_MM, mapApi, mapMm, PAPER_MM, SHEET_REF_WIDTH } from './mapApi';
import { framePage, pageKey, PrintPages, SheetOverlay, SheetPanel } from './Sheet';
import { renderPages, type PageShow, type PrintJob, type PrintPage, type RenderOptions } from './exportPages';
import { ExportDialog, type ExportOutput } from './ExportDialog';
import { sampleProject } from './sample';
import type { Project } from './types';
import './App.css';

function download(name: string, content: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Interruttore salvato nel browser. */
function useLocalFlag(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => {
    const saved = localStorage.getItem(key);
    return saved === null ? initial : saved === '1';
  });
  return [
    v,
    (nv: boolean) => {
      localStorage.setItem(key, nv ? '1' : '0');
      setV(nv);
    },
  ];
}

/** Ortofoto della Provincia di Trento: vai alla zona e scarica l'area visibile come GeoTIFF. */
function PatTools({ onMessage }: { onMessage: (m: string) => void }) {
  const crs = useStore((s) => s.project.crs);
  const hasGeom = useStore((s) => s.project.zones.length > 0 || s.project.groups.some((g) => g.pos));
  const goToSanMartino = () => {
    useStore.getState().setCrs(PAT_CRS, null);
    // La mappa rifà la vista nel nuovo sistema di coordinate: poi si va a San Martino.
    setTimeout(() => {
      const view = mapApi.map?.getView();
      view?.setCenter(fromLonLat(SAN_MARTINO, PAT_CRS));
      view?.setResolution(2);
    }, 150);
  };
  const downloadArea = () => {
    const map = mapApi.map;
    const size = map?.getSize();
    if (!map || !size) return;
    const view = map.getView();
    const d = patDownload(view.calculateExtent(size), view.getProjection().getCode());
    if (!d) {
      onMessage("L'area che vedi è fuori dalla Provincia di Trento: l'ortofoto lì non c'è.");
      return;
    }
    window.open(d.url, '_blank');
    const km = (m: number) => (m >= 1000 ? `${(m / 1000).toLocaleString('it-IT', { maximumFractionDigits: 2 })} km` : `${Math.round(m)} m`);
    onMessage(
      `Scarico l'ortofoto dell'area visibile: ${km(d.widthM)} × ${km(d.heightM)} a ${Math.round(d.res * 100)} cm/pixel` +
        (d.res > 0.2 ? ' (per avere 20 cm, il massimo, avvicinati fino a un\'area di circa 800 m)' : '') +
        '. Quando il file .tif è scaricato, caricalo con “Foto GeoTIFF…”: così va anche in stampa.',
    );
  };
  return (
    <div className="pat-tools">
      {!crs && !hasGeom && (
        <button onClick={goToSanMartino} title="Il progetto usa le coordinate della Provincia (EPSG:25832)">
          📍 Vai a San Martino di Castrozza
        </button>
      )}
      {crs && (
        <button onClick={downloadArea} title="Inquadra la zona del parco assistenze, poi scarica">
          ⬇ Scarica l'area visibile come GeoTIFF
        </button>
      )}
      <p className="muted">
        Si vede dal web ma non va in stampa (il server della Provincia non lo permette): per stampare, inquadra il parco assistenze e scaricala come GeoTIFF,
        poi caricala con “Foto GeoTIFF…”. Fino a ~800 m di lato a 20 cm/pixel; aree più grandi escono meno dettagliate.
      </p>
    </div>
  );
}

/** Prima di sostituire il progetto aperto: se è condiviso, si smette di condividerlo (il file non si tocca). */
async function leaveShared(): Promise<boolean> {
  if (!useShared.getState().path) return true;
  if (!window.confirm('Il progetto aperto è condiviso. Per aprirne o crearne un altro si smette di condividerlo (il file nella cartella resta com’è). Continuare?')) return false;
  await stopShared();
  return true;
}

/** Tema chiaro / scuro (ricordato su questo PC). La mappa e le tavole restano come verranno stampate. */
function ThemeButton() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? 'light');
  const dark = theme === 'dark';
  return (
    <button
      className="theme-btn"
      title={dark ? 'Passa al tema chiaro' : 'Passa al tema scuro'}
      onClick={() => {
        const t = dark ? 'light' : 'dark';
        document.documentElement.dataset.theme = t;
        localStorage.setItem('aa-tema', t);
        setTheme(t);
      }}
    >
      {dark ? Icon.sun : Icon.moon}
    </button>
  );
}

/** Stato del progetto condiviso, accanto al nome. */
function SharedBadge() {
  const { path, status, lastSync, others, error } = useShared();
  if (!path) return null;
  const file = path.split(/[\\/]/).pop();
  const time = lastSync ? new Date(lastSync).toLocaleTimeString('it-IT') : '–';
  const text = status === 'error' ? 'Non raggiungibile' : status === 'syncing' ? 'Allineo…' : 'Condiviso';
  const title = [
    `File: ${path}`,
    status === 'error' ? `Problema: ${error}` : `Ultimo allineamento: ${time}`,
    others.length ? `Aperto anche da: ${others.join(', ')}` : 'Nessun altro PC collegato in questo momento',
    'Le modifiche si salvano da sole nel file e arrivano agli altri PC (con Google Drive/OneDrive dopo pochi secondi).',
  ].join('\n');
  return (
    <span className={`shared-badge ${status}`} title={title}>
      <i className="dot" />
      {text}
      <span className="muted"> · {file}</span>
      {others.length > 0 && (
        <span className="others">
          {Icon.users} {others.length === 1 ? others[0].split(' (')[0] : `${others.length} altri`}
        </span>
      )}
    </span>
  );
}

/** Pannello a destra: proprietà dell'elemento scelto e livelli, in due schede. */
function SidePanel({ closed, onToggle }: { closed: boolean; onToggle: () => void }) {
  const selection = useStore((s) => s.selection);
  const [tab, setTab] = useState<'props' | 'layers'>('props');
  // Quando si sceglie un elemento sulla mappa si torna alle sue proprietà.
  useEffect(() => {
    if (selection) setTab('props');
  }, [selection]);
  if (closed)
    return (
      <button className="side-open" title="Apri il pannello Proprietà e Livelli" onClick={onToggle}>
        {Icon.panel}
      </button>
    );
  return (
    <aside className="side">
      <div className="side-tabs">
        <button className={tab === 'props' ? 'active' : ''} onClick={() => setTab('props')}>
          Proprietà
        </button>
        <button className={tab === 'layers' ? 'active' : ''} onClick={() => setTab('layers')}>
          Livelli
        </button>
        <button className="side-toggle" title="Chiudi il pannello (più spazio per la mappa)" onClick={onToggle}>
          {Icon.close}
        </button>
      </div>
      <div className="side-body">{tab === 'props' ? <Inspector /> : <LayersPanel />}</div>
    </aside>
  );
}

export default function App() {
  const project = useStore((s) => s.project);
  const labelMode = useStore((s) => s.labelMode);
  const photoOpacity = useStore((s) => s.photoOpacity);
  const snap = useStore((s) => s.snap);
  const basemap = useStore((s) => s.basemap);
  const basemapOpacity = useStore((s) => s.basemapOpacity);
  const view = useStore((s) => s.view);
  const st = useStore.getState();
  const [tiffFile, setTiffFile] = useState<File | null>(null);
  const [mode, setMode] = useState<MapMode>('select');
  // Pannelli richiudibili per avere più mappa (ricordati tra una sessione e l'altra).
  const [tablesOpen, setTablesOpen] = useLocalFlag('aa-tabelle-aperte', true);
  const [sideClosed, setSideClosed] = useLocalFlag('aa-pannello-chiuso', false);
  const [message, setMessage] = useState('');
  const sheetView = useStore((s) => s.sheetView);
  const [sheetSize, setSheetSize] = useState<[number, number] | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const [printPages, setPrintPages] = useState<PrintPage[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const tiffInput = useRef<HTMLInputElement>(null);
  const excelInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);
  const fileMenu = useRef<HTMLDetailsElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const sharedPath = useShared((s) => s.path);
  // App installata: riprende il progetto condiviso dell'ultima volta.
  useEffect(() => {
    void resumeShared(setMessage);
    const flush = () => flushShared();
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, []);
  // I menu a tendina si chiudono cliccando fuori.
  useEffect(() => {
    const close = (e: MouseEvent) => {
      document.querySelectorAll('details.menu[open]').forEach((d) => {
        if (!d.contains(e.target as Node)) d.removeAttribute('open');
      });
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const onMessage = useCallback((m: string) => setMessage(m), []);

  // Tornando alla mappa, OpenLayers deve ricalcolare le dimensioni.
  useEffect(() => {
    if (view === 'mappa') setTimeout(() => mapApi.map?.updateSize(), 0);
  }, [view]);

  // Scorciatoie da tastiera sulla piazzola selezionata.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      const s = useStore.getState();
      if (e.key === 'Escape') {
        s.select(null);
        setMode('select');
        return;
      }
      if (s.selection?.kind === 'note' && (e.key === 'Delete' || e.key === 'Backspace')) {
        s.deleteNote(s.selection.id);
        e.preventDefault();
        return;
      }
      if (s.selection?.kind !== 'group') return;
      const code = s.selection.code;
      const g = s.project.groups.find((x) => x.code === code);
      if (!g?.pos) return;
      const step = e.shiftKey ? 1 : 0.1;
      const angle = e.shiftKey ? 1 : 5;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (moves[e.key]) {
        s.placeGroup(code, { ...g.pos, x: g.pos.x + moves[e.key][0], y: g.pos.y + moves[e.key][1] });
      } else if (e.key.toLowerCase() === 'q') {
        s.placeGroup(code, { ...g.pos, rot: g.pos.rot + angle });
      } else if (e.key.toLowerCase() === 'e') {
        s.placeGroup(code, { ...g.pos, rot: g.pos.rot - angle });
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        s.placeGroup(code, undefined);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Anteprima tavola: il foglio prende la proporzione della carta e riempie lo spazio disponibile.
  useEffect(() => {
    const el = areaRef.current;
    if (!el || !sheetView) {
      setSheetSize(null);
      useStore.getState().setTextScale(1);
      setTimeout(() => mapApi.map?.updateSize(), 0);
      return;
    }
    // Il foglio in anteprima è la parte dentro la cornice; il margine bianco gli sta attorno.
    const [pw, ph] = mapMm(sheetView.paper);
    const pad = (2 * FRAME_MM) / pw;
    const measure = () => {
      const aw = (el.clientWidth - 32) / (1 + pad);
      const ah = (el.clientHeight - 32) / (1 + (pad * pw) / ph);
      const w = Math.max(200, Math.min(aw, (ah * pw) / ph));
      setSheetSize([Math.round(w), Math.round((w * ph) / pw)]);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheetView]);

  // Quando cambia la misura del foglio o la tavola scelta: aggiorna testi e inquadratura.
  const sheetKey = sheetView ? pageKey(sheetView.zoneId) : null;
  useEffect(() => {
    if (!sheetSize || !sheetKey || document.body.classList.contains('printing') || document.body.classList.contains('exporting')) return;
    useStore.getState().setTextScale(sheetSize[0] / SHEET_REF_WIDTH);
    const map = mapApi.map;
    if (!map) return;
    map.updateSize();
    const s = useStore.getState();
    if (s.sheetView) framePage(s.sheetView.zoneId, s.sheetView.paper);
  }, [sheetSize, sheetKey]);

  // Ogni stampa / PDF passa dalle stesse pagine: mappa dentro la cornice, riquadri, scala.
  const printJobs = async (jobs: PrintJob[], opts?: RenderOptions, show?: PageShow, output: ExportOutput = 'print') => {
    if (!sheetView) return;
    st.select(null);
    setExportOpen(false);
    const pages = await renderPages(jobs, (d, t) => setProgress(`Preparo le tavole… ${d}/${t}`), setMessage, opts, show);
    setProgress(null);
    if (!pages.length) return;
    setPrintPages(pages);
    // Ogni tavola esce sul suo formato, anche mescolati nello stesso PDF (pagine con nome).
    const papers = [...new Set(pages.map((p) => p.paper))];
    const [w0, h0] = PAPER_MM[pages[0].paper];
    const style = document.createElement('style');
    style.textContent =
      `@page { size: ${w0}mm ${h0}mm; margin: 0; }\n` +
      papers.map((p) => `@page carta-${p} { size: ${PAPER_MM[p][0]}mm ${PAPER_MM[p][1]}mm; margin: 0; }\n.print-page[data-paper="${p}"] { page: carta-${p}; }`).join('\n');
    document.head.appendChild(style);
    document.body.classList.add('printing-all');
    const done = () => {
      window.removeEventListener('afterprint', done);
      document.body.classList.remove('printing-all');
      style.remove();
      setPrintPages(null);
    };
    if (output === 'pdf' && desktop) {
      // App installata: il PDF si salva direttamente, senza passare dalla finestra di stampa.
      await new Promise((r) => setTimeout(r, 400));
      const name = `${useStore.getState().project.name || 'Tavole'} - tavole.pdf`.replace(/[\\/:*?"<>|]/g, '_');
      try {
        const file = await desktop.savePdf(name);
        if (file) setMessage(`PDF salvato: ${file}`);
      } catch (err) {
        setMessage(`PDF non salvato: ${err instanceof Error ? err.message : String(err)}`);
      }
      done();
      return;
    }
    window.addEventListener('afterprint', done);
    // Aspetta che le immagini siano nel documento prima di aprire la stampa.
    setTimeout(() => window.print(), 300);
  };

  return (
    <>
    {progress && <div className="progress-overlay">{progress}</div>}
    {printPages && <PrintPages pages={printPages} />}
    <div className={`app ${mode === 'draw-zone' ? 'drawing' : ''}`}>
      <header className="toolbar">
        <div className="brand">
          {Icon.logo}
          <span>AppAssistenze</span>
        </div>
        <div className="seg views">
          <button className={view === 'mappa' ? 'active' : ''} onClick={() => st.setView('mappa')}>
            {Icon.map} Mappa
          </button>
          <button className={view === 'tabelle' ? 'active' : ''} onClick={() => st.setView('tabelle')}>
            {Icon.table} Tabelle
          </button>
        </div>
        <input className="project-name" value={project.name} onChange={(e) => st.rename(e.target.value)} title="Nome progetto" placeholder="Nome progetto" />
        <SharedBadge />
        <details className="menu file-menu" ref={fileMenu}>
          <summary>
            {Icon.file} File {Icon.chevron}
          </summary>
          <div className="menu-panel" onClick={() => fileMenu.current?.removeAttribute('open')}>
            <button
              onClick={async () => {
                if (!(await leaveShared())) return;
                if (window.confirm('Iniziare un progetto nuovo? Quello attuale verrà sostituito (salvalo prima se serve).')) {
                  st.setProject(emptyProject());
                  setTiffFile(null);
                }
              }}
            >
              {Icon.plus} Nuovo progetto
            </button>
            <button onClick={async () => (await leaveShared()) && projectInput.current?.click()}>{Icon.open} Apri…</button>
            <button
              onClick={() => download(`${project.name || 'progetto'}.assistenze.json`, JSON.stringify(project, null, 1))}
              title="Salva un file con zone, piazzole e dati. La foto non è inclusa."
            >
              {Icon.save} Salva una copia <span className="kbd-hint">file .json</span>
            </button>
            <hr />
            {desktop ? (
              <>
                <button onClick={() => openShared(setMessage)} title="Apri il file di progetto che sta nella cartella condivisa (Google Drive, OneDrive, cartella di rete…)">
                  {Icon.share} Apri progetto condiviso…
                </button>
                {sharedPath ? (
                  <button onClick={() => window.confirm('Smettere di condividere? Il progetto resta in questo PC ma non si aggiorna più col file condiviso.') && stopShared()}>
                    {Icon.close} Smetti di condividere
                  </button>
                ) : (
                  <button onClick={() => shareCurrent(setMessage)} title="Metti questo progetto in un file nella cartella condivisa: da lì lo aprono anche gli altri PC">
                    {Icon.share} Condividi questo progetto…
                  </button>
                )}
              </>
            ) : (
              <button disabled title="Il lavoro in due sullo stesso file c'è nell'app installata (AppAssistenze-Setup.exe)">
                {Icon.share} Progetto condiviso <span className="kbd-hint">app installata</span>
              </button>
            )}
            {desktop && (
              <button onClick={() => void desktop?.checkUpdates()} title="Controlla se è uscita una versione nuova dell'app e installala">
                {Icon.download} Controlla aggiornamenti…
              </button>
            )}
            <hr />
            <button onClick={() => tiffInput.current?.click()}>{Icon.photo} Foto GeoTIFF…</button>
            <button onClick={() => excelInput.current?.click()}>{Icon.upload} Importa Excel…</button>
            <button onClick={() => exportExcel(project)}>{Icon.download} Esporta Excel</button>
            {project.groups.length === 0 && project.vehicles.length === 0 && (
              <>
                <hr />
                <button onClick={async () => (await leaveShared()) && st.setProject(sampleProject())}>{Icon.sparkle} Carica esempio</button>
              </>
            )}
          </div>
        </details>
        <div className="spacer" />
        {view === 'mappa' && (
          <div className="group">
            <div className="seg">
              <button className={labelMode === 'dim' ? 'active' : ''} onClick={() => st.setLabelMode('dim')}>
                Dimensioni
              </button>
              <button className={labelMode === 'num' ? 'active' : ''} onClick={() => st.setLabelMode('num')}>
                Numeri
              </button>
            </div>
            <button
              className={`toggle ${snap ? 'on' : ''}`}
              title="Aggancio magnetico: avvicinando una piazzola a un'altra gli spigoli si attaccano e l'angolo si allinea. Tieni Alt mentre trascini per staccarlo al volo."
              onClick={() => st.setSnap(!snap)}
            >
              {Icon.magnet} Magnete {snap ? 'sì' : 'no'}
            </button>
            <details className="menu backdrops">
              <summary>
                {Icon.layers} Sfondi {Icon.chevron}
              </summary>
              <div className="menu-panel backdrops-panel">
                <label>
                  Ortofoto: <b>{Math.round(photoOpacity * 100)}%</b>
                  <input type="range" min={0} max={1} step={0.05} value={photoOpacity} onChange={(e) => st.setPhotoOpacity(parseFloat(e.target.value))} />
                </label>
                <label>
                  Mappa dal web (serve internet)
                  <select value={basemap} onChange={(e) => st.setBasemap(e.target.value as Basemap)}>
                    <option value="none">Nessuna</option>
                    <option value="pat">Ortofoto Provincia di Trento 2015 (20 cm)</option>
                    <option value="osm">OpenStreetMap classica</option>
                    <option value="hot">OpenStreetMap a colori tenui</option>
                    <option value="street">Stradale pulita (Esri)</option>
                    <option value="gray">Grigio chiaro (Esri)</option>
                    <option value="opentopo">Topografica con curve di livello (OpenTopoMap)</option>
                    <option value="topo">Topografica chiara (Esri)</option>
                    <option value="sat">Satellite (Esri)</option>
                  </select>
                </label>
                {basemap !== 'none' && (
                  <label>
                    Mappa dal web: <b>{Math.round(basemapOpacity * 100)}%</b>
                    <input type="range" min={0} max={1} step={0.05} value={basemapOpacity} onChange={(e) => st.setBasemapOpacity(parseFloat(e.target.value))} />
                  </label>
                )}
                {basemap === 'pat' && <PatTools onMessage={setMessage} />}
                <p className="muted">100% = coprente, 0% = invisibile. La mappa dal web sta sotto l'ortofoto.</p>
              </div>
            </details>
            <button className={sheetView ? 'active' : 'primary'} onClick={() => (sheetView ? st.setSheetView(null) : st.openSheet(null))}>
              {sheetView ? Icon.close : Icon.print} {sheetView ? 'Chiudi tavola' : 'Tavola / Stampa…'}
            </button>
          </div>
        )}
        <ThemeButton />
      </header>

      <div className="toasts">
      {message && (
        <div className="message" onClick={() => setMessage('')}>
          {message} <span className="muted">(clic per chiudere)</span>
        </div>
      )}
      {!tiffFile && project.tiffName && (
        <div className="message info">
          Il progetto usa la foto <b>{project.tiffName}</b>: ricaricala con “Foto GeoTIFF…” per vederla sotto il disegno.
        </div>
      )}

      </div>
      <main className={sheetView ? 'main sheet-mode' : 'main'} hidden={view === 'tabelle'}>
        <div className="sheet-area" ref={areaRef}>
        <div
          className={sheetView ? 'print-sheet sheet' : 'print-sheet'}
          style={
            sheetView && sheetSize
              ? ({ width: sheetSize[0], height: sheetSize[1], '--frame-pad': `${(sheetSize[0] * FRAME_MM) / mapMm(sheetView.paper)[0]}px` } as React.CSSProperties)
              : undefined
          }
        >
          <MapView tiffFile={tiffFile} mode={mode} onModeChange={setMode} onMessage={onMessage} />
          <SheetOverlay />
        </div>
        {!sheetView && <DrawTools mode={mode} onMode={setMode} />}
        {!sheetView && !tiffFile && basemap === 'none' && project.zones.length === 0 && !project.groups.some((g) => g.pos) && (
          <div className="empty-state">
            <h2>Iniziamo il parco assistenze</h2>
            <p className="muted">Metti sotto un'ortofoto, poi disegna le zone e posiziona le piazzole.</p>
            <div className="empty-actions">
              <button className="primary" onClick={() => tiffInput.current?.click()}>
                {Icon.photo} Carica la foto GeoTIFF
              </button>
              <button onClick={() => st.setBasemap('pat')}>{Icon.map} Ortofoto della Provincia</button>
              <button onClick={() => excelInput.current?.click()}>{Icon.upload} Importa Excel</button>
            </div>
            {project.groups.length === 0 && project.vehicles.length === 0 && (
              <button className="link" onClick={async () => (await leaveShared()) && st.setProject(sampleProject())}>
                oppure prova con un progetto di esempio
              </button>
            )}
          </div>
        )}
        </div>
        {sheetView ? (
          <>
            <SheetPanel onExport={() => setExportOpen(true)} />
            {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} onRun={printJobs} />}
          </>
        ) : (
          <SidePanel closed={sideClosed} onToggle={() => setSideClosed(!sideClosed)} />
        )}
      </main>
      {view === 'tabelle' ? (
        <Tables full />
      ) : (
        !sheetView &&
        (tablesOpen ? (
          <Tables onClose={() => setTablesOpen(false)} />
        ) : (
          <button className="tables-reopen" onClick={() => setTablesOpen(true)} title="Apri le tabelle sotto la mappa">
            ▲ Tabelle: {project.vehicles.length} vetture · {project.groups.filter((g) => g.pos).length}/{project.groups.length} gruppi posizionati
          </button>
        ))
      )}


      <input
        ref={tiffInput}
        type="file"
        accept=".tif,.tiff,image/tiff"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setTiffFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={excelInput}
        type="file"
        accept=".xlsx,.xls,.xlsm"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const r = await importExcel(f, useStore.getState().project);
            st.setProject(r.project);
            const w = r.warnings.length ? ` Avvisi: ${r.warnings.slice(0, 5).join('; ')}${r.warnings.length > 5 ? ` (+${r.warnings.length - 5})` : ''}` : '';
            setMessage(`Importato foglio “${r.sheetName}”: ${r.vehicles} vetture, ${r.groups} gruppi.${w}`);
          } catch (err) {
            setMessage(`Errore importazione: ${err instanceof Error ? err.message : String(err)}`);
          }
        }}
      />
      <input
        ref={projectInput}
        type="file"
        accept=".json"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const p = JSON.parse(await f.text()) as Project;
            if (p.version !== 1 || !Array.isArray(p.groups)) throw new Error('file non riconosciuto');
            st.setProject(p);
            setTiffFile(null);
            setMessage(`Aperto “${p.name}”.`);
          } catch (err) {
            setMessage(`Impossibile aprire il progetto: ${err instanceof Error ? err.message : String(err)}`);
          }
        }}
      />
    </div>
    </>
  );
}
