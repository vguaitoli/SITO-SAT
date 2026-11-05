import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AlertTriangle } from "lucide-react";
import { COLORI } from "../design/tokens";

/**
 * Chiedere il permesso prima di far perdere lavoro.
 *
 * `EditorEvento` tiene il contenuto in stato locale: smontarlo, sostituirne il
 * contenuto o ricaricare la pagina butta via tutto quello che non è ancora
 * nell'archivio, e senza dirlo. Finché c'era un solo editor il problema non si
 * vedeva — non c'era dove andare. Con un secondo editor la transizione diventa
 * un gesto normale, e §16.4 la elenca come prerequisito da risolvere **prima**
 * di abilitare TOUR.
 *
 * Il contratto è minimo e sta in tre pezzi:
 *
 * - l'editor **registra una guardia**: sa dire se ha lavoro non salvato e sa
 *   salvarlo, restituendo se il salvataggio è riuscito;
 * - chi vuole cambiare qualcosa **richiede una transizione** passando l'azione
 *   da eseguire, invece di eseguirla;
 * - il fornitore, se serve, **chiede a chi guarda** e procede solo secondo la
 *   risposta.
 *
 * Sta in un modulo suo, e non dentro `registro-editor.js`, per evitare il ciclo:
 * il registro importa `EditorEvento`, che a sua volta ha bisogno di questo
 * contratto. Questo modulo non importa nessuno dei due.
 */

const Contesto = createContext(null);

/** Che cosa può rispondere chi guarda il dialogo. */
export const RISPOSTE = { annulla: "annulla", scarta: "scarta", salva: "salva" };

/**
 * Gli esiti di una richiesta, dichiarati.
 *
 * `occupato` non è un errore: è la risposta a una seconda richiesta arrivata
 * mentre la prima è ancora aperta. Due dialoghi sovrapposti perderebbero uno
 * dei due `risolvi`, e chi ha chiesto resterebbe in attesa per sempre.
 */
export const ESITI = {
  fatto: "fatto",
  annullato: "annullato",
  occupato: "occupato",
  fallito: "fallito",
  /**
   * Un editor sta facendo un'operazione esclusiva — esportazione, salvataggio,
   * ripristino, eliminazione — e la transizione **non è partita**.
   *
   * Non si confonde con `occupato`, che riguarda un'altra transizione già
   * aperta: qui non c'è nessun dialogo da attendere, c'è un lavoro in corso da
   * lasciar finire, e il gesto si ripete quando è finito.
   */
  operazioneInCorso: "operazione-in-corso",
};

/* ================================================================== *
 * Tutte le guardie vive, di tutti i fornitori
 * ================================================================== */

/**
 * Il registro **globale** delle guardie.
 *
 * Un `FornitoreTransizione` ne tiene una sola, ed è giusto così per il suo
 * lavoro: mentre si decide su una transizione non ce ne sono altre in corso.
 * Ma di fornitori adesso ce ne sono due — quello dello Studio e quello del
 * banco TOUR, separato apposta perché la guardia di TOUR non cancelli quella
 * di EVENTI — e la navigazione del router riguarda **tutti**: uscire dalla
 * pagina smonta entrambi gli editor insieme.
 *
 * Perciò le guardie si iscrivono anche qui, in un insieme che non appartiene a
 * nessun fornitore. Chi deve decidere se lasciar navigare le guarda tutte;
 * nessuna può essere ignorata perché è registrata «dall'altra parte».
 *
 * Vive a livello di modulo perché deve attraversare alberi React distinti: un
 * contesto, per definizione, si ferma al proprio fornitore.
 */
const guardieVive = new Set();

/**
 * Chi vuole sapere quando cambia **quante guardie sono occupate**.
 *
 * Una guardia occupata è un editor nel mezzo di un'operazione esclusiva —
 * un'esportazione, un salvataggio, un ripristino, un'eliminazione. Non è lo
 * stesso fatto di «sporca»: una
 * bozza appena salvata è pulita e può essere ancora occupata, e una bozza
 * sporca può non star facendo niente. Il registro li tiene separati perché le
 * due domande hanno risposte diverse: lo sporco si **chiede** («salvi? scarti?»),
 * l'occupato si **aspetta**.
 *
 * Niente polling: chi cambia occupazione lo annuncia con `annunciaOccupazione`,
 * e chi legge si iscrive. Il numero di guardie occupate è l'istantanea che
 * `useSyncExternalStore` confronta, e un intero si confronta bene.
 */
