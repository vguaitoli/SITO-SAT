import React from "react";
import { COLORI, FONT } from "../../../design/tokens";
import { GEOMETRIA, RITMO } from "../../../design/tour";
import { PARAMETRI_VIDEO, scegliCorpoClaim } from "../../../design/tour-video";
import { MicroEtichetta, useSegnalazione } from "../../primitivi";

/**
 * Kicker e claim **della Story video**.
 *
 * Sono i due testi che la verifica a scala di telefono ha trovato troppo
 * piccoli — 7,9 e 9,4 pt — e sono gli unici che il video adatta. Tutto il
 * resto della Story video usa i componenti veri di `parti.jsx`, perché è lì che
 * la tipografia approvata vive. Queste due parti stanno in un file a parte per
 * una ragione: **la Story PNG non le usa e non deve poterle usare**. Cambiare
 * il corpo del kicker nel file condiviso cambierebbe un'immagine approvata.
 *
 * Cosa cambia rispetto alla Story statica, e cosa no:
 *
 * - **corpo** — kicker 28 px (era 22), claim 34 px (era 26), se ci sta in una riga;
 * - **contrasto locale** — un'ombra morbida dietro il testo, che scurisce lo
 *   sfondo senza cambiare nessuna tinta;
 * - **colore** — il claim passa da `testoTenue` a `testo`, il kicker da
 *   `accento` ad `accentoChiaro`: due voci della palette che esistono già;
 * - **invariati** — palette, gerarchia, posizione, testo, famiglie tipografiche.
 */

/**
 * La larghezza di un testo a un dato corpo, misurata con i font veri.
 *
 * Un canvas di misura, non il DOM: serve solo una larghezza, e deve valere
 * anche mentre il testo non è ancora montato. Va chiamata **dopo** che i font
 * sono pronti, altrimenti misura un carattere di ripiego.
 */
export function misuraTestoCanvas(testo, px) {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return Infinity; // senza canvas non si sa: il claim non si disegna, non si indovina
  ctx.font = `${px}px ${FONT.testo}`;
  return ctx.measureText(testo).width;
}

/** Il corpo del claim per questa larghezza dell'area utile, o `null`. */
export const corpoClaimVideo = (testo, misura = misuraTestoCanvas) =>
  scegliCorpoClaim(testo, GEOMETRIA.story.area.larghezza, misura);

export function KickerTourVideo({ tipologia }) {
  if (!tipologia) return null;
  const g = GEOMETRIA.story;
  const r = g.righe.kicker;
  const px = PARAMETRI_VIDEO.kickerPx;
  return (
    <div
      data-parte="kicker-video"
      style={{
        position: "absolute",
        left: g.area.x,
        // La base resta dov'era nella Story statica: il corpo cresce verso l'alto.
        top: r.y + r.altezza - px,
        width: g.area.larghezza,
        height: px,
      }}
    >
      <MicroEtichetta
        colore={COLORI.accentoChiaro}
        style={{
          fontSize: px,
          letterSpacing: RITMO.kicker.spaziatura,
          lineHeight: `${px}px`,
          textShadow: PARAMETRI_VIDEO.ombraLocale,
        }}
      >
        TOUR / {String(tipologia).toUpperCase()}
      </MicroEtichetta>
    </div>
  );
}

/**
 * Il claim: o entra in una riga a un corpo ammesso, o non c'è — e se non c'è lo
 * dice, con lo stesso criterio della Story statica.
 *
 * @param {object} props
 * @param {string} props.testo
 * @param {number|null} props.corpo  il corpo scelto da `corpoClaimVideo`, o `null`
 */
export function ClaimTourVideo({ testo, corpo }) {
  const g = GEOMETRIA.story;
  const presente = typeof testo === "string" && testo.trim() !== "";

  useSegnalazione(
    "claim",
    presente && !corpo
      ? {
          livello: "avviso",
          messaggio: "Claim: omesso dal video perché non entra in una riga. Accorcialo per farlo comparire.",
        }
      : null,
  );

  if (!presente || !corpo) return null;
  return (
    <div
      data-parte="claim"
      data-corpo={corpo}
      style={{
        position: "absolute",
        left: g.area.x,
        top: g.righe.claim.y,
        width: g.area.larghezza,
        fontFamily: FONT.testo,
        fontSize: corpo,
        lineHeight: PARAMETRI_VIDEO.claimInterlinea,
        color: COLORI.testo,
        textShadow: PARAMETRI_VIDEO.ombraLocale,
      }}
    >
      {testo}
    </div>
  );
}
