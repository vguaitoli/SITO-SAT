import { datiVisibili } from "./tour";

/**
 * La Story video TOUR: il contratto temporale.
 *
 * Modulo **puro**: nessun React, nessun DOM, nessun canvas, nessun dato di un
 * tour. È l'unica sede dei tempi, e la leggono due soli lavoratori — l'anteprima
 * animata e l'esportazione — attraverso la stessa funzione, `statoAlTempo`. Dato
 * lo stesso contenuto e lo stesso istante, producono gli stessi elementi, nelle
 * stesse posizioni, con la stessa opacità: non ce n'è una versione per la
 * preview e una per il file.
 *
 * ## Due decisioni, tenute separate
 *
 * 1. **Quali gruppi esistono** — `gruppiDaContenuto`. Dipende dai campi
 *    convalidati della bozza e dai fatti che la Story sceglie di mostrare, più
 *    un solo segnale del renderer: se il claim è stato *disegnato*. Mai dal
 *    conteggio dei pixel di un livello: i pixel dicono che cosa è venuto fuori,
 *    non che cosa il contratto prevedeva.
 * 2. **Quando entrano** — `costruisciTimeline`. Un gruppo assente non riserva
 *    tempo: il successivo parte dove sarebbe partito l'assente.
 *
 * ## Il movimento
 *
 * È quello del sito (`src/components/Reveal.jsx`): opacità e salita verticale
 * con la curva `[0.22, 1, 0.36, 1]`, scaglionati. La fotografia ha una lenta
 * deriva — un ingrandimento del 6% steso sulla durata, dolce all'inizio e alla
 * fine — ispirata al lento ingrandimento delle card di «Scegli la tua
 * avventura». Niente rimbalzi, niente zoom vistosi, niente decorazioni.
 *
 * ## L'apertura
 *
 * Intestazione, kicker e titolo **sono già lì a 0,00 s**. Se si guarda solo il
 * primo fotogramma il tour si riconosce; le transizioni cominciano dopo, con il
 * claim.
 */

export const FPS = 30;
/** Il tetto del requisito: l'MP4 di una Story/Reel dura al massimo 15 secondi. */
export const DURATA_MASSIMA = 15;
export const CURVA_SITO = Object.freeze([0.22, 1, 0.36, 1]);

/** Cubic-bezier come CSS e framer-motion: da x a y. */
export function curvaBezier([x1, y1, x2, y2]) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t;
  const Y = (t) => ((ay * t + by) * t + cy) * t;
  const dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // Newton, e se non converge la bisezione: la curva è monotona.
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const e = X(t) - x;
      if (Math.abs(e) < 1e-6) return Y(t);
      const d = dX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 24; i += 1) {
      const e = X(t);
      if (Math.abs(e - x) < 1e-6) break;
      if (e < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return Y(t);
  };
}

/** La curva del sito, già pronta. */
export const rivela = curvaBezier(CURVA_SITO);

/**
 * L'ordine di entrata e il ritmo. Tempi in secondi.
 *
 * - `entrata` — quanto dura l'ingresso del gruppo; **0 = già presente al primo
 *   fotogramma**;
 * - `salita`  — di quanti pixel sale mentre entra (0 = sola dissolvenza);
 * - `passo`   — dall'inizio di questo gruppo all'inizio del successivo: è il
 *   **tempo di lettura** del gruppo. Il claim, la riga più piccola, ne ha uno
 *   più lungo.
 */
export const GRUPPI = Object.freeze(
  [
    { id: "intestazione", entrata: 0, salita: 0, passo: 0 },
    { id: "kicker", entrata: 0, salita: 0, passo: 0 },
    { id: "titolo", entrata: 0, salita: 0, passo: 0.8 },
    { id: "claim", entrata: 0.9, salita: 18, passo: 3.6 },
    // Il filetto si traccia per primo; le celle lo seguono, una dopo l'altra.
    { id: "dati", entrata: 0.8, salita: 18, passo: 3.0, ritardoCelle: 0.2, scaglione: 0.25 },
    { id: "cta", entrata: 0.8, salita: 14, passo: 1.4 },
    { id: "marchio", entrata: 0.9, salita: 0, passo: 0 },
  ].map(Object.freeze),
);

export const ID_GRUPPI = Object.freeze(GRUPPI.map((g) => g.id));

export const INIZIO = 0;
/** La composizione completa resta ferma: l'ultimo fotogramma non è mai vuoto. */
export const TENUTA_FINALE = 3.5;
/** L'ingrandimento totale della fotografia, steso sull'intera durata. */
export const DERIVA_FOTO = 0.06;

