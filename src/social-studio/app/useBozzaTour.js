import { useCallback, useEffect, useRef, useState } from "react";
import { useArchivio } from "./ContestoArchivio";
import {
  leggiSlotDellaRubrica,
  scriviSlotDellaRubrica,
  slotDellaRubrica,
} from "../media/slot";
import { analizzaGpx } from "../motori/gpx";
import {
  ESITI,
  annunciaOccupazione,
  useRegistraGuardia,
  useRichiediTransizione,
} from "./transizione";
import { contenutoVuoto, ritaglio as schemaRitaglio } from "../fondamenta/schema";
import {
  confrontaTourConLaFonte,
  daTour,
  riallineaTourAllaFonte,
} from "../fondamenta/adapter-tour";
import {
  elencoRevisioni,
  registraRevisione,
  ripristinaRevisione,
} from "../fondamenta/versioni";

/**
 * Il ciclo di vita di una bozza TOUR, senza interfaccia.
 *
 * È il modello di stato che il futuro `EditorTour` monterà: creare da un tour
 * già normalizzato, scrivere, salvare, riaprire. Sta qui e non dentro un
 * componente perché la parte difficile non è il modulo grafico — è quello che
 * succede fra una richiesta all'archivio e la sua risposta, ed è esattamente
 * ciò che 6.3B ha imparato a difendere in EVENTI.
 *
 * **Questo hook non rende TOUR disponibile.** Il registro continua a
 * dichiararla `pianificata`, non c'è editor, non c'è template, e nulla di
 * quanto sta qui è raggiungibile dallo Studio. È un passo tecnico, e si misura
 * come tale.
 *
 * Una cosa che vale per l'uso: il fornitore delle transizioni tiene **una
 * guardia sola** (§18.6). Questo hook ne registra una, quindi non va montato
 * insieme a `EditorEvento` sotto lo stesso fornitore finché quel limite non è
 * risolto.
 */

/**
 * Gli esiti, come **codici**.
 *
 * Non frasi: che cosa si legge a schermo è una decisione editoriale, e non
 * spetta a questo livello. La futura interfaccia traduce; qui si dichiara solo
 * che cosa è successo, in modo che sia verificabile senza leggere testi.
 */
export const CODICI = {
  creata: "creata",
  aperta: "aperta",
  salvata: "salvata",
  // La scrittura è andata a buon fine, ma nel frattempo si è scritto altro:
  // il lavoro corrente **non** è quello sul disco.
  superataDaModifiche: "superata-da-modifiche",
  // La scrittura è andata a buon fine su un contenuto che non è più aperto.
  superataDaAltroContenuto: "superata-da-altro-contenuto",
  // L'id chiesto non è una bozza TOUR: non si sostituisce niente.
  nonUnaBozzaTour: "non-una-bozza-tour",
  erroreLettura: "errore-lettura",
  erroreScrittura: "errore-scrittura",
  erroreElenco: "errore-elenco",
  // La scrittura è **confermata** — l'archivio ha restituito un id — ma il
  // record non si è potuto rileggere. Non è un errore di scrittura: sul disco
  // c'è, semplicemente non lo si è potuto convalidare.
  riletturaFallita: "rilettura-fallita",
  // Si è riprovato a salvare, ma la base persistita non si riesce a recuperare:
  // riscriverci sopra cancellerebbe uno stato che c'è. Si riprova più tardi.
  baseNonRecuperata: "base-non-recuperata",
  // Il riallineamento alla fonte: accettata la nuova istantanea del tour.
  fonteAccettata: "fonte-accettata",
  fonteAssente: "fonte-assente",
  nessunaBozza: "nessuna-bozza",
  // La bozza aperta non viene da quel tour: accettarne l'istantanea
  // significherebbe dire che descrive un percorso che non descrive.
  fonteNonCorrispondente: "fonte-non-corrispondente",
  // Il confronto con la fonte: l'istantanea regge, oppure il sito è cambiato.
  fonteAllineata: "fonte-allineata",
  fonteCambiata: "fonte-cambiata",
  // L'identità corrisponde, ma manca l'istantanea: non c'è niente con cui
  // confrontare. È un caso diverso da una fonte che non corrisponde.
  fonteNonConfrontabile: "fonte-non-confrontabile",
  // L'eliminazione di una bozza.
  eliminata: "eliminata",
  eliminazioneOccupata: "eliminazione-occupata",
  modificheNonSalvate: "modifiche-non-salvate",
  erroreEliminazione: "errore-eliminazione",
  // Cancellata davvero, ma l'elenco è rimasto indietro: non è un fallimento e
  // non va ripetuta.
  eliminataElencoNonAggiornato: "eliminata-elenco-non-aggiornato",
  // Salvare ed eliminare la stessa bozza si escludono a vicenda: chi arriva
  // secondo aspetta che il primo finisca, e riprova.
  operazioneInConflitto: "operazione-in-conflitto",
  // Il ripristino di una revisione.
  revisioneRipristinata: "revisione-ripristinata",
  revisioneInesistente: "revisione-inesistente",
  // Il punto di creazione non porta con sé uno stato: non c'è dove tornare.
  revisioneNonRipristinabile: "revisione-non-ripristinabile",
  // Gli slot fotografici.
  mediaAssegnato: "media-assegnato",
  slotMediaNonValido: "slot-media-non-valido",
  ritaglioMediaNonValido: "ritaglio-media-non-valido",
  /*
   * Il ciclo GPX. Viaggiano su `esitoGpx`, non su `esito`: la ricostruzione
   * della traccia è asincrona e arriva dopo un'apertura o un ripristino, e
   * scriverla nello stesso canale coprirebbe l'esito di quel gesto — «aperta»
   * diventerebbe «blob assente», e chi ha aperto la bozza non saprebbe più se
   * l'apertura è riuscita.
   */
  gpxCaricato: "gpx-caricato",
  gpxRicostruito: "gpx-ricostruito",
  gpxRimosso: "gpx-rimosso",
  // Tolto un caricamento che non era ancora arrivato nel contenuto: non c'è
  // nessun riferimento da togliere, quindi non è una «rimozione».
  gpxCaricamentoAnnullato: "gpx-caricamento-annullato",
  // Non c'è nessun riferimento da ricostruire o da togliere: non è un errore.
  nessunGpx: "nessun-gpx",
  // Non è un Blob, o non se ne riesce a leggere il testo.
  fileGpxNonValido: "file-gpx-non-valido",
  // XML malformato, oppure un XML che non è un GPX.
  gpxIllegibile: "gpx-illeggibile",
  // GPX legittimo, ma senza un solo segmento utilizzabile: non c'è geometria.
  gpxSenzaTraccia: "gpx-senza-traccia",
  // Il riferimento c'è, il binario nell'archivio no. Il riferimento **resta**.
  gpxBlobAssente: "gpx-blob-assente",
  erroreArchivioGpx: "errore-archivio-gpx",
  gpxOccupato: "gpx-occupato",
  // La risposta è arrivata quando non contava più: non si applica, e non
  // sostituisce né la traccia né l'esito della sessione nuova.
  gpxSuperato: "gpx-superato",
  conservaGpxAggiornata: "conserva-gpx-aggiornata",
  conservaGpxNonValida: "conserva-gpx-non-valida",
  /*
   * La pulizia dopo un pacchetto completato, che è l'unico momento in cui
   * `conservaGpx` viene rispettata. Cinque esiti distinti, perché sono cinque
   * situazioni diverse e appiattirle significherebbe dire una cosa per l'altra.
   */
  // `conservaGpx` è acceso: il file resta, ed è quel che si è chiesto.
  gpxConservato: "gpx-conservato",
  // Riferimento tolto, bozza persistita, binario eliminato: fatto tutto.
  gpxPulito: "gpx-pulito",
  /*
   * La rimozione del riferimento non è arrivata sul disco. Il binario **non**
   * si tocca: cancellarlo lascerebbe un record che punta a un file distrutto.
   * L'export resta riuscito; è la pulizia a non essere completata.
   */
  gpxPuliziaNonPersistita: "gpx-pulizia-non-persistita",
  /*
   * Il contenuto è persistito senza riferimento, ma il binario non si è
   * potuto cancellare. Non si ripete l'esportazione per un orfano: si dice
   * che è rimasto.
   */
  gpxOrfanoRimasto: "gpx-orfano-rimasto",
  /*
   * Fatto tutto, ma l'elenco delle bozze è rimasto indietro.
   *
   * `scrivi` distingue il record scritto **e riletto** (`salvata`) da quello
   * scritto, riletto e seguito da un `elenca` che ha rifiutato
   * (`errore-elenco`). In tutti e due i casi il disco porta il contenuto senza
   * riferimento, quindi il binario si può cancellare: trattarli allo stesso
   * modo dei casi incerti conservava un blob ormai orfano, e non lo diceva.
   */
  gpxPulitoElencoIndietro: "gpx-pulito-elenco-indietro",
  /*
   * La pulizia riguardava un'altra bozza, un'altra sessione o un altro file.
   *
   * Fra il successo dello ZIP e la cancellazione del binario si può aprire,
   * creare o ripristinare qualcos'altro: applicare la politica lì sopra
   * cancellerebbe il file di un lavoro che non l'ha chiesto.
   */
  gpxAltraBozza: "gpx-altra-bozza",
  /*
   * Un'esportazione è in corso: questo gesto cambierebbe la bozza sotto la
   * cattura. Vale fino alla fine dell'eventuale pulizia GPX, non fino al
   * download dello ZIP.
   */
  exportInCorso: "export-in-corso",
  /*
   * Il file che si stava per cancellare è di nuovo citato.
   *
   * Fra un `gpx-orfano-rimasto` e il suo ritentativo può passare qualunque
   * cosa, e la cronologia può rimettere quel riferimento nella bozza: a quel
   * punto cancellarlo non ripara niente, crea il danno che la pulizia esiste
   * per evitare. Il sospeso **resta**: tolto di nuovo il riferimento, si ripara.
   */
  gpxDiNuovoRiferito: "gpx-di-nuovo-riferito",
  /*
   * Non si è potuto **dimostrare** che il file sia orfano: l'archivio non ha
   * risposto. Chiuso in difetto — un binario di troppo si recupera, un record
   * che punta al nulla no.
   */
  gpxOrfanoNonDimostrabile: "gpx-orfano-non-dimostrabile",
};

/**
 * Quando la rimozione del riferimento è **davvero** sul disco.
 *
 * `salvata` è il caso pieno. `errore-elenco` è il record scritto e riletto, con
 * il solo `elenca` rifiutato: il contenuto persistito non cita più il GPX, e
 * cancellarne il binario non può lasciare un riferimento appeso. Tutto il
 * resto — scrittura fallita, rilettura non convalidata, scrittura superata — è
 * incerto, e nell'incertezza il file non si tocca.
 */
const PERSISTENZA_CONFERMATA = new Set([CODICI.salvata, CODICI.erroreElenco]);

/** A che punto si è fermata una pulizia rimasta a metà. */
const FASI_PULIZIA = Object.freeze({ persistenza: "persistenza", binario: "binario" });

/**
 * Se la pulizia riguarda ancora lo stesso lavoro.
 *
 * Bozza, sessione e — quando lo si chiede — file. La sessione serve perché
 * riaprire *la stessa* bozza ne comincia una nuova, con un contenuto che viene
 * dal disco: l'id da solo non basta a dire che è lo stesso lavoro.
 */
