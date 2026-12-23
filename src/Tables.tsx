import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore, groupNumbers, newId, nextGroupCode } from './store';
import { placeGroup, showOnMap, zoomToGroup } from './actions';
import { findProblems, formatM, polygonArea, sameName } from './geom';
import { checkVehicles, type Issue } from './checks';
import { useTableView, matchText, type Col } from './tableView';
import { groupColor, darker, PALETTE } from './groupColors';
import { exportListExcel, printList, type ListData } from './listExport';
import { Icon } from './icons';
import type { Group, Vehicle, VehicleStatus } from './types';

type Tab = 'gruppi' | 'vetture' | 'zone';

const matches = (filter: string, ...fields: unknown[]) =>
  !filter || fields.some((f) => String(f ?? '').toLowerCase().includes(filter.toLowerCase()));

function num(value: string): number {
  return parseFloat(value.replace(',', '.'));
}

export default function Tables({ full = false, onClose }: { full?: boolean; onClose?: () => void }) {
  const [tab, setTab] = useState<Tab>('vetture');
  const [filter, setFilter] = useState('');
  const [onlyTodo, setOnlyTodo] = useState(false);
  // Colori dei gruppi nelle liste: si accendono quando servono, di base si lavora in neutro.
  const [colors, setColorsState] = useState(() => localStorage.getItem('aa-colori-gruppi') === '1');
  const setColors = (v: boolean) => (localStorage.setItem('aa-colori-gruppi', v ? '1' : '0'), setColorsState(v));
  const [exportColors, setExportColors] = useState<boolean | null>(null);
  const exportMenu = useRef<HTMLDetailsElement>(null);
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

  // Controlli sulle vetture (numeri doppi, nomi ripetuti, …).
  const issues = useMemo(() => checkVehicles(project), [project]);
  const nErr = [...issues.values()].filter((l) => l.some((i) => i.level === 'err')).length;
  const nWarn = [...issues.values()].filter((l) => l.every((i) => i.level === 'warn')).length;

  const groupWarnings = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of project.groups) {
      const warn: string[] = [];
      if (problems.overlaps.has(g.code)) warn.push(`sovrapposta a ${problems.overlaps.get(g.code)!.join(', ')}`);
      if (problems.outside.has(g.code)) warn.push('fuori zona');
      if (g.sizeVariants) warn.push(`misure diverse: ${g.sizeVariants.join(' / ')}`);
      if (g.kind !== 'jolly' && !project.vehicles.some((v) => v.groupCode === g.code)) warn.push('nessuna vettura');
      m.set(g.code, warn.join(' · '));
    }
    return m;
  }, [project.groups, project.vehicles, problems]);

  const areaOptions = useMemo(
    () => [...areaNames.map((a) => ({ value: a, label: a })), { value: '=', label: '(vuota)' }],
    [areaNames],
  );
  const areaTest = (area: string, f: string) => (f === '=' ? !area.trim() : sameName(area, f));

  const vehicleCols = useMemo<Col<Vehicle>[]>(() => {
    const groupOf = (v: Vehicle) => project.groups.find((g) => g.code === v.groupCode);
    const text = (key: keyof Vehicle, label: string): Col<Vehicle> => ({ key, label, value: (v) => v[key] as string });
    return [
      {
        key: 'check',
        label: '⚠',
        noExport: true,
        title: 'Controlli: errori (rosso) e avvisi (giallo). Clic per ordinare.',
        value: (v) => {
          const l = issues.get(v.id);
          return l ? (l.some((i) => i.level === 'err') ? 2 : 1) : null;
        },
        options: [
          { value: 'any', label: 'con problemi' },
          { value: 'err', label: 'solo errori' },
          { value: 'none', label: 'senza problemi' },
        ],
        test: (v, f) => {
          const l = issues.get(v.id);
          return f === 'none' ? !l : f === 'err' ? !!l?.some((i) => i.level === 'err') : !!l;
        },
      },
      { key: 'num', label: 'Num.', value: (v) => v.num },
      text('team', 'Assistenza'),
      {
        key: 'priority',
        label: 'Prio',
        value: (v) => v.priority,
        options: [
          { value: 'M', label: 'M' },
          { value: 'S', label: 'S' },
          { value: 'GM', label: 'GM' },
          { value: '=', label: '(vuota)' },
        ],
        test: (v, f) => (f === '=' ? !v.priority : v.priority === f),
      },
      text('driver1', 'Conduttore 1'),
      text('driver2', 'Conduttore 2'),
      { key: 'car', label: 'Vettura', value: (v) => `${v.make} ${v.model}`.trim() },
      text('size', 'Misura rich.'),
      ...(full ? [text('noleggiatore', 'Noleggiatore'), text('scuderia', 'Scuderia'), text('referente', 'Referente'), text('tel', 'Tel. referente')] : []),
      {
        key: 'group',
        label: 'GRP',
        value: (v) => groupOf(v)?.displayCode ?? v.groupCode,
        test: (v, f) => matchText(`${groupOf(v)?.displayCode ?? v.groupCode} ${groupOf(v)?.label ?? groupOf(v)?.team ?? ''}`.trim(), f),
      },
      { key: 'area', label: 'Area', value: (v) => v.area, options: areaOptions, test: (v, f) => areaTest(v.area, f) },
      {
        key: 'status',
        label: 'Stato',
        value: (v) => v.status,
        options: [
          { value: 'attivo', label: 'attivo' },
          { value: 'da verificare', label: 'da verificare' },
          { value: 'ritirato', label: 'ritirato' },
        ],
        test: (v, f) => v.status === f,
      },
      // Le note restano nell'app ma non nelle liste esportate (righe più basse, meno pagine).
      { ...text('note', 'Note'), noExport: true },
      { key: 'actions', label: '', value: () => null, noFilter: true, noExport: true },
    ];
  }, [issues, full, project.groups, areaOptions]);

  const groupCols = useMemo<Col<Group>[]>(() => {
    const nums = (g: Group) => groupNumbers(g, project.vehicles);
    return [
      { key: 'code', label: 'GRP', value: (g) => g.displayCode },
      { key: 'team', label: 'Assistenza', value: (g) => (g.kind === 'jolly' ? 'jolly' : (g.label ?? g.team)) },
      { key: 'length', label: 'Lungh.', value: (g) => g.length },
      { key: 'width', label: 'Prof.', value: (g) => g.width },
      { key: 'm2', label: 'm²', value: (g) => g.length * g.width },
      { key: 'area', label: 'Area', value: (g) => g.area, options: areaOptions, test: (g, f) => areaTest(g.area, f) },
      {
        key: 'nums',
        label: 'Numeri',
        // Ordina per il numero più basso del gruppo.
        value: (g) => {
          const n = nums(g).map((x) => parseInt(x, 10)).filter(Number.isFinite);
          return n.length ? Math.min(...n) : null;
        },
        test: (g, f) => nums(g).some((n) => matchText(n, f)) || matchText(nums(g).join(' '), f),
        text: (g) => nums(g).join(' '),
      },
      {
        key: 'warn',
        label: 'Avvisi',
        value: (g) => groupWarnings.get(g.code),
        options: [
          { value: '!', label: 'con avvisi' },
          { value: '=', label: 'senza avvisi' },
        ],
      },
      {
        key: 'placed',
        label: '',
        value: (g) => (g.pos ? 'posizionato' : 'da posizionare'),
        options: [
          { value: 'da posizionare', label: 'da posizionare' },
          { value: '=posizionato', label: 'posizionati' },
        ],
        title: 'Clic per ordinare per posizionato / da posizionare',
        exportLabel: 'Posizione',
      },
    ];
  }, [project.vehicles, areaOptions, groupWarnings]);

  const vehicleRows = useMemo(
    () => project.vehicles.filter((v) => matches(filter, v.num, v.team, v.driver1, v.driver2, v.groupCode, v.area, v.note, v.scuderia, v.noleggiatore)),
    [project.vehicles, filter],
  );
  const groupRows = useMemo(
    () =>
      project.groups
        .filter((g) => !onlyTodo || !g.pos)
        .filter((g) => matches(filter, g.displayCode, g.team, g.area, g.label, groupNumbers(g, project.vehicles).join(' '))),
    [project.groups, project.vehicles, filter, onlyTodo],
  );
  const vView = useTableView(vehicleRows, vehicleCols, vehicleId, vehicleNum);
  const gView = useTableView(groupRows, groupCols, groupId, groupCodeOf);
  const view = tab === 'vetture' ? vView : tab === 'gruppi' ? gView : null;

  const colorOfVehicle = (v: Vehicle) => groupColor(project.groups.find((g) => g.code === v.groupCode), project.groups);
  const colorOfGroup = (g: Group) => groupColor(g, project.groups);

  /** La lista come si vede: righe filtrate, nell'ordine attuale, colonne mostrate. */
  const listData = (): ListData => {
    const build = <T,>(rows: T[], cols: Col<T>[], color: (r: T) => string | null, title: string, v: typeof vView | typeof gView): ListData => {
      // Colonne mostrate, senza quelle vuote in tutte le righe esportate (es. contatti non compilati).
      const ec = cols.filter((c) => !c.noExport && rows.some((r) => String((c.text ?? c.value)(r) ?? '').trim() !== ''));
      const label = (c: Col<T>) => c.exportLabel ?? (typeof c.label === 'string' ? c.label : c.key);
      const filtersTxt = ec
        .filter((c) => v.filters[c.key])
        .map((c) => {
          const f = v.filters[c.key];
          return `${label(c)}: ${c.options?.find((o) => o.value === f)?.label ?? f}`;
        });
      if (filter) filtersTxt.unshift(`cerca “${filter}”`);
      if (tab === 'gruppi' && onlyTodo) filtersTxt.push('solo da posizionare');
      const sortCol = cols.find((c) => c.key === v.sort?.key);
      const subtitle = [
        `${rows.length} righe`,
        filtersTxt.length ? `filtri: ${filtersTxt.join(', ')}` : 'nessun filtro',
        sortCol ? `ordinate per ${label(sortCol)}${v.sort?.dir === -1 ? ' (decrescente)' : ''}` : null,
        new Date().toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }),
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        title: `${project.name || 'Assistenze'} - ${title}`,
        subtitle,
        headers: ec.map(label),
        rows: rows.map((r) => ec.map((c) => (c.text ?? c.value)(r) ?? '')),
        colors: rows.map((r) => (exportColors ? color(r) : null)),
      };
    };
    return tab === 'vetture'
      ? build(vView.rows, vehicleCols, colorOfVehicle, 'Vetture', vView)
      : build(gView.rows, groupCols, colorOfGroup, 'Gruppi per assistenza', gView);
  };

  /** Dopo "+ Aggiungi": porta il cursore nella prima casella della riga nuova. */
  const focusRow = (id: string) =>
    setTimeout(() => {
      const tr = document.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(id)}"]`);
      tr?.scrollIntoView({ block: 'nearest' });
      tr?.querySelector<HTMLInputElement>('input')?.focus();
    }, 50);
  const addVehicle = () => {
    const id = newId();
    st.addVehicle({ id, num: null, team: '', noleggiatore: '', priority: 'M', driver1: '', driver2: '', make: '', model: '', scuderia: '', size: '', groupCode: '', area: '', referente: '', tel: '', note: '', status: 'attivo' });
    focusRow(id);
  };
  const addGroup = (jolly: boolean) => {
    let code: string;
    if (jolly) {
      let n = 1;
      while (project.groups.some((g) => g.code === `J${n}`)) n++;
      code = `J${n}`;
    } else code = nextGroupCode(project.groups);
    st.addGroup({ code, displayCode: code, team: '', length: 10, width: 8, area: '', note: '', ...(jolly ? { kind: 'jolly' as const } : {}) });
    focusRow(code);
  };
  const rowColor = (c: string | null) => (colors && c ? ({ '--row': c, '--row-dot': darker(c) } as CSSProperties) : undefined);

  return (
    <div className={full ? 'tables full' : 'tables'}>
      <div className="tabs">
        {/* Prima le vetture (le iscrizioni), poi i gruppi che nascono dalla loro assistenza. */}
        <button className={tab === 'vetture' ? 'tab active' : 'tab'} onClick={() => setTab('vetture')}>
          1. Vetture ({project.vehicles.length})
        </button>
        <button className={tab === 'gruppi' ? 'tab active' : 'tab'} onClick={() => setTab('gruppi')}>
          2. Gruppi per assistenza ({placed}/{project.groups.length} posizionati)
        </button>
        <button className={tab === 'zone' ? 'tab active' : 'tab'} onClick={() => setTab('zone')}>
          3. Zone e riepilogo ({project.zones.length})
        </button>
        <input className="filter" placeholder="Cerca…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {view && (view.active > 0 || view.sort) && (
          <button className="small" onClick={view.clear} title="Togli i filtri delle colonne e torna all'ordine originale">
            ✕ Filtri e ordine{view.active ? ` (${view.active})` : ''}
          </button>
        )}
        {tab === 'vetture' && (nErr > 0 || nWarn > 0) && (
          <button
            className={`checks-btn ${nErr ? 'err' : 'warn'}`}
            title="Mostra solo le vetture con problemi"
            onClick={() => vView.setFilters({ ...vView.filters, check: 'any' })}
          >
            ⚠ {nErr ? `${nErr} con errori` : ''}
            {nErr && nWarn ? ' · ' : ''}
            {nWarn ? `${nWarn} con avvisi` : ''}
          </button>
        )}
        {tab === 'vetture' && nErr === 0 && nWarn === 0 && project.vehicles.length > 0 && <span className="checks-ok">✓ nessun problema</span>}
        {onClose && (
          <button className="tables-close" title="Chiudi le tabelle per avere più mappa" onClick={onClose}>
            ▼ Chiudi
          </button>
        )}
        {tab === 'gruppi' && (
          <>
            <label className="check">
              <input type="checkbox" checked={onlyTodo} onChange={(e) => setOnlyTodo(e.target.checked)} /> solo da posizionare
            </label>
          </>
        )}
        {tab !== 'zone' && (
          <div className="list-tools">
            <button
              className={`toggle ${colors ? 'on' : ''}`}
              title="Colora le righe col colore del gruppo di assistenza. Spegnilo per tornare al bianco."
              onClick={() => setColors(!colors)}
            >
              <span className={`swatches ${colors ? 'on' : ''}`} aria-hidden>
                <i style={{ background: PALETTE[0] }} />
                <i style={{ background: PALETTE[6] }} />
                <i style={{ background: PALETTE[3] }} />
              </span>
              Colori gruppi
            </button>
            <details className="menu export-menu" ref={exportMenu} onToggle={(e) => (e.target as HTMLDetailsElement).open && setExportColors(colors)}>
              <summary title="Esporta la lista così come la vedi: stesse righe filtrate e stesso ordine">
                {Icon.download} Esporta lista {Icon.chevron}
              </summary>
              <div className="menu-panel">
                <div className="menu-note">
                  {(tab === 'vetture' ? vView : gView).rows.length} righe, nell'ordine e con i filtri di adesso.
                </div>
                <label className="menu-check">
                  <input type="checkbox" checked={!!exportColors} onChange={(e) => setExportColors(e.target.checked)} /> con i colori dei gruppi
                </label>
                <hr />
                <button onClick={() => (exportMenu.current?.removeAttribute('open'), exportListExcel(listData()))}>{Icon.table} Excel (.xlsx)</button>
                <button onClick={() => (exportMenu.current?.removeAttribute('open'), printList(listData()) || window.alert('Il browser ha bloccato la finestra di stampa: consenti i popup per questa pagina.'))}>
                  {Icon.print} Stampa / PDF
                </button>
              </div>
            </details>
          </div>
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
            <thead>{gView.head}</thead>
            <tbody {...gView.bodyProps}>
              {gView.rows.map((g) => {
                  const isSel = selection?.kind === 'group' && selection.code === g.code;
                  return (
                    <tr
                      key={g.code}
                      data-id={g.code}
                      className={`${isSel ? 'selected' : ''} ${colors && colorOfGroup(g) ? 'tinted' : ''}`}
                      style={rowColor(colorOfGroup(g))}
                      onClick={() => st.select({ kind: 'group', code: g.code })}
                    >
                      <td>
                        <span className="code-cell">
                        {colors && g.kind !== 'jolly' && (
                          <label className="dot-pick" title="Cambia il colore del gruppo (Alt+clic: torna automatico)" onClick={(e) => e.altKey && (e.preventDefault(), st.updateGroup(g.code, { color: undefined }))}>
                            <input type="color" value={colorOfGroup(g) ?? '#ffffff'} onChange={(e) => st.updateGroup(g.code, { color: e.target.value })} />
                          </label>
                        )}
                        <input className="w-code" value={g.displayCode} onChange={(e) => st.updateGroup(g.code, { displayCode: e.target.value })} />
                        </span>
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
                      <td className="warn">{groupWarnings.get(g.code)}</td>
                      <td className="actions">
                        {g.pos ? (
                          <button onClick={(e) => (e.stopPropagation(), zoomToGroup(g))}>Vai</button>
                        ) : (
                          <button className="primary" onClick={(e) => (e.stopPropagation(), placeGroup(g))}>
                            Posiziona
                          </button>
                        )}
                        <DeleteGroup code={g.code} label={g.displayCode || g.code} pos={!!g.pos} vehicles={project.vehicles.filter((v) => v.groupCode === g.code).length} />
                      </td>
                    </tr>
                  );
                })}
              <tr className="add-row">
                <td colSpan={groupCols.length}>
                  <button onClick={() => addGroup(false)}>{Icon.plus} Aggiungi gruppo</button>
                  <button onClick={() => addGroup(true)} title="Piazzola di riserva, non assegnata (blu)">
                    {Icon.plus} Aggiungi jolly
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        )}

        {tab === 'vetture' && (
          <table>
            <thead>{vView.head}</thead>
            <tbody {...vView.bodyProps}>
              {vView.rows.map((v) => (
                <VehicleRow key={v.id} v={v} groups={project.groups} areaNames={areaNames} full={full} issues={issues.get(v.id)} style={rowColor(colorOfVehicle(v))} />
              ))}
              {vView.rows.length === 0 && (
                <tr>
                  <td colSpan={vehicleCols.length} className="muted">
                    {project.vehicles.length ? 'Nessuna vettura con questi filtri.' : 'Ancora nessuna vettura: aggiungila qui sotto o importa l’Excel.'}
                  </td>
                </tr>
              )}
              <tr className="add-row">
                <td colSpan={vehicleCols.length}>
                  <button onClick={addVehicle}>{Icon.plus} Aggiungi vettura</button>
                </td>
              </tr>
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
                        {zone && (
                          <button
                            className="danger icon-btn"
                            title="Elimina zona (dalla mappa e dal riepilogo; i gruppi dentro restano)"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Eliminare la zona “${zone.name}”? Sparisce anche dalla mappa. I gruppi che c'erano dentro restano, senza zona.`)) st.deleteZone(zone.id);
                            }}
                          >
                            {Icon.trash}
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

const vehicleId = (v: Vehicle) => v.id;
const vehicleNum = (v: Vehicle) => v.num;
const groupId = (g: Group) => g.code;
const groupCodeOf = (g: Group) => g.displayCode;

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

function VehicleRow({ v, groups, areaNames, full, issues, style }: { v: Vehicle; groups: Group[]; areaNames: string[]; full: boolean; issues?: Issue[]; style?: CSSProperties }) {
  const st = useStore.getState();
  const up = (patch: Partial<Vehicle>) => st.updateVehicle(v.id, patch);
  // Cella evidenziata (rosso errore, giallo avviso) con la spiegazione al passaggio del mouse.
  const cell = (field: keyof Vehicle) => {
    const l = issues?.filter((i) => i.field === field);
    if (!l?.length) return {};
    return { className: l.some((i) => i.level === 'err') ? 'cell-err' : 'cell-warn', title: l.map((i) => i.msg).join('\n') };
  };
  const hasErr = issues?.some((i) => i.level === 'err');
  return (
    <tr data-id={v.id} style={style} className={`${v.status === 'ritirato' ? 'ritirato' : v.status === 'da verificare' ? 'verificare' : ''} ${style ? 'tinted' : ''}`}>
      <td className="check-cell" title={issues?.map((i) => `• ${i.msg}`).join('\n')}>
        {issues ? <span className={hasErr ? 'mark-err' : 'mark-warn'}>{hasErr ? '!' : '?'}</span> : null}
      </td>
      <td {...cell('num')}>
        <input className="w-num" type="number" value={v.num ?? ''} onChange={(e) => up({ num: e.target.value === '' ? null : parseInt(e.target.value, 10) })} />
      </td>
      <td {...cell('team')}>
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
      <td {...cell('driver1')}>
        <input value={v.driver1} onChange={(e) => up({ driver1: e.target.value })} />
      </td>
      <td {...cell('driver2')}>
        <input value={v.driver2} onChange={(e) => up({ driver2: e.target.value })} />
      </td>
      <td className="nowrap">
        {v.make} {v.model}
      </td>
      <td {...cell('size')}>
        <input className="w-size" value={v.size} onChange={(e) => up({ size: e.target.value })} />
      </td>
      {full && (
        <>
          <td {...cell('noleggiatore')}>
            <input value={v.noleggiatore} onChange={(e) => up({ noleggiatore: e.target.value })} />
          </td>
          <td {...cell('scuderia')}>
            <input value={v.scuderia} onChange={(e) => up({ scuderia: e.target.value })} />
          </td>
          <td {...cell('referente')}>
            <input value={v.referente} onChange={(e) => up({ referente: e.target.value })} />
          </td>
          <td {...cell('tel')}>
            <input value={v.tel} onChange={(e) => up({ tel: e.target.value })} />
          </td>
        </>
      )}
      <td {...cell('groupCode')}>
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
      <td {...cell('area')}>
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
          className="danger icon-btn"
          title="Elimina vettura"
          onClick={() => window.confirm(`Eliminare la vettura ${v.num ?? ''} ${v.driver1}?`) && st.deleteVehicle(v.id)}
        >
          {Icon.trash}
        </button>
      </td>
    </tr>
  );
}

/** Elimina un gruppo: possibile solo se non ha vetture assegnate. */
function DeleteGroup({ code, label, pos, vehicles }: { code: string; label: string; pos: boolean; vehicles: number }) {
  const st = useStore.getState();
  const blocked = vehicles > 0;
  return (
    <button
      className="danger icon-btn"
      disabled={blocked}
      title={blocked ? `Non si può eliminare: ha ${vehicles} ${vehicles === 1 ? 'vettura assegnata' : 'vetture assegnate'}. Sposta o elimina prima le vetture.` : 'Elimina gruppo'}
      onClick={(e) => {
        e.stopPropagation();
        if (window.confirm(`Eliminare il gruppo ${label}?${pos ? ' La sua piazzola sparisce anche dalla mappa.' : ''}`)) st.deleteGroup(code);
      }}
    >
      {Icon.trash}
    </button>
  );
}
