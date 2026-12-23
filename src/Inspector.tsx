import { defaultNoteMm, noteTextMm, textMmOf } from './textSize';
import { dimLength, dimText } from './noteStyles';
import { formatDim } from './geom';
import { useStore, groupNumbers, NOTE_NAMES } from './store';
import { formatM, polygonArea } from './geom';
import { placeGroup, zoomToGroup } from './actions';
import { KIND_LAYER, layersOf, noteLayerId, noteSheets } from './layers';
import { OBJECT_LAYERS } from './LayersPanel';
import type { Note } from './types';

const toNum = (s: string) => parseFloat(s.replace(',', '.'));

/** Pannello laterale con le proprietà dell'elemento selezionato. */
export default function Inspector() {
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const st = useStore.getState();

  if (selection?.kind === 'group') {
    const g = project.groups.find((x) => x.code === selection.code);
    if (!g) return null;
    const vehicles = project.vehicles.filter((v) => v.groupCode === g.code);
    const rotate = (d: number) => g.pos && st.placeGroup(g.code, { ...g.pos, rot: ((g.pos.rot + d) % 360 + 360) % 360 });
    return (
      <section className="inspector">
        <h3>
          {g.kind === 'jolly' ? 'Jolly' : 'Gruppo'} {g.displayCode} {g.label && <small>{g.label}</small>}
        </h3>
        <label>
          Team
          <input value={g.team} onChange={(e) => st.updateGroup(g.code, { team: e.target.value })} />
        </label>
        <div className="row">
          <label>
            Lunghezza (m)
            <input type="number" step="0.5" value={g.length} onChange={(e) => toNum(e.target.value) > 0 && st.updateGroup(g.code, { length: toNum(e.target.value) })} />
          </label>
          <label>
            Profondità (m)
            <input type="number" step="0.5" value={g.width} onChange={(e) => toNum(e.target.value) > 0 && st.updateGroup(g.code, { width: toNum(e.target.value) })} />
          </label>
        </div>
        <p className="muted">
          {formatM(g.length * g.width)} m²
          {g.sizeVariants && <> · nelle iscrizioni: {g.sizeVariants.join(' / ')}</>}
        </p>
        {g.pos ? (
          <>
            <label>
              Rotazione (°)
              <input type="number" step="1" value={Math.round(g.pos.rot * 10) / 10} onChange={(e) => g.pos && Number.isFinite(toNum(e.target.value)) && st.placeGroup(g.code, { ...g.pos, rot: toNum(e.target.value) })} />
            </label>
            <div className="buttons">
              <button onClick={() => rotate(-5)}>↻ 5°</button>
              <button onClick={() => rotate(5)}>↺ 5°</button>
              <button onClick={() => rotate(90)}>↺ 90°</button>
              <button onClick={() => zoomToGroup(g)}>Vai</button>
              <button className="danger" onClick={() => st.placeGroup(g.code, undefined)}>
                Togli dalla mappa
              </button>
            </div>
          </>
        ) : (
          <button className="primary" onClick={() => placeGroup(g)}>
            Posiziona sulla mappa
          </button>
        )}
        <h4>Vetture ({groupNumbers(g, project.vehicles).join(' ') || 'nessuna'})</h4>
        <ul className="vlist">
          {vehicles.map((v) => (
            <li key={v.id} className={v.status === 'ritirato' ? 'ritirato' : ''}>
              <b>{v.num ?? '–'}</b> {v.driver1}
              {v.driver2 && ` / ${v.driver2}`}
              <span className="muted">
                {' '}
                {v.make} {v.model} {v.size && `· chiede ${v.size}`}
              </span>
              {v.note && <div className="note">{v.note}</div>}
            </li>
          ))}
        </ul>
        <label>
          Note sul gruppo
          <textarea rows={3} value={g.note} onChange={(e) => st.updateGroup(g.code, { note: e.target.value })} />
        </label>
        <button
          className="danger small"
          disabled={vehicles.length > 0}
          title={vehicles.length > 0 ? 'Si può eliminare solo un gruppo senza vetture: sposta o elimina prima le vetture.' : ''}
          onClick={() => window.confirm(`Eliminare il gruppo ${g.displayCode}? La piazzola sparisce anche dalla mappa.`) && st.deleteGroup(g.code)}
        >
          Elimina gruppo
        </button>
        {vehicles.length > 0 && <p className="note">Si può eliminare solo quando non ha più vetture.</p>}
      </section>
    );
  }

  if (selection?.kind === 'note') {
    const n = (project.notes ?? []).find((x) => x.id === selection.id);
    if (!n) return null;
    const up = (patch: Parameters<typeof st.updateNote>[1]) => st.updateNote(n.id, patch);
    const isDim = n.kind === 'dim';
    const hasText = n.kind === 'label' || n.kind === 'callout' || n.kind === 'co' || isDim;
    const mm = textMmOf(project.sheet);
    const sizeLabel = n.kind === 'road' ? 'Larghezza (m)' : n.kind === 'arrow' ? 'Spessore' : 'Dimensione testo';
    return (
      <section className="inspector">
        <h3>{NOTE_NAMES[n.kind]}</h3>
        {isDim && (
          <>
            <p className="dim-value">
              Misura: <b>{formatDim(Math.round(dimLength(n) * 100) / 100)} m</b>
            </p>
            <label>
              Testo (vuoto = la misura)
              <input value={n.text} placeholder={dimText({ ...n, text: '' })} onChange={(e) => up({ text: e.target.value })} />
            </label>
            <label>
              Distanza della linea dai punti (m)
              <input type="number" step={0.5} value={n.offset ?? 0} onChange={(e) => Number.isFinite(parseFloat(e.target.value)) && up({ offset: parseFloat(e.target.value) || undefined })} />
            </label>
            <button className="small" onClick={() => up({ offset: -(n.offset ?? 0) || undefined })} disabled={!n.offset}>
              ⇅ Sposta la linea dall'altro lato
            </button>
          </>
        )}
        {hasText && !isDim && (
          <label>
            Testo (Invio per andare a capo)
            <textarea rows={3} autoFocus value={n.text} onChange={(e) => up({ text: e.target.value })} />
          </label>
        )}
        <div className="row">
          {n.kind !== 'label' && (
            <label>
              Colore
              <input type="color" value={n.color} onChange={(e) => up({ color: e.target.value })} />
            </label>
          )}
          {hasText ? (
            <label>
              Altezza testo (mm)
              <input
                type="number"
                step={0.5}
                min={0.5}
                value={noteTextMm(n, mm)}
                onChange={(e) => parseFloat(e.target.value) > 0 && up({ textMm: parseFloat(e.target.value) })}
              />
            </label>
          ) : (
            <label>
              {sizeLabel}
              <input type="number" step={n.kind === 'arrow' ? 0.5 : 1} min={0.5} value={n.size} onChange={(e) => parseFloat(e.target.value) > 0 && up({ size: parseFloat(e.target.value) })} />
            </label>
          )}
        </div>
        {hasText && n.textMm !== undefined && (
          <button className="small" onClick={() => up({ textMm: undefined })}>
            Usa l'altezza predefinita ({defaultNoteMm(n, mm)} mm)
          </button>
        )}
        {(n.kind === 'arrow' || n.kind === 'road') && (
          <label className="check-row">
            <input type="checkbox" checked={!!n.smooth} onChange={(e) => up({ smooth: e.target.checked })} /> Linea curva (passa morbida per i punti)
          </label>
        )}
        <NoteLayerAndSheets n={n} up={up} />
        <p className="muted">
          Trascinalo per spostarlo; trascina i punti bianchi per modificarne la forma. <kbd>Canc</kbd> lo elimina.
        </p>
        <button className="danger small" onClick={() => st.deleteNote(n.id)}>
          Elimina
        </button>
      </section>
    );
  }

  if (selection?.kind === 'zone') {
    const z = project.zones.find((x) => x.id === selection.id);
    if (!z) return null;
    return (
      <section className="inspector">
        <h3>Zona</h3>
        <div className="row">
          <label style={{ flex: '0 0 70px' }}>
            Lettera
            <input value={z.letter ?? ''} maxLength={3} onChange={(e) => st.updateZone(z.id, { letter: e.target.value.toUpperCase() })} />
          </label>
          <label>
            Nome
            <input value={z.name} onChange={(e) => st.updateZone(z.id, { name: e.target.value.toUpperCase() })} />
          </label>
        </div>
        <p className="muted">Nel complessivo l'etichetta “AREA {z.letter || '?'}” si trascina con il mouse.</p>
        {z.labelPos && (
          <button className="small" onClick={() => st.updateZone(z.id, { labelPos: undefined })}>
            Riporta l'etichetta sopra la zona
          </button>
        )}
        <label>
          Colore
          <input type="color" value={z.color} onChange={(e) => st.updateZone(z.id, { color: e.target.value })} />
        </label>
        <p className="muted">Superficie: {formatM(polygonArea(z.coords))} m²</p>
        <p className="muted">Trascina i vertici bianchi per modificare il contorno.</p>
        <button className="danger small" onClick={() => window.confirm(`Eliminare la zona ${z.name}?`) && st.deleteZone(z.id)}>
          Elimina zona
        </button>
      </section>
    );
  }

  return (
    <section className="inspector">
      <p className="muted">Clic su una piazzola, una zona o un disegno per vederne e cambiarne le proprietà qui.</p>
      <details className="keys">
        <summary>Tasti utili</summary>
        <ul className="help">
          <li>
            <kbd>Q</kbd> / <kbd>E</kbd> ruota la piazzola di 5° (con <kbd>Shift</kbd> 1°)
          </li>
          <li>Frecce: sposta la piazzola di 0,10 m (con <kbd>Shift</kbd> 1 m)</li>
          <li>
            <kbd>Canc</kbd> toglie dalla mappa / elimina il disegno
          </li>
          <li>
            <kbd>Esc</kbd> annulla il disegno o deseleziona
          </li>
          <li>
            <kbd>Alt</kbd> mentre trascini o disegni: niente aggancio
          </li>
        </ul>
      </details>
    </section>
  );
}

