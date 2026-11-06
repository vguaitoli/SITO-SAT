import { COLORI, FOTO } from "../../design/tokens";
import { GAP_COLONNE, GEOMETRIA, larghezzaColonna } from "../../design/tour";
import { areaUtile } from "../../design/formati";
import { ID_GRUPPI } from "../../design/tour-video";
import { geometriaCover } from "../../template/geometria-foto";

/**
 * La composizione di un fotogramma della Story video TOUR.
 *
 * **Una funzione sola.** L'anteprima animata la chiama a ogni giro del suo
 * orologio, l'esportazione a ogni fotogramma con un istante calcolato: dato lo
 * stesso `stato` (`statoAlTempo`) e le stesse `risorse`, disegna le stesse
 * cose, negli stessi posti, con la stessa opacità. Non esiste una variante «da
 * file». È ciò che rende vera la frase «quel che vedi è quel che esporti».
 *
 * ## Che cosa disegna, e in che ordine
 *
 * 1. il fondo;
 * 2. la fotografia **già trattata** — il look è nei pixel, qui non si applica
 *    nessun filtro, e si verifica che nessuno lo faccia —, inquadrata con
 *    `geometriaCover`, la stessa funzione che usa il renderer della Story, con
 *    lo zoom del ritaglio moltiplicato per la deriva;
 * 3. il velo, letto dai token (`FOTO.velo.medio`): una fonte sola;
 * 4. il telaio della rubrica (isoipse e filetti), fermo;
 * 5. i gruppi di testo, ognuno con la propria opacità e la propria salita.
 *
 * I testi non si ridisegnano: sono **livelli** già fotografati dal renderer vero
 * (`StoryVideoLivelli`), e qui si compongono. È per questo che il video ha la
 * stessa tipografia della Story statica.
 *
 * Nessun orologio, nessun `requestAnimationFrame`: chi chiama dice a che istante
 * si è, e la funzione risponde.
 */

/**
 * Legge un `linear-gradient(180deg, …)` come i token lo scrivono.
 *
 * Solo il verso verticale: è l'unico che il velo della Story usa, e un'altra
 * direzione disegnata come se fosse questa sarebbe un velo sbagliato che nessun
 * test vedrebbe.
 *
 * @param {string} css
 * @returns {Array<{posizione: number, colore: string}>}
 */
export function parsaVelo(css) {
  const m = /^linear-gradient\(\s*180deg\s*,(.*)\)\s*$/s.exec(String(css ?? "").trim());
  if (!m) throw new Error(`Velo non interpretabile (si aspetta un linear-gradient a 180deg): ${css}`);
  const fermate = [];
  const regola = /(rgba?\([^)]*\))\s+([0-9.]+)%/g;
  let r;
  while ((r = regola.exec(m[1])) !== null) {
    fermate.push({ posizione: Number(r[2]) / 100, colore: r[1].replace(/\s+/g, "") });
  }
  if (fermate.length < 2) throw new Error(`Velo con meno di due fermate: ${css}`);
  return fermate;
}

/** Il velo della Story, dai token. */
export const VELO_STORY = Object.freeze(parsaVelo(FOTO.velo.medio).map(Object.freeze));

/**
 * I rettangoli del blocco dati **sul livello**: il filetto e una colonna per
 * cella. Stanno qui perché sono derivati da `design/tour.js`, gli stessi numeri
 * con cui il renderer posiziona.
 */
export function rettangoliDati(quanteCelle) {
  const g = GEOMETRIA.story;
  const area = areaUtile("story");
  const colonna = larghezzaColonna("story", quanteCelle);
  return {
    filo: { x: area.x, y: g.righe.filo.y - 1, w: area.larghezza, h: 3 },
    celle: Array.from({ length: quanteCelle }, (_, i) => ({
      x: area.x + i * (colonna + GAP_COLONNE),
      y: g.righe.dati.y - 6,
      w: colonna,
      h: g.righe.dati.altezza + 14,
    })),
  };
}

