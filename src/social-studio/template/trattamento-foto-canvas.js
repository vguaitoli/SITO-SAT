import { useEffect, useState } from "react";
import { trattaRGBA } from "../design/trattamento-foto";

/**
 * Porta una fotografia dentro il trattamento e ne restituisce una **già
 * trattata**, come immagine ordinaria.
 *
 * Il calcolo dei pixel è `design/trattamento-foto.js`; qui c'è solo il tragitto
 * — decodifica, canvas, ricodifica — e la memoria dei risultati. Chi riceve
 * l'immagine non applica nessun filtro: è già nei pixel. Vedi il modulo
 * puro per il perché.
 *
 * ## Dimensioni invariate
 *
 * L'immagine trattata ha **le stesse dimensioni** del file di partenza. Il
 * pre-flight giudica la risoluzione sulle dimensioni della fotografia che il
 * template disegna, e ridurle qui falserebbe quel giudizio. Solo oltre
 * `MASSIMO_PIXEL` — 25 megapixel, più di quanto una tela da 1080×1920 possa
 * mai mostrare — si riduce, per non allocare centinaia di megabyte in un
 * buffer: la soglia è dichiarata e il rapporto fra i lati si conserva.
 *
 * ## JPEG, e perché
 *
 * Il risultato esce come JPEG a qualità 0,95. Un PNG a piena risoluzione di una
 * fotografia da 12 megapixel pesa decine di megabyte e richiede un secondo di
 * codifica; il file di partenza è quasi sempre già un JPEG, e una ricodifica a
 * 0,95 su una tela che lo mostra ridotto non è distinguibile. Lo stesso file
 * trattato serve ai tre usi — anteprima, PNG e video — quindi la perdita, se
 * c'è, è identica per tutti e non può creare una divergenza.
 *
 * ## Il punto di sostituzione
 *
 * `impostaMotoreTrattamento` esiste per le prove: in jsdom non c'è un canvas
 * vero, e simularne uno intero per ogni test del renderer sarebbe un modo di
 * non provare niente. Le prove installano un motore finto; in produzione nessuno
 * lo chiama.
 */

/** Oltre questa area la fotografia si riduce prima di essere trattata. */
export const MASSIMO_PIXEL = 25_000_000;
export const QUALITA_JPEG = 0.95;
/** Quante fotografie trattate si tengono in memoria. Cover e Story ne usano due. */
const MASSIMO_IN_MEMORIA = 8;

/**
 * @typedef {object} EsitoTrattamento
 * @property {string} url  l'immagine trattata
 * @property {number} larghezza
 * @property {number} altezza
 * @property {() => void} rilascia
 */

function carica(sorgente) {
  return new Promise((risolvi, rifiuta) => {
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) rifiuta(new Error("fotografia-senza-dimensioni"));
      else risolvi(img);
    };
    img.onerror = () => rifiuta(new Error("fotografia-non-caricata"));
    img.src = sorgente;
  });
}

/** Il motore vero: canvas del browser. */
async function motoreCanvas(sorgente) {
  const img = await carica(sorgente);
  let larghezza = img.naturalWidth;
  let altezza = img.naturalHeight;
  const area = larghezza * altezza;
  if (area > MASSIMO_PIXEL) {
    const k = Math.sqrt(MASSIMO_PIXEL / area);
    larghezza = Math.max(1, Math.floor(larghezza * k));
    altezza = Math.max(1, Math.floor(altezza * k));
  }

  const canvas = document.createElement("canvas");
  canvas.width = larghezza;
  canvas.height = altezza;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas-non-disponibile");
  try {
    ctx.drawImage(img, 0, 0, larghezza, altezza);
    const pixel = ctx.getImageData(0, 0, larghezza, altezza);
    trattaRGBA(pixel.data);
    ctx.putImageData(pixel, 0, 0);
    const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", QUALITA_JPEG));
    if (!blob) throw new Error("codifica-non-riuscita");
    const url = URL.createObjectURL(blob);
    return { url, larghezza, altezza, rilascia: () => URL.revokeObjectURL(url) };
  } finally {
    // Un buffer da decine di megabyte non deve aspettare il garbage collector.
    canvas.width = 0;
    canvas.height = 0;
  }
}

