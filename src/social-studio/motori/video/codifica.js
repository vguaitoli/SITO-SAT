import { FPS, istanteDelFotogramma, statoAlTempo } from "../../design/tour-video";
import { creaMuxerMp4 } from "./mp4";

/**
 * La codifica della Story video: da una timeline a un MP4.
 *
 * Usa `VideoEncoder` (WebCodecs), cioè la codifica H.264 **del browser**, e il
 * muxer interno (`mp4.js`). Niente servizio, niente chiave, niente dipendenza:
 * il frontend produce il file.
 *
 * ## Il tempo è un numero, non un orologio
 *
 * Il ciclo non legge `requestAnimationFrame`, non legge `performance.now()` per
 * decidere cosa disegnare e non guarda se la scheda è visibile. Il fotogramma
 * `i` si disegna all'istante `i / 30` — `istanteDelFotogramma`, in
 * `design/tour-video.js` — e porta il timestamp `round(i · 10⁶ / 30)`. Lo stesso
 * contenuto produce gli stessi fotogrammi con gli stessi timestamp, in una
 * scheda in primo piano come in una nascosta.
 *
 * Per lasciare respirare l'interfaccia — il pulsante «Annulla» deve poter
 * essere premuto — il ciclo cede il controllo ogni pochi fotogrammi con un
 * `MessageChannel`, che a differenza di `setTimeout` e `requestAnimationFrame`
 * non viene rallentato nelle schede in secondo piano.
 *
 * ## Annullare, in ogni fase
 *
 * Il segnale si guarda **prima di ogni fotogramma**, dopo `flush` e prima di
 * costruire il file. Un annullamento restituisce `{ esito: "annullato" }` e non
 * produce nessun byte: chi chiama non ha niente da scaricare per errore.
 *
 * ## Pulire sempre
 *
 * Qualunque sia l'uscita — successo, annullamento, errore — si chiude il
 * codificatore, si chiude ogni `VideoFrame` (anche quello su cui `encode` ha
 * sollevato) e si azzera il canvas. Un `VideoFrame` non chiuso trattiene
 * memoria della GPU finché la pagina vive: è il tipo di perdita che un export
 * ripetuto trasforma in un blocco del browser.
 */

export const CODEC_H264 = "avc1.640028"; // High, livello 4.0: arriva a 1080×1920 a 30 fps
export const BITRATE = 6_500_000;
/** Un fotogramma chiave al secondo e mezzo: abbastanza per cercare nel file. */
export const INTERVALLO_CHIAVE = 60;
/** Quanti fotogrammi possono aspettare nel codificatore prima di fermarsi ad attendere. */
const CODA_MASSIMA = 6;
/** Ogni quanti fotogrammi si cede il controllo all'interfaccia. */
const CEDI_OGNI = 4;

/** Un errore con la fase in cui è nato, per poterlo dire in italiano. */
export class ErroreVideo extends Error {
  constructor(fase, messaggio, causa) {
    super(messaggio);
    this.name = "ErroreVideo";
    /** @type {"capacita"|"canvas"|"composizione"|"codifica"|"contenitore"} */
    this.fase = fase;
    this.causa = causa;
  }
}

/** Cede il controllo senza dipendere dall'orologio della scheda. */
export function cediIlControllo() {
  if (typeof MessageChannel === "function") {
    return new Promise((risolvi) => {
      const canale = new MessageChannel();
      canale.port1.onmessage = () => {
        canale.port1.close();
        risolvi();
      };
      canale.port2.postMessage(null);
    });
  }
  return new Promise((risolvi) => setTimeout(risolvi, 0));
}

function configurazione({ larghezza, altezza, accelerazione }) {
  return {
    codec: CODEC_H264,
    width: larghezza,
    height: altezza,
    bitrate: BITRATE,
    framerate: FPS,
    hardwareAcceleration: accelerazione,
    // Nessun B-frame: i timestamp restano nell'ordine in cui li legge il muxer.
    latencyMode: "quality",
    avc: { format: "avc" },
  };
}

/**
 * Il browser sa codificare un MP4 H.264 1080×1920 a 30 fps?
 *
 * Si **chiede** al browser con `isConfigSupported`, non si deduce dal nome o
 * dalla versione. Una risposta negativa, un'eccezione o l'assenza delle API
 * valgono tutte «no», con il motivo: la verifica sta davanti al pulsante e
 * davanti alla codifica, e un «forse» non apre niente.
 *
 * @param {object} [opzioni]
 * @returns {Promise<{supportato: boolean, motivo?: string, configurazione?: object}>}
 */
