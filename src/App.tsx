import { useCallback, useEffect, useRef, useState } from 'react';
import MapView, { type MapMode } from './MapView';
import Tables from './Tables';
import Inspector from './Inspector';
import { emptyProject, useStore } from './store';
import { exportExcel, importExcel } from './excel';
import { groupCorners, sameName } from './geom';
import { mapApi } from './mapApi';
import { sampleProject } from './sample';
import type { Coord, LabelMode, Project } from './types';
import './App.css';

function download(name: string, content: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

interface PrintJob {
  title: string;
  mode: LabelMode;
  paper: 'A3' | 'A2';
}

export default function App() {
  const project = useStore((s) => s.project);
  const labelMode = useStore((s) => s.labelMode);
  const photoOpacity = useStore((s) => s.photoOpacity);
  const view = useStore((s) => s.view);
  const st = useStore.getState();
  const [tiffFile, setTiffFile] = useState<File | null>(null);
  const [mode, setMode] = useState<MapMode>('select');
  const [message, setMessage] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const [printZone, setPrintZone] = useState('');
  const [printMode, setPrintMode] = useState<LabelMode>('dim');
  const [paper, setPaper] = useState<'A3' | 'A2'>('A3');

  const tiffInput = useRef<HTMLInputElement>(null);
  const excelInput = useRef<HTMLInputElement>(null);
  const projectInput = useRef<HTMLInputElement>(null);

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

  const startPrint = () => {
    const zone = project.zones.find((z) => z.id === printZone);
    const coords: Coord[] = zone
      ? zone.coords
      : [...project.zones.flatMap((z) => z.coords), ...project.groups.flatMap((g) => groupCorners(g) ?? [])];
    if (coords.length === 0) {
      setMessage('Niente da stampare: disegna almeno una zona o posiziona una piazzola.');
      return;
    }
    const previousMode = labelMode;
    setPrintOpen(false);
    st.select(null);
    st.setLabelMode(printMode);
    setPrintJob({ title: zone ? zone.name : 'COMPLESSIVO', mode: printMode, paper });
    // Lascia a React il tempo di mostrare il cartiglio prima di stampare.
    setTimeout(
      () =>
        mapApi.print(coords, paper, () => {
          setPrintJob(null);
          useStore.getState().setLabelMode(previousMode);
        }),
      100,
    );
  };

  return (
    <div className={`app ${mode === 'draw-zone' ? 'drawing' : ''}`}>
      <header className="toolbar">
        <strong className="brand">AppAssistenze</strong>
        <div className="seg views">
          <button className={view === 'mappa' ? 'active' : ''} onClick={() => st.setView('mappa')}>
            Mappa
          </button>
          <button className={view === 'tabelle' ? 'active' : ''} onClick={() => st.setView('tabelle')}>
            Tabelle
          </button>
        </div>
        <input
          className="project-name"
          value={project.name}
          onChange={(e) => st.rename(e.target.value)}
          title="Nome progetto"
        />
        <div className="group">
          <button
            onClick={() => {
              if (window.confirm('Iniziare un progetto nuovo? Quello attuale verrà sostituito (salvalo prima se serve).')) {
                st.setProject(emptyProject());
                setTiffFile(null);
              }
            }}
          >
            Nuovo
          </button>
          <button onClick={() => projectInput.current?.click()}>Apri…</button>
          <button
            onClick={() => download(`${project.name || 'progetto'}.assistenze.json`, JSON.stringify(project, null, 1))}
            title="Salva un file con zone, piazzole e dati. La foto non è inclusa."
          >
            Salva
          </button>
        </div>
        <div className="group">
          <button onClick={() => tiffInput.current?.click()}>Foto GeoTIFF…</button>
          <button onClick={() => excelInput.current?.click()}>Importa Excel…</button>
          <button onClick={() => exportExcel(project)}>Esporta Excel</button>
        </div>
        {view === 'mappa' && (
          <div className="group">
            <button className={mode === 'draw-zone' ? 'active' : ''} onClick={() => setMode(mode === 'draw-zone' ? 'select' : 'draw-zone')}>
              {mode === 'draw-zone' ? 'Annulla zona' : 'Disegna zona'}
            </button>
            <div className="seg">
              <button className={labelMode === 'dim' ? 'active' : ''} onClick={() => st.setLabelMode('dim')}>
                Dimensioni
              </button>
              <button className={labelMode === 'num' ? 'active' : ''} onClick={() => st.setLabelMode('num')}>
                Numeri
              </button>
            </div>
            <label className="opacity" title="Trasparenza della foto">
              Foto
              <input type="range" min={0} max={1} step={0.05} value={photoOpacity} onChange={(e) => st.setPhotoOpacity(parseFloat(e.target.value))} />
            </label>
            <button className="primary" onClick={() => setPrintOpen(true)}>
              Stampa…
            </button>
          </div>
        )}
        {project.groups.length === 0 && project.vehicles.length === 0 && (
          <button className="ghost" onClick={() => st.setProject(sampleProject())}>
            Carica esempio
          </button>
        )}
      </header>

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

      <main className="main" hidden={view === 'tabelle'}>
        <div className="print-sheet">
          <MapView tiffFile={tiffFile} mode={mode} onModeChange={setMode} onMessage={onMessage} />
          {printJob && (
            <div className="cartouche">
              <div className="c-title">PARCO ASSISTENZE – {printJob.title}</div>
              <div>{printJob.mode === 'dim' ? 'Dimensioni piazzole (m)' : 'Numeri di gara'}</div>
              <div className="muted">
                {project.name} · {new Date().toLocaleDateString('it-IT')} · {printJob.paper}
              </div>
            </div>
          )}
        </div>
        <Inspector />
      </main>
      <Tables full={view === 'tabelle'} />

      {printOpen && (
        <div className="modal-bg" onClick={() => setPrintOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Stampa tavola</h3>
            <label>
              Cosa stampare
              <select value={printZone} onChange={(e) => setPrintZone(e.target.value)}>
                <option value="">Complessivo (tutte le zone)</option>
                {project.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({project.groups.filter((g) => g.pos && sameName(g.area, z.name)).length} piazzole)
                  </option>
                ))}
              </select>
            </label>
            <label>
              Versione
              <select value={printMode} onChange={(e) => setPrintMode(e.target.value as LabelMode)}>
                <option value="dim">Dimensioni (codice GRP e misure)</option>
                <option value="num">Numeri di gara</option>
              </select>
            </label>
            <label>
              Formato
              <select value={paper} onChange={(e) => setPaper(e.target.value as 'A3' | 'A2')}>
                <option value="A3">A3 orizzontale</option>
                <option value="A2">A2 orizzontale</option>
              </select>
            </label>
            <p className="muted">Nella finestra di stampa scegli “Salva come PDF” per avere il file, con margini “Nessuno”.</p>
            <div className="buttons">
              <button onClick={() => setPrintOpen(false)}>Annulla</button>
              <button className="primary" onClick={startPrint}>
                Stampa
              </button>
            </div>
          </div>
        </div>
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
  );
}
