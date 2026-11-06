import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Save, Trash2, X } from "lucide-react";
import { CODICI, useBozzaTour } from "./useBozzaTour";
import { ESITI, annunciaOccupazione, useRichiediTransizione } from "./transizione";
import MediaTour, { useUrlMedia } from "./MediaTour";
import GpxTour from "./GpxTour";
import FonteTour from "./FonteTour";
import CronologiaTour from "./CronologiaTour";
import ExportTour from "./ExportTour";
import StoryVideoTour from "./StoryVideoTour";
import ConfermaDueTempi from "./ConfermaDueTempi";

/**
 * L'editor TOUR.
 *
 * Da 6.3M copre il lavoro sulla bozza per intero: fonte e creazione, testi
 * editoriali, fotografie con i due ritagli, GPX locale, anteprima reale di Post
 * e Story, confronto e riallineamento con il sito, cronologia con ripristino,
 * eliminazione. Da 6.3N esporta anche: PNG singoli, pacchetto ZIP, caption, e
 * la politica `conservaGpx` applicata dopo un pacchetto completato.
 *
 * ## Due ingressi, un solo editor
 *
 * Da 6.3O la rubrica TOUR è registrata nel registro degli editor e si apre dal
 * normale `/admin/social`, attraverso `EditorTourStudio`: archivio dello Studio,
 * tour del sito, base URL pubblica. Il banco diagnostico (`BancoTour`) resta,
 * con un archivio in memoria isolato. **Il componente è lo stesso**: cambia
 * soltanto `modo`, e con esso le parole — nell'ordinario non si parla di
 * «diagnostico», di rubriche pianificate o di archivi di prova, perché chi
 * lavora lì sta facendo un lavoro vero. Nessuna logica dipende dal modo.
 *
 * ## Il principio: l'hook è l'autorità
 *
 * Questo componente **traduce codici e mostra stati**. Non tiene un secondo
 * contenuto, non rianalizza GPX, non riscrive revisioni, non confronta la fonte
 * per conto proprio, non tocca l'archivio, non replica la scelta degli slot e
 * non inventa ripieghi diversi da quelli del motore. Ogni domanda sul contenuto
 * ha una sola risposta possibile, e la dà `useBozzaTour`.
 *
 * In particolare **non dichiara riuscita un'operazione perché la promessa è
 * terminata**: si guarda il codice restituito. `superata-da-modifiche`,
 * `rilettura-fallita`, `base-non-recuperata`, `eliminata-elenco-non-aggiornato`
 * e i vari `superata-da-*` dicono cose diverse fra loro, e nessuno di essi è un
 * generico «fatto».
 *
 * **Non tiene uno stato editoriale proprio.** Gli input leggono da
 * `contenuto.editoriale` e scrivono con `scriviEditoriale`: nessuna copia
 * locale da tenere allineata, quindi nessun modo di far divergere ciò che si
 * vede da ciò che verrà salvato.
 *
 * **Non traduce i fatti.** I campi fattuali restano in sola lettura e separati:
 * scriverli a mano li stacca dal sito, ed è un gesto che merita un capitolo suo.
 *
 * ## Le operazioni hanno un'identità
 *
 * Un solo `inCorso` globale era una verità fragile: due operazioni concorrenti
 * se lo sovrascrivevano, e la seconda a finire spegneva lo stato della prima —
 * o peggio, una risposta tardiva mostrava il proprio esito al posto di quello
 * corrente. Qui ogni operazione riceve un numero, entra e esce dall'elenco
 * **per numero**, e può scrivere un messaggio solo se è ancora la più recente.
 * I gesti si disabilitano per incompatibilità, non in blocco: confrontare con
 * la fonte non tocca niente e resta possibile anche mentre si salva.
 */

/**
 * I campi editoriali, nell'ordine in cui si scrivono.
 *
 * Sono esattamente quelli che l'adapter dichiara: non se ne aggiungono di
 * nuovi, e nessuno di questi viene riempito con un valore inventato. Solo
 * `titoloBreve` e `descrizione` arrivano compilati dal sito, e sono un punto
 * di partenza del testo, non un fatto.
 */
export const CAMPI_EDITORIALI = Object.freeze([
  { campo: "titoloBreve", etichetta: "Titolo breve", righe: 1 },
  { campo: "kicker", etichetta: "Kicker", righe: 1 },
  { campo: "claim", etichetta: "Claim", righe: 2 },
  { campo: "cta", etichetta: "CTA", righe: 1 },
  { campo: "fraseNumeri", etichetta: "Frase dei numeri", righe: 2 },
  { campo: "descrizione", etichetta: "Descrizione", righe: 5 },
]);

/** I fatti che si mostrano, in sola lettura. Nessuno di questi è scrivibile qui. */
export const CAMPI_FATTUALI = Object.freeze([
  { campo: "categoria", etichetta: "Tipologia" },
  { campo: "nome", etichetta: "Nome" },
  { campo: "durata", etichetta: "Durata" },
  { campo: "km", etichetta: "Km" },
  { campo: "sterrato", etichetta: "Sterrato" },
  { campo: "livello", etichetta: "Livello" },
  { campo: "periodo", etichetta: "Periodo" },
  { campo: "prezzo", etichetta: "Prezzo" },
  { campo: "dataInizio", etichetta: "Data di inizio" },
  { campo: "area", etichetta: "Area" },
  { campo: "mezzo", etichetta: "Mezzo" },
  { campo: "url", etichetta: "URL sul sito" },
]);

/** I fatti che sono elenchi: si mostrano contati, non srotolati. */
const ELENCHI_FATTUALI = Object.freeze([
  { campo: "puntiInteresse", etichetta: "Punti di interesse" },
  { campo: "nonInclusi", etichetta: "Non inclusi" },
  { campo: "inclusi", etichetta: "Inclusi" },
  { campo: "tappe", etichetta: "Tappe" },
]);

/**
 * I codici dell'hook, tradotti.
 *
 * L'hook espone **codici** proprio perché che cosa si legge a schermo è una
 * decisione editoriale: la traduzione sta qui, dove l'interfaccia vive, e i
 * codici restano verificabili senza leggere testi.
 *
 * Nessuna di queste frasi trasforma un esito parziale in un successo. Una
 * scrittura riuscita su un lavoro già superato non è «salvata», perché ciò che
 * si ha davanti non è ciò che sta sul disco; una cancellazione con l'elenco
 * rimasto indietro **è** una cancellazione, e ripeterla sarebbe un gesto su un
 * record che non c'è più.
 */
