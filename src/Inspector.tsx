import { defaultNoteMm, noteTextMm, textMmOf } from './textSize';
import { dimLength, dimText } from './noteStyles';
import { formatDim } from './geom';
import { useStore, groupNumbers, NOTE_NAMES } from './store';
import { formatM, polygonArea } from './geom';
import { placeGroup, zoomToGroup } from './actions';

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
      <aside className="inspector">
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
          onClick={() => window.confirm(`Eliminare il gruppo ${g.displayCode}? Le vetture restano, senza gruppo.`) && st.deleteGroup(g.code)}
        >
          Elimina gruppo
        </button>
      </aside>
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
      <aside className="inspector">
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
        <label className="check-row">
          <input type="checkbox" checked={!!n.overviewOnly} onChange={(e) => up({ overviewOnly: e.target.checked })} /> Solo nella tavola complessiva
        </label>
        <p className="muted">
          Trascinalo per spostarlo; trascina i punti bianchi per modificarne la forma. <kbd>Canc</kbd> lo elimina.
        </p>
        <button className="danger small" onClick={() => st.deleteNote(n.id)}>
          Elimina
        </button>
      </aside>
    );
  }

  if (selection?.kind === 'zone') {
    const z = project.zones.find((x) => x.id === selection.id);
    if (!z) return null;
    return (
      <aside className="inspector">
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
      </aside>
    );
  }

  return (
    <aside className="inspector">
      <h3>Come si usa</h3>
      <ol className="help">
        <li>Carica la foto aerea (GeoTIFF).</li>
        <li>Disegna le zone: clic sui vertici, doppio clic per chiudere.</li>
        <li>Importa l'Excel delle assistenze (oppure carica l'esempio).</li>
        <li>In “Vetture” inserisci le iscrizioni e scrivi chi fa assistenza: le vetture con la stessa assistenza finiscono nello stesso gruppo.</li>
        <li>In “Gruppi per assistenza” premi “Posiziona”, poi trascina la piazzola.</li>
        <li>Con il Magnete acceso, avvicinando una piazzola a un'altra gli spigoli si attaccano e si allinea l'angolo (tieni <kbd>Alt</kbd> per staccarla).</li>
        <li>Con “Disegna…” aggiungi frecce, strade, etichette e simboli.</li>
        <li>Stampa le tavole in versione Dimensioni o Numeri.</li>
      </ol>
      <h4>Tasti con piazzola selezionata</h4>
      <ul className="help">
        <li>
          <kbd>Q</kbd> / <kbd>E</kbd> ruota di 5° (con <kbd>Shift</kbd> 1°)
        </li>
        <li>
          Frecce: sposta di 0,10 m (con <kbd>Shift</kbd> 1 m)
        </li>
        <li>
          <kbd>Canc</kbd> toglie dalla mappa
        </li>
        <li>
          <kbd>Esc</kbd> deseleziona
        </li>
      </ul>
    </aside>
  );
}
