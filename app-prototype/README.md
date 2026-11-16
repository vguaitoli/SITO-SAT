# STA · Prototipo app

Interfaccia React/Vite dell'Area personale STA, separata dalle route e dalla build del sito pubblico. L'accesso, i profili, il garage, le preferenze e le richieste di partecipazione sono collegati a Supabase. Per configurazione, ruoli e limiti attuali vedi [BACKEND.md](BACKEND.md).

## Avvio

Dalla radice del repository:

```sh
pnpm exec vite --config app-prototype/vite.config.mjs
```

Aprire http://localhost:5180. Dal telefono sulla stessa rete Wi-Fi usare l'IP del Mac con porta 5180. Arrestare il server di sviluppo quando non serve.

## Tour e profilo

- Unica fonte: `content/events/index.json`, gli eventi del sito.
- La home mostra eventi con date valide non conclusi, in ordine cronologico; Per te mostra solo quelli compatibili con le categorie del garage. Nessun filtro sulla home.
- Elenco e Icone disponibili, preferenza locale salvata.
- La ruota tassellata salva il Mi piace. Raccolta dall'icona in alto e dal Profilo; i tour salvati restano ritrovabili anche dopo la data finale.
- La compatibilità riguarda la categoria: requisiti specifici del singolo evento vanno verificati prima della conferma reale.

## Richiesta e conferma

Date e informazioni essenziali precedono sezioni espandibili. Quota dall'evento, Su richiesta se assente. Nessun dato operativo inventato.

Richiedi di partecipare → In attesa → Simula conferma STA. Nessun invio o pagamento reale. La conferma nella versione reale richiederà un organizzatore autorizzato. Le conferme si aggiungono a `sta-prototype:joined-tours`: confermare un nuovo evento non sostituisce i viaggi precedenti. `booked` mantiene soltanto il viaggio selezionato.

## Il mio tour e I miei viaggi

- Il mio tour è lo spazio operativo dei tour confermati da preparare o in corso. Non contiene tour conclusi. Se ci sono più prenotazioni attive, si può scegliere il tour.
- I miei viaggi contiene esclusivamente i tour conclusi, con accessi diretti alla chat e all’album. La scheda conclusa conserva soltanto nome, date, categoria e ricordi.
- La vecchia voce Gruppo è rimossa dalla navigazione. Chat, foto/video e avvisi sono integrati nel tour sotto Chat e foto; restano consultabili e utilizzabili anche dallo storico.
- Il cambio di data sposta il viaggio fra le sezioni; non modifica lo slug né elimina iscrizione, checklist, chat o media.
- Il prototipo considera concluso un evento dopo la sua data finale in Europe/Rome; nella versione reale lo stato di partecipazione completata sarà gestito da STA.
- Riepilogo: date, dati, stato demo e ritrovo da confermare.
- Preparazione: requisiti da `equipment` dell'evento, promemoria generali distinti, aggiunte personali rimovibili. Stato per slug in `sta-prototype:trip-checklists`.
- La vecchia checklist viene recuperata solo per il suo evento; conserva aggiunte personali e spunte dei promemoria ancora presenti. Non attribuisce vecchie spunte a requisiti diversi.
- Programma: tappe espandibili dal sito, altrimenti da confermare.
- Foto e video sono sotto Chat e foto del singolo tour, insieme alla chat e agli avvisi. Non esiste una sezione Gruppo indipendente.

## Chat, foto e avvisi del tour

Uno spazio per ogni evento confermato, accessibile da Il mio tour durante preparazione e viaggio, da I miei viaggi dopo la conclusione. Chat, Foto e video e Avvisi restano accessibili dopo la conclusione. Nessun blocco o cancellazione automatica al termine del tour.

