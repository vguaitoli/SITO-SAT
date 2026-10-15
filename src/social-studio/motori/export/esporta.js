import { preflight } from "../preflight";
import { Annullato, catturaSequenza, nomeBase, scarica } from "./cattura";
import { creaZip } from "./zip";

/**
 * Esportazione completa.
 *
 * Un lavoro annullabile con avanzamento, non un pulsante che blocca tutto:
 * l'esportazione di un carosello dura decine di secondi, ed è un dato misurato,
 * non una previsione.
 *
 * Il pre-flight gira prima e può fermare l'esportazione: gli errori bloccano
 * perché produrrebbero file da rifare; gli avvisi si superano, ma
 * consapevolmente — e da 6.3N «consapevolmente» ha un significato verificabile.
 *
 * ## Il controllo arriva da fuori
 *
 * Il motore non sa quale rubrica sta esportando, e non deve saperlo. Prima
 * chiamava `preflight` direttamente: aggiungere TOUR avrebbe significato un
 * `if (categoria === "tour")` dentro il motore, cioè un ramo per rubrica in
 * un modulo che ne serve otto. Adesso il controllo è un **parametro**: il
 * valore predefinito è il pre-flight EVENTI, identico a prima, e chi esporta
 * TOUR inietta un adattatore che usa `preflightTour`.
 *
 * Il motore non si fida di quello che riceve. Un controllo che lancia, che
 * risponde in una forma che non è un esito, o che non dichiara
 * **esplicitamente** l'autorizzazione, blocca l'esportazione: chi non risponde
 * non acconsente.
 *
 * ## La conferma non è più un booleano
 *
 * `ignoraAvvisi = true` autorizzava qualunque avviso presente al secondo giro,
 * anche uno nato **dopo** che l'utente aveva letto e premuto «Esporta
 * comunque». La conferma adesso porta l'**impronta** della verifica che
 * l'utente ha davvero letto, e vale solo se l'impronta ricalcolata adesso
 * coincide. Cambiare il contenuto, la fotografia, il ritaglio, il formato, le
 * condizioni del renderer o l'insieme degli avvisi produce un'impronta diversa,
 * e la conferma smette di autorizzare. Un `true` non è mai un lasciapassare.
 */

/**
 * La forma che ogni controllo deve restituire.
 *
 * @typedef {object} EsitoControllo
 * @property {object[]} esiti           tutte le voci, ok compresi
 * @property {object[]} errori          ciò che blocca
 * @property {object[]} avvisi          ciò che si supera dichiarandolo
 * @property {boolean} puoiCatturare    l'autorizzazione, esplicita
 * @property {string|null} impronta     che cosa è stato verificato
 * @property {boolean} confermaValida   la conferma ricevuta vale per questa verifica
 */

const elencoDiVoci = (v) =>
  Array.isArray(v) && v.every((e) => e && typeof e === "object" && typeof e.livello === "string");

/**
 * Normalizza la risposta di un controllo, oppure dice che non è un esito.
 *
 * Non «ripara» niente: un campo mancante o di tipo sbagliato non viene
 * sostituito con un valore comodo, perché il valore comodo sarebbe sempre
 * quello che lascia passare. Restituisce `null`, e chi chiama blocca.
 *
 * @returns {EsitoControllo|null}
 */
export function normalizzaControllo(grezzo) {
  if (!grezzo || typeof grezzo !== "object") return null;
  if (!elencoDiVoci(grezzo.esiti)) return null;
  if (!elencoDiVoci(grezzo.errori)) return null;
  if (!elencoDiVoci(grezzo.avvisi)) return null;
  if (grezzo.puoiCatturare !== true && grezzo.puoiCatturare !== false) return null;
  if (grezzo.impronta !== null && typeof grezzo.impronta !== "string") return null;
  if (grezzo.confermaValida !== true && grezzo.confermaValida !== false) return null;
  return {
    esiti: grezzo.esiti,
    errori: grezzo.errori,
    avvisi: grezzo.avvisi,
    puoiCatturare: grezzo.puoiCatturare,
    impronta: grezzo.impronta,
    confermaValida: grezzo.confermaValida,
  };
}

/** Come si chiama, in italiano, la cosa tornata al posto di un esito. */
function nomeDelNonEsito(grezzo) {
  if (grezzo === undefined) return "undefined";
  if (grezzo === null) return "null";
  if (typeof grezzo !== "object") return `un ${typeof grezzo}`;
  return "un oggetto che non ha la forma di un esito di controllo";
}

