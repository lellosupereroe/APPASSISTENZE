import './projections';
import './geotiffFix';
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

// Tema scelto l'ultima volta (prima del primo disegno, per evitare il lampo bianco).
document.documentElement.dataset.theme = localStorage.getItem('aa-tema') === 'dark' ? 'dark' : 'light';
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Solo in sviluppo: accesso per i test automatici.
if (import.meta.env.DEV) {
  void Promise.all([import('./store'), import('./mapApi')]).then(([s, m]) => {
    (window as unknown as Record<string, unknown>).__app = { useStore: s.useStore, mapApi: m.mapApi };
  });
}