/**
 * L'adattamento **solo video** di kicker e claim.
 *
 * La Story statica ha kicker a 22 px e claim a 26 px, che su un telefono sono
 * 7,9 e 9,4 pt. In un video, che si guarda in movimento e per pochi secondi,
 * sono troppo piccoli. Il video usa corpi maggiori; la Story PNG, la palette e
 * la gerarchia non cambiano, e nessun testo viene riscritto.
 *
 * Il claim prende il corpo **più grande fra i candidati per cui sta in una
 * riga**; non va mai a due righe e non si tronca. Se non sta nemmeno al corpo
 * statico, non si disegna — come nella Story PNG, che in quel caso lo omette e
 * lo segnala.
 */
export const PARAMETRI_VIDEO = Object.freeze({
  kickerPx: 28,
  claimCandidatiPx: Object.freeze([34, 30, 26]),
  /** Il corpo del claim nella Story statica: sotto questo il claim non esiste. */
  claimCorpoStaticoPx: 26,
  claimInterlinea: 1.35,
  /** Contrasto locale senza cambiare tinta: un'ombra morbida dietro il testo. */
  ombraLocale: "0 0 12px rgba(28,24,20,0.85), 0 1px 3px rgba(28,24,20,0.7)",
});

/**
 * Il corpo del claim, dato un modo per misurarne la larghezza.
 *
 * @param {string} testo
 * @param {number} larghezzaMax  la larghezza dell'area utile
 * @param {(testo: string, px: number) => number} misura  larghezza in px del testo a quel corpo
 * @returns {number|null} il corpo, o `null` se non sta in una riga nemmeno al più piccolo
 */
export function scegliCorpoClaim(testo, larghezzaMax, misura) {
  if (!valorizzato(testo)) return null;
  for (const px of PARAMETRI_VIDEO.claimCandidatiPx) {
    if (misura(testo, px) <= larghezzaMax - 2) return px;
  }
  return null;
}

const valorizzato = (v) => typeof v === "string" && v.trim() !== "";

/**
 * Quali gruppi esistono, **dichiarati**.
 *
 * Ogni gruppo dipende da un campo convalidato o da un fatto, e da nient'altro:
 *
 * - intestazione, marchio: sempre — sono il telaio della rubrica;
 * - kicker: `fattuali.categoria` valorizzata;
 * - titolo: `editoriale.titoloBreve` o `fattuali.nome`. È obbligatorio: senza
 *   titolo non c'è Story, e `costruisciTimeline` solleva;
 * - claim: `editoriale.claim` valorizzato **e disegnato**;
 * - dati: almeno un dato fra quelli che la Story sceglie
 *   (`datiVisibili(fattuali, "story")`, la stessa funzione del renderer);
 * - cta: `editoriale.cta` valorizzata.
 *
 * `claimDisegnato` è l'unico segnale che viene dal renderer, ed è lo stesso che
 * produce l'avviso «claim omesso perché non entra»: un claim che la Story
 * statica non disegna non lo disegna nemmeno il video, e non occupa tempo.
 *
 * @param {object} contenuto  la bozza convalidata
 * @param {{claimDisegnato: boolean}} segnali
 * @returns {string[]} gli id dei gruppi presenti, nell'ordine di entrata
 */
export function gruppiDaContenuto(contenuto, { claimDisegnato } = {}) {
  const f = contenuto?.fattuali || {};
  const e = contenuto?.editoriale || {};
  const presenti = new Set(["intestazione", "marchio"]);
  if (valorizzato(f.categoria)) presenti.add("kicker");
  if (valorizzato(e.titoloBreve) || valorizzato(f.nome)) presenti.add("titolo");
  if (valorizzato(e.claim) && claimDisegnato === true) presenti.add("claim");
  if (datiVisibili(f, "story").length > 0) presenti.add("dati");
  if (valorizzato(e.cta)) presenti.add("cta");
  return ID_GRUPPI.filter((id) => presenti.has(id));
}

/** Quante celle dati disegna la Story per questa bozza. */
export const celleDati = (contenuto) => datiVisibili(contenuto?.fattuali || {}, "story").length;

const arrotonda = (n) => Math.round(n * 1000) / 1000;

/**
 * Quando entra ciascun gruppo, e quanto dura il video.
 *
 * Regola dei campi vuoti: un gruppo assente **non lascia pausa**. Il successivo
 * parte dove sarebbe partito l'assente, perché il passo è del gruppo che c'è.
 * Non si aggiungono testi e non si allunga il video: con meno gruppi dura meno.
 *
 * La durata è `fine dell'ultima entrata + tenuta finale`, tagliata a 15 s e
 * riportata a un **multiplo esatto di fotogramma**: nessuna frazione in coda.
 *
 * @param {string[]} presenti
 * @param {{celle?: number}} [opzioni]
 */
