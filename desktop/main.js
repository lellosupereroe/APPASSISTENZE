// AppAssistenze come programma Windows: una finestra che apre l'app (lo stesso file HTML della versione browser).
const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

// Profilo separato (solo per le prove: due finestre come fossero due PC).
if (process.env.AA_PROFILE) app.setPath('userData', process.env.AA_PROFILE);

const INDEX = path.join(__dirname, 'app', 'index.html');
const { checkUpdates } = require('./aggiornamenti');

let win = null;
/** true = chiusura senza chiedere (es. per installare un aggiornamento). */
let quitting = false;
const quitNow = () => {
  quitting = true;
  app.quit();
};
const updates = (silent) => checkUpdates(win, { silent, onQuit: quitNow });

// Una sola copia aperta: se la si riapre, torna in primo piano quella già aperta.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'AppAssistenze',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#f6f7f9',
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });
  win.loadFile(INDEX);

  // Link al web (es. scarico dell'ortofoto della Provincia) nel browser di sistema;
  // le finestre dell'app (es. la lista da stampare) restano nell'app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: { width: 1100, height: 800, autoHideMenuBar: true, title: 'Stampa', icon: path.join(__dirname, 'build', 'icon.png') },
    };
  });
  // Clic su link esterni dentro la pagina: browser di sistema.
  win.webContents.on('will-navigate', (e, url) => {
    if (/^https?:/i.test(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
  // Prima di chiudere ricorda di salvare una copia del progetto.
  win.on('close', (e) => {
    if (quitting) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Chiudi', 'Annulla'],
      defaultId: 0,
      cancelId: 1,
      title: 'Chiudere AppAssistenze?',
      message: 'Chiudere AppAssistenze?',
      detail: 'Il lavoro resta salvato in questo computer. Per una copia di sicurezza usa File → Salva prima di chiudere.',
    });
    if (choice === 1) e.preventDefault();
  });
}

// ---------- Progetto condiviso: file in una cartella sincronizzata (Google Drive, OneDrive, rete…) ----------

const JSON_FILTER = [{ name: 'Progetto AppAssistenze', extensions: ['json'] }];
const stem = (file) => path.basename(file).replace(/(\.assistenze)?\.json$/i, '');

ipcMain.handle('aa:checkUpdates', () => updates(false));

let lastPdfDir = null;

// Liste in PDF: il documento si apre in una finestra nascosta e si salva come PDF (testo vero).
ipcMain.handle('aa:savePdfHtml', async (_e, html, name) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Salva il PDF della lista',
    defaultPath: lastPdfDir ? path.join(lastPdfDir, name) : name,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const tmp = path.join(os.tmpdir(), `appassistenze-lista-${process.pid}.html`);
  await fs.promises.writeFile(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await w.loadFile(tmp);
    const data = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
    await fs.promises.writeFile(r.filePath, data);
  } finally {
    w.destroy();
    fs.promises.rm(tmp, { force: true }).catch(() => {});
  }
  lastPdfDir = path.dirname(r.filePath);
  shell.openPath(r.filePath);
  return r.filePath;
});

// Tavole in PDF: la pagina di stampa preparata dall'app (formati e pagine dal CSS), vettoriale.

ipcMain.handle('aa:savePdf', async (_e, name) => {
  const r = await dialog.showSaveDialog(win, {
    title: 'Salva il PDF delle tavole',
    defaultPath: lastPdfDir ? path.join(lastPdfDir, name) : name,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const data = await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } });
  await fs.promises.writeFile(r.filePath, data);
  lastPdfDir = path.dirname(r.filePath);
  shell.openPath(r.filePath);
  return r.filePath;
});
ipcMain.handle('aa:version', () => app.getVersion());

ipcMain.handle('aa:who', () => ({ user: os.userInfo().username, host: os.hostname() }));

ipcMain.handle('aa:openDialog', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Apri progetto condiviso', filters: JSON_FILTER, properties: ['openFile'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('aa:saveDialog', async (_e, name) => {
  const r = await dialog.showSaveDialog(win, { title: 'Dove mettere il progetto condiviso', defaultPath: name, filters: JSON_FILTER });
  return r.canceled ? null : r.filePath;
});

ipcMain.handle('aa:read', async (_e, file) => {
  const text = await fs.promises.readFile(file, 'utf8');
  const st = await fs.promises.stat(file);
  return { text, mtime: st.mtimeMs, size: st.size };
});

ipcMain.handle('aa:stat', async (_e, file) => {
  try {
    const st = await fs.promises.stat(file);
    return { mtime: st.mtimeMs, size: st.size };
  } catch {
    return null;
  }
});

// Scrittura "tutto o niente": prima un file temporaneo, poi lo si mette al posto di quello vero,
// così l'altro PC non legge mai un file scritto a metà.
ipcMain.handle('aa:write', async (_e, file, text) => {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  await fs.promises.writeFile(tmp, text, 'utf8');
  try {
    await fs.promises.rename(tmp, file);
  } catch {
    // Alcuni programmi di sincronizzazione bloccano la sostituzione: si scrive direttamente.
    await fs.promises.writeFile(file, text, 'utf8');
    await fs.promises.rm(tmp, { force: true });
  }
  const st = await fs.promises.stat(file);
  return { mtime: st.mtimeMs, size: st.size };
});

