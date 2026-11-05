import React from "react";
import { useSiteContent } from "../../content/TinaContentProvider";
import EditorTour from "./EditorTour";

/**
 * L'ingresso ordinario dell'editor TOUR: quello che lo Studio apre.
 *
 * Non è un editor, è un **cablaggio**. `EditorTour` non sa dove stanno i tour
 * né dove si scrivono le bozze: li riceve da fuori, e registrarlo nel registro
 * così com'è lo avrebbe montato con un catalogo vuoto — un selettore senza
 * nessun tour, cioè un editor che non può nemmeno cominciare. Questo componente
 * mette insieme i tre pezzi che il registro non può mettere.
 *
 * ## Di dove arriva ciascun pezzo
 *
 * - **I tour** vengono da `useSiteContent()`, lo stesso contesto che alimenta
 *   le pagine pubbliche, già normalizzati e localizzati come li vede chi
 *   naviga. Non c'è un secondo catalogo dentro Social Studio, e non ci sarà:
 *   due cataloghi sono liberi di divergere, e la bozza nasce da quello che il
 *   sito mostra davvero.
 * - **L'archivio** è quello dello Studio: `EditorTour` lo chiede con
 *   `useArchivio()` e trova il fornitore che `Studio` ha montato, cioè
 *   IndexedDB. Le bozze sopravvivono al ricarico della pagina. **Questo
 *   componente non crea nessun archivio**, e non deve: un archivio in memoria
 *   qui sarebbe il banco diagnostico con un altro nome.
 * - **Le transizioni** sono quelle dello Studio, per la stessa ragione. La
 *   protezione del lavoro non salvato e quella delle operazioni in corso
 *   passano dal suo fornitore e dalla sentinella della navigazione.
 *
 * ## La base URL è quella pubblica
 *
 * L'adapter la usa per comporre l'indirizzo della scheda del tour, che finisce
 * nella bozza come fatto. EVENTI usa il dominio di produzione, e TOUR fa lo
 * stesso: con `window.location.origin` una bozza creata in locale registrerebbe
 * `http://localhost:…` come indirizzo del tour, e lo stesso tour darebbe un URL
 * diverso a seconda di dove è stato aperto. Il banco diagnostico, che non
 * produce niente di pubblicabile, può permettersi l'origine corrente; questo no.
 */
export const URL_BASE_SITO = "https://www.sardegnatrailavventura.it";

export default function EditorTourStudio() {
  const tours = useSiteContent()?.tours || [];
  return <EditorTour tours={tours} urlBase={URL_BASE_SITO} modo="ordinario" />;
}
