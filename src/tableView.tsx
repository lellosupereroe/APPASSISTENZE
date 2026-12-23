import { useMemo, useState, type FocusEvent, type ReactNode, type ThHTMLAttributes } from 'react';

/** Colonna ordinabile e filtrabile. */
export interface Col<T> {
  key: string;
  label: ReactNode;
  /** Valore per ordinare e filtrare. */
  value: (row: T) => string | number | null | undefined;
  /** Filtro a menu con queste voci (altrimenti casella di testo). */
  options?: { value: string; label: string }[];
  /** Filtro personalizzato (per le voci del menu). */
  test?: (row: T, filter: string) => boolean;
  title?: string;
  noFilter?: boolean;
  /** Testo da esportare (assente = il valore); con noExport la colonna non si esporta. */
  text?: (row: T) => string | number | null | undefined;
  noExport?: boolean;
  /** Nome della colonna nei file esportati, se l'intestazione non è un testo. */
  exportLabel?: string;
  /** Pulsanti accanto al nome (es. stampa sì/no). */
  headExtra?: ReactNode;
  /** Attributi dell'intestazione (es. trascinamento per spostare la colonna). */
  thProps?: ThHTMLAttributes<HTMLTableCellElement>;
  /** Classe delle celle di intestazione (es. colonna automatica). */
  headClass?: string;
}

export type Sort = { key: string; dir: 1 | -1 } | null;

const isEmpty = (v: unknown) => v == null || String(v).trim() === '';

/**
 * Filtro di testo: contiene (senza maiuscole); "=" = vuoto; "!" = non vuoto;
 * "10-20" su una colonna di numeri = da 10 a 20; "=12" = esattamente 12.
 */
export function matchText(value: unknown, filter: string): boolean {
  const f = filter.trim().toLowerCase();
  if (!f) return true;
  if (f === '=') return isEmpty(value);
  if (f === '!') return !isEmpty(value);
  if (typeof value === 'number' || value == null) {
    const range = f.match(/^(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)$/);
    if (range) {
      const n = typeof value === 'number' ? value : NaN;
      return n >= parseFloat(range[1].replace(',', '.')) && n <= parseFloat(range[2].replace(',', '.'));
    }
  }
  if (f.startsWith('=')) return String(value ?? '').toLowerCase() === f.slice(1).trim();
  // Più parole separate da virgola: basta che ne contenga una (es. "12, 15, 21").
  return f
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .some((x) => String(value ?? '').toLowerCase().includes(x));
}

const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });

function compare(a: unknown, b: unknown): number {
  // I vuoti vanno sempre in fondo.
  if (isEmpty(a) && isEmpty(b)) return 0;
  if (isEmpty(a)) return 1;
  if (isEmpty(b)) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Ordinamento e filtri per colonna. Mentre si scrive in una casella della tabella l'ordine resta fermo,
 * così la riga non scappa via; si aggiorna appena si esce dalla tabella.
 */
export function useTableView<T>(rows: T[], cols: Col<T>[], idOf: (r: T) => string, tiebreak?: (r: T) => string | number | null) {
  const [sort, setSort] = useState<Sort>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [frozen, setFrozen] = useState<{ ids: string[]; known: Set<string> } | null>(null);

  const computed = useMemo(() => {
    let out = rows.filter((r) =>
      cols.every((c) => {
        const f = filters[c.key];
        if (!f) return true;
        return c.test ? c.test(r, f) : matchText(c.value(r), f);
      }),
    );
    if (sort) {
      const col = cols.find((c) => c.key === sort.key);
      if (col) {
        out = out
          .map((r, i) => ({ r, i }))
          .sort((x, y) => {
            const va = col.value(x.r);
            const vb = col.value(y.r);
            const base = isEmpty(va) || isEmpty(vb) ? compare(va, vb) : compare(va, vb) * sort.dir;
            return base || (tiebreak ? compare(tiebreak(x.r), tiebreak(y.r)) : 0) || x.i - y.i;
          })
          .map((x) => x.r);
      }
    }
    return out;
  }, [rows, cols, filters, sort, tiebreak]);

  let shown = computed;
  if (frozen) {
    const byId = new Map(rows.map((r) => [idOf(r), r]));
    shown = frozen.ids.map((id) => byId.get(id)).filter((r): r is T => !!r);
    // Le righe aggiunte nel frattempo (es. "+ Vettura") compaiono in fondo.
    shown.push(...rows.filter((r) => !frozen.known.has(idOf(r))));
  }

  const toggleSort = (key: string) =>
    setSort((s) => (!s || s.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));
  const active = Object.values(filters).filter(Boolean).length;

  const head = (
    <>
      <tr>
        {cols.map((c) => (
          <th key={c.key} {...c.thProps} className={`sortable ${c.headClass ?? ''} ${c.thProps?.className ?? ''}`} title={c.title ?? 'Clic per ordinare (crescente, decrescente, originale)'} onClick={() => toggleSort(c.key)}>
            <span className="th-in">
              <span className="th-label">
                {c.label}
                <span className="sort-mark">{sort?.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</span>
              </span>
              {c.headExtra}
            </span>
          </th>
        ))}
      </tr>
      <tr className="filters">
        {cols.map((c) => (
          <th key={c.key} className={c.headClass}>
            {c.noFilter ? null : c.options ? (
              <select value={filters[c.key] ?? ''} onChange={(e) => setFilters({ ...filters, [c.key]: e.target.value })} className={filters[c.key] ? 'on' : ''}>
                <option value="">tutti</option>
                {c.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={filters[c.key] ?? ''}
                placeholder="filtra"
                title={'Contiene il testo. Più valori separati da virgola.\n= vuoto · ! non vuoto · 10-20 da 10 a 20 · =12 esattamente'}
                className={filters[c.key] ? 'on' : ''}
                onChange={(e) => setFilters({ ...filters, [c.key]: e.target.value })}
              />
            )}
          </th>
        ))}
      </tr>
    </>
  );

  // Da mettere sul <tbody>: blocca l'ordine finché si sta scrivendo nella tabella.
  const bodyProps = {
    onFocus: () => setFrozen((f) => f ?? { ids: computed.map(idOf), known: new Set(rows.map(idOf)) }),
    onBlur: (e: FocusEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFrozen(null);
    },
  };

  return { rows: shown, head, bodyProps, sort, setSort, filters, setFilters, active, clear: () => (setFilters({}), setSort(null)) };
}
