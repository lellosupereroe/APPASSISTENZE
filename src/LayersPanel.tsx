import { useState } from 'react';
import { useStore } from './store';
import { layersOf, LAYER_GROUPS, LAYER_ZONE_LABELS, LAYER_ZONES, noteLayerId } from './layers';
import type { Layer, LayerRules } from './types';

/** Livelli che contengono oggetti fissi (piazzole, zone): non ci si disegna dentro. */
export const OBJECT_LAYERS = [LAYER_GROUPS, LAYER_ZONES, LAYER_ZONE_LABELS];

const RULES: [keyof LayerRules, string][] = [
  ['overview', 'Complessivo'],
  ['areas', 'Tavole delle aree'],
  ['dim', 'Versione Dimensioni'],
  ['num', 'Versione Numeri'],
];

/** Pannello Livelli: visibilità sulla mappa, blocco, livello dei nuovi disegni, regole per le tavole. */
export default function LayersPanel() {
  const project = useStore((s) => s.project);
  const active = useStore((s) => s.activeLayer);
  const st = useStore.getState();
  const layers = layersOf(project);
  const [open, setOpen] = useState<string | null>(null);
  const count = (l: Layer) => {
    if (l.id === LAYER_GROUPS) return project.groups.filter((g) => g.pos).length;
    if (l.id === LAYER_ZONES || l.id === LAYER_ZONE_LABELS) return project.zones.length;
    return (project.notes ?? []).filter((n) => noteLayerId(n, layers) === l.id).length;
  };
  const drawable = layers.filter((l) => !OBJECT_LAYERS.includes(l.id));

  return (
    <details
      className="layers-panel"
      open={localStorage.getItem('aa-livelli-chiusi') !== '1'}
      onToggle={(e) => localStorage.setItem('aa-livelli-chiusi', (e.target as HTMLDetailsElement).open ? '0' : '1')}
    >
      <summary>Livelli</summary>
      <label className="active-layer">
        Nuovi disegni nel livello
        <select value={active ?? ''} onChange={(e) => st.setActiveLayer(e.target.value || null)}>
          <option value="">automatico (secondo il tipo)</option>
          {drawable.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <ul className="layer-list">
        {layers.map((l, i) => (
          <li key={l.id} className={`${l.visible ? '' : 'off'} ${active === l.id ? 'active' : ''}`}>
            <div className="layer-row">
              <button className="icon" title={l.visible ? 'Nascondi sulla mappa (le tavole seguono le loro regole)' : 'Mostra sulla mappa'} onClick={() => st.updateLayer(l.id, { visible: !l.visible })}>
                {l.visible ? '👁' : '◌'}
              </button>
              <button className={`icon ${l.locked ? 'on' : 'unlocked'}`} title={l.locked ? 'Sblocca' : 'Blocca: si vede ma non si seleziona né si sposta'} onClick={() => st.updateLayer(l.id, { locked: !l.locked })}>
                {l.locked ? '🔒' : '🔓'}
              </button>
              <span className="layer-name" onClick={() => setOpen(open === l.id ? null : l.id)} title="Clic per le impostazioni del livello">
                {l.name} <span className="muted">({count(l)})</span>
              </span>
              <button className="icon" title="Impostazioni" onClick={() => setOpen(open === l.id ? null : l.id)}>
                {open === l.id ? '▴' : '▾'}
              </button>
            </div>
            {open === l.id && (
              <div className="layer-edit">
                <input value={l.name} onChange={(e) => st.updateLayer(l.id, { name: e.target.value })} />
                <div className="muted">Compare, se la tavola non decide diversamente, in:</div>
                <div className="layer-rules">
                  {RULES.map(([key, label]) => (
                    <label key={key} className="check-row">
                      <input type="checkbox" checked={l.rules[key]} onChange={(e) => st.updateLayer(l.id, { rules: { ...l.rules, [key]: e.target.checked } })} /> {label}
                    </label>
                  ))}
                </div>
                <div className="buttons">
                  <button className="small" disabled={i === 0} onClick={() => st.moveLayer(l.id, -1)} title="Sposta su nell'elenco">
                    ↑
                  </button>
                  <button className="small" disabled={i === layers.length - 1} onClick={() => st.moveLayer(l.id, 1)} title="Sposta giù nell'elenco">
                    ↓
                  </button>
                  {!l.system && (
                    <button
                      className="small danger"
                      onClick={() => window.confirm(`Eliminare il livello “${l.name}”? I suoi disegni tornano nel livello del loro tipo.`) && st.deleteLayer(l.id)}
                    >
                      Elimina livello
                    </button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <button className="small" onClick={() => setOpen(st.addLayer(`Livello ${layers.length - DEFAULT_COUNT + 1}`))}>
        + Nuovo livello
      </button>
    </details>
  );
}

const DEFAULT_COUNT = 8;
