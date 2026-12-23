import { useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react';
import { useStore, groupNumbers, newId, nextGroupCode } from './store';
import { placeGroup, showOnMap, zoomToGroup } from './actions';
import { findProblems, formatM, polygonArea, sameName } from './geom';
import { checkVehicles, type Issue } from './checks';
import { useTableView, matchText, type Col } from './tableView';
import { groupColor, darker, PALETTE } from './groupColors';
import { exportListExcel, printList, type ListData } from './listExport';
import { Icon } from './icons';
import type { ColumnSetting, Group, TableId, Vehicle, VehicleStatus } from './types';
import { columnSettings, filledCount, newColumnId, removedColumns, resolveColumns, type ResolvedColumn } from './columns';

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

  const vColumns = useMemo(() => resolveColumns(project, 'vetture'), [project.columns]);
  const gColumns = useMemo(() => resolveColumns(project, 'gruppi'), [project.columns]);
  const [colsOpen, setColsOpen] = useState(false);
  const [dragCol, setDragCol] = useState<string | null>(null);

  /** Intestazione configurabile: stampantina (esce nella lista sì/no) e trascinamento per cambiare ordine. */
  const headOf = (t: TableId, c: ResolvedColumn) => ({
    headClass: `${c.def?.auto ? 'col-auto' : ''} ${dragCol === c.id ? 'col-drag' : ''}`,
    noExport: !c.print,
    title: `${c.def?.hint ? `${c.label}: ${c.def.hint}.\n` : ''}Clic per ordinare · trascina per spostare la colonna`,
    headExtra: (
      <button
        className={`print-toggle ${c.print ? 'on' : ''}`}
        title={c.print ? 'Esce nelle liste stampate/esportate: clic per toglierla' : 'Non esce nelle liste stampate/esportate: clic per metterla'}
        onClick={(e) => {
          e.stopPropagation();
          const p = useStore.getState().project;
          st.setColumns(t, columnSettings(p, t).map((x) => (x.id === c.id ? { ...x, print: !c.print } : x)));
        }}
      >
        {c.print ? Icon.printSm : Icon.noPrint}
      </button>
    ),
    thProps: {
      draggable: true,
      onDragStart: (e: DragEvent) => {
        e.dataTransfer.setData('text/x-aa-col', `${t}|${c.id}`);
        e.dataTransfer.effectAllowed = 'move';
        setDragCol(c.id);
      },
      onDragEnd: () => setDragCol(null),
      onDragOver: (e: DragEvent) => {
        if (e.dataTransfer.types.includes('text/x-aa-col')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
        }
      },
      onDrop: (e: DragEvent) => {
        const [tt, id] = e.dataTransfer.getData('text/x-aa-col').split('|');
        setDragCol(null);
        if (tt !== t || !id || id === c.id) return;
        e.preventDefault();
        // Va al posto della colonna su cui la si lascia (prima se arriva da destra, dopo se da sinistra).
        st.setColumns(t, moveColumn(columnSettings(useStore.getState().project, t), id, c.id));
      },
    },
  });

  const vehicleCols = useMemo<Col<Vehicle>[]>(() => {
    const groupOf = (v: Vehicle) => project.groups.find((g) => g.code === v.groupCode);
    const byId: Record<string, Omit<Col<Vehicle>, 'key' | 'label'>> = {
      num: { value: (v) => v.num },
      team: { value: (v) => v.team },
      priority: {
        value: (v) => v.priority,
        options: [
          { value: 'M', label: 'M' },
          { value: 'S', label: 'S' },
          { value: 'GM', label: 'GM' },
          { value: '=', label: '(vuota)' },
        ],
        test: (v, f) => (f === '=' ? !v.priority : v.priority === f),
      },
      car: { value: (v) => `${v.make} ${v.model}`.trim() },
      group: {
        value: (v) => groupOf(v)?.displayCode ?? v.groupCode,
        test: (v, f) => matchText(`${groupOf(v)?.displayCode ?? v.groupCode} ${groupOf(v)?.label ?? groupOf(v)?.team ?? ''}`.trim(), f),
      },
      area: { value: (v) => v.area, options: areaOptions, test: (v, f) => areaTest(v.area, f) },
      status: {
        value: (v) => v.status,
        options: [
          { value: 'attivo', label: 'attivo' },
          { value: 'da verificare', label: 'da verificare' },
          { value: 'ritirato', label: 'ritirato' },
        ],
        test: (v, f) => v.status === f,
      },
    };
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
      ...vColumns.map(
        (c): Col<Vehicle> => ({
          key: c.id,
          label: c.label,
          ...(byId[c.id] ?? { value: c.custom ? (v: Vehicle) => v.extra?.[c.id] ?? '' : (v: Vehicle) => v[c.id as keyof Vehicle] as string }),
          ...headOf('vetture', c),
        }),
      ),
      { key: 'actions', label: <ColumnsButton open={colsOpen} onClick={() => setColsOpen(!colsOpen)} />, value: () => null, noFilter: true, noExport: true, title: 'Colonne: aggiungi, elimina, rinomina' },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issues, vColumns, project.groups, areaOptions, dragCol, colsOpen]);

  const groupCols = useMemo<Col<Group>[]>(() => {
    const nums = (g: Group) => groupNumbers(g, project.vehicles);
    const byId: Record<string, Omit<Col<Group>, 'key' | 'label'>> = {
      code: { value: (g) => g.displayCode },
      team: { value: (g) => (g.kind === 'jolly' ? 'jolly' : (g.label ?? g.team)) },
      length: { value: (g) => g.length },
      width: { value: (g) => g.width },
      m2: { value: (g) => g.length * g.width },
      area: { value: (g) => g.area, options: areaOptions, test: (g, f) => areaTest(g.area, f) },
      nums: {
        // Ordina per il numero più basso del gruppo.
        value: (g) => {
          const n = nums(g).map((x) => parseInt(x, 10)).filter(Number.isFinite);
          return n.length ? Math.min(...n) : null;
        },
        test: (g, f) => nums(g).some((n) => matchText(n, f)) || matchText(nums(g).join(' '), f),
        text: (g) => nums(g).join(' '),
      },
      warn: {
        value: (g) => groupWarnings.get(g.code),
        options: [
          { value: '!', label: 'con avvisi' },
          { value: '=', label: 'senza avvisi' },
        ],
      },
      note: { value: (g) => g.note },
      placed: {
        value: (g) => (g.pos ? 'posizionato' : 'da posizionare'),
        options: [
          { value: 'da posizionare', label: 'da posizionare' },
          { value: '=posizionato', label: 'posizionati' },
        ],
      },
    };
    return [
      ...gColumns.map(
        (c): Col<Group> => ({
          key: c.id,
          label: c.label,
          ...(byId[c.id] ?? { value: (g: Group) => g.extra?.[c.id] ?? '' }),
          ...headOf('gruppi', c),
        }),
      ),
      { key: 'actions', label: <ColumnsButton open={colsOpen} onClick={() => setColsOpen(!colsOpen)} />, value: () => null, noFilter: true, noExport: true, title: 'Colonne: aggiungi, elimina, rinomina' },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.vehicles, gColumns, areaOptions, groupWarnings, dragCol, colsOpen]);

  const vehicleRows = useMemo(
    () => project.vehicles.filter((v) => matches(filter, v.num, v.team, v.driver1, v.driver2, v.groupCode, v.area, v.note, v.scuderia, v.noleggiatore, ...Object.values(v.extra ?? {}))),
    [project.vehicles, filter],
  );
  const groupRows = useMemo(
    () =>
      project.groups
        .filter((g) => !onlyTodo || !g.pos)
        .filter((g) => matches(filter, g.displayCode, g.team, g.area, g.label, g.note, groupNumbers(g, project.vehicles).join(' '), ...Object.values(g.extra ?? {}))),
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
      {colsOpen && tab !== 'zone' && <ColumnsPanel table={tab} onClose={() => setColsOpen(false)} />}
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
                    {gColumns.map((c) => (
                      <GroupCell key={c.id} col={c} g={g} colors={colors} color={colorOfGroup(g)} teamNames={teamNames} areaNames={areaNames} warning={groupWarnings.get(g.code)} />
                    ))}
                    <td className="actions">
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
                <VehicleRow key={v.id} v={v} cols={vColumns} groups={project.groups} areaNames={areaNames} issues={issues.get(v.id)} style={rowColor(colorOfVehicle(v))} />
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

function VehicleRow({ v, cols, groups, areaNames, issues, style }: { v: Vehicle; cols: ResolvedColumn[]; groups: Group[]; areaNames: string[]; issues?: Issue[]; style?: CSSProperties }) {
  const st = useStore.getState();
  const up = (patch: Partial<Vehicle>) => st.updateVehicle(v.id, patch);
  // Cella evidenziata (rosso errore, giallo avviso) con la spiegazione al passaggio del mouse.
  const cell = (field: keyof Vehicle) => {
    const l = issues?.filter((i) => i.field === field);
    if (!l?.length) return {};
    return { className: l.some((i) => i.level === 'err') ? 'cell-err' : 'cell-warn', title: l.map((i) => i.msg).join('\n') };
  };
  const hasErr = issues?.some((i) => i.level === 'err');
  const group = groups.find((g) => g.code === v.groupCode);
  const render = (c: ResolvedColumn) => {
    if (c.custom)
      return (
        <td key={c.id}>
          <input value={v.extra?.[c.id] ?? ''} onChange={(e) => up({ extra: { ...v.extra, [c.id]: e.target.value } })} />
        </td>
      );
    switch (c.id) {
      case 'num':
        return (
          <td key={c.id} {...cell('num')}>
            <input className="w-num" type="number" value={v.num ?? ''} onChange={(e) => up({ num: e.target.value === '' ? null : parseInt(e.target.value, 10) })} />
          </td>
        );
      case 'team':
        return (
          <td key={c.id} {...cell('team')}>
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
        );
      case 'priority':
        return (
          <td key={c.id}>
            <select className="w-prio" value={v.priority} onChange={(e) => up({ priority: e.target.value as Vehicle['priority'] })}>
              <option value="">–</option>
              <option value="M">M</option>
              <option value="S">S</option>
              <option value="GM">GM</option>
            </select>
          </td>
        );
      case 'car':
        return (
          <td key={c.id}>
            <input value={`${v.make}${v.make && v.model ? ' ' : ''}${v.model}`} onChange={(e) => up({ make: e.target.value, model: '' })} />
          </td>
        );
      case 'size':
        return (
          <td key={c.id} {...cell('size')}>
            <input className="w-size" value={v.size} onChange={(e) => up({ size: e.target.value })} />
          </td>
        );
      case 'group':
        return (
          <td key={c.id} {...cell('groupCode')} className={`auto ${cell('groupCode').className ?? ''}`}>
            <Locked
              text={group ? group.displayCode : v.groupCode || '—'}
              hint="Il gruppo si assegna da solo dall'Assistenza. Cambialo a mano solo per gommisti o jolly."
              edit={(done) => (
                <select
                  autoFocus
                  value={v.groupCode}
                  onBlur={done}
                  onChange={(e) => {
                    up({ groupCode: e.target.value, area: groups.find((g) => g.code === e.target.value)?.area ?? v.area });
                    done();
                  }}
                >
                  <option value="">—</option>
                  {groups.map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.displayCode}
                      {g.kind === 'jolly' ? ' jolly' : g.label ? ` ${g.label}` : g.team ? ` ${g.team}` : ''}
                    </option>
                  ))}
                </select>
              )}
            />
          </td>
        );
      case 'area':
        return (
          <td key={c.id} {...cell('area')} className={`auto ${cell('area').className ?? ''}`}>
            <AreaText value={v.area} options={areaNames} />
          </td>
        );
      case 'status':
        return (
          <td key={c.id}>
            <select value={v.status} onChange={(e) => up({ status: e.target.value as VehicleStatus })}>
              <option value="attivo">attivo</option>
              <option value="da verificare">da verificare</option>
              <option value="ritirato">ritirato</option>
            </select>
          </td>
        );
      case 'note':
        return (
          <td key={c.id}>
            <input className="w-note" value={v.note} onChange={(e) => up({ note: e.target.value })} title={v.note} />
          </td>
        );
      default: {
        const k = c.id as 'driver1' | 'driver2' | 'noleggiatore' | 'scuderia' | 'referente' | 'tel';
        return (
          <td key={c.id} {...cell(k)}>
            <input value={v[k] ?? ''} onChange={(e) => up({ [k]: e.target.value })} />
          </td>
        );
      }
    }
  };
  return (
    <tr data-id={v.id} style={style} className={`${v.status === 'ritirato' ? 'ritirato' : v.status === 'da verificare' ? 'verificare' : ''} ${style ? 'tinted' : ''}`}>
      <td className="check-cell" title={issues?.map((i) => `• ${i.msg}`).join('\n')}>
        {issues ? <span className={hasErr ? 'mark-err' : 'mark-warn'}>{hasErr ? '!' : '?'}</span> : null}
      </td>
      {cols.map(render)}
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

/** Cella compilata dal programma: si legge; per cambiarla a mano serve un clic sulla matita. */
function Locked({ text, hint, edit }: { text: ReactNode; hint: string; edit: (done: () => void) => ReactNode }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <>{edit(() => setEditing(false))}</>;
  return (
    <span className="locked" title={hint}>
      <span className="locked-text">{text}</span>
      <button
        className="locked-edit"
        title="Cambia a mano"
        onClick={(e) => {
          e.stopPropagation();
          setEditing(true);
        }}
      >
        {Icon.pencil}
      </button>
    </span>
  );
}

/** Area (automatica): solo testo; un nome che non è una zona disegnata resta visibile ma segnalato. */
function AreaText({ value, options }: { value: string; options: string[] }) {
  if (!value) return <span className="muted">—</span>;
  const old = !options.some((o) => sameName(o, value));
  return (
    <span className={old ? 'old-area' : ''} title={old ? 'Zona non disegnata sulla mappa (nome vecchio o dall’Excel): posiziona il gruppo in una zona.' : 'Automatica: viene dalla posizione del gruppo sulla mappa'}>
      {value}
      {old ? ' ⚠' : ''}
    </span>
  );
}

function GroupCell({
  col: c,
  g,
  colors,
  color,
  teamNames,
  areaNames,
  warning,
}: {
  col: ResolvedColumn;
  g: Group;
  colors: boolean;
  color: string | null;
  teamNames: string[];
  areaNames: string[];
  warning?: string;
}) {
  const st = useStore.getState();
  const project = useStore((s) => s.project);
  if (c.custom)
    return (
      <td>
        <input value={g.extra?.[c.id] ?? ''} onClick={(e) => e.stopPropagation()} onChange={(e) => st.updateGroup(g.code, { extra: { ...g.extra, [c.id]: e.target.value } })} />
      </td>
    );
  switch (c.id) {
    case 'code':
      return (
        <td className="auto">
          <span className="code-cell">
            {colors && g.kind !== 'jolly' && (
              <label className="dot-pick" title="Cambia il colore del gruppo (Alt+clic: torna automatico)" onClick={(e) => e.altKey && (e.preventDefault(), st.updateGroup(g.code, { color: undefined }))}>
                <input type="color" value={color ?? '#ffffff'} onChange={(e) => st.updateGroup(g.code, { color: e.target.value })} />
              </label>
            )}
            <Locked
              text={g.displayCode}
              hint="Codice automatico (progressivo). Cambialo a mano solo se serve un nome diverso in tavola (es. “G”)."
              edit={(done) => (
                <input
                  className="w-code"
                  autoFocus
                  defaultValue={g.displayCode}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  onBlur={(e) => {
                    if (e.target.value.trim()) st.updateGroup(g.code, { displayCode: e.target.value.trim() });
                    done();
                  }}
                />
              )}
            />
          </span>
        </td>
      );
    case 'team':
      return (
        <td>
          {g.kind === 'jolly' ? (
            <span className="jolly-tag">jolly – riserva</span>
          ) : g.label ? (
            <input value={g.label} onClick={(e) => e.stopPropagation()} onChange={(e) => st.updateGroup(g.code, { label: e.target.value })} />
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
          )}
        </td>
      );
    case 'length':
    case 'width':
      return (
        <td>
          <input className="w-num" type="number" step="0.5" value={g[c.id]} onClick={(e) => e.stopPropagation()} onChange={(e) => num(e.target.value) > 0 && st.updateGroup(g.code, { [c.id]: num(e.target.value) })} />
        </td>
      );
    case 'm2':
      return <td className="right auto">{formatM(g.length * g.width)}</td>;
    case 'area':
      return (
        <td className="auto">
          <AreaText value={g.area} options={areaNames} />
        </td>
      );
    case 'nums':
      return <td className="auto">{groupNumbers(g, project.vehicles).join(' ')}</td>;
    case 'warn':
      return <td className="warn auto">{warning}</td>;
    case 'note':
      return (
        <td>
          <input className="w-note" value={g.note} title={g.note} onClick={(e) => e.stopPropagation()} onChange={(e) => st.updateGroup(g.code, { note: e.target.value })} />
        </td>
      );
    case 'placed':
      return (
        <td className="actions auto">
          {g.pos ? (
            <button onClick={(e) => (e.stopPropagation(), zoomToGroup(g))}>Vai</button>
          ) : (
            <button className="primary" onClick={(e) => (e.stopPropagation(), placeGroup(g))}>
              Posiziona
            </button>
          )}
        </td>
      );
    default:
      return <td />;
  }
}

/** Sposta la colonna `id` al posto di `target`. */
function moveColumn(list: ColumnSetting[], id: string, target: string): ColumnSetting[] {
  const from = list.findIndex((c) => c.id === id);
  const to = list.findIndex((c) => c.id === target);
  if (from < 0 || to < 0) return list;
  const out = [...list];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

function ColumnsButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      className={`cols-btn ${open ? 'on' : ''}`}
      title="Colonne: aggiungi, elimina, rinomina, sposta"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {Icon.columns}
    </button>
  );
}

/** Pannello delle colonne: ordine, nome, stampa, elimina, aggiungi. */
function ColumnsPanel({ table, onClose }: { table: TableId; onClose: () => void }) {
  const project = useStore((s) => s.project);
  const st = useStore.getState();
  const [name, setName] = useState('');
  const [drag, setDrag] = useState<string | null>(null);
  const list = resolveColumns(project, table);
  const removed = removedColumns(project, table);
  const save = (f: (l: ColumnSetting[]) => ColumnSetting[]) => st.setColumns(table, f(columnSettings(useStore.getState().project, table)));
  const patch = (id: string, p: Partial<ColumnSetting>) => save((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const move = (id: string, d: -1 | 1) =>
    save((l) => {
      const shown = l.filter((c) => !c.removed);
      const i = shown.findIndex((c) => c.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= shown.length) return l;
      return moveColumn(l, id, shown[j].id);
    });
  const add = () => {
    const label = name.trim();
    if (!label) return;
    save((l) => [...l, { id: newColumnId(), label }]);
    setName('');
  };
  const remove = (c: ResolvedColumn) => {
    const n = filledCount(project, table, c.id);
    const what = table === 'vetture' ? 'vetture' : 'gruppi';
    if (window.confirm(`Eliminare la colonna “${c.label}”?${n ? `\n\nSi cancella anche quello che c'è scritto dentro (${n} ${what}).` : ''}${c.custom ? '' : '\nLa colonna si potrà rimettere, ma vuota.'}`))
      st.removeColumn(table, c.id);
  };
  return (
    <div className="cols-panel" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="cols-head">
        <b>Colonne – {table === 'vetture' ? 'Vetture' : 'Gruppi'}</b>
        <span className="muted">
          Trascina per cambiare ordine. {Icon.printSm} = esce nelle liste stampate/esportate. Le colonne <span className="tag base">base</span> servono al programma e non si eliminano.
        </span>
        <button className="icon-btn" onClick={onClose} title="Chiudi">
          {Icon.close}
        </button>
      </div>
      <ul className="cols-list">
        {list.map((c, i) => (
          <li
            key={c.id}
            draggable
            className={drag === c.id ? 'dragging' : ''}
            onDragStart={(e) => (e.dataTransfer.setData('text/x-aa-col-panel', c.id), setDrag(c.id))}
            onDragEnd={() => setDrag(null)}
            onDragOver={(e) => e.dataTransfer.types.includes('text/x-aa-col-panel') && e.preventDefault()}
            onDrop={(e) => {
              const id = e.dataTransfer.getData('text/x-aa-col-panel');
              setDrag(null);
              if (id && id !== c.id) save((l) => moveColumn(l, id, c.id));
            }}
          >
            <span className="grip" title="Trascina">
              ⋮⋮
            </span>
            <input
              className="col-name"
              value={c.label}
              placeholder={c.def?.label}
              onChange={(e) => patch(c.id, { label: e.target.value || undefined })}
              title="Nome della colonna (puoi cambiarlo)"
            />
            {!c.custom && <span className={`tag ${c.def?.kind === 'base' ? 'base' : ''}`}>{c.def?.auto ? 'automatica' : c.def?.kind === 'base' ? 'base' : 'info'}</span>}
            {c.custom && <span className="tag">aggiunta</span>}
            <span className="spacer" />
            <button className="icon-btn" disabled={i === 0} onClick={() => move(c.id, -1)} title="Sposta a sinistra">
              ↑
            </button>
            <button className="icon-btn" disabled={i === list.length - 1} onClick={() => move(c.id, 1)} title="Sposta a destra">
              ↓
            </button>
            <button className={`print-toggle ${c.print ? 'on' : ''}`} onClick={() => patch(c.id, { print: !c.print })} title={c.print ? 'Esce nelle liste: clic per toglierla' : 'Non esce nelle liste: clic per metterla'}>
              {c.print ? Icon.printSm : Icon.noPrint}
            </button>
            <button className="danger icon-btn" disabled={c.def?.kind === 'base'} onClick={() => remove(c)} title={c.def?.kind === 'base' ? 'Colonna base: serve al programma, non si elimina' : 'Elimina la colonna e i suoi dati'}>
              {Icon.trash}
            </button>
          </li>
        ))}
      </ul>
      <div className="cols-add">
        <input placeholder="Nome della nuova colonna (es. Box, Arrivo, Pagato…)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="primary" disabled={!name.trim()} onClick={add}>
          {Icon.plus} Aggiungi colonna
        </button>
      </div>
      {removed.length > 0 && (
        <div className="cols-removed">
          <span className="muted">Rimetti:</span>
          {removed.map((d) => (
            <button key={d.id} onClick={() => patch(d.id, { removed: false })}>
              {Icon.plus} {d.label}
            </button>
          ))}
        </div>
      )}
    </div>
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