let motore = motoreCanvas;

/** Sostituisce il motore (solo prove). Senza argomento ripristina quello vero. */
export function impostaMotoreTrattamento(fn) {
  motore = fn || motoreCanvas;
  dimenticaTrattamenti();
}

/** sorgente → promessa del trattamento; l'ordine di inserimento fa da LRU. */
const inCorso = new Map();
/** sorgente → esito già risolto, leggibile in modo sincrono. */
const risolti = new Map();

/** Dimentica tutto e rilascia le immagini trattate. */
export function dimenticaTrattamenti() {
  for (const esito of risolti.values()) {
    try {
      esito.rilascia?.();
    } catch {
      /* rilasciare è un compito di pulizia: non deve mai far fallire chi pulisce */
    }
  }
  risolti.clear();
  inCorso.clear();
}

function fattiSpazio() {
  while (inCorso.size > MASSIMO_IN_MEMORIA) {
    const piuVecchia = inCorso.keys().next().value;
    inCorso.delete(piuVecchia);
    const esito = risolti.get(piuVecchia);
    risolti.delete(piuVecchia);
    try {
      esito?.rilascia?.();
    } catch {
      /* vedi sopra */
    }
  }
}

/**
 * La fotografia trattata, per sorgente.
 *
 * Più copie dello stesso template — anteprima visibile, copia da fotografare,
 * livelli del video — chiedono la **stessa** sorgente: lavorano sullo stesso
 * risultato, calcolato una volta. Un fallimento non si ricorda: il tentativo
 * successivo riparte da zero.
 *
 * @param {string} sorgente
 * @returns {Promise<EsitoTrattamento>}
 */
export function trattaImmagine(sorgente) {
  if (inCorso.has(sorgente)) {
    // Rimessa in coda: è stata usata adesso.
    const p = inCorso.get(sorgente);
    inCorso.delete(sorgente);
    inCorso.set(sorgente, p);
    return p;
  }
  const promessa = Promise.resolve()
    .then(() => motore(sorgente))
    .then(
      (esito) => {
        if (inCorso.get(sorgente) === promessa) risolti.set(sorgente, esito);
        else esito.rilascia?.();
        return esito;
      },
      (errore) => {
        if (inCorso.get(sorgente) === promessa) inCorso.delete(sorgente);
        throw errore;
      },
    );
  inCorso.set(sorgente, promessa);
  fattiSpazio();
  return promessa;
}

/** L'esito già calcolato, se c'è: permette al primo render di non lampeggiare. */
export const trattamentoGiaPronto = (sorgente) => risolti.get(sorgente) || null;

/**
 * Lo stato del trattamento di una sorgente, per un componente.
 *
 * `in-corso` finché non arriva una risposta **di questa sorgente**: l'esito di
 * una fotografia sostituita nel frattempo non può mostrarsi su quella nuova.
 *
 * @param {string|null|undefined} sorgente
 * @returns {{stato: "nessuna"|"in-corso"|"pronta"|"fallita", url?: string, larghezza?: number, altezza?: number, errore?: string}}
 */
export function useFotoTrattata(sorgente) {
  const [esito, setEsito] = useState(null);

  useEffect(() => {
    if (!sorgente) return undefined;
    let vivo = true;
    trattaImmagine(sorgente).then(
      (r) => {
        if (vivo) setEsito({ sorgente, stato: "pronta", url: r.url, larghezza: r.larghezza, altezza: r.altezza });
      },
      (e) => {
        if (vivo) setEsito({ sorgente, stato: "fallita", errore: String(e?.message || e) });
      },
    );
    return () => {
      vivo = false;
    };
  }, [sorgente]);

  if (!sorgente) return { stato: "nessuna" };
  if (esito && esito.sorgente === sorgente) return esito;
  const subito = trattamentoGiaPronto(sorgente);
  if (subito) {
    return { sorgente, stato: "pronta", url: subito.url, larghezza: subito.larghezza, altezza: subito.altezza };
  }
  return { sorgente, stato: "in-corso" };
}
