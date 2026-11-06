import React from "react";
import { createRoot } from "react-dom/client";
import { areaUtile } from "../design/formati";
import { GEOMETRIA } from "../design/tour";
import {
  DERIVA_FOTO,
  celleDati,
  costruisciTimeline,
  gruppiDaContenuto,
} from "../design/tour-video";
import { selezioneFoto } from "../motori/preflight-tour";
import { assicuraFontPronti } from "../motori/font";
import { geometriaCover } from "../template/geometria-foto";
import { FornitoreProblemi } from "../template/primitivi";
import StoryVideoLivelli from "../template/rubriche/tour/StoryVideoLivelli";
import { corpoClaimVideo, misuraTestoCanvas } from "../template/rubriche/tour/parti-video";
import { trattaImmagine } from "../template/trattamento-foto-canvas";
import { letturaSincrona, soloAmbito } from "./anteprima-tour-nucleo";

/**
 * La preparazione della Story video: tutto ciò che serve a disegnare un
 * fotogramma, calcolato **una volta** e usato sia dall'anteprima animata sia
 * dall'esportazione.
 *
 * Due tempi, e la separazione è voluta:
 *
 * 1. **`analizzaVideo`** — monta i livelli col renderer vero, osserva che cosa
 *    ha disegnato, legge i segnali che il pre-flight giudicherà e costruisce la
 *    timeline. Non fotografa niente: se il pre-flight blocca, non si è speso il
 *    costo della cattura.
 * 2. **`catturaLivelli`** — fotografa un livello alla volta e prepara le risorse
 *    per `componiFotogramma`.
 *
 * Il giudizio — errori, avvisi, conferme — **non è qui**: è
 * `preflightVideoTour`, che riceve ciò che questo modulo ha osservato.
 *
 * ## Niente `requestAnimationFrame`
 *
 * Le attese del montaggio sono condizioni osservate con un timer breve, non un
 * frame di rendering: in una scheda nascosta `requestAnimationFrame` si ferma, e
 * la preparazione resterebbe appesa.
 *
 * ## Annullare
 *
 * Il segnale (`{ annullato }`) si controlla fra un passo e l'altro. Annullando,
 * tutto ciò che era stato montato o catturato si rilascia prima di restituire.
 */

const PAD_OMBRA = 24; // l'ombra locale sconfina dal testo
const PADDING_DI_BASE = 2;
const PADDING = Object.freeze({ kicker: PAD_OMBRA, claim: PAD_OMBRA });

const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Una lettura del registro del renderer, in forma confrontabile.
 *
 * Restituisce **ciò che il renderer ha detto, com'è**: `null` se non risponde,
 * un valore qualunque se risponde male. Niente viene ricostruito — un registro
 * muto non diventa «nessun problema», una misura indefinita non diventa «zero» —
 * perché è il giudizio sulla prontezza (`giudicaLettura`) a dover vedere la
 * lettura vera. Un'eccezione del registro è una lettura fallita, non un crash.
 */
const fotografia = (registro) => {
  try {
    const l = letturaSincrona({ story: registro }, "story", "cattura");
    return { problemi: l.problemi, misure: l.misureInSospeso, istantanea: JSON.stringify(l.problemi) };
  } catch (errore) {
    return { errore, problemi: null, misure: null, istantanea: null };
  }
};

const lettoreRisponde = (f) => Array.isArray(f.problemi) && Number.isInteger(f.misure) && f.misure >= 0;

/**
 * Il verdetto sull'ultima lettura, quando l'attesa è finita senza che il
 * registro si assestasse.
 *
 * Ogni codice dice una cosa diversa a chi lavora, ed **è sempre un rifiuto**:
 * un renderer che non ha dato prova di essere pronto non è pronto.
 */
