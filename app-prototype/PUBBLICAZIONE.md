# Area personale STA · preparazione alla pubblicazione

L’obiettivo della prima uscita è consentire ai clienti di aprire l’Area personale dal sito, verificare l’account, inviare una richiesta per un tour e ritrovarla nella propria area. La guida gestisce le richieste dal pannello. Checklist e album hanno modalità di salvataggio diverse: la checklist è sul dispositivo, l’album condiviso usa Supabase per i partecipanti confermati.

## 1. Email di accesso

Su Resend è stato creato `accesso.sardegnatrailavventura.it`, nella regione Irlanda. I DNS autoritativi del dominio sono su Register.it. Il 12 novembre i tre record risultavano ancora assenti e il servizio SMTP personalizzato era disattivato in Supabase.

Nel pannello DNS avanzato di Register.it aggiungere i record indicati dal dominio in Resend. I nomi qui sotto sono relativi a `sardegnatrailavventura.it`; usare il nome completo solo se il pannello lo richiede. I record del sito e della posta principale restano al loro posto.

| Tipo | Nome relativo | Valore |
| --- | --- | --- |
| TXT | `resend._domainkey.accesso` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC3Ynw1UnXeeTrY+BMryakZW21ROv0RKijef3muSyQ1Y0rH2qhxMcq8GHgWW//Mrz0DFZ+Hn1FLbLMrkrbf2A19r8hWhg9tJyYd3UJGWD7UYw676hUtQHrpJncBwPi2DfsuxFwVwQCJmVyY4DNt3kXxv1VbMPNNnHnQ3hDJAxQ4EQIDAQAB` |
| CNAME | `rsend.accesso` | `rsend-euw1.forge.rmta.net` |
| CNAME | `send.accesso` | `send.forge.rmta.net` |

Quando Resend mostra **Verified**, collegare il mittente `Sardegna Trail Avventura <no-reply@accesso.sardegnatrailavventura.it>` a Supabase in **Authentication → Emails → SMTP Settings**. Host `smtp.resend.com`, porta `587`, utente `resend`, password nel pannello Supabase tramite una chiave Resend limitata all’invio per questo dominio. Lasciare disattivato il tracciamento dei clic per preservare i link di accesso. Verificare con una casella di prova esterna al team Supabase sia la conferma della registrazione sia il recupero password, fino al rientro nell’app.

## Accesso con Google

