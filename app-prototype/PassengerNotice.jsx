import settings from '../content/settings/index.json';

/**
 * Informativa breve per i passeggeri (art. 14 GDPR).
 *
 * I nomi dei passeggeri li inserisce chi prenota: i passeggeri non hanno letto
 * l'informativa dell'Area personale. Questa pagina si apre senza account da
 * /?privacy=passeggeri, così chi prenota può girarla e la guida può mostrarla
 * o stamparla al ritrovo.
 */
export const PASSENGER_NOTICE_PATH = '/?privacy=passeggeri';

export default function PassengerNotice() {
  return <section className="privacy-notice">
    <div className="privacy-copy">
      <h1>Informativa per i passeggeri</h1>
      <p>Ti diamo queste informazioni perché una persona che viaggia con te ha indicato il tuo nome nella richiesta di partecipazione a un tour di Sardegna Trail Avventura.</p>
      <h3>Chi tratta i tuoi dati</h3>
      <p>{settings.legal.businessName}, ditta individuale di {settings.legal.ownerName}, P. IVA {settings.legal.vatNumber}, sede in {settings.legal.address}. Contatto per la privacy: <a href={`mailto:${settings.email}`}>{settings.email}</a>.</p>
      <h3>Quali dati e da dove arrivano</h3>
      <p>Il tuo nome e cognome, ed eventualmente il mezzo su cui viaggi, comunicati da chi ha inviato la richiesta di partecipazione.</p>
      <h3>Perché li usiamo</h3>
      <p>Per organizzare e svolgere il tour: elenco dei partecipanti, sistemazioni, servizi richiesti e sicurezza del gruppo. La base è il nostro legittimo interesse a gestire il tour richiesto anche per te (art. 6, par. 1, lett. f GDPR) e, quando previsto, gli obblighi di legge (lett. c).</p>
      <h3>Chi li vede</h3>
      <p>Il personale e le guide di Sardegna Trail Avventura e, solo per quanto necessario, le strutture ricettive e i partner del singolo tour. I dati sono gestiti con Supabase (database, regione di Londra), Vercel (hosting) e Web3Forms (inoltro delle richieste a STA). Le garanzie sui trasferimenti fuori dall’Unione europea sono descritte nell’<a href="/?privacy=1">informativa dell’Area personale</a>.</p>
      <h3>Per quanto tempo</h3>
      <p>Per la durata del tour e per i termini civili, fiscali e contabili applicabili alla prenotazione. Se la richiesta non diventa una prenotazione, fino a 24 mesi dall’ultimo contatto.</p>
      <h3>I tuoi diritti</h3>
      <p>Puoi chiedere accesso, rettifica e cancellazione dei tuoi dati, la limitazione del trattamento e opporti al trattamento, scrivendo a <a href={`mailto:${settings.email}`}>{settings.email}</a>. Puoi anche proporre reclamo al <a href="https://www.garanteprivacy.it" target="_blank" rel="noreferrer">Garante per la protezione dei dati personali</a>.</p>
    </div>
  </section>;
}
