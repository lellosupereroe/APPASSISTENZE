import { create } from 'zustand';
import { useStore } from './store';
import { merge3 } from './merge';
import type { Project } from './types';

/** Funzioni del PC, presenti solo nell'app installata (vedi desktop/preload.js). */
interface DesktopApi {
  isDesktop: true;
  who: () => Promise<{ user: string; host: string }>;
  checkUpdates: () => Promise<void>;
  /** Salva la pagina di stampa come PDF (vettoriale); restituisce il file o null se annullato. */
  savePdf: (name: string) => Promise<string | null>;
  /** Salva un documento HTML (es. una lista) come PDF; restituisce il file o null se annullato. */
  savePdfHtml: (html: string, name: string) => Promise<string | null>;
  version: () => Promise<string>;
  openDialog: () => Promise<string | null>;
  saveDialog: (name: string) => Promise<string | null>;
  read: (file: string) => Promise<{ text: string; mtime: number; size: number }>;
  write: (file: string, text: string) => Promise<{ mtime: number; size: number }>;
  stat: (file: string) => Promise<{ mtime: number; size: number } | null>;
  conflictCopies: (file: string, since: number) => Promise<string[]>;
  archiveCopy: (file: string, copy: string) => Promise<void>;
  heartbeat: (file: string, id: string, name: string, leaving?: boolean) => Promise<string[]>;
}

export const desktop: DesktopApi | undefined = (window as unknown as { desktop?: DesktopApi }).desktop;

export type SharedStatus = 'off' | 'ok' | 'syncing' | 'error';

interface SharedState {
  path: string | null;
  status: SharedStatus;
  /** Ora dell'ultimo allineamento riuscito. */
  lastSync: number | null;
  /** Altri PC con il progetto aperto. */
  others: string[];
  error: string;
}

export const useShared = create<SharedState>(() => ({ path: null, status: 'off', lastSync: null, others: [], error: '' }));

const LS_PATH = 'aa-condiviso';
const LS_BASE = 'aa-condiviso-base';
const POLL_MS = 2500;
/** Si aspetta che si smetta di scrivere prima di salvare. */
const QUIET_MS = 800;
const HEARTBEAT_MS = 15000;
const COPIES_MS = 20000;

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p;

let base: Project | null = null;
let lastMtime = 0;
let timer: number | undefined;
let busy = false;
let lastLocalChange = 0;
let lastHeartbeat = 0;
let lastCopies = 0;
let openedAt = 0;
let me = 'PC';
/** Identità di questa installazione (per l'elenco di chi ha aperto il progetto). */
const myId = (() => {
  let id = localStorage.getItem('aa-id');
  if (!id) localStorage.setItem('aa-id', (id = Math.random().toString(36).slice(2, 10)));
  return id;
})();
let notify: (msg: string) => void = () => {};
let unsubscribe: (() => void) | null = null;

function parse(text: string): Project {
  const p = JSON.parse(text) as Project;
  if (p.version !== 1 || !Array.isArray(p.groups)) throw new Error('il file non è un progetto di AppAssistenze');
  return p;
}

function saveBase(p: Project) {
  base = p;
  try {
    localStorage.setItem(LS_BASE, JSON.stringify(p));
  } catch {
    /* memoria piena: alla riapertura si userà il file */
  }
}

/** Mette nel progetto i dati uniti, tenendo conto di quello che si è scritto nel frattempo. */
function applyMerged(snapshot: Project, merged: Project) {
  const cur = useStore.getState().project;
  const final = cur === snapshot ? merged : merge3(snapshot, cur, merged).value;
  if (!same(final, cur)) useStore.getState().applyRemote(final);
}

function reportConflicts(list: string[]) {
  if (!list.length) return;
  const shown = list.slice(0, 4).join('; ');
  notify(`Modificati nello stesso momento anche sull'altro PC: ${shown}${list.length > 4 ? ` (+${list.length - 4})` : ''}. È rimasta la tua versione.`);
}