export async function capacitaCodifica({
  larghezza = 1080,
  altezza = 1920,
  VideoEncoderClasse = globalThis.VideoEncoder,
  VideoFrameClasse = globalThis.VideoFrame,
} = {}) {
  if (typeof VideoEncoderClasse !== "function" || typeof VideoFrameClasse !== "function") {
    return {
      supportato: false,
      motivo: "questo browser non ha WebCodecs (VideoEncoder/VideoFrame)",
    };
  }
  for (const accelerazione of ["prefer-hardware", "no-preference"]) {
    const configurazioneCandidata = configurazione({ larghezza, altezza, accelerazione });
    try {
      const r = await VideoEncoderClasse.isConfigSupported(configurazioneCandidata);
      if (r?.supported) return { supportato: true, configurazione: configurazioneCandidata };
    } catch (errore) {
      return { supportato: false, motivo: `la verifica della codifica H.264 è fallita (${errore?.message || errore})` };
    }
  }
  return {
    supportato: false,
    motivo: `il browser non codifica H.264 ${larghezza}×${altezza} a ${FPS} fps`,
  };
}

const canvasDelBrowser = (larghezza, altezza) => {
  const canvas = document.createElement("canvas");
  canvas.width = larghezza;
  canvas.height = altezza;
  const ctx = canvas.getContext("2d", { alpha: false });
  return ctx ? { canvas, ctx } : null;
};

/**
 * @typedef {object} Esito
 * @property {"fatto"|"annullato"} esito
 * @property {Uint8Array} [byte]  il file MP4, solo se `fatto`
 * @property {number} [fotogrammi]
 */

/**
 * @param {object} p
 * @param {ReturnType<typeof import("../../design/tour-video").costruisciTimeline>} p.timeline
 * @param {(ctx: CanvasRenderingContext2D, stato: object) => void} p.componi
 *   disegna un fotogramma: è `componiFotogramma` con le risorse già legate
 * @param {{annullato: boolean}} p.segnale  letto prima di ogni fotogramma
 * @param {(a: {fase: string, fatti: number, totale: number}) => void} [p.onAvanzamento]
 * @param {{configurazione: object}} p.capacita  l'esito di `capacitaCodifica`
 * @param {object} [p.deps]  punti di sostituzione per le prove
 * @returns {Promise<Esito>}
 */
