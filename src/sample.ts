import { newId } from './store';
import type { Group, Project, Vehicle } from './types';

/** Dati di esempio inventati, per provare l'app senza il file reale. */
export function sampleProject(): Project {
  const teams = [
    ['001', 'ALFA RALLY TEAM', 26, 10, 'ZONA NORD', [12, 15, 21, 33]],
    ['002', 'BETA MOTORSPORT', 17, 9, 'ZONA NORD', [7, 44]],
    ['003', 'GAMMA CORSE', 10, 9, 'ZONA NORD', [81]],
    ['004', 'DELTA RACING', 10, 9, 'ZONA NORD', [82]],
    ['005', 'EPSILON SPORT', 42, 8.5, 'ZONA SUD', [3, 5, 9, 18, 27]],
    ['006', 'ZETA AUTO', 30, 8, 'ZONA SUD', [40, 41, 52]],
    ['007', 'ETA TEAM', 16, 8, 'ZONA SUD', [60, 61]],
    ['008', 'THETA MOTORI', 8, 8, 'ZONA SUD', [70]],
  ] as const;
  // Nomi inventati, tutti diversi (cognome × nome).
  const surnames = ['ROSSI', 'BIANCHI', 'VERDI', 'NERI', 'GALLI', 'CONTI', 'FERRARI', 'RICCI', 'MARINI', 'COSTA'];
  const firsts = ['Mario', 'Luca', 'Paolo', 'Anna', 'Marco', 'Sara', 'Gino', 'Elena'];
  let k = 0;
  const nextName = () => {
    const n = `${surnames[k % surnames.length]} ${firsts[Math.floor(k / surnames.length) % firsts.length]}`;
    k++;
    return n;
  };
  const groups: Group[] = teams.map(([code, team, length, width, area]) => ({
    code,
    displayCode: code,
    team,
    length,
    width,
    area,
    note: '',
  }));
  groups.push({ code: 'Z_G-1', displayCode: 'G', label: 'GOMMISTA UNO', team: 'GOMMISTA UNO', length: 12, width: 5, area: 'ZONA NORD', note: '' });
  const vehicles: Vehicle[] = teams.flatMap(([code, team, length, width, area, nums]) =>
    nums.map((num) => ({
      id: newId(),
      num,
      team,
      noleggiatore: '',
      priority: num > 60 ? ('S' as const) : ('M' as const),
      driver1: nextName(),
      driver2: nextName(),
      make: 'MARCA',
      model: 'MODELLO',
      scuderia: '',
      size: `${length}x${width}`.replace('.', ','),
      groupCode: code,
      area,
      referente: '',
      tel: '',
      note: '',
      status: 'attivo' as const,
    })),
  );
  return { version: 1, name: 'Esempio', crs: null, tiffName: null, zones: [], groups, vehicles };
}
