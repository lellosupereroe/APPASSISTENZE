import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from './store';
import { exportListExcel, type ListData } from './listExport';
import { buildListHtml, LIST_DEFAULTS, type ListPrintOptions } from './listPrint';
import { desktop } from './shared';
import { Icon } from './icons';

const LS = 'aa-lista-opzioni';
type Saved = Omit<ListPrintOptions, 'title' | 'groupBy'> & { groupBy?: string };

function loadOptions(): Partial<Saved> {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '{}') as Partial<Saved>;
  } catch {
    return {};
  }
}

/** Stampa un documento HTML da un riquadro nascosto (stampa del browser / "Salva come PDF"). */
function printHtml(html: string) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(f);
  f.onload = () => {
    setTimeout(() => {
      f.contentWindow?.focus();
      f.contentWindow?.print();
      setTimeout(() => f.remove(), 2000);
    }, 200);
  };
  f.srcdoc = html;
}

/** Finestra "Esporta lista": impostazioni, anteprima, stampa / PDF / Excel. */
export function ListExportDialog({ data, defaultColors, onClose, onMessage }: { data: ListData; defaultColors: boolean; onClose: () => void; onMessage: (m: string) => void }) {
  const logo = useStore((s) => s.project.sheet?.logos?.[0]);
  const [opt, setOpt] = useState<ListPrintOptions>(() => {
    const saved = loadOptions();
    const groupBy = saved.groupBy ? data.headers.indexOf(saved.groupBy) : -1;
    return { ...LIST_DEFAULTS, colors: defaultColors, ...saved, title: data.title, groupBy };
  });
  const set = (patch: Partial<ListPrintOptions>) =>
    setOpt((o) => {
      const n = { ...o, ...patch };
      const { title: _t, groupBy, ...rest } = n;
      localStorage.setItem(LS, JSON.stringify({ ...rest, groupBy: groupBy >= 0 ? data.headers[groupBy] : undefined }));
      return n;
    });
  const html = useMemo(() => buildListHtml(data, opt, logo), [data, opt, logo]);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<{ land: boolean; zoom: number; perPage: number; pages: number } | null>(null);
  const [scale, setScale] = useState(0.5);
  const [land, setLand] = useState(false);
  const paperMm = opt.paper === 'A3' ? [297, 420] : [210, 297];
  const pageW = (land ? paperMm[1] : paperMm[0]) * (96 / 25.4);
  const pageH = (land ? paperMm[0] : paperMm[1]) * (96 / 25.4);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, (el.clientWidth - 24) / pageW)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageW]);

  const onLoad = () => {
    const w = frame.current?.contentWindow as (Window & { __info?: typeof info }) | null;
    const i = w?.__info ?? null;
    setInfo(i);
    if (i) setLand(i.land);
  };

  const savePdf = async () => {
    if (!desktop) return;
    try {
      const file = await desktop.savePdfHtml(html, `${opt.title}.pdf`.replace(/[\\/:*?"<>|]/g, '_'));
      if (file) onMessage(`PDF salvato: ${file}`);
    } catch (err) {
      onMessage(`PDF non salvato: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const check = (key: keyof ListPrintOptions, label: string, title?: string) => (
    <label className="check-row" title={title}>
      <input type="checkbox" checked={!!opt[key]} onChange={(e) => set({ [key]: e.target.checked })} /> {label}
    </label>
  );

  // Fuori dalla tabella, sopra a tutto.
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal export-dialog list-dialog" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="modal-head">
          <h3>{Icon.download} Esporta lista</h3>
          <span className="muted">{data.rows.length} righe, nell'ordine e con i filtri di adesso</span>
          <button className="icon-btn" onClick={onClose} title="Chiudi">
            {Icon.close}
          </button>
        </div>
        <div className="list-body">
          <div className="list-settings">
            <h4>Intestazione</h4>
            <label>
              Titolo
              <input value={opt.title} onChange={(e) => set({ title: e.target.value })} />
            </label>
            {check('subtitle', 'Filtri e ordine sotto il titolo')}
            {check('date', 'Data e ora')}
            {logo ? check('logo', 'Logo (il primo delle tavole)') : null}
            {check('pageNumbers', 'Numero di pagina in fondo')}

            <h4>Pagina</h4>
            <div className="row2">
              <label>
                Formato
                <select value={opt.paper} onChange={(e) => set({ paper: e.target.value as ListPrintOptions['paper'] })}>
                  <option value="A4">A4</option>
                  <option value="A3">A3</option>
                </select>
              </label>
              <label>
                Orientamento
                <select value={opt.orientation} onChange={(e) => set({ orientation: e.target.value as ListPrintOptions['orientation'] })}>
                  <option value="auto">Automatico</option>
                  <option value="portrait">Verticale</option>
                  <option value="landscape">Orizzontale</option>
                </select>
              </label>
            </div>
            <div className="row2">
              <label>
                Margini
                <select value={opt.marginMm} onChange={(e) => set({ marginMm: Number(e.target.value) })}>
                  <option value={6}>Stretti (6 mm)</option>
                  <option value={10}>Normali (10 mm)</option>
                  <option value={15}>Larghi (15 mm)</option>
                </select>
              </label>
              <label>
                Testo
                <select value={opt.fontPt} onChange={(e) => set({ fontPt: Number(e.target.value) })}>
                  {[7, 7.5, 8, 8.5, 9, 10, 11, 12].map((v) => (
                    <option key={v} value={v}>
                      {String(v).replace('.', ',')} pt
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Righe
              <select value={opt.density} onChange={(e) => set({ density: e.target.value as ListPrintOptions['density'] })}>
                <option value="compatta">Compatte (meno pagine)</option>
                <option value="normale">Normali</option>
                <option value="ariosa">Ariose (più leggibili)</option>
              </select>
            </label>
            {check('fit', 'Stringi la tabella se non ci sta in larghezza')}

            <h4>Aspetto</h4>
            {check('zebra', 'Righe alterne grigie')}
            {check('colors', 'Colori dei gruppi')}
            <label>
              Linee
              <select value={opt.grid} onChange={(e) => set({ grid: e.target.value as ListPrintOptions['grid'] })}>
                <option value="orizzontali">Solo tra le righe</option>
                <option value="tutte">Griglia completa</option>
              </select>
            </label>

            <h4>Raggruppa</h4>
            <label>
              Per colonna
              <select value={opt.groupBy} onChange={(e) => set({ groupBy: Number(e.target.value) })}>
                <option value={-1}>Nessun raggruppamento</option>
                {data.headers.map((h, i) => (
                  <option key={h} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
            <label className={`check-row ${opt.groupBy < 0 ? 'disabled' : ''}`} title="Comodo per dare a ogni assistenza il suo foglio">
              <input type="checkbox" disabled={opt.groupBy < 0} checked={opt.pageBreak} onChange={(e) => set({ pageBreak: e.target.checked })} /> Ogni gruppo su una pagina nuova
            </label>
          </div>
          <div className="list-preview" ref={box}>
            <div className="paper" style={{ width: pageW * scale, height: pageH * scale }}>
              <iframe
                ref={frame}
                title="Anteprima"
                srcDoc={html}
                onLoad={onLoad}
                style={{ width: pageW, height: pageH, transform: `scale(${scale})` }}
              />
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <span className="muted">
            {info ? `${opt.paper} ${info.land ? 'orizzontale' : 'verticale'}${info.zoom < 0.999 ? ` · ridotta al ${Math.round(info.zoom * 100)}%` : ''} · circa ${info.perPage} righe per pagina · ${info.pages} ${info.pages === 1 ? 'pagina' : 'pagine'}` : ''}
          </span>
          <span className="spacer" />
          <button onClick={() => exportListExcel({ ...data, title: opt.title, colors: opt.colors ? data.colors : data.colors.map(() => null) })}>{Icon.table} Excel</button>
          <button className={desktop ? '' : 'primary'} onClick={() => printHtml(html)} title="Apre la stampa: scegli la stampante oppure “Salva come PDF”">
            {Icon.print} Stampa…
          </button>
          {desktop && (
            <button className="primary" onClick={savePdf}>
              {Icon.download} Salva PDF…
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
