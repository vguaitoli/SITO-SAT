import { useEffect } from "react";
import { FOTO } from "../../../design/tokens";
import { useFotoTrattata } from "../../trattamento-foto-canvas";
import { useChiaveProblema, useSegnalaMisura, useSegnalazione } from "../../primitivi";

/**
 * La fotografia di sfondo dei template TOUR, trattata **una volta, ai pixel**.
 *
 * Post e Story TOUR dichiarano lo stesso trattamento — `FOTO.filtro` — e lo
 * ricevono da qui: una sola implementazione, una sola decisione. L'anteprima lo
 * applicava come filtro CSS e il PNG no, perché html2canvas non legge `filter`:
 * due interpretazioni della stessa configurazione. Ora la fotografia arriva già
 * trattata (`trattamento-foto-canvas`, formula in `design/trattamento-foto`) e si
 * disegna **senza** filtro: anteprima, PNG e — per la Story — fotogramma del video
 * mostrano gli stessi pixel, e nessuno la tratta due volte.
 *
 * Mentre il trattamento è in corso si disegna la sorgente originale con il
 * filtro CSS — l'anteprima non lampeggia — e si dichiara una **misura in
 * sospeso**: nessun PNG parte finché la fotografia trattata non è quella
 * disegnata. Se il trattamento fallisce resta un **errore**, perché l'export
 * uscirebbe senza il look che l'anteprima mostra.
 *
 * EVENTI non passa da qui e non cambia.
 *
 * @param {string|null|undefined} sorgente  URL già risolto della fotografia
 * @param {string} messaggioErrore  che cosa dire se il trattamento non riesce (dipende dal formato)
 * @returns {{sorgente: string|null|undefined, filtro: string}}  ciò che si passa a `Foto`
 */
export function useSfondoTrattato(sorgente, messaggioErrore) {
  const trattata = useFotoTrattata(sorgente);
  const segnalaMisura = useSegnalaMisura();
  const chiaveTrattamento = useChiaveProblema("foto-trattamento");

  useEffect(() => {
    if (trattata.stato !== "in-corso") return undefined;
    segnalaMisura(chiaveTrattamento, true);
    return () => segnalaMisura(chiaveTrattamento, false);
  }, [trattata.stato, segnalaMisura, chiaveTrattamento]);

  useSegnalazione(
    "foto-trattamento",
    trattata.stato === "fallita" ? { livello: "errore", messaggio: messaggioErrore } : null,
  );

  const pronta = trattata.stato === "pronta";
  return {
    sorgente: pronta ? trattata.url : sorgente,
    // Trattata: il look è già nei pixel, e un secondo filtro lo raddoppierebbe.
    filtro: pronta ? "none" : FOTO.filtro,
  };
}

/** Il messaggio d'errore della Story: invariato, perché la sua copy non cambia. */
export const ERRORE_TRATTAMENTO_STORY =
  "Fotografia: il trattamento del look non è riuscito, quindi il PNG e il video non avrebbero l'aspetto dell'anteprima. Ricarica la fotografia o prova con un altro file.";

/** Il messaggio d'errore del Post: il Post non ha video. */
export const ERRORE_TRATTAMENTO_POST =
  "Fotografia: il trattamento del look non è riuscito, quindi il PNG non avrebbe l'aspetto dell'anteprima. Ricarica la fotografia o prova con un altro file.";