function motivoDiNonPronto(f, pronteDiSeguito = 0) {
  if (!f) {
    return {
      codice: "assente",
      motivo: "Il renderer del video non ha risposto: non si sa che cosa ha disegnato, e alla cieca non si fotografa. Riprova fra un istante.",
    };
  }
  if (f.errore) {
    return {
      codice: "errore",
      motivo: `La lettura del renderer del video è fallita (${f.errore?.message || f.errore}). Riprova fra un istante.`,
    };
  }
  if (f.problemi === null && f.misure === null) {
    return {
      codice: "assente",
      motivo: "Il renderer del video non ha risposto: non si sa che cosa ha disegnato, e alla cieca non si fotografa. Riprova fra un istante.",
    };
  }
  if (!lettoreRisponde(f)) {
    const cosa = !Array.isArray(f.problemi)
      ? "le segnalazioni non sono un elenco"
      : `il conteggio delle misure in sospeso non è un intero non negativo (${JSON.stringify(f.misure) ?? "indefinito"})`;
    return {
      codice: "malformato",
      motivo: `Il renderer del video ha risposto in un formato che non si riconosce: ${cosa}. Non si decide su una lettura incomprensibile.`,
    };
  }
  if (f.misure > 0) {
    return {
      codice: "misure",
      motivo: `Il renderer del video ha ancora ${f.misure} ${f.misure === 1 ? "misura in sospeso" : "misure in sospeso"} dopo l'attesa massima: di solito font o fotografie che stanno caricando. Riprova fra un istante.`,
    };
  }
  if (pronteDiSeguito === 1) {
    return {
      codice: "non-confermato",
      motivo: "Il renderer del video ha dato una sola lettura pronta entro l'attesa massima: ne servono due consecutive e uguali per esserne certi. Riprova fra un istante.",
    };
  }
  return {
    codice: "instabile",
    motivo: "Il renderer del video non si è assestato entro l'attesa massima: le segnalazioni continuano a cambiare. Riprova fra un istante.",
  };
}

/**
 * Aspetta che il registro del renderer si assesti: **due letture consecutive
 * pronte**, cioè valide, a zero misure in sospeso e con le stesse segnalazioni.
 *
 * Il precedente utile è l'ultima lettura *pronta*, non l'ultima lettura qualunque:
 * una lettura assente, malformata, che lancia o con misure pendenti **interrompe la
 * sequenza** e non vale come termine di confronto. Altrimenti `[] → []` basterebbe
 * anche con la prima lettura a una misura in sospeso e la seconda a zero, che è la
 * *prima* lettura pronta, non la seconda.
 *
 * Se i giri finiscono prima, la risposta è un **rifiuto con il suo motivo**:
 * `{ pronto: false, codice, motivo, lettura }`. Mai un «pronto» per esaurimento.
 *
 * @returns {Promise<{annullato: true}|{pronto: true, lettura: object}|{pronto: false, codice: string, motivo: string, lettura: object|null}>}
 */
async function attendiAssestamento(registro, segnale, d) {
  let precedentePronta = null; // l'istantanea dell'ultima lettura pronta, se la sequenza non si è interrotta
  let pronteDiSeguito = 0;
  let ultima = null;
  for (let giro = 0; giro < d.giriMassimi; giro += 1) {
    if (segnale?.annullato) return { annullato: true };
    const f = fotografia(registro);
    ultima = f;
    if (lettoreRisponde(f) && f.misure === 0) {
      pronteDiSeguito += 1;
      if (precedentePronta !== null && f.istantanea === precedentePronta) return { pronto: true, lettura: f };
      precedentePronta = f.istantanea;
    } else {
      // Una lettura che non è pronta spezza la sequenza: non è un precedente utile.
      precedentePronta = null;
      pronteDiSeguito = 0;
    }
    await d.attendi(d.passoMs);
  }
  if (segnale?.annullato) return { annullato: true };
  return { pronto: false, ...motivoDiNonPronto(ultima, pronteDiSeguito), lettura: ultima };
}

/* ------------------------------------------------------------------ *
 * I punti di sostituzione: quelli di produzione
 * ------------------------------------------------------------------ */

