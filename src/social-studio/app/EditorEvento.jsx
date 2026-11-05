import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, Database, Download, FilePlus2, FolderOpen, History,
  Lock, Package, Pencil, RotateCcw, Save, Trash2, Unlock, Wand2, XCircle,
} from "lucide-react";
import { useSiteContent } from "@/content/TinaContentProvider";
import { useArchivio } from "./ContestoArchivio";
import Anteprima, { FuoriSchermo } from "./Anteprima";
import LibreriaUI from "../media/LibreriaUI";
import Ritaglio from "../media/Ritaglio";
import SelettoreSlot from "../media/SelettoreSlot";
import { leggiSlot, scriviSlot, SLOT_MEDIA } from "../media/slot";
import { contenutoVuoto, LUNGHEZZE_CAPTION, STATI, STATI_POSTI } from "../fondamenta/schema";
import { ELENCO_MOOD, MOOD } from "../design/eventi";
import { ELENCO_MOOD_STORY, MOOD_STORY, SCHERMATE } from "../design/eventi-story";
import { confrontaConLaFonte, daEvento } from "../fondamenta/adapter-sito";
import { haPreset, highlightIniziali, kickerIniziale } from "../fondamenta/preset-eventi";
import { elencoRevisioni, registraRevisione, ripristinaRevisione } from "../fondamenta/versioni";
import { AmbitoProblemi, FornitoreProblemi, useFontPronti } from "../template/primitivi";
import PostEvento from "../template/rubriche/eventi/PostEvento";
import StoryCanonica from "../template/rubriche/eventi/StoryCanonica";
import SlideCarosello, { SLIDE_CAROSELLO } from "../template/rubriche/eventi/CaroselloEvento";
import { zonePerSlot } from "../template/rubriche/eventi/zone";
import { preflight } from "../motori/preflight";
import { analizzaGpx } from "../motori/gpx";
import { profiloAltimetrico } from "../motori/altimetria";
import { estraiFattuali, paragrafi, verificaFattuale } from "../motori/caption/fact-lock";
import { rigeneraCaption } from "../motori/caption/rigenera";
import { creaProviderManuale } from "../motori/caption/provider";
import { esporta, esportaPacchetto } from "../motori/export/esporta";
import { attendiUnFrame } from "../motori/export/cattura";
import EsitoExport from "./EsitoExport";
import { useLavoroExport } from "./useLavoroExport";
import { etichettaExport, PACCHETTO } from "./pacchetto";
import { annunciaOccupazione, useRegistraGuardia, useRichiediTransizione } from "./transizione";
import { COLORI } from "../design/tokens";

/**
 * Editor della rubrica EVENTI.
 *
 * Una sola scheda alimenta Post, Story, carosello e caption: i dati fattuali
 * arrivano dal sito e non si riscrivono qui, i testi editoriali sì.
 *
 * Il flusso è quello dichiarato: si sceglie l'evento, si controllano i dati, si
 * carica il GPX, si assegnano le fotografie, si scrive la caption, si guarda il
 * pre-flight, si esporta.
 *
 * **Il lavoro vive nell'archivio, non nello stato del componente.** Una bozza si
 * salva, si chiude lo studio, si riapre e si ritrova com'era: caption,
 * assegnazioni, ritagli, GPX, mappa e stato editoriale. Il GPX in particolare
 * non si ricarica a mano — il file è nell'archivio e la traccia si ricostruisce
 * da lì. Senza questo, tutto il resto è una demo.
 */


/**
 * Quanti frame si aspetta al massimo che le grafiche siano pronte.
 *
 * Non è un ritardo: è il punto oltre il quale si smette di sperare e si
 * dichiara il fallimento. Nel caso normale bastano due o tre giri.
 */
const FRAME_DI_ATTESA = 30;