const ascoltatoriOccupazione = new Set();

/** Dice a chi ascolta che l'occupazione di qualche guardia è cambiata. */
export function annunciaOccupazione() {
  for (const ascoltatore of [...ascoltatoriOccupazione]) ascoltatore();
}

/** Si iscrive ai cambi di occupazione. Restituisce come disiscriversi. */
function iscriviAOccupazione(ascoltatore) {
  ascoltatoriOccupazione.add(ascoltatore);
  return () => ascoltatoriOccupazione.delete(ascoltatore);
}

/** Iscrive una guardia al registro globale. Restituisce come cancellarla. */
function iscriviGuardia(guardia) {
  guardieVive.add(guardia);
  /*
   * Una guardia che entra o esce può cambiare il numero di quelle occupate:
   * lo smontaggio di un editor occupato libera chi aspettava, e va detto.
   */
  annunciaOccupazione();
  return () => {
    guardieVive.delete(guardia);
    annunciaOccupazione();
  };
}

/**
 * Le guardie che in questo istante hanno lavoro non salvato.
 *
 * **Fail-closed**: una guardia che solleva mentre le si chiede se è sporca
 * viene contata come sporca. Non si sa che cosa custodisce, e l'unico errore
 * irreparabile è lasciar perdere lavoro; chiedere in più costa un dialogo.
 */
export function guardieSporche() {
  return [...guardieVive].filter((g) => {
    try {
      return Boolean(g.sporco());
    } catch {
      return true;
    }
  });
}

/**
 * Le guardie che in questo istante stanno facendo un'operazione esclusiva.
 *
 * Una guardia che non sa rispondere — non ha `occupato`, o solleva — conta
 * come **non occupata** se manca il metodo, e come **occupata** se solleva. Le
 * due cose sono diverse: l'assenza è una guardia che non dichiara operazioni
 * (l'editor non le ha), il sollevare è una guardia rotta, e per una guardia
 * rotta l'unico errore irreparabile è smontare ciò che sta lavorando. Anche qui
 * fail-closed, come per `guardieSporche`.
 */
export function guardieOccupate() {
  return [...guardieVive].filter((g) => {
    if (typeof g.occupato !== "function") return false;
    try {
      return Boolean(g.occupato());
    } catch {
      return true;
    }
  });
}

/**
 * Quante guardie sono occupate, **e si aggiorna da sola** quando cambia.
 *
 * Serve a chi mostra «aspetta» e deve smettere di mostrarlo quando
 * l'operazione finisce, senza chiedere ogni tanto se è finita.
 */
export function useGuardieOccupate() {
  return useSyncExternalStore(iscriviAOccupazione, () => guardieOccupate().length);
}

/** Quante guardie sono iscritte adesso. Serve alle prove, non all'applicazione. */
export const quanteGuardieVive = () => guardieVive.size;

/**
 * Registra la guardia dell'editor.
 *
 * `occupato` è facoltativo e dice un'altra cosa da `sporco`: l'editor sta facendo
 * **adesso** un'operazione che non va interrotta smontandolo. Chi non ne ha non
 * lo dichiara, e non è mai considerato occupato.
 *
 * @param {{sporco: () => boolean, salva: () => Promise<boolean>, occupato?: () => boolean, etichetta?: string}} guardia
 */
export function useRegistraGuardia(guardia) {
  const contesto = useContext(Contesto);
  /*
   * La guardia si registra **una volta sola**, e legge lo stato fresco da un
   * riferimento. Registrarla a ogni render — perché `sporco` cambia — farebbe
   * girare l'effetto a ogni battuta di tasto, e una richiesta in volo potrebbe
   * trovarsi la guardia sostituita a metà.
   */
  const rif = useRef(guardia);
  rif.current = guardia;

  const stabile = useMemo(
    () => ({
      sporco: () => Boolean(rif.current?.sporco?.()),
      salva: async () => Boolean(await rif.current?.salva?.()),
      occupato: () => Boolean(rif.current?.occupato?.()),
      get etichetta() {
        return rif.current?.etichetta;
      },
    }),
    [],
  );

  /*
   * Due iscrizioni, e servono entrambe. Quella al fornitore governa i dialoghi
   * dei gesti dell'interfaccia — creare, aprire, chiudere — e resta una sola
   * per fornitore. Quella globale governa la navigazione, che riguarda tutti
   * gli editor vivi insieme, e avviene **anche senza fornitore**: un editor
   * montato da solo in una prova ha comunque lavoro da non perdere.
   *
   * Entrambe si disfano allo smontaggio: una guardia sparisce dal registro
   * quando il suo editor si chiude, e non un momento prima.
   */
  useEffect(() => iscriviGuardia(stabile), [stabile]);

  useEffect(() => {
    if (!contesto) return undefined;
    return contesto.registraGuardia(stabile);
  }, [contesto, stabile]);
}

