import React from "react";
import Telaio from "../../Telaio";
import { CATEGORIA, GEOMETRIA, datiVisibili } from "../../../design/tour";
import { AmbitoProblemi } from "../../primitivi";
import {
  CtaTour,
  DatiTour,
  IntestazioneTour,
  MarchioTour,
  TitoloTour,
} from "./parti";
import { ClaimTourVideo, KickerTourVideo } from "./parti-video";

/**
 * I livelli della Story video: ogni gruppo di testo, **isolato** e
 * trasparente, alla misura piena della tela.
 *
 * Non è una grafica da guardare: è il materiale da cui il video si compone. Il
 * renderer vero disegna ciascun gruppo una volta, sui punti esatti di
 * `design/tour.js`, e `preparaRisorseVideo` ne fotografa un livello alla
 * volta. La composizione poi li muove — opacità e salita — senza ridisegnarli:
 * il video ha la tipografia della Story statica perché **è** la stessa.
 *
 * Gruppi e componenti:
 *
 * | livello       | componente                                  |
 * |---------------|---------------------------------------------|
 * | telaio        | `Telaio` del sistema, sfondo e fondo spenti |
 * | intestazione  | `IntestazioneTour` (come la Story)          |
 * | kicker        | `KickerTourVideo` (corpo maggiore)          |
 * | titolo        | `TitoloTour` (come la Story)                |
 * | claim         | `ClaimTourVideo` (corpo maggiore)           |
 * | dati          | `DatiTour` (come la Story)                  |
 * | cta           | `CtaTour` (come la Story)                   |
 * | marchio       | `MarchioTour` (come la Story)               |
 *
 * La fotografia e il velo **non** sono qui: li disegna la composizione, dalla
 * fotografia trattata e dai token.
 *
 * @param {object} props
 * @param {object} props.contenuto  la bozza TOUR convalidata
 * @param {number|null} props.corpoClaim  il corpo scelto per il claim, o `null`
 * @param {(id: string) => (el: Element|null) => void} props.riferimento
 *   registrar dei nodi, uno per livello
 */
export default function StoryVideoLivelli({ contenuto, corpoClaim, riferimento }) {
  const dati = datiVisibili(contenuto?.fattuali, "story");
  const titolo = contenuto?.editoriale?.titoloBreve || contenuto?.fattuali?.nome || "";
  const { larghezza, altezza } = GEOMETRIA.story.tela;

  const livello = (id, figlio) => (
    <div
      key={id}
      data-livello={id}
      ref={riferimento(id)}
      style={{ position: "absolute", left: 0, top: 0, width: larghezza, height: altezza }}
    >
      {figlio}
    </div>
  );

  return (
    <AmbitoProblemi nome="cattura">
      <div style={{ position: "relative", width: larghezza, height: altezza }}>
        {livello(
          "telaio",
          <Telaio
            categoria={CATEGORIA}
            formato="story"
            conIntestazione={false}
            conLogo={false}
            sfondo={null}
            /*
             * Il telaio disegna anche il fondo opaco della rubrica: per averne
             * soltanto isoipse e filetti si rende trasparente la radice. È una
             * proprietà del solo nodo montato qui, e non tocca il componente.
             */
            riferimento={(n) => {
              if (n) n.style.background = "transparent";
            }}
          />,
        )}
        {livello("intestazione", <IntestazioneTour formato="story" />)}
        {livello("kicker", <KickerTourVideo tipologia={contenuto?.fattuali?.categoria} />)}
        {livello("titolo", <TitoloTour formato="story" testo={titolo} />)}
        {livello("claim", <ClaimTourVideo testo={contenuto?.editoriale?.claim} corpo={corpoClaim} />)}
        {livello("dati", <DatiTour formato="story" dati={dati} />)}
        {livello("cta", <CtaTour formato="story" testo={contenuto?.editoriale?.cta} />)}
        {livello("marchio", <MarchioTour formato="story" />)}
      </div>
    </AmbitoProblemi>
  );
}
