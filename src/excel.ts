import * as XLSX from 'xlsx';
import { formatSize, groupCorners, parseSize, zoneAt } from './geom';
import { resolveColumns } from './columns';
import { groupNumbers, newId } from './store';
import type { Group, Priority, Project, Vehicle, VehicleStatus } from './types';

const norm = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\./g, '')
    .trim()
    .toLowerCase();

const COLUMNS: Record<keyof Omit<Vehicle, 'id' | 'extra'>, string[]> = {
  num: ['num', 'numero', 'n'],
  team: ['team assistenza', 'team'],
  noleggiatore: ['noleggiatore'],
  priority: ['priorita'],
  driver1: ['conduttore 1', 'conduttore1', 'pilota'],
  driver2: ['conduttore 2', 'conduttore2', 'navigatore'],
  make: ['marca'],
  model: ['modello'],
  scuderia: ['scuderia'],
  size: ['dimensione piazzola', 'dimensione', 'misura'],
  groupCode: ['grp', 'gruppo assistenza'],
  area: ['area', 'zona'],
  referente: ['referente'],
  tel: ['tel referente', 'telefono'],
  note: ['note'],
  status: ['stato'],
};

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

function statusFromNote(note: string): VehicleStatus {
  const n = note.toUpperCase();
  if (n.includes('RITIRAT')) return 'ritirato';
  if (n.includes('MANCA') || n.includes('NO SCHEDA')) return 'da verificare';
  return 'attivo';
}

/** Trova il foglio che contiene le colonne GRP e Dimensione piazzola. */
function findSheet(wb: XLSX.WorkBook): { rows: unknown[][]; sheetName: string } | null {
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: null });
    const header = (rows[0] ?? []).map(norm);
    if (header.includes('grp') && header.some((h) => h.startsWith('dimensione'))) return { rows, sheetName: name };
  }
  return null;
}

export interface ImportResult {
  project: Project;
  sheetName: string;
  vehicles: number;
  groups: number;
  warnings: string[];
}