function stessaIdentitaGpx(attesa, contenuto, sessione, idBlobOra) {
  if (!attesa) return true;
  if ((contenuto?.id ?? null) !== (attesa.id ?? null)) return false;
  if (sessione !== attesa.sessione) return false;
  if (idBlobOra !== null && (idBlobOra ?? null) !== (attesa.idBlob ?? null)) return false;
  return true;
}

/**
 * Un `idBlob` è una **chiave opaca** di SocialStorage, non un modo per portarsi
 * dentro l'immagine né per indicare un file altrove.
 *
 * L'elenco dei prefissi vietati non bastava: era una lista di casi noti, e
 * bastava uno schema non elencato (`ftp:`), un percorso relativo
 * (`cartella/foto.jpg`), una unità Windows con lo slash (`C:/foto.jpg`), un
 * percorso UNC o la stringa vuota per passare indenne. Al posto dell'elenco di
 * ciò che è vietato c'è la forma di ciò che è ammesso.
 */
/** Qualunque separatore di percorso: URL, POSIX, Windows, UNC, relativi. */
const IDBLOB_SEPARATORE = /[/\\]/;
/** Qualunque schema URI, non solo quelli che ci erano venuti in mente. */
const IDBLOB_SCHEMA_URI = /^[A-Za-z][A-Za-z0-9+.-]*:/;

/**
 * Se questo valore può essere la chiave di un blob.
 *
 * Serve una stringa non vuota, senza spazi ai bordi, senza separatori di
 * percorso e senza schema. Gli id che SocialStorage produce davvero
 * (`img-1757000000000-a1b2c3`) la soddisfano; un URL, un percorso o un data URL
 * no.
 */
const idBlobAmmesso = (v) =>
  typeof v === "string" &&
  v !== "" &&
  v === v.trim() &&
  !IDBLOB_SEPARATORE.test(v) &&
  !IDBLOB_SCHEMA_URI.test(v);

/**
 * Normalizza un ritaglio, oppure dice che non lo è.
 *
 * Filtrare i nomi dei campi non bastava: valori fuori dominio e tipi sbagliati
 * entravano in memoria e fallivano soltanto al salvataggio, come generico
 * «errore di scrittura», **dopo** che l'hook aveva già accettato e mostrato la
 * modifica. La convalida va al confine pubblico, e usa lo schema `ritaglio` che
 * già esiste — non una seconda definizione di che cosa sia valido.
 *
 * Le guardie esplicite su `Blob`, `File` e array non sono ridondanti: quegli
 * oggetti non hanno le proprietà del ritaglio, e uno schema fatto di soli campi
 * con valore predefinito li accetterebbe trasformandoli in un ritaglio vuoto —
 * cioè esattamente nel modo peggiore di fallire.
 *
 * Per la stessa ragione un oggetto con `idBlob` assente o `null` non è
 * un'assegnazione valida: lo schema gli darebbe `null` per difetto e lascerebbe
 * passare un ritaglio che non indica nessuna fotografia. Per togliere una
 * fotografia si passa `null` come valore **intero**, non un ritaglio svuotato.
 *
 * @returns {{valido: true, valore: object|null}|{valido: false}}
 */
function normalizzaRitaglio(r) {
  if (r === null) return { valido: true, valore: null };
  if (r === undefined || typeof r !== "object" || Array.isArray(r)) return { valido: false };
  if (typeof Blob !== "undefined" && r instanceof Blob) return { valido: false };
  if (typeof File !== "undefined" && r instanceof File) return { valido: false };

  const esito = schemaRitaglio.safeParse(r);
  if (!esito.success) return { valido: false };
  const valore = esito.data;
  if (!idBlobAmmesso(valore.idBlob)) return { valido: false };
  return { valido: true, valore };
}

const CATEGORIA = "tour";

/**
 * Uguaglianza strutturale: l'ordine delle chiavi non conta, quello degli
 * elementi sì.
 *
 * `JSON.stringify` sembrava sufficiente e non lo è: due oggetti con le stesse
 * coppie inserite in ordine diverso producono stringhe diverse. `versione.dati`
 * è `z.unknown()` — la convalida non normalizza ricorsivamente quello che c'è
 * dentro — quindi un backup o un record migrato può arrivare qui con le chiavi
 * in un altro ordine e far sembrare diverso ciò che è identico.
 */
function ugualeStrutturalmente(a, b) {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== "object" || typeof b !== "object") return false;

  const aArray = Array.isArray(a);
  if (aArray !== Array.isArray(b)) return false;
  if (aArray) {
    // Negli array l'ordine è informazione: due sequenze diverse sono diverse.
    return a.length === b.length && a.every((v, i) => ugualeStrutturalmente(v, b[i]));
  }

  const chiaviA = Object.keys(a);
  const chiaviB = Object.keys(b);
  if (chiaviA.length !== chiaviB.length) return false;
  return chiaviA.every(
    (k) => Object.prototype.hasOwnProperty.call(b, k) && ugualeStrutturalmente(a[k], b[k]),
  );
}

/**
 * Quel tour e quella bozza parlano dello stesso percorso?
 *
 * L'identità dev'essere la stessa **e dichiarata**: senza uno slug non si sa da
 * quale tour venga la bozza, e accettarne o confrontarne l'istantanea le
 * farebbe dire di descrivere un percorso che non descrive. È il requisito
 * comune alle due operazioni sulla fonte: se divergessero, una potrebbe
 * accettare ciò che l'altra rifiuta.
 */
function identitaCompatibile(contenuto, tour) {
  const suo = contenuto?.fonte;
  return Boolean(
    contenuto?.categoria === CATEGORIA &&
      suo?.tipo === "tour" &&
      suo?.slug &&
      tour?.slug &&
      suo.slug === tour.slug,
  );
}

/**
 * …e c'è qualcosa con cui confrontarlo?
 *
 * L'istantanea serve **solo** per confrontare, e va tenuta distinta
 * dall'identità: una bozza compatibile ma senza istantanea — da un backup o da
 * un record vecchio — non è confrontabile, ma **si può riallineare**, ed è anzi
 * il modo di ripararla. Chiedere l'istantanea anche al riallineamento
 * impedirebbe l'unica operazione capace di ricostruirla.
 */
function fonteConfrontabile(contenuto, tour) {
  return identitaCompatibile(contenuto, tour) && Boolean(contenuto.fonte.istantanea);
}

/**
 * @param {object} [opzioni]
 * @param {string} [opzioni.urlBase]  la base con cui l'adapter compone l'URL
 * @param {() => boolean} [opzioni.occupato]  operazioni esclusive che l'hook non
 *   vede, dette da chi lo usa — oggi l'esportazione e la sua pulizia GPX
 */
