import type { ReactNode } from 'react';
import type { MapMode } from './MapView';

const ico = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export const TOOLS: { mode: MapMode; label: string; icon: ReactNode; hint: string }[] = [
  { mode: 'select', label: 'Seleziona', icon: ico(<path d="M5 3l14 8-6 1.5L10 19z" />), hint: 'Clic per selezionare, trascina per spostare.' },
  {
    mode: 'draw-zone',
    label: 'Zona',
    icon: ico(<path d="M4 8l7-5 9 4-2 12-12 1z" strokeDasharray="4 2" />),
    hint: 'Clic sui vertici, doppio clic per chiudere.',
  },
  {
    mode: 'draw-arrow',
    label: 'Freccia',
    icon: ico(
      <>
        <circle cx="4" cy="18" r="1.8" fill="currentColor" />
        <path d="M4 18c4-1 6-10 10-11s4 0 6-1" />
        <path d="M16 3.5l4.5 2.5-3.5 3.6" />
      </>,
    ),
    hint: 'Clic sui punti del percorso, doppio clic sull’ultimo (la punta). La linea è curva: passa morbida per i punti.',
  },
  {
    mode: 'draw-road',
    label: 'Strada',
    icon: ico(<path d="M3 20C8 18 9 6 21 4" strokeWidth="5" stroke="#9aa5b1" />),
    hint: 'Clic sui punti, doppio clic per finire. Curva morbida; la larghezza in metri si cambia dopo.',
  },
  { mode: 'draw-label', label: 'Etichetta', icon: ico(<path d="M5 6h14M12 6v13" />), hint: 'Clic dove metterla, poi scrivi il testo qui sotto.' },
  {
    mode: 'draw-callout',
    label: 'Etichetta con freccia',
    icon: ico(
      <>
        <rect x="3" y="3" width="14" height="9" rx="1.5" />
        <path d="M9 12l9 9" />
      </>,
    ),
    hint: 'Primo clic dove va il riquadro, secondo clic dove punta.',
  },
  {
    mode: 'draw-co',
    label: 'Controllo orario',
    icon: ico(
      <>
        <circle cx="12" cy="13" r="7" />
        <path d="M12 13V9.5M10 3h4" />
      </>,
    ),
    hint: 'Clic dove metterlo.',
  },
  {
    mode: 'draw-dim',
    label: 'Quota',
    icon: ico(<path d="M3 12h18M3 8v8M21 8v8M6 9.5L3 12l3 2.5M18 9.5l3 2.5-3 2.5" />),
    hint: 'Clic sul primo punto e sul secondo. Si aggancia ad angoli e lati di piazzole e zone.',
  },
];

/** Barra degli strumenti di disegno, sospesa sul lato sinistro della mappa. */
export default function DrawTools({ mode, onMode }: { mode: MapMode; onMode: (m: MapMode) => void }) {
  const active = TOOLS.find((t) => t.mode === mode);
  return (
    <>
      <nav className="tool-rail" aria-label="Strumenti di disegno">
        <button className={mode === 'select' ? 'tool active' : 'tool'} title="Seleziona: clic su piazzole, zone e disegni (Esc)" data-label="Seleziona" onClick={() => onMode('select')}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
            <path d="M5 3l14 8-6 1.5L10 19 5 3Z" />
          </svg>
        </button>
        <span className="rail-sep" />
        {TOOLS.filter((t) => t.mode !== 'select').map((t) => (
          <button
            key={t.mode}
            className={mode === t.mode ? 'tool active' : 'tool'}
            title={`${t.label}: ${t.hint}`}
            data-label={t.label}
            onClick={() => onMode(mode === t.mode ? 'select' : t.mode)}
          >
            {t.icon}
          </button>
        ))}
      </nav>
      {mode !== 'select' && active && (
        <div className="tool-hint">
          <b>{active.label}</b> · {active.hint} <span className="muted">Esc per annullare, Alt per non agganciare.</span>
        </div>
      )}
    </>
  );
}