/** L'esito vuoto da mostrare quando non c'è nessun esito da mostrare. */
const CONTROLLO_ASSENTE = Object.freeze({
  esiti: Object.freeze([]),
  errori: Object.freeze([]),
  avvisi: Object.freeze([]),
  puoiCatturare: false,
  impronta: null,
  confermaValida: false,
});

/**
 * Esegue il controllo e lo normalizza, senza lasciar passare niente al buio.
 *
 * @returns {{ok: true, controllo: EsitoControllo}|{ok: false, motivo: string}}
 */
function eseguiControllo(controllo, contesto) {
  if (typeof controllo !== "function") {
    return { ok: false, motivo: "il controllo pre-volo non è una funzione" };
  }
  let grezzo;
  try {
    grezzo = controllo(contesto);
  } catch (errore) {
    return {
      ok: false,
      motivo: `il controllo pre-volo ha sollevato: ${errore instanceof Error ? errore.message : String(errore)}`,
    };
  }
  const norm = normalizzaControllo(grezzo);
  if (!norm) return { ok: false, motivo: `il controllo pre-volo ha restituito ${nomeDelNonEsito(grezzo)}` };
  return { ok: true, controllo: norm };
}

/**
 * Trasforma l'esito normalizzato nella risposta del motore, o `null` se si può
 * procedere.
 *
 * L'ordine dei rami è il contratto: prima gli errori, che bloccano e basta;
 * poi l'autorizzazione, che deve essere **dichiarata**. Un esito senza errori
 * e senza avvisi che non autorizza resta un blocco: il motore non deduce un sì
 * dall'assenza di no.
 */
function rispostaBloccante(norm) {
  if (norm.errori.length) return { esito: "bloccato", controllo: norm, impronta: norm.impronta };
  if (norm.puoiCatturare) return null;
  return {
    esito: "bloccato",
    controllo: norm,
    soloAvvisi: norm.avvisi.length > 0,
    impronta: norm.impronta,
  };
}

/* ------------------------------------------------------------------ *
 * L'impronta generica, per chi non ne ha una propria
 * ------------------------------------------------------------------ */