async function tick(force = false) {
  const st = useShared.getState();
  if (!desktop || !st.path || busy) return;
  const path = st.path;
  busy = true;
  try {
    const local = useStore.getState().project;
    const localChanged = !!base && !same(local, base) && Date.now() - lastLocalChange > QUIET_MS;
    const info = await desktop.stat(path);
    if (!info) throw new Error('file non raggiungibile (cartella scollegata o file spostato)');
    const remoteChanged = info.mtime !== lastMtime;
    const copiesDue = Date.now() - lastCopies > COPIES_MS;
    if (!force && !localChanged && !remoteChanged && !copiesDue) {
      if (st.status !== 'ok') useShared.setState({ status: 'ok', error: '' });
    } else {
      if (localChanged || remoteChanged) useShared.setState({ status: 'syncing' });
      let merged = local;
      let remote: Project | null = null;
      const conflicts: string[] = [];
      if (remoteChanged || force) {
        const r = await desktop.read(path);
        remote = parse(r.text);
        lastMtime = r.mtime;
        // Senza una base comune (prima volta) vince il file: meglio non sovrascrivere il lavoro dell'altro PC.
        const m = merge3(base ?? local, local, remote);
        merged = m.value;
        conflicts.push(...m.conflicts);
      }
      // Copie di conflitto create dal programma di sincronizzazione: si uniscono e si mettono da parte.
      if (copiesDue || force) {
        lastCopies = Date.now();
        for (const copy of await desktop.conflictCopies(path, openedAt - 86400000)) {
          try {
            const other = parse((await desktop.read(copy)).text);
            const m = merge3(base ?? merged, merged, other);
            merged = m.value;
            conflicts.push(...m.conflicts);
            await desktop.archiveCopy(path, copy);
            notify(`Unita la copia “${fileName(copy)}” creata dalla sincronizzazione (spostata in “copie unite”).`);
          } catch {
            /* copia illeggibile: si lascia dov'è */
          }
        }
      }
      // Si scrive solo se il file non contiene già esattamente questo progetto.
      if (!same(merged, remote ?? base)) {
        const w = await desktop.write(path, JSON.stringify(merged, null, 1));
        lastMtime = w.mtime;
      }
      saveBase(merged);
      applyMerged(local, merged);
      reportConflicts(conflicts);
      useShared.setState({ status: 'ok', lastSync: Date.now(), error: '' });
    }
    if (Date.now() - lastHeartbeat > HEARTBEAT_MS) {
      lastHeartbeat = Date.now();
      const others = await desktop.heartbeat(path, myId, me);
      if (!same(others, useShared.getState().others)) useShared.setState({ others });
    }
  } catch (err) {
    useShared.setState({ status: 'error', error: err instanceof Error ? err.message : String(err) });
  } finally {
    busy = false;
  }
}

function startLoop(path: string) {
  stopLoop();
  openedAt = Date.now();
  lastHeartbeat = 0;
  lastCopies = 0;
  localStorage.setItem(LS_PATH, path);
  useShared.setState({ path, status: 'syncing', others: [], error: '' });
  unsubscribe = useStore.subscribe((s, prev) => {
    if (s.project !== prev.project) lastLocalChange = Date.now();
  });
  timer = window.setInterval(() => void tick(), POLL_MS);
}

function stopLoop() {
  if (timer) window.clearInterval(timer);
  timer = undefined;
  unsubscribe?.();
  unsubscribe = null;
}

/** Apre un progetto condiviso esistente (sostituisce quello aperto). */
export async function openShared(onMessage: (m: string) => void): Promise<void> {
  if (!desktop) return;
  notify = onMessage;
  const path = await desktop.openDialog();
  if (!path) return;
  try {
    const r = await desktop.read(path);
    const p = parse(r.text);
    useStore.getState().setProject(p);
    saveBase(p);
    lastMtime = r.mtime;
    startLoop(path);
    await tick();
    onMessage(`Progetto condiviso “${fileName(path)}” aperto: le modifiche si salvano da sole e arrivano anche agli altri PC.`);
  } catch (err) {
    onMessage(`Impossibile aprire il progetto condiviso: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Mette il progetto aperto in un file nella cartella condivisa e da lì in poi lo tiene allineato. */
export async function shareCurrent(onMessage: (m: string) => void): Promise<void> {
  if (!desktop) return;
  notify = onMessage;
  const project = useStore.getState().project;
  const path = await desktop.saveDialog(`${project.name || 'progetto'}.assistenze.json`);
  if (!path) return;
  try {
    const w = await desktop.write(path, JSON.stringify(project, null, 1));
    lastMtime = w.mtime;
    saveBase(project);
    startLoop(path);
    onMessage(`Progetto condiviso in “${fileName(path)}”. Sull'altro PC: File → Apri progetto condiviso… e scegli lo stesso file.`);
  } catch (err) {
    onMessage(`Impossibile salvare il file condiviso: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Smette di condividere: il progetto resta in questo PC, il file nella cartella non si tocca più. */
export async function stopShared(): Promise<void> {
  const path = useShared.getState().path;
  if (path) await tick();
  stopLoop();
  if (desktop && path) await desktop.heartbeat(path, myId, me, true).catch(() => {});
  localStorage.removeItem(LS_PATH);
  localStorage.removeItem(LS_BASE);
  base = null;
  useShared.setState({ path: null, status: 'off', others: [], lastSync: null, error: '' });
}

/** All'avvio dell'app installata: riprende il progetto condiviso dell'ultima volta, unendo quello che è cambiato intanto. */
export async function resumeShared(onMessage: (m: string) => void): Promise<void> {
  notify = onMessage;
  if (!desktop) return;
  const who = await desktop.who().catch(() => null);
  if (who) me = `${who.user} (${who.host})`;
  const path = localStorage.getItem(LS_PATH);
  if (!path) return;
  try {
    base = JSON.parse(localStorage.getItem(LS_BASE) ?? 'null') as Project | null;
  } catch {
    base = null;
  }
  lastMtime = 0;
  startLoop(path);
  await tick(true);
  if (useShared.getState().status === 'error') onMessage(`Progetto condiviso non raggiungibile: ${useShared.getState().error}. Riprovo da solo ogni pochi secondi.`);
}

/** Salva subito (es. prima di chiudere la finestra). */
export function flushShared(): void {
  if (useShared.getState().path) void tick();
}