/**
 * @typedef {object} Risorse
 * @property {number} larghezza  1080
 * @property {number} altezza    1920
 * @property {{immagine: CanvasImageSource, larghezza: number, altezza: number,
 *             ritaglio: {zoom?: number, x?: number, y?: number, specchiata?: boolean}}|null} foto
 *   `larghezza` e `altezza` sono quelle **intrinseche** della fotografia trattata
 *   — servono alla geometria — anche se `immagine` è una copia ridotta per la deriva.
 * @property {CanvasImageSource|null} telaio
 * @property {Record<string, {sorgente: CanvasImageSource, riquadro: {x: number, y: number, w: number, h: number}}>} livelli
 *   un livello per gruppo; `dati` porta il livello intero e i rettangoli si calcolano
 * @property {number} celle  quante celle dati
 */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {ReturnType<import("../../design/tour-video").statoAlTempo>} stato
 * @param {Risorse} risorse
 */
export function componiFotogramma(ctx, stato, risorse) {
  const { larghezza: W, altezza: H } = risorse;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = COLORI.fondo;
  ctx.fillRect(0, 0, W, H);

  /* ---- la fotografia: già trattata, nessun filtro ---- */
  if (risorse.foto) {
    const { immagine, larghezza, altezza, ritaglio = {} } = risorse.foto;
    const g = geometriaCover({
      intrinseca: { larghezza, altezza },
      contenitore: { larghezza: W, altezza: H },
      zoom: (ritaglio.zoom ?? 1) * stato.derivaFoto,
      x: ritaglio.x ?? 0.5,
      y: ritaglio.y ?? 0.5,
    });
    if (!g) throw new Error("Geometria della fotografia non calcolabile.");
    ctx.save();
    if (ritaglio.specchiata) {
      // Come `Foto`: lo specchio è attorno al centro del riquadro dell'immagine.
      const centro = g.sinistra + g.larghezza / 2;
      ctx.translate(centro, 0);
      ctx.scale(-1, 1);
      ctx.translate(-centro, 0);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(immagine, g.sinistra, g.alto, g.larghezza, g.altezza);
    ctx.restore();
  }

  /* ---- il velo, dai token ---- */
  const velo = ctx.createLinearGradient(0, 0, 0, H);
  for (const f of VELO_STORY) velo.addColorStop(f.posizione, f.colore);
  ctx.fillStyle = velo;
  ctx.fillRect(0, 0, W, H);

  /* ---- il telaio, fermo ---- */
  ctx.globalAlpha = 1;
  if (risorse.telaio) ctx.drawImage(risorse.telaio, 0, 0);

  /* ---- i gruppi, nell'ordine di entrata ---- */
  for (const id of ID_GRUPPI) {
    if (id === "dati") {
      if (stato.dati && risorse.livelli.dati) componiDati(ctx, stato.dati, risorse);
      continue;
    }
    const s = stato.gruppi[id];
    const livello = risorse.livelli[id];
    if (!s || !livello || s.alfa <= 0) continue;
    copia(ctx, livello.sorgente, livello.riquadro, s.dy, s.alfa);
  }
  ctx.globalAlpha = 1;
}

function componiDati(ctx, dati, risorse) {
  const sorgente = risorse.livelli.dati.sorgente;
  const rett = rettangoliDati(risorse.celle);
  // Il filetto si traccia da sinistra, senza spostarsi.
  if (dati.filo > 0) {
    const f = rett.filo;
    ctx.globalAlpha = 1;
    ctx.drawImage(sorgente, f.x, f.y, f.w, f.h, f.x, f.y, f.w * dati.filo, f.h);
  }
  dati.celle.forEach((c, i) => {
    const r = rett.celle[i];
    if (!r || c.alfa <= 0) return;
    copia(ctx, sorgente, r, c.dy, c.alfa);
  });
}

/** Copia un riquadro di un livello nello stesso punto, spostato in verticale. */
function copia(ctx, sorgente, r, dy, alfa) {
  ctx.globalAlpha = alfa;
  ctx.drawImage(sorgente, r.x, r.y, r.w, r.h, r.x, r.y + dy, r.w, r.h);
}