export const MESSAGGI = Object.freeze({
  [CODICI.creata]: "Bozza creata dal tour scelto. Non è ancora sul disco: salvala.",
  [CODICI.aperta]: "Bozza aperta.",
  [CODICI.salvata]: "Salvata.",
  [CODICI.superataDaModifiche]:
    "Scrittura riuscita, ma nel frattempo hai modificato ancora: quello che vedi non è quello che sta sul disco. Salva di nuovo.",
  [CODICI.superataDaAltroContenuto]:
    "Scrittura riuscita, ma su una bozza che non è più quella aperta.",
  [CODICI.nonUnaBozzaTour]: "Quella non è una bozza TOUR: non è stata aperta.",
  [CODICI.erroreLettura]: "Non si è riusciti a leggere la bozza. Riprova.",
  [CODICI.erroreScrittura]:
    "Il salvataggio non è riuscito. Il lavoro è ancora qui e resta non salvato: riprova.",
  [CODICI.erroreElenco]: "Non si è riusciti a rileggere l'elenco delle bozze.",
  [CODICI.riletturaFallita]:
    "Scritta sul disco, ma non si è potuta rileggere per confermarla. Riapri la bozza per verificare.",
  [CODICI.baseNonRecuperata]:
    "Non si recupera la versione già sul disco: riscriverci sopra cancellerebbe uno stato che c'è. Riprova fra poco.",
  [CODICI.operazioneInConflitto]:
    "Un'altra operazione sta lavorando su questa bozza: riprova fra un istante.",
  [CODICI.nessunaBozza]: "Nessuna bozza aperta.",
  // Fotografie
  [CODICI.mediaAssegnato]: "Fotografia aggiornata. Non è ancora sul disco: salva.",
  [CODICI.slotMediaNonValido]: "Slot non previsto da TOUR: niente è stato scritto.",
  [CODICI.ritaglioMediaNonValido]:
    "Ritaglio rifiutato: il riferimento non è valido e la bozza non è stata toccata.",
  // Fonte
  [CODICI.fonteAccettata]: "Istantanea del sito accettata. Non è ancora sul disco: salva.",
  [CODICI.fonteAssente]: "Nessun tour corrispondente nel catalogo del sito.",
  [CODICI.fonteNonCorrispondente]: "Quel tour non è la fonte di questa bozza.",
  // Cronologia
  [CODICI.revisioneRipristinata]: "Revisione ripristinata e scritta sul disco.",
  [CODICI.revisioneInesistente]: "Quella revisione non esiste più: niente è stato ripristinato.",
  [CODICI.revisioneNonRipristinabile]:
    "Quella voce non porta uno stato con sé: non c'è dove tornare.",
  // Eliminazione
  [CODICI.eliminata]: "Bozza eliminata.",
  [CODICI.eliminataElencoNonAggiornato]:
    "Bozza eliminata. L'elenco non si è potuto rileggere: è l'elenco a essere rimasto indietro, non la cancellazione.",
  [CODICI.eliminazioneOccupata]:
    "Un'altra eliminazione è in corso: aspetta che finisca e riprova.",
  [CODICI.modificheNonSalvate]:
    "Ci sono modifiche non salvate su questa bozza: eliminarla le butterebbe via senza chiedertelo. Salva o scarta prima, deliberatamente.",
  [CODICI.erroreEliminazione]: "La cancellazione non è riuscita: la bozza è ancora lì.",
  // La politica `conservaGpx`, applicata dopo un pacchetto completato.
  [CODICI.gpxConservato]: "Pacchetto esportato. Il GPX resta: la bozza chiede di conservarlo.",
  [CODICI.gpxPulito]: "Pacchetto esportato. Il GPX è stato tolto dalla bozza ed eliminato dall'archivio.",
  [CODICI.gpxPuliziaNonPersistita]:
    "Pacchetto esportato, pulizia GPX non completata: la rimozione del riferimento non è arrivata sul disco, quindi il file non è stato eliminato.",
  [CODICI.gpxOrfanoRimasto]:
    "Pacchetto esportato e riferimento GPX rimosso, ma il file non si è potuto eliminare: nell'archivio è rimasto un binario orfano.",
  [CODICI.gpxPulitoElencoIndietro]:
    "Pacchetto esportato. Il GPX è stato tolto dalla bozza ed eliminato dall'archivio; è l'elenco delle bozze a non essersi aggiornato.",
  [CODICI.gpxAltraBozza]:
    "Pacchetto esportato. La pulizia GPX non è stata applicata: nel frattempo il lavoro aperto è cambiato, e la politica riguardava la bozza di prima.",
  [CODICI.exportInCorso]:
    "C'è un'esportazione in corso: aspetta che finisca, pulizia del GPX compresa. Cambiare la bozza adesso produrrebbe una grafica che non corrisponde a niente.",
});

/**
 * Che cosa impedisce un gesto di export, come domanda pura.
 *
 * Sta fuori dal componente perché è una **decisione**, e una decisione si
 * interroga: dentro una closure sarebbe verificabile solo attraverso
 * l'interfaccia, cioè solo dove React consegna gli eventi. Il componente la
 * chiama e basta.
 *
 * Due ostacoli, e sono diversi fra loro:
 *
 * - **un'operazione sulla bozza è in volo** — salvataggio, apertura,
 *   creazione, ripristino, eliminazione, chiusura, un gesto sul GPX o la
 *   pulizia di un pacchetto precedente. Fotografare adesso darebbe la grafica
 *   di uno stato intermedio che nessuno ha visto e che fra un istante non
 *   esisterà. Vale per **tutti** i gesti, anche per un PNG singolo;
 * - **il pacchetto con la pulizia GPX in programma su lavoro non salvato** —
 *   la volontà di eliminare dev'essere già sul disco prima che il file sparisca.
 *   Riguarda solo il pacchetto, perché solo il pacchetto pulisce.
 *
 * @param {{cosa: string, operazioneInCorso: boolean, sporco: boolean, richiedePulizia: boolean}} stato
 * @returns {{ok: true}|{ok: false, messaggio: string}}
 */
