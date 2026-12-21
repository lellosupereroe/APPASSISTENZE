import { useMemo, useState } from 'react';
import { useStore, groupNumbers, newId, nextGroupCode } from './store';
import { placeGroup, showOnMap, zoomToGroup } from './actions';
import { findProblems, formatM, polygonArea, sameName } from './geom';
import type { Group, Vehicle, VehicleStatus } from './types';

type Tab = 'gruppi' | 'vetture' | 'zone';

const matches = (filter: string, ...fields: unknown[]) =>
  !filter || fields.some((f) => String(f ?? '').toLowerCase().includes(filter.toLowerCase()));

function num(value: string): number {
  return parseFloat(value.replace(',', '.'));
}

export default function Tables({ full = false }: { full?: boolean }) {
  const [tab, setTab] = useState<Tab>('vetture');
  const [filter, setFilter] = useState('');
  const [onlyTodo, setOnlyTodo] = useState(false);
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const st = useStore.getState();
  const problems = useMemo(() => findProblems(project.groups, project.zones), [project.groups, project.zones]);
  // Solo le zone disegnate sulla mappa (cambiano ogni anno), in ordine di lettera.
  const drawnZones = useMemo(
    () => [...project.zones].filter((z) => z.name.trim()).sort((a, b) => (a.letter ?? '~').localeCompare(b.letter ?? '~') || a.name.localeCompare(b.name)),
    [project.zones],
  );
  const areaNames = useMemo(() => [...new Set(drawnZones.map((z) => z.name))], [drawnZones]);
  // Gruppi che non appartengono a nessuna zona disegnata (area vuota o nome vecchio).
  const noZone = project.groups.filter((g) => g.kind !== 'jolly' && !drawnZones.some((z) => sameName(z.name, g.area)));

  const placed = project.groups.filter((g) => g.pos).length;
  // Le assistenze scritte nelle vetture (gommisti esclusi): sono le voci del menu nei Gruppi.
  const teamNames = useMemo(
    () => [...new Set(project.vehicles.filter((v) => v.priority !== 'GM' && v.team.trim()).map((v) => v.team.trim()))].sort((a, b) => a.localeCompare(b)),
    [project.vehicles],
  );

  return (
    <div className={full ? 'tables full' : 'tables'}>
      <div className="tabs">
        {/* Prima le vetture (le iscrizioni), poi i gruppi che nascono dalla loro assistenza. */}
        <button className={tab === 'vetture' ? 'active' : ''} onClick={() => setTab('vetture')}>
          1. Vetture ({project.vehicles.length})
        </button>
        <button className={tab === 'gruppi' ? 'active' : ''} onClick={() => setTab('gruppi')}>
          2. Gruppi per assistenza ({placed}/{project.groups.length} posizionati)
        </button>
        <button className={tab === 'zone' ? 'active' : ''} onClick={() => setTab('zone')}>
          3. Zone e riepilogo ({project.zones.length})
        </button>
        <input className="filter" placeholder="Cerca…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {tab === 'gruppi' && (
          <>
            <label className="check">
              <input type="checkbox" checked={onlyTodo} onChange={(e) => setOnlyTodo(e.target.checked)} /> solo da posizionare
            </label>
            <button
              onClick={() => {
                const code = nextGroupCode(project.groups);
                st.addGroup({ code, displayCode: code, team: '', length: 10, width: 8, area: '', note: '' });
              }}
            >
              + Gruppo
            </button>
            <button
              title="Piazzola di riserva, non assegnata (blu)"
              onClick={() => {
                let n = 1;
                while (project.groups.some((g) => g.code === `J${n}`)) n++;
                st.addGroup({ code: `J${n}`, displayCode: `J${n}`, team: '', length: 10, width: 8, area: '', note: '', kind: 'jolly' });
              }}
            >
              + Jolly
            </button>
          </>
        )}
        {tab === 'vetture' && (
          <button
            onClick={() =>
              st.addVehicle({
                id: newId(),
                num: null,
                team: '',
                noleggiatore: '',
                priority: 'M',
                driver1: '',
                driver2: '',
                make: '',
                model: '',
                scuderia: '',
                size: '',
                groupCode: '',
                area: '',
                referente: '',
                tel: '',
                note: '',
                status: 'attivo',
              })
            }
          >
            + Vettura
          </button>
        )}
      </div>

      {/* Suggerimenti per il team: così si scrive uguale e la vettura finisce nel gruppo giusto. */}
      <datalist id="team-list">
        {[...new Set(project.groups.filter((g) => g.kind !== 'jolly' && g.team).map((g) => g.team))].sort().map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <div className="table-wrap">
        {tab === 'gruppi' && (
          <table>
            <thead>
              <tr>
                <th>GRP</th>
                <th>Assistenza</th>
                <th>Lungh.</th>
                <th>Prof.</th>
                <th>m²</th>
                <th>Area</th>
                <th>Numeri</th>
                <th>Avvisi</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {project.groups
                .filter((g) => !onlyTodo || !g.pos)
                .filter((g) => matches(filter, g.displayCode, g.team, g.area, g.label, groupNumbers(g, project.vehicles).join(' ')))
                .map((g) => {
                  const warn: string[] = [];
                  if (problems.overlaps.has(g.code)) warn.push(`sovrapposta a ${problems.overlaps.get(g.code)!.join(', ')}`);
                  if (problems.outside.has(g.code)) warn.push('fuori zona');
                  if (g.sizeVariants) warn.push(`misure diverse: ${g.sizeVariants.join(' / ')}`);
                  if (g.kind !== 'jolly' && !project.vehicles.some((v) => v.groupCode === g.code)) warn.push('nessuna vettura');
                  const isSel = selection?.kind === 'group' && selection.code === g.code;
                  return (
                    <tr key={g.code} className={isSel ? 'selected' : ''} onClick={() => st.select({ kind: 'group', code: g.code })}>
                      <td>
                        <input className="w-code" value={g.displayCode} onChange={(e) => st.updateGroup(g.code, { displayCode: e.target.value })} />
                      </td>
                      <td>
                        {g.kind === 'jolly' ? (
                          <span className="jolly-tag">jolly – riserva</span>
                        ) : (
                          g.label ? (
                            <input value={g.label} onChange={(e) => st.updateGroup(g.code, { label: e.target.value })} />
                          ) : (
                            <select value={g.team} onClick={(e) => e.stopPropagation()} onChange={(e) => st.setGroupTeam(g.code, e.target.value)}>
                              <option value="">— scegli —</option>
                              {g.team && !teamNames.some((t) => sameName(t, g.team)) && <option value={g.team}>{g.team} (nessuna vettura)</option>}
                              {teamNames.map((t) => {
                                const other = project.groups.find((x) => x.code !== g.code && x.kind !== 'jolly' && sameName(x.team, t));
                                return (
                                  <option key={t} value={t}>
                                    {t}
                                    {other ? ` (ora nel gruppo ${other.displayCode})` : ''}
                                  </option>
                                );
                              })}
                            </select>
                          )
                        )}
                      </td>
                      <td>
                        <input className="w-num" type="number" step="0.5" value={g.length} onChange={(e) => num(e.target.value) > 0 && st.updateGroup(g.code, { length: num(e.target.value) })} />
                      </td>
                      <td>
                        <input className="w-num" type="number" step="0.5" value={g.width} onChange={(e) => num(e.target.value) > 0 && st.updateGroup(g.code, { width: num(e.target.value) })} />
                      </td>
                      <td className="right">{formatM(g.length * g.width)}</td>
                      <td>
                        <AreaSelect value={g.area} options={areaNames} onChange={(area) => st.updateGroup(g.code, { area })} />
                      </td>
                      <td>{groupNumbers(g, project.vehicles).join(' ')}</td>
                      <td className="warn">{warn.join(' · ')}</td>
                      <td className="actions">
                        {g.pos ? (
                          <button onClick={(e) => (e.stopPropagation(), zoomToGroup(g))}>Vai</button>
                        ) : (
                          <button className="primary" onClick={(e) => (e.stopPropagation(), placeGroup(g))}>
                            Posiziona
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        )}

        {tab === 'vetture' && (
          <table>
            <thead>
              <tr>
                <th>Num.</th>
                <th>Assistenza</th>
                <th>Prio</th>
                <th>Conduttore 1</th>
                <th>Conduttore 2</th>
                <th>Vettura</th>
                <th>Misura rich.</th>
                {full && (
                  <>
                    <th>Noleggiatore</th>
                    <th>Scuderia</th>
                    <th>Referente</th>
                    <th>Tel. referente</th>
                  </>
                )}
                <th>GRP</th>
                <th>Area</th>
                <th>Stato</th>
                <th>Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {project.vehicles
                .filter((v) => matches(filter, v.num, v.team, v.driver1, v.driver2, v.groupCode, v.area, v.note, v.scuderia, v.noleggiatore))
                .map((v) => (
                  <VehicleRow key={v.id} v={v} groups={project.groups} areaNames={areaNames} full={full} />
                ))}
            </tbody>
          </table>
        )}

        {tab === 'zone' && (
          <table>
            <thead>
              <tr>
                <th>Lettera</th>
                <th>Zona</th>
                <th>Colore</th>
                <th>Superficie zona</th>
                <th>Gruppi</th>
                <th>Jolly</th>
                <th>m² richiesti</th>
                <th>Posizionati</th>
                <th>Problemi</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {drawnZones
                .filter((z) => matches(filter, z.name, z.letter))
                .map((zone) => {
                  const name = zone.name;
                  const inArea = project.groups.filter((g) => sameName(g.area, name));
                  const gs = inArea.filter((g) => g.kind !== 'jolly');
                  const jolly = inArea.filter((g) => g.kind === 'jolly');
                  const req = gs.reduce((s, g) => s + g.length * g.width, 0);
                  const nProb = gs.filter((g) => problems.overlaps.has(g.code) || problems.outside.has(g.code)).length;
                  const isSel = zone && selection?.kind === 'zone' && selection.id === zone.id;
                  return (
                    <tr key={zone.id} className={isSel ? 'selected' : ''}>
                      <td>
                        {zone && <input className="w-code" value={zone.letter ?? ''} maxLength={3} onChange={(e) => st.updateZone(zone.id, { letter: e.target.value.toUpperCase() })} />}
                      </td>
                      <td>
                        <input value={zone.name} onChange={(e) => st.updateZone(zone.id, { name: e.target.value.toUpperCase() })} />
                      </td>
                      <td>{zone && <input type="color" value={zone.color} onChange={(e) => st.updateZone(zone.id, { color: e.target.value })} />}</td>
                      <td className="right">{zone ? `${formatM(polygonArea(zone.coords))} m²` : '–'}</td>
                      <td className="right">{gs.length}</td>
                      <td className="right">
                        {jolly.length ? `${jolly.length} (${formatM(jolly.reduce((t, g) => t + g.length * g.width, 0))} m²)` : '–'}
                      </td>
                      <td className="right">{formatM(req)} m²</td>
                      <td className="right">
                        {gs.filter((g) => g.pos).length}/{gs.length}
                      </td>
                      <td className="warn">{nProb ? `${nProb} da sistemare` : ''}</td>
                      <td className="actions">
                        {zone && (
                          <button
                            onClick={() => {
                              st.select({ kind: 'zone', id: zone.id });
                              showOnMap(zone.coords, 60);
                            }}
                          >
                            Vai
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              {drawnZones.length === 0 && (
                <tr>
                  <td colSpan={10} className="muted">
                    Nessuna zona disegnata: disegnale sulla mappa con “✎ Disegna… → Zona”.
                  </td>
                </tr>
              )}
              {noZone.length > 0 && (
                <tr className="no-zone">
                  <td />
                  <td>
                    <em>Senza zona</em> <span className="muted">(da mettere in una zona disegnata)</span>
                  </td>
                  <td />
                  <td className="right">–</td>
                  <td className="right">{noZone.length}</td>
                  <td className="right">–</td>
                  <td className="right">{formatM(noZone.reduce((t, g) => t + g.length * g.width, 0))} m²</td>
                  <td className="right">
                    {noZone.filter((g) => g.pos).length}/{noZone.length}
                  </td>
                  <td />
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function AreaSelect({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  // Un nome che non è una zona disegnata (es. dall'Excel dell'anno scorso) resta visibile ma segnalato.
  const old = value && !options.some((o) => sameName(o, value)) ? value : null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={old ? 'old-area' : ''}>
      <option value="">—</option>
      {old && <option value={old}>{old} (non disegnata)</option>}
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function VehicleRow({ v, groups, areaNames, full }: { v: Vehicle; groups: Group[]; areaNames: string[]; full: boolean }) {
  const st = useStore.getState();
  const up = (patch: Partial<Vehicle>) => st.updateVehicle(v.id, patch);
  return (
    <tr className={v.status === 'ritirato' ? 'ritirato' : v.status === 'da verificare' ? 'verificare' : ''}>
      <td>
        <input className="w-num" type="number" value={v.num ?? ''} onChange={(e) => up({ num: e.target.value === '' ? null : parseInt(e.target.value, 10) })} />
      </td>
      <td>
        {/* Il gruppo si assegna quando si esce dalla casella (o con Invio), non a ogni lettera. */}
        <input
          key={v.team}
          defaultValue={v.team}
          list="team-list"
          placeholder="chi fa assistenza"
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          onBlur={(e) => e.target.value !== v.team && st.setVehicleTeam(v.id, e.target.value)}
        />
      </td>
      <td>
        <select className="w-prio" value={v.priority} onChange={(e) => up({ priority: e.target.value as Vehicle['priority'] })}>
          <option value="">–</option>
          <option value="M">M</option>
          <option value="S">S</option>
          <option value="GM">GM</option>
        </select>
      </td>
      <td>
        <input value={v.driver1} onChange={(e) => up({ driver1: e.target.value })} />
      </td>
      <td>
        <input value={v.driver2} onChange={(e) => up({ driver2: e.target.value })} />
      </td>
      <td className="nowrap">
        {v.make} {v.model}
      </td>
      <td>
        <input className="w-size" value={v.size} onChange={(e) => up({ size: e.target.value })} />
      </td>
      {full && (
        <>
          <td>
            <input value={v.noleggiatore} onChange={(e) => up({ noleggiatore: e.target.value })} />
          </td>
          <td>
            <input value={v.scuderia} onChange={(e) => up({ scuderia: e.target.value })} />
          </td>
          <td>
            <input value={v.referente} onChange={(e) => up({ referente: e.target.value })} />
          </td>
          <td>
            <input value={v.tel} onChange={(e) => up({ tel: e.target.value })} />
          </td>
        </>
      )}
      <td>
        <select value={v.groupCode} onChange={(e) => up({ groupCode: e.target.value })}>
          <option value="">—</option>
          {groups.map((g) => (
            <option key={g.code} value={g.code}>
              {g.displayCode}
              {g.label ? ` ${g.label}` : g.team ? ` ${g.team}` : ''}
            </option>
          ))}
        </select>
      </td>
      <td>
        <AreaSelect value={v.area} options={areaNames} onChange={(area) => up({ area })} />
      </td>
      <td>
        <select value={v.status} onChange={(e) => up({ status: e.target.value as VehicleStatus })}>
          <option value="attivo">attivo</option>
          <option value="da verificare">da verificare</option>
          <option value="ritirato">ritirato</option>
        </select>
      </td>
      <td>
        <input className="w-note" value={v.note} onChange={(e) => up({ note: e.target.value })} title={v.note} />
      </td>
      <td className="actions">
        <button
          className="danger"
          title="Elimina vettura"
          onClick={() => window.confirm(`Eliminare la vettura ${v.num ?? ''} ${v.driver1}?`) && st.deleteVehicle(v.id)}
        >
          ✕
        </button>
      </td>
    </tr>
  );
}
