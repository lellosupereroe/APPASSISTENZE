// Copia l'app (il file HTML unico già costruito nella cartella principale) dentro la versione desktop.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'AppAssistenze.html');
const dir = path.join(__dirname, 'app');
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(src, path.join(dir, 'index.html'));
console.log('Copiato AppAssistenze.html in desktop/app/index.html');
