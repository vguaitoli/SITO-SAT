import { DURATA_MASSIMA, PARAMETRI_VIDEO } from "../design/tour-video";
import { preflightTour } from "./preflight-tour";
import { voce } from "./preflight";

/**
 * Il pre-flight della Story video TOUR.
 *
 * ## Una verifica, non due
 *
 * Il video è la Story in movimento: stesso titolo, stessi dati, stessa
 * fotografia, stessi ritagli, stessa CTA. Il giudizio su tutto questo è già
 * `preflightTour` per il formato `story`, e qui **si riusa**. Rifare un secondo
 * giudizio sul titolo che sfora o sulla fotografia sfocata significherebbe due
 * verità sullo stesso contenuto, libere di contraddirsi: la Story PNG
 * direbbe «a posto» e il video «bloccato», o il contrario.
 *
 * Ne consegue una cosa che va detta chiaramente: **il video eredita i blocchi
 * della Story**. Senza CTA o senza nemmeno un dato fattuale la Story PNG non si
 * esporta, e nemmeno il video. La timeline sa comporre quei casi — è provato —,
 * ma ammetterli è una decisione di contratto editoriale, non un dettaglio
 * tecnico, e non la prende questo modulo.
 *
 * ## Che cosa aggiunge
 *
 * Solo ciò che è proprio del video, e che la Story non può sapere:
 *
 * - **la capacità del browser** — niente MP4 senza una codifica H.264 che
 *   funzioni davvero. Verificata **prima** di cominciare, non scoperta a metà;
 * - **la durata** — dentro il tetto di 15 secondi;
 * - **la leggibilità del claim** — se il claim sta solo al corpo minimo, a
 *   telefono resta piccolo: è un avviso, e dice che cosa fare.
 *
 * Il claim che non entra in una riga è un avviso del renderer del video, con la
 * stessa logica della Story, e arriva da `problemi`: qui non si rimisura.
 *
 * Modulo **puro**. Non codifica niente e non guarda il DOM.
 */

/**
 * @param {object} p
 * @param {{durata: number, voci: Array}} p.timeline
 * @param {{testo?: string, corpo: number|null}} p.claim  quello che il video ha scelto per il claim
 * @param {{supportato: boolean, motivo?: string}|null} p.capacita  `null` = non verificata
 * @param {{pronto: boolean, motivo?: string}|undefined} p.renderer  la prontezza **dichiarata** dall'analisi
 */
export function controlliVideo({ timeline, claim, capacita, renderer }) {
  const esiti = [];

  // Fail-closed: solo `pronto: true` autorizza. Il silenzio, `null`, un oggetto
  // senza il campo o un valore qualunque altro non sono «pronto».
  if (renderer?.pronto !== true) {
    esiti.push(voce("errore", "video-renderer",
      (typeof renderer?.motivo === "string" && renderer.motivo) ||
        "Il renderer del video non ha dichiarato di essere pronto: non si sa se la grafica sia stata disegnata, e alla cieca non si fotografa."));
  }

  // Fail-closed: non sapere se il browser codifica non è un sì.
  if (!capacita || typeof capacita.supportato !== "boolean") {
    esiti.push(voce("errore", "video-capacita-non-verificata",
      "Non si è ancora verificato se questo browser sa codificare un MP4 H.264. Il video non parte finché non lo si sa."));
  } else if (!capacita.supportato) {
    esiti.push(voce("errore", "video-capacita",
      `Questo browser non può produrre il video MP4: ${capacita.motivo || "codifica H.264 non disponibile"}. ` +
      "La Story PNG, il Post e il pacchetto restano disponibili."));
  } else {
    esiti.push(voce("ok", "video-capacita", "Codifica MP4 H.264 disponibile in questo browser."));
  }

  if (!timeline || !(timeline.durata > 0)) {
    esiti.push(voce("errore", "video-durata", "La timeline del video non è valida: nessuna durata."));
  } else if (timeline.durata > DURATA_MASSIMA) {
    esiti.push(voce("errore", "video-durata",
      `Il video durerebbe ${timeline.durata} s, oltre il massimo di ${DURATA_MASSIMA} s.`));
  } else {
    esiti.push(voce("ok", "video-durata",
      `Durata ${String(timeline.durata).replace(".", ",")} s, entro i ${DURATA_MASSIMA} s.`));
  }

  if (claim?.corpo && claim.corpo <= PARAMETRI_VIDEO.claimCorpoStaticoPx) {
    esiti.push(voce("avviso", "video-claim-piccolo",
      `Il claim sta in una riga solo al corpo minimo (${claim.corpo} px): su un telefono resta piccolo. ` +
      "Accorcialo per farlo salire al corpo del video."));
  }

  return esiti;
}

/**
 * Il pre-flight completo del video.
 *
 * @param {object} contesto
 * @param {object} contesto.contenuto
 * @param {{cover?: string|null, story?: string|null}} [contesto.sorgenti]
 * @param {object[]|null} contesto.problemi  il registro del renderer **del video**, letto adesso
 * @param {object} contesto.evidenze  `{formato:"story", misureInSospeso, foto}`
 * @param {{impronta: string}|null} [contesto.conferma]
 * @param {object} contesto.timeline
 * @param {{testo?: string, corpo: number|null}} contesto.claim
 * @param {{supportato: boolean, motivo?: string}|null} contesto.capacita
 * @param {{pronto: boolean, codice?: string, motivo?: string}} contesto.renderer  la prontezza dichiarata da `analizzaVideo`
 */
export function preflightVideoTour({
  contenuto,
  sorgenti,
  problemi,
  evidenze,
  conferma = null,
  timeline,
  claim,
  capacita,
  renderer,
}) {
  // Si valuta la conferma **qui**, sull'impronta del video: quella della Story
  // non coprirebbe gli avvisi del video, e viceversa.
  const base = preflightTour({ contenuto, formato: "story", sorgenti, problemi, evidenze, conferma: null });
  const propri = controlliVideo({ timeline, claim, capacita, renderer });

  const esiti = [...base.esiti, ...propri];
  const errori = esiti.filter((e) => e.livello === "errore");
  const avvisi = esiti.filter((e) => e.livello === "avviso");

  // Se la Story non ha un'impronta — rubrica rifiutata, controllo rotto — non si
  // compone niente: `null` non autorizza nessuna conferma.
  const impronta =
    typeof base.impronta === "string"
      ? JSON.stringify([
          "video-tour",
          base.impronta,
          propri.filter((e) => e.livello === "avviso").map((e) => `${e.id}:${e.messaggio}`),
          timeline?.durata ?? null,
          (timeline?.voci || []).map((v) => v.id),
        ])
      : null;

  const senzaErrori = errori.length === 0;
  const confermaValida = Boolean(impronta) && conferma?.impronta === impronta;
  return {
    esiti,
    errori,
    avvisi,
    senzaErrori,
    richiedeConferma: senzaErrori && avvisi.length > 0,
    confermaValida,
    // Nessun errore **non** è autorizzazione: gli avvisi vanno confermati.
    puoiProcedere: senzaErrori && (avvisi.length === 0 || confermaValida),
    impronta,
    selezione: base.selezione,
  };
}
