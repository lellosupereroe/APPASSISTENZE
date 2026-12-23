import type { ColumnSetting, Group, Project, TableId, Vehicle } from './types';

/**
 * Colonne delle tabelle.
 * - "base": usate dal programma (gruppi, controlli, tavole): si spostano e si tolgono dalla stampa, non si eliminano.
 * - "info": solo da leggere/scrivere: si possono eliminare (dati compresi) e rimettere.
 * - colonne aggiunte dall'utente (id "x-…"): testo libero, valori in `extra`.
 */
export interface ColumnDef {
  id: string;
  label: string;
  kind: 'base' | 'info';
  /** Compilata dal programma: non si scrive per sbaglio. */
  auto?: boolean;
  /** Di base esce nelle liste esportate? */
  print?: boolean;
  hint?: string;
}

export const COLUMN_DEFS: Record<TableId, ColumnDef[]> = {
  vetture: [
    { id: 'num', label: 'Num.', kind: 'base' },
    { id: 'team', label: 'Assistenza', kind: 'base', hint: 'scrivendo il team la vettura entra nel suo gruppo' },
    { id: 'priority', label: 'Campionato', kind: 'base', hint: 'testo libero; GM = gommista, ha sempre la sua piazzola' },
    { id: 'driver1', label: 'Conduttore 1', kind: 'info' },
    { id: 'driver2', label: 'Conduttore 2', kind: 'info' },
    { id: 'car', label: 'Vettura', kind: 'info' },
    { id: 'size', label: 'Misura rich.', kind: 'base', hint: 'dà le misure al gruppo nuovo e fa da controllo' },
    { id: 'noleggiatore', label: 'Noleggiatore', kind: 'info' },
    { id: 'scuderia', label: 'Scuderia', kind: 'info' },
    { id: 'referente', label: 'Referente', kind: 'info' },
    { id: 'tel', label: 'Tel. referente', kind: 'info' },
    { id: 'group', label: 'GRP', kind: 'base', auto: true, hint: 'automatico: viene dall’Assistenza' },
    { id: 'area', label: 'Area', kind: 'base', auto: true, hint: 'automatica: viene dalla posizione del gruppo sulla mappa' },
    { id: 'status', label: 'Stato', kind: 'base' },
    { id: 'note', label: 'Note', kind: 'info', print: false },
  ],
  gruppi: [
    { id: 'code', label: 'GRP', kind: 'base', auto: true, hint: 'automatico (progressivo)' },
    { id: 'team', label: 'Assistenza', kind: 'base' },
    { id: 'length', label: 'Lungh.', kind: 'base' },
    { id: 'width', label: 'Prof.', kind: 'base' },
    { id: 'm2', label: 'm²', kind: 'base', auto: true },
    { id: 'area', label: 'Area', kind: 'base', auto: true, hint: 'automatica: viene dalla posizione sulla mappa' },
    { id: 'nums', label: 'Numeri', kind: 'base', auto: true },
    { id: 'warn', label: 'Avvisi', kind: 'base', auto: true },
    { id: 'note', label: 'Note', kind: 'info', print: false },
    { id: 'placed', label: 'Posizione', kind: 'base', auto: true },
  ],
};

export interface ResolvedColumn {
  id: string;
  label: string;
  print: boolean;
  /** Colonna aggiunta dall'utente. */
  custom: boolean;
  def?: ColumnDef;
}

export const isCustom = (id: string) => id.startsWith('x-');

/** Colonne da mostrare, nell'ordine scelto (le colonne di sistema nuove si aggiungono al loro posto predefinito). */
export function resolveColumns(p: Project, t: TableId): ResolvedColumn[] {
  const defs = COLUMN_DEFS[t];
  const saved = p.columns?.[t] ?? [];
  const list: ColumnSetting[] = [...saved];
  defs.forEach((d, i) => {
    if (list.some((s) => s.id === d.id)) return;
    // Dopo la colonna di sistema che la precede (o in testa).
    const prev = defs.slice(0, i).reverse().find((x) => list.some((s) => s.id === x.id));
    const at = prev ? list.findIndex((s) => s.id === prev.id) + 1 : 0;
    list.splice(at, 0, { id: d.id });
  });
  const out: ResolvedColumn[] = [];
  for (const s of list) {
    if (s.removed) continue;
    const def = defs.find((d) => d.id === s.id);
    if (!def && !isCustom(s.id)) continue;
    out.push({ id: s.id, label: s.label || def?.label || s.id, print: s.print ?? def?.print ?? true, custom: !def, def });
  }
  return out;
}

/** Impostazioni complete (con le colonne eliminate) da modificare e salvare. */
export function columnSettings(p: Project, t: TableId): ColumnSetting[] {
  const shown = resolveColumns(p, t);
  const saved = p.columns?.[t] ?? [];
  const removed = saved.filter((s) => s.removed);
  return [...shown.map((c) => ({ ...saved.find((s) => s.id === c.id), id: c.id })), ...removed];
}

export const isRemoved = (p: Project, t: TableId, id: string) => !!p.columns?.[t]?.some((s) => s.id === id && s.removed);

/** Colonne di sistema eliminate, da poter rimettere. */
export const removedColumns = (p: Project, t: TableId) =>
  COLUMN_DEFS[t].filter((d) => isRemoved(p, t, d.id));

/** Svuota i dati di una colonna eliminata. */
export function clearVehicleColumn(v: Vehicle, id: string): Vehicle {
  if (isCustom(id)) {
    if (!v.extra || !(id in v.extra)) return v;
    const { [id]: _, ...rest } = v.extra;
    return { ...v, extra: rest };
  }
  if (id === 'car') return { ...v, make: '', model: '' };
  if (id in v && typeof v[id as keyof Vehicle] === 'string') return { ...v, [id]: '' };
  return v;
}

export function clearGroupColumn(g: Group, id: string): Group {
  if (isCustom(id)) {
    if (!g.extra || !(id in g.extra)) return g;
    const { [id]: _, ...rest } = g.extra;
    return { ...g, extra: rest };
  }
  if (id === 'note') return { ...g, note: '' };
  return g;
}

/** Quante righe hanno qualcosa scritto in quella colonna. */
export function filledCount(p: Project, t: TableId, id: string): number {
  if (t === 'vetture') return p.vehicles.filter((v) => (isCustom(id) ? v.extra?.[id] : id === 'car' ? `${v.make}${v.model}` : (v[id as keyof Vehicle] as string))?.toString().trim()).length;
  return p.groups.filter((g) => (isCustom(id) ? g.extra?.[id] : id === 'note' ? g.note : '')?.trim()).length;
}

export const newColumnId = () => `x-${Math.random().toString(36).slice(2, 9)}`;