export function useBozzaTour({ urlBase = "", occupato: occupatoEsterno } = {}) {
  const { archivio } = useArchivio();
  const richiedi = useRichiediTransizione();

  const [contenuto, setContenuto] = useState(null);
  const [sporco, setSporco] = useState(false);
  const [bozze, setBozze] = useState([]);
  const [esito, setEsito] = useState(null);

  /*
   * Il contenuto corrente leggibile da una funzione asincrona già partita, e un
   * contatore delle modifiche. Sono le due fotografie che permettono, al
   * ritorno da un'attesa, di sapere se il mondo è ancora quello di prima: senza
   * di esse una risposta tardiva applica dati vecchi sopra battute nuove.
   */
  const contenutoRif = useRef(null);
  contenutoRif.current = contenuto;
  const modificheRif = useRef(0);
  /*
   * Lo stato «non salvato», leggibile **senza aspettare il render**.
   *
   * La guardia viene interrogata da un gesto che può arrivare nello stesso giro
   * della modifica: leggere lo stato di React significherebbe leggere quello di
   * prima, e una sostituzione passerebbe senza chiedere nulla, portandosi via
   * il lavoro appena scritto.
   */
  const sporcoRif = useRef(false);
  /*
   * La **sessione** del contenuto: cambia solo quando il contenuto viene
   * sostituito — creato o aperto — non quando lo si scrive.
   *
   * Serve dove l'identità non basta. Riaprire la stessa bozza dopo averla
   * abbandonata dà lo stesso `id` ma è un'altra sessione di lavoro, e
   * un'operazione partita prima non deve applicarvi nulla. E serve distinta dal
   * contatore delle modifiche, perché scrivere durante un'attesa non deve far
   * buttare via il recupero: il lavoro più recente va conservato.
   */
  const sessioneRif = useRef(0);
  /** L'ultimo stato che risulta essere sul disco: serve alle revisioni. */
  const salvatoRif = useRef(null);
  /** La scrittura in volo, per non farne partire due per lo stesso gesto. */
  const scritturaRif = useRef(null);
  /**
   * L'id che quella scrittura sta salvando.
   *
   * La promessa da sola non basta: dice *che* si sta scrivendo, non *su cosa*.
   * Senza questo, un salvataggio sospeso e un'eliminazione della stessa bozza
   * non si vedono, e chi finisce per ultimo vince — un salvataggio tardivo
   * ricrea un record appena cancellato.
   */
  const scritturaIdRif = useRef(null);
  /**
   * L'id che un'apertura sta leggendo.
   *
   * Serve per lo stesso motivo dell'id in scrittura: una bozza aperta mentre la
   * si stava eliminando resterebbe in memoria dichiarata **pulita**, con una
   * base persistita che sul disco non esiste più.
   */
  const aperturaIdRif = useRef(null);
  /**
   * L'ultima scrittura conclusa: `{ seq, codice }`.
   *
   * Il numero progressivo serve a sapere **se quella scrittura è la propria**:
   * un codice globale, da solo, potrebbe appartenere a un'operazione
   * precedente, e leggerlo porterebbe a scambiare il successo di una per il
   * fallimento di un'altra.
   */
  const ultimaScritturaRif = useRef({ seq: 0, codice: null });
  /**
   * Una pulizia GPX rimasta a metà: `{ id, sessione, idBlob, fase }`.
   *
   * È l'unico modo per poterla riprendere. Dopo un `gpx-orfano-rimasto` il
   * riferimento non è più nel contenuto, quindi nessun gesto ordinario
   * saprebbe più quale binario cancellare.
   */
  const puliziaInSospesoRif = useRef(null);
  /**
   * Il binario che sta sparendo **adesso**: `{ id, idBlob }`, o `null`.
   *
   * Fra la prova d'orfanità e la fine di `eliminaBlob` c'è un'attesa, e durante
   * quell'attesa l'hook non teneva niente. Un ripristino poteva rimettere lo
   * stesso `idBlob` nel contenuto e un salvataggio portarlo sul disco **prima**
   * che la cancellazione finisse: un record persistito che cita un file appena
   * distrutto, prodotto dal gesto che esiste per riparare.
   *
   * Non è lo stesso caso di una revisione ripristinata **dopo** una
   * cancellazione conclusa: quella è una scelta già presa, e dichiara
   * `gpx-blob-assente`. Qui si tratta di una scrittura che si infila *mentre*
   * il file sta sparendo, e che non deve arrivare al disco.
   */
  const cancellazioneBlobRif = useRef(null);
  /**
   * Un ripristino già costruito ma non ancora sul disco:
   * `{ id, n, sessione }`.
   *
   * Lo stato in memoria contiene **già** la voce «stato prima del ripristino»,
   * perché `ripristinaRevisione` la registra prima di scrivere. Se la scrittura
   * fallisce, quel contenuto resta lì: un salvataggio ordinario lo tratterebbe
   * come una modifica qualunque e ne registrerebbe un'altra, duplicando lo
   * stesso stato nella cronologia.
   */
  const ripristinoPendenteRif = useRef(null);
  /**
   * Il debito lasciato da una scrittura confermata ma non riletta: `{ id }`.
   *
   * Finché c'è, la base in memoria è più vecchia di quella sul disco, e
   * riscriverci sopra farebbe sparire dalla storia lo stato appena persistito.
   */
  const recuperoRif = useRef(null);
  /** Falso dopo lo smontaggio: nessun effetto tardivo. */
  const vivoRif = useRef(true);
  /** L'id in corso di eliminazione, o null: una alla volta. */
  const eliminazioneRif = useRef(null);

  useEffect(() => {
    vivoRif.current = true;
    return () => {
      vivoRif.current = false;
    };
  }, []);

  /**
   * Ricarica l'elenco e **riporta** com'è andata, invece di rigettare.
   *
   * È un'operazione pubblica: chi la chiama non deve doversi ricordare di
   * metterci un `catch` attorno, o un archivio momentaneamente indisponibile
   * diventa una rejection che nessuno raccoglie. Gli errori qui sono esiti,
   * come dappertutto in questo contratto.
   *
   * @returns {Promise<{codice: string|null}>}
   */
  const ricarica = useCallback(async () => {
    try {
      const elenco = await archivio.elenca({ categoria: CATEGORIA });
      if (!vivoRif.current) return { codice: null };
      setBozze(elenco);
      return { codice: null };
    } catch {
      if (vivoRif.current) setEsito({ codice: CODICI.erroreElenco });
      return { codice: CODICI.erroreElenco };
    }
  }, [archivio]);

  useEffect(() => {
    ricarica();
  }, [ricarica]);

  /* ================================================================ *
   * Scrivere
   * ================================================================ */

  /** Cambia insieme stato e riferimento: non devono mai divergere. */
  const segnaSporco = useCallback((valore) => {
    sporcoRif.current = valore;
    setSporco(valore);
  }, []);

  /**
   * Ogni modifica passa da qui: è così che «non salvato» resta veritiero.
   *
   * Il riferimento si aggiorna **subito**, non al render successivo. Fra una
   * modifica e l'operazione che la segue, nello stesso giro, React non ha
   * ancora ridisegnato: un salvataggio che leggesse lo stato lavorerebbe su
   * dati vecchi, e il contatore — già incrementato — lo farebbe passare per
   * buono, riscrivendo sopra la modifica appena fatta senza un avviso.
   *
   * `fn` si applica due volte, al riferimento e allo stato, e per questo
   * dev'essere pura: sotto `StrictMode` React invoca gli aggiornatori due volte
   * di suo, e un effetto collaterale qui dentro si vedrebbe doppio.
   */
  const aggiorna = useCallback(
    (fn) => {
      modificheRif.current += 1;
      if (contenutoRif.current) contenutoRif.current = fn(contenutoRif.current);
      setContenuto((c) => (c ? fn(c) : c));
      segnaSporco(true);
      setEsito(null);
    },
    [segnaSporco],
  );

  const scriviEditoriale = useCallback(
    (campo, valore) =>
      aggiorna((c) => ({ ...c, editoriale: { ...c.editoriale, [campo]: valore } })),
    [aggiorna],
  );

  /**
   * Scrivere un fatto a mano lo stacca dal sito.
   *
   * `origine` non è decorazione: è ciò che permette di dire se un dato viene
   * dal sito o dalla mano di chi scrive, e quindi se un cambiamento sul sito lo
   * deve ancora riguardare.
   */
  const scriviFattuale = useCallback(
    (campo, valore) =>
      aggiorna((c) => ({
        ...c,
        fattuali: {
          ...c.fattuali,
          [campo]: valore,
          origine: { ...c.fattuali.origine, [campo]: "manuale" },
        },
      })),
    [aggiorna],
  );

  /* ================================================================ *
   * GPX: il riferimento si salva, la geometria no
   * ================================================================ */

  /**
   * Tre cose distinte, e conviene tenerle separate a mente:
   *
   * 1. il **riferimento** `{ idBlob, nome, byte }` in `mappa.gpx`, che è l'unica
   *    parte che entra nel record salvato, nei backup e nelle revisioni;
   * 2. il **binario** nell'archivio, privato, che non esce mai dal browser se
   *    non su richiesta esplicita;
   * 3. la **geometria derivata** — segmenti, waypoint, metriche — che vive solo
   *    qui in memoria e si ricostruisce dal file ogni volta che serve.
   *
   * Copiare la geometria nel contenuto sembrerebbe più comodo, e sarebbe il
   * modo più rapido di far crescere senza controllo record, revisioni e
   * backup: una traccia di poche migliaia di punti pesa più di tutto il resto
   * della bozza messo insieme, e verrebbe duplicata a ogni revisione.
   */
  const [tracciaGpx, setTracciaGpx] = useState(null);
  /**
   * Il canale separato degli esiti GPX.
   *
   * `esito` racconta che cosa è successo alla **bozza**; questo che cosa è
   * successo alla **traccia**. Tenerli insieme farebbe sparire il primo: la
   * ricostruzione parte da sola dopo un'apertura, e il suo esito arriverebbe
   * dopo, coprendo «aperta» con un problema del file.
   */
  const [esitoGpx, setEsitoGpx] = useState(null);
  const tracciaGpxRif = useRef(null);
  /** Un'operazione GPX chiesta da fuori alla volta: la seconda non parte. */
  const gpxInVoloRif = useRef(false);
  /**
   * La generazione del ciclo GPX.
   *
   * Ogni operazione la incrementa, e una risposta si applica **solo** se la
   * generazione è ancora la sua. È ciò che rende innocua una lettura partita
   * per la bozza A e tornata quando è aperta la B: senza, il file di A
   * comparirebbe sotto il contenuto di B, che non lo riferisce.
   */
  const gpxTokenRif = useRef(0);

  /** Traccia e riferimento cambiano insieme: non devono mai divergere. */
  const poniTraccia = useCallback((t) => {
    tracciaGpxRif.current = t;
    setTracciaGpx(t);
  }, []);

  /** Registra l'esito GPX **e** lo restituisce: nessuna rejection, mai. */
  const riportaGpx = useCallback((codice) => {
    if (vivoRif.current) setEsitoGpx(codice ? { codice } : null);
    return { codice };
  }, []);

  /**
   * Se una risposta tardiva conta ancora.
   *
   * Tre condizioni, e servono tutte: l'albero è ancora montato, nessuna altra
   * operazione GPX è partita nel frattempo, e la bozza è la stessa sessione di
   * lavoro — riaprire la stessa bozza dà lo stesso `id` ma non è la stessa
   * sessione, e una risposta di prima non le appartiene.
   */
  const gpxAncoraMia = useCallback(
    (token, sessione) =>
      vivoRif.current &&
      gpxTokenRif.current === token &&
      sessioneRif.current === sessione &&
      Boolean(contenutoRif.current),
    [],
  );

  /**
   * Rilegge il binario e ricostruisce la geometria, senza toccare la bozza.
   *
   * Un fallimento **non cancella il riferimento**: il file manca o è rotto, ma
   * il fatto che quella bozza abbia quel GPX è un dato, e buttarlo via per un
   * problema di lettura significherebbe perdere l'unica traccia di che cosa
   * ricaricare. Si lascia il riferimento, si azzera la geometria e si dice
   * perché.
   *
   * @returns {Promise<{codice: string}>}
   */
  const ricostruisciGpx = useCallback(
    async (rif, token, sessione) => {
      // Anche il riferimento dev'essere ancora quello: sostituire il GPX
      // mentre si legge il vecchio rende il vecchio irrilevante.
      const mia = () =>
        gpxAncoraMia(token, sessione) &&
        (contenutoRif.current?.mappa?.gpx?.idBlob ?? null) === rif.idBlob;
      const superata = { codice: CODICI.gpxSuperato };

      let binario = null;
      try {
        binario = await archivio.leggiBlob(rif.idBlob);
      } catch {
        if (!mia()) return superata;
        poniTraccia(null);
        return riportaGpx(CODICI.erroreArchivioGpx);
      }
      if (!mia()) return superata;

      if (!binario) {
        poniTraccia(null);
        return riportaGpx(CODICI.gpxBlobAssente);
      }

      let analisi = null;
      try {
        analisi = analizzaGpx(await binario.text(), rif.nome || "percorso.gpx");
      } catch {
        if (!mia()) return superata;
        poniTraccia(null);
        return riportaGpx(CODICI.gpxIllegibile);
      }
      if (!mia()) return superata;

      if (!analisi.segmenti.length) {
        poniTraccia(null);
        return riportaGpx(CODICI.gpxSenzaTraccia);
      }

      poniTraccia({ ...analisi, nomeFile: rif.nome || "", idBlob: rif.idBlob });
      return riportaGpx(CODICI.gpxRicostruito);
    },
    [archivio, gpxAncoraMia, poniTraccia, riportaGpx],
  );

  /**
   * Riallinea la traccia al contenuto appena sostituito.
   *
   * Si chiama dopo ogni sostituzione — creazione, apertura, ripristino — e la
   * prima cosa che fa è **azzerare** la geometria precedente: appartiene alla
   * bozza di prima, e lasciarla lì un istante di troppo mostrerebbe il percorso
   * sbagliato sotto il contenuto nuovo. Non aspetta: la lettura del binario è
   * asincrona, e l'apertura non deve dipendere da un file che potrebbe non
   * esserci.
   */
  const riallineaGpxAlContenuto = useCallback(
    (c) => {
      const token = (gpxTokenRif.current += 1);
      const sessione = sessioneRif.current;
      poniTraccia(null);
      const rif = c?.mappa?.gpx;
      if (!rif?.idBlob) {
        if (vivoRif.current) setEsitoGpx(null);
        return Promise.resolve({ codice: CODICI.nessunGpx });
      }
      return ricostruisciGpx(rif, token, sessione);
    },
    [poniTraccia, ricostruisciGpx],
  );

  /**
   * Prende un file, lo analizza, e **solo se regge** lo mette nell'archivio.
   *
   * L'ordine non è un dettaglio: analizzare dopo aver salvato lascerebbe
   * nell'archivio il binario di ogni file sbagliato — un XML rotto, un PDF
   * rinominato — senza nessun contenuto che lo riferisca e senza nessuno che se
   * ne ricordi. Si convalida prima, si scrive dopo.
   *
   * Non salva la bozza: caricare un file è una modifica come le altre, e
   * diventa persistente solo con `salva`.
   *
   * @param {Blob|File} file
   * @returns {Promise<{codice: string}>} esito esplicito, senza eccezioni
   */
  const caricaGpx = useCallback(
    async (file) => {
      if (!contenutoRif.current) return riportaGpx(CODICI.nessunaBozza);
      if (gpxInVoloRif.current) return riportaGpx(CODICI.gpxOccupato);
      if (typeof Blob === "undefined" || !(file instanceof Blob)) {
        return riportaGpx(CODICI.fileGpxNonValido);
      }

      const token = (gpxTokenRif.current += 1);
      const sessione = sessioneRif.current;
      gpxInVoloRif.current = true;
      // Una risposta che non conta più non scrive nulla: né traccia né esito.
      const chiudi = (codice) =>
        gpxAncoraMia(token, sessione) ? riportaGpx(codice) : { codice: CODICI.gpxSuperato };

      try {
        const nome = typeof file.name === "string" && file.name ? file.name : "percorso.gpx";
        const byte = Number.isFinite(file.size) ? file.size : 0;

        let testo = null;
        try {
          testo = await file.text();
        } catch {
          return chiudi(CODICI.fileGpxNonValido);
        }

        let analisi = null;
        try {
          analisi = analizzaGpx(testo, nome);
        } catch {
          return chiudi(CODICI.gpxIllegibile);
        }
        if (!analisi.segmenti.length) return chiudi(CODICI.gpxSenzaTraccia);

        /*
         * Leggere il file è un'attesa come le altre, e in mezzo il caricamento
         * può essere stato annullato o superato. Chiedersene conto **qui**, un
         * istante prima di scrivere, evita di far nascere un binario che
         * nessuno collegherà mai a un contenuto: un orfano non creato non ha
         * bisogno di pulizia, e la pulizia è un tentativo che può fallire.
         */
        if (!gpxAncoraMia(token, sessione)) return { codice: CODICI.gpxSuperato };

        let idBlob = null;
        try {
          idBlob = await archivio.salvaBlob("gpx", file, { nome });
        } catch {
          return chiudi(CODICI.erroreArchivioGpx);
        }

        if (!gpxAncoraMia(token, sessione)) {
          /*
           * L'unico binario che si può cancellare subito: è appena nato, non è
           * mai stato collegato a un contenuto e non lo sarà. È l'unico caso in
           * cui non si rischia di togliere il file a una versione salvata o a
           * una revisione. La pulizia è un tentativo: se fallisce resta un
           * orfano, che è meno grave di un riferimento applicato alla bozza
           * sbagliata.
           */
          try {
            await archivio.eliminaBlob(idBlob);
          } catch {
            /* best effort: un orfano non giustifica una rejection */
          }
          return { codice: CODICI.gpxSuperato };
        }

        aggiorna((c) => ({ ...c, mappa: { ...c.mappa, gpx: { idBlob, nome, byte } } }));
        poniTraccia({ ...analisi, nomeFile: nome, idBlob });
        return riportaGpx(CODICI.gpxCaricato);
      } finally {
        gpxInVoloRif.current = false;
      }
    },
    [archivio, aggiorna, gpxAncoraMia, poniTraccia, riportaGpx],
  );

  /**
   * Riprova la ricostruzione senza riaprire la bozza.
   *
   * Serve dopo un `gpx-blob-assente`: si reimporta il backup con i GPX, o si
   * rimette a posto l'archivio, e si riprova. Riaprire la bozza funzionerebbe
   * anche, ma costringerebbe a passare dal dialogo del lavoro non salvato.
   *
   * @returns {Promise<{codice: string}>}
   */
  const ricaricaGpx = useCallback(() => {
    const corrente = contenutoRif.current;
    if (!corrente) return Promise.resolve(riportaGpx(CODICI.nessunaBozza));
    if (gpxInVoloRif.current) return Promise.resolve(riportaGpx(CODICI.gpxOccupato));

    const rif = corrente.mappa?.gpx;
    if (!rif?.idBlob) {
      poniTraccia(null);
      return Promise.resolve(riportaGpx(CODICI.nessunGpx));
    }

    const token = (gpxTokenRif.current += 1);
    const sessione = sessioneRif.current;
    gpxInVoloRif.current = true;
    return ricostruisciGpx(rif, token, sessione).finally(() => {
      gpxInVoloRif.current = false;
    });
  }, [poniTraccia, riportaGpx, ricostruisciGpx]);

  /**
   * Toglie il GPX, e **non** cancella il binario.
   *
   * Il file resta nell'archivio di proposito. La versione già salvata può
   * ancora riferirlo, una revisione della cronologia può riportarlo, e chi
   * scarta le modifiche deve ritrovare la base di prima: cancellare il binario
   * qui renderebbe quei tre ritorni indietro impossibili, e in silenzio.
   * Lo stesso vale sostituendo un GPX con un altro. La pulizia dei binari non
   * più riferiti è una decisione a parte, e non appartiene a questo gesto.
   *
   * **Vale anche contro un caricamento partito prima.** Guardare solo il
   * riferimento non bastava: durante il primo caricamento di una bozza vuota,
   * riferimento e traccia sono ancora entrambi nulli, e il gesto rispondeva
   * «nessun GPX» senza invalidare niente — la risposta di `salvaBlob` arrivava
   * dopo e assegnava il file a una bozza da cui era appena stato tolto. Chi
   * toglie deve vincere: il caricamento in volo si invalida, e il suo risultato
   * diventa innocuo.
   *
   * Il blocco **non** si libera da qui: lo libera nel proprio `finally` solo
   * l'operazione che l'ha preso. Rilasciarlo prima farebbe partire un secondo
   * caricamento mentre il primo è ancora in volo, cioè esattamente la corsa che
   * il blocco esiste per impedire.
   *
   * @returns {{codice: string}} `gpx-rimosso`, `gpx-caricamento-annullato`,
   *   `nessun-gpx` o `nessuna-bozza`
   */
  const rimuoviGpx = useCallback(() => {
    const corrente = contenutoRif.current;
    if (!corrente) return riportaGpx(CODICI.nessunaBozza);

    const haRiferimento = Boolean(corrente.mappa?.gpx);
    // Una traccia senza riferimento non esiste: si pone solo dopo che il
    // riferimento è nel contenuto, e si azzera insieme a lui. Guardarla qui
    // sarebbe una condizione che nessuna prova può rendere vera.
    if (!haRiferimento && !gpxInVoloRif.current) {
      // Non c'è niente da togliere: marcare «non salvato» per un gesto che non
      // cambia nulla renderebbe falso proprio lo stato che serve a decidere.
      return riportaGpx(CODICI.nessunGpx);
    }

    // Qualunque lettura o caricamento in volo smette di contare: non viene
    // interrotto — non si può — ma il suo risultato non verrà applicato.
    gpxTokenRif.current += 1;
    poniTraccia(null);

    if (!haRiferimento) {
      // Si annulla un caricamento che nel contenuto non era ancora arrivato:
      // non c'è niente da riscrivere, e la bozza non diventa «non salvata» per
      // una modifica che non c'è stata.
      return riportaGpx(CODICI.gpxCaricamentoAnnullato);
    }

    aggiorna((c) => ({ ...c, mappa: { ...c.mappa, gpx: null } }));
    return riportaGpx(CODICI.gpxRimosso);
  }, [aggiorna, poniTraccia, riportaGpx]);

  /**
   * La politica di conservazione del binario dopo l'export.
   *
   * Qui si scrive soltanto: chi cancella davvero sarà il capitolo dell'export,
   * e questo interruttore è il dato su cui dovrà decidere.
   *
   * @param {boolean} valore
   * @returns {{codice: string}}
   */
  const impostaConservaGpx = useCallback(
    (valore) => {
      if (!contenutoRif.current) return riportaGpx(CODICI.nessunaBozza);
      if (typeof valore !== "boolean") return riportaGpx(CODICI.conservaGpxNonValida);
      aggiorna((c) => ({ ...c, mappa: { ...c.mappa, conservaGpx: valore } }));
      return riportaGpx(CODICI.conservaGpxAggiornata);
    },
    [aggiorna, riportaGpx],
  );

  /* ================================================================ *
   * Creare, salvare, aprire
   * ================================================================ */

  const creaSenzaChiedere = useCallback(
    (tour) => {
      const base = contenutoVuoto({ categoria: CATEGORIA, formato: "post" });
      const importato = daTour(tour, { urlBase });
      const nuovo = {
        ...base,
        titolo: importato.fattuali.nome,
        fonte: importato.fonte,
        // I rami importati si **combinano** con i default dello schema: quello
        // che l'adapter lascia vuoto resta vuoto, non sparisce.
        fattuali: { ...base.fattuali, ...importato.fattuali },
        editoriale: { ...base.editoriale, ...importato.editoriale },
      };
      modificheRif.current += 1;
      sessioneRif.current += 1;
      setContenuto(nuovo);
      contenutoRif.current = nuovo;
      // Una bozza appena creata non è sul disco: `salvato` resta vuoto, e il
      // lavoro nasce non salvato.
      salvatoRif.current = null;
      segnaSporco(true);
      setEsito({ codice: CODICI.creata });
      // Una bozza nuova non ha percorso: la traccia di quella di prima non le
      // appartiene, e va tolta subito.
      riallineaGpxAlContenuto(nuovo);
    },
    [urlBase, segnaSporco, riallineaGpxAlContenuto],
  );

  /**
   * Adotta come base la versione appena finita sul disco, senza toccare il
   * lavoro corrente.
   *
   * Serve quando una scrittura riesce ma è già superata: nell'archivio c'è
   * quello stato, e le sue revisioni sono la storia vera. Il contenuto in
   * memoria è più nuovo e non si tocca — nessuna fusione dei campi — ma deve
   * ereditare quella catena, perché `registraRevisione` la legge da
   * `contenuto.versioni`. Senza, il tentativo successivo ripartirebbe da una
   * storia vecchia e `archivio.salva`, che sostituisce l'intero record, farebbe
   * sparire uno stato che era ripristinabile.
   *
   * Si chiama **soltanto** dopo aver verificato che l'identità non è cambiata:
   * la storia di una bozza non appartiene a un'altra, e ricontrollarlo qui
   * sarebbe un ramo che nessuna prova può raggiungere.
   *
   * @param {object} riletto il record convalidato appena riletto dall'archivio
   */
  const adottaBasePersistita = useCallback((riletto) => {
    salvatoRif.current = riletto;
    const eredita = (c) => ({ ...c, versioni: riletto.versioni, modificato: riletto.modificato });
    // Il riferimento segue subito: la prossima scrittura parte da qui e non può
    // aspettare il render. Lo stato eredita dal valore più recente, non dal
    // riferimento, così non dipende da quando React ha svuotato la coda.
    if (contenutoRif.current) contenutoRif.current = eredita(contenutoRif.current);
    setContenuto((c) => (c ? eredita(c) : c));
  }, []);

  /**
   * Scrive nell'archivio e riporta il record riletto, oppure `null`.
   *
   * `null` significa «non contare su questo»: o la scrittura è fallita, o è
   * riuscita ma il lavoro corrente non è più quello che è finito sul disco.
   * È il valore che la guardia converte in «non si può proseguire».
   */
  const scrivi = useCallback(
    async (iniziale, { giaRegistrata = false } = {}) => {
      if (!iniziale) return null;

      /**
       * Registra il motivo **e** lo espone.
       *
       * `scrivi` conosce il motivo vero di un fallimento; metterlo solo nello
       * stato costringerebbe chi chiama a convertirlo in un generico «errore di
       * scrittura», perdendo la distinzione proprio dove serve.
       */
      const conCodice = (codice) => {
        ultimaScritturaRif.current = { seq: ultimaScritturaRif.current.seq + 1, codice };
        if (vivoRif.current) setEsito({ codice });
        return null;
      };

      /*
       * Prima di tutto si salda il debito, se c'è: una scrittura precedente è
       * andata a segno ma non si è potuta rileggere, quindi la catena in
       * memoria è vecchia. Scrivere adesso sostituirebbe l'intero record e
       * cancellerebbe dalla storia uno stato che è sul disco.
       */
      if (recuperoRif.current) {
        const atteso = recuperoRif.current;
        const corrente = contenutoRif.current;
        if (!corrente || corrente.id !== atteso.id) {
          // Riguarda un'altra bozza: quando la si riaprirà, `apri` rileggerà la
          // base dal disco. Qui non deve bloccare niente.
          recuperoRif.current = null;
        } else {
          const sessioneAllInizio = sessioneRif.current;
          let recuperato = null;
          try {
            recuperato = await archivio.leggi(atteso.id);
          } catch {
            recuperato = null;
          }
          if (!vivoRif.current) return null;
          /*
           * Prima di adottare qualunque cosa: è ancora la bozza per cui il
           * recupero era partito? Se nel frattempo è stata sostituita — o
           * abbandonata e riaperta, che è un'altra sessione anche a parità di
           * `id` — adottare travaserebbe la storia di una bozza in un'altra, e
           * la fotografia subito dopo la scriverebbe senza che nessuno l'abbia
           * chiesto. Il debito resta dov'era, riferito alla sua identità.
           */
          if (sessioneRif.current !== sessioneAllInizio) {
            return conCodice(CODICI.superataDaAltroContenuto);
          }
          if (!recuperato) {
            // Non si è ancora in grado di sapere da dove ripartire: meglio non
            // scrivere che scrivere sopra. Si può riprovare.
            return conCodice(CODICI.baseNonRecuperata);
          }
          recuperoRif.current = null;
          adottaBasePersistita(recuperato);
        }
      }

      /*
       * La fotografia si prende **dopo** il recupero: così si scrive il lavoro
       * più recente, e il contatore misura da qui in poi.
       */
      const daSalvare = contenutoRif.current;
      if (!daSalvare) return null;
      const modificheAllInizio = modificheRif.current;
      const sessioneDiPartenza = sessioneRif.current;
      const idDiPartenza = daSalvare.id ?? null;

      /*
       * Scrittura e rilettura hanno esiti distinti, e devono avere `catch`
       * distinti: condividerne uno solo faceva passare per «errore di
       * scrittura» un record che era già sul disco, lasciando la base vecchia
       * libera di sovrascriverlo al tentativo successivo.
       */
      let idSalvato = null;
      try {
        /*
         * Chi ripristina ha già registrato la propria voce — `ripristinaRevisione`
         * lo fa con `forza` — e passarla di nuovo da qui creerebbe due revisioni
         * per un gesto solo, sporcando la storia proprio dove serve leggerla.
         */
        const conStoria = giaRegistrata
          ? daSalvare
          : registraRevisione(daSalvare, salvatoRif.current);
        idSalvato = await archivio.salva(conStoria);
      } catch {
        return conCodice(CODICI.erroreScrittura);
      }
      if (!vivoRif.current) return null;

      let riletto = null;
      try {
        riletto = await archivio.leggi(idSalvato);
      } catch {
        riletto = null;
      }
      if (!vivoRif.current) return null;

      if (!riletto) {
        /*
         * La scrittura è confermata ma il record non è convalidato. Non lo si
         * può far passare per tale, e non si può ripartire da questa base: si
         * segna il debito e si blocca, lasciando il lavoro non salvato. La
         * guardia lo converte in «non si può proseguire».
         */
        recuperoRif.current = { id: idSalvato };
        return conCodice(CODICI.riletturaFallita);
      }

      // Prima delle ultime attese: applicare un record su un contenuto che non
      // è più quello cancellerebbe lavoro.
      if (
        (contenutoRif.current?.id ?? null) !== idDiPartenza ||
        sessioneRif.current !== sessioneDiPartenza
      ) {
        return conCodice(CODICI.superataDaAltroContenuto);
      }
      if (modificheRif.current !== modificheAllInizio) {
        // La scrittura è riuscita: quello stato è sul disco, e la sua storia
        // dev'essere la base del prossimo tentativo.
        adottaBasePersistita(riletto);
        return conCodice(CODICI.superataDaModifiche);
      }

      setContenuto(riletto);
      contenutoRif.current = riletto;
      salvatoRif.current = riletto;
      segnaSporco(false);

      /*
       * Anche ricaricare l'elenco è una chiamata all'archivio e può rifiutare.
       * Ma la scrittura **è** riuscita: dichiararla fallita manderebbe a
       * riscrivere qualcosa che è già sul disco. Si riporta il record e si dice
       * che è l'elenco a essere rimasto indietro.
       */
      const esitoElenco = await ricarica();
      const elencoAggiornato = !esitoElenco.codice;
      /*
       * Un solo controllo di vita, ed è qui: è l'ultimo punto in cui si può
       * ancora restituire `null` invece di annunciare un salvataggio a un
       * albero che non c'è più. Metterne un altro prima sarebbe una riga che
       * nessuna prova può distinguere — eviterebbe solo `setState` già inerti.
       */
      if (!vivoRif.current) return null;

      /*
       * L'ultimo controllo di coerenza, e dev'essere l'ultimo: ricaricare
       * l'elenco è un'attesa come le altre, e in mezzo si può scrivere. Da qui
       * al ritorno non ci sono più attese, quindi nessuna battuta può inserirsi.
       */
      if (
        (contenutoRif.current?.id ?? null) !== riletto.id ||
        sessioneRif.current !== sessioneDiPartenza
      ) {
        return conCodice(CODICI.superataDaAltroContenuto);
      }
      if (modificheRif.current !== modificheAllInizio) {
        return conCodice(CODICI.superataDaModifiche);
      }

      // Il ripristino è arrivato sul disco: non è più pendente.
      if (
        ripristinoPendenteRif.current?.id === riletto.id &&
        ripristinoPendenteRif.current.sessione === sessioneRif.current
      ) {
        ripristinoPendenteRif.current = null;
      }
      const codice = elencoAggiornato ? CODICI.salvata : CODICI.erroreElenco;
      ultimaScritturaRif.current = { seq: ultimaScritturaRif.current.seq + 1, codice };
      if (vivoRif.current) setEsito({ codice });
      return riletto;
    },
    [archivio, ricarica, adottaBasePersistita, segnaSporco],
  );

  /**
   * Salva, senza far partire due scritture per lo stesso lavoro.
   *
   * Una seconda chiamata mentre la prima è in volo riceve **la stessa**
   * promessa invece di aprirne un'altra: due scritture per un gesto solo
   * produrrebbero due revisioni di qualcosa che è cambiato una volta.
   */
  const salva = useCallback(() => {
    // Non `async`: una funzione asincrona avvolge sempre il ritorno in una
    // promessa nuova, e le due chiamate riceverebbero oggetti diversi. Qui la
    // promessa condivisa dev'essere la **stessa**. Questo controllo resta il
    // primo: due `salva()` concorrenti continuano a condividere la promessa.
    if (scritturaRif.current) return scritturaRif.current;

    const id = contenutoRif.current?.id ?? null;
    if (id && eliminazioneRif.current === id) {
      // Quella bozza sta sparendo: scriverla adesso la ricreerebbe.
      setEsito({ codice: CODICI.operazioneInConflitto });
      return Promise.resolve(null);
    }

    scritturaIdRif.current = id;
    // Un ripristino rimasto in memoria porta già la sua voce: registrarla di
    // nuovo duplicherebbe lo stesso stato nella cronologia.
    /*
     * Il pendente vale per **quella** sessione di lavoro: riaprire la stessa
     * bozza ne comincia una nuova, il cui contenuto viene dal disco e non porta
     * più la revisione forzata. Ereditare il marcatore lì sopprimerebbe una
     * revisione ordinaria, facendo sparire lo stato precedente.
     */
    const pendente = ripristinoPendenteRif.current;
    const giaRegistrata =
      pendente?.id === id && pendente.sessione === sessioneRif.current;
    const mia = scrivi(contenutoRif.current, { giaRegistrata }).finally(() => {
      // Ogni blocco lo libera soltanto l'operazione che l'ha preso.
      if (scritturaRif.current === mia) {
        scritturaRif.current = null;
        scritturaIdRif.current = null;
        annunciaOccupazione();
      }
    });
    scritturaRif.current = mia;
    /*
     * Il blocco è anche **occupazione** della guardia, e chi aspetta deve
     * saperlo quando nasce e quando finisce, da chiunque sia partita la
     * scrittura — un gesto dell'editor o il «Salva e continua» di un dialogo.
     * L'annuncio vive qui, dove il blocco cambia, e non nei gesti: un gesto
     * che non passa da lì lascerebbe l'avviso di attesa fermo su un fatto
     * superato.
     */
    annunciaOccupazione();
    return mia;
  }, [scrivi]);

  /* ================================================================ *
   * Fotografie: soltanto riferimenti, mai byte
   * ================================================================ */

  /** Gli slot che TOUR dichiara: `cover` per il Post, `story` per la Story. */
  const slotMediaDisponibili = useCallback(() => slotDellaRubrica(CATEGORIA), []);

  /** Il riferimento fotografico di uno slot, dal contenuto corrente. */
  const leggiMedia = useCallback(
    (slot) => leggiSlotDellaRubrica(CATEGORIA, contenutoRif.current?.media, slot),
    [],
  );

  /**
   * Assegna, sostituisce o rimuove la fotografia di uno slot.
   *
   * È una modifica come le altre: marca la bozza non salvata e **non** scrive
   * da sola nell'archivio. Il riferimento si allinea subito, così un `salva`
   * chiamato nello stesso giro persiste quello nuovo (§19.3.1).
   *
   * @param {string} slot `cover` o `story`
   * @param {object|null} riferimento il ritaglio, oppure `null` per togliere
   * @returns {{codice: string}}
   */
  const scriviMedia = useCallback(
    (slot, riferimento) => {
      if (!slotDellaRubrica(CATEGORIA).some((s) => s.id === slot)) {
        return { codice: CODICI.slotMediaNonValido };
      }
      if (!contenutoRif.current) return { codice: CODICI.nessunaBozza };

      const normalizzato = normalizzaRitaglio(riferimento);
      if (!normalizzato.valido) {
        setEsito({ codice: CODICI.ritaglioMediaNonValido });
        return { codice: CODICI.ritaglioMediaNonValido };
      }

      aggiorna((c) => ({
        ...c,
        media: scriviSlotDellaRubrica(CATEGORIA, c.media, slot, normalizzato.valore),
      }));
      setEsito({ codice: CODICI.mediaAssegnato });
      return { codice: CODICI.mediaAssegnato };
    },
    [aggiorna],
  );

  /** Il riepilogo delle revisioni, dalla più recente. */
  const revisioni = useCallback(
    () => (contenutoRif.current ? elencoRevisioni(contenutoRif.current) : []),
    [],
  );

  /**
   * I rami che Version History conserva in una revisione.
   *
   * Servono per riconoscere un ripristino **già avvenuto**: se il disco porta
   * già quello stato, ripeterlo non aggiungerebbe niente alla cronologia se non
   * una voce vuota.
   */
  const giaRipristinata = (base, dati) =>
    Object.keys(dati || {}).every((ramo) => ugualeStrutturalmente(base[ramo], dati[ramo]));

  /**
   * Che cosa impedisce, se qualcosa impedisce, di ripristinare la revisione `n`.
   *
   * Sta fuori dall'azione perché queste condizioni vanno riconosciute **prima**
   * del dialogo: una richiesta impossibile non deve chiedere se salvare o
   * scartare, e non deve produrre scritture.
   *
   * @returns {{codice: string}|null}
   */
  const ostacoloAlRipristino = useCallback((n) => {
    const base = salvatoRif.current;
    if (!base) return { codice: CODICI.nessunaBozza };
    const rev = (base.versioni || []).find((v) => v.n === n);
    if (!rev) return { codice: CODICI.revisioneInesistente };
    if (!rev.dati) return { codice: CODICI.revisioneNonRipristinabile };
    return null;
  }, []);

  /**
   * I dati della revisione `n`, fotografati adesso.
   *
   * Vanno catturati **prima** del dialogo. Un «Salva e continua» aggiunge una
   * revisione, e con la cronologia vicina al tetto può far diradare proprio
   * quella scelta: cercarla di nuovo per numero, dopo, la troverebbe sparita e
   * il ripristino fallirebbe per una revisione che al momento del clic c'era.
   * La copia è profonda: nessuno deve poter mutare ciò che è stato scelto.
   */
  const fotografaRevisione = useCallback(
    (n) => structuredClone((salvatoRif.current.versioni || []).find((v) => v.n === n).dati),
    [],
  );

  /**
   * Torna a una revisione, e la rende persistente.
   *
   * Parte dalla **base davvero sul disco**, non dalla fotografia in memoria:
   * se si è scelto «Scarta modifiche», quelle modifiche non devono entrare
   * nella cronologia come «stato prima del ripristino». Scartare vuol dire
   * buttarle, non archiviarle.
   */
  const ripristinaSenzaChiedere = useCallback(
    async (n, dati, seqPrima) => {
      const fallisci = (codice) => {
        if (vivoRif.current) setEsito({ codice });
        throw new Error(codice);
      };

      const base = salvatoRif.current;
      if (!base) fallisci(CODICI.nessunaBozza);

      /*
       * Se il disco porta già quello stato, il ripristino è compiuto: rifarlo
       * aggiungerebbe alla cronologia una voce senza cambiamenti. Succede dopo
       * un «Salva e continua» che ha appena persistito proprio lo stato
       * richiesto — e quel salvataggio può essere andato a buon fine con
       * l'elenco rimasto indietro: il suo esito non va coperto.
       */
      if (giaRipristinata(base, dati)) {
        const sua = ultimaScritturaRif.current;
        const suoFallimento = sua.seq > seqPrima && sua.codice !== CODICI.salvata;
        if (vivoRif.current && !suoFallimento) {
          setEsito({ codice: CODICI.revisioneRipristinata });
        }
        return;
      }

      // Le stesse esclusioni del salvataggio: il ripristino è una scrittura.
      if (eliminazioneRif.current === base.id) fallisci(CODICI.operazioneInConflitto);
      if (scritturaRif.current) fallisci(CODICI.operazioneInConflitto);
      /*
       * E una in più, che riguarda solo questo gesto: se la revisione rimette
       * il binario che sta sparendo proprio adesso, scriverla produrrebbe un
       * record che cita un file distrutto un istante dopo. Si rifiuta con un
       * esito esplicito, e il momento passa da sé: «riprova fra un istante» è
       * letteralmente vero.
       *
       * Il controllo è sul **file**, non sul gesto né sulla bozza: una revisione
       * che non lo rimette passa, e il ripristino dopo una cancellazione
       * conclusa resta quello di sempre. Non si guarda di quale bozza sia la
       * revisione perché la cosa che sta sparendo è il file: nessuno deve
       * cominciare a citarlo mentre viene distrutto, chiunque sia.
       */
      const inCancellazione = cancellazioneBlobRif.current;
      if (inCancellazione && dati?.mappa?.gpx?.idBlob === inCancellazione.idBlob) {
        fallisci(CODICI.operazioneInConflitto);
      }

      /*
       * Si preferisce il motore finché la revisione è ancora al suo posto; se il
       * diradamento l'ha tolta si compone dalla fotografia, con la stessa voce
       * forzata che il motore avrebbe registrato.
       */
      const ancoraLi = (base.versioni || []).find((v) => v.n === n)?.dati;
      const ripristinato = ancoraLi
        ? ripristinaRevisione(base, n)
        : {
            ...registraRevisione(base, base, {
              forza: true,
              etichetta: `stato prima del ripristino della v${n}`,
            }),
            ...dati,
            modificato: new Date().toISOString(),
          };
      ripristinoPendenteRif.current = { id: base.id, n, sessione: sessioneRif.current };
      modificheRif.current += 1;
      setContenuto(ripristinato);
      contenutoRif.current = ripristinato;
      segnaSporco(true);
      /*
       * La revisione può portare un altro riferimento GPX — o nessuno — e la
       * geometria in memoria è ancora quella di prima. Si ricostruisce da qui,
       * sul contenuto già ripristinato: aspettare la scrittura significherebbe
       * mostrare per tutto quel tempo il percorso di uno stato che non c'è più.
       */
      riallineaGpxAlContenuto(ripristinato);

      scritturaIdRif.current = base.id;
      const mia = scrivi(ripristinato, { giaRegistrata: true }).finally(() => {
        if (scritturaRif.current === mia) {
          scritturaRif.current = null;
          scritturaIdRif.current = null;
          annunciaOccupazione();
        }
      });
      scritturaRif.current = mia;
      annunciaOccupazione();

      const salvato = await mia;
      if (!salvato) {
        // Il motivo vero lo conosce `scrivi`: convertirlo in un generico
        // «errore di scrittura» perderebbe proprio la distinzione utile.
        throw new Error(ultimaScritturaRif.current.codice || CODICI.erroreScrittura);
      }
      /*
       * L'esito lo ha già posto `scrivi`, e può essere `errore-elenco`: il
       * ripristino è riuscito, è l'elenco a essere rimasto indietro.
       * Sovrascriverlo con «ripristinata» cancellerebbe quell'informazione.
       */
      if (vivoRif.current && ultimaScritturaRif.current.codice === CODICI.salvata) {
        setEsito({ codice: CODICI.revisioneRipristinata });
      }
    },
    [scrivi, segnaSporco, riallineaGpxAlContenuto],
  );

  const apriSenzaChiedere = useCallback(
    async (id) => {
      /*
       * Quella bozza sta sparendo: applicarla adesso lascerebbe in memoria un
       * contenuto dichiarato pulito la cui base è già stata eliminata. È lo
       * stesso conflitto del salvataggio, e si chiude allo stesso modo — per
       * id, così eliminarne una non impedisce di aprirne un'altra.
       */
      if (eliminazioneRif.current === id) {
        if (vivoRif.current) setEsito({ codice: CODICI.operazioneInConflitto });
        throw new Error(CODICI.operazioneInConflitto);
      }

      aperturaIdRif.current = id;
      try {
        const modificheAllInizio = modificheRif.current;

        let letto = null;
        try {
          letto = await archivio.leggi(id);
        } catch {
          if (vivoRif.current) setEsito({ codice: CODICI.erroreLettura });
          throw new Error(CODICI.erroreLettura);
        }
        if (!vivoRif.current) return;

        /*
         * Un id che non è una bozza TOUR non apre niente e **non sostituisce**
         * il lavoro corrente. Vale anche per un id EVENTI passato di mano: il
         * filtro dell'elenco non è una difesa, è una comodità.
         */
        if (!letto || letto.categoria !== CATEGORIA) {
          setEsito({ codice: CODICI.nonUnaBozzaTour });
          throw new Error(CODICI.nonUnaBozzaTour);
        }

        // Fra la richiesta e la risposta si può aver scritto: applicare adesso
        // cancellerebbe quelle battute.
        if (modificheRif.current !== modificheAllInizio) {
          setEsito({ codice: CODICI.superataDaModifiche });
          throw new Error(CODICI.superataDaModifiche);
        }

        modificheRif.current += 1;
        sessioneRif.current += 1;
        setContenuto(letto);
        contenutoRif.current = letto;
        salvatoRif.current = letto;
        segnaSporco(false);
        setEsito({ codice: CODICI.aperta });
        /*
         * La traccia si ricostruisce dal binario, e **non** si aspetta: un file
         * mancante o lento non deve tenere in sospeso l'apertura, che è già
         * riuscita. L'esito della ricostruzione viaggia su `esitoGpx`, così non
         * copre «aperta». La bozza non viene toccata e resta pulita.
         */
        riallineaGpxAlContenuto(letto);
      } finally {
        // Ogni blocco lo libera soltanto l'operazione che l'ha preso.
        if (aperturaIdRif.current === id) aperturaIdRif.current = null;
      }
    },
    [archivio, segnaSporco, riallineaGpxAlContenuto],
  );

  /**
   * Accetta la fonte: aggiorna l'istantanea del tour, e nient'altro.
   *
   * Il sito cambia, e la bozza deve poterlo registrare senza che questo
   * significhi **reimportare**. §17.4 lo dice già per il contenuto: riallineare
   * tocca solo `fonte` — tipo, slug, istantanea e `importatoIl` — e lascia
   * intatti fatti, provenienze, copy, media, visual, mappa, formato, variante e
   * revisioni. Il lavoro editoriale non si perde per aver preso atto che il
   * sito è cambiato.
   *
   * Non legge il sito da sé: il tour normalizzato arriva da chi chiama. E non
   * salva: il riallineamento è una modifica come le altre, che diventa
   * persistente solo con `salva`.
   *
   * @param {object} tourAttuale il tour già normalizzato, dal chiamante
   * @returns {{codice: string}} esito esplicito, senza eccezioni
   */
  const riallineaAllaFonte = useCallback(
    (tourAttuale) => {
      if (!tourAttuale) return { codice: CODICI.fonteAssente };
      // Dal riferimento, non dallo stato: chi chiama può aver appena scritto.
      const corrente = contenutoRif.current;
      if (!corrente) return { codice: CODICI.nessunaBozza };

      if (!identitaCompatibile(corrente, tourAttuale)) {
        return { codice: CODICI.fonteNonCorrispondente };
      }

      /*
       * `riallineaTourAllaFonte` genera `importatoIl`, quindi non è pura: si
       * chiama **una volta sola**, qui fuori, e all'aggiornatore si dà una
       * trasformazione che sostituisce soltanto il ramo `fonte`. Così React può
       * rieseguirla — sotto `StrictMode` lo fa — senza che l'istante cambi e
       * senza cancellare scritture già accodate.
       */
      const nuovaFonte = riallineaTourAllaFonte(corrente, tourAttuale).fonte;
      aggiorna((c) => ({ ...c, fonte: nuovaFonte }));
      // `aggiorna` azzera l'esito: questo viene dopo, e resta.
      setEsito({ codice: CODICI.fonteAccettata });
      return { codice: CODICI.fonteAccettata };
    },
    [aggiorna],
  );

  /**
   * Dice se il sito è cambiato rispetto all'istantanea, e in che cosa.
   *
   * **Non tocca niente**: né contenuto, né «non salvato», né esito, né
   * archivio, né revisioni. È una domanda, non un'operazione — e non legge il
   * sito da sé: il tour normalizzato arriva da chi chiama.
   *
   * Gli scostamenti vengono da `confrontaTourConLaFonte`, che resta l'unico
   * posto dove quella logica vive.
   *
   * Nei casi in cui il confronto non si può fare, `allineato` è `null` e non
   * `false`: non si sa, e fingere di sapere sarebbe peggio che ammetterlo.
   * Nessuno di quei casi viene mai presentato come «fonte allineata», e nessuno
   * inventa scostamenti.
   *
   * @param {object} tourAttuale il tour già normalizzato, dal chiamante
   * @returns {{codice: string, allineato: boolean|null, scostamenti: Array}}
   */
  const confrontaConLaFonte = useCallback((tourAttuale) => {
    const vuoto = { allineato: null, scostamenti: [] };
    if (!tourAttuale) return { codice: CODICI.fonteAssente, ...vuoto };
    // Dal riferimento: chi chiama può aver appena riallineato nello stesso giro.
    const corrente = contenutoRif.current;
    if (!corrente) return { codice: CODICI.nessunaBozza, ...vuoto };
    if (!identitaCompatibile(corrente, tourAttuale)) {
      return { codice: CODICI.fonteNonCorrispondente, ...vuoto };
    }
    if (!fonteConfrontabile(corrente, tourAttuale)) {
      // La fonte corrisponde: è l'istantanea a mancare.
      return { codice: CODICI.fonteNonConfrontabile, ...vuoto };
    }

    const { allineato, scostamenti } = confrontaTourConLaFonte(corrente, tourAttuale);
    return {
      codice: allineato ? CODICI.fonteAllineata : CODICI.fonteCambiata,
      allineato,
      scostamenti,
    };
  }, []);

  /**
   * Elimina una bozza TOUR. Definitiva, e quindi cauta.
   *
   * **Non passa dal dialogo delle transizioni**: quello offre «Salva e
   * continua», che qui significherebbe salvare proprio la bozza che si sta
   * cancellando. Con lavoro non salvato su *quella* bozza il gesto si rifiuta
   * e basta; per eliminarla si salva o si scarta prima, deliberatamente. Una
   * bozza diversa invece si elimina anche mentre la corrente è sporca: non ha
   * niente a che vedere con lei.
   *
   * L'appartenenza si verifica **nell'archivio**, non nell'elenco: quello è
   * una comodità, e può essere vecchio.
   *
   * @param {string} id
   * @returns {Promise<{codice: string}>} esito esplicito, senza eccezioni
   */
  const elimina = useCallback(
    async (id) => {
      // Una alla volta: due richieste ravvicinate non devono cancellare due
      // volte, e la difesa sta qui, non in un pulsante disabilitato.
      if (eliminazioneRif.current) return { codice: CODICI.eliminazioneOccupata };
      if (!id) return { codice: CODICI.nonUnaBozzaTour };

      /*
       * Una scrittura in volo sulla **stessa** bozza esclude l'eliminazione, e
       * viceversa: altrimenti chi finisce per ultimo vince, e un salvataggio
       * tardivo ricrea un record appena cancellato. Una bozza diversa non è
       * toccata da questo, e resta eliminabile.
       */
      if (scritturaIdRif.current === id || aperturaIdRif.current === id) {
        if (vivoRif.current) setEsito({ codice: CODICI.operazioneInConflitto });
        return { codice: CODICI.operazioneInConflitto };
      }

      const corrente = contenutoRif.current;
      if (corrente?.id === id && sporcoRif.current) {
        if (vivoRif.current) setEsito({ codice: CODICI.modificheNonSalvate });
        return { codice: CODICI.modificheNonSalvate };
      }

      const sessioneAllInizio = sessioneRif.current;
      const modificheAllInizio = modificheRif.current;
      eliminazioneRif.current = id;
      annunciaOccupazione();
      try {
        let letto = null;
        try {
          letto = await archivio.leggi(id);
        } catch {
          if (vivoRif.current) setEsito({ codice: CODICI.erroreLettura });
          return { codice: CODICI.erroreLettura };
        }
        if (!letto || letto.categoria !== CATEGORIA) {
          if (vivoRif.current) setEsito({ codice: CODICI.nonUnaBozzaTour });
          return { codice: CODICI.nonUnaBozzaTour };
        }

        try {
          await archivio.elimina(id);
        } catch {
          if (vivoRif.current) setEsito({ codice: CODICI.erroreEliminazione });
          return { codice: CODICI.erroreEliminazione };
        }

        /*
         * Dopo l'attesa si guarda il contenuto **di adesso** e la sessione: nel
         * frattempo si può aver aperto un'altra bozza, e svuotare quella
         * sarebbe cancellare lavoro che nessuno ha chiesto di cancellare.
         */
        const dopo = contenutoRif.current;
        if (
          vivoRif.current &&
          dopo?.id === id &&
          sessioneRif.current === sessioneAllInizio
        ) {
          modificheRif.current += 1;
          salvatoRif.current = null;
          if (modificheRif.current - 1 !== modificheAllInizio) {
            /*
             * Si è scritto mentre spariva. L'archivio non ce l'ha più, la
             * memoria sì: svuotare adesso perderebbe quelle battute in
             * silenzio. Si tiene quello che c'è, dichiarandolo non salvato.
             */
            segnaSporco(true);
          } else {
            setContenuto(null);
            contenutoRif.current = null;
            segnaSporco(false);
          }
        }

        /*
         * L'elenco è l'ultimo passo, e un suo fallimento non rende fallita la
         * cancellazione: dire il contrario manderebbe a ripetere un gesto su un
         * record che non c'è più.
         */
        const esitoElenco = await ricarica();
        const codice = esitoElenco.codice
          ? CODICI.eliminataElencoNonAggiornato
          : CODICI.eliminata;
        if (vivoRif.current) setEsito({ codice });
        return { codice };
      } finally {
        eliminazioneRif.current = null;
        annunciaOccupazione();
      }
    },
    [archivio, ricarica, segnaSporco],
  );

  /* ================================================================ *
   * La politica `conservaGpx`, applicata dopo il pacchetto
   * ================================================================ */

  /**
   * Se questa bozza chiede che il GPX venga eliminato dopo il pacchetto.
   *
   * È una domanda pura: chi esporta la fa **prima** per sapere se il gesto
   * richiede una bozza già salvata. Non tocca niente.
   */
  const richiedePuliziaGpx = useCallback(() => {
    const c = contenutoRif.current;
    return Boolean(c && c.mappa?.conservaGpx === false && c.mappa?.gpx?.idBlob);
  }, []);

  /**
   * Dimostra che un binario non è più citato da nessuno.
   *
   * Due luoghi, perché sono due fatti diversi: il **contenuto corrente**, che è
   * quello che l'utente ha davanti, e il **record persistito**, che è quello
   * che si ritroverà riaprendo. Basta uno dei due a citarlo perché cancellarlo
   * sia un danno invece di una riparazione.
   *
   * Se l'archivio non risponde non si deduce niente: non si può dimostrare che
   * sia orfano, e nel dubbio il file resta. Un binario di troppo si recupera;
   * un record che punta a un file distrutto no.
   *
   * @returns {Promise<{orfano: true}|{orfano: false, codice: string}>}
   */
  const provaCheSiaOrfano = useCallback(async (idBlob, idBozza) => {
    if (contenutoRif.current?.mappa?.gpx?.idBlob === idBlob) {
      return { orfano: false, codice: CODICI.gpxDiNuovoRiferito };
    }
    if (!idBozza) return { orfano: true };
    let record;
    try {
      record = await archivio.leggi(idBozza);
    } catch {
      return { orfano: false, codice: CODICI.gpxOrfanoNonDimostrabile };
    }
    // Il record sparito non cita più niente: la bozza non c'è, il file è orfano.
    if (record && record.mappa?.gpx?.idBlob === idBlob) {
      return { orfano: false, codice: CODICI.gpxDiNuovoRiferito };
    }
    // Una seconda lettura del contenuto: `leggi` è un'attesa come le altre.
    if (contenutoRif.current?.mappa?.gpx?.idBlob === idBlob) {
      return { orfano: false, codice: CODICI.gpxDiNuovoRiferito };
    }
    return { orfano: true };
  }, [archivio]);

  /**
   * Applica `conservaGpx` dopo un pacchetto **completato**.
   *
   * `mappa.conservaGpx` è un'intenzione editoriale scritta nella bozza; questo
   * è il momento in cui viene rispettata, e l'unico: un singolo Post o una
   * singola Story non attivano nessuna pulizia, e nemmeno un export bloccato,
   * annullato, non pronto o fallito. Chi chiama lo sa, e chiama solo dopo che
   * lo ZIP è uscito.
   *
   * ## L'ordine non è negoziabile
   *
   * 1. si conserva l'id del binario da eliminare;
   * 2. si toglie il riferimento dal contenuto — passando da `rimuoviGpx`, che è
   *    già il gesto che invalida le letture in volo e azzera la geometria;
   * 3. si **persiste**, con le normali regole di scrittura e di Version
   *    History: il salvataggio ordinario, gli stessi interblocchi, la stessa
   *    revisione;
   * 4. **solo dopo** una persistenza confermata si cancella il binario.
   *
   * Cancellare prima lascerebbe, davanti a una scrittura fallita, un record
   * che riferisce un file già distrutto — cioè il guasto peggiore: silenzioso,
   * e scoperto solo riaprendo la bozza.
   *
   * ## Fallimenti parziali
   *
   * Se la persistenza non è confermata il binario resta dov'è e si riporta il
   * codice specifico del ciclo di scrittura: l'export **non** diventa fallito,
   * perché non lo è. Se la persistenza riesce e la cancellazione no, il
   * contenuto resta senza riferimento e si dichiara l'orfano invece di
   * ripetere un'intera esportazione.
   *
   * Una revisione può ancora portare il vecchio riferimento: ripristinandola
   * dopo la cancellazione, il ciclo GPX risponde `gpx-blob-assente` da sé. Non
   * si ricrea un file immaginario e non si cancella la revisione.
   *
   * @returns {Promise<{codice: string, idBlob?: string, codiceScrittura?: string}>}
   */
  /**
   * Cancella il binario tenendo il blocco, e lo rilascia comunque vada.
   *
   * Il blocco si prende **prima** dell'attesa e si rilascia nel `finally`: dopo
   * un fallimento l'interfaccia non deve restare bloccata, e il ritentativo
   * deve restare possibile. È anche ciò che rende due pulizie concorrenti
   * sulla stessa bozza una sola: chi arriva secondo lo trova preso.
   *
   * @returns {Promise<{fatto: true}|{fatto: false, codice: string}>}
   */
  const cancellaSeOrfano = useCallback(async (idBlob, idBozza) => {
    if (cancellazioneBlobRif.current) {
      return { fatto: false, codice: CODICI.operazioneInConflitto };
    }
    /*
     * Il blocco si prende **prima** della prova, non fra la prova e la
     * cancellazione.
     *
     * Prendendolo dopo restava una finestra larga una battuta di microtask: la
     * prova ritorna `{ orfano: true }` e accoda la ripresa di chi l'attende, e
     * in quella battuta un ripristino già avviato può arrivare a scrivere. È
     * stata riprodotta, non dedotta — ripristino «fatto», binario cancellato,
     * record che lo cita ancora. Una guardia che vale fino a un istante prima
     * della decisione non è una guardia.
     *
     * Sotto il blocco ci stanno **entrambi** i passi: dimostrare che il file è
     * orfano e distruggerlo sono una cosa sola, perché fra i due non deve
     * poter cambiare niente.
     */
    cancellazioneBlobRif.current = { id: idBozza ?? null, idBlob };
    annunciaOccupazione();
    try {
      const prova = await provaCheSiaOrfano(idBlob, idBozza);
      if (!prova.orfano) return { fatto: false, codice: prova.codice };
      try {
        await archivio.eliminaBlob(idBlob);
      } catch {
        return { fatto: false, codice: CODICI.gpxOrfanoRimasto };
      }
      return { fatto: true };
    } finally {
      // Sempre: il blocco lo rilascia l'operazione che l'ha preso.
      if (cancellazioneBlobRif.current?.idBlob === idBlob) {
        cancellazioneBlobRif.current = null;
        annunciaOccupazione();
      }
    }
  }, [archivio, provaCheSiaOrfano]);

  const applicaConservaGpx = useCallback(async (attesa = null) => {
    const corrente = contenutoRif.current;
    if (!corrente) return { codice: CODICI.nessunaBozza };

    const idBlob = corrente.mappa?.gpx?.idBlob;
    /*
     * L'identità **prima** di qualunque scrittura.
     *
     * Chi ha prodotto lo ZIP dichiara a quale bozza, sessione e file si
     * riferiva la politica. Se adesso è aperto altro, la pulizia non è più la
     * sua: si dice, e non si tocca niente.
     */
    if (attesa && !stessaIdentitaGpx(attesa, corrente, sessioneRif.current, idBlob)) {
      return { codice: CODICI.gpxAltraBozza, idBlob: attesa.idBlob ?? null };
    }

    if (corrente.mappa?.conservaGpx !== false) return { codice: CODICI.gpxConservato };
    // Niente da pulire non è un fallimento: è un gesto che non ha oggetto.
    if (!idBlob) return { codice: CODICI.nessunGpx };

    /*
     * La volontà di eliminare dev'essere già sul disco. Con lavoro non salvato
     * si rifiuta: salvare qui dentro significherebbe persistere, di nascosto,
     * modifiche che nessuno ha chiesto di persistere.
     */
    if (sporcoRif.current) return { codice: CODICI.modificheNonSalvate };

    // Gli stessi interblocchi per id di salvataggio, apertura ed eliminazione.
    const id = corrente.id ?? null;
    if (id && (scritturaIdRif.current === id || aperturaIdRif.current === id || eliminazioneRif.current === id)) {
      return { codice: CODICI.operazioneInConflitto };
    }

    const identita = { id, sessione: sessioneRif.current, idBlob };

    // 2. il riferimento esce dal contenuto, con il gesto che già esiste.
    rimuoviGpx();

    // 3. si persiste, con le regole di sempre.
    const salvato = await salva();
    const codiceScrittura = ultimaScritturaRif.current.codice;

    /*
     * L'identità **di nuovo**, dopo l'attesa.
     *
     * `salva()` è un'attesa come le altre, e in mezzo si può aprire un'altra
     * bozza. Da qui in poi si sta per cancellare un binario: farlo sulla base
     * di un controllo fatto prima dell'attesa significherebbe cancellare il
     * file di un lavoro che non l'ha chiesto.
     */
    if (!stessaIdentitaGpx(identita, contenutoRif.current, sessioneRif.current, null)) {
      puliziaInSospesoRif.current = { ...identita, fase: FASI_PULIZIA.persistenza };
      return { codice: CODICI.gpxAltraBozza, idBlob };
    }

    if (!salvato || !PERSISTENZA_CONFERMATA.has(codiceScrittura)) {
      puliziaInSospesoRif.current = { ...identita, fase: FASI_PULIZIA.persistenza };
      return { codice: CODICI.gpxPuliziaNonPersistita, idBlob, codiceScrittura };
    }

    /*
     * 4. la prova che il file sia davvero orfano e la sua distruzione, sotto un
     *    blocco solo: fra «è orfano» e «non c'è più» non deve entrare niente.
     */
    const cancellata = await cancellaSeOrfano(idBlob, id);
    if (!cancellata.fatto) {
      puliziaInSospesoRif.current = { ...identita, fase: FASI_PULIZIA.binario };
      return { codice: cancellata.codice, idBlob, codiceScrittura };
    }
    puliziaInSospesoRif.current = null;
    const codice = codiceScrittura === CODICI.salvata
      ? CODICI.gpxPulito
      : CODICI.gpxPulitoElencoIndietro;
    return { codice, idBlob, codiceScrittura };
  }, [rimuoviGpx, salva, cancellaSeOrfano]);

  /**
   * L'identità a cui una pulizia si riferisce, letta adesso.
   *
   * Chi possiede la bozza la cattura al successo dello ZIP e la ripassa a
   * `applicaConservaGpx`: è così che la politica resta legata al pacchetto che
   * l'ha originata invece che a qualunque cosa sia aperta quando gira.
   */
  const identitaGpx = useCallback(() => {
    const c = contenutoRif.current;
    if (!c) return null;
    return { id: c.id ?? null, sessione: sessioneRif.current, idBlob: c.mappa?.gpx?.idBlob ?? null };
  }, []);

  /**
   * Riprende una pulizia rimasta a metà.
   *
   * Senza, un `gpx-pulizia-non-persistita` lasciava la bozza con il
   * riferimento tolto **ma non salvato**, e un `gpx-orfano-rimasto` lasciava un
   * binario che nessun gesto poteva più raggiungere — il riferimento non c'è
   * più, quindi `applicaConservaGpx` risponderebbe «niente da pulire». Il
   * sospeso si ricorda, e lo si può chiudere quando l'archivio torna a
   * rispondere.
   *
   * Vale solo per la bozza e la sessione che l'hanno lasciato in sospeso: un
   * ritentativo su altro lavoro è lo stesso errore di prima, più tardi.
   */
  const riprovaPuliziaGpx = useCallback(async () => {
    const sospeso = puliziaInSospesoRif.current;
    if (!sospeso) return { codice: CODICI.nessunGpx };

    if ((contenutoRif.current?.id ?? null) !== sospeso.id || sessioneRif.current !== sospeso.sessione) {
      return { codice: CODICI.gpxAltraBozza, idBlob: sospeso.idBlob };
    }

    if (sospeso.fase === FASI_PULIZIA.persistenza) {
      const salvato = await salva();
      const codiceScrittura = ultimaScritturaRif.current.codice;
      if ((contenutoRif.current?.id ?? null) !== sospeso.id || sessioneRif.current !== sospeso.sessione) {
        return { codice: CODICI.gpxAltraBozza, idBlob: sospeso.idBlob };
      }
      if (!salvato || !PERSISTENZA_CONFERMATA.has(codiceScrittura)) {
        return { codice: CODICI.gpxPuliziaNonPersistita, idBlob: sospeso.idBlob, codiceScrittura };
      }
      sospeso.fase = FASI_PULIZIA.binario;
      sospeso.codiceScrittura = codiceScrittura;
    }

    /*
     * Fra l'orfano e il suo ritentativo passa tempo d'utente: un ripristino
     * dalla cronologia può aver rimesso quel riferimento nella bozza, e il
     * ripristino **non cambia la sessione**, che è l'unica cosa controllata
     * fin qui. Prima di cancellare si dimostra che il file è ancora orfano.
     *
     * Il sospeso non si butta via quando il rifiuto è questo: se il
     * riferimento esce di nuovo e si persiste, la riparazione è ancora lì.
     */
    const cancellata = await cancellaSeOrfano(sospeso.idBlob, sospeso.id);
    if (!cancellata.fatto) return { codice: cancellata.codice, idBlob: sospeso.idBlob };

    puliziaInSospesoRif.current = null;
    return { codice: CODICI.gpxPulito, idBlob: sospeso.idBlob };
  }, [salva, cancellaSeOrfano]);

  /* ================================================================ *
   * La protezione del lavoro non salvato
   * ================================================================ */

  useRegistraGuardia({
    // Dal riferimento, non dallo stato: vedi `sporcoRif`.
    sporco: () => sporcoRif.current,
    salva: async () => Boolean(await salva()),
    /*
     * «Occupato» non è «sporco»: una bozza appena salvata è pulita e la sua
     * scrittura può essere ancora in volo, e un'esportazione non sporca niente.
     * Smontare l'editor in quei momenti lascerebbe l'operazione a metà, senza
     * nessuno che ne riporti l'esito.
     *
     * Le operazioni che l'hook conosce sono i suoi blocchi — una scrittura,
     * un'eliminazione, la cancellazione di un binario — letti **dai
     * riferimenti**, gli stessi che già tengono fuori le operazioni in
     * conflitto. Quelle che vivono fuori dall'hook, come l'esportazione, le
     * dice chi lo usa.
     *
     * **Non** ne fa parte `gpxInVoloRif`: è la ricostruzione della traccia, che
     * parte da sola dopo un'apertura, non scrive niente e non deve rendere
     * inutilizzabile lo Studio mentre un file grande si rilegge.
     */
    occupato: () =>
      Boolean(
        scritturaRif.current ||
          eliminazioneRif.current ||
          cancellazioneBlobRif.current ||
          occupatoEsterno?.(),
      ),
    etichetta: "Questa azione",
  });

  /** Creare da un altro tour sostituisce il lavoro in corso: si chiede prima. */
  const creaDaTour = useCallback(
    (tour) =>
      richiedi(() => creaSenzaChiedere(tour), {
        etichetta: "Creare una bozza da un altro tour",
      }),
    [richiedi, creaSenzaChiedere],
  );

  const apri = useCallback(
    (id) => richiedi(() => apriSenzaChiedere(id), { etichetta: "Aprire un'altra bozza" }),
    [richiedi, apriSenzaChiedere],
  );

  /*
   * Ripristinare sostituisce il lavoro in corso come aprire un'altra bozza:
   * stessa protezione, stesso dialogo.
   */
  const ripristina = useCallback(
    (n) => {
      /*
       * Prima del dialogo: una richiesta impossibile non deve far scegliere se
       * salvare o scartare, e soprattutto non deve produrre scritture. Chiedere
       * «Salva e continua» per poi scoprire che la revisione non esiste
       * salverebbe il lavoro per niente.
       */
      const ostacolo = ostacoloAlRipristino(n);
      if (ostacolo) {
        setEsito(ostacolo);
        return Promise.resolve({
          esito: ESITI.fallito,
          errore: new Error(ostacolo.codice),
        });
      }
      /*
       * La fotografia e il numero di sequenza si prendono **adesso**, prima del
       * dialogo: la revisione scelta dev'essere quella richiesta per tutta la
       * transizione, e l'esito da non coprire è quello della scrittura che
       * questa transizione provoca, non di una qualunque.
       */
      const dati = fotografaRevisione(n);
      const seqPrima = ultimaScritturaRif.current.seq;
      return richiedi(() => ripristinaSenzaChiedere(n, dati, seqPrima), {
        etichetta: "Ripristinare una revisione",
      });
    },
    [richiedi, ripristinaSenzaChiedere, ostacoloAlRipristino, fotografaRevisione],
  );

  return {
    contenuto,
    sporco,
    bozze,
    esito,
    ESITI,
    creaDaTour,
    apri,
    salva,
    scriviEditoriale,
    scriviFattuale,
    riallineaAllaFonte,
    confrontaConLaFonte,
    elimina,
    revisioni,
    ripristina,
    slotMediaDisponibili,
    leggiMedia,
    scriviMedia,
    tracciaGpx,
    esitoGpx,
    caricaGpx,
    ricaricaGpx,
    rimuoviGpx,
    impostaConservaGpx,
    richiedePuliziaGpx,
    applicaConservaGpx,
    identitaGpx,
    riprovaPuliziaGpx,
    ricarica,
  };
}