export function costruisciTimeline(presenti, { celle = 2 } = {}) {
  const insieme = new Set(presenti);
  if (!insieme.has("titolo")) throw new Error("Il titolo è obbligatorio: senza non c'è Story.");
  const voci = [];
  let t = INIZIO;
  for (const g of GRUPPI) {
    if (!insieme.has(g.id)) continue;
    // Il gruppo dati finisce quando entra l'ultima cella, non il filetto.
    const coda = g.id === "dati" ? g.ritardoCelle + Math.max(0, celle - 1) * g.scaglione : 0;
    voci.push({ ...g, inizio: arrotonda(t), fine: arrotonda(t + coda + g.entrata) });
    t += g.passo;
  }
  const ultimaFine = Math.max(...voci.map((v) => v.fine));
  const fotogrammi = Math.floor(Math.min(DURATA_MASSIMA, ultimaFine + TENUTA_FINALE) * FPS + 1e-9);
  return { voci, celle, durata: arrotonda(fotogrammi / FPS), fotogrammi };
}

/** Quando entra la cella i-esima del gruppo dati. */
export const inizioCella = (voce, i) => arrotonda(voce.inizio + voce.ritardoCelle + i * voce.scaglione);

/** Quanto è avanzata un'entrata al tempo `t`, in 0…1. */
export const progresso = (t, inizio, entrata) =>
  entrata <= 0 ? (t >= inizio ? 1 : 0) : Math.min(1, Math.max(0, (t - inizio) / entrata));

/**
 * Il moltiplicatore dello zoom della fotografia al tempo `t`.
 *
 * Vale 1 a t=0 — il primo fotogramma ha la **stessa** inquadratura della Story
 * statica — e `1 + DERIVA_FOTO` alla fine, con tangente nulla ai due estremi: la
 * foto non parte e non si ferma di scatto.
 */
export function derivaFoto(t, durata) {
  const p = Math.min(1, Math.max(0, t / durata));
  return 1 + DERIVA_FOTO * (0.5 - 0.5 * Math.cos(Math.PI * p));
}

/**
 * **Lo stato al tempo `t`**: ciò che anteprima ed export disegnano.
 *
 * Dato lo stesso contenuto e lo stesso istante restituisce sempre lo stesso
 * valore — è una funzione pura — e chi disegna non ha altro da decidere.
 *
 * @param {ReturnType<typeof costruisciTimeline>} timeline
 * @param {number} t  secondi
 * @returns {{
 *   t: number,
 *   derivaFoto: number,
 *   gruppi: Record<string, {alfa: number, dy: number}>,
 *   dati: null | {filo: number, celle: Array<{alfa: number, dy: number}>},
 * }}
 */
export function statoAlTempo(timeline, t) {
  const gruppi = {};
  let dati = null;
  for (const v of timeline.voci) {
    if (v.id === "dati") {
      dati = {
        filo: rivela(progresso(t, v.inizio, v.entrata)),
        celle: Array.from({ length: timeline.celle }, (_, i) => {
          const e = rivela(progresso(t, inizioCella(v, i), v.entrata));
          return { alfa: e, dy: (1 - e) * v.salita };
        }),
      };
      continue;
    }
    const e = rivela(progresso(t, v.inizio, v.entrata));
    gruppi[v.id] = { alfa: e, dy: (1 - e) * v.salita };
  }
  return { t, derivaFoto: derivaFoto(t, timeline.durata), gruppi, dati };
}

/** L'istante del fotogramma `i`: **deterministico**, mai letto da un orologio. */
export const istanteDelFotogramma = (i) => i / FPS;

/**
 * Controlli di coerenza di una timeline, pensati come prove del contratto.
 *
 * - nessun gruppo vuoto: ogni gruppo presente ha una voce;
 * - nessuna pausa vuota: l'inizio di ogni gruppo è l'inizio del precedente più
 *   il suo passo — non c'è tempo «riservato» a un gruppo assente;
 * - la durata è la fine dell'ultima entrata più la tenuta, entro il tetto.
 *
 * @returns {string[]} gli errori, vuoto se la timeline è coerente
 */
export function verificaTimeline(timeline, presenti) {
  const errori = [];
  const attesi = GRUPPI.filter((g) => presenti.includes(g.id));
  if (timeline.voci.length !== attesi.length) errori.push("voci diverse dai gruppi presenti");
  for (let i = 1; i < timeline.voci.length; i += 1) {
    const prima = timeline.voci[i - 1];
    const atteso = arrotonda(prima.inizio + prima.passo);
    if (Math.abs(timeline.voci[i].inizio - atteso) > 1e-9) {
      errori.push(`pausa vuota prima di ${timeline.voci[i].id}: inizia a ${timeline.voci[i].inizio}, atteso ${atteso}`);
    }
  }
  const fine = Math.max(...timeline.voci.map((v) => v.fine));
  if (Math.abs(timeline.durata - Math.min(DURATA_MASSIMA, fine + TENUTA_FINALE)) > 1 / FPS) {
    errori.push("durata incoerente con fine dell'ultima entrata + tenuta");
  }
  if (timeline.durata > DURATA_MASSIMA) errori.push("oltre il tetto di 15 secondi");
  return errori;
}
