# Area personale STA · stato del collegamento

L'Area personale e l'app sono la stessa interfaccia. Il sito pubblico mostra un collegamento all'app quando `VITE_PERSONAL_AREA_URL` contiene il suo indirizzo HTTPS. Il collegamento non va attivato finché la verifica finale non è conclusa.

## Supabase

Progetto: `STA Area Personale` (`rljysjdegunsjjwvxkin`). Schema: `supabase-schema.sql`, applicato il 9 novembre 2026. La chiave pubblicabile si configura in `.env` per lo sviluppo locale e nelle variabili Vercel dell'app per l'online:

```text
VITE_STA_SUPABASE_URL=https://rljysjdegunsjjwvxkin.supabase.co
VITE_STA_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Non inserire mai la chiave segreta Supabase nel frontend. Le tabelle dell'Area personale iniziano con `sta_`; le vecchie tabelle `sta_pilot_*` non sono usate dall'app.

## Ruoli

Ogni nuova registrazione crea un profilo cliente. Il 10 novembre 2026 il ruolo guida è stato assegnato nel database soltanto all'account confermato di Vittorio; la query ha restituito una riga. Gianluca non ha ancora il ruolo. Il cliente non può assegnarselo. Per assegnare una futura guida nel SQL Editor, usare solo un account verificato:

```sql
insert into public.sta_guides(user_id, display_name)
select id, '<nome guida>' from auth.users
where lower(email) = lower('<email verificata>') and email_confirmed_at is not null
on conflict (user_id) do update set display_name = excluded.display_name;
```

Assegnare Gianluca solo dopo la sua registrazione e la conferma dell'indirizzo. Controllare che la query abbia restituito un record prima di testare il pannello. Solo gli account presenti in `sta_guides` possono vedere tutti i profili e le richieste, confermare partecipazioni e assegnare guide ai tour. Il controllo è nel database tramite RLS e funzioni SQL.

## Funzioni collegate

- Registrazione, accesso e recupero password via Supabase Auth; nome, telefono e presa visione dell'informativa nel profilo.
- Garage, preferenze separate e storico delle loro modifiche nel database.
- Richiesta di partecipazione reale, con stato iniziale `pending`. Conferma manuale della guida; nessuna approvazione automatica.
- Pannello guida con clienti registrati, richieste, conversione iscritti/partecipanti e assegnazione della guida al tour.

Il 10 novembre 2026 è stato collaudato nella preview il flusso con l'account di Vittorio: telefono già salvato, `KTM 890 Adventure R` (Maxienduro) aggiunta al garage, richiesta di prova per `La Via del Granito` con nota esplicita di collaudo, ricezione nel pannello guida e conferma. Il tour confermato compare in `Il mio tour` con checklist. Questa riga resta nel database come **richiesta di prova confermata**, non come adesione effettiva; non includerla nei conteggi commerciali definitivi. La guida del tour non è stata assegnata perché non è stata indicata la guida effettiva.

La correzione è stata pubblicata nella preview il 10 novembre 2026 (deployment in stato `READY`). Riaprendo l'app è comparsa la conferma reale, il pulsante `Prepara la checklist` ha aperto la checklist del tour e la campanella ha mostrato 1 aggiornamento da leggere. Il testo della conferma reale è distinto da quello della demo. La presa visione del dialogo è salvata su questo dispositivo; le conferme restano recuperabili dalla campanella.

Secondo collaudo del 10 novembre: l'account cliente di prova non vede il pannello guida. Dalla prenotazione de La Via del Granito ha inserito il telefono, salvato nel profilo, aggiunto `beta 390` (Maxienduro) e inviato una richiesta con camera singola. Indirizzo, `user_id` e identificativo della richiesta di prova sono annotati fuori dal repository, che è pubblico. Su autorizzazione dell'utente, la richiesta è stata contrassegnata come collaudo e confermata direttamente nel database perché le schede del browser di prova condividono la stessa sessione cliente. Il cliente ha visto il dialogo `Partecipazione confermata!` e 1 aggiornamento nella campanella. Questo **non verifica** il gesto di conferma dal pannello guida con due sessioni distinte. La prenotazione di prova rimane nel database e non va contata come adesione effettiva; l'account potrà essere cancellato dopo il collaudo finale.

## Email di verifica

Il 9 novembre 2026 il progetto usa ancora l'invio predefinito Supabase: **Authentication → Emails → SMTP Settings** mostra `Enable custom SMTP` disattivato e i modelli non sono modificabili. L'account di Vittorio è confermato, ma questo invio è adatto solo ai test con gli indirizzi autorizzati dal progetto. La configurazione Gmail SMTP è stata annullata senza salvarla perché Vittorio non controlla la casella STA. La proposta è Resend con mittente `Sardegna Trail Avventura <no-reply@sardegnatrailavventura.it>`, che richiede accesso ai DNS di register.it. Dopo il collegamento si potrà caricare il modello in `email-templates/confirm-sign-up.html` e fare un invio di prova.

L’album privato usa Supabase e resta disponibile nello storico ai partecipanti confermati o registrati come presenti e alle guide assegnate. Checklist e preferiti restano nel browser. Chat, avvisi condivisi, GPS di gruppo e SOS non sono operativi. Le notifiche push ed email richiedono un collaudo separato. La cancellazione dell’account si richiede per email dall’app.

Prima dell'apertura al pubblico: allineare e validare le informative privacy del sito e dell'app (quella del sito dichiara ancora che non ci sono profili persistenti), definire tempi di conservazione, testare due account distinti e il flusso cliente/guida, quindi attivare il link `VITE_PERSONAL_AREA_URL` sul sito pubblico. In Supabase, la Site URL è `https://sta-app-preview.vercel.app/` e `http://localhost:5180/` è un Redirect URL autorizzato. La versione con accesso Supabase è stata pubblicata il 9 novembre 2026 nel progetto separato `sta-app-preview`; la registrazione di Vittorio è stata confermata. Il 10 novembre, nella sua sessione autenticata, il pannello guida online si è aperto senza errori e ha mostrato il cliente registrato. Sono stati collaudati il salvataggio del telefono e del mezzo, la richiesta di partecipazione e la conferma da guida con l'account di Vittorio. Resta da verificare il percorso con due account distinti, compreso il divieto di accesso del cliente al pannello guida.
