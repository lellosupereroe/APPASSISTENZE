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

## Lavorare in due sullo stesso progetto

Il progetto sta in un file dentro una cartella che vedono tutti i PC: Google Drive, OneDrive, Dropbox
(con il loro programma installato, la cartella deve comparire in Esplora file) oppure una cartella di rete,
per esempio una chiavetta collegata al router.

1. Sul primo PC: **File → Condividi questo progetto…** e scegli la cartella condivisa.
2. Sugli altri PC: **File → Apri progetto condiviso…** e scegli lo stesso file.

Da lì ogni modifica si salva da sola nel file e arriva agli altri PC: subito con la cartella di rete,
dopo pochi secondi con Google Drive / OneDrive. Le modifiche si uniscono elemento per elemento (vetture, gruppi,
piazzole, zone, disegni): se due persone cambiano cose diverse si tengono entrambe; se cambiano proprio la stessa
cosa nello stesso momento resta l'ultima e l'app lo segnala. Le “copie in conflitto” che creano Google Drive,
OneDrive o Dropbox vengono unite da sole e spostate nella cartella “<nome> - copie unite”.

In alto, accanto al nome del progetto: verde = allineato, blu = sta allineando, rosso = file non raggiungibile
(l'app riprova da sola). Si vede anche chi altro ha il progetto aperto. Alla riapertura dell'app il progetto
condiviso si riprende da solo. La foto GeoTIFF non è nel file: ognuno la carica sul suo PC.

Con Google Drive e OneDrive imposta la cartella come “Disponibile offline” / “Mantieni sempre su questo dispositivo”.

## Aggiornamenti

All'avvio l'app controlla da sola se c'è una versione nuova; si può controllare anche da
**File → Controlla aggiornamenti…** o **Aiuto → Controlla aggiornamenti…**. Con “Scarica e installa” l'app si chiude
e parte l'installazione della versione nuova; progetti e impostazioni restano. Le versioni si leggono dalla pagina
Releases del repository GitHub (indicato in `package.json` → `aggiornamenti.repo`), che deve essere pubblica.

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
