import React, { useEffect } from "react";
import Telaio from "../../Telaio";
import Foto from "../../Foto";
import { FOTO } from "../../../design/tokens";
import { CATEGORIA, GEOMETRIA, datiVisibili, fotoDellaStory } from "../../../design/tour";
import { useFotoTrattata } from "../../trattamento-foto-canvas";
import {
  AmbitoProblemi,
  useChiaveProblema,
  useSegnalaMisura,
  useSegnalazione,
} from "../../primitivi";
import {
  ClaimTour,
  CtaTour,
  DatiTour,
  GuidaSticker,
  IntestazioneTour,
  KickerTour,
  MarchioTour,
  TitoloTour,
} from "./parti";

/**
 * La Story TOUR — 1080×1920, variante `standard`.
 *
 * **Non è il Post allungato.** La fotografia tiene 645 px liberi contro 378, i
 * dati scendono da tre a due, il titolo da tre righe a due, e tutto è ancorato
 * sopra il marchio, che a sua volta sta sopra la fascia del Link Sticker: il
 * fondo tela qui non è un riferimento, perché gli ultimi 340 px appartengono
 * all'interfaccia di Instagram.
 *
 * Il ripiego sulla cover è **osservabile** — `data-foto-ripiego` sul nodo — e
 * non nascosto: l'inquadratura della cover è pensata per il 4:5 e qui finisce
 * su una tela 9:16. Resta un fatto, non un problema del registro: il pre-flight
 * TOUR ne farà un avviso quando esisterà.
 *
 * ## Il look della fotografia si applica **ai pixel**, una volta
 *
 * La Story non usa più il filtro CSS di `FOTO.filtro`. L'anteprima lo
 * applicava il browser e il PNG no — html2canvas non legge `filter` — e il video
 * avrebbe dovuto scegliere. Adesso la fotografia arriva trattata
 * (`trattamento-foto-canvas`, formula in `design/trattamento-foto`) e viene
 * disegnata **senza** filtro: anteprima, PNG e fotogramma del video mostrano gli
 * stessi pixel, e nessuno può trattarla due volte. Il Post e EVENTI restano
 * quelli di prima.
 *
 * Mentre il trattamento è in corso si disegna la sorgente originale con il
 * filtro CSS — l'anteprima non lampeggia — e si dichiara una **misura in
 * sospeso**: nessun PNG parte finché la fotografia trattata non è quella
 * disegnata. Se il trattamento fallisce resta un **errore**, perché il PNG e il
 * video uscirebbero senza il look che l'anteprima mostra.
 *
 * @param {object} props
 * @param {object} props.contenuto  la bozza TOUR convalidata
 * @param {string} [props.sorgenteStory]  URL già risolto dello slot Story
 * @param {string} [props.sorgenteCover]  URL già risolto della cover, per il ripiego
 * @param {object} [props.riferimento]  ref sul nodo che la cattura fotografa
 */
export default function StoryTour({ contenuto, sorgenteStory, sorgenteCover, riferimento }) {
  const foto = fotoDellaStory({ media: contenuto?.media, sorgenteStory, sorgenteCover });
  const trattata = useFotoTrattata(foto.sorgente);
  const segnalaMisura = useSegnalaMisura();
  const chiaveTrattamento = useChiaveProblema("foto-trattamento");

  useEffect(() => {
    if (trattata.stato !== "in-corso") return undefined;
    segnalaMisura(chiaveTrattamento, true);
    return () => segnalaMisura(chiaveTrattamento, false);
  }, [trattata.stato, segnalaMisura, chiaveTrattamento]);

  useSegnalazione(
    "foto-trattamento",
    trattata.stato === "fallita"
      ? {
          livello: "errore",
          messaggio:
            "Fotografia: il trattamento del look non è riuscito, quindi il PNG e il video non avrebbero l'aspetto dell'anteprima. Ricarica la fotografia o prova con un altro file.",
        }
      : null,
  );

  const pronta = trattata.stato === "pronta";
  const dati = datiVisibili(contenuto?.fattuali, "story");
  const titolo = contenuto?.editoriale?.titoloBreve || contenuto?.fattuali?.nome || "";

  return (
    <Telaio
      categoria={CATEGORIA}
      formato="story"
      riferimento={riferimento}
      conIntestazione={false}
      conLogo={false}
      sfondo={
        <Foto
          sorgente={pronta ? trattata.url : foto.sorgente}
          ritaglio={foto.ritaglio}
          velo={FOTO.velo.medio}
          // Trattata: il look è già nei pixel, e un secondo filtro lo raddoppierebbe.
          filtro={pronta ? "none" : FOTO.filtro}
          etichettaVuoto="Fotografia del tour"
          /*
           * Geometria esplicita: html2canvas non legge `object-fit` e nel solo
           * PNG la fotografia usciva deformata. Vedi `geometria-foto.js`.
           */
          dimensioni={GEOMETRIA.story.tela}
          chiave="foto"
        />
      }
    >
      <AmbitoProblemi nome="tour-story">
        {/*
          Un contenitore che copre la tela: le parti restano posizionate sulle
          stesse coordinate, e il ripiego diventa leggibile dal DOM senza che
          il template debba avvisare qualcuno durante il disegno.
        */}
        <div
          data-foto-ripiego={String(foto.ripiego)}
          style={{ position: "absolute", inset: 0 }}
        >
          <IntestazioneTour formato="story" />
          <KickerTour formato="story" tipologia={contenuto?.fattuali?.categoria} />
          <TitoloTour formato="story" testo={titolo} />
          <ClaimTour formato="story" testo={contenuto?.editoriale?.claim} />
          <DatiTour formato="story" dati={dati} />
          <CtaTour formato="story" testo={contenuto?.editoriale?.cta} />
          <MarchioTour formato="story" />
          <GuidaSticker />
        </div>
      </AmbitoProblemi>
    </Telaio>
  );
}