/**
 * Richiede una transizione: si passa **l'azione**, non si esegue.
 *
 * @returns {(azione: () => unknown, opzioni?: {etichetta?: string}) => Promise<{esito: string}>}
 */
export function useRichiediTransizione() {
  const contesto = useContext(Contesto);
  return contesto ? contesto.richiedi : eseguiSenzaProtezione;
}

/**
 * Senza fornitore l'azione si esegue e basta.
 *
 * È il caso dei test che montano l'editor da solo: non si vuole che il
 * comportamento cambi per l'assenza di un guscio, e non si vuole nemmeno che
 * l'assenza faccia fallire in silenzio.
 */
async function eseguiSenzaProtezione(azione) {
  await azione();
  return { esito: ESITI.fatto };
}

export function FornitoreTransizione({ children }) {
  const guardia = useRef(null);
  /*
   * La richiesta attiva sta in un **riferimento**, non nello stato.
   *
   * Serve per tre ragioni. `richiedi` è stabile — deve esserlo, o registrarla
   * farebbe girare gli effetti a ogni render — e quindi non vedrebbe mai uno
   * stato aggiornato: senza il riferimento due chiamate ravvicinate
   * passerebbero entrambe il controllo. Risolvere una promessa è un effetto
   * collaterale, e dentro un aggiornatore di stato React può invocarlo in
   * ritardo o due volte, lasciando appeso chi attende. E soprattutto: il
   * riferimento si aggiorna **subito**, prima di qualunque `await`, mentre uno
   * stato arriverebbe al render successivo — troppo tardi per fare da blocco.
   */
  const vivaRif = useRef(null);
  const contatore = useRef(0);
  /*
   * Lo stato serve solo a disegnare il dialogo: è una proiezione della
   * richiesta viva, identificata dal suo numero. Ogni aggiornamento passa da
   * quel numero, così la continuazione di un'operazione lenta non può chiudere
   * il dialogo di un'altra richiesta né scriverci dentro il proprio errore.
   */
  const [dialogo, setDialogo] = useState(null);

  const registraGuardia = useCallback((g) => {
    guardia.current = g;
    return () => {
      if (guardia.current === g) guardia.current = null;
    };
  }, []);

  /** Tocca il dialogo solo se sullo schermo c'è ancora quella richiesta. */
  const aggiornaDialogo = useCallback((id, fn) => {
    setDialogo((d) => (d && d.id === id ? fn(d) : d));
  }, []);

  /**
   * Congeda una richiesta: risolve **una volta sola** e rilascia il blocco.
   *
   * Restituisce anche la risposta, perché il ramo senza dialogo non passa da
   * una promessa esterna: ritorna direttamente.
   */
  const concludi = useCallback((viva, esito, errore) => {
    const risposta = errore === undefined ? { esito } : { esito, errore };
    if (vivaRif.current === viva) vivaRif.current = null;
    viva.fase = "congedata";
    setDialogo((d) => (d && d.id === viva.id ? null : d));
    const risolvi = viva.risolvi;
    viva.risolvi = null;
    if (risolvi) risolvi(risposta);
    return risposta;
  }, []);

  /**
   * Esegue l'azione e ne riporta l'esito vero.
   *
   * `fatto` si dice **dopo** che l'azione è finita, non prima: chi ha chiesto
   * deve poter contare sul fatto che, ricevuta la risposta, la transizione è
   * avvenuta. Un errore diventa `fallito` con il suo motivo, invece di
   * diventare una rejection che nessuno raccoglie.
   */
  const esegui = useCallback(
    async (viva) => {
      /*
       * L'ultimo controllo, **nel punto che applica davvero** la transizione.
       *
       * Quelli iniziali — il guscio che guarda se qualcuno è occupato, `richiedi`
       * che guarda se c'è lavoro non salvato — valgono al momento in cui sono
       * fatti, e in mezzo c'è un dialogo aperto o una scrittura in volo. Qui si
       * rilegge. Vale per ogni strada che arriva a eseguire: l'editor pulito,
       * il salvataggio riuscito e anche lo scarto, perché scartare il lavoro non
       * salvato autorizza a perdere **quel** lavoro, non a interrompere
       * l'operazione di qualcun altro. L'azione non parte; il salvataggio
       * eventualmente richiesto è già avvenuto, e resta tale.
       */
      if (viva.rispettaOccupazione && guardieOccupate().length > 0) {
        return concludi(viva, ESITI.operazioneInCorso);
      }
      viva.fase = "agisce";
      setDialogo((d) => (d && d.id === viva.id ? null : d));
      try {
        await viva.azione();
      } catch (errore) {
        return concludi(viva, ESITI.fallito, errore);
      }
      return concludi(viva, ESITI.fatto);
    },
    [concludi],
  );

  const richiedi = useCallback(
    async (azione, { etichetta, rispettaOccupazione = false } = {}) => {
      /*
       * Il blocco si prende **prima** di qualunque attesa, anche quando
       * l'editor è pulito e non c'è niente da chiedere. Fra il controllo e
       * l'acquisizione non deve poter passare nessun altro: il corpo di una
       * funzione asincrona gira sincrono fino al primo `await`, ed è quella
       * finestra che tiene valida la promessa.
       */
      if (vivaRif.current) return { esito: ESITI.occupato };

      const g = guardia.current;
      const viva = {
        id: (contatore.current += 1),
        etichetta: etichetta || g?.etichetta,
        azione,
        rispettaOccupazione,
        risolvi: null,
        fase: "apre",
        annullata: false,
      };
      vivaRif.current = viva;

      if (!g || !g.sporco()) return esegui(viva);

      viva.fase = "chiede";
      // La promessa si crea prima di mostrare il dialogo: quando compare, chi
      // risponde trova già un `risolvi` a cui rispondere.
      const attesa = new Promise((risolvi) => {
        viva.risolvi = risolvi;
      });
      setDialogo({
        id: viva.id,
        etichetta: viva.etichetta,
        salvataggio: false,
        annullata: false,
        erroreSalvataggio: null,
      });
      return attesa;
    },
    [esegui],
  );

  const rispondi = useCallback(
    async (risposta) => {
      const viva = vivaRif.current;
      if (!viva) return;

      if (risposta === RISPOSTE.annulla) {
        if (viva.fase === "chiede") {
          // Niente in volo: si chiude subito, e non parte nulla.
          concludi(viva, ESITI.annullato);
          return;
        }
        if (viva.fase === "salva") {
          /*
           * La scrittura è già partita e non si può ritirare. Si marca la
           * richiesta: la sua continuazione troverà `annullata` e non avvierà
           * l'azione. Chi ha chiesto riceve `annullato` soltanto quando la
           * scrittura è finita, perché fino ad allora il blocco deve restare —
           * l'archivio sta cambiando, e lasciar entrare un'altra transizione
           * la farebbe partire da una base che si sta muovendo.
           */
          viva.annullata = true;
          aggiornaDialogo(viva.id, (d) => ({ ...d, annullata: true }));
        }
        // In fase di azione è tardi: l'azione è già partita.
        return;
      }

      /*
       * Salvare e scartare si possono solo mentre si sta decidendo. Durante la
       * scrittura un secondo clic duplicherebbe scritture e azioni: i pulsanti
       * si disabilitano, ma la difesa non può stare in un attributo.
       */
      if (viva.fase !== "chiede") return;

      if (risposta === RISPOSTE.scarta) {
        await esegui(viva);
        return;
      }
      if (risposta !== RISPOSTE.salva) return;

      viva.fase = "salva";
      aggiornaDialogo(viva.id, (d) => ({ ...d, salvataggio: true, erroreSalvataggio: null }));

      let riuscito = false;
      let motivo = null;
      try {
        riuscito = Boolean(await guardia.current?.salva?.());
      } catch (e) {
        // Una guardia che lancia è un fallimento come un altro: non deve
        // diventare una rejection che esce da un gestore di clic.
        riuscito = false;
        motivo = e?.message ? String(e.message) : null;
      }

      /*
       * Dopo l'attesa niente è più garantito. Si verificano identità — è
       * ancora **questa** la richiesta attiva? — e annullamento, prima di
       * applicare qualsiasi effetto.
       */
      if (vivaRif.current !== viva) return;

      if (viva.annullata) {
        concludi(viva, ESITI.annullato);
        return;
      }

      if (!riuscito) {
        // Si torna a poter decidere: il lavoro resta aperto e la scelta è
        // ancora sul tavolo, compreso lo scarto.
        viva.fase = "chiede";
        aggiornaDialogo(viva.id, (d) => ({
          ...d,
          salvataggio: false,
          erroreSalvataggio: motivo || true,
        }));
        return;
      }

      await esegui(viva);
    },
    [concludi, esegui, aggiornaDialogo],
  );

  /*
   * Smontare il fornitore non deve lasciare né azioni tardive né promesse
   * appese. Ciò che è in volo non si può ritirare, ma la sua continuazione non
   * troverà più la richiesta attiva e non farà partire niente.
   */
  useEffect(
    () => () => {
      const viva = vivaRif.current;
      /*
       * Azzerare il riferimento **è** ciò che ferma le continuazioni: al
       * ritorno dal loro `await` non si riconosceranno più come la richiesta
       * attiva e non applicheranno alcun effetto. Non serve altro, e usare qui
       * `annullata` renderebbe quel controllo di identità una ridondanza mai
       * esercitata.
       */
      vivaRif.current = null;
      if (!viva) return;
      // Se l'azione è già partita la concluderà chi l'ha avviata: risolvere
      // qui darebbe una risposta sbagliata, e la darebbe due volte.
      if (viva.fase === "agisce") return;
      const risolvi = viva.risolvi;
      viva.risolvi = null;
      viva.fase = "congedata";
      if (risolvi) risolvi({ esito: ESITI.annullato });
    },
    [],
  );

  const valore = useMemo(
    () => ({ registraGuardia, richiedi }),
    [registraGuardia, richiedi],
  );

  return (
    <Contesto.Provider value={valore}>
      {children}
      {dialogo && <Dialogo dialogo={dialogo} onRispondi={rispondi} />}
    </Contesto.Provider>
  );
}