export default function EditorEvento() {
  const { events, SITE, TOUR_GROUP } = useSiteContent();
  const { archivio, aggiornaStato } = useArchivio();
  const fontPronti = useFontPronti();

  const richiedi = useRichiediTransizione();

  const [bozze, setBozze] = useState([]);
  const [contenuto, setContenuto] = useState(null);
  const [sporco, setSporco] = useState(false);
  const [statoSalvataggio, setStatoSalvataggio] = useState(null);
  const [problemi, setProblemi] = useState([]);
  const [immagini, setImmagini] = useState({});
  const [vociMedia, setVociMedia] = useState([]);
  const [selezionata, setSelezionata] = useState(null);
  const [slotAttivo, setSlotAttivo] = useState("cover");
  const [traccia, setTraccia] = useState(null);
  const [erroreGpx, setErroreGpx] = useState(null);
  const [vista, setVista] = useState("post");
  const [mostraRevisioni, setMostraRevisioni] = useState(false);

  const nodi = useRef(new Map());
  const riferimenti = useRef(new Map());
  /**
   * La lettura sincrona del registro dei problemi, depositata da
   * `FornitoreProblemi`. L'editor sta fuori dal provider e non può usarne il
   * contesto: il ref è il ponte.
   */
  const letturaProblemi = useRef(null);
  /** Il conteggio delle misure tipografiche ancora in sospeso. */
  const misureInSospeso = useRef(null);
  /** Quello che serve a `esegui` e all'attesa, letto quando servono davvero. */
  const avvisiTracciaRif = useRef([]);
  const daMontareRif = useRef([]);
  /** Lo stato come sta nell'archivio: serve a calcolare la revisione. */
  const salvato = useRef(null);

  /** Callback ref stabili: senza la cache il nodo si staccherebbe a ogni render. */
  const registra = (chiave) => {
    if (!riferimenti.current.has(chiave)) {
      riferimenti.current.set(chiave, (el) => {
        if (el) nodi.current.set(chiave, el);
        else nodi.current.delete(chiave);
      });
    }
    return riferimenti.current.get(chiave);
  };

  const evento = useMemo(
    () => events?.find((e) => e.slug === contenuto?.fonte?.slug) || null,
    [events, contenuto],
  );

  /**
   * Quante modifiche sono passate da `aggiorna`.
   *
   * Serve a riconoscere una risposta di salvataggio **superata**: se fra la
   * partenza della scrittura e il suo ritorno il numero è cambiato, nel
   * frattempo si è scritto altro, e applicare il contenuto riletto lo
   * cancellerebbe. Un contatore e non un booleano perché due modifiche
   * consecutive devono restare distinguibili.
   */
  const modificheRif = useRef(0);
  /** Il contenuto corrente, leggibile da una funzione asincrona già partita. */
  const contenutoRif = useRef(null);
  contenutoRif.current = contenuto;

  /** Ogni modifica passa da qui: è così che «non salvato» resta veritiero. */
  const aggiorna = useCallback((fn) => {
    modificheRif.current += 1;
    setContenuto((c) => (c ? fn(c) : c));
    setSporco(true);
    setStatoSalvataggio(null);
  }, []);

  /* ================================================================ *
   * Bozze: elenco, apertura, salvataggio
   * ================================================================ */

  const ricaricaBozze = useCallback(async () => {
    if (!archivio) return;
    setBozze(await archivio.elenca({ categoria: "eventi" }));
  }, [archivio]);

  useEffect(() => {
    ricaricaBozze();
  }, [ricaricaBozze]);

  /**
   * Ricostruisce la traccia dal GPX già nell'archivio.
   *
   * È il punto che rende la persistenza utilizzabile: riaprendo una bozza il
   * file non si ricarica a mano. Se il blob non c'è più — un backup importato
   * senza GPX, o l'archivio ripulito dal browser — lo si dice, invece di
   * mostrare una mappa vuota senza spiegazioni.
   */
  const ricostruisciTraccia = useCallback(async (c) => {
    setErroreGpx(null);
    const rif = c?.mappa?.gpx;
    if (!rif?.idBlob) {
      setTraccia(null);
      return;
    }
    try {
      const blob = await archivio.leggiBlob(rif.idBlob);
      if (!blob) {
        setTraccia(null);
        setErroreGpx(
          `Il file «${rif.nome || rif.idBlob}» non è più nell'archivio: ricaricalo per rifare la mappa.`,
        );
        return;
      }
      const a = analizzaGpx(await blob.text(), rif.nome);
      setTraccia({ ...a, nomeFile: rif.nome });
    } catch (e) {
      setTraccia(null);
      setErroreGpx(`GPX illeggibile: ${e.message}`);
    }
  }, [archivio]);

  /**
   * Scrive nell'archivio, registrando una revisione.
   *
   * `giaRegistrata` serve al ripristino: `ripristinaRevisione()` mette già in
   * cronologia lo stato precedente, e registrarne un'altra qui produceva due
   * voci per un solo gesto — la seconda identica alla prima, con un'etichetta
   * diversa.
   */
  const scriviNellArchivio = useCallback(
    async (daSalvare, { etichetta, giaRegistrata = false } = {}) => {
      /*
       * Due fotografie prese **prima** della scrittura: quante modifiche erano
       * passate e su quale contenuto si stava lavorando. La scrittura e la
       * rilettura sono asincrone, e al ritorno il mondo può essere cambiato:
       * si può aver scritto altro, o aver aperto un'altra bozza. In quei casi
       * applicare il contenuto riletto cancellerebbe lavoro, e azzerare
       * `sporco` direbbe una bugia — la più costosa, perché è quella su cui si
       * decide se avvisare o no.
       */
      const modificheAllInizio = modificheRif.current;
      const idDiPartenza = daSalvare?.id ?? null;

      setStatoSalvataggio("in corso");
      try {
        const conStoria = giaRegistrata
          ? daSalvare
          : registraRevisione(daSalvare, salvato.current, { etichetta });
        const id = await archivio.salva(conStoria);
        // Si rilegge: ciò che si vede è ciò che è sul disco, convalidato.
        const riletto = await archivio.leggi(id);

        const altroContenuto = (contenutoRif.current?.id ?? null) !== idDiPartenza;
        const scrittoNelFrattempo = modificheRif.current !== modificheAllInizio;

        if (altroContenuto || scrittoNelFrattempo) {
          /*
           * Il salvataggio è **riuscito** — quello che gli era stato dato è sul
           * disco — ma non è più l'ultima parola. Non si tocca l'editor e non si
           * dichiara pulito: si aggiornano solo elenco e spazio, e si dice cosa
           * è successo. Restituire `null` sarebbe scorretto quanto il contrario:
           * chi ha chiesto «salva e continua» non deve procedere su una base
           * superata.
           */
          setStatoSalvataggio(
            altroContenuto
              ? "salvataggio completato su un'altra bozza: riprova su questa"
              : "salvato, ma nel frattempo hai modificato altro: salva di nuovo",
          );
          await ricaricaBozze();
          await aggiornaStato();
          return null;
        }

        setContenuto(riletto);
        // Il riferimento segue subito, senza aspettare il render: il controllo
        // finale qui sotto deve poter confrontare l'identità di *adesso*.
        contenutoRif.current = riletto;
        salvato.current = riletto;
        setSporco(false);
        setStatoSalvataggio(`salvato alle ${new Date().toLocaleTimeString("it-IT")}`);
        await ricaricaBozze();
        await aggiornaStato();

        /*
         * Il salvataggio non finisce con la rilettura: aggiornare elenco e
         * spazio sono due attese come le altre, e in mezzo si può scrivere o
         * aprire un'altra bozza. Il controllo di prima non le copriva, e quel
         * che tornava da qui autorizzava la transizione: la battuta arrivata
         * durante l'ultimo aggiornamento non era nell'archivio e veniva
         * sovrascritta dall'azione.
         *
         * Questo è l'ultimo controllo, e dev'essere l'ultima istruzione prima
         * del ritorno: da qui in poi non c'è più nessuna attesa fino all'avvio
         * dell'azione — solo microtask — e nessun evento di tastiera può
         * inserirsi. Non si tocca l'editor: ciò che si è scritto resta dov'è,
         * `aggiorna` ha già rimesso «non salvato», e si dice soltanto perché
         * non si prosegue.
         */
        const altroDopo = (contenutoRif.current?.id ?? null) !== riletto.id;
        const scrittoDopo = modificheRif.current !== modificheAllInizio;
        if (altroDopo || scrittoDopo) {
          setStatoSalvataggio(
            altroDopo
              ? "salvataggio completato su un'altra bozza: riprova su questa"
              : "salvato, ma nel frattempo hai modificato altro: salva di nuovo",
          );
          return null;
        }
        return riletto;
      } catch (e) {
        setStatoSalvataggio(`non salvato: ${e.message}`);
        return null;
      }
    },
    [archivio, ricaricaBozze, aggiornaStato],
  );

  /*
   * La guardia che il guscio interroga prima di ogni transizione.
   *
   * Registrata una volta e con lo stato letto fresco: `useRegistraGuardia`
   * tiene un riferimento aggiornato a ogni render, così non si registra di
   * nuovo a ogni battuta di tasto. `salva` riporta se la persistenza è
   * **riuscita** — `scriviNellArchivio` restituisce `null` quando fallisce o
   * quando la risposta è superata — ed è quel booleano a decidere se la
   * transizione può proseguire.
   */
  /*
   * L'esportazione in corso, per la guardia. `occupato` viene dal ciclo di
   * export, dichiarato più sotto: lo si legge da un riferimento, che la guardia
   * può interrogare quando serve senza dipendere dall'ordine delle
   * dichiarazioni.
   */
  const esportInCorsoRif = useRef(false);

  useRegistraGuardia({
    sporco: () => sporco,
    salva: async () => Boolean(await scriviNellArchivio(contenutoRif.current)),
    /*
     * Un editor pulito che sta esportando non ha niente da salvare, ma smontarlo
     * lascerebbe la cattura a metà: «occupato» è una domanda diversa da
     * «sporco», e chi cambia rubrica o pagina la fa separatamente.
     */
    occupato: () => esportInCorsoRif.current,
    etichetta: "Questa azione",
  });

  /*
   * L'avviso del browser prima di lasciare la pagina.
   *
   * Solo quando c'è lavoro non salvato: registrarlo sempre farebbe comparire
   * la richiesta di conferma anche a editor pulito, e la gente impara a
   * ignorarla. Il listener si rimuove appena `sporco` torna falso, non solo
   * allo smontaggio.
   *
   * Copre la chiusura della scheda, il ricarico e la navigazione fuori
   * dall'applicazione. **Non** copre la navigazione interna del router: il
   * router pubblico non è nel perimetro di questo capitolo e non è stato
   * toccato.
   */
  useEffect(() => {
    if (!sporco) return undefined;
    const avvisa = (e) => {
      e.preventDefault();
      // Il testo lo decide il browser: quello fornito qui viene ignorato dai
      // browser moderni, ma `returnValue` è ancora ciò che accende l'avviso.
      e.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", avvisa);
    return () => window.removeEventListener("beforeunload", avvisa);
  }, [sporco]);

  /** Sostituisce il contenuto corrente. Non chiede niente: lo fa chi la chiama. */
  const apriBozzaSenzaChiedere = useCallback(
    async (id) => {
      /*
       * Fra la richiesta all'archivio e la sua risposta si può scrivere: il
       * dialogo è già chiuso, l'editor risponde di nuovo alla tastiera, e
       * applicare la bozza letta cancellerebbe quelle battute senza che
       * nessuno l'abbia chiesto. È la stessa finestra che il salvataggio già
       * difende, e si difende allo stesso modo: con il contatore.
       */
      const modificheAllInizio = modificheRif.current;
      const c = await archivio.leggi(id);
      if (!c) return;
      if (modificheRif.current !== modificheAllInizio) {
        setStatoSalvataggio(
          "apertura annullata: nel frattempo hai modificato questa bozza",
        );
        // Si lancia, e non si ritorna in silenzio: chi ha chiesto la
        // transizione deve sapere che **non** è avvenuta.
        throw new Error("apertura annullata: modifiche sopraggiunte");
      }
      modificheRif.current += 1;
      setContenuto(c);
      salvato.current = c;
      setSporco(false);
      setStatoSalvataggio(null);
      setProblemi([]);
      setMostraRevisioni(false);
      await ricostruisciTraccia(c);
    },
    [archivio, ricostruisciTraccia],
  );

  /*
   * Aprire un'altra bozza **sostituisce** il contenuto in memoria: è una
   * transizione come cambiare rubrica, e va protetta allo stesso modo. Prima
   * questa riga buttava via il lavoro non salvato senza dire nulla.
   */
  const apriBozza = useCallback(
    (id) => richiedi(() => apriBozzaSenzaChiedere(id), { etichetta: "Aprire un'altra bozza" }),
    [richiedi, apriBozzaSenzaChiedere],
  );

  const nuovoDaEventoSenzaChiedere = (ev) => {
    const base = contenutoVuoto({ categoria: "eventi", formato: "post" });
    const importato = daEvento(ev, {
      tourGroup: TOUR_GROUP?.label,
      urlBase: "https://www.sardegnatrailavventura.it",
      whatsapp: SITE?.telefono?.display,
    });
    const nuovo = {
      ...base,
      titolo: importato.fattuali.nome,
      fonte: importato.fonte,
      fattuali: { ...base.fattuali, ...importato.fattuali },
      editoriale: {
        ...base.editoriale,
        ...importato.editoriale,
        // Niente highlight generici: preset per l'evento che ne ha uno, oppure
        // i punti di interesse che il sito dichiara. Mai testi di un altro tour.
        highlight: highlightIniziali(importato.fattuali, importato.fonte.slug),
        // Vuoto se l'evento non ha un preset: il pre-flight lo segnalerà.
        kicker: kickerIniziale(importato.fonte.slug),
      },
      media: { cover: null, esperienza: [null, null, null, null], sfondi: {} },
    };
    modificheRif.current += 1;
    setContenuto(nuovo);
    salvato.current = null;
    setSporco(true);
    setStatoSalvataggio(null);
    setTraccia(null);
    setErroreGpx(null);
    setProblemi([]);
    setMostraRevisioni(false);
  };

  /*
   * Creare da un altro evento sostituisce il contenuto corrente esattamente
   * come aprire un'altra bozza: stessa protezione.
   */
  const nuovoDaEvento = (ev) =>
    richiedi(() => nuovoDaEventoSenzaChiedere(ev), { etichetta: "Creare una bozza da un altro evento" });

  /*
   * Eliminare è distruttivo quanto sostituire, e più definitivo: non c'è un
   * annulla. Era però l'unico gesto rimasto fuori dal contratto — cancellava
   * nell'archivio e poi decideva che cosa svuotare guardando il contenuto
   * catturato **prima** dell'attesa. Due modi di perdere lavoro: buttare via
   * modifiche non salvate senza chiedere, e svuotare una bozza diversa da
   * quella cancellata, se nel frattempo se ne apriva un'altra.
   *
   * Non passa da `richiedi`: quel dialogo offre «Salva e continua», che qui
   * significherebbe salvare proprio ciò che si sta per cancellare. Con lavoro
   * non salvato su quella bozza l'eliminazione si **rifiuta**, dicendo perché;
   * per eliminarla si salva o si scarta prima, deliberatamente.
   */
  const eliminazioneRif = useRef(null);
  const [eliminando, setEliminando] = useState(null);

  const eliminaBozza = async (id) => {
    // Una alla volta: due clic non devono diventare due cancellazioni. Il
    // pulsante si disabilita, ma la difesa non può stare in un attributo.
    if (eliminazioneRif.current) return;

    if (contenuto?.id === id && sporco) {
      setStatoSalvataggio("non eliminata: ci sono modifiche non salvate su questa bozza");
      return;
    }

    const modificheAllInizio = modificheRif.current;
    eliminazioneRif.current = id;
    setEliminando(id);
    /*
     * Il blocco copre **tutta** l'operazione, ricaricamento compreso, e si
     * rilascia sempre. Liberarlo prima del ricaricamento lascerebbe una
     * finestra in cui un secondo clic ricancella; non rilasciarlo su errore lo
     * chiuderebbe per sempre.
     */
    try {
      try {
        await archivio.elimina(id);
      } catch (e) {
        // Un archivio che rifiuta è un esito, non una rejection che esce da un
        // gestore di clic e non la raccoglie nessuno.
        setStatoSalvataggio(`non eliminata: ${e.message}`);
        return;
      }

      /*
       * Dopo l'attesa si guarda il contenuto di **adesso**, non quello catturato
       * al clic: nel frattempo si può aver aperto un'altra bozza, e svuotare
       * quella sarebbe cancellare lavoro che nessuno ha chiesto di cancellare.
       */
      if (contenutoRif.current?.id === id) {
        const scrittoNelFrattempo = modificheRif.current !== modificheAllInizio;
        // Una risposta di salvataggio ancora in volo su questa bozza è ormai
        // superata: il contatore la invalida.
        modificheRif.current += 1;
        salvato.current = null;
        if (scrittoNelFrattempo) {
          /*
           * Si è scritto mentre spariva. L'archivio non ce l'ha più, la memoria
           * sì: svuotare adesso perderebbe quelle battute in silenzio. Si tiene
           * quello che c'è, dichiarandolo non salvato — perché non lo è più.
           */
          setSporco(true);
          setStatoSalvataggio(
            "bozza eliminata dall'archivio: quello che hai scritto è ancora qui, ma non è salvato",
          );
        } else {
          setContenuto(null);
          contenutoRif.current = null;
          setSporco(false);
          setStatoSalvataggio(null);
          setTraccia(null);
        }
      }

      try {
        await ricaricaBozze();
      } catch (e) {
        /*
         * Anche ricaricare l'elenco è una chiamata all'archivio, e può
         * rifiutare. Ma la cancellazione **è** riuscita: dire «non eliminata»
         * sarebbe falso e manderebbe a riprovare su un record che non c'è più.
         * Qui è soltanto l'elenco a essere rimasto indietro, e l'editor già
         * riallineato non si tocca. Il messaggio si aggiunge a quello che
         * c'era, invece di coprirlo: sapere che il lavoro è ancora in memoria
         * conta più che sapere dell'elenco.
         */
        setStatoSalvataggio((precedente) =>
          precedente
            ? `${precedente} — e l'elenco non si è aggiornato: ${e.message}`
            : `bozza eliminata, ma l'elenco non si è aggiornato: ${e.message}`,
        );
      }
    } finally {
      eliminazioneRif.current = null;
      setEliminando(null);
    }
  };

  const ripristina = async (n) => {
    // La revisione la mette `ripristinaRevisione`, con l'etichetta giusta:
    // qui si salva soltanto.
    const r = ripristinaRevisione(contenuto, n);
    const riletto = await scriviNellArchivio(r, { giaRegistrata: true });
    if (riletto) await ricostruisciTraccia(riletto);
    setMostraRevisioni(false);
  };

  const scostamenti = useMemo(
    () => (contenuto && evento ? confrontaConLaFonte(contenuto, evento) : { allineato: true, scostamenti: [] }),
    [contenuto, evento],
  );

  /* ================================================================ *
   * Media
   * ================================================================ */

  const ricaricaMedia = useCallback(async () => {
    if (!archivio) return;
    const elenco = await archivio.elencaMedia();
    setVociMedia(elenco);
    const mappa = {};
    for (const v of elenco) {
      const u = await archivio.urlTemporaneo(v.id);
      if (u) mappa[v.id] = u;
    }
    setImmagini(mappa);
  }, [archivio]);

  useEffect(() => {
    ricaricaMedia();
  }, [ricaricaMedia]);

  const assegna = () => {
    if (!selezionata || !contenuto) return;
    const rif = { idBlob: selezionata, zoom: 1, x: 0.5, y: 0.5 };
    aggiorna((c) => ({ ...c, media: scriviSlot(c.media, slotAttivo, rif) }));
  };

  const ritaglioAttivo = useMemo(
    () => (contenuto ? leggiSlot(contenuto.media, slotAttivo) : null),
    [contenuto, slotAttivo],
  );

  const cambiaRitaglio = (nuovo) =>
    aggiorna((c) => ({ ...c, media: scriviSlot(c.media, slotAttivo, nuovo) }));

  /* ================================================================ *
   * GPX: la geometria viene solo dal file
   * ================================================================ */

  const caricaGpx = async (file) => {
    setErroreGpx(null);
    try {
      const a = analizzaGpx(await file.text(), file.name);
      if (!a.segmenti.length) throw new Error("Il file non contiene una traccia.");
      const idBlob = await archivio.salvaBlob("gpx", file, { nome: file.name });
      setTraccia({ ...a, nomeFile: file.name });
      aggiorna((c) => ({
        ...c,
        mappa: {
          ...c.mappa,
          gpx: { idBlob, nome: file.name, byte: file.size },
          localita: a.waypoint.slice(0, 10).map((w, i) => ({ id: `w-${i}`, ...w })),
        },
      }));
      await aggiornaStato();
    } catch (e) {
      setErroreGpx(e.message);
    }
  };

  /**
   * Il profilo ricavato dalla traccia, solo per spiegare l'interruttore.
   *
   * Non serve a disegnare — quello lo fa il template — ma a dire in anticipo
   * che cosa succederà: se le quote mancano, l'utente lo scopre qui e non
   * davanti a un'esportazione bloccata.
   */
  const profiloTraccia = useMemo(
    () => (traccia ? profiloAltimetrico(traccia.segmenti) : null),
    [traccia],
  );

  /**
   * La traccia caricata e i chilometri dichiarati devono somigliarsi.
   *
   * Una traccia da 93 km non rappresenta un evento da 550: la slide del
   * percorso mostrerebbe un pezzo di viaggio spacciato per il viaggio. È un
   * avviso, non una correzione: il dato del sito non si tocca e la traccia non
   * si allunga.
   */
  const avvisiTraccia = useMemo(() => {
    if (!traccia || !contenuto) return [];
    const dichiarati = Number.parseFloat(String(contenuto.fattuali?.km || "").replace(",", "."));
    const misurati = traccia.metriche?.distanzaKm;
    if (!Number.isFinite(dichiarati) || !Number.isFinite(misurati) || !dichiarati) return [];
    const scarto = Math.abs(misurati - dichiarati) / dichiarati;
    if (scarto <= 0.1) return [];
    return [{
      chiave: "gpx-distanza",
      livello: "avviso",
      messaggio:
        `La traccia misura ${misurati.toFixed(1)} km, l'evento dichiara ${contenuto.fattuali.km}: ` +
        "la slide del percorso mostrerebbe un tracciato che non corrisponde al viaggio.",
    }];
  }, [traccia, contenuto]);

  /* ================================================================ *
   * Caption
   * ================================================================ */

  const provider = useMemo(() => creaProviderManuale(), []);
  const fatti = useMemo(() => (contenuto ? estraiFattuali(contenuto) : null), [contenuto]);
  const discordanze = useMemo(
    () => (contenuto && fatti ? verificaFattuale(contenuto.editoriale.caption.testo, fatti) : []),
    [contenuto, fatti],
  );
  const [erroreCaption, setErroreCaption] = useState(null);

  /**
   * Genera o rigenera la caption.
   *
   * Il lavoro vero sta in `motori/caption/rigenera.js`: qui si chiama e si
   * scrive il risultato. Al provider vanno i fatti congelati, i dati editoriali
   * e i paragrafi bloccati — e al ritorno i bloccati sono di nuovo al loro
   * posto, qualunque cosa il provider abbia risposto.
   */
  const generaCaption = async () => {
    setErroreCaption(null);
    try {
      const esito = await rigeneraCaption({ provider, contenuto });
      aggiorna((c) => ({
        ...c,
        editoriale: {
          ...c.editoriale,
          caption: { ...c.editoriale.caption, testo: esito.testo },
        },
      }));
    } catch (e) {
      setErroreCaption(e.message);
    }
  };

  /** Scrive un campo del ramo editoriale. Passa da `aggiorna`, quindi sporca. */
  const scriviEditoriale = (campo, valore) =>
    aggiorna((c) => ({ ...c, editoriale: { ...c.editoriale, [campo]: valore } }));

  /** Scrive un campo di primo livello: stato del contenuto, data prevista. */
  const scriviRadice = (campo, valore) => aggiorna((c) => ({ ...c, [campo]: valore }));

  /**
   * Modifica un highlight.
   *
   * Toccando titolo o descrizione l'origine diventa «manuale»: una voce
   * derivata dai punti di interesse del sito, una volta riscritta, non è più
   * derivata — e sapere quali voci sono ancora da rileggere è il motivo per cui
   * l'origine esiste.
   */
  const scriviHighlight = (indice, campo, valore) =>
    aggiorna((c) => {
      const highlight = [...(c.editoriale.highlight || [])];
      const voce = highlight[indice];
      if (!voce) return c;
      highlight[indice] = { ...voce, [campo]: valore, origine: "manuale" };
      return { ...c, editoriale: { ...c.editoriale, highlight } };
    });

  const aggiungiHighlight = () =>
    aggiorna((c) => {
      const highlight = [...(c.editoriale.highlight || [])];
      if (highlight.length >= 4) return c;
      highlight.push({ id: `h-${Date.now()}`, titolo: "", descrizione: "", origine: "manuale" });
      return { ...c, editoriale: { ...c.editoriale, highlight } };
    });

  const togliHighlight = (indice) =>
    aggiorna((c) => ({
      ...c,
      editoriale: {
        ...c.editoriale,
        highlight: (c.editoriale.highlight || []).filter((_, i) => i !== indice),
      },
    }));

  const bloccaParagrafo = (i) =>
    aggiorna((c) => {
      const b = c.editoriale.caption.paragrafiBloccati || [];
      const nuovi = b.includes(i) ? b.filter((x) => x !== i) : [...b, i];
      return {
        ...c,
        editoriale: { ...c.editoriale, caption: { ...c.editoriale.caption, paragrafiBloccati: nuovi } },
      };
    });

  /* ================================================================ *
   * Pre-flight
   * ================================================================ */

  const tuttiIProblemi = useMemo(() => [...problemi, ...avvisiTraccia], [problemi, avvisiTraccia]);

  /**
   * I problemi **adesso**, non quelli dell'ultimo render.
   *
   * `problemi` è uno stato alimentato con 80 ms di raggruppamento: perfetto per
   * ridisegnare il pannello, sbagliato per decidere se esportare. Le grafiche
   * del pacchetto vengono montate fuori schermo e il pre-flight gira subito
   * dopo: uno sforo che vive solo in una Story nascosta nasce **dopo** che la
   * richiesta è partita, e in quello stato non c'è ancora.
   */
  const problemiCorrenti = useCallback(
    () => [...(letturaProblemi.current?.() || []), ...avvisiTracciaRif.current],
    [],
  );

  /**
   * Attende che si possa decidere, e dice se ci è riuscita.
   *
   * Tre condizioni, tutte verificabili, nessuna basata sul tempo:
   *
   * 1. **i nodi esistono** — ogni grafica richiesta è nel DOM;
   * 2. **nessuna misura è in sospeso** — ogni `TestoAdattivo` montato ha
   *    misurato davvero, coi font veri. È la condizione che due letture vuote
   *    consecutive non sanno dare: un registro vuoto perché nessuno ha ancora
   *    misurato è indistinguibile da un registro vuoto perché niente sfora;
   * 3. **il registro non cambia più** — due letture consecutive coincidono.
   *
   * Il giro è limitato, e **la scadenza è un fallimento, non un via libera**.
   * Prima usciva in silenzio e l'esportazione proseguiva come se tutto fosse a
   * posto: si producevano quindici PNG senza sapere se il pre-flight avesse
   * davanti lo stato completo. Ora chi chiama riceve `pronto: false` col
   * motivo, e non si fotografa niente.
   */
  const attendiPronto = useCallback(async () => {
    const stato = () => ({
      mancanti: daMontareRif.current.filter((v) => !nodi.current.get(`pacco-${v}`)),
      misure: misureInSospeso.current?.() ?? 0,
      registro: JSON.stringify(problemiCorrenti()),
    });

    let precedente = null;
    let ultimo = stato();
    for (let giro = 0; giro < FRAME_DI_ATTESA; giro += 1) {
      ultimo = stato();
      if (!ultimo.mancanti.length && ultimo.misure === 0 && ultimo.registro === precedente) {
        return { pronto: true };
      }
      precedente = ultimo.registro;
      await attendiUnFrame();
    }

    ultimo = stato();
    return {
      pronto: false,
      mancanti: ultimo.mancanti,
      misureInSospeso: ultimo.misure,
      registroInMovimento: ultimo.registro !== precedente,
      frame: FRAME_DI_ATTESA,
    };
  }, [problemiCorrenti]);

  const controllo = useMemo(() => {
    if (!contenuto) return null;
    const formato = vista === "story" ? "story" : vista === "carosello" ? "carosello" : "post";
    return preflight({
      contenuto: { ...contenuto, formato },
      vociMedia,
      problemi: tuttiIProblemi,
      formato,
    });
    // fontPronti non è usato nel corpo ma cambia l'esito del controllo font.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contenuto, vociMedia, tuttiIProblemi, vista, fontPronti]);

  /* ================================================================ *
   * Esportazione
   * ================================================================ */

  /**
   * Gli elementi della vista corrente, presi dai nodi **fuori schermo**.
   *
   * Non dal nodo dell'anteprima: quello sta dentro un antenato con
   * `transform: scale()`, e html2canvas lo fotografa applicando quella scala —
   * il PNG usciva col contenuto disegnato al 40% nell'angolo, su una tela
   * corretta di 1080×1350. Il difetto non si vedeva perché l'anteprima è
   * giusta: si vede solo aprendo il file esportato.
   *
   * L'esportazione del pacchetto usava già i nodi fuori schermo, ed è per
   * questo che le sue grafiche erano corrette. Ora ci passano entrambe: un solo
   * percorso di cattura, nessuna differenza da tenere allineata.
   */
  const elementiVista = useCallback(() => {
    if (vista === "carosello") {
      return SLIDE_CAROSELLO.map((s) => ({
        id: s.id, nome: s.file, formato: "post", nodo: nodi.current.get(`pacco-${s.id}`),
      }));
    }
    if (vista === "story") {
      return SCHERMATE.map((s) => ({
        id: `story-${s.id}`, nome: s.file, formato: "story", nodo: nodi.current.get(`pacco-story-${s.id}`),
      }));
    }
    return [{ id: "post", nome: "post.png", formato: "post", nodo: nodi.current.get("pacco-post") }];
  }, [vista]);

  /**
   * Il pacchetto ha bisogno che tutte e quindici le grafiche esistano nel DOM alla
   * loro misura reale. Si montano fuori schermo, si aspetta che il browser
   * abbia disegnato, poi si fotografa: due fasi, perché lo stato React non è
   * disponibile nello stesso giro in cui lo si imposta.
   */
  /**
   * Il coordinamento del lavoro vive in `useLavoroExport`.
   *
   * Qui resta solo ciò che è dell'editor: quali nodi montare e come catturarli.
   * `esegui` viene chiamato quando le grafiche fuori schermo sono montate e
   * disegnate, e legge lo stato al momento dell'uso — non alla creazione della
   * richiesta.
   */
  const esegui = useCallback(
    async ({ cosa, conferma, lavoro, onAvanzamento }) => {
      const elementi = cosa === "pacchetto"
        ? PACCHETTO.map((p) => ({ ...p, nodo: nodi.current.get(`pacco-${p.id}`) }))
        : elementiVista();
      onAvanzamento({ fatti: 0, totale: elementi.length, corrente: "avvio" });

      const comune = {
        elementi,
        vociMedia,
        // Letti adesso, non alla creazione della richiesta: è la differenza
        // fra vedere lo sforo di una Story nascosta e non vederlo.
        problemi: problemiCorrenti(),
        // Da 6.3N la conferma porta l'impronta della verifica letta, non un
        // booleano: il significato dei controlli EVENTI non cambia.
        conferma,
        caption: contenuto.editoriale.caption.testo,
        lavoro,
        onAvanzamento,
      };

      return cosa === "pacchetto"
        ? esportaPacchetto({ ...comune, contenuto })
        : esporta({
            ...comune,
            elementi: elementi.filter((e) => e.nodo),
            contenuto: { ...contenuto, formato: vista === "carosello" ? "carosello" : vista },
          });
    },
    [contenuto, vociMedia, vista, elementiVista, problemiCorrenti],
  );

  const {
    richiesta, avanzamento, daConfermare, occupato, chiedi: chiediExport, annulla, chiudiConferma,
  } = useLavoroExport({ esegui, attendiPronto });

  /* Allinea il riferimento che la guardia legge, e lo annuncia a chi ascolta. */
  esportInCorsoRif.current = occupato;
  useEffect(() => {
    annunciaOccupazione();
  }, [occupato]);


  /**
   * Quali grafiche montare fuori schermo.
   *
   * Per il pacchetto tutte e quindici; per la vista corrente solo quelle che
   * servono, così un singolo PNG non paga il montaggio degli altri quattordici.
   */
  const daMontare = useMemo(() => {
    if (!richiesta) return [];
    if (richiesta.cosa === "pacchetto") return PACCHETTO.map((p) => p.id);
    if (vista === "carosello") return SLIDE_CAROSELLO.map((s) => s.id);
    if (vista === "story") return SCHERMATE.map((s) => `story-${s.id}`);
    return ["post"];
  }, [richiesta, vista]);

  // Aggiornati a ogni render: `esegui` e l'attesa li leggono quando servono.
  useEffect(() => {
    avvisiTracciaRif.current = avvisiTraccia;
    daMontareRif.current = daMontare;
  });

  /* ================================================================ */

  if (!events?.length) {
    return <p className="font-body text-sm text-granite-mist/60">Nessun evento disponibile dal sito.</p>;
  }

  return (
    <div className="space-y-6">
      {/* ---- bozze salvate e creazione ---- */}
      <section className="border border-[var(--border-on-dark)] p-4">
        <h3 className="mb-3 flex items-center gap-2 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
          <FolderOpen size={13} aria-hidden="true" />
          Bozze nell&apos;archivio · {bozze.length}
        </h3>
        {bozze.length === 0 ? (
          <p className="mb-4 font-body text-xs text-granite-mist/45">
            Nessuna bozza salvata. Ne resta una nell&apos;archivio del browser appena premi «Salva».
          </p>
        ) : (
          <ul className="mb-4 divide-y divide-[var(--border-on-dark)]">
            {bozze.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2">
                <button
                  type="button"
                  onClick={() => apriBozza(b.id)}
                  className={`min-w-0 flex-1 text-left font-body text-xs transition-colors hover:text-[var(--accent-soft)] ${
                    contenuto?.id === b.id ? "text-[var(--accent-soft)]" : "text-granite-mist/70"
                  }`}
                >
                  <span className="block truncate">{b.titolo}</span>
                  <span className="block font-body text-[10px] text-granite-mist/40">
                    {b.stato} · {new Date(b.modificato).toLocaleString("it-IT")}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => eliminaBozza(b.id)}
                  disabled={eliminando === b.id}
                  title="Elimina la bozza"
                  className="flex-none p-1 text-granite-mist/40 transition-colors hover:text-[#E2857A] disabled:opacity-40"
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <h4 className="mb-2 flex items-center gap-2 font-button text-[10px] uppercase tracking-[0.22em] text-granite-mist/45">
          <FilePlus2 size={12} aria-hidden="true" />
          Nuova bozza da un evento del sito
        </h4>
        <div className="flex flex-wrap gap-2">
          {events.map((e) => (
            <button
              key={e.slug}
              type="button"
              onClick={() => nuovoDaEvento(e)}
              className="border border-[var(--border-on-dark)] px-3 py-2 font-body text-xs text-granite-mist/70 transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-soft)]"
            >
              {e.name}
              {haPreset(e.slug) && <span className="ml-1.5 text-[var(--accent-soft)]" title="Ha un preset editoriale">·</span>}
            </button>
          ))}
        </div>

        {contenuto && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--border-on-dark)] pt-3">
            <button
              type="button"
              onClick={() => scriviNellArchivio(contenuto)}
              disabled={statoSalvataggio === "in corso"}
              className="btn-mech inline-flex items-center gap-2 bg-[var(--cta)] px-4 py-2 text-xs text-[var(--cta-text)] disabled:opacity-40"
            >
              <Save size={13} aria-hidden="true" />
              Salva la bozza
            </button>
            <span className="font-body text-[11px] text-granite-mist/50">
              {sporco ? (
                <>
                  <span style={{ color: COLORI.accentoEventi }}>modifiche non salvate</span>
                  {/*
                    Con l'editor sporco lo stato del salvataggio veniva
                    inghiottito: si leggeva soltanto «modifiche non salvate». Ma
                    è proprio lì che serve, perché un salvataggio fallito lascia
                    l'editor sporco e il motivo restava invisibile. Mentre è
                    sporco, ogni stato diverso da «in corso» è un problema.
                  */}
                  {statoSalvataggio && (
                    <span
                      className="ml-2"
                      style={
                        statoSalvataggio === "in corso"
                          ? undefined
                          : { color: COLORI.accentoEventi }
                      }
                    >
                      · {statoSalvataggio}
                    </span>
                  )}
                </>
              ) : (
                statoSalvataggio || "allineata all'archivio"
              )}
            </span>
            {contenuto.versioni?.length > 0 && (
              <button
                type="button"
                onClick={() => setMostraRevisioni((v) => !v)}
                className="ml-auto inline-flex items-center gap-1.5 border border-[var(--border-on-dark)] px-2 py-1 font-button text-[9px] uppercase tracking-[0.14em] text-granite-mist/60 transition-colors hover:border-[var(--accent)]"
              >
                <History size={11} aria-hidden="true" />
                {contenuto.versioni.length} revisioni
              </button>
            )}
          </div>
        )}

        {mostraRevisioni && contenuto && (
          <ul className="mt-3 divide-y divide-[var(--border-on-dark)] border border-[var(--border-on-dark)]">
            {elencoRevisioni(contenuto).map((r) => (
              <li key={r.n} className="flex items-center gap-3 px-3 py-2">
                <span className="font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/40">
                  v{r.n}
                </span>
                <span className="min-w-0 flex-1 truncate font-body text-xs text-granite-mist/65">
                  {r.etichetta}
                  <span className="ml-2 text-granite-mist/35">
                    {new Date(r.quando).toLocaleString("it-IT")}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => ripristina(r.n)}
                  disabled={!r.ripristinabile}
                  title={r.ripristinabile ? "Torna a questo stato" : "Punto di creazione: non contiene uno stato"}
                  className="inline-flex flex-none items-center gap-1.5 border border-[var(--border-on-dark)] px-2 py-1 font-button text-[9px] uppercase tracking-[0.14em] text-granite-mist/60 transition-colors hover:border-[var(--accent)] disabled:opacity-30"
                >
                  <RotateCcw size={10} aria-hidden="true" />
                  Ripristina
                </button>
              </li>
            ))}
          </ul>
        )}

        {contenuto && (
          <p className="mt-3 font-body text-xs text-granite-mist/50">
            Dati fattuali dal sito · {contenuto.fonte.slug}
            {!scostamenti.allineato && (
              <span style={{ color: COLORI.accentoEventi }}>
                {" "}· il sito è cambiato: {scostamenti.scostamenti.map((s) => s.nome).join(", ")}
              </span>
            )}
          </p>
        )}
      </section>

      {!contenuto ? (
        <div className="space-y-2">
          <p className="font-body text-sm text-granite-mist/55">
            Apri una bozza o creane una da un evento per cominciare.
          </p>
          {/*
            A editor vuoto la barra di salvataggio non c'è, e con lei sparirebbe
            l'unico posto dove si leggono gli esiti. Ma è proprio un'eliminazione
            a svuotare l'editor: il suo messaggio deve avere dove comparire.
          */}
          {statoSalvataggio && (
            <p className="font-body text-xs" style={{ color: COLORI.accentoEventi }}>
              {statoSalvataggio}
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
          {/* ---- colonna sinistra: media, GPX, caption ---- */}
          <div className="space-y-5">
            {/* ---- dati fattuali: si leggono, non si scrivono ---- */}
            <section className="border border-[var(--border-on-dark)] p-4">
              <h3 className="mb-1 flex items-center gap-2 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                <Database size={13} aria-hidden="true" />
                Dati dal sito
              </h3>
              <p className="mb-3 font-body text-[10px] leading-snug text-granite-mist/40">
                Sola lettura. Si cambiano su TinaCMS: qui una seconda copia
                modificabile diventerebbe una seconda verità.
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 font-body text-[11px]">
                {[
                  ["Nome", contenuto.fattuali.nome],
                  ["Prezzo", contenuto.fattuali.prezzo],
                  ["Percorso", contenuto.fattuali.km],
                  ["Sterrato", contenuto.fattuali.sterrato],
                  ["Durata", contenuto.fattuali.durata],
                  ["Livello", contenuto.fattuali.livello],
                  ["Partenza", contenuto.fattuali.partenza],
                  ["Dal", contenuto.fattuali.dataInizio],
                  ["Al", contenuto.fattuali.dataFine],
                  ["Gruppo", contenuto.fattuali.partecipantiMin && `${contenuto.fattuali.partecipantiMin}–${contenuto.fattuali.partecipantiMax}`],
                ].map(([etichetta, valore]) => (
                  <div key={etichetta} className="min-w-0">
                    <dt className="font-button text-[9px] uppercase tracking-[0.16em] text-granite-mist/35">
                      {etichetta}
                    </dt>
                    <dd className="truncate text-granite-mist/70" title={valore || "—"}>
                      {valore || "—"}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* ---- testi editoriali: qui si scrive ---- */}
            <section className="border border-[var(--border-on-dark)] p-4">
              <h3 className="mb-3 flex items-center gap-2 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                <Pencil size={13} aria-hidden="true" />
                Testi editoriali
              </h3>
              <div className="space-y-3">
                <Campo etichetta="Titolo breve" aiuto="Quello che entra nella grafica: il nome del sito è spesso troppo lungo.">
                  <input
                    type="text"
                    value={contenuto.editoriale.titoloBreve}
                    onChange={(e) => scriviEditoriale("titoloBreve", e.target.value)}
                    className={CLASSE_CAMPO}
                  />
                </Campo>

                <Campo etichetta="Kicker" aiuto="La riga spaziata sopra il titolo, accanto alla barra in accento. Vuota: il blocco non compare.">
                  <input
                    type="text"
                    value={contenuto.editoriale.kicker}
                    onChange={(e) => scriviEditoriale("kicker", e.target.value)}
                    placeholder="NORD SARDEGNA · GALLURA"
                    className={CLASSE_CAMPO}
                  />
                </Campo>

                <Campo etichetta="Claim" aiuto="Una riga sotto il titolo, in maiuscoletto spaziato.">
                  <textarea
                    rows={2}
                    value={contenuto.editoriale.claim}
                    onChange={(e) => scriviEditoriale("claim", e.target.value)}
                    className={CLASSE_CAMPO}
                  />
                </Campo>

                <Campo etichetta="Frase dei numeri" aiuto="Il titolo della schermata 02 della Story, e la chiusura della slide 02 del carosello.">
                  <textarea
                    rows={2}
                    value={contenuto.editoriale.fraseNumeri}
                    onChange={(e) => scriviEditoriale("fraseNumeri", e.target.value)}
                    className={CLASSE_CAMPO}
                  />
                </Campo>

                <Campo etichetta="Descrizione" aiuto="Chiude la schermata 02 della Story, sotto la griglia dei numeri. Fa anche da contesto alla caption.">
                  <textarea
                    rows={3}
                    value={contenuto.editoriale.descrizione}
                    onChange={(e) => scriviEditoriale("descrizione", e.target.value)}
                    className={CLASSE_CAMPO}
                  />
                </Campo>

                <div className="grid grid-cols-2 gap-3">
                  <Campo etichetta="CTA">
                    <input
                      type="text"
                      value={contenuto.editoriale.cta}
                      onChange={(e) => scriviEditoriale("cta", e.target.value)}
                      className={CLASSE_CAMPO}
                    />
                  </Campo>
                  <Campo etichetta="Posti">
                    <select
                      value={contenuto.editoriale.statoPosti}
                      onChange={(e) => scriviEditoriale("statoPosti", e.target.value)}
                      className={CLASSE_CAMPO}
                    >
                      {STATI_POSTI.map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </Campo>
                </div>

                <Campo etichetta="WhatsApp" aiuto="Compare nel piede della schermata 06 della Story e nella fascia CTA della slide 08.">
                  <input
                    type="text"
                    value={contenuto.editoriale.whatsapp}
                    onChange={(e) => scriviEditoriale("whatsapp", e.target.value)}
                    className={CLASSE_CAMPO}
                  />
                </Campo>
              </div>
            </section>

            {/* ---- highlight della slide 05 ---- */}
            <section className="border border-[var(--border-on-dark)] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                  Highlight · {(contenuto.editoriale.highlight || []).length} di 4
                </h3>
                {(contenuto.editoriale.highlight || []).length < 4 && (
                  <button
                    type="button"
                    onClick={aggiungiHighlight}
                    className="border border-[var(--border-on-dark)] px-2 py-1 font-button text-[9px] uppercase tracking-[0.14em] text-granite-mist/60 transition-colors hover:border-[var(--accent)]"
                  >
                    Aggiungi
                  </button>
                )}
              </div>
              {(contenuto.editoriale.highlight || []).length === 0 ? (
                <p className="font-body text-[11px] text-granite-mist/45">
                  Nessun highlight. Il sito non dichiara punti di interesse per questo evento:
                  scrivili qui o lascia la slide 05 alle sole fotografie.
                </p>
              ) : (
                <ul className="space-y-3">
                  {contenuto.editoriale.highlight.map((h, i) => (
                    <li key={h.id} className="border border-[var(--border-on-dark)] p-2.5">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="font-button text-[9px] uppercase tracking-[0.16em] text-granite-mist/35">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span
                          className="font-body text-[9px] text-granite-mist/40"
                          title="Da dove viene questa voce"
                        >
                          {h.origine === "punti-interesse"
                            ? "dai punti di interesse del sito · descrizione da scrivere"
                            : h.origine === "preset"
                              ? "preset dell'evento"
                              : h.origine === "manuale"
                                ? "scritta a mano"
                                : "origine non indicata"}
                        </span>
                        <button
                          type="button"
                          onClick={() => togliHighlight(i)}
                          title="Togli la voce"
                          className="ml-auto p-0.5 text-granite-mist/40 transition-colors hover:text-[#E2857A]"
                        >
                          <Trash2 size={11} aria-hidden="true" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={h.titolo}
                        placeholder="Titolo"
                        onChange={(e) => scriviHighlight(i, "titolo", e.target.value)}
                        className={`${CLASSE_CAMPO} mb-1.5`}
                      />
                      <textarea
                        rows={2}
                        value={h.descrizione}
                        placeholder="Descrizione"
                        onChange={(e) => scriviHighlight(i, "descrizione", e.target.value)}
                        className={CLASSE_CAMPO}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* ---- impostazioni visuali: separate dai dati editoriali ---- */}
            <section className="border border-[var(--border-on-dark)] p-4">
              <h3 className="mb-1 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                Aspetto
              </h3>
              <p className="mb-3 font-body text-[10px] leading-snug text-granite-mist/40">
                Il mood cambia insieme filtro fotografico, velo e contrasto. Non tocca l&apos;accento.
              </p>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {ELENCO_MOOD.map((m) => {
                  const attivo = (contenuto.visual?.mood || "Notte") === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => aggiorna((c) => ({ ...c, visual: { ...c.visual, mood: m } }))}
                      title={MOOD[m].filtroFoto}
                      className={`border px-2.5 py-1.5 font-body text-[11px] transition-colors ${
                        attivo
                          ? "border-[var(--accent)] text-[var(--accent-soft)]"
                          : "border-[var(--border-on-dark)] text-granite-mist/55 hover:border-granite-mist/40"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
              <p className="mb-1.5 mt-3 font-button text-[9px] uppercase tracking-[0.18em] text-granite-mist/45">
                Mood della Story
              </p>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {ELENCO_MOOD_STORY.map((m) => {
                  const attivo = (contenuto.visual?.moodStory || "Naturale") === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => aggiorna((c) => ({ ...c, visual: { ...c.visual, moodStory: m } }))}
                      title={MOOD_STORY[m].filtroFoto}
                      className={`border px-2.5 py-1.5 font-body text-[11px] transition-colors ${
                        attivo
                          ? "border-[var(--accent)] text-[var(--accent-soft)]"
                          : "border-[var(--border-on-dark)] text-granite-mist/55 hover:border-granite-mist/40"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 font-body text-xs text-granite-mist/65">
                <input
                  type="checkbox"
                  checked={Boolean(ritaglioAttivo?.specchiata)}
                  disabled={!ritaglioAttivo}
                  onChange={(e) => cambiaRitaglio({ ...ritaglioAttivo, specchiata: e.target.checked })}
                  className="accent-[var(--accent)]"
                />
                Rifletti la fotografia di «{SLOT_MEDIA.find((x) => x.id === slotAttivo)?.nome}»
              </label>
            </section>

            {/* ---- stato editoriale del contenuto ---- */}
            <section className="border border-[var(--border-on-dark)] p-4">
              <h3 className="mb-3 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                Stato del contenuto
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <Campo etichetta="Stato">
                  <select
                    value={contenuto.stato}
                    onChange={(e) => scriviRadice("stato", e.target.value)}
                    className={CLASSE_CAMPO}
                  >
                    {STATI.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </Campo>
                <Campo etichetta="Data prevista">
                  <input
                    type="date"
                    value={contenuto.dataPrevista}
                    onChange={(e) => scriviRadice("dataPrevista", e.target.value)}
                    className={CLASSE_CAMPO}
                  />
                </Campo>
              </div>
            </section>

            <LibreriaUI onSeleziona={setSelezionata} selezionato={selezionata} onCambiata={ricaricaMedia} />

            <section className="border border-[var(--border-on-dark)] p-4">
              <h3 className="mb-3 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                Assegna e inquadra
              </h3>
              <SelettoreSlot media={contenuto.media} attivo={slotAttivo} onSceglie={setSlotAttivo} />
              <button
                type="button"
                onClick={assegna}
                disabled={!selezionata}
                className="btn-mech mb-3 w-full bg-[var(--cta)] px-3 py-2 text-xs text-[var(--cta-text)] disabled:opacity-40"
              >
                Assegna la foto selezionata
              </button>
              <Ritaglio
                sorgente={immagini[ritaglioAttivo?.idBlob]}
                valore={ritaglioAttivo}
                onCambia={cambiaRitaglio}
                zone={zonePerSlot(slotAttivo)}
              />
            </section>

            <section className="border border-[var(--border-on-dark)] p-4">
              <h3 className="mb-3 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                Traccia GPX
              </h3>
              <label className="btn-mech mb-2 block cursor-pointer border border-[var(--border-on-dark)] px-3 py-2 text-center text-xs transition-colors hover:border-[var(--accent)]">
                {contenuto.mappa?.gpx?.idBlob ? "Sostituisci il file .gpx" : "Carica un file .gpx"}
                <input type="file" accept=".gpx" className="hidden" onChange={(e) => e.target.files?.[0] && caricaGpx(e.target.files[0])} />
              </label>
              {erroreGpx && <p className="mb-2 font-body text-xs" style={{ color: "#E2857A" }}>{erroreGpx}</p>}
              {traccia && (
                <>
                  <p className="mb-2 font-body text-[11px] text-granite-mist/50">
                    {traccia.nomeFile} · dall&apos;archivio, non serve ricaricarlo
                  </p>
                  <dl className="grid grid-cols-2 gap-2 font-body text-[11px] text-granite-mist/65">
                    <div><dt className="text-granite-mist/40">segmenti</dt><dd>{traccia.segmenti.length}</dd></div>
                    <div><dt className="text-granite-mist/40">punti</dt><dd>{traccia.metriche.punti.toLocaleString("it-IT")}</dd></div>
                    <div><dt className="text-granite-mist/40">distanza</dt><dd>{traccia.metriche.distanzaKm.toFixed(1)} km</dd></div>
                    <div><dt className="text-granite-mist/40">D+ / D−</dt><dd>{traccia.metriche.dislivelloPositivo ?? "—"} / {traccia.metriche.dislivelloNegativo ?? "—"} m</dd></div>
                    <div><dt className="text-granite-mist/40">quota</dt><dd>{traccia.metriche.quotaMin ?? "—"}–{traccia.metriche.quotaMax ?? "—"} m</dd></div>
                    <div><dt className="text-granite-mist/40">waypoint</dt><dd>{traccia.waypoint.length}</dd></div>
                    <p className="col-span-2 text-granite-mist/40">
                      Suggerimenti dal file: non sovrascrivono i dati dell&apos;evento.
                    </p>
                  </dl>
                </>
              )}

              {/*
                Il profilo altimetrico è una scelta editoriale, non un default:
                molti eventi hanno un dislivello che non racconta nulla. Resta
                spento finché non lo si accende, anche nelle bozze già salvate.
              */}
              <label className="mt-3 flex items-start gap-2 border-t border-[var(--border-on-dark)] pt-3 font-body text-xs text-granite-mist/65">
                <input
                  type="checkbox"
                  checked={Boolean(contenuto.mappa?.mostraAltimetria)}
                  onChange={(e) =>
                    aggiorna((c) => ({
                      ...c,
                      mappa: { ...c.mappa, mostraAltimetria: e.target.checked },
                    }))
                  }
                  className="mt-[3px] accent-[var(--accent)]"
                />
                <span>
                  Mostra profilo altimetrico
                  <span className="mt-1 block text-[11px] text-granite-mist/40">
                    {!contenuto.mappa?.gpx?.idBlob
                      ? "Serve prima un file GPX: senza traccia non c'è nulla da disegnare."
                      : !profiloTraccia?.utilizzabile
                        ? "Questo file non ha quote utilizzabili: servono almeno due punti consecutivi con quota. Con l'opzione accesa l'esportazione si ferma."
                        : profiloTraccia.parziale
                          ? `${profiloTraccia.puntiSenzaQuota.toLocaleString("it-IT")} punti senza quota: il grafico avrà ${profiloTraccia.tratti.length} tratti interrotti, e le interruzioni sono reali.`
                          : `Slide 03 del carosello · quota ${profiloTraccia.quotaMin}–${profiloTraccia.quotaMax} m dal GPX.`}
                  </span>
                </span>
              </label>
            </section>

            <section className="border border-[var(--border-on-dark)] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                  Caption · {provider.nome}
                </h3>
                <div className="flex items-center gap-2">
                  <select
                    value={contenuto.editoriale.caption.lunghezza}
                    onChange={(e) =>
                      aggiorna((c) => ({
                        ...c,
                        editoriale: {
                          ...c.editoriale,
                          caption: { ...c.editoriale.caption, lunghezza: e.target.value },
                        },
                      }))
                    }
                    title="Taglia della caption: parte nella richiesta al provider"
                    className="border border-[var(--border-on-dark)] bg-[var(--obsidian)] px-1.5 py-1 font-body text-[10px] text-[var(--text-on-dark)] outline-none focus:border-[var(--accent)]"
                  >
                    {LUNGHEZZE_CAPTION.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={generaCaption}
                    className="inline-flex items-center gap-1.5 border border-[var(--border-on-dark)] px-2 py-1 font-button text-[9px] uppercase tracking-[0.14em] transition-colors hover:border-[var(--accent)]"
                  >
                    <Wand2 size={11} aria-hidden="true" />
                    {contenuto.editoriale.caption.testo.trim() ? "Rigenera" : "Genera"}
                  </button>
                </div>
              </div>
              <textarea
                value={contenuto.editoriale.caption.testo}
                onChange={(e) =>
                  aggiorna((c) => ({
                    ...c,
                    editoriale: { ...c.editoriale, caption: { ...c.editoriale.caption, testo: e.target.value } },
                  }))
                }
                rows={8}
                placeholder="Scrivi la caption. La traccia dà la struttura, le parole sono tue."
                className="w-full border border-[var(--border-on-dark)] bg-[var(--obsidian)] p-2 font-body text-xs leading-relaxed text-[var(--text-on-dark)] outline-none placeholder:text-granite-mist/30 focus:border-[var(--accent)]"
              />
              {erroreCaption && <p className="mt-1 font-body text-xs" style={{ color: "#E2857A" }}>{erroreCaption}</p>}

              {paragrafi(contenuto.editoriale.caption.testo).filter((p) => p.testo.trim()).length > 1 && (
                <>
                  <p className="mt-2 font-body text-[10px] text-granite-mist/35">
                    Il lucchetto tiene un paragrafo fuori dalla rigenerazione.
                  </p>
                  <ul className="mt-1 space-y-1">
                    {paragrafi(contenuto.editoriale.caption.testo).map((p) => {
                      if (!p.testo.trim()) return null;
                      const bloccato = contenuto.editoriale.caption.paragrafiBloccati.includes(p.i);
                      return (
                        <li key={p.i}>
                          <button
                            type="button"
                            onClick={() => bloccaParagrafo(p.i)}
                            className={`flex w-full items-start gap-2 text-left font-body text-[10px] transition-colors hover:text-granite-mist/80 ${
                              bloccato ? "text-[var(--accent-soft)]" : "text-granite-mist/50"
                            }`}
                          >
                            {bloccato ? <Lock size={11} className="mt-0.5 flex-none" /> : <Unlock size={11} className="mt-0.5 flex-none" />}
                            <span className="truncate">{p.testo.slice(0, 60)}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {discordanze.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {discordanze.map((d, i) => (
                    <li key={i} className="font-body text-[11px]" style={{ color: "#E2857A" }}>
                      Il {d.nome} nel testo ({d.trovato.join(", ")}) non coincide con {d.atteso}.
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* ---- colonna destra: anteprima e pre-flight ---- */}
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {["post", "story", "carosello"].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVista(v)}
                  className={`border px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] transition-colors ${
                    vista === v ? "border-[var(--accent)] text-[var(--accent-soft)]" : "border-[var(--border-on-dark)] text-granite-mist/60"
                  }`}
                >
                  {v}
                </button>
              ))}
              <button
                type="button"
                onClick={() => chiediExport("vista")}
                disabled={occupato}
                className="ml-auto inline-flex items-center gap-2 border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.14em] text-granite-mist/70 transition-colors hover:border-[var(--accent)] disabled:opacity-40"
              >
                <Download size={13} aria-hidden="true" />
                {etichettaExport(vista)}
              </button>
              <button
                type="button"
                onClick={() => chiediExport("pacchetto")}
                disabled={occupato}
                className="btn-mech inline-flex items-center gap-2 bg-[var(--cta)] px-4 py-2 text-xs text-[var(--cta-text)] disabled:opacity-40"
              >
                <Package size={14} aria-hidden="true" />
                Esporta pacchetto evento
              </button>
              {occupato && (
                <button type="button" onClick={annulla} className="border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase">
                  Annulla
                </button>
              )}
            </div>

            {avanzamento?.totale > 0 && !avanzamento.pacchetto && (
              <p className="font-body text-xs text-granite-mist/60">
                {avanzamento.fatti} di {avanzamento.totale} · {avanzamento.corrente}
              </p>
            )}
            {avanzamento?.pacchetto && (
              <p className="font-body text-xs" style={{ color: COLORI.verdeChiaro }}>
                {avanzamento.pacchetto.nome} · {avanzamento.pacchetto.quanti} file ·{" "}
                {(avanzamento.pacchetto.byte / 1024 / 1024).toFixed(1)} MB · {(avanzamento.ms / 1000).toFixed(1)} s
              </p>
            )}

            {/*
              L'esito dell'esportazione: errori del pre-flight che bloccano,
              avvisi da superare consapevolmente, o un guasto della cattura.
            */}
            <EsitoExport
              daConfermare={daConfermare}
              chiedi={chiediExport}
              onChiudi={chiudiConferma}
            />

            <FornitoreProblemi onProblemi={setProblemi} lettore={letturaProblemi} misure={misureInSospeso}>
              {vista === "post" && (
                <Anteprima formato="post" massimaAltezza={700}>
                  <PostEvento contenuto={contenuto} immagini={immagini} traccia={traccia} riferimento={registra("post")} />
                </Anteprima>
              )}
              {vista === "story" && (
                <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
                  {SCHERMATE.map((s) => (
                    <div key={s.id}>
                      <p className="mb-1 font-button text-[9px] uppercase tracking-[0.16em] text-granite-mist/40">
                        {String(s.numero).padStart(2, "0")} · {s.nome}
                      </p>
                      <Anteprima formato="story" massimaAltezza={420}>
                        <StoryCanonica
                          id={s.id}
                          contenuto={contenuto}
                          immagini={immagini}
                          traccia={traccia}
                          riferimento={registra(`story-${s.id}`)}
                        />
                      </Anteprima>
                    </div>
                  ))}
                </div>
              )}
              {vista === "carosello" && (
                <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                  {SLIDE_CAROSELLO.map((s) => (
                    <div key={s.id}>
                      <p className="mb-1 font-button text-[9px] uppercase tracking-[0.16em] text-granite-mist/40">
                        {String(s.numero).padStart(2, "0")} · {s.titolo}
                      </p>
                      <Anteprima formato="post" massimaAltezza={340}>
                        <SlideCarosello
                          id={s.id}
                          contenuto={contenuto}
                          immagini={immagini}
                          traccia={traccia}
                          riferimento={registra(s.id)}
                        />
                      </Anteprima>
                    </div>
                  ))}
                </div>
              )}

              {/*
                Le {PACCHETTO.length} grafiche del pacchetto, a misura reale e fuori vista.
                Sotto l'ambito «pacco»: sono copie degli stessi template già
                visibili, e senza un ambito proprio le loro segnalazioni si
                confonderebbero con quelle dell'anteprima.
              */}
              {daMontare.length > 0 && (
                <AmbitoProblemi nome="pacco">
                  {daMontare.includes("post") && (
                    <FuoriSchermo formato="post" riferimento={registra("pacco-post")}>
                      <PostEvento contenuto={contenuto} immagini={immagini} traccia={traccia} />
                    </FuoriSchermo>
                  )}
                  {SCHERMATE.filter((s) => daMontare.includes(`story-${s.id}`)).map((s) => (
                    <FuoriSchermo key={s.id} formato="story" riferimento={registra(`pacco-story-${s.id}`)}>
                      <StoryCanonica id={s.id} contenuto={contenuto} immagini={immagini} traccia={traccia} />
                    </FuoriSchermo>
                  ))}
                  {SLIDE_CAROSELLO.filter((s) => daMontare.includes(s.id)).map((s) => (
                    <FuoriSchermo key={s.id} formato="post" riferimento={registra(`pacco-${s.id}`)}>
                      <SlideCarosello id={s.id} contenuto={contenuto} immagini={immagini} traccia={traccia} />
                    </FuoriSchermo>
                  ))}
                </AmbitoProblemi>
              )}
            </FornitoreProblemi>

            {controllo && (
              <section className="border border-[var(--border-on-dark)] p-4">
                <h3 className="mb-3 font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
                  Pre-flight · {vista}
                </h3>
                <ul className="space-y-1.5">
                  {controllo.esiti.map((e) => (
                    <li key={e.id} className="flex items-start gap-2 font-body text-xs leading-snug">
                      {e.livello === "ok" ? (
                        <CheckCircle2 size={13} className="mt-0.5 flex-none text-[var(--wild-sage-bright)]" />
                      ) : e.livello === "avviso" ? (
                        <AlertTriangle size={13} className="mt-0.5 flex-none" style={{ color: COLORI.accentoEventi }} />
                      ) : (
                        <XCircle size={13} className="mt-0.5 flex-none" style={{ color: "#E2857A" }} />
                      )}
                      <span className="text-granite-mist/70">{e.messaggio}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================== *
 * Aiutanti
 * ================================================================== */

/** Lo stile dei campi di testo, scritto una volta. */
const CLASSE_CAMPO =
  "w-full border border-[var(--border-on-dark)] bg-[var(--obsidian)] px-2 py-1.5 " +
  "font-body text-xs leading-relaxed text-[var(--text-on-dark)] outline-none " +
  "placeholder:text-granite-mist/30 focus:border-[var(--accent)]";

/** Etichetta, campo e nota: la nota spiega dove finisce il testo. */
function Campo({ etichetta, aiuto, children }) {
  return (
    <label className="block">
      <span className="mb-1 block font-button text-[9px] uppercase tracking-[0.18em] text-granite-mist/45">
        {etichetta}
      </span>
      {children}
      {aiuto && (
        <span className="mt-1 block font-body text-[10px] leading-snug text-granite-mist/35">
          {aiuto}
        </span>
      )}
    </label>
  );
}