/** Importa il foglio assistenze (stesso formato del file Excel usato finora). Le zone e le piazzole già posizionate restano. */
export async function importExcel(file: File, current: Project): Promise<ImportResult> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const found = findSheet(wb);
  if (!found) throw new Error('Non trovo un foglio con le colonne "GRP" e "Dimensione piazzola".');
  const [headerRow, ...dataRows] = found.rows;
  const header = (headerRow ?? []).map(norm);
  const col = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, names]) => [key, header.findIndex((h) => names.includes(h))]),
  ) as Record<keyof typeof COLUMNS, number>;
  const get = (row: unknown[], key: keyof typeof COLUMNS) => (col[key] >= 0 ? row[col[key]] : null);
  // Colonne aggiunte dall'utente nel progetto: si riconoscono dal nome.
  const customCols = resolveColumns(current, 'vetture')
    .filter((c) => c.custom)
    .map((c) => ({ id: c.id, idx: header.indexOf(norm(c.label)) }))
    .filter((c) => c.idx >= 0);

  const warnings: string[] = [];
  const vehicles: Vehicle[] = [];
  const gmCount = new Map<string, number>();
  const groupRows = new Map<string, Vehicle[]>();
  const gmGroups: Group[] = [];

  for (const row of dataRows) {
    // La tabella finisce alla prima riga vuota (sotto ci sono i totali).
    if (!row || row.every((c) => c === null || str(c) === '')) break;
    const numRaw = get(row, 'num');
    const num = typeof numRaw === 'number' ? numRaw : parseInt(str(numRaw), 10);
    const note = str(get(row, 'note'));
    const priority = str(get(row, 'priority')).toUpperCase() as Priority;
    const v: Vehicle = {
      id: newId(),
      num: Number.isFinite(num) ? num : null,
      team: str(get(row, 'team')),
      noleggiatore: str(get(row, 'noleggiatore')).replace(/^-$/, ''),
      priority: ['M', 'S', 'GM'].includes(priority) ? priority : '',
      driver1: str(get(row, 'driver1')),
      driver2: str(get(row, 'driver2')),
      make: str(get(row, 'make')),
      model: str(get(row, 'model')),
      scuderia: str(get(row, 'scuderia')),
      size: str(get(row, 'size')),
      groupCode: str(get(row, 'groupCode')),
      area: str(get(row, 'area')).toUpperCase(),
      referente: str(get(row, 'referente')),
      tel: str(get(row, 'tel')),
      note,
      status: (['attivo', 'ritirato', 'da verificare'].includes(str(get(row, 'status')))
        ? str(get(row, 'status'))
        : statusFromNote(note)) as VehicleStatus,
    };
    if (customCols.length) v.extra = Object.fromEntries(customCols.map((c) => [c.id, str(row[c.idx])]));
    if (v.num === null && v.priority !== 'GM') warnings.push(`Senza numero di gara: ${v.driver1 || v.team || '(riga vuota)'}`);

    if (v.priority === 'GM' && v.groupCode) {
      // Ogni gommista ha la sua piazzola, anche se condivide il codice GRP.
      const i = (gmCount.get(v.groupCode) ?? 0) + 1;
      gmCount.set(v.groupCode, i);
      const code = `${v.groupCode}-${i}`;
      const size = parseSize(v.size) ?? [10, 6];
      gmGroups.push({
        code,
        displayCode: 'G',
        label: v.noleggiatore || v.team,
        team: v.noleggiatore || v.team,
        length: size[0],
        width: size[1],
        area: v.area,
        note: '',
      });
      v.groupCode = code;
    } else if (v.groupCode) {
      groupRows.set(v.groupCode, [...(groupRows.get(v.groupCode) ?? []), v]);
    }
    vehicles.push(v);
  }

  const mostCommon = (values: string[]) => {
    const counts = new Map<string, number>();
    for (const x of values.filter(Boolean)) counts.set(x, (counts.get(x) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };

  const groups: Group[] = [...groupRows.entries()].map(([code, rows]) => {
    const sizes = rows.map((r) => parseSize(r.size)).filter((s): s is [number, number] => s !== null);
    const sizeKeys = [...new Set(sizes.map(([l, w]) => formatSize(l, w)))];
    const best = mostCommon(sizes.map(([l, w]) => formatSize(l, w)));
    const size = sizes.find(([l, w]) => formatSize(l, w) === best) ?? [10, 8];
    if (sizes.length === 0) warnings.push(`Gruppo ${code}: misura mancante, uso 10x8`);
    return {
      code,
      displayCode: code,
      team: mostCommon(rows.map((r) => r.team)),
      length: size[0],
      width: size[1],
      area: mostCommon(rows.map((r) => r.area)),
      note: '',
      sizeVariants: sizeKeys.length > 1 ? sizeKeys : undefined,
    };
  });

  // Mantiene le posizioni delle piazzole già disegnate.
  const allGroups = [...groups, ...gmGroups].map((g) => {
    const old = current.groups.find((o) => o.code === g.code);
    return old ? { ...g, pos: old.pos, note: old.note || g.note } : g;
  });
  // Le piazzole già messe dentro una zona prendono l'Area di quella zona (la mappa vale più dell'Excel).
  for (const g of allGroups) {
    const c = groupCorners(g);
    const zone = c ? zoneAt(c, current.zones) : null;
    if (!zone) continue;
    g.area = zone.name;
    for (const v of vehicles) if (v.groupCode === g.code) v.area = zone.name;
  }
  // Le piazzole jolly non vengono dall'Excel: restano come sono.
  allGroups.push(...current.groups.filter((g) => g.kind === 'jolly'));
  allGroups.sort((a, b) => a.code.localeCompare(b.code, 'it', { numeric: true }));

  return {
    project: { ...current, groups: allGroups, vehicles },
    sheetName: found.sheetName,
    vehicles: vehicles.length,
    groups: allGroups.length,
    warnings,
  };
}

export function exportExcel(project: Project): void {
  const vCustom = resolveColumns(project, 'vetture').filter((c) => c.custom);
  const gCustom = resolveColumns(project, 'gruppi').filter((c) => c.custom);
  const vehicleRows = project.vehicles.map((v) => ({
    'Num.': v.num,
    'Team Assistenza': v.team,
    Noleggiatore: v.noleggiatore,
    Priorità: v.priority,
    'Conduttore 1': v.driver1,
    'Conduttore 2': v.driver2,
    Marca: v.make,
    Modello: v.model,
    Scuderia: v.scuderia,
    'Dimensione piazzola': v.size,
    GRP: v.groupCode,
    AREA: v.area,
    Referente: v.referente,
    'Tel Referente': v.tel,
    NOTE: v.note,
    Stato: v.status,
    ...Object.fromEntries(vCustom.map((c) => [c.label, v.extra?.[c.id] ?? ''])),
  }));
  const groupRows = project.groups.map((g) => ({
    GRP: g.displayCode,
    Tipo: g.kind === 'jolly' ? 'JOLLY' : g.label ? 'GOMMISTA' : 'ASSISTENZA',
    Chiave: g.code,
    Team: g.team,
    Misura: formatSize(g.length, g.width),
    'm²': Math.round(g.length * g.width * 10) / 10,
    AREA: g.area,
    Numeri: groupNumbers(g, project.vehicles).join(' '),
    Posizionata: g.pos ? 'SI' : 'NO',
    X: g.pos ? Math.round(g.pos.x * 100) / 100 : null,
    Y: g.pos ? Math.round(g.pos.y * 100) / 100 : null,
    Rotazione: g.pos ? Math.round(g.pos.rot * 10) / 10 : null,
    Note: g.note,
    ...Object.fromEntries(gCustom.map((c) => [c.label, g.extra?.[c.id] ?? ''])),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(vehicleRows), 'Assistenze');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(groupRows), 'Gruppi');
  XLSX.writeFile(wb, `${project.name || 'assistenze'}.xlsx`);
}