/**
 * Il dialogo: tre uscite, nessuna implicita.
 *
 * Modale davvero — copre la pagina — perché mentre si decide non si deve poter
 * continuare a scrivere: una modifica fatta adesso non sarebbe compresa né nel
 * salvataggio né nello scarto, e andrebbe persa senza che nessuno l'abbia
 * chiesto.
 *
 * Mentre una scrittura è in volo il dialogo resta, ma cambia: dice che cosa sta
 * succedendo e lascia una sola uscita. Chiuderlo darebbe l'impressione che la
 * transizione sia avvenuta quando non lo è ancora.
 */
export function Dialogo({ dialogo, onRispondi }) {
  const primo = useRef(null);
  const { salvataggio, annullata, erroreSalvataggio } = dialogo;
  // Mentre si annulla non c'è più niente da decidere: si aspetta soltanto che
  // la scrittura già partita finisca.
  const inAttesa = salvataggio || annullata;

  useEffect(() => {
    primo.current?.focus();
  }, []);

  useEffect(() => {
    const daTastiera = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onRispondi(RISPOSTE.annulla);
      }
    };
    window.addEventListener("keydown", daTastiera);
    return () => window.removeEventListener("keydown", daTastiera);
  }, [onRispondi]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="transizione-titolo"
      aria-busy={inAttesa ? "true" : undefined}
      data-transizione="dialogo"
      data-fase={annullata ? "annulla" : salvataggio ? "salva" : "chiede"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
    >
      <div className="w-full max-w-md border border-[var(--border-on-dark)] bg-[var(--obsidian)] p-5">
        <h2
          id="transizione-titolo"
          className="mb-2 flex items-start gap-2 font-button text-xs uppercase tracking-[0.2em] text-[var(--accent-soft)]"
        >
          <AlertTriangle size={14} className="mt-0.5 flex-none" aria-hidden="true" />
          Modifiche non salvate
        </h2>
        <p className="mb-4 font-body text-xs leading-snug text-granite-mist/70">
          {/* Un messaggio proprio quando chi apre il dialogo sa dire meglio che
              cosa sta per succedere: la navigazione non «sostituisce» niente,
              porta via la pagina. */}
          {dialogo.messaggio
            ? dialogo.messaggio
            : dialogo.etichetta
              ? `${dialogo.etichetta} sostituisce il lavoro in corso, che non è ancora nell'archivio.`
              : "Il lavoro in corso non è ancora nell'archivio e andrebbe perso."}
        </p>
        {annullata && (
          <p className="mb-4 font-body text-xs text-granite-mist/70" role="status">
            Annullato. Il salvataggio già partito sta finendo: la transizione non avverrà.
          </p>
        )}
        {!annullata && salvataggio && (
          <p className="mb-4 font-body text-xs text-granite-mist/70" role="status">
            Salvataggio in corso…
          </p>
        )}
        {/*
          Una nota libera di chi ha aperto il dialogo. Serve a dire cose che non
          sono «il salvataggio è fallito» — per esempio che mentre si salvava
          sono sopraggiunte modifiche — senza costringerle dentro quella frase,
          che direbbe una cosa falsa. `erroreSalvataggio` resta com'era.
        */}
        {dialogo.nota && (
          <p className="mb-4 font-body text-xs" style={{ color: "#E2857A" }} role="status">
            {dialogo.nota}
          </p>
        )}
        {erroreSalvataggio && (
          <p className="mb-4 font-body text-xs" style={{ color: "#E2857A" }}>
            {typeof erroreSalvataggio === "string"
              ? `Il salvataggio non è riuscito: ${erroreSalvataggio}. Il lavoro resta aperto.`
              : "Il salvataggio non è riuscito: il lavoro resta aperto. Vedi il messaggio accanto al pulsante «Salva la bozza»."}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            ref={primo}
            type="button"
            disabled={annullata}
            onClick={() => onRispondi(RISPOSTE.annulla)}
            className="btn-mech border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] transition-colors hover:border-[var(--accent)] disabled:opacity-40"
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={inAttesa}
            onClick={() => onRispondi(RISPOSTE.salva)}
            className="btn-mech border px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] transition-colors disabled:opacity-40"
            style={{ borderColor: COLORI.verdeChiaro, color: COLORI.verdeChiaro }}
          >
            Salva e continua
          </button>
          <button
            type="button"
            disabled={inAttesa}
            onClick={() => onRispondi(RISPOSTE.scarta)}
            className="btn-mech border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/60 transition-colors hover:border-[var(--accent)] disabled:opacity-40"
          >
            Scarta modifiche
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * L'avviso «aspetta»: un'operazione esclusiva è in corso e la pagina non si
 * lascia ancora.
 *
 * Non è `Dialogo`, e non per estetica. Quello chiede **che cosa fare del lavoro
 * non salvato** — salvare, scartare, annullare — e qui di lavoro da decidere
 * non ce n'è: c'è un'operazione che sta scrivendo o fotografando, e smontare
 * l'editor adesso la lascerebbe a metà. L'unica scelta onesta è aspettare, e
 * l'avviso offre quella.
 *
 * Quando l'operazione finisce (`concluso`) cambia da solo, perché chi lo guarda
 * ha il diritto di accorgersene: dice che adesso si può uscire e offre
 * «Continua». Non naviga da sé — l'ha chiesto una persona un minuto fa, e
 * un'uscita che scatta da sola mentre si legge è una sorpresa.
 *
 * Mentre l'operazione è in corso l'avviso **non copre il modo di fermarla**:
 * si chiude con «Resta qui» e il pulsante di annullamento dell'esportazione
 * torna raggiungibile.
 */
export function DialogoAttesa({ messaggio, concluso = false, onResta, onContinua }) {
  const primo = useRef(null);

  useEffect(() => {
    primo.current?.focus();
  }, []);

  useEffect(() => {
    const daTastiera = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onResta();
      }
    };
    window.addEventListener("keydown", daTastiera);
    return () => window.removeEventListener("keydown", daTastiera);
  }, [onResta]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="attesa-titolo"
      data-transizione="attesa"
      data-fase={concluso ? "conclusa" : "in-corso"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
    >
      <div className="w-full max-w-md border border-[var(--border-on-dark)] bg-[var(--obsidian)] p-5">
        <h2
          id="attesa-titolo"
          className="mb-2 flex items-start gap-2 font-button text-xs uppercase tracking-[0.2em] text-[var(--accent-soft)]"
        >
          <AlertTriangle size={14} className="mt-0.5 flex-none" aria-hidden="true" />
          {concluso ? "Puoi continuare" : "Operazione in corso"}
        </h2>
        <p className="mb-4 font-body text-xs leading-snug text-granite-mist/70" role="status">
          {messaggio}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            ref={primo}
            type="button"
            onClick={onResta}
            className="btn-mech border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] transition-colors hover:border-[var(--accent)]"
          >
            Resta qui
          </button>
          {concluso && onContinua && (
            <button
              type="button"
              onClick={onContinua}
              className="btn-mech border px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] transition-colors"
              style={{ borderColor: COLORI.verdeChiaro, color: COLORI.verdeChiaro }}
            >
              Continua
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
