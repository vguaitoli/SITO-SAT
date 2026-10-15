/**
 * Il pacchetto TOUR: cosa contiene, in che ordine, con che nomi.
 *
 * Vive in un modulo suo — separato da `pacchetto.js`, che resta di EVENTI —
 * perché è una promessa verificabile, e una promessa che si può controllare
 * solo aprendo lo ZIP non è una promessa. Da qui la leggono l'orchestratore
 * dell'export e i test, e nessuno dei due la riscrive per conto proprio: un
 * elenco copiato nei test proverebbe che la copia è giusta, non che il
 * pacchetto lo è.
 *
 * ## Due grafiche, non quindici
 *
 * TOUR non ha carosello e non ha una Story a schermate: ha un Post 1080×1350 e
 * una Story 1080×1920, ed è tutto ciò che il registro dei template dichiara
 * implementato. Il pacchetto è l'insieme di quelle due, nell'ordine in cui si
 * pubblica.
 *
 * ## Quello che non c'è, e non per distrazione
 *
 * **Niente GPX**, in nessuna forma: né il file, né il suo nome, né XML, né
 * geometria, né waypoint, né statistiche. Il file è privato e resta
 * nell'archivio del browser. L'assenza non è affidata al fatto che questo
 * elenco oggi contenga solo PNG: il pacchetto passa comunque da
 * `vietaAssetSensibili`, che fa fallire l'esportazione davanti a qualunque
 * cosa non sia un PNG o `caption.txt`. Un requisito che dipende
 * dall'attenzione di chi scrive il prossimo chiamante non è un requisito.
 *
 * Niente sorgenti fotografiche, niente URL temporanee, niente JSON della bozza,
 * niente backup, niente asset di progetti terzi.
 *
 * ## Modulo puro
 *
 * Nessun React, nessun html2canvas, nessun archivio. Il nome dello ZIP si
 * compone da una base **già normalizzata** dal chiamante con `nomeBase`:
 * importare `cattura.js` qui dentro trascinerebbe html2canvas dentro una prova
 * che deve restare pura.
 */

/**
 * Le due grafiche, nell'ordine in cui finiscono nello ZIP.
 *
 * I nomi portano la misura perché è la prima cosa che si verifica aprendo il
 * file: `post-1080x1350.png` dice già che cosa deve essere, e un PNG di
 * misura diversa si riconosce senza aprirlo.
 */
export const PACCHETTO_TOUR = Object.freeze([
  Object.freeze({ id: "post", nome: "post-1080x1350.png", formato: "post" }),
  Object.freeze({ id: "story", nome: "story-1080x1920.png", formato: "story" }),
]);

/** Quante grafiche produce il pacchetto. La caption non è una grafica. */
export const QUANTE_GRAFICHE_TOUR = PACCHETTO_TOUR.length;

/** I formati coinvolti, nell'ordine del pacchetto. */
export const FORMATI_PACCHETTO_TOUR = Object.freeze(PACCHETTO_TOUR.map((p) => p.formato));

/**
 * La caption da allegare, o stringa vuota.
 *
 * Una sola definizione di «c'è una caption»: `trim()` non vuoto. Senza,
 * l'elenco atteso e il contenuto reale dello ZIP finirebbero per rispondere
 * due cose diverse sulla stessa bozza fatta di spazi.
 *
 * Questo capitolo non aggiunge un Caption Editor: se la caption è già nel
 * contenuto la si allega, altrimenti il pacchetto ha i due soli PNG.
 */
export function captionDelPacchettoTour(contenuto) {
  const testo = contenuto?.editoriale?.caption?.testo;
  return typeof testo === "string" && testo.trim() ? testo : "";
}

/** Vero se il pacchetto allegherà `caption.txt`. */
export const haCaptionTour = (contenuto) => captionDelPacchettoTour(contenuto) !== "";

/**
 * I nomi che lo ZIP conterrà, nell'ordine.
 *
 * È l'elenco che una prova confronta con lo ZIP vero: se le due cose
 * divergono, una delle due è sbagliata e si vede subito quale.
 */
export function fileDelPacchettoTour(contenuto) {
  const nomi = PACCHETTO_TOUR.map((p) => p.nome);
  return haCaptionTour(contenuto) ? [...nomi, "caption.txt"] : nomi;
}

/** Il ripiego del nome quando la bozza non ha ancora un titolo. */
export const RIPIEGO_NOME_TOUR = "tour";

/** Il suffisso che distingue un pacchetto TOUR da un PNG singolo. */
export const SUFFISSO_ZIP_TOUR = "-tour.zip";

/**
 * Il nome dello ZIP, da una base **già normalizzata**.
 *
 * Deterministico e senza dati locali: nessun id di IndexedDB, nessun
 * timestamp, nessun percorso. Due esportazioni della stessa bozza producono lo
 * stesso nome, ed è quello che permette di riconoscere un file scaricato due
 * volte invece di accumularne copie indistinguibili.
 */
export const nomeZipTour = (base) => `${base || RIPIEGO_NOME_TOUR}${SUFFISSO_ZIP_TOUR}`;

/**
 * Il titolo da cui ricavare la base del nome.
 *
 * Prima il titolo della bozza, poi il nome fattuale importato dal sito: sono
 * le stesse due fonti che l'editor mostra, nello stesso ordine.
 */
export const titoloPerNomeTour = (contenuto) =>
  contenuto?.titolo || contenuto?.fattuali?.nome || "";

/**
 * Che cosa promette ciascuno dei tre gesti.
 *
 * Le etichette stanno qui e non nell'interfaccia per la stessa ragione
 * dell'elenco dei file: «Esporta il pacchetto» non dice quante grafiche
 * arrivano, e il numero viene dal contratto invece che da una cifra scritta a
 * mano che invecchia al primo formato aggiunto.
 */
export const ETICHETTE_EXPORT_TOUR = Object.freeze({
  post: "Esporta il Post",
  story: "Esporta la Story",
  pacchetto: `Esporta il pacchetto TOUR (${QUANTE_GRAFICHE_TOUR} grafiche)`,
});

/** Le grafiche di un gesto: una sola, o tutte e due per il pacchetto. */
export function grafichePerGesto(cosa) {
  if (cosa === "pacchetto") return PACCHETTO_TOUR;
  const sola = PACCHETTO_TOUR.filter((p) => p.id === cosa);
  return Object.freeze(sola);
}