export function ostacoloDiEsportazione({ cosa, operazioneInCorso, sporco, richiedePulizia }) {
  if (operazioneInCorso) {
    return {
      ok: false,
      messaggio:
        "C'è un'operazione in corso su questa bozza: aspetta che finisca, poi riprova a esportare.",
    };
  }
  if (cosa === "pacchetto" && sporco && richiedePulizia) {
    return {
      ok: false,
      messaggio:
        "Questa bozza chiede di eliminare il GPX dopo il pacchetto, e ci sono modifiche non salvate: salva prima, così la volontà è già sul disco quando il file viene cancellato.",
    };
  }
  return { ok: true };
}

/**
 * La caption aggiornata, **conservando** quel che non si sta scrivendo.
 *
 * `editoriale.caption` è un oggetto — `testo`, `lunghezza`,
 * `paragrafiBloccati` — e qui si tocca un attributo solo. Sostituirlo con
 * `{ testo }` sembrerebbe funzionare, perché lo schema rimette i valori
 * predefiniti in lettura: la perdita si vedrebbe solo su una bozza che aveva
 * scelte diverse da quelle, cioè tardi e su lavoro vero.
 *
 * Sta fuori dal componente per poterla interrogare con quelle scelte.
 */
export function captionAggiornata(caption, testo) {
  const base = caption && typeof caption === "object" && !Array.isArray(caption) ? caption : {};
  return { ...base, testo };
}

/** Gli esiti di pulizia che si possono riprendere. */
const PULIZIA_RIPROVABILE = Object.freeze([
  CODICI.gpxPuliziaNonPersistita,
  CODICI.gpxOrfanoRimasto,
]);

const testoDi = (v) => (typeof v === "string" ? v : "");

/** Da dove viene un fatto, detto in chiaro. */
const provenienza = (contenuto, campo) => {
  const o = contenuto?.fattuali?.origine?.[campo];
  if (o === "sito") return "dal sito";
  if (o === "manuale") return "a mano";
  if (o === "gpx") return "dal GPX";
  return "non importato";
};

/**
 * Le operazioni asincrone in volo, ciascuna con la sua identità.
 *
 * Entrano e escono dall'elenco **per numero**: una risposta tardiva toglie la
 * propria voce e non quella di chi è arrivato dopo, che è il difetto di un
 * `inCorso` singolo. `ancoraLaPiuRecente` è ciò che impedisce a un esito
 * superato di comparire al posto di quello corrente.
 */
export function useOperazioni() {
  const [inVolo, setInVolo] = useState([]);
  const contatore = useRef(0);
  const ultima = useRef(0);
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const conOperazione = useCallback(async (nome, fn) => {
    const id = (contatore.current += 1);
    ultima.current = id;
    setInVolo((v) => [...v, { id, nome }]);
    try {
      return await fn({ id, nome, ancoraLaPiuRecente: () => ultima.current === id });
    } finally {
      // Sempre, anche in errore: un'interfaccia che resta bloccata su un
      // fallimento è un fallimento in più.
      if (vivo.current) setInVolo((v) => v.filter((o) => o.id !== id));
    }
  }, []);

  const attiva = useCallback((...nomi) => inVolo.some((o) => nomi.includes(o.nome)), [inVolo]);

  return { inVolo, conOperazione, attiva };
}

/** Che cosa si sta facendo, detto in italiano. */
const DESCRIZIONE_OPERAZIONE = Object.freeze({
  creazione: "Creazione della bozza in corso…",
  apertura: "Apertura in corso…",
  salvataggio: "Salvataggio in corso…",
  ripristino: "Ripristino in corso…",
  eliminazione: "Eliminazione in corso…",
  gpx: "Operazione sul GPX in corso…",
});

/**
 * @param {object} props
 * @param {Array<object>} [props.tours]  i tour del sito, già normalizzati
 * @param {string} [props.urlBase]  la base con cui l'adapter compone l'URL
 * @param {() => void} [props.onChiudi]  chiude l'editor, dopo la protezione
 * @param {"ordinario"|"diagnostico"} [props.modo]  solo le parole: l'ordinario è lo
 *   Studio, il diagnostico è il banco con l'archivio isolato
 */