export async function codificaVideo({ timeline, componi, segnale, onAvanzamento, capacita, deps = {} }) {
  const VideoEncoderClasse = deps.VideoEncoder ?? globalThis.VideoEncoder;
  const VideoFrameClasse = deps.VideoFrame ?? globalThis.VideoFrame;
  const creaCanvas = deps.creaCanvas ?? canvasDelBrowser;
  const cedi = deps.cedi ?? cediIlControllo;

  if (!capacita?.supportato || !capacita.configurazione) {
    throw new ErroreVideo("capacita", capacita?.motivo || "la codifica H.264 non è stata verificata");
  }
  const { width: W, height: H } = capacita.configurazione;
  const totale = timeline.fotogrammi;
  const annullato = () => Boolean(segnale?.annullato);

  let tela = null;
  let encoder = null;
  let erroreEncoder = null;
  let ultimoFotogramma = null;
  /** @type {Array<{dati: Uint8Array, istanteUs: number, chiave: boolean}>} */
  let campioni = [];
  let avcC = null;
  let colore;

  try {
    tela = creaCanvas(W, H);
    if (!tela) throw new ErroreVideo("canvas", "il canvas 2D non è disponibile in questo browser");

    encoder = new VideoEncoderClasse({
      output: (chunk, meta) => {
        const dati = new Uint8Array(chunk.byteLength);
        chunk.copyTo(dati);
        campioni.push({ dati, istanteUs: chunk.timestamp, chiave: chunk.type === "key" });
        const d = meta?.decoderConfig;
        if (d?.description && !avcC) {
          // Si copia: il buffer del codificatore non è nostro e può essere riusato.
          const desc = d.description;
          avcC =
            desc instanceof ArrayBuffer
              ? new Uint8Array(desc.slice(0))
              : new Uint8Array(desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength));
        }
        if (d?.colorSpace && !colore) {
          const c = d.colorSpace;
          const primarie = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9 }[c.primaries];
          const trasf = { bt709: 1, smpte170m: 6, iec61966_2_1: 13, srgb: 13 }[c.transfer];
          const matr = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, bt2020_ncl: 9 }[c.matrix];
          if (primarie && trasf && matr !== undefined) {
            colore = { primarie, trasferimento: trasf, matrice: matr, pienaGamma: Boolean(c.fullRange) };
          }
        }
      },
      error: (e) => {
        erroreEncoder = e;
      },
    });
    encoder.configure(capacita.configurazione);

    /** Se il codificatore ha segnalato un guasto, si smette: continuare è inutile. */
    const controllaEncoder = () => {
      if (erroreEncoder) {
        throw new ErroreVideo("codifica", `il codificatore H.264 si è fermato: ${erroreEncoder.message || erroreEncoder}`, erroreEncoder);
      }
    };

    onAvanzamento?.({ fase: "codifica", fatti: 0, totale });

    for (let i = 0; i < totale; i += 1) {
      if (annullato()) return { esito: "annullato" };
      controllaEncoder();

      const stato = statoAlTempo(timeline, istanteDelFotogramma(i));
      try {
        componi(tela.ctx, stato);
      } catch (errore) {
        throw new ErroreVideo("composizione", `il fotogramma ${i + 1} non si è potuto comporre: ${errore?.message || errore}`, errore);
      }

      ultimoFotogramma = new VideoFrameClasse(tela.canvas, {
        timestamp: Math.round((i * 1e6) / FPS),
        duration: Math.round(1e6 / FPS),
      });
      try {
        encoder.encode(ultimoFotogramma, { keyFrame: i % INTERVALLO_CHIAVE === 0 });
      } catch (errore) {
        throw new ErroreVideo("codifica", `la codifica del fotogramma ${i + 1} non è riuscita: ${errore?.message || errore}`, errore);
      } finally {
        // Sempre: anche se `encode` ha sollevato, il fotogramma non resta aperto.
        ultimoFotogramma.close();
        ultimoFotogramma = null;
      }

      onAvanzamento?.({ fase: "codifica", fatti: i + 1, totale });

      // Il codificatore ha una coda: si aspetta che si svuoti, non si accumula.
      while (encoder.encodeQueueSize > CODA_MASSIMA) {
        if (annullato()) return { esito: "annullato" };
        controllaEncoder();
        await cedi();
      }
      if ((i + 1) % CEDI_OGNI === 0) await cedi();
    }

    if (annullato()) return { esito: "annullato" };
    onAvanzamento?.({ fase: "finalizzazione", fatti: totale, totale });
    try {
      await encoder.flush();
    } catch (errore) {
      throw new ErroreVideo("codifica", `il codificatore non ha chiuso il flusso: ${errore?.message || errore}`, errore);
    }
    controllaEncoder();
    if (annullato()) return { esito: "annullato" };

    if (campioni.length === 0) throw new ErroreVideo("codifica", "il codificatore non ha prodotto nessun fotogramma");
    if (campioni.length !== totale) {
      throw new ErroreVideo("codifica", `il codificatore ha prodotto ${campioni.length} fotogrammi su ${totale}`);
    }

    let byte;
    try {
      const muxer = creaMuxerMp4({ larghezza: W, altezza: H, fps: FPS, avcC, colore });
      for (const c of campioni) muxer.aggiungiCampione(c);
      byte = muxer.finalizza();
    } catch (errore) {
      throw new ErroreVideo("contenitore", `il file MP4 non si è potuto costruire: ${errore?.message || errore}`, errore);
    }
    if (annullato()) return { esito: "annullato" };
    return { esito: "fatto", byte, fotogrammi: totale };
  } finally {
    // Qualunque sia l'uscita, niente resta aperto.
    try {
      ultimoFotogramma?.close();
    } catch {
      /* già chiuso */
    }
    try {
      if (encoder && encoder.state !== "closed") encoder.close();
    } catch {
      /* un close su un codificatore già guasto può sollevare: non deve coprire l'errore vero */
    }
    if (tela?.canvas) {
      tela.canvas.width = 0;
      tela.canvas.height = 0;
    }
    campioni = [];
    avcC = null;
  }
}
