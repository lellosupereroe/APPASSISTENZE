import type { ListData } from './listExport';

/** Impostazioni di stampa / PDF delle liste (ricordate su questo PC). */
export interface ListPrintOptions {
  paper: 'A4' | 'A3';
  orientation: 'auto' | 'portrait' | 'landscape';
  /** Corpo del testo in punti. */
  fontPt: number;
  density: 'compatta' | 'normale' | 'ariosa';
  marginMm: number;
  title: string;
  subtitle: boolean;
  date: boolean;
  logo: boolean;
  zebra: boolean;
  colors: boolean;
  grid: 'tutte' | 'orizzontali';
  /** Indice della colonna per cui raggruppare (-1 = nessuno). */
  groupBy: number;
  pageBreak: boolean;
  pageNumbers: boolean;
  /** Rimpicciolisce la tabella se è più larga del foglio. */
  fit: boolean;
}

export const LIST_DEFAULTS: Omit<ListPrintOptions, 'title'> = {
  paper: 'A4',
  orientation: 'auto',
  fontPt: 8.5,
  density: 'compatta',
  marginMm: 10,
  subtitle: true,
  date: true,
  logo: false,
  zebra: true,
  colors: false,
  grid: 'orizzontali',
  groupBy: -1,
  pageBreak: false,
  pageNumbers: true,
  fit: true,
};

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PAD: Record<ListPrintOptions['density'], [number, number]> = { compatta: [1.2, 4], normale: [2.6, 5], ariosa: [4.2, 6] };
const PAPER: Record<ListPrintOptions['paper'], [number, number]> = { A4: [210, 297], A3: [297, 420] };

