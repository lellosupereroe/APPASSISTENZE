// AppAssistenze come programma Windows: una finestra che apre l'app (lo stesso file HTML della versione browser).
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');

const INDEX = path.join(__dirname, 'app', 'index.html');
let win = null;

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
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false },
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

const menu = Menu.buildFromTemplate([
  {
    label: 'AppAssistenze',
    submenu: [
      { label: 'Ricarica', accelerator: 'F5', click: () => win && win.reload() },
      { type: 'separator' },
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
});
app.on('window-all-closed', () => app.quit());
