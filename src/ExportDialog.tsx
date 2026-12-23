import { useState } from 'react';
import { useStore } from './store';
import { pageKey } from './Sheet';
import { PAPER_MM, PAPERS } from './mapApi';
import { zoneTitle } from './geom';
import { desktop } from './shared';
import { Icon } from './icons';
import type { PrintJob, PageShow, RenderOptions } from './exportPages';
import type { LabelMode, Paper, SheetExport } from './types';

export type ExportOutput = 'print' | 'pdf';

export const EXPORT_DEFAULTS: Required<Omit<SheetExport, 'paper'>> = {
  vector: true,
  background: true,
  dpi: 200,
  modes: ['num'],
  frame: true,
  folds: true,
  scaleBar: true,
  info: true,
  title: true,
  credits: true,
};

const DPI: [number, string][] = [
  [100, '100 dpi – leggero, per lo schermo'],
  [150, '150 dpi – buono'],
  [200, '200 dpi – stampa (consigliato)'],
  [300, '300 dpi – stampa di qualità (file grande)'],
];

/** Finestra "Esporta tavole": quali tavole, come, e cosa ci va sopra. */
export function ExportDialog({
  onClose,
  onRun,
}: {
  onClose: () => void;
  onRun: (jobs: PrintJob[], opts: RenderOptions, show: PageShow, output: ExportOutput) => void;
}) {
  const project = useStore((s) => s.project);
  const sv = useStore((s) => s.sheetView);
  const st = useStore.getState();
  const saved = project.sheet?.export ?? {};
  const cfg = { ...EXPORT_DEFAULTS, ...saved };
  const set = (patch: Partial<SheetExport>) => st.updateSheet({ export: { ...useStore.getState().project.sheet?.export, ...patch } });

  const zones = [...project.zones].filter((z) => z.coords.length >= 3).sort((a, b) => (a.letter ?? '~').localeCompare(b.letter ?? '~'));
  const sheets: { id: string | null; name: string }[] = [{ id: null, name: 'Complessivo' }, ...zones.map((z) => ({ id: z.id, name: zoneTitle(z).join(' ') }))];
  const [chosen, setChosen] = useState<Set<string>>(() => new Set([pageKey(sv?.zoneId ?? null)]));
  const paperOf = (id: string | null): Paper => saved.paper ?? project.sheet?.pages[pageKey(id)]?.paper ?? 'A3';
  const toggle = (k: string) => setChosen((c) => {
    const n = new Set(c);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });
  const modes: LabelMode[] = cfg.modes.length ? cfg.modes : ['num'];
  const toggleMode = (m: LabelMode) => {
    const next = modes.includes(m) ? modes.filter((x) => x !== m) : [...modes, m];
    set({ modes: (['num', 'dim'] as LabelMode[]).filter((x) => next.includes(x)) });
  };

  const jobs: PrintJob[] = modes.flatMap((mode) => sheets.filter((s) => chosen.has(pageKey(s.id))).map((s) => ({ zoneId: s.id, mode, paper: paperOf(s.id) })));
  const papers = [...new Set(jobs.map((j) => j.paper))];
  const run = (output: ExportOutput) => {
    if (!jobs.length) return;
    const show: PageShow = { frame: cfg.frame, folds: cfg.folds, scaleBar: cfg.scaleBar, info: cfg.info, title: cfg.title, credits: cfg.credits };
    onRun(jobs, { vector: cfg.vector, background: cfg.background, dpi: cfg.dpi }, show, output);
  };
  const check = (key: keyof typeof EXPORT_DEFAULTS, label: string, title?: string) => (
    <label className="check-row" title={title}>
      <input type="checkbox" checked={!!cfg[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}
    </label>
  );

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal export-dialog" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="modal-head">
          <h3>{Icon.print} Esporta tavole</h3>
          <button className="icon-btn" onClick={onClose} title="Chiudi">
            {Icon.close}
          </button>
        </div>
        <div className="export-grid">
          <section>
            <h4>Tavole</h4>
            <div className="sheet-list">
              {sheets.map((s) => {
                const k = pageKey(s.id);
                return (
                  <label key={k} className="check-row">
                    <input type="checkbox" checked={chosen.has(k)} onChange={() => toggle(k)} /> {s.name}
                    <span className="muted"> · {paperOf(s.id)}</span>
                  </label>
                );
              })}
            </div>
            <div className="buttons small">
              <button onClick={() => setChosen(new Set(sheets.map((s) => pageKey(s.id))))}>Tutte</button>
              <button onClick={() => setChosen(new Set([pageKey(sv?.zoneId ?? null)]))}>Solo quella aperta</button>
            </div>
            <h4>Versione</h4>
            <label className="check-row">
              <input type="checkbox" checked={modes.includes('num')} onChange={() => toggleMode('num')} /> Numeri
            </label>
            <label className="check-row">
              <input type="checkbox" checked={modes.includes('dim')} onChange={() => toggleMode('dim')} /> Dimensioni
            </label>
            <label>
              Formato carta
              <select value={saved.paper ?? ''} onChange={(e) => set({ paper: (e.target.value || undefined) as Paper | undefined })}>
                <option value="">Quello scelto per ogni tavola</option>
                {PAPERS.map((p) => (
                  <option key={p} value={p}>
                    Tutte in {p} ({PAPER_MM[p][0]}×{PAPER_MM[p][1]} mm)
                  </option>
                ))}
              </select>
            </label>
          </section>
          <section>
            <h4>Mappa</h4>
            <label className="radio-row">
              <input type="radio" checked={cfg.vector} onChange={() => set({ vector: true })} />
              <span>
                <b>Vettoriale</b> (consigliato)
                <br />
                <span className="muted">Piazzole, zone, scritte e frecce restano linee e testi veri: nitidi a ogni ingrandimento, file più leggero, modificabili in Illustrator.</span>
              </span>
            </label>
            <label className="radio-row">
              <input type="radio" checked={!cfg.vector} onChange={() => set({ vector: false })} />
              <span>
                <b>Immagine</b>
                <br />
                <span className="muted">Tutta la mappa come foto (come prima).</span>
              </span>
            </label>
            <h4>Sfondo</h4>
            {check('background', 'Foto / mappa di sfondo', 'Senza: solo i disegni su fondo bianco (meno inchiostro, file piccolo)')}
            <label>
              Qualità dello sfondo
              <select value={cfg.dpi} disabled={!cfg.background || !cfg.vector} onChange={(e) => set({ dpi: Number(e.target.value) })}>
                {DPI.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {!cfg.vector && <p className="muted">Con “Immagine” la qualità è automatica in base al formato.</p>}
          </section>
          <section>
            <h4>Sulla tavola</h4>
            {check('frame', 'Cornice')}
            {check('folds', 'Segni di piegatura', 'Tacche a metà dei lati, per piegare il foglio')}
            {check('scaleBar', 'Scala grafica')}
            {check('info', 'Riquadro info (loghi, contatti, avviso)')}
            {check('title', "Titolo dell'area")}
            {check('credits', 'Crediti dello sfondo')}
            <p className="muted">Testi, loghi, posizione dei riquadri e livelli si regolano nel pannello della tavola.</p>
          </section>
        </div>
        <div className="modal-foot">
          <span className="muted">
            {jobs.length ? `${jobs.length} ${jobs.length === 1 ? 'pagina' : 'pagine'} · ${papers.join(', ')}` : 'Scegli almeno una tavola e una versione'}
          </span>
          <span className="spacer" />
          <button className={desktop ? '' : 'primary'} onClick={() => run('print')} disabled={!jobs.length} title="Apre la stampa: scegli la stampante oppure “Salva come PDF”">
            {Icon.print} Stampa…
          </button>
          {desktop && (
            <button className="primary" onClick={() => run('pdf')} disabled={!jobs.length}>
              {Icon.download} Salva PDF…
            </button>
          )}
          {!desktop && (
            <span className="muted small-note">Per il PDF scegli “Salva come PDF” nella stampa.</span>
          )}
        </div>
      </div>
    </div>
  );
}
