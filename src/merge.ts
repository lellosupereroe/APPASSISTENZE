/**
 * Unione a tre vie per il progetto condiviso: "base" è l'ultima versione letta/scritta insieme,
 * "local" le modifiche di questo PC, "remote" quelle arrivate dal file (dall'altro PC).
 * Si confronta elemento per elemento (vetture, gruppi, zone, disegni, livelli per id/codice; oggetti campo per campo):
 * se l'ha cambiato solo uno, vince quella modifica; se l'hanno cambiato entrambi, vince questo PC e si conta un conflitto.
 */

export interface MergeResult<T> {
  value: T;
  /** Elementi cambiati in modo diverso su tutti e due i PC (tenuta la versione di questo PC). */
  conflicts: string[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Chiave degli elementi di una lista (id o code), se tutti ce l'hanno. */
function keyOf(list: unknown[]): 'id' | 'code' | null {
  if (!list.length || !list.every(isObj)) return null;
  for (const k of ['id', 'code'] as const) if (list.every((x) => typeof (x as Obj)[k] === 'string')) return k;
  return null;
}

function label(path: string, item: unknown): string {
  if (!isObj(item)) return path;
  const name = item.displayCode ?? item.num ?? item.name ?? item.text ?? item.code ?? item.id;
  return `${path} ${String(name ?? '')}`.trim();
}

function mergeAny(base: unknown, local: unknown, remote: unknown, path: string, conflicts: string[]): unknown {
  if (same(local, remote)) return local;
  if (same(local, base)) return remote;
  if (same(remote, base)) return local;
  // Cambiati da entrambi.
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : {};
    const out: Obj = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const v = mergeAny(b[k], local[k], remote[k], path ? `${path}.${k}` : k, conflicts);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(local) && Array.isArray(remote)) {
    const all = [...local, ...remote, ...(Array.isArray(base) ? base : [])];
    const key = keyOf(all);
    if (key) return mergeList((Array.isArray(base) ? base : []) as Obj[], local as Obj[], remote as Obj[], key, path, conflicts);
  }
  conflicts.push(path);
  return local;
}

function mergeList(base: Obj[], local: Obj[], remote: Obj[], key: 'id' | 'code', path: string, conflicts: string[]): Obj[] {
  const map = (l: Obj[]) => new Map(l.map((x) => [x[key] as string, x]));
  const b = map(base);
  const l = map(local);
  const r = map(remote);
  // Ordine: quello del file, poi gli elementi nuovi di questo PC nella loro posizione relativa.
  const order: string[] = remote.map((x) => x[key] as string);
  local.forEach((x, i) => {
    const id = x[key] as string;
    if (order.includes(id)) return;
    const prev = local.slice(0, i).reverse().find((p) => order.includes(p[key] as string));
    order.splice(prev ? order.indexOf(prev[key] as string) + 1 : 0, 0, id);
  });
  const out: Obj[] = [];
  for (const id of order) {
    const bi = b.get(id);
    const li = l.get(id);
    const ri = r.get(id);
    if (li && ri) {
      out.push(mergeAny(bi, li, ri, label(path, li), conflicts) as Obj);
    } else if (li && !ri) {
      // Non c'è nel file: nuovo qui, oppure cancellato dall'altro PC.
      if (!bi) out.push(li);
      else if (!same(li, bi)) {
        conflicts.push(`${label(path, li)} (eliminato sull'altro PC, modificato qui: tenuto)`);
        out.push(li);
      }
    } else if (ri && !li) {
      // Non c'è qui: nuovo dall'altro PC, oppure cancellato qui.
      if (!bi) out.push(ri);
      else if (!same(ri, bi)) {
        conflicts.push(`${label(path, ri)} (eliminato qui, modificato sull'altro PC: tenuto)`);
        out.push(ri);
      }
    }
  }
  return out;
}

export function merge3<T>(base: T, local: T, remote: T): MergeResult<T> {
  const conflicts: string[] = [];
  const value = mergeAny(base, local, remote, '', conflicts) as T;
  return { value, conflicts };
}
