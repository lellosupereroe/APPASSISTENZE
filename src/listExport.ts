import * as XLSX from 'xlsx';

export interface ListData {
  title: string;
  /** Riga descrittiva (filtri, ordine, data). */
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  /** Colore di sfondo di ogni riga (#rrggbb) oppure null. */
  colors: (string | null)[];
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Solo caratteri sicuri: con alcuni simboli (es. il trattino lungo) il browser ignora il nome e scarica "download".
const fileName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w .,()+-]+/g, '-')
    .replace(/-+/g, '-')
    .trim() || 'lista';

/** Excel con intestazione in grassetto, bordi, prima riga bloccata, filtri e (se scelti) i colori delle righe. */
export function exportListExcel(d: ListData): void {
  const aoa = [d.headers, ...d.rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = d.headers.map((h, i) => ({ wch: Math.min(40, Math.max(6, String(h).length + 2, ...d.rows.map((r) => String(r[i] ?? '').length + 1))) }));
  // Margini stretti: più righe per pagina quando si stampa da Excel.
  ws['!margins'] = { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 };
  if (d.rows.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: d.rows.length, c: d.headers.length - 1 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, fileName(d.title).slice(0, 31));
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  // SheetJS (versione libera) non scrive gli stili: si aggiungono direttamente nei file XML dentro lo .xlsx.
  const cfb = XLSX.CFB.read(new Uint8Array(buf), { type: 'array' });
  const entry = (name: string) => cfb.FileIndex[cfb.FullPaths.findIndex((p: string) => p.endsWith('/' + name))];
  const text = (name: string) => new TextDecoder().decode(entry(name).content as Uint8Array);
  const put = (name: string, s: string) => (entry(name).content = new TextEncoder().encode(s));

  const palette = [...new Set(d.colors.filter((c): c is string => !!c))];
  const fill = (hex: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${hex.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>`;
  let styles = text('xl/styles.xml');
  styles = styles
    .replace(/<fonts count="1">(<font>.*?<\/font>)<\/fonts>/, (_m, f: string) => `<fonts count="2">${f}${f.replace('<font>', '<font><b/>')}</fonts>`)
    .replace(/<fills count="2">(.*?)<\/fills>/, (_m, f: string) => `<fills count="${3 + palette.length}">${f}${fill('#E9ECF1')}${palette.map(fill).join('')}</fills>`)
    .replace(
      /<borders count="1">(.*?)<\/borders>/,
      (_m, b: string) =>
        `<borders count="2">${b}<border><left style="thin"><color rgb="FFC9CED6"/></left><right style="thin"><color rgb="FFC9CED6"/></right><top style="thin"><color rgb="FFC9CED6"/></top><bottom style="thin"><color rgb="FFC9CED6"/></bottom><diagonal/></border></borders>`,
    );
  // Stili: 1 = intestazione, 2 = riga normale, 3.. = riga colorata.
  const xf = (font: number, fillId: number) => `<xf numFmtId="0" fontId="${font}" fillId="${fillId}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>`;
  styles = styles.replace(/<cellXfs count="1">(.*?)<\/cellXfs>/, (_m, x: string) => `<cellXfs count="${3 + palette.length}">${x}${xf(1, 2)}${xf(0, 0)}${palette.map((_, i) => xf(0, 3 + i)).join('')}</cellXfs>`);
  put('xl/styles.xml', styles);

  let sheet = text('xl/worksheets/sheet1.xml');
  sheet = sheet.replace(/<row r="(\d+)"([^>]*)>(.*?)<\/row>/g, (_m, r: string, attrs: string, cells: string) => {
    const i = parseInt(r, 10) - 1;
    const c = i > 0 ? d.colors[i - 1] : null;
    const s = i === 0 ? 1 : c ? 3 + palette.indexOf(c) : 2;
    return `<row r="${r}"${attrs}>${cells.replace(/<c r="/g, `<c s="${s}" r="`)}</row>`;
  });
  // Stampa da Excel: tutte le colonne in larghezza su un foglio, orizzontale se le colonne sono tante.
  sheet = sheet.replace(/<worksheet([^>]*)>/, '<worksheet$1><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>');
  sheet = sheet.replace(
    /(<pageMargins[^>]*\/>)/,
    `$1<pageSetup paperSize="9" orientation="${d.headers.length > 11 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>`,
  );
  // Intestazione sempre visibile scorrendo.
  sheet = sheet.replace('<sheetView workbookViewId="0"/>', '<sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>');
  put('xl/worksheets/sheet1.xml', sheet);
  // L'intestazione si ripete in cima a ogni pagina stampata.
  const sheetName = fileName(d.title).slice(0, 31).replace(/'/g, "''");
  const title = `<definedName name="_xlnm.Print_Titles" localSheetId="0">'${sheetName}'!$1:$1</definedName>`;
  const wbXml = text('xl/workbook.xml');
  // Un solo elemento <definedNames> (SheetJS ne scrive già uno per i filtri).
  put('xl/workbook.xml', wbXml.includes('<definedNames>') ? wbXml.replace('<definedNames>', `<definedNames>${title}`) : wbXml.replace('</sheets>', `</sheets><definedNames>${title}</definedNames>`));

  const out = XLSX.CFB.write(cfb, { fileType: 'zip', type: 'array' }) as unknown as ArrayLike<number>;
  const blob = new Blob([new Uint8Array(out as ArrayLike<number>)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${fileName(d.title)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Pagina da stampare (o salvare in PDF) con la lista, in una finestra a parte. */
export function printList(d: ListData): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  const rows = d.rows
    .map((r, i) => `<tr${d.colors[i] ? ` style="background:${d.colors[i]}"` : ''}>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`)
    .join('');
  w.document.write(`<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>${esc(d.title)}</title><style id="page">@page { size: A4 portrait; margin: 8mm; }</style><style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #1c2430; margin: 0; padding: 16px; }
    h1 { font-size: 13px; margin: 0; } .sub { color: #6b7480; font-size: 8.5px; margin: 1px 0 5px; }
    /* Righe su una sola linea e celle strette: più righe per pagina, meno fogli. */
    table { border-collapse: collapse; font-size: 9.5px; line-height: 1.15; }
    th { background: #e9ecf1; text-align: left; padding: 2px 4px; border: 0.5pt solid #b9bfc8; font-size: 8px; text-transform: uppercase; letter-spacing: .02em; white-space: nowrap; }
    td { padding: 1.5px 4px; border: 0.5pt solid #c9ced6; white-space: nowrap; }
    thead { display: table-header-group; } tr { break-inside: avoid; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .bar { margin-bottom: 12px; display: flex; gap: 10px; align-items: center; font-size: 12px; color: #6b7480; }
    .bar button { font: inherit; font-size: 13px; padding: 6px 14px; border-radius: 8px; border: 1px solid #2f6bff; background: #2f6bff; color: #fff; cursor: pointer; }
    @media print { .bar { display: none; } body { padding: 0; } }
  </style></head><body>
  <div class="bar"><button onclick="print()">Stampa / Salva PDF</button><span id="info"></span></div>
  <h1>${esc(d.title)}</h1><div class="sub">${esc(d.subtitle)}</div>
  <table><thead><tr>${d.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
  <script>
    // Verticale se la tabella ci sta (più righe per foglio), altrimenti orizzontale; se è ancora troppo larga si rimpicciolisce.
    (function () {
      var mm = 96 / 25.4, t = document.querySelector('table'), w = t.scrollWidth;
      var land = w > (210 - 16) * mm, avail = ((land ? 297 : 210) - 16) * mm;
      var zoom = Math.min(1, avail / w);
      document.getElementById('page').textContent = '@page { size: A4 ' + (land ? 'landscape' : 'portrait') + '; margin: 8mm; }';
      if (zoom < 1) t.style.zoom = zoom; else t.style.width = '100%';
      var rowH = t.querySelector('tbody tr') ? t.querySelector('tbody tr').getBoundingClientRect().height * zoom : 15;
      var perPage = Math.floor((((land ? 210 : 297) - 16) * mm - 40) / rowH);
      var pages = Math.max(1, Math.ceil(${d.rows.length} / perPage));
      document.getElementById('info').textContent = 'A4 ' + (land ? 'orizzontale' : 'verticale') + ' · circa ' + perPage + ' righe per pagina · ' + pages + (pages === 1 ? ' pagina' : ' pagine');
    })();
  </script>
  </body></html>`);
  w.document.close();
  return true;
}