/** Dimensioni vere di un'immagine, caricandola. */
const misuraImmagine = (url) =>
  new Promise((risolvi, rifiuta) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth && img.naturalHeight ? risolvi({ larghezza: img.naturalWidth, altezza: img.naturalHeight }) : rifiuta(new Error("senza dimensioni")));
    img.onerror = () => rifiuta(new Error("non caricata"));
    img.src = url;
  });

const caricaImmagine = (url) =>
  new Promise((risolvi, rifiuta) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth && img.naturalHeight ? risolvi({ immagine: img, larghezza: img.naturalWidth, altezza: img.naturalHeight }) : rifiuta(new Error("senza dimensioni")));
    img.onerror = () => rifiuta(new Error("non caricata"));
    img.src = url;
  });

/** Monta un elemento fuori schermo, in una radice propria. */
function montaFuoriSchermo(elemento) {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "-99999px", top: "0", pointerEvents: "none" });
  document.body.appendChild(host);
  const radice = createRoot(host);
  radice.render(elemento);
  return {
    smonta() {
      try {
        radice.unmount();
      } finally {
        host.remove();
      }
    },
  };
}

/**
 * Fotografa un livello e ne misura i pixel dipinti.
 *
 * Il riquadro serve **solo a copiare meno** a ogni fotogramma: che un gruppo
 * esista non lo decide questo riquadro — lo decide `gruppiDaContenuto`, dai
 * campi — e un gruppo dichiarato che risultasse senza pixel è un errore, non un
 * silenzio.
 */