- Chat dimostrativa salvata in localStorage per slug, con errori di salvataggio visibili. Nessun messaggio trasmesso ad altri.
- Foto/video scelti dall'utente salvati come Blob in IndexedDB `sta-prototype-group-media`, indicizzati per slug. Anteprime immagini e video con controlli, download degli originali; fallback se il formato non è riproducibile.
- Fino a 10 file per selezione, 40 MB ciascuno. Limiti del prototipo, non regole commerciali definitive. Caricamenti atomici; errori di spazio/formato sono espliciti.
- Nessun TTL o spostamento degli album al termine del tour. Il browser può comunque cancellare i dati: non è un archivio online, conservare gli originali.
- Avvisi e mappa sono anteprime. La futura condivisione GPS sarà temporanea durante il tour, indipendente dalla permanenza del gruppo.
- Ripristina preferenze e viaggi demo non elimina chat o file locali; per ritrovarli si può confermare nuovamente lo stesso evento nella simulazione.

## Verifiche

```sh
pnpm exec eslint --config app-prototype/eslint.config.mjs app-prototype/main.jsx app-prototype/GroupSpace.jsx app-prototype/local-media.js app-prototype/trip-history.js app-prototype/preparation.js
pnpm exec tsc --noEmit --allowJs --checkJs --jsx react-jsx --moduleResolution bundler --module esnext --target es2022 --resolveJsonModule --allowSyntheticDefaultImports --skipLibCheck --types vite/client app-prototype/main.jsx app-prototype/GroupSpace.jsx app-prototype/local-media.js app-prototype/trip-history.js app-prototype/preparation.js
pnpm exec vite build --config app-prototype/vite.config.mjs
```

Build temporanea in `/private/tmp/sta-app-prototype-build`, separata da `dist/`.

Provati nel browser: due conferme mantenute nello storico; messaggio locale; foto WebP e video MP4 autentici già pubblici nel repository; persistenza dopo ricarica; video con metadati validi; isolamento dell'album/chat fra i due tour. Verificata separatamente la classificazione prima/durante/dopo le date senza perdere gli identificatori dei viaggi.

## Servizi ancora da realizzare

Sincronizzazione di checklist, preferiti, chat, foto/video, avvisi, mappa e notifiche; archivio online e copie di sicurezza; gestione contenuti, cancellazione autonoma dell'account, installazione e offline. Il collegamento di accesso dal sito e la pubblicazione dell'app aggiornata restano da completare. Conservazione reale degli album e costi dello spazio da definire prima dell'attivazione. GPS da provare a schermo bloccato.


## Verifica del passaggio a fine tour

Nel riepilogo di un tour attivo, Prova il passaggio a fine tour → Simula fine tour archivia localmente l'evento nella demo senza alterare le date o cancellare i contenuti. Il tour simulato concluso compare nello storico con la vista essenziale, senza controlli di preparazione o simulazione. Nella versione reale la conclusione sarà un'azione dell'organizzatore o una transizione concordata, non un comando del partecipante.

Verificato nel browser: un tour di prova esce da Il mio tour, compare soltanto nello storico e conserva l'album con foto e video. Il tour successivo rimane nell'area operativa. La classificazione separa sempre le due aree.


## Vista conclusa essenziale

Aprendo un viaggio concluso si accede subito a Foto e video, oppure direttamente alla Chat tramite il collegamento nello storico. Nessun riepilogo operativo, checklist, requisiti, programma, ritrovo, avviso, GPS o comando di simulazione nella scheda conclusa. I dati operativi non vengono cancellati: sono esclusi dalla vista. Restano invariati gli identificatori di chat/media, il caricamento degli altri ricordi e la possibilità di continuare a scrivere. Le informazioni del prototipo locale sono raccolte in una nota espandibile.

Verificato nel browser: assenza di controlli operativi nel viaggio concluso, foto e video ancora presenti, chat precedente ancora accessibile. Una conclusione simulata rimane nello storico per rendere questa vista provabile.

## Info utili e Avvisi della guida

Info utili è una tendina nel riepilogo del tour attivo, dedicata alla preparazione: località e ritrovo (punto/orario da confermare), pernottamento e dotazione dall'evento, collegamento alla checklist.

Avvisi della guida è un riquadro separato, sempre visibile sopra le schede dell'area operativa. Se vuoto dichiara Nessun avviso della guida; i nuovi messaggi sono evidenziati e si possono segnare come letti. La lettura è salvata per identificatore di messaggio/evento nel browser. Non ci sono avvisi reali o un pannello guide collegati. Per verificare l'aspetto di un messaggio esplicitamente dimostrativo aprire `http://localhost:5180/?avviso=demo` e Il mio tour; la URL normale non mostra messaggi inventati.

