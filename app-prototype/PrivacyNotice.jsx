import settings from '../content/settings/index.json';
import { googleAccessEnabled } from './supabase.js';

export const PRIVACY_VERSION = '2026-11-16-area-personale-6';

export default function PrivacyNotice({ standalone = false }) {
  const Heading = standalone ? 'h1' : 'h2';
  const content = <div className="privacy-copy">
      <Heading>Privacy dell’Area personale STA</Heading>
      <p>Versione {PRIVACY_VERSION}. Questa sezione integra l’informativa del sito per l’Area personale.</p>
      <h3>Titolare e contatto</h3>
      <p>{settings.legal.businessName}, ditta individuale di {settings.legal.ownerName}, P. IVA {settings.legal.vatNumber}, sede in {settings.legal.address}. Per richieste privacy: <a href={`mailto:${settings.email}`}>{settings.email}</a>.</p>
      <h3>Dati e finalità</h3>
      <p>Per creare e utilizzare l’account trattiamo nome, cognome, email, telefono, mezzi registrati e preferenze. Per le richieste di partecipazione trattiamo tour scelto, mezzo, numero e nomi degli eventuali passeggeri, servizi richiesti, note e stato della richiesta. Usiamo questi dati per gestire account, richieste, partecipazioni e assistenza, nonché per conoscere quante iscrizioni si trasformano in partecipazioni.</p>
      <p>Nome, cognome e indirizzo email servono a creare l’account. Per inviare una richiesta servono anche il recapito telefonico, il mezzo e i dati dei partecipanti richiesti dal modulo. I dati sono trattati per erogare il servizio e gestire le richieste dell’utente (art. 6, par. 1, lett. b GDPR), adempiere obblighi di legge (lett. c) e calcolare statistiche aggregate sull’utilizzo del servizio (lett. f). La presa visione dell’informativa è distinta dal consenso alle comunicazioni promozionali.</p>
      <p>Se invii un feedback, salviamo il testo, la categoria e la data di invio insieme al riferimento al tuo account. Lo usiamo per esaminare le segnalazioni e migliorare l’Area personale, sulla base del nostro legittimo interesse a mantenere e migliorare il servizio (art. 6, par. 1, lett. f GDPR). I messaggi sono visibili nel Pannello guida e sono rimossi insieme all’account.</p>
      <h3>Chat del tour</h3>
      <p>Quando scrivi nella chat, salviamo il testo del messaggio, il nome mostrato al gruppo, la data e l’ora di invio e il collegamento al tuo account e al tour. Usiamo questi dati per permettere al gruppo di comunicare e coordinarsi in relazione al tour (art. 6, par. 1, lett. b GDPR). I messaggi sono visibili ai partecipanti confermati e alle guide assegnate. Dopo il tour restano nella stessa conversazione, accessibile ai partecipanti dal loro archivio «I miei viaggi» e alle guide dal pannello guida.</p>
      <p>I messaggi restano nella chat finché l’account dell’autore è attivo. Per chiedere la rimozione di un messaggio o la cancellazione dell’account, usa il contatto privacy indicato sopra. Quando STA elimina l’account, i messaggi inviati da quell’account vengono rimossi dalla chat insieme al nome associato.</p>
      <h3>Notifiche sul dispositivo</h3>
      <p>Le notifiche sono facoltative e si attivano dal profilo, su ogni dispositivo. Se le attivi, salviamo l’indirizzo tecnico che il browser fornisce per recapitarle; lo eliminiamo quando le disattivi o quando il servizio lo segnala come non più valido. Ricevi una notifica quando una guida conferma, rifiuta o annulla una tua richiesta di partecipazione. Le guide che le attivano ricevono anche le nuove richieste, con il nome di chi le invia e il tour scelto.</p>
      <p>Le notifiche passano dal servizio di notifiche del browser del destinatario (Apple, Google o Mozilla), che prova a recapitarle per al massimo 5 minuti se il dispositivo non è raggiungibile. Servono a gestire le richieste di partecipazione (art. 6, par. 1, lett. b GDPR).</p>
      <h3>Newsletter, nuovi tour e promozioni</h3>
      <p>Le scelte per newsletter, avvisi sui nuovi tour e marketing sono facoltative e separate. Puoi modificarle in Gestisci profilo. Registriamo la data e il contenuto delle modifiche. La registrazione e la prenotazione funzionano anche senza queste scelte. Gli invii automatici non sono ancora attivi.</p>
      <h3>Fornitori e accesso</h3>
      <p>L’Area personale usa Supabase per autenticazione, database e archivio dei media e Vercel per l’hosting. Supabase usa Gmail, un servizio di Google, per inviare all’indirizzo indicato le email di verifica dell’account e di recupero della password. Web3Forms è usato per inoltrare a STA le notifiche delle richieste di partecipazione. Ogni cliente vede le proprie richieste. Il personale STA autorizzato può consultare i dati necessari a gestire i tour. Le foto e i video dell’album sono visibili ai partecipanti confermati e alle guide assegnate, insieme al nome mostrato di chi li ha caricati e al nome originale del file. Prima del caricamento l’app toglie dalle foto i dati di posizione (coordinate GPS e luogo). I video possono invece contenere il luogo in cui sono stati girati: l’app lo segnala prima di caricarli e puoi scegliere di non inviarli. Se elimini l’account, le foto e i video che hai caricato restano nell’album del tour, indicati come caricati da «Partecipante STA»; puoi chiedere di rimuoverli scrivendo al contatto privacy.</p>
      {googleAccessEnabled && <p>Se scegli di accedere con Google, Google autentica il tuo account e fornisce a Supabase il tuo indirizzo email e i dati di base del profilo. STA usa nome e indirizzo email per creare o riconoscere il tuo account.</p>}
      <h3>Trasferimenti fuori dall’Unione europea</h3>
      <p>I dati dell’Area personale sono conservati da Supabase nella regione di Londra, nel Regno Unito, Paese per cui la Commissione europea ha adottato una decisione di adeguatezza (Decisione di esecuzione (UE) 2025/2574, valida fino al 27 dicembre 2031). Vercel, Google, Web3Forms e i servizi di notifica di Apple, Google e Mozilla possono trattare dati negli Stati Uniti o in altri Paesi fuori dallo Spazio economico europeo. In questi casi i trasferimenti avvengono solo in presenza di una garanzia prevista dal Capo V del GDPR, come l’EU-U.S. Data Privacy Framework o le clausole contrattuali standard. Puoi chiedere al titolare quale garanzia si applica e come averne copia.</p>
      <h3>Dati salvati sul dispositivo</h3>
      <p>Il browser conserva la sessione di accesso e alcune preferenze. Se scegli «Ricordami», la sessione resta disponibile dopo la chiusura del browser. Checklist e preferiti sono salvati nel browser utilizzato e possono andare persi se cancelli i dati del sito.</p>
      <h3>Conservazione e diritti</h3>
      <p>Per le richieste non seguite da prenotazione, l’informativa del sito indica fino a 24 mesi dall’ultimo contatto, salvo necessità di tutela di un diritto. I dati di prenotazione sono conservati per la durata del rapporto e per i termini civili, fiscali e contabili applicabili. Restano anche se elimini l’account: in quel caso vengono scollegati dal profilo e le richieste ancora in attesa vengono ritirate. Per i dati del profilo il criterio è la durata dell’account. Per le preferenze e i contenuti condivisi contano anche le richieste di cancellazione e l’eventuale necessità di conservare dati per obblighi di legge o per la tutela di un diritto.</p>
      <p>Puoi chiedere accesso, rettifica, cancellazione, limitazione e portabilità, opporti quando previsto e revocare le scelte facoltative senza pregiudicare i trattamenti precedenti. Scrivi a <a href={`mailto:${settings.email}`}>{settings.email}</a>. Puoi anche proporre reclamo al <a href="https://www.garanteprivacy.it" target="_blank" rel="noreferrer">Garante per la protezione dei dati personali</a>.</p>
    </div>;
  if (standalone) return <section className="privacy-notice">{content}</section>;
  return <details className="privacy-notice">
    <summary>Leggi l’informativa privacy</summary>
    {content}
  </details>;
}
