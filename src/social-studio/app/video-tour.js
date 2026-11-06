import { nomeBase } from "../motori/export/cattura";
import { RIPIEGO_NOME_TOUR, titoloPerNomeTour } from "./pacchetto-tour";

/**
 * Nomi e parole della Story video TOUR.
 *
 * Il file si chiama come il titolo della bozza, normalizzato come negli altri
 * export TOUR, con un suffisso che lo distingue dalla Story PNG e dal
 * pacchetto: `barbagia-trail-story-video.mp4`. Non entra nello ZIP — quel
 * pacchetto conserva il suo contratto, Post PNG + Story PNG + caption — e non
 * sovrascrive niente.
 */

export const SUFFISSO_VIDEO_TOUR = "-story-video.mp4";

/** Il nome del file MP4 per una bozza. */
export const nomeFileVideoTour = (contenuto) =>
  `${nomeBase(titoloPerNomeTour(contenuto), RIPIEGO_NOME_TOUR)}${SUFFISSO_VIDEO_TOUR}`;

/** Che cosa sta facendo l'export, in italiano. */
export const DESCRIZIONE_FASE_VIDEO = Object.freeze({
  analisi: "Preparazione dei livelli e controlli…",
  cattura: "Cattura dei livelli a misura reale…",
  codifica: "Codifica del video",
  finalizzazione: "Costruzione del file MP4…",
});

const DETTAGLIO = (e) => String(e?.message || e || "motivo sconosciuto").replace(/\.$/, "");

/**
 * Un errore dell'export, detto a chi lavora.
 *
 * Ogni messaggio dice **che cosa non è riuscito**, **che cosa resta a posto**
 * (la bozza, la Story PNG, il resto dello Studio) e, quando si può, che cosa
 * fare. Nessun codice interno, nessuna traccia dello stack.
 */
export function descriviErroreVideo(errore) {
  const fase = errore?.fase;
  const resto = " La bozza non è stata toccata e puoi riprovare.";
  switch (fase) {
    case "capacita":
      return `Questo browser non può produrre il video MP4: ${DETTAGLIO(errore)}. La Story PNG, il Post e il pacchetto restano disponibili.`;
    case "canvas":
      return "Il browser non permette di disegnare il video (canvas 2D non disponibile). La Story PNG, il Post e il pacchetto restano disponibili.";
    case "composizione":
      return `Un fotogramma del video non si è potuto comporre: ${DETTAGLIO(errore)}.${resto}`;
    case "codifica":
      return `La codifica del video non è riuscita: ${DETTAGLIO(errore)}.${resto}`;
    case "contenitore":
      return `Il file MP4 non si è potuto costruire: ${DETTAGLIO(errore)}.${resto}`;
    case "preparazione":
      return `Non è stato possibile preparare i livelli del video: ${DETTAGLIO(errore)}.${resto}`;
    default:
      return `L'esportazione del video non è riuscita: ${DETTAGLIO(errore)}.${resto}`;
  }
}

/** Dimensione leggibile di un file. */
export function dimensioneLeggibile(byte) {
  if (!Number.isFinite(byte) || byte < 0) return "—";
  if (byte < 1024 * 1024) return `${Math.max(1, Math.round(byte / 1024))} kB`;
  return `${(byte / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/**
 * La chiave di una richiesta: ciò che la distingue da un'altra.
 *
 * Contenuto (fatti, editoriale, media) e sorgenti delle fotografie: è ciò che
 * finisce nel video. La sezione confronta la chiave di un esito con quella della
 * bozza attuale per dire se il file, o l'anteprima, sono rimasti indietro.
 */
export const chiaveRichiesta = (contenuto, sorgenti) =>
  JSON.stringify([contenuto?.fattuali, contenuto?.editoriale, contenuto?.media, sorgenti]);

/**
 * La fotografia della richiesta: una **copia** di contenuto e sorgenti.
 *
 * È una copia, non un riferimento, perché la politica è «ciò che si esporta è
 * ciò che c'era al clic»: né un nuovo oggetto della bozza né una modifica sul
 * posto del vecchio devono poterla cambiare a metà corsa. Il contenuto è un dato
 * puro; se non si riesce a copiarlo l'errore è esplicito, non un ripiego sul
 * riferimento condiviso.
 */
export function fotografiaRichiesta(contenuto, sorgenti) {
  let copiaContenuto;
  try {
    copiaContenuto = typeof structuredClone === "function" ? structuredClone(contenuto) : JSON.parse(JSON.stringify(contenuto));
  } catch (errore) {
    const e = new Error(`la bozza non si può fotografare (${errore?.message || errore})`);
    throw e;
  }
  const copiaSorgenti = { ...(sorgenti || {}) };
  return { contenuto: copiaContenuto, sorgenti: copiaSorgenti, chiave: chiaveRichiesta(copiaContenuto, copiaSorgenti) };
}
