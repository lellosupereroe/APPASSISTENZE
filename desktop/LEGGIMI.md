# AppAssistenze per Windows (da installare)

La versione da installare è la stessa app del file `AppAssistenze.html`, dentro una finestra sua (Electron),
con icona nel menu Start e sul desktop.

## Come si ottiene l'installatore

Ogni volta che cambia `AppAssistenze.html` (o questa cartella) e le modifiche arrivano su GitHub,
un PC Windows di GitHub costruisce `AppAssistenze-Setup-<versione>.exe`:

- **Releases** del repository → “AppAssistenze x.y.z per Windows” → scarica il file `.exe`;
- oppure **Actions** → “Installatore Windows” → l'ultima esecuzione → *Artifacts*.

Si può anche lanciare a mano: Actions → Installatore Windows → *Run workflow*.

## Installare

Doppio clic sul `.exe`. Windows può mostrare “Windows ha protetto il PC”: *Ulteriori informazioni* → *Esegui comunque*
(l'installatore non è firmato con un certificato). Per aggiornare si installa la versione nuova sopra la vecchia:
i dati restano.

## Dati

Il lavoro resta salvato nel computer (cartella dell'utente di Windows), separato dal browser.
Per spostare un progetto: File → Salva (file `.json`) e File → Apri.

## Per chi sviluppa

```bash
cd desktop
npm install
npm start            # prova l'app in una finestra
npm run installatore # costruisce l'installatore (su Windows)
```

`prepara.js` copia `../AppAssistenze.html` in `app/index.html`. Per una nuova versione cambia `version` in `package.json`.
