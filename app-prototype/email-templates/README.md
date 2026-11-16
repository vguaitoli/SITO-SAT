# Email di conferma STA

Oggetto: `Il tuo prossimo sterrato comincia qui!`

Mittente configurato: `Sardegna Trail Avventura <vitto.sardegnatrailavventura@gmail.com>`.

Il modello `confirm-sign-up.html` usa `{{ .ConfirmationURL }}`, la variabile Supabase che contiene il link di verifica. È una bozza pronta per la revisione; non è stata caricata nel progetto Supabase.

Il mittente Gmail è già attivo. Il modello si imposta in **Authentication → Emails → Templates → Confirm sign up**. Per controllare l’effetto della filigrana nei client email, aprire un messaggio di prova dopo l’attivazione.
