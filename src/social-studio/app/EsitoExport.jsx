import React from "react";
import PannelloEsito from "./PannelloEsito";

/**
 * Collega l'esito di un'esportazione ai due gesti che può richiedere.
 *
 * Esiste per una ragione sola: **questo collegamento va verificato**. Quando
 * viveva dentro `EditorEvento` passava un unico callback ai tre rami del
 * pannello, e «Riprova» ripartiva con `ignoraAvvisi = true` — saltando in
 * silenzio avvisi che nessuno aveva accettato. Un difetto di due righe, in un
 * punto che nessun test poteva raggiungere senza montare l'editor intero.
 *
 * Le due azioni sono distinte e restano distinte:
 *
 * - **Riprova** ripete l'esportazione come la prima volta, **senza conferma**:
 *   il pre-flight rigira e, se ha trovato qualcosa di nuovo, si torna a
 *   chiedere.
 * - **Esporta comunque** è l'unico percorso che supera gli avvisi, e porta con
 *   sé l'**impronta** della verifica che è stata letta.
 *
 * Da 6.3N la seconda non è più un `true`. Un booleano autorizzava qualunque
 * avviso presente al secondo giro, anche uno nato dopo il clic: l'impronta vale
 * per quella verifica e basta, e se nel frattempo è cambiato il contenuto, la
 * fotografia, il ritaglio o l'insieme degli avvisi, il controllo la rifiuta.
 *
 * Il tipo viene ripassato **così com'è**. Prima si riduceva a «pacchetto» o
 * «vista», e con tre gesti TOUR — Post, Story, pacchetto — quella riduzione
 * avrebbe rimandato la Story sul percorso del Post.
 *
 * @param {object} props
 * @param {object|null} props.daConfermare
 * @param {(cosa: string, conferma: object|null) => void} props.chiedi
 * @param {() => void} props.onChiudi
 */
export default function EsitoExport({ daConfermare, chiedi, onChiudi, accento }) {
  const cosa = daConfermare?.tipo ?? "vista";

  return (
    <PannelloEsito
      daConfermare={daConfermare}
      onRiprova={() => chiedi(cosa, null)}
      /*
       * L'impronta è quella che il pannello ha davanti, non una ricalcolata
       * adesso: è la verifica che chi preme ha letto, ed è il controllo a dire
       * se vale ancora.
       */
      onEsportaComunque={() => chiedi(cosa, daConfermare?.impronta ? { impronta: daConfermare.impronta } : null)}
      onChiudi={onChiudi}
      accento={accento}
    />
  );
}
