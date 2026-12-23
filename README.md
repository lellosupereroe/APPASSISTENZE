# AppAssistenze

Programma per organizzare il **parco assistenze** di un rally: un po' CAD, un po' foglio di calcolo.

- **Mappa:** carichi la foto aerea (GeoTIFF), disegni le zone e posizioni le piazzole in metri reali.
- **Tabelle:** gruppi assistenza (GRP), vetture e riepilogo per zona, collegati alla mappa.
- **Controlli sulle vetture:** il pulsante ⚠ accanto alle schede dice quante vetture hanno errori (rosso) o avvisi (giallo) e, cliccato, mostra solo quelle. La casella con il problema è colorata e la spiegazione compare passandoci sopra col mouse. Errori: numero di gara usato due volte, stesso conduttore su due vetture (anche scritto “Mario Rossi” invece di “ROSSI Mario”), primo e secondo conduttore uguali, gruppo inesistente. Avvisi: numero o primo conduttore mancante, assistenza mancante o scritta quasi uguale a un'altra (es. “GAMA CORSE” e “GAMMA CORSE”), misura mancante o illeggibile, piazzola del gruppo più piccola della misura richiesta, area diversa da quella del gruppo, vettura senza gruppo, telefono troppo corto. Le vetture ritirate controllano solo numero e nomi.
- **Filtri e ordinamento:** nelle tabelle Vetture e Gruppi un clic sul titolo di una colonna ordina (crescente, decrescente, originale); a parità vale il numero di gara. Sotto ogni titolo c'è il filtro della colonna: testo contenuto, più valori separati da virgola (“alfa, beta”), `=` vuoto, `!` non vuoto, `10-40` da 10 a 40, `=12` esattamente 12; Prio, Area, Stato e ⚠ hanno un menu. Mentre si scrive in una casella la riga non si sposta: l'ordine si aggiorna quando si esce dalla tabella. “✕ Filtri e ordine” toglie tutto.
- **Gruppi automatici dal team:** nella tabella “1. Vetture” scrivi chi fa assistenza (con i suggerimenti dei team già presenti): la vettura entra nel gruppo di quel team, oppure ne nasce uno nuovo con il primo codice libero. Correggere il nome di un team rimasto da solo rinomina il suo gruppo (tiene posizione e codice); un gruppo rimasto vuoto sparisce se non è ancora sulla mappa, altrimenti resta con l'avviso “nessuna vettura”. Nella tabella “2. Gruppi per assistenza” l'Assistenza si sceglie da un menu con le assistenze scritte nelle vetture: tutte le vetture con quell'assistenza passano in quel gruppo e il loro GRP si aggiorna da solo. I gommisti (GM) hanno sempre una piazzola ciascuno.
- **Stampa:** tavole per zona o complessivo, in versione *Dimensioni* (codice GRP e misure) o *Numeri* (numeri di gara), in A4, A3, A2, A1 o A0.

Per ora è una web app. In futuro potrà diventare un'app desktop (per esempio con Tauri) riusando lo stesso codice.

## Provarla subito (senza installare niente)

Scarica il file **`AppAssistenze.html`** da questo repository (aprilo su GitHub e premi il pulsante "Download raw file") e aprilo con un doppio clic in Chrome o Edge. Funziona tutto, anche senza internet.

Per rigenerare quel file dopo una modifica al codice:

```bash
npm run build:html
```

## Avvio per sviluppare