/** Serializza in modo stabile: l'ordine delle chiavi non deve contare. */
function stabile(valore) {
  if (valore === null || typeof valore !== "object") return JSON.stringify(valore) ?? "null";
  if (Array.isArray(valore)) return `[${valore.map(stabile).join(",")}]`;
  return `{${Object.keys(valore)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stabile(valore[k])}`)
    .join(",")}}`;
}

/**
 * I rami del contenuto che possono cambiare quel che si disegna o si verifica.
 *
 * Non tutto il record: `versioni` cresce a ogni salvataggio e `modificato`
 * cambia con l'orologio, e nessuno dei due tocca la grafica. Includerli
 * renderebbe l'impronta diversa a ogni scrittura, cioè una conferma valida per
 * niente.
 */
const RAMI_NELL_IMPRONTA = [
  "categoria", "formato", "variante", "titolo",
  "editoriale", "fattuali", "media", "mappa", "visual",
];

/**
 * Un'impronta deterministica per chi non ne produce una propria.
 *
 * `preflightTour` ha già la sua, legata al contenuto **e** alle evidenze del
 * renderer: quella si riusa, non se ne costruisce una seconda meno precisa. Il
 * pre-flight EVENTI non la espone, e questa è la soluzione generica che gli
 * serve — costruita nel livello di adattamento dell'export, non dentro il
 * pre-flight, il cui significato non cambia.
 *
 * Copre quel che il contratto pretende: contenuto, fotografie e ritagli (che
 * stanno in `media`), formato, segnalazioni del renderer e insieme degli esiti
 * — quindi anche degli avvisi. Cambiare una qualunque di queste cose produce
 * un'impronta diversa e la conferma precedente smette di autorizzare.
 */
export function improntaGenerica({ contenuto, vociMedia, problemi, formati, esiti }) {
  const ramo = {};
  for (const k of RAMI_NELL_IMPRONTA) ramo[k] = contenuto?.[k] ?? null;
  return stabile([
    [...(formati || [])].sort(),
    ramo,
    (vociMedia || []).map((v) => [v?.id ?? null, v?.larghezza ?? null, v?.altezza ?? null]),
    (problemi || []).map((p) => `${p?.chiave ?? ""}|${p?.livello ?? ""}|${p?.messaggio ?? ""}`).sort(),
    (esiti || []).map((e) => `${e.livello}|${e.id}|${e.messaggio}`),
  ]);
}

/**
 * Il controllo predefinito: il pre-flight EVENTI, con un'impronta attorno.
 *
 * Il significato dei suoi controlli non cambia di una virgola — è lo stesso
 * `preflight` di prima, con gli stessi ingressi. Quel che si aggiunge è la
 * prova di **che cosa** è stato verificato, che è ciò che rende una conferma
 * qualcosa di più di un `true`.
 */
export function controlloPreflightEventi({ contenuto, vociMedia, problemi, formati, conferma }) {
  const formato = formati?.[0] || contenuto?.formato || "post";
  const esito = preflight({ contenuto, vociMedia, problemi, formato });
  return conImpronta({
    esiti: esito.esiti,
    errori: esito.errori,
    avvisi: esito.avvisi,
    contenuto,
    vociMedia,
    problemi,
    formati: formati || [formato],
    conferma,
  });
}

/**
 * Completa un esito grezzo con impronta, validità della conferma e
 * autorizzazione.
 *
 * Sta qui perché la regola è una sola per tutte le rubriche: nessun errore, e
 * o nessun avviso o una conferma che vale **per questa** verifica.
 */
export function conImpronta({ esiti, errori, avvisi, contenuto, vociMedia, problemi, formati, conferma }) {
  const impronta = improntaGenerica({ contenuto, vociMedia, problemi, formati, esiti });
  const confermaValida = Boolean(impronta) && conferma?.impronta === impronta;
  return {
    esiti,
    errori,
    avvisi,
    impronta,
    confermaValida,
    puoiCatturare: errori.length === 0 && (avvisi.length === 0 || confermaValida),
  };
}

/**
 * Il GPX non entra in un pacchetto. Mai.
 *
 * La promessa non si affida al fatto che oggi la lista contenga solo PNG:
 * qualsiasi file che non sia un'immagine PNG fa fallire l'esportazione. Un
 * requisito che dipende dall'attenzione di chi scrive il prossimo chiamante
 * non è un requisito.
 */
export function vietaAssetSensibili(file) {
  for (const f of file) {
    const nome = String(f.nome || "").toLowerCase();
    if (nome === "caption.txt") continue;
    if (!nome.endsWith(".png")) {
      throw new Error(`Il pacchetto conterrebbe «${f.nome}»: sono ammessi solo PNG e caption.txt.`);
    }
  }
  return file;
}

/** Crea un lavoro di esportazione. Ritorna anche il modo di annullarlo. */
export function creaLavoroExport() {
  const controllore = new AbortController();
  return {
    segnale: controllore.signal,
    annulla: () => controllore.abort(),
    get annullato() {
      return controllore.signal.aborted;
    },
  };
}

/**
 * Esporta uno o più elementi in PNG e, se più di uno, in un archivio ZIP.
 *
 * @param {object} opzioni
 * @param {{id, nome, nodo, formato}[]} opzioni.elementi
 * @param {object} opzioni.contenuto
 * @param {object[]} [opzioni.vociMedia]
 * @param {object[]} [opzioni.problemi]
 * @param {{impronta: string}|null} [opzioni.conferma]  l'avviso superato consapevolmente
 * @param {(ctx) => EsitoControllo} [opzioni.controllo]  il pre-volo da eseguire
 * @param {string} [opzioni.caption]      finisce in caption.txt dentro lo ZIP
 * @param {object} opzioni.lavoro         da creaLavoroExport()
 * @param {(stato) => void} [opzioni.onAvanzamento]
 * @param {string} [opzioni.nomeArchivio] il nome dello ZIP, quando gli elementi sono più d'uno
 * @returns {Promise<{esito: "fatto"|"annullato"|"bloccato", ...}>}
 */
/**
 * L'ultimo controllo prima di consegnare.
 *
 * `cattura` guarda il segnale attorno a html2canvas, ma dopo quel punto
 * restano attese che nessuno sorvegliava: `canvas.toBlob`, la lettura dei byte,
 * la costruzione dello ZIP. Un «Annulla» che cade lì dentro arrivava troppo
 * tardi per fermare la cattura — html2canvas non accetta un segnale — e troppo
 * presto perché qualcuno se ne accorgesse: il file usciva lo stesso, e
 * l'utente vedeva comparire nei download la cosa che aveva appena fermato.
 *
 * Non si può interrompere quel che è già partito. Si può **non consegnarlo**,
 * ed è l'unica cosa che conta: dopo un annullamento non esce nessun file.
 */
const fermato = (lavoro) => Boolean(lavoro?.annullato);

/**
 * Che cosa manca prima ancora di guardare il contenuto.
 *
 * Due casi, e nessuno dei due è un'esportazione riuscita:
 *
 * - **la lista è vuota** — chi chiama non ha niente da fotografare. Prima si
 *   arrivava in fondo lo stesso: `catturaSequenza([])` restituisce zero file,
 *   il ramo del PNG singolo non scatta, e quello del pacchetto produceva e
 *   scaricava **uno ZIP senza grafiche dentro**, dichiarandolo `fatto`;
 * - **un elemento non ha il nodo** — la grafica non è (più) nel DOM. Filtrarlo
 *   via trasformerebbe il gesto in uno più piccolo di quello che è stato
 *   chiesto: un PNG al posto di un pacchetto, o zero al posto di uno.
 *
 * Si risponde `incompleto`, come già faceva il pacchetto, e si nomina l'**id**
 * delle grafiche mancanti: è l'identità che il pannello mostra. Il guardiano
 * non sa niente di rubriche: guarda gli elementi che ha ricevuto.
 *
 * @returns {{esito: "incompleto", mancanti: string[], vuoto: boolean}|null}
 */
function rispostaSenzaElementi(elementi) {
  const lista = Array.isArray(elementi) ? elementi : [];
  if (lista.length === 0) return { esito: "incompleto", mancanti: [], vuoto: true };
  const mancanti = lista.filter((e) => !e?.nodo).map((e) => e?.id);
  if (mancanti.length) return { esito: "incompleto", mancanti, vuoto: false };
  return null;
}

export async function esporta({
  elementi,
  contenuto,
  vociMedia = [],
  problemi = [],
  conferma = null,
  controllo: controlloIniettato = controlloPreflightEventi,
  caption = "",
  lavoro,
  onAvanzamento,
  nomeArchivio,
}) {
  const senzaElementi = rispostaSenzaElementi(elementi);
  if (senzaElementi) return senzaElementi;

  const formati = [...new Set(elementi.map((e) => e.formato || contenuto?.formato || "post"))];
  const eseguito = eseguiControllo(controlloIniettato, {
    elementi,
    contenuto,
    vociMedia,
    problemi,
    formati,
    conferma,
  });
  if (!eseguito.ok) {
    return { esito: "bloccato", controllo: CONTROLLO_ASSENTE, malformato: eseguito.motivo };
  }
  const controllo = eseguito.controllo;
  const blocco = rispostaBloccante(controllo);
  if (blocco) return blocco;

  try {
    const { file, msTotale, memoria } = await catturaSequenza(elementi, {
      segnale: lavoro.segnale,
      onAvanzamento,
    });

    if (fermato(lavoro)) return { esito: "annullato" };

    const base = nomeBase(contenuto.titolo || contenuto.fattuali?.nome);

    // Un solo elemento: si scarica il PNG e basta, senza incartarlo.
    if (file.length === 1) {
      scarica(file[0].blob, `${base}-${file[0].nome}`);
      return { esito: "fatto", file, msTotale, memoria, controllo, archivio: null };
    }

    const dentro = [];
    for (const f of file) {
      dentro.push({ nome: f.nome, dati: new Uint8Array(await f.blob.arrayBuffer()) });
    }
    // La caption viaggia con le grafiche; il GPX no, mai.
    if (caption.trim()) {
      dentro.push({ nome: "caption.txt", dati: new TextEncoder().encode(caption) });
    }

    if (fermato(lavoro)) return { esito: "annullato" };
    const zip = creaZip(vietaAssetSensibili(dentro));
    const nomeZip = nomeArchivio || `${base}.zip`;
    scarica(zip, nomeZip);

    return {
      esito: "fatto",
      file,
      msTotale,
      memoria,
      controllo,
      archivio: { nome: nomeZip, byte: zip.size, quanti: dentro.length },
    };
  } catch (errore) {
    if (errore instanceof Annullato || errore.name === "Annullato") {
      return { esito: "annullato" };
    }
    throw errore;
  }
}


/**
 * Esporta il pacchetto completo di un evento.
 *
 * Un solo ZIP con tutto ciò che serve a pubblicare: il Post 1080×1350, le sei
 * schermate della Story 1080×1920, le otto slide del carosello e la caption in
 * chiaro — quindici PNG e un file di testo. Chi pubblica scarica un file e ha
 * finito, invece di ripetere tre esportazioni diverse e ricordarsi di copiare
 * il testo a mano.
 *
 * **Il GPX non c'è.** Non perché non lo si aggiunga: perché
 * `vietaAssetSensibili` fa fallire l'esportazione se qualcosa che non sia un
 * PNG o `caption.txt` finisce nell'elenco.
 *
 * @param {object} opzioni
 * @param {{id, nome, nodo, formato}[]} opzioni.elementi  tutti i nodi, già montati
 * @param {object} opzioni.contenuto
 * @param {object[]} [opzioni.vociMedia]
 * @param {object[]} [opzioni.problemi]
 * @param {{impronta: string}|null} [opzioni.conferma]
 * @param {(ctx) => EsitoControllo} [opzioni.controllo]
 * @param {string} [opzioni.caption]
 * @param {object} opzioni.lavoro
 * @param {(stato) => void} [opzioni.onAvanzamento]
 * @param {string} [opzioni.nomeArchivio]
 */
export async function esportaPacchetto({
  elementi,
  contenuto,
  vociMedia = [],
  problemi = [],
  conferma = null,
  controllo: controlloIniettato = controlloPacchettoEventi,
  caption = "",
  lavoro,
  onAvanzamento,
  nomeArchivio,
}) {
  const senzaElementi = rispostaSenzaElementi(elementi);
  if (senzaElementi) return senzaElementi;

  /*
   * Il controllo riguarda **tutto** il pacchetto, non il suo primo elemento:
   * riceve i formati che vi compaiono e risponde una volta sola. Chi lo
   * inietta decide come sommare i formati; il motore pretende soltanto che la
   * risposta copra l'insieme che sta per fotografare.
   */
  const formati = [...new Set(elementi.map((e) => e.formato || "post"))];
  const eseguito = eseguiControllo(controlloIniettato, {
    elementi,
    contenuto,
    vociMedia,
    problemi,
    formati,
    conferma,
  });
  if (!eseguito.ok) {
    return { esito: "bloccato", controllo: CONTROLLO_ASSENTE, malformato: eseguito.motivo };
  }
  const controllo = eseguito.controllo;
  const blocco = rispostaBloccante(controllo);
  if (blocco) return blocco;

  try {
    const { file, msTotale, memoria } = await catturaSequenza(elementi, {
      segnale: lavoro.segnale,
      onAvanzamento,
    });

    if (fermato(lavoro)) return { esito: "annullato" };

    const dentro = [];
    for (const f of file) {
      dentro.push({ nome: f.nome, dati: new Uint8Array(await f.blob.arrayBuffer()) });
    }
    if (caption.trim()) {
      dentro.push({ nome: "caption.txt", dati: new TextEncoder().encode(caption) });
    }
    // La lettura dei byte è un'altra attesa: si riguarda prima di incartare.
    if (fermato(lavoro)) return { esito: "annullato" };

    const base = nomeBase(contenuto.titolo || contenuto.fattuali?.nome, "evento");
    const zip = creaZip(vietaAssetSensibili(dentro));
    const nomeZip = nomeArchivio || `${base}-pacchetto.zip`;
    scarica(zip, nomeZip);

    return {
      esito: "fatto",
      file,
      msTotale,
      memoria,
      controllo,
      archivio: { nome: nomeZip, byte: zip.size, quanti: dentro.length },
    };
  } catch (errore) {
    if (errore instanceof Annullato || errore.name === "Annullato") {
      return { esito: "annullato" };
    }
    throw errore;
  }
}

/**
 * Il controllo predefinito del pacchetto EVENTI.
 *
 * Fa esattamente quel che faceva `esportaPacchetto` al suo interno: un
 * pre-flight per formato, gli esiti sommati e deduplicati. Il significato non
 * cambia; cambia che adesso è un parametro, e che porta con sé l'impronta di
 * ciò che ha verificato.
 */
export function controlloPacchettoEventi({ contenuto, vociMedia, problemi, formati, conferma }) {
  const controlli = (formati || []).map((formato) =>
    preflight({
      contenuto: { ...contenuto, formato: formato === "story" ? "story" : "carosello" },
      vociMedia,
      problemi,
      formato,
    }),
  );
  return conImpronta({
    esiti: deduplica(controlli.flatMap((c) => c.esiti)),
    errori: deduplica(controlli.flatMap((c) => c.errori)),
    avvisi: deduplica(controlli.flatMap((c) => c.avvisi)),
    contenuto,
    vociMedia,
    problemi,
    formati,
    conferma,
  });
}

/** Toglie i doppioni dagli esiti dei pre-flight ripetuti per formato. */
function deduplica(voci) {
  const visti = new Set();
  return voci.filter((v) => {
    const chiave = `${v.livello}|${v.id}|${v.messaggio}`;
    if (visti.has(chiave)) return false;
    visti.add(chiave);
    return true;
  });
}