// Copie create dai programmi di sincronizzazione quando i due PC salvano insieme:
// "Rally (1).json", "Rally-NOMEPC.json", "Rally (conflicted copy …).json", "Rally (copia in conflitto …).json".
ipcMain.handle('aa:conflicts', async (_e, file, since) => {
  const dir = path.dirname(file);
  const base = path.basename(file);
  // Google Drive / OneDrive / Dropbox aggiungono il suffisso prima dell'ultima estensione: "Rally.assistenze (1).json".
  const s = base.replace(/\.json$/i, '');
  const ext = base.slice(s.length);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${esc(s)}(?: ?\\([^)]*\\)|-[A-Z0-9][A-Z0-9-]*)${esc(ext)}$`);
  let names = [];
  try {
    names = await fs.promises.readdir(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    if (n === base || !re.test(n)) continue;
    const full = path.join(dir, n);
    try {
      const st = await fs.promises.stat(full);
      if (st.isFile() && st.mtimeMs >= since) out.push(full);
    } catch {}
  }
  return out;
});

// Le copie già unite si spostano (non si cancellano) in una sottocartella.
ipcMain.handle('aa:archive', async (_e, file, copy) => {
  const dir = path.join(path.dirname(file), `${stem(file)} - copie unite`);
  await fs.promises.mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.promises.rename(copy, path.join(dir, `${stamp} ${path.basename(copy)}`));
});

// Chi ha aperto il progetto: ogni PC aggiorna un piccolo file in una cartella nascosta accanto al progetto.
ipcMain.handle('aa:heartbeat', async (_e, file, id, name, leaving) => {
  const dir = path.join(path.dirname(file), `.${stem(file)} - presenze`);
  const me = path.join(dir, `${String(id).replace(/[^\w-]/g, '_')}.json`);
  try {
    if (!fs.existsSync(dir)) {
      await fs.promises.mkdir(dir, { recursive: true });
      if (process.platform === 'win32') execFile('attrib', ['+h', dir], () => {});
    }
    if (leaving) await fs.promises.rm(me, { force: true });
    else await fs.promises.writeFile(me, JSON.stringify({ name, host: os.hostname(), ts: Date.now() }), 'utf8');
    const others = [];
    for (const n of await fs.promises.readdir(dir)) {
      const full = path.join(dir, n);
      if (full === me || !n.endsWith('.json')) continue;
      try {
        const p = JSON.parse(await fs.promises.readFile(full, 'utf8'));
        if (Date.now() - p.ts < 90000) others.push(p.name || p.host);
      } catch {}
    }
    return others;
  } catch {
    return [];
  }
});

const menu = Menu.buildFromTemplate([
  {
    label: 'AppAssistenze',
    submenu: [
      { label: 'Ricarica', accelerator: process.platform === 'darwin' ? 'Cmd+R' : 'F5', click: () => win && win.reload() },
      { type: 'separator' },
      // Su Mac le voci che ci si aspetta nel menu dell'app.
      ...(process.platform === 'darwin'
        ? [
            { label: 'Nascondi AppAssistenze', role: 'hide' },
            { label: 'Nascondi altre', role: 'hideOthers' },
            { label: 'Mostra tutte', role: 'unhide' },
            { type: 'separator' },
          ]
        : []),
      { label: 'Esci', role: 'quit' },
    ],
  },
  {
    label: 'Modifica',
    submenu: [
      { label: 'Annulla', role: 'undo' },
      { label: 'Ripeti', role: 'redo' },
      { type: 'separator' },
      { label: 'Taglia', role: 'cut' },
      { label: 'Copia', role: 'copy' },
      { label: 'Incolla', role: 'paste' },
      { label: 'Seleziona tutto', role: 'selectAll' },
    ],
  },
  {
    label: 'Visualizza',
    submenu: [
      { label: 'Ingrandisci', role: 'zoomIn', accelerator: 'CmdOrCtrl+=' },
      { label: 'Riduci', role: 'zoomOut' },
      { label: 'Dimensione normale', role: 'resetZoom' },
      { type: 'separator' },
      { label: 'Schermo intero', role: 'togglefullscreen' },
      { type: 'separator' },
      { label: 'Strumenti per sviluppatori', role: 'toggleDevTools' },
    ],
  },
  {
    label: 'Aiuto',
    submenu: [
      { label: 'Controlla aggiornamenti…', click: () => updates(false) },
      { label: 'Pagina delle versioni', click: () => shell.openExternal(`https://github.com/${require('./package.json').aggiornamenti.repo}/releases`) },
      { type: 'separator' },
      {
        label: 'Informazioni su AppAssistenze',
        click: () =>
          dialog.showMessageBox(win, {
            type: 'info',
            title: 'AppAssistenze',
            message: `AppAssistenze ${app.getVersion()}`,
            detail: 'Organizzazione del parco assistenze: mappa, piazzole, tavole e liste.',
          }),
      },
    ],
  },
]);

app.whenReady().then(() => {
  Menu.setApplicationMenu(menu);
  createWindow();
  // Controllo silenzioso poco dopo l'avvio (se non c'è internet non dice nulla).
  if (!process.env.AA_PROFILE) setTimeout(() => updates(true), 8000);
});
app.on('window-all-closed', () => app.quit());