export default function EditorTour({ tours = [], urlBase = "", onChiudi, modo = "ordinario" }) {
  const diagnostico = modo === "diagnostico";
  const { inVolo, conOperazione, attiva } = useOperazioni();
  /**
   * Un'esportazione in corso, in forma **sincrona**. Vedi sotto: `inExport` è
   * lo stato, questo è il fatto, e sta qui sopra perché la guardia lo legge.
   */
  const exportVivoRif = useRef(false);
  /**
   * Che cosa sta facendo l'editor **adesso** che non va interrotto smontandolo.
   *
   * È la risposta alla domanda «posso lasciare la pagina?» quando la bozza è
   * pulita: non c'è niente da salvare e tuttavia un'esportazione può essere a
   * metà della cattura, o una pulizia GPX nel mezzo della cancellazione.
   *
   * Qui c'è soltanto l'esportazione, che l'hook non vede: scritture,
   * eliminazioni e cancellazioni di binari sono blocchi dell'hook, e li
   * dichiara lui. La ricostruzione automatica del GPX non conta, né qui né là.
   */
  const occupato = useCallback(() => exportVivoRif.current, []);
  const {
    contenuto,
    sporco,
    bozze,
    esito,
    creaDaTour,
    apri,
    salva,
    scriviEditoriale,
    leggiMedia,
    scriviMedia,
    tracciaGpx,
    esitoGpx,
    caricaGpx,
    ricaricaGpx,
    rimuoviGpx,
    impostaConservaGpx,
    confrontaConLaFonte,
    riallineaAllaFonte,
    richiedePuliziaGpx,
    applicaConservaGpx,
    identitaGpx,
    riprovaPuliziaGpx,
    revisioni,
    ripristina,
    elimina,
  } = useBozzaTour({ urlBase, occupato });

  const richiedi = useRichiediTransizione();
  const { url, ricarica: ricaricaMedia } = useUrlMedia();

  const [slugScelto, setSlugScelto] = useState("");
  const [notaTransizione, setNotaTransizione] = useState(null);
  /** L'esito dell'eliminazione, su un canale suo: non è un esito della bozza aperta. */
  const [esitoEliminazione, setEsitoEliminazione] = useState(null);
  /** La bozza per cui è aperto il pannello di conferma, o `null`. */
  const [daEliminare, setDaEliminare] = useState(null);
  /**
   * Un'esportazione in corso.
   *
   * Non basta spegnere i tre pulsanti di export: quel che non deve succedere è
   * che la bozza **cambi sotto la cattura**. Un testo riscritto, una fotografia
   * sostituita, un GPX caricato o una transizione fra i due frame del
   * montaggio produrrebbero un PNG che non corrisponde a nessuno stato che
   * qualcuno abbia visto.
   */
  const [inExport, setInExport] = useState(false);
  /** Quale delle due esportazioni è viva: serve a spegnere l'altra. */
  const [exportVideoVivo, setExportVideoVivo] = useState(false);
  const [exportPngVivo, setExportPngVivo] = useState(false);
  /*
   * `exportVivoRif` — lo stesso fatto in forma **sincrona** — è dichiarato in
   * cima, prima dell'hook, perché la guardia lo legge. `inExport` è stato, e lo
   * stato arriva al render dopo: i gesti che cambiano la bozza si difendono dal
   * riferimento, perché spegnere il pulsante non basta — un gesto può partire
   * da una scorciatoia, da un `onChange` già in volo o da un click arrivato
   * nello stesso frame in cui l'export è partito.
   */
  /** Le operazioni sulla bozza, leggibili senza aspettare il render. */
  const operazioneSullaBozzaRif = useRef(false);
  /*
   * Due esportazioni possono tenere la bozza — i PNG e il video — e mai
   * insieme: ognuna dichiara il proprio stato, e l'occupazione dell'editor è la
   * loro **somma**. Un solo booleano condiviso era il difetto in agguato: la
   * fine dell'una l'avrebbe spento mentre l'altra era ancora in corso.
   */
  const exportPngRif = useRef(false);
  const exportVideoRif = useRef(false);
  const ricalcolaExport = useCallback(() => {
    const vivo = exportPngRif.current || exportVideoRif.current;
    exportVivoRif.current = vivo;
    setInExport(vivo);
  }, []);
  const segnaExport = useCallback(
    (valore) => {
      exportPngRif.current = valore;
      setExportPngVivo(valore);
      ricalcolaExport();
    },
    [ricalcolaExport],
  );
  const segnaVideo = useCallback(
    (valore) => {
      exportVideoRif.current = valore;
      setExportVideoVivo(valore);
      ricalcolaExport();
    },
    [ricalcolaExport],
  );
  /*
   * L'occupazione che l'hook non vede è la sola esportazione, ed è **questa**
   * che l'editor annuncia: quando comincia e quando finisce, chi ascolta — la
   * sentinella, il guscio dello Studio — si ridisegna, e l'avviso «aspetta»
   * sparisce senza che nessuno lo chieda a intervalli. Le scritture,
   * l'eliminazione e la cancellazione dei binari le annuncia l'hook dove i suoi
   * blocchi cambiano: legare l'annuncio ai gesti dell'editor lasciava fuori
   * ogni scrittura partita da un'altra parte, e lo teneva fermo su un fatto
   * superato quando un'altra attività manteneva acceso lo stesso booleano.
   * Allo smontaggio ci pensa la disiscrizione della guardia.
   */
  useEffect(() => {
    annunciaOccupazione();
  }, [inExport]);
  /** L'esito della politica `conservaGpx`, dopo un pacchetto completato. */
  const [esitoPulizia, setEsitoPulizia] = useState(null);
  /** Il codice dell'ultimo esito di pulizia, se si può riprendere. */
  const [puliziaDaRiprendere, setPuliziaDaRiprendere] = useState(false);

  const tourScelto = useMemo(
    () => tours.find((t) => String(t?.slug ?? "") === slugScelto) || null,
    [tours, slugScelto],
  );

  /** Il tour del sito da cui viene la bozza aperta, cercato per slug. */
  const tourDellaFonte = useMemo(() => {
    const slug = contenuto?.fonte?.slug;
    if (!slug) return null;
    return tours.find((t) => String(t?.slug ?? "") === String(slug)) || null;
  }, [tours, contenuto]);

  /*
   * Le sorgenti che i template riceveranno: **URL temporanee dell'archivio**,
   * mai l'`idBlob`, che è una chiave opaca e come `src` non disegnerebbe nulla.
   * Uno slot vuoto resta `null`, ed è da lì che il ripiego della Story nasce
   * dentro `design/tour.js` — non qui.
   */
  const sorgenti = useMemo(() => {
    if (!contenuto) return { cover: null, story: null };
    const idCover = leggiMedia("cover")?.idBlob;
    const idStory = leggiMedia("story")?.idBlob;
    return {
      cover: (idCover && url[idCover]) || null,
      story: (idStory && url[idStory]) || null,
    };
  }, [contenuto, leggiMedia, url]);

  /*
   * L'avviso del browser prima di lasciare la pagina, come in EVENTI: solo con
   * lavoro non salvato, perché un avviso che compare sempre è un avviso che si
   * impara a ignorare. Copre chiusura della scheda, ricarico e navigazione
   * fuori dall'applicazione; la navigazione interna del router la copre
   * `SentinellaNavigazione`.
   */
  useEffect(() => {
    if (!sporco) return undefined;
    const avvisa = (e) => {
      e.preventDefault();
      e.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", avvisa);
    return () => window.removeEventListener("beforeunload", avvisa);
  }, [sporco]);

  /**
   * I messaggi dell'**ultimo gesto** lasciano il posto al gesto successivo.
   *
   * Non sono stati della bozza — quelli li tiene l'hook — ma resoconti di una
   * cosa appena fatta, e valgono finché non se ne fa un'altra. L'esito
   * dell'eliminazione in particolare non passa dalle transizioni, di proposito
   * (§19.15.6): senza questo azzeramento restava sotto l'elenco mentre si
   * creava o si apriva altro, come se riguardasse quel gesto.
   */
  const azzeraMessaggiDelGesto = useCallback(() => {
    setNotaTransizione(null);
    setEsitoEliminazione(null);
  }, []);

  /** Riporta come è finita una transizione, che è un fatto diverso dall'esito. */
  const registraTransizione = useCallback((risposta, op) => {
    if (op && !op.ancoraLaPiuRecente()) return risposta;
    if (risposta?.esito === ESITI.annullato) {
      setNotaTransizione("Annullato: il lavoro non salvato è ancora qui.");
    } else if (risposta?.esito === ESITI.operazioneInCorso) {
      setNotaTransizione("C'è un'operazione in corso: aspetta che finisca e riprova. Il lavoro salvato è al sicuro.");
    } else if (risposta?.esito === ESITI.occupato) {
      setNotaTransizione("Un'altra transizione è in corso: riprova fra un istante.");
    } else if (risposta?.esito === ESITI.fallito) {
      setNotaTransizione(`Non riuscita: ${risposta.errore?.message || "motivo sconosciuto"}.`);
    } else {
      setNotaTransizione(null);
    }
    return risposta;
  }, []);

  /* ---------------------------------------------------------------- *
   * I gesti
   * ---------------------------------------------------------------- */

  /**
   * L'interblocco, dal lato della bozza.
   *
   * Vero quando un'esportazione è viva — dal momento in cui parte fino alla
   * fine dell'eventuale pulizia GPX — e quindi questo gesto cambierebbe la
   * bozza sotto la cattura. Chi lo incontra non fa niente e lo dice: un gesto
   * che sparisce in silenzio sembra un difetto dell'interfaccia.
   */
  const bloccatoDallExport = useCallback(() => {
    if (!exportVivoRif.current) return false;
    setNotaTransizione(MESSAGGI[CODICI.exportInCorso]);
    return true;
  }, []);

  const crea = useCallback(async () => {
    if (!tourScelto) return;
    if (bloccatoDallExport()) return;
    azzeraMessaggiDelGesto();
    // `creaDaTour` passa già dal sistema di transizioni: qui non si riprotegge.
    await conOperazione("creazione", (op) =>
      creaDaTour(tourScelto).then((r) => registraTransizione(r, op)),
    );
  }, [tourScelto, creaDaTour, conOperazione, registraTransizione, azzeraMessaggiDelGesto, bloccatoDallExport]);

  const apriBozza = useCallback(
    async (id) => {
      if (bloccatoDallExport()) return;
      azzeraMessaggiDelGesto();
      await conOperazione("apertura", (op) => apri(id).then((r) => registraTransizione(r, op)));
    },
    [apri, conOperazione, registraTransizione, azzeraMessaggiDelGesto, bloccatoDallExport],
  );

  /**
   * La caption del pacchetto.
   *
   * Vive in `editoriale.caption`, che è un oggetto con altri attributi —
   * `lunghezza`, `paragrafiBloccati` — e non una stringa. Si riscrive **solo**
   * il testo: sovrascrivere l'oggetto intero butterebbe via scelte che
   * nessuno ha chiesto di cambiare, e che lo schema si aspetta di ritrovare.
   *
   * Nessuna AI e nessun testo importato dal sito: questa è la mano di chi
   * scrive, ed è l'unica cosa che finisce in `caption.txt`.
   */
  const scriviCaption = useCallback(
    (testo) => {
      if (bloccatoDallExport()) return;
      scriviEditoriale("caption", captionAggiornata(contenuto?.editoriale?.caption, testo));
    },
    [contenuto, scriviEditoriale, bloccatoDallExport],
  );

  const salvaOra = useCallback(async () => {
    if (bloccatoDallExport()) return;
    azzeraMessaggiDelGesto();
    await conOperazione("salvataggio", () => salva());
  }, [salva, conOperazione, azzeraMessaggiDelGesto, bloccatoDallExport]);

  const ripristinaRevisione = useCallback(
    async (n) => {
      if (bloccatoDallExport()) return;
      azzeraMessaggiDelGesto();
      await conOperazione("ripristino", (op) =>
        ripristina(n).then((r) => registraTransizione(r, op)),
      );
    },
    [ripristina, conOperazione, registraTransizione, azzeraMessaggiDelGesto, bloccatoDallExport],
  );

  /**
   * L'eliminazione, dopo la conferma in due tempi.
   *
   * **Non passa dal dialogo delle transizioni**, e non è una dimenticanza:
   * quel dialogo offre «Salva e continua», che qui significherebbe salvare
   * proprio la bozza che si sta cancellando. Con lavoro non salvato *su quella*
   * bozza l'hook rifiuta con `modifiche-non-salvate`, e si salva o si scarta
   * prima, deliberatamente. Una bozza diversa resta eliminabile.
   */
  const eliminaOra = useCallback(
    async (id) => {
      if (bloccatoDallExport()) return;
      azzeraMessaggiDelGesto();
      setDaEliminare(null);
      await conOperazione("eliminazione", async (op) => {
        const risposta = await elimina(id);
        if (op.ancoraLaPiuRecente()) setEsitoEliminazione(risposta.codice);
        return risposta;
      });
      // L'elenco può essere cambiato: le miniature non c'entrano, ma le
      // fotografie restano nell'archivio e nessuno le tocca qui.
    },
    [elimina, conOperazione, azzeraMessaggiDelGesto, bloccatoDallExport],
  );

  /**
   * Che cosa impedisce un gesto di export **prima** di montare qualcosa.
   *
   * Un solo ostacolo, e riguarda solo il pacchetto: se la bozza chiede di
   * eliminare il GPX dopo l'export, quella volontà dev'essere già sul disco
   * prima che il pacchetto si produca. Non si salva qui dentro — sarebbe
   * persistere di nascosto modifiche che nessuno ha chiesto di persistere — e
   * il singolo Post o la singola Story non attivano nessuna pulizia, quindi
   * non incontrano questo blocco.
   */
  const ostacoloAllExport = useCallback(
    (cosa) => {
      /*
       * L'interblocco, dall'altro lato.
       *
       * Un'operazione che tocca la bozza o il GPX è in volo: fotografare
       * adesso darebbe una grafica di uno stato intermedio che nessuno ha
       * visto, e che fra un istante non esisterà. Il pulsante è già spento, ma
       * il comando si protegge da sé — è l'unico punto che non si può saltare.
       */
      const via = ostacoloDiEsportazione({
        cosa,
        operazioneInCorso: operazioneSullaBozzaRif.current,
        sporco,
        richiedePulizia: richiedePuliziaGpx(),
      });
      if (!via.ok) return via;
      /*
       * Da qui l'export parte davvero: `chiediSePossibile` chiama `chiedi`
       * subito dopo. È l'ultimo punto **sincrono** prima della richiesta, ed è
       * per questo che il lucchetto si chiude qui e non aspettando che
       * `onOccupato` torni indietro attraverso lo stato.
       */
      exportVivoRif.current = true;
      return { ok: true };
    },
    [sporco, richiedePuliziaGpx],
  );

  /**
   * Dopo un pacchetto completato: la politica `conservaGpx`.
   *
   * È l'unico momento in cui si applica, ed è per questo che vive qui e non
   * dentro il motore generico, che di GPX e di bozze non sa nulla. La chiamata
   * arriva a ZIP prodotto e scaricato.
   */
  const dopoIlPacchetto = useCallback(async () => {
    /*
     * L'identità si legge **adesso**, cioè al successo dello ZIP: è la bozza,
     * la sessione e il file a cui quel pacchetto si riferiva. Da qui in poi
     * `applicaConservaGpx` la ricontrolla anche dopo la propria attesa, e una
     * risposta tardiva non può cancellare il binario di un altro lavoro.
     */
    const attesa = identitaGpx();
    setEsitoPulizia(null);
    setPuliziaDaRiprendere(false);
    const esitoPolitica = await conOperazione("pulizia-gpx", (op) =>
      applicaConservaGpx(attesa).then((r) => ({ ...r, ancora: op.ancoraLaPiuRecente() })),
    );
    // Un esito superato non scrive sopra quello corrente.
    if (!esitoPolitica?.ancora) return;
    setEsitoPulizia(esitoPolitica.codice ?? null);
    setPuliziaDaRiprendere(PULIZIA_RIPROVABILE.includes(esitoPolitica.codice));
  }, [applicaConservaGpx, identitaGpx, conOperazione]);

  /** Riprende una pulizia rimasta a metà, senza rifare l'esportazione. */
  const riprendiPulizia = useCallback(async () => {
    const esitoPolitica = await conOperazione("pulizia-gpx", (op) =>
      riprovaPuliziaGpx().then((r) => ({ ...r, ancora: op.ancoraLaPiuRecente() })),
    );
    if (!esitoPolitica?.ancora) return;
    setEsitoPulizia(esitoPolitica.codice ?? null);
    setPuliziaDaRiprendere(PULIZIA_RIPROVABILE.includes(esitoPolitica.codice));
  }, [riprovaPuliziaGpx, conOperazione]);

  const chiudi = useCallback(async () => {
    if (!onChiudi) return;
    await conOperazione("chiusura", async (op) => {
      const risposta = await richiedi(() => onChiudi(), { etichetta: "Chiudere l'editor TOUR" });
      registraTransizione(risposta, op);
      return risposta;
    });
  }, [onChiudi, richiedi, conOperazione, registraTransizione]);

  /* ---- GPX: ogni gesto è un'operazione, e l'hook resta l'autorità ---- */

  const gpxCarica = useCallback(
    (file) => {
      if (bloccatoDallExport()) return Promise.resolve({ codice: CODICI.exportInCorso });
      return conOperazione("gpx", () => caricaGpx(file));
    },
    [caricaGpx, conOperazione, bloccatoDallExport],
  );
  const gpxRicarica = useCallback(
    () => {
      if (bloccatoDallExport()) return Promise.resolve({ codice: CODICI.exportInCorso });
      return conOperazione("gpx", () => ricaricaGpx());
    },
    [ricaricaGpx, conOperazione, bloccatoDallExport],
  );
  /*
   * Togliere il GPX e cambiare la politica sono scritture sul contenuto: non
   * passano da `conOperazione`, ma durante un export cambierebbero proprio il
   * dato su cui la pulizia sta per decidere.
   */
  const gpxRimuovi = useCallback(() => {
    if (bloccatoDallExport()) return { codice: CODICI.exportInCorso };
    return rimuoviGpx();
  }, [rimuoviGpx, bloccatoDallExport]);
  const gpxConserva = useCallback(
    (valore) => {
      if (bloccatoDallExport()) return { codice: CODICI.exportInCorso };
      return impostaConservaGpx(valore);
    },
    [impostaConservaGpx, bloccatoDallExport],
  );

  /* ---------------------------------------------------------------- *
   * Che cosa si può fare adesso
   * ---------------------------------------------------------------- */

  /** Una scrittura in volo: modificare il contenuto adesso la supererebbe. */
  const inScrittura = attiva("salvataggio", "ripristino", "pulizia-gpx") || inExport;
  /** Una transizione in volo: un secondo gesto che sostituisce il lavoro no. */
  const inTransizione =
    attiva("salvataggio", "creazione", "apertura", "ripristino", "eliminazione", "chiusura",
      "pulizia-gpx") ||
    inExport;
  const inGpx = attiva("gpx");
  /**
   * Un'operazione sta toccando la bozza o il suo GPX.
   *
   * La versione sincrona serve a `ostacoloAllExport`: `attiva(...)` deriva da
   * uno stato, e fra il gesto e il render c'è una finestra in cui il pulsante
   * di export è ancora acceso.
   */
  const operazioneSullaBozza = attiva(
    "salvataggio", "creazione", "apertura", "ripristino", "eliminazione", "chiusura",
    "gpx", "pulizia-gpx",
  );
  operazioneSullaBozzaRif.current = operazioneSullaBozza;
  const descrizioni = inVolo.map((o) => DESCRIZIONE_OPERAZIONE[o.nome]).filter(Boolean);

  const messaggio = esito?.codice ? MESSAGGI[esito.codice] || esito.codice : null;
  const elenco = revisioni();

  return (
    <section className="border border-[var(--border-on-dark)] p-5" data-editor="tour">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="font-button text-xs uppercase tracking-[0.2em] text-[var(--accent-soft)]">
          {diagnostico ? "Editor TOUR · diagnostico" : "Editor TOUR"}
        </h3>
        <div className="flex items-center gap-3">
          <span
            className="font-button text-[10px] uppercase tracking-[0.2em]"
            data-stato-lavoro={sporco ? "non-salvato" : "salvato"}
            style={{ color: sporco ? "#E2857A" : "rgba(245,235,217,0.35)" }}
          >
            {sporco ? "Lavoro non salvato" : "Nessuna modifica in sospeso"}
          </span>
          {onChiudi && (
            <button
              type="button"
              onClick={chiudi}
              disabled={inTransizione}
              className="btn-mech inline-flex items-center gap-1.5 border border-[var(--border-on-dark)] px-2.5 py-1.5 font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/70 disabled:opacity-40"
            >
              <X size={12} aria-hidden="true" />
              Chiudi
            </button>
          )}
        </div>
      </div>

      <p className="mb-5 font-body text-xs leading-relaxed text-granite-mist/60">
        {diagnostico
          ? "Editor diagnostico: fonte, testi, fotografie, GPX, anteprima, confronto con il sito, cronologia, eliminazione ed export — PNG singoli e pacchetto ZIP. Lavora su un archivio isolato, separato da quello dello Studio."
          : "Parti da un tour del sito, scrivi i testi editoriali, scegli le fotografie e carica il GPX se serve. Poi esporti il Post, la Story o il pacchetto ZIP."}
      </p>

      {/* ---------------------------------------------------------- *
          La fonte: tour veri del sito, nessuno inventato
       * ---------------------------------------------------------- */}
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-button text-[10px] uppercase tracking-[0.2em] text-granite-mist/45">
            Tour dal sito ({tours.length})
          </span>
          <select
            aria-label="Tour dal sito"
            value={slugScelto}
            disabled={inTransizione}
            onChange={(e) => setSlugScelto(e.target.value)}
            className="min-w-[16rem] border border-[var(--border-on-dark)] bg-transparent px-2 py-1.5 font-body text-sm"
          >
            <option value="">— scegli un tour —</option>
            {tours.map((t) => (
              <option key={t.slug} value={t.slug}>
                {t.name || t.slug}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={crea}
          disabled={!tourScelto || inTransizione}
          className="btn-mech border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] disabled:opacity-40"
        >
          Crea bozza dal tour
        </button>
      </div>

      {/* ---------------------------------------------------------- *
          Le bozze TOUR già salvate
       * ---------------------------------------------------------- */}
      <div className="mb-5">
        <p className="mb-2 font-button text-[10px] uppercase tracking-[0.2em] text-granite-mist/45">
          Bozze TOUR salvate ({bozze.length})
        </p>
        {bozze.length === 0 ? (
          <p className="font-body text-xs text-granite-mist/45">Nessuna bozza TOUR nell&apos;archivio.</p>
        ) : (
          <ul className="space-y-1" data-elenco="bozze-tour">
            {bozze.map((b) => (
              <li key={b.id} data-bozza={b.id} className="font-body text-xs">
                <div className="flex flex-wrap items-baseline gap-2">
                  <button
                    type="button"
                    onClick={() => apriBozza(b.id)}
                    disabled={inTransizione}
                    className="btn-mech border border-[var(--border-on-dark)] px-2 py-1 font-button text-[10px] uppercase tracking-[0.16em] disabled:opacity-40"
                  >
                    Apri
                  </button>
                  <button
                    type="button"
                    data-azione="elimina"
                    onClick={() => {
                      setEsitoEliminazione(null);
                      setDaEliminare(b.id);
                    }}
                    disabled={inTransizione}
                    className="btn-mech inline-flex items-center gap-1 border border-[var(--border-on-dark)] px-2 py-1 font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/60 disabled:opacity-40"
                  >
                    <Trash2 size={11} aria-hidden="true" />
                    Elimina
                  </button>
                  <span className="text-granite-mist/75">{b.titolo || "(senza titolo)"}</span>
                  {contenuto?.id === b.id && (
                    <span className="font-button text-[10px] uppercase tracking-[0.16em] text-[var(--accent)]">
                      aperta
                    </span>
                  )}
                </div>
                {daEliminare === b.id && (
                  <ConfermaDueTempi
                    domanda={`Eliminare «${b.titolo || "(senza titolo)"}»?`}
                    nota="La cancellazione è definitiva. Le fotografie e il file GPX restano nell'archivio: eliminare una bozza non li tocca."
                    etichettaConferma="Conferma eliminazione"
                    onConferma={() => eliminaOra(b.id)}
                    onAnnulla={() => setDaEliminare(null)}
                    disabilitato={inTransizione}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {esitoEliminazione && (
          <p className="mt-2 font-body text-xs" data-esito-eliminazione={esitoEliminazione}>
            {MESSAGGI[esitoEliminazione] || esitoEliminazione}
          </p>
        )}
      </div>

      {(messaggio || notaTransizione || descrizioni.length > 0) && (
        <div className="mb-5 border-l-2 border-[var(--border-on-dark)] pl-3" role="status">
          {descrizioni.map((d) => (
            <p key={d} className="font-body text-sm text-granite-mist/70">
              {d}
            </p>
          ))}
          {messaggio && (
            <p className="font-body text-sm" data-esito={esito.codice}>
              {messaggio}
            </p>
          )}
          {notaTransizione && (
            <p className="font-body text-sm text-granite-mist/70">{notaTransizione}</p>
          )}
        </div>
      )}

      {!contenuto ? (
        <p className="font-body text-xs text-granite-mist/45">
          Nessuna bozza aperta: scegli un tour e creane una, oppure aprine una salvata.
        </p>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Fattuali contenuto={contenuto} />
            <Editoriale
              contenuto={contenuto}
              scrivi={scriviEditoriale}
              scriviCaption={scriviCaption}
              disabilitato={inScrittura}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <MediaTour
              contenuto={contenuto}
              leggiMedia={leggiMedia}
              scriviMedia={scriviMedia}
              url={url}
              onLibreriaCambiata={ricaricaMedia}
              disabilitato={inScrittura}
            />
            <div className="space-y-6">
              <GpxTour
                contenuto={contenuto}
                traccia={tracciaGpx}
                esito={esitoGpx}
                onCarica={gpxCarica}
                onRicarica={gpxRicarica}
                onRimuovi={gpxRimuovi}
                onConserva={gpxConserva}
                disabilitato={inScrittura}
                occupato={inGpx}
              />
              <FonteTour
                contenuto={contenuto}
                tourAttuale={tourDellaFonte}
                onConfronta={confrontaConLaFonte}
                onRiallinea={riallineaAllaFonte}
                disabilitato={inScrittura}
              />
              <CronologiaTour
                revisioni={elenco}
                onRipristina={ripristinaRevisione}
                disabilitato={inTransizione}
              />
            </div>
          </div>

          <ExportTour
            contenuto={contenuto}
            sorgenti={sorgenti}
            disabilitato={operazioneSullaBozza || exportVideoVivo}
            modo={modo}
            onOccupato={segnaExport}
            primaDiEsportare={ostacoloAllExport}
            onPacchettoRiuscito={dopoIlPacchetto}
          />
          {/*
            La Story in movimento: un export **separato** dalla Story PNG e dal
            pacchetto. Stesso ostacolo di partenza dei gesti PNG
            (`ostacoloAllExport`), stessa occupazione dell'editor — la guardia
            di 6.3O trattiene cambio di rubrica e navigazione finché dura.
          */}
          <StoryVideoTour
            contenuto={contenuto}
            sorgenti={sorgenti}
            disabilitato={operazioneSullaBozza || exportPngVivo}
            onOccupato={segnaVideo}
            primaDiEsportare={ostacoloAllExport}
          />
          {esitoPulizia && (
            <div className="space-y-2">
              <p className="font-body text-xs" data-esito-pulizia={esitoPulizia}>
                {MESSAGGI[esitoPulizia] || esitoPulizia}
              </p>
              {puliziaDaRiprendere && (
                <button
                  type="button"
                  data-riprendi-pulizia="gpx"
                  onClick={riprendiPulizia}
                  disabled={inTransizione}
                  className="border border-[var(--border-on-dark)] px-3 py-1.5 font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/70 disabled:opacity-40"
                >
                  Riprendi la pulizia del GPX
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {contenuto && (
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={salvaOra}
            disabled={inTransizione}
            className="btn-mech inline-flex items-center gap-2 bg-[var(--cta)] px-4 py-2.5 text-sm text-[var(--cta-text)] disabled:opacity-50"
          >
            <Save size={15} aria-hidden="true" />
            Salva
          </button>
          {sporco && (
            <span className="inline-flex items-center gap-1.5 font-body text-xs text-[#E2857A]">
              <AlertTriangle size={13} aria-hidden="true" />
              Ci sono modifiche non salvate.
            </span>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * I fatti, in sola lettura e visivamente staccati dall'editoriale.
 *
 * Non è una scelta estetica. Un campo fattuale scritto a mano si stacca dal
 * sito — `origine` diventa `manuale` e il confronto con la fonte smette di
 * riguardarlo — ed è una conseguenza che non deve capitare per aver cliccato
 * nel riquadro sbagliato. Qui si leggono, con la loro provenienza dichiarata;
 * scriverli avrà il suo capitolo e le sue difese.
 */
function Fattuali({ contenuto }) {
  const f = contenuto.fattuali || {};
  return (
    <div className="border border-[var(--border-on-dark)] p-4" data-parte="fattuali">
      <p className="mb-1 font-button text-[10px] uppercase tracking-[0.2em] text-granite-mist/45">
        Fatti · sola lettura
      </p>
      <p className="mb-3 font-body text-[11px] leading-snug text-granite-mist/40">
        Importati dal sito. Non si modificano da qui: scriverli a mano li staccherebbe dalla fonte.
      </p>
      <dl className="space-y-1.5">
        {CAMPI_FATTUALI.map(({ campo, etichetta }) => (
          <div key={campo} className="flex items-baseline justify-between gap-3" data-fatto={campo}>
            <dt className="font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/40">
              {etichetta}
            </dt>
            <dd className="text-right font-body text-xs text-granite-mist/75">
              {testoDi(f[campo]) || <span className="text-granite-mist/30">vuoto</span>}
              <span className="ml-2 font-button text-[9px] uppercase tracking-[0.14em] text-granite-mist/30">
                {provenienza(contenuto, campo)}
              </span>
            </dd>
          </div>
        ))}
        {ELENCHI_FATTUALI.map(({ campo, etichetta }) => (
          <div key={campo} className="flex items-baseline justify-between gap-3" data-fatto={campo}>
            <dt className="font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/40">
              {etichetta}
            </dt>
            <dd className="text-right font-body text-xs text-granite-mist/75">
              {(f[campo] || []).length} voci
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * I campi editoriali.
 *
 * Ogni input è **controllato dall'hook**: legge da `contenuto.editoriale` e
 * scrive con `scriviEditoriale`. Nessuno stato locale che rispecchi il testo —
 * sarebbe una seconda verità, libera di divergere da quella che finisce
 * sull'archivio, e renderebbe «non salvato» una bugia proprio nel momento in
 * cui serve.
 */
function Editoriale({ contenuto, scrivi, scriviCaption, disabilitato }) {
  const e = contenuto.editoriale || {};
  const caption = testoDi(e.caption?.testo);
  return (
    <div className="border border-[var(--border-on-dark)] p-4" data-parte="editoriale">
      <p className="mb-1 font-button text-[10px] uppercase tracking-[0.2em] text-[var(--accent-soft)]">
        Editoriale · scrivibile
      </p>
      <p className="mb-3 font-body text-[11px] leading-snug text-granite-mist/40">
        Testi di chi scrive. Titolo e descrizione arrivano dal sito come punto di partenza, non come
        fatti.
      </p>
      <div className="space-y-3">
        {CAMPI_EDITORIALI.map(({ campo, etichetta, righe }) => (
          <label key={campo} className="block">
            <span className="mb-1 block font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/40">
              {etichetta}
            </span>
            {righe > 1 ? (
              <textarea
                aria-label={etichetta}
                rows={righe}
                value={testoDi(e[campo])}
                disabled={disabilitato}
                onChange={(ev) => scrivi(campo, ev.target.value)}
                className="w-full border border-[var(--border-on-dark)] bg-transparent px-2 py-1.5 font-body text-sm disabled:opacity-50"
              />
            ) : (
              <input
                type="text"
                aria-label={etichetta}
                value={testoDi(e[campo])}
                disabled={disabilitato}
                onChange={(ev) => scrivi(campo, ev.target.value)}
                className="w-full border border-[var(--border-on-dark)] bg-transparent px-2 py-1.5 font-body text-sm disabled:opacity-50"
              />
            )}
          </label>
        ))}
        {/*
          La caption sta a parte perché non è un campo piatto come gli altri:
          `editoriale.caption` è un oggetto, e qui se ne scrive un attributo
          solo. Sta in fondo anche nella lettura, com'è nel pacchetto.
        */}
        <label className="block">
          <span className="mb-1 block font-button text-[10px] uppercase tracking-[0.16em] text-granite-mist/40">
            Caption del pacchetto
          </span>
          <textarea
            aria-label="Caption del pacchetto"
            rows={4}
            value={caption}
            disabled={disabilitato}
            onChange={(ev) => scriviCaption(ev.target.value)}
            className="w-full border border-[var(--border-on-dark)] bg-transparent px-2 py-1.5 font-body text-sm disabled:opacity-50"
          />
          <span className="mt-1 block font-body text-[10px] leading-snug text-granite-mist/35" data-caption-stato={caption.trim() ? "presente" : "assente"}>
            {caption.trim()
              ? "Esce nello ZIP come caption.txt, con questo testo esatto."
              : "Vuota: nello ZIP non entra nessun caption.txt."}
          </span>
        </label>
      </div>
    </div>
  );
}