Serve [Node.js](https://nodejs.org) 20 o più recente.

```bash
npm install
npm run dev
```

Poi apri http://localhost:5173 nel browser.

## Come si usa

1. **Foto GeoTIFF…**: carica la foto aerea georeferenziata, meglio se in coordinate metriche (es. UTM 32N / ETRS89).
   - **Foto pesanti:** se l'ortofoto è grande e senza piramidi (versioni ridotte interne), la prima volta l'app prepara un'anteprima leggera (barra di avanzamento; per una foto 20000×20000 px circa mezzo minuto). L'anteprima resta salvata nel browser: le volte dopo la foto si vede subito. Da vicino si usa sempre la foto vera, a piena risoluzione.
   - Per non aspettare nemmeno la prima volta: in QGIS *Raster → Varie → Costruisci piramidi* (formato interno) oppure esporta la foto come *COG* (Cloud Optimized GeoTIFF).
   - Il riempimento nero attorno all'ortofoto (e i pixel “nodata” del file) diventa trasparente.
   - **🗺 Sfondi:** trasparenza dell'ortofoto e mappa dal web sotto di essa (OpenStreetMap classica o a colori tenui, stradale pulita Esri, grigio chiaro Esri, topografica con curve di livello OpenTopoMap, topografica chiara Esri, satellite Esri: tutte gratuite e senza chiave), con la sua trasparenza. Serve internet. Funziona quando il progetto è in coordinate reali, cioè dopo aver caricato la foto almeno una volta. Se un server non risponde l'app passa da sola al successivo (es. OpenStreetMap France, poi Esri) e lo scrive nella barra gialla; se nessuno risponde, lo dice. Nelle tavole stampate compare la nota del server usato davvero.
2. **Disegna zona**: clic sui vertici, doppio clic per chiudere, poi scrivi il nome (es. ROSALPINA).
3. **Importa Excel…**: legge il foglio con le colonne `GRP` e `Dimensione piazzola` (lo stesso formato usato finora).
   - Le vetture con lo stesso GRP diventano un gruppo con una sola piazzola.
   - Ogni gommista (priorità `GM`) ha la sua piazzola.
   - Le note con "RITIRATO" o "scheda mancante" diventano uno stato.
4. Nella tabella **Gruppi** premi **Posiziona**: la piazzola compare al centro della sua zona. Trascinala con il mouse.
   - Tasti `Q` / `E`: ruota di 5° (con `Shift` di 1°).
   - Quando una piazzola finisce dentro una zona disegnata, la sua **Area** (e quella delle sue vetture) si compila da sola con il nome della zona. Se rinomini una zona, il nuovo nome passa a chi ci sta dentro.
   - **🧲 Magnete** (acceso di serie): mentre trascini, la piazzola si raddrizza parallela a quella vicina (se l'angolo differisce meno di 30°) e si attacca spigolo contro spigolo oppure lato contro lato, scorrendo lungo il lato. L'aggancio scatta entro circa 20 pixel dello schermo. Tieni `Alt` mentre trascini per staccarla al volo.
   - Frecce: sposta di 0,10 m (con `Shift` di 1 m).
   - `Canc`: toglie la piazzola dalla mappa.
5. Le piazzole **sovrapposte** diventano viola. Quelle **fuori zona** hanno il bordo tratteggiato.
6. **Tavola / Stampa…** apre l'anteprima del foglio (A3 o A2):
   - scegli la tavola (complessivo o una zona) e la versione (Numeri o Dimensioni);
   - sposta e zooma la mappa per l'inquadratura, che viene ricordata per ogni tavola;
   - scegli in quale angolo mettere il riquadro info e il titolo dell'area;
   - carica i loghi e scrivi contatti e avviso (uguali in tutte le tavole);
   - **Altezza dei testi in stampa (mm)**: per i numeri/codici delle piazzole, le misure delle piazzole (disegnate come quote, con linea e frecce dentro la piazzola) e delle quote, le etichette “AREA”, le scritte dei disegni e il titolo dell'area (il riquadro info segue). È l'altezza delle maiuscole e dei numeri sulla carta, uguale su ogni formato. Ogni scritta disegnata può avere la sua altezza in mm (selezionala sulla mappa).
   - **Formato per tavola**: ogni tavola si ricorda il suo formato (A4…A0); “Tutte” stampa ciascuna sul suo formato, anche mescolati nello stesso PDF.
   - **🔒 Blocca la scala**: con la scala bloccata lo zoom della mappa è spento (rotellina, doppio clic, +/−) e si può solo spostare l'inquadratura; “Ricentra” centra il contenuto senza cambiare scala.
   - **Scala**: libera (decide lo zoom) oppure fissa, es. 1:500, scelta dall'elenco o scritta in “Altra scala”. Con la scala fissa sposti la mappa senza cambiare zoom; se zoomi a mano la tavola torna libera. Ogni tavola ricorda la sua.
   - Ogni tavola ha la cornice nera a 5 mm dal bordo del foglio con i segni di piega al centro dei lati, la scala grafica e la scritta “Scala 1:…”.
   - **Stampa questa** stampa esattamente la tavola che vedi.
   - **Tutte (Numeri/Dimensioni)** prepara in un colpo solo complessivo + tutte le aree, ognuna con la sua inquadratura, e apre un'unica stampa. **Numeri + Dimensioni** le fa in entrambe le versioni.
   - Per il PDF scegli "Salva come PDF" con margini "Nessuno".
7. Ogni zona ha una **lettera** (AREA A, AREA B…). Nel complessivo l'etichetta con il becco colorato si trascina col mouse.
8. **+ Jolly** aggiunge una piazzola di riserva blu, non assegnata: nel riepilogo zone sono contate a parte.
9. **✎ Disegna…** aggiunge disegni liberi sopra la mappa:
   - **Freccia senso di marcia:** clic sui punti, doppio clic dove va la punta.
   - **Strada:** linea grigia, larghezza in metri.
   - **Etichetta** ed **Etichetta con freccia** (primo clic sul riquadro, secondo dove punta).
   - **Controllo orario (C.O.)** con testo sotto.
   - **Frecce e strade curve**: passano morbide per i punti cliccati (spline); si può tornare alla linea spezzata togliendo “Linea curva”. La punta della freccia è proporzionata allo spessore.
   - **Quota** (visibile solo con “Dimensioni”, in mappa e nelle tavole delle misure): due clic, si aggancia ad angoli e lati di piazzole e zone (Alt per non agganciare) e scrive la misura in metri. Nel pannello a destra: testo personalizzato (vuoto = misura), distanza della linea dai punti misurati con le linee di richiamo, lato, colore e altezza del testo.
   - Per modificare un disegno selezionalo con un clic: poi lo trascini, ne sposti i punti bianchi, cambi testo, colore e misura nel pannello. `Canc` lo elimina. "Solo nella tavola complessiva" lo nasconde nelle tavole delle singole aree.

Il progetto si salva da solo nel browser. **Salva** scarica un file `.json` con zone, piazzole e dati, e **Apri…** lo riapre. La foto non è inclusa nel file e va ricaricata.

## Dati personali

Il file Excel delle iscrizioni contiene nomi e telefoni: **non va messo nel repository**. Il `.gitignore` esclude già `.xlsx`, `.tif` e i file di progetto. Per provare l'app senza dati reali usa **Carica esempio** (dati inventati).

## Struttura del codice

| File | Contenuto |
| --- | --- |
| `src/types.ts` | Modello dati: zone, gruppi, vetture |
| `src/store.ts` | Stato dell'app (zustand), salvato nel browser |
| `src/geom.ts` | Geometria: rettangoli ruotati, sovrapposizioni, aree |
| `src/excel.ts` | Importazione ed esportazione Excel (SheetJS) |
| `src/MapView.tsx` | Mappa OpenLayers: foto GeoTIFF, sfondo web, zone, piazzole, etichette |
| `src/photoPreview.ts` | Anteprima ridotta delle foto pesanti, salvata nel browser |
| `src/projections.ts` | Sistemi di coordinate italiani (UTM, ETRS89, RDN2008, Gauss-Boaga) |
| `src/Tables.tsx` | Tabelle Gruppi / Vetture / Zone |
| `src/Inspector.tsx` | Pannello proprietà dell'elemento selezionato |
| `src/mapApi.ts` | Zoom, misure carta, cornice e scala |

## Spazio per disegnare

- Gli strumenti di disegno sono nel pannello a destra (al posto della vecchia guida). Con ▶ il pannello si stringe e restano solo le icone; ◀ lo riapre.
- Le tabelle sotto la mappa si chiudono con “▼ Chiudi” e si riaprono dalla barra “▲ Tabelle” in fondo. L'app ricorda come li hai lasciati.

## Ortofoto della Provincia di Trento

In “🗺 Sfondi” → *Ortofoto Provincia di Trento 2015 (20 cm)* l'app mostra l'ortofoto ufficiale dal servizio WMS pubblico della Provincia (SIAT). Serve internet.

- Progetto nuovo, senza foto: “📍 Vai a San Martino di Castrozza” imposta il progetto nelle coordinate della Provincia (EPSG:25832) e porta lì la mappa.
- Il server della Provincia non permette al browser di copiare le immagini, quindi l'ortofoto vista dal web **non va in stampa** (l'app la salta e lo dice). Per stamparla: inquadra il parco assistenze e premi “⬇ Scarica l'area visibile come GeoTIFF”, poi carica il file `.tif` con “Foto GeoTIFF…”. Si arriva a circa 800 m di lato a 20 cm/pixel; aree più grandi escono con meno dettaglio (il server non dà immagini oltre ~4000 pixel per lato).
- I GeoTIFF “a strisce” come questi l'app li converte una volta sola in un'immagine a piena risoluzione (resta in memoria nel browser per le volte successive).

## Livelli e cosa compare in ogni tavola

Come nei programmi CAD, ogni elemento sta in un **livello** (pannello *Livelli* a destra, sotto gli strumenti di disegno):
Piazzole, Zone (contorni), Etichette “AREA”, Strade, Frecce, Testi ed etichette, Simboli (C.O.), Quote, più quelli che crei con “+ Nuovo livello”.

- 👁 mostra/nasconde il livello sulla mappa di lavoro (le tavole seguono le loro regole); 🔒 lo blocca: si vede ma non si seleziona né si sposta.
- “Nuovi disegni nel livello”: dove finiscono i disegni nuovi (automatico = secondo il tipo). Ogni disegno si sposta di livello dal suo pannello.
- Clic sul nome di un livello: nome, ordine e **regole** — in quali tavole compare (complessivo / aree) e in quali versioni (Dimensioni / Numeri). Le regole predefinite riproducono quelle di prima: quote solo nelle Dimensioni, etichette “AREA” solo nel complessivo.
- In “Tavola / Stampa…”, **Cosa compare in questa tavola**: spunte dei livelli per la tavola e la versione aperte. Le scelte diverse dalla regola sono in grassetto, con ↺ per tornare alla regola.
- Eccezione sul singolo disegno: “Tavole” → *solo in queste tavole…* oppure *in tutte tranne queste…*. La vecchia opzione “Solo nella tavola complessiva” diventa da sola “solo in: Complessivo”.

## Liste: aggiungere righe, colori dei gruppi, esportazione

- Le vetture e i gruppi si aggiungono dalla riga **“+ Aggiungi …”** in fondo alla tabella; il cursore va subito nella riga nuova.
- **Colori gruppi** (in alto a destra della tabella) colora le righe col colore del gruppo di assistenza; spento si lavora in bianco. La scelta resta salvata nel browser. Nei Gruppi, con i colori accesi, il pallino accanto al codice cambia il colore (Alt+clic: torna automatico).
- **Esporta lista**: le righe come le vedi (filtri, ricerca e ordine di adesso), le colonne mostrate tranne Note e quelle vuote; righe su una linea, A4 verticale se ci stanno (altrimenti orizzontale o rimpicciolite), intestazione ripetuta su ogni pagina. *Excel (.xlsx)* con intestazione bloccata, filtri e bordi; *Stampa / PDF* apre una pagina pronta da stampare. “con i colori dei gruppi” parte come l'interruttore Colori gruppi.

## Lavoro in due (app installata)

Nell'app installata (`desktop/`), *File → Condividi questo progetto…* / *Apri progetto condiviso…* lavora su un file
in una cartella sincronizzata (Google Drive, OneDrive, Dropbox, cartella di rete). Ogni 2,5 s l'app controlla il file;
le modifiche si uniscono a tre vie elemento per elemento (`src/merge.ts`, `src/shared.ts`). Dettagli in `desktop/LEGGIMI.md`.

## Colonne delle tabelle

Ogni tabella (Vetture, Gruppi) ha colonne configurabili, salvate nel progetto (`project.columns`, `src/columns.ts`):
trascinando l'intestazione si cambia l'ordine; la stampantina decide se la colonna esce nelle liste esportate;
il pulsante a destra dell'intestazione apre il pannello per rinominare, eliminare (dati compresi) e aggiungere colonne.
Le colonne *base* servono al programma e non si eliminano; quelle *automatiche* (GRP, Area, m², …) non si scrivono per sbaglio.

