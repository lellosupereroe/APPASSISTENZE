// Aggiornamenti: legge le versioni pubblicate su GitHub (release "installatore-vX.Y.Z"),
// e se ce n'è una più nuova la scarica e avvia l'installatore, che sostituisce l'app (i dati restano).
const { app, dialog, net, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');

const REPO = require('./package.json').aggiornamenti.repo;
const PAGE = `https://github.com/${REPO}/releases`;
// Su Mac si scarica il .dmg (va trascinato in Applicazioni), su Windows l'installatore .exe.
const MAC = process.platform === 'darwin';

const parse = (v) => v.split('.').map((n) => parseInt(n, 10) || 0);
function newer(a, b) {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

async function latest() {
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'AppAssistenze' },
  });
  if (res.status === 404) throw new Error('la pagina delle versioni non è raggiungibile (il repository GitHub è privato o è stato spostato)');
  if (!res.ok) throw new Error(`GitHub ha risposto ${res.status}`);
  let best = null;
  for (const r of await res.json()) {
    const m = /^installatore-v(\d+\.\d+\.\d+)$/.exec(r.tag_name ?? '');
    const asset = (r.assets ?? []).find((a) => (MAC ? /\.dmg$/i : /\.exe$/i).test(a.name));
    if (!m || !asset || r.draft) continue;
    if (!best || newer(m[1], best.version)) best = { version: m[1], asset, notes: (r.body ?? '').trim() };
  }
  return best;
}

async function download(win, asset) {
  const file = path.join(os.tmpdir(), asset.name);
  const res = await net.fetch(asset.browser_download_url, { headers: { 'User-Agent': 'AppAssistenze' } });
  if (!res.ok || !res.body) throw new Error(`scaricamento non riuscito (${res.status})`);
  const total = Number(res.headers.get('content-length')) || asset.size || 0;
  const out = fs.createWriteStream(file);
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
    if (total && win && !win.isDestroyed()) win.setProgressBar(got / total);
  }
  await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  if (win && !win.isDestroyed()) win.setProgressBar(-1);
  if (total && got < total) throw new Error('scaricamento interrotto');
  return file;
}

let running = false;

/**
 * Controlla se c'è una versione nuova.
 * silent: all'avvio, non dice nulla se non ci sono novità o se manca internet.
 * onQuit: chiude l'app senza chiedere conferma (per lasciar lavorare l'installatore).
 */
async function checkUpdates(win, { silent = false, onQuit } = {}) {
  if (running) return;
  running = true;
  try {
    const cur = app.getVersion();
    let found;
    try {
      found = await latest();
    } catch (err) {
      if (!silent)
        dialog.showMessageBox(win, { type: 'warning', title: 'Aggiornamenti', message: 'Impossibile controllare gli aggiornamenti', detail: `${err.message}.\n\nControlla la connessione a internet o apri la pagina: ${PAGE}` });
      return;
    }
    if (!found || !newer(found.version, cur)) {
      if (!silent) dialog.showMessageBox(win, { type: 'info', title: 'Aggiornamenti', message: 'Hai già l’ultima versione', detail: `AppAssistenze ${cur}` });
      return;
    }
    const notes = found.notes.length > 600 ? `${found.notes.slice(0, 600)}…` : found.notes;
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      title: 'Aggiornamento disponibile',
      message: `È disponibile AppAssistenze ${found.version} (ora hai la ${cur}).`,
      detail: `${notes ? `${notes}\n\n` : ''}${
        MAC
          ? "Scaricando, si apre il disco della nuova versione: trascina AppAssistenze nella cartella Applicazioni e scegli \"Sostituisci\". Progetti e impostazioni restano."
          : "Scaricando, l'app si chiude e parte l'installazione. Progetti e impostazioni restano."
      }`,
      buttons: [MAC ? 'Scarica' : 'Scarica e installa', 'Più tardi', 'Apri la pagina'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 2) shell.openExternal(PAGE);
    if (response !== 0) return;
    let file;
    try {
      file = await download(win, found.asset);
    } catch (err) {
      if (win && !win.isDestroyed()) win.setProgressBar(-1);
      dialog.showMessageBox(win, { type: 'error', title: 'Aggiornamenti', message: 'Scaricamento non riuscito', detail: `${err.message}.\n\nPuoi scaricarlo a mano da: ${PAGE}` });
      return;
    }
    // Prima si lascia salvare il progetto condiviso, poi si avvia l'installatore e si chiude.
    if (win && !win.isDestroyed()) await win.webContents.executeJavaScript('window.dispatchEvent(new Event("beforeunload")); 0').catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
    if (MAC) {
      // Apre il disco nel Finder; l'app si chiude così può essere sostituita.
      await shell.openPath(file);
      await new Promise((r) => setTimeout(r, 1500));
      onQuit?.();
      return;
    }
    childProcess.spawn(file, [], { detached: true, stdio: 'ignore' }).unref();
    onQuit?.();
  } finally {
    running = false;
  }
}

module.exports = { checkUpdates, newer };
