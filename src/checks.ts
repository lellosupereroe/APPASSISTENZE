import { parseSize, sameName } from './geom';
import { isRemoved } from './columns';
import type { Group, Project, Vehicle } from './types';

/** Un problema trovato su una vettura: il campo interessato (per evidenziarlo) e la spiegazione. */
export interface Issue {
  field: keyof Vehicle;
  level: 'err' | 'warn';
  msg: string;
}

/** Nome confrontabile: senza accenti, maiuscole e spazi doppi, parole in ordine (ROSSI Mario = Mario Rossi). */
export function personKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

/** Nome di team ridotto alle sole lettere e cifre, per trovare quelli scritti quasi uguali. */
const teamKey = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function distance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

const label = (v: Vehicle) => (v.num != null ? `n. ${v.num}` : v.driver1 || 'senza numero');

/** Controlli sulle vetture: numeri doppi, conduttori iscritti due volte, assistenze scritte in modo diverso, ecc. */
export function checkVehicles(p: Project): Map<string, Issue[]> {
  const out = new Map<string, Issue[]>();
  const add = (v: Vehicle, field: keyof Vehicle, level: Issue['level'], msg: string) => {
    const list = out.get(v.id) ?? [];
    list.push({ field, level, msg });
    out.set(v.id, list);
  };
  const groups = new Map<string, Group>(p.groups.map((g) => [g.code, g]));

  // Numeri di gara doppi.
  const byNum = new Map<number, Vehicle[]>();
  for (const v of p.vehicles) if (v.num != null) byNum.set(v.num, [...(byNum.get(v.num) ?? []), v]);

  // Conduttori presenti su più vetture (come primo o secondo).
  const byPerson = new Map<string, { v: Vehicle; field: 'driver1' | 'driver2' }[]>();
  for (const v of p.vehicles) {
    for (const field of ['driver1', 'driver2'] as const) {
      const key = personKey(v[field]);
      if (key) byPerson.set(key, [...(byPerson.get(key) ?? []), { v, field }]);
    }
  }

  // Assistenze scritte quasi uguali (es. "ALFA RALLY TEAM" e "ALFA RALY TEAM").
  const teams = [...new Set([...p.vehicles.map((v) => v.team), ...p.groups.filter((g) => g.kind !== 'jolly' && !g.label).map((g) => g.team)].map((t) => t.trim()).filter(Boolean))];
  const similar = new Map<string, string>();
  for (const a of teams) {
    for (const b of teams) {
      if (a === b || sameName(a, b)) continue;
      const ka = teamKey(a);
      const kb = teamKey(b);
      const max = Math.min(ka.length, kb.length) <= 8 ? 1 : 2;
      if (ka === kb || (ka.length > 3 && distance(ka, kb) <= max)) similar.set(a, b);
    }
  }

  // Colonna eliminata dall'utente: non si segnala che è vuota.
  const noDriver1 = isRemoved(p, 'vetture', 'driver1');
  for (const v of p.vehicles) {
    const retired = v.status === 'ritirato';
    if (v.num == null) add(v, 'num', 'warn', 'manca il numero di gara');
    else if ((byNum.get(v.num)?.length ?? 0) > 1) add(v, 'num', 'err', `numero ${v.num} usato da ${byNum.get(v.num)!.length} vetture`);

    if (!v.driver1.trim() && !noDriver1) add(v, 'driver1', 'warn', 'manca il primo conduttore');
    for (const field of ['driver1', 'driver2'] as const) {
      const key = personKey(v[field]);
      if (!key) continue;
      const others = byPerson.get(key)!.filter((o) => o.v.id !== v.id);
      if (others.length) add(v, field, 'err', `${v[field].trim()} è anche sulla vettura ${others.map((o) => label(o.v)).join(', ')}`);
    }
    if (personKey(v.driver1) && personKey(v.driver1) === personKey(v.driver2)) add(v, 'driver2', 'err', 'primo e secondo conduttore uguali');

    if (retired) continue;
    if (!v.team.trim()) add(v, 'team', 'warn', 'manca chi fa assistenza');
    else if (similar.has(v.team.trim())) add(v, 'team', 'warn', `assistenza simile a “${similar.get(v.team.trim())}”: è la stessa scritta diversa?`);

    const req = parseSize(v.size);
    if (!v.size.trim()) add(v, 'size', 'warn', 'manca la misura richiesta');
    else if (!req) add(v, 'size', 'warn', `misura “${v.size}” non leggibile (scrivi tipo 10x8)`);

    if (!v.groupCode) {
      if (v.team.trim()) add(v, 'groupCode', 'warn', 'non è in nessun gruppo');
    } else {
      const g = groups.get(v.groupCode);
      if (!g) add(v, 'groupCode', 'err', `il gruppo ${v.groupCode} non esiste`);
      else {
        if (req && g.length * g.width + 0.01 < req[0] * req[1] && g.kind !== 'jolly') {
          const together = p.vehicles.filter((x) => x.groupCode === g.code && x.status !== 'ritirato').length;
          if (together <= 1) add(v, 'size', 'warn', `richiede ${v.size}, il gruppo ${g.displayCode} è ${g.length}×${g.width}`);
        }
        if (v.area && g.area && !sameName(v.area, g.area)) add(v, 'area', 'warn', `area diversa dal gruppo ${g.displayCode} (${g.area})`);
      }
    }
    if (v.tel.trim() && v.tel.replace(/\D/g, '').length < 6) add(v, 'tel', 'warn', 'telefono troppo corto');
  }
  return out;
}