async function catturaLivelloReale(nodo, id) {
  const { default: html2canvas } = await import("html2canvas");
  const { larghezza: W, altezza: H } = GEOMETRIA.story.tela;
  const sorgente = await html2canvas(nodo, {
    width: W,
    height: H,
    scale: 1,
    backgroundColor: null, // trasparente: è un livello, non una grafica
    useCORS: true,
    logging: false,
    scrollX: 0,
    scrollY: 0,
    windowWidth: W,
    windowHeight: H,
  });
  const dati = sorgente.getContext("2d").getImageData(0, 0, sorgente.width, sorgente.height).data;
  let x0 = sorgente.width, y0 = sorgente.height, x1 = -1, y1 = -1;
  for (let y = 0; y < sorgente.height; y += 1) {
    for (let x = 0; x < sorgente.width; x += 1) {
      if (dati[(y * sorgente.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { sorgente, riquadro: null };
  const pad = PADDING[id] ?? PADDING_DI_BASE;
  const x = Math.max(0, x0 - pad);
  const y = Math.max(0, y0 - pad);
  return {
    sorgente,
    riquadro: {
      x,
      y,
      w: Math.min(sorgente.width, x1 + pad + 1) - x,
      h: Math.min(sorgente.height, y1 + pad + 1) - y,
    },
  };
}

/**
 * La fotografia, ridotta **una volta** alla scala che serve.
 *
 * Disegnare ogni fotogramma da 12 megapixel verso una tela da 2 farebbe
 * sfarfallare i bordi a ogni passo della deriva. Si prepara una copia appena
 * sopra la scala massima raggiunta — inquadratura, zoom del ritaglio e deriva
 * comprese — e la deriva non ricampiona più. La geometria resta quella
 * dell'originale: cambiano i byte che si copiano, non dove vanno.
 */
function preparaFotoPerDeriva({ immagine, larghezza, altezza }, ritaglio) {
  const g = geometriaCover({
    intrinseca: { larghezza, altezza },
    contenitore: GEOMETRIA.story.tela,
    zoom: (ritaglio?.zoom ?? 1) * (1 + DERIVA_FOTO),
    x: ritaglio?.x ?? 0.5,
    y: ritaglio?.y ?? 0.5,
  });
  if (!g || g.scala >= 1) return immagine; // già più piccola della tela, o geometria non calcolabile
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(larghezza * g.scala * 1.02));
  c.height = Math.max(1, Math.round(altezza * g.scala * 1.02));
  const ctx = c.getContext("2d");
  if (!ctx) return immagine;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(immagine, 0, 0, c.width, c.height);
  return c;
}

const DEPS_PRODUZIONE = Object.freeze({
  misuraImmagine,
  caricaImmagine,
  tratta: trattaImmagine,
  assicuraFont: assicuraFontPronti,
  misuraTesto: misuraTestoCanvas,
  monta: montaFuoriSchermo,
  catturaLivello: catturaLivelloReale,
  preparaFoto: preparaFotoPerDeriva,
  rilasciaCanvas: (c) => {
    if (c && "width" in c) {
      c.width = 0;
      c.height = 0;
    }
  },
  attendi: attesa,
  passoMs: 16,
  giriMassimi: 250, // ~4 s: oltre, il pre-flight dirà che le misure sono ancora in sospeso
});

/* ------------------------------------------------------------------ *
 * 1. L'analisi
 * ------------------------------------------------------------------ */

/**
 * @typedef {object} Analisi
 * @property {"pronta"|"annullata"} stato
 * @property {object} [selezione]  la fotografia scelta dalla Story
 * @property {{formato: "story", misureInSospeso: number|null, foto: object|null}} [evidenze]
 * @property {object[]|null} [problemi]  il registro del renderer del video; `null` se il renderer non ha risposto
 * @property {{pronto: true}|{pronto: false, codice: string, motivo: string}} [renderer]  la prontezza **dichiarata**: senza `pronto: true` il pre-flight non autorizza
 * @property {{testo: string, corpo: number|null}} [claim]
 * @property {string[]} [presenti]  i gruppi dichiarati
 * @property {object|null} [timeline]  `null` se non si può costruire (manca il titolo)
 * @property {() => Promise<object|null>} [catturaLivelli]  `null` se annullata
 * @property {() => void} rilascia
 */

/**
 * @param {object} p
 * @param {object} p.contenuto
 * @param {{cover?: string|null, story?: string|null}} p.sorgenti
 * @param {{annullato: boolean}} [p.segnale]
 * @param {object} [p.deps]  punti di sostituzione per le prove
 * @returns {Promise<Analisi>}
 */
export async function analizzaVideo({ contenuto, sorgenti, segnale, deps = {} }) {
  const d = { ...DEPS_PRODUZIONE, ...deps };
  const annullato = () => Boolean(segnale?.annullato);

  let montaggio = null;
  const canvasTenuti = [];
  const rilascia = () => {
    for (const c of canvasTenuti.splice(0)) d.rilasciaCanvas(c);
    montaggio?.smonta?.();
    montaggio = null;
  };

  try {
    const selezione = selezioneFoto(contenuto, "story", sorgenti || {});
    const sorgente = selezione.sorgente;

    /* ---- la fotografia: che cosa si osserva, e se si riesce a trattare ---- */
    let foto = null;
    let immagine = null;
    const proprie = []; // segnalazioni che nascono qui e non dal renderer
    if (sorgente) {
      try {
        const m = await d.misuraImmagine(sorgente);
        foto = { sorgente, stato: "caricata", larghezza: m.larghezza, altezza: m.altezza };
      } catch {
        foto = { sorgente, stato: "fallita" };
      }
      if (annullato()) return { stato: "annullata", rilascia };
      if (foto.stato === "caricata") {
        try {
          const t = await d.tratta(sorgente);
          immagine = await d.caricaImmagine(t.url);
        } catch (errore) {
          proprie.push({
            chiave: "cattura/foto-trattamento",
            livello: "errore",
            messaggio: `Fotografia: il trattamento del look non è riuscito (${errore?.message || errore}): il video non avrebbe l'aspetto dell'anteprima.`,
          });
        }
      }
    }
    if (annullato()) return { stato: "annullata", rilascia };

    /* ---- i font, poi il corpo del claim: si misura con i caratteri veri ---- */
    await d.assicuraFont();
    if (annullato()) return { stato: "annullata", rilascia };
    const testoClaim = contenuto?.editoriale?.claim || "";
    const corpo = corpoClaimVideo(testoClaim, d.misuraTesto);

    /* ---- i livelli, montati col renderer vero ---- */
    const registro = { lettore: { current: null }, misure: { current: null } };
    const nodi = {};
    const riferimento = (id) => (el) => {
      if (el) nodi[id] = el;
      else delete nodi[id];
    };
    montaggio = d.monta(
      <FornitoreProblemi onProblemi={() => {}} lettore={registro.lettore} misure={registro.misure}>
        <StoryVideoLivelli contenuto={contenuto} corpoClaim={corpo} riferimento={riferimento} />
      </FornitoreProblemi>,
    );
    const assestamento = await attendiAssestamento(registro, segnale, d);
    if (assestamento.annullato || annullato()) {
      rilascia();
      return { stato: "annullata", rilascia };
    }

    /*
     * La lettura che si consegna al pre-flight è **quella osservata**, non una
     * ricostruita: se il renderer non è pronto, `problemi` può essere `null` e le
     * misure qualunque cosa abbia risposto, e il pre-flight le rifiuta con le sue
     * parole. `renderer` dice perché, in modo esplicito.
     */
    const lettura = assestamento.lettura;
    const renderer = assestamento.pronto
      ? { pronto: true }
      : { pronto: false, codice: assestamento.codice, motivo: assestamento.motivo };
    const dalRegistro = soloAmbito(lettura?.problemi, "cattura"); // null se non è un elenco
    const problemi = dalRegistro === null ? null : [...dalRegistro, ...proprie];

    // L'unico segnale che il renderer dà alla timeline: il claim è stato disegnato?
    const claimDisegnato = Boolean(nodi.claim?.querySelector('[data-parte="claim"]'));
    const presenti = gruppiDaContenuto(contenuto, { claimDisegnato });
    const celle = celleDati(contenuto);
    let timeline = null;
    try {
      timeline = costruisciTimeline(presenti, { celle });
    } catch {
      timeline = null; // manca il titolo: lo dirà il pre-flight, con le sue parole
    }

    return {
      stato: "pronta",
      selezione,
      evidenze: { formato: "story", misureInSospeso: lettura ? lettura.misure : null, foto },
      problemi,
      renderer,
      claim: { testo: testoClaim, corpo },
      presenti,
      timeline,

      /** Fotografa i livelli e prepara le risorse per `componiFotogramma`. */
      async catturaLivelli() {
        // Difesa in profondità: il pre-flight è la porta, ma nessun renderer non pronto si fotografa.
        if (!renderer.pronto) throw new Error(`renderer non pronto (${renderer.codice}): ${renderer.motivo}`);
        if (!immagine) throw new Error("fotografia trattata non disponibile");
        const livelli = {};
        let telaio = null;
        for (const id of ["telaio", ...presenti]) {
          if (annullato()) {
            rilascia();
            return null;
          }
          const r = await d.catturaLivello(nodi[id], id);
          canvasTenuti.push(r.sorgente);
          if (id === "telaio") {
            telaio = r.sorgente;
            continue;
          }
          // Un gruppo dichiarato senza pixel è un errore, non un'assenza da tacere.
          if (!r.riquadro) throw new Error(`il livello «${id}» è dichiarato ma non ha disegnato niente`);
          livelli[id] = { sorgente: r.sorgente, riquadro: r.riquadro };
        }
        if (annullato()) {
          rilascia();
          return null;
        }
        // I livelli sono catturati: i nodi non servono più.
        montaggio?.smonta?.();
        montaggio = null;

        const area = areaUtile("story");
        const copia = d.preparaFoto(immagine, selezione.ritaglio);
        // Se la copia ridotta è un canvas nuovo, va rilasciata come i livelli.
        if (copia && copia !== immagine.immagine) canvasTenuti.push(copia);
        return {
          larghezza: GEOMETRIA.story.tela.larghezza,
          altezza: GEOMETRIA.story.tela.altezza,
          foto: {
            immagine: copia,
            larghezza: immagine.larghezza,
            altezza: immagine.altezza,
            ritaglio: selezione.ritaglio || {},
          },
          telaio,
          livelli,
          celle,
          area,
        };
      },
      rilascia,
    };
  } catch (errore) {
    rilascia();
    throw errore;
  }
}