/** Pagina HTML della lista, pronta per la stampa o il PDF. */
export function buildListHtml(d: ListData, o: ListPrintOptions, logoSrc?: string): string {
  const [pad, padX] = PAD[o.density];
  const date = new Date().toLocaleString('it-IT', { dateStyle: 'long', timeStyle: 'short' });
  // Righe (con le intestazioni dei gruppi, se si raggruppa).
  const order = d.rows.map((r, i) => ({ r, i }));
  let body = '';
  const row = (r: (string | number)[], i: number, n: number) => {
    const c = o.colors ? d.colors[i] : null;
    const cls = [o.zebra && !c && n % 2 ? 'z' : ''].filter(Boolean).join(' ');
    const td = (v: string | number) => `<td${typeof v === 'number' || /^\d+([.,]\d+)?$/.test(String(v)) ? ' class="num"' : ''}>${esc(v)}</td>`;
    return `<tr${cls ? ` class="${cls}"` : ''}${c ? ` style="background:${c}"` : ''}>${r.map(td).join('')}</tr>`;
  };
  if (o.groupBy >= 0 && o.groupBy < d.headers.length) {
    const groups = new Map<string, { r: (string | number)[]; i: number }[]>();
    for (const x of order) {
      const k = String(x.r[o.groupBy] ?? '').trim() || '—';
      groups.set(k, [...(groups.get(k) ?? []), x]);
    }
    let gi = 0;
    for (const [k, list] of groups) {
      const c = o.colors ? d.colors[list[0].i] : null;
      body += `<tbody class="grp${o.pageBreak && gi > 0 ? ' brk' : ''}"><tr class="gh"><td colspan="${d.headers.length}">${c ? `<i style="background:${c}"></i>` : ''}<b>${esc(d.headers[o.groupBy])}: ${esc(k)}</b><span>${list.length} ${list.length === 1 ? 'riga' : 'righe'}</span></td></tr>${list.map((x, n) => row(x.r, x.i, n)).join('')}</tbody>`;
      gi++;
    }
  } else {
    body = `<tbody>${order.map((x, n) => row(x.r, x.i, n)).join('')}</tbody>`;
  }
  const [pw, ph] = PAPER[o.paper];
  const footer = o.pageNumbers
    ? `@bottom-left { content: "${esc(o.title).replace(/"/g, "'")}"; font: 7pt 'Segoe UI', Arial, sans-serif; color: #7b8494; }
       @bottom-right { content: "Pagina " counter(page) " di " counter(pages); font: 7pt 'Segoe UI', Arial, sans-serif; color: #7b8494; }`
    : '';
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>${esc(o.title)}</title>
<style id="page">@page { size: ${o.paper} portrait; margin: ${o.marginMm}mm ${o.marginMm}mm ${o.marginMm + (o.pageNumbers ? 4 : 0)}mm; ${footer} }</style>
<style>
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; box-sizing: border-box; }
  html { background: #fff; }
  body { font-family: 'Segoe UI', 'Inter', Arial, sans-serif; color: #1c2430; margin: 0; font-size: ${o.fontPt}pt; }
  header { display: flex; align-items: flex-end; gap: 12px; padding-bottom: 6px; margin-bottom: 8px; border-bottom: 1.5pt solid #2f6bff; }
  header img { height: 34px; width: auto; }
  header .t { flex: 1; }
  h1 { font-size: ${Math.max(12, o.fontPt * 1.7)}pt; margin: 0; font-weight: 700; letter-spacing: -0.01em; }
  .sub { color: #6b7480; font-size: ${Math.max(6.5, o.fontPt * 0.85)}pt; margin-top: 2px; }
  .date { color: #6b7480; font-size: ${Math.max(6.5, o.fontPt * 0.85)}pt; white-space: nowrap; }
  table { border-collapse: collapse; line-height: 1.2; }
  table.fill { width: 100%; }
  thead { display: table-header-group; }
  th { text-align: left; padding: ${pad + 1}pt ${padX}pt; font-size: ${Math.max(6, o.fontPt * 0.82)}pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #3d4754; background: #eef1f6; border-bottom: 1pt solid #9aa5b4; white-space: nowrap; }
  td { padding: ${pad}pt ${padX}pt; white-space: nowrap; border-bottom: 0.5pt solid #dfe3ea; ${o.grid === 'tutte' ? 'border-left: 0.5pt solid #dfe3ea; border-right: 0.5pt solid #dfe3ea;' : ''} }
  ${o.grid === 'tutte' ? 'th { border: 0.5pt solid #c3c9d3; }' : ''}
  td.num { font-variant-numeric: tabular-nums; }
  tr.z td { background: #f5f7fa; }
  tr { break-inside: avoid; }
  tr.gh td { background: #e8eefc; padding-top: ${pad + 3}pt; padding-bottom: ${pad + 2}pt; border-bottom: 1pt solid #9db4f0; }
  tr.gh b { color: #1f3c88; }
  tr.gh span { color: #6b7480; margin-left: 8px; font-size: 0.9em; }
  tr.gh i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; border: 0.5pt solid rgba(0,0,0,.25); }
  tbody.brk { break-before: page; }
  tbody.grp { break-inside: auto; }
  @media screen { body { padding: ${o.marginMm}mm; } }
</style></head><body>
<header>${o.logo && logoSrc ? `<img src="${esc(logoSrc)}" alt="">` : ''}<div class="t"><h1>${esc(o.title)}</h1>${o.subtitle && d.subtitle ? `<div class="sub">${esc(d.subtitle)}</div>` : ''}</div>${o.date ? `<div class="date">${esc(date)}</div>` : ''}</header>
<table><thead><tr>${d.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>${body}</table>
<script>
  // Orientamento automatico: verticale se la tabella ci sta, altrimenti orizzontale; se è ancora troppo larga si rimpicciolisce.
  (function () {
    var mm = 96 / 25.4, t = document.querySelector('table'), w = t.scrollWidth;
    var pw = ${pw}, ph = ${ph}, m = ${o.marginMm}, mode = '${o.orientation}', fit = ${o.fit};
    var land = mode === 'landscape' || (mode === 'auto' && w > (pw - 2 * m) * mm);
    var avail = ((land ? ph : pw) - 2 * m) * mm;
    var zoom = fit ? Math.min(1, avail / w) : 1;
    var css = document.getElementById('page').textContent.replace('${o.paper} portrait', '${o.paper} ' + (land ? 'landscape' : 'portrait'));
    document.getElementById('page').textContent = css;
    if (zoom < 1) t.style.zoom = zoom; else t.classList.add('fill');
    var r = t.querySelector('tbody tr:not(.gh)');
    var rowH = r ? r.offsetHeight * zoom : 15;
    var usable = ((land ? pw : ph) - 2 * m - ${o.pageNumbers ? 4 : 0}) * mm - 70;
    var perPage = Math.max(1, Math.floor(usable / rowH));
    window.__info = { land: land, zoom: zoom, perPage: perPage, pages: Math.max(document.querySelectorAll('tbody.brk').length + 1, Math.ceil((t.offsetHeight * zoom + 50) / (usable + 50))) };
  })();
</script>
</body></html>`;
}