Rimossi i duplicati degli avvisi da Programma e da Chat e foto. I tour conclusi continuano ad avere soltanto album e chat: né Info utili né Avvisi sono presenti nello storico.

## Le mie checklist

Dal Profilo si consultano le liste conservate, con voci guida, promemoria e personali distinti. Restano accessibili dopo la conclusione del tour.

Il riuso parte dalla Preparazione del tour di destinazione: Usa una mia checklist → apri la lista precedente → leggi le voci → Aggiungi al tour. Nessun selettore di destinazione. La sola apertura dell’anteprima non copia nulla; puoi cambiare lista o tornare alla preparazione. Il selettore mostra soltanto liste di altri viaggi contenenti aggiunte personali.

Si copiano esclusivamente le voci personali. Nessun consiglio/requisito guida o promemoria viene trasferito. La lista originale è invariata; le nuove voci sono da spuntare, i progressi già presenti a destinazione sono preservati e i duplicati per testo normalizzato non vengono aggiunti.

Le copie di voci guida introdotte dalla precedente versione sperimentale vengono escluse dalla visualizzazione e dalle successive copie. Le indicazioni guida originali restano nella lista del loro viaggio, anche se il contenuto dell'evento cambia.

Verificati logica e percorso nel browser: una voce personale di prova passa da un tour all'altro in due tocchi; zero voci guida copiate. La voce di prova è stata rimossa da entrambe le liste dopo il controllo.


## Anteprima prima del riuso

Mostra le sole voci personali e indica quelle già presenti nel tour. Il pulsante Aggiungi al tour riporta il numero delle nuove voci ed è disabilitato se non ce ne sono. Verificati nel browser anteprima con nuove voci, riconoscimento dei duplicati e ritorno alla preparazione senza modificare la lista di destinazione.

## Home, navigazione e checklist personali

- L’apertura porta alla Home di presentazione STA; il catalogo rimane nella voce Tour.
- Per te si trova dentro il catalogo, accanto a Tutti i tour.
- La freccia segue i genitori delle pagine definiti in navigation.js; modifiche e operazioni non aggiungono passaggi.
- Le checklist personali del profilo non richiedono una prenotazione. Hanno nome, categoria del mezzo e voci indipendenti.
- Applicare una lista a un tour mantiene requisiti della guida e spunte esistenti, aggiunge solo voci personali mancanti e non modifica l’originale.
- Le quote delle schede provengono dal catalogo eventi. Quote mancanti: Su richiesta.
- Le nuove richieste della demo vengono confermate automaticamente dopo circa due secondi. Nessuna email, SMS o notifica remota viene inviata.
- La preview resta un progetto separato: nessun collegamento viene aggiunto al sito pubblico.

## Gerarchia visiva dell’app

Usare i colori condivisi in `expedition.css`: verde bosco e avorio per titoli e intestazioni, superfici del tema per i contenuti, testo più marcato per i valori ed etichette più discrete. Per i blocchi informativi riusare `sta-info-section` e `sta-section-title`. Il sabbia desaturato è riservato alle azioni secondarie da mettere in evidenza; lo stato selezionato deve essere riconoscibile anche tramite indicatore o contorno. Conservare il trattamento distinto degli avvisi e delle azioni di sicurezza.

Palette approvata **Bosco e sabbia**: verde per intestazioni di orientamento e azioni principali; verde tenue per sezioni operative ripetute; sabbia desaturato per le azioni secondarie in evidenza; comandi come “Rimuovi categorie” a basso risalto. Le card del catalogo mantengono la testata verde e il corpo chiaro.

Le classi di azione `primary`, `secondary` e `sta-action-quiet` hanno la stessa resa in tutte le pagine, nei dialoghi e nella mappa a tutto schermo. Per nuovi blocchi riusare i ruoli esistenti anziché impostare colori per singola pagina.

## Eventi aggiunti solo all’app

`app-events.js` contiene La Via del Granito, trascritto dalla locandina last minute del 6 novembre 2026. Non modifica il catalogo del sito e non attiva Social Studio. Nessun programma giornaliero, dotazione o disponibilità è dedotto dalla grafica.