/** Livello del disegno ed eccezione per tavola ("solo in…" / "non in…"). */
function NoteLayerAndSheets({ n, up }: { n: Note; up: (patch: Partial<Note>) => void }) {
  const project = useStore((s) => s.project);
  const layers = layersOf(project);
  const ex = noteSheets(n);
  const mode = ex?.mode ?? 'all';
  const sheets = [
    { key: 'all', name: 'Complessivo' },
    ...[...project.zones].sort((a, b) => (a.letter ?? '~').localeCompare(b.letter ?? '~')).map((z) => ({ key: z.id, name: z.letter ? `Area ${z.letter}` : z.name })),
  ];
  const setEx = (sheetsEx: Note['sheets']) => up({ sheets: sheetsEx, overviewOnly: undefined });
  return (
    <>
      <label>
        Livello
        <select value={noteLayerId(n, layers)} onChange={(e) => up({ layerId: e.target.value === KIND_LAYER[n.kind] ? undefined : e.target.value })}>
          {layers
            .filter((l) => !OBJECT_LAYERS.includes(l.id))
            .map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
        </select>
      </label>
      <div className="note-sheets">
        <label>
          Tavole
          <select
            value={mode}
            onChange={(e) => {
              const m = e.target.value;
              if (m === 'all') setEx(undefined);
              else setEx({ mode: m as 'only' | 'except', keys: ex?.keys ?? ['all'] });
            }}
          >
            <option value="all">come il suo livello</option>
            <option value="only">solo in queste tavole…</option>
            <option value="except">in tutte tranne queste…</option>
          </select>
        </label>
        {ex && (
          <div className="sheet-checks">
            {sheets.map((s) => (
              <label key={s.key} className="check-row">
                <input
                  type="checkbox"
                  checked={ex.keys.includes(s.key)}
                  onChange={(e) => setEx({ mode: ex.mode, keys: e.target.checked ? [...ex.keys, s.key] : ex.keys.filter((k) => k !== s.key) })}
                />
                {s.name}
              </label>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