1. Nella [Google Auth Platform](https://console.cloud.google.com/auth/clients), selezionare il progetto STA e creare un client OAuth di tipo **Applicazione web**. Usare `https://sta-app-preview.vercel.app` come origine dell’app e `https://rljysjdegunsjjwvxkin.supabase.co/auth/v1/callback` come URI di reindirizzamento autorizzato.
2. In Supabase, **Authentication → Sign In / Providers → Google**, inserire Client ID e Client Secret. Il segreto va solo nel pannello Supabase. In **URL Configuration**, consentire `https://sta-app-preview.vercel.app/` e, per il collaudo locale, l’indirizzo esatto dell’anteprima usata.
3. Applicare [supabase-google-privacy.sql](supabase-google-privacy.sql) nello stesso progetto e compilare l’app con `VITE_STA_GOOGLE_AUTH=true`.
4. Il collegamento Google è stato verificato per il profilo cliente esistente il 15 novembre. Su indicazione di Vittorio, la prova con un account nuovo è rinviata. La presa visione e il rientro alla richiesta al primo accesso restano da verificare con un nuovo partecipante.

## 2. Collaudo e pubblicazione

1. Verificare con due sessioni separate che un cliente possa inviare e vedere la propria richiesta e che solo la guida possa gestirla. Usare una richiesta identificata come collaudo. Controllare anche la conferma nell’Area personale. Le email al team e le notifiche push richiedono una verifica separata: il pannello guida resta il punto in cui compaiono le richieste.
2. Allineare l’informativa dell’app e quella del sito ai servizi effettivamente attivi, compresi fornitore email, uso del dispositivo, conservazione dei dati e canale per le richieste privacy. Far confermare i dati e le scelte di conservazione a STA prima di aprire le registrazioni.
   La versione `2026-11-16-area-personale-5` descrive anche la chat, l’accesso dopo il tour e la rimozione dei messaggi quando viene cancellato l’account. Prima di pubblicarla applicare `supabase-google-privacy.sql` per consentire la presa visione con accesso Google anche per la nuova versione.
3. Pubblicare il pacchetto dell’app nel progetto Vercel `sta-app-preview`, separato dal sito. Le intestazioni di sicurezza (blocco dell’incorporamento in altri siti, `nosniff`, `Referrer-Policy`, `Permissions-Policy`) stanno in `vercel.json` per i deploy dal codice e in `vercel-output-config.json` per i deploy con `--prebuilt`: copiare quest’ultimo in `.vercel/output/config.json` prima di pubblicare. Dopo il deploy, `curl -sI https://sta-app-preview.vercel.app/` deve mostrare `x-frame-options: DENY`. Verificare lo stesso indirizzo pubblico usato nei link di Supabase, la build servita e l’apertura su telefono.
4. Attivare `VITE_PERSONAL_AREA_URL` sul progetto del sito pubblico con l’indirizzo HTTPS verificato dell’app. Dopo la pubblicazione del sito, controllare il collegamento **Area personale** nel menu su desktop e telefono, fino all’accesso.

Il pacchetto locale dell’app è stato compilato con il progetto Supabase STA. La disponibilità al pubblico dipende dalla verifica di registrazione, recupero password e richieste, oltre che dall’informativa aggiornata. La chat è attiva per partecipanti confermati e guide assegnate. Le schermate GPS e SOS dimostrative sono escluse dalla versione destinata ai clienti.

## Stato del 13 novembre

- Le richieste e i cambi di stato vengono mostrati appena il database li conferma. L’email e le notifiche push sono tentativi separati. La guida trova le richieste nella campanella e nel pannello guida. «Il mio tour» mostra soltanto le richieste dell’account collegato.
- I viaggi conclusi aprono lo stesso album online del tour attivo. Checklist e preferiti restano nel browser.
- L’informativa dell’app si apre anche senza account con `?privacy=1`. Il sito aggiunge il rimando nelle pagine Privacy e Cookie quando è configurato `VITE_PERSONAL_AREA_URL`. STA deve confermare i criteri di conservazione, l’effettivo fornitore email, le garanzie applicabili ai trasferimenti e il trattamento dei dati degli eventuali passeggeri prima dell’apertura.
- Collaudo del 13 novembre, dalla build locale collegata a Supabase: il cliente di prova ha inviato una richiesta Honda XR con mezzo temporaneo. La guida, collegata in una sessione separata, l’ha ricevuta nella campanella e confermata dal pannello. Il cliente ha ricevuto il dialogo di conferma e aperto la checklist. La guida ha poi annullato quella richiesta e il cliente ha visto l’annullamento nella campanella. Il mezzo temporaneo non è entrato nel garage. La richiesta resta nello storico come collaudo annullato.
- Verificati anche la persistenza locale di una spunta della checklist, il download del calendario e l’anteprima della mappa a tutto schermo. Il pannello guida mostra la camera singola salvata nella prenotazione di prova del Granito.
- Album Granito: un PNG sintetico è stato salvato tramite la funzione di caricamento dell’app e aperto dal secondo account. Simulando localmente il 23 novembre, è stato riaperto in «I miei viaggi» dallo stesso archivio Supabase. Il selettore file del browser integrato si è interrotto, quindi il PNG è stato passato tramite un controllo temporaneo di sviluppo. Il collaudo ha portato anche alla correzione della visualizzazione a tutto schermo, verificata nel browser.
- Collaudo su iPhone confermato da Vittorio: caricamento di una foto dal rullino nell’album e importazione del tour nel Calendario riusciti.
- Per ripetere il test da un server di sviluppo, aprire l’app con `?collaudo=1`: il database è quello configurato e i salvataggi sono reali; la scheda non invia email o push per le nuove richieste. Questo parametro non ha effetto nella build pubblicabile.
- La build dell’app è pronta in `/private/tmp/sta-area-personale-release.xerOPd`. Il collegamento e le informative del sito sono stati compilati su una copia di `origin/main` con le sole modifiche dell’Area personale. Il relativo patch è in `/private/tmp/sta-area-personale-sito.mQgkAh/area-personale-sito.patch`. I due pacchetti sono locali.
