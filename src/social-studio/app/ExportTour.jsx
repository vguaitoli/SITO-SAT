import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Package, XCircle } from "lucide-react";
import { COLORI } from "../design/tokens";
import { nomeBase } from "../motori/export/cattura";
import { esporta, esportaPacchetto } from "../motori/export/esporta";
import { preflightTour } from "../motori/preflight-tour";
import { useLavoroExport } from "./useLavoroExport";
import EsitoExport from "./EsitoExport";
import AnteprimaBozzaTour from "./AnteprimaBozzaTour";
import { letturaSincrona, useRegistroFormati } from "./anteprima-tour-nucleo";
import {
  ETICHETTE_EXPORT_TOUR,
  PACCHETTO_TOUR,
  captionDelPacchettoTour,
  grafichePerGesto,
  nomeZipTour,
  RIPIEGO_NOME_TOUR,
  titoloPerNomeTour,
} from "./pacchetto-tour";

/**
 * L'esportazione TOUR: Post, Story e pacchetto ZIP.
 *
 * Coordina componenti che esistono già e non ne duplica nessuno. L'anteprima
 * visibile e le copie fotografate sono **gli stessi** `PostTour` e `StoryTour`,
 * con lo stesso contenuto, le stesse sorgenti, gli stessi ritagli e lo stesso
 * ripiego Story → cover: non esiste un `PostTourExport`, e non deve esistere —
 * due implementazioni della stessa grafica divergono, e la divergenza si scopre
 * aprendo il PNG.
 *
 * ## Il motore è quello di tutti
 *
 * `esporta`, `esportaPacchetto`, `catturaSequenza`, `creaZip`,
 * `vietaAssetSensibili`, `useLavoroExport`, `EsitoExport`: nessuna copia per
 * TOUR. Quel che TOUR porta è un **controllo iniettato** — l'adattatore qui
 * sotto — perché il motore non sa né deve sapere quale rubrica sta esportando.
 *
 * ## Si fotografa il nodo a misura reale
 *
 * `Anteprima` scala la grafica con `transform: scale()` per mostrarla, e
 * html2canvas fotograferebbe anche la trasformazione: il PNG uscirebbe col
 * contenuto disegnato al 40% in un angolo, su una tela di misura corretta. Le
 * copie da catturare vivono in `FuoriSchermo`, a 1080×1350 e 1080×1920.
 *
 * ## Quattro ambiti, non due
 *
 * Le copie visibili e quelle fotografate scrivono in registri separati:
 * `vista/…` e `cattura/…` dentro il fornitore del proprio formato. Senza,
 * l'anteprima e la copia da fotografare si sovrascriverebbero a vicenda le
 * segnalazioni, e il cancello di prontezza leggerebbe quelle sbagliate.
 */

/** I nodi si montano solo quando servono: due tele piene costano. */
const AMBITO_CATTURA = "cattura";

/** L'accento della rubrica, per il pannello condiviso. */
const ACCENTO_TOUR = COLORI.accento;

/* ================================================================== *
 * L'adattatore: il pre-flight TOUR nella forma che il motore pretende
 * ================================================================== */

/**
 * Porta un esito di `preflightTour` nella forma normalizzata del motore.
 *
 * `preflightTour` produce già tutto quel che serve — esiti, errori, avvisi,
 * autorizzazione, impronta, validità della conferma — e la sua impronta è
 * legata al contenuto **e** alle evidenze del renderer. Si riusa: costruirne
 * una seconda significherebbe averne una meno precisa, e due verità sulla
 * stessa verifica.
 */
const daPreflightTour = (esito) => ({
  esiti: esito.esiti,
  errori: esito.errori,
  avvisi: esito.avvisi,
  puoiCatturare: esito.puoiCatturare,
  impronta: esito.impronta,
  confermaValida: esito.confermaValida,
});

/** Una voce che si porta dietro il formato da cui viene. */
const conFormato = (formato) => (e) => ({ ...e, formato, id: `${formato}/${e.id}` });

/**
 * Il controllo del **pacchetto**: Post e Story insieme, non il primo elemento.
 *
 * Controllare solo il primo lascerebbe passare un pacchetto in cui la Story è
 * rotta: due PNG nello ZIP, uno dei quali nessuno ha verificato. Si esegue il
 * pre-flight per ciascun formato, si sommano gli esiti **conservando
 * l'identità del formato** — `post/foto` e `story/foto` sono due fatti diversi
 * e devono restare leggibili come tali — e l'impronta è la composizione delle
 * due.
 *
 * La composizione è ciò che rende una conferma del pacchetto valida per
 * l'esatto insieme Post + Story e per nessun altro: una conferma del solo Post
 * porta l'impronta del solo Post, che non coincide con niente di questo.
 */
function componiPacchetto(perFormato, conferma) {
  const esiti = Object.entries(perFormato).flatMap(([formato, e]) => e.esiti.map(conFormato(formato)));
  const errori = esiti.filter((e) => e.livello === "errore");
  const avvisi = esiti.filter((e) => e.livello === "avviso");
  /*
   * Se anche una sola impronta manca — il pre-flight ha rifiutato la rubrica o
   * il formato — non si compone niente: `null` non autorizza nessuna conferma.
   */
  const parti = Object.entries(perFormato).map(([formato, e]) => [formato, e.impronta]);
  const impronta = parti.every(([, i]) => typeof i === "string")
    ? JSON.stringify(["pacchetto-tour", parti])
    : null;
  const confermaValida = Boolean(impronta) && conferma?.impronta === impronta;
  return {
    esiti,
    errori,
    avvisi,
    impronta,
    confermaValida,
    puoiCatturare: errori.length === 0 && (avvisi.length === 0 || confermaValida),
  };
}

/**
 * Costruisce il controllo da iniettare nel motore.
 *
 * Chiude su come leggere le sorgenti e le evidenze del renderer **adesso**: il
 * motore lo chiama al momento della verifica, non alla creazione della
 * richiesta, ed è la differenza fra vedere lo sforo di una Story appena montata
 * e non vederlo.
 *
 * @param {(formato: string) => object} leggiEvidenze
 * @param {(formato: string) => object[]|null} leggiProblemi
 * @param {{cover: string|null, story: string|null}} sorgenti
 */
export function creaControlloTour({ leggiEvidenze, leggiProblemi, sorgenti }) {
  const perFormato = (contenuto, formato, conferma) =>
    preflightTour({
      contenuto,
      formato,
      sorgenti: { cover: sorgenti.cover, story: formato === "post" ? null : sorgenti.story },
      problemi: leggiProblemi(formato),
      evidenze: leggiEvidenze(formato),
      conferma,
    });

  return ({ contenuto, formati, conferma }) => {
    if (formati.length === 1) {
      return daPreflightTour(perFormato(contenuto, formati[0], conferma));
    }
    const esiti = {};
    // Nessuna conferma ai singoli: la loro impronta non è quella del pacchetto,
    // e passargliela farebbe dire «valida» a una conferma che non li riguarda.
    for (const f of formati) esiti[f] = perFormato(contenuto, f, null);
    return componiPacchetto(esiti, conferma);
  };
}

/* ================================================================== *
 * Il cancello di prontezza
 * ================================================================== */

/** Quanti frame si aspetta prima di dichiarare che non si è pronti. */
export const FRAME_DI_ATTESA_TOUR = 60;

/**
 * Dimostra che si può decidere, oppure dice perché no.
 *
 * Sei condizioni osservabili, nessuna basata sul tempo che passa:
 *
 * 1. **i nodi esistono** — ogni grafica richiesta è nel DOM, a misura reale;
 * 2. **il registro risponde** — il fornitore ha depositato lettore e contatore;
 *    prima di quel momento non si sa niente, e il silenzio non è un sì;
 * 3. **nessuna misura è in sospeso** — ogni `TestoAdattivo` ha misurato coi
 *    font veri;
 * 4. **le fotografie disegnate risultano caricate** — non «assegnate»: un
 *    `idBlob` dimostra che qualcuno ha scelto un file, non che il file si
 *    carichi;
 * 5. **l'evidenza appartiene alla sorgente corrente** — la misura di ieri su
 *    una fotografia di oggi non autorizza niente;
 * 6. **il registro non cambia più** — due letture consecutive coincidono.
 *
 * La scadenza è un **fallimento**, non un via libera: si torna
 * `{ pronto: false }` con i motivi, e non si fotografa niente.
 *
 * L'autorizzazione vera — errori, avvisi, conferme — resta del controllo
 * pre-volo, che il motore riesegue subito dopo sullo stesso registro assestato.
 * Ripeterla qui trasformerebbe un avviso in una «non prontezza», e «Esporta
 * comunque» diventerebbe irraggiungibile.
 */
export function creaAttendiPronto({ leggiNodi, leggiFormati, leggiEvidenze, leggiProblemi, attendiUnFrame }) {
  return async function attendiPronto() {
    const formati = leggiFormati();

    const stato = () => {
      const nodi = leggiNodi();
      const mancanti = formati.filter((f) => !nodi[f]);
      const letture = formati.map((f) => ({ f, ...leggiEvidenze(f) }));
      const senzaRegistro = letture.filter((l) => l.misureInSospeso === null).map((l) => l.f);
      const misure = letture.reduce((n, l) => n + (l.misureInSospeso || 0), 0);
      const fotoNonPronte = letture
        .filter((l) => l.foto && l.foto.stato !== "caricata")
        .map((l) => `${l.f}: ${l.foto.stato}`);
      return {
        mancanti,
        senzaRegistro,
        misure,
        fotoNonPronte,
        registro: JSON.stringify(formati.map((f) => leggiProblemi(f))),
      };
    };

    let precedente = null;
    let ultimo = stato();
    for (let giro = 0; giro < FRAME_DI_ATTESA_TOUR; giro += 1) {
      ultimo = stato();
      const fermo = ultimo.registro === precedente;
      if (
        !ultimo.mancanti.length &&
        !ultimo.senzaRegistro.length &&
        ultimo.misure === 0 &&
        !ultimo.fotoNonPronte.length &&
        fermo
      ) {
        return { pronto: true };
      }
      precedente = ultimo.registro;
      await attendiUnFrame();
    }

    ultimo = stato();
    return {
      pronto: false,
      mancanti: ultimo.mancanti,
      misureInSospeso: ultimo.misure,
      registroInMovimento: ultimo.registro !== precedente,
      senzaRegistro: ultimo.senzaRegistro,
      fotoNonPronte: ultimo.fotoNonPronte,
      frame: FRAME_DI_ATTESA_TOUR,
      messaggio: descriviNonPronto(ultimo),
    };
  };
}

function descriviNonPronto(s) {
  if (s.mancanti.length) return `Grafiche non ancora montate: ${s.mancanti.join(", ")}.`;
  if (s.senzaRegistro.length) {
    return `Il registro del renderer non ha risposto per: ${s.senzaRegistro.join(", ")}.`;
  }
  if (s.fotoNonPronte.length) return `Fotografie non pronte — ${s.fotoNonPronte.join("; ")}.`;
  if (s.misure) return "Misure tipografiche ancora in sospeso.";
  return "Le segnalazioni del renderer stavano ancora cambiando.";
}

/* ================================================================== *
 * Il componente
 * ================================================================== */

/**
 * Gli elementi del gesto, **senza scartarne nessuno**.
 *
 * Il filtro che c'era qui — `elementi.filter((e) => e.nodo)` — sembrava una
 * prudenza e invece nascondeva l'errore: se il nodo di una grafica spariva fra
 * il cancello di prontezza e l'esecuzione, il gesto si rimpiccioliva da solo.
 * Un Post senza nodo diventava una lista vuota, e il motore ci costruiva sopra
 * un archivio senza grafiche dentro.
 *
 * Adesso l'elemento resta nella lista con `nodo` assente, e il motore risponde
 * `incompleto` nominando le grafiche mancanti. Meglio un gesto che dice di non
 * essere riuscito di uno che riesce a metà senza dirlo.
 */
export function elementiDelGesto(grafiche, nodi) {
  return grafiche.map((g) => ({ ...g, nodo: nodi[g.formato] ?? null }));
}

/**
 * @param {object} props
 * @param {object} props.contenuto  la bozza aperta
 * @param {{cover: string|null, story: string|null}} props.sorgenti
 * @param {boolean} [props.disabilitato]  un'altra operazione tiene la bozza
 * @param {"ordinario"|"diagnostico"} [props.modo]  solo le parole, come in `EditorTour`
 * @param {(occupato: boolean) => void} [props.onOccupato]
 * @param {(cosa: string) => {ok: boolean, messaggio?: string}} [props.primaDiEsportare]
 *   Ostacoli che appartengono alla bozza e non all'export — per esempio una
 *   bozza sporca con la pulizia GPX in programma. Si chiedono **prima** di
 *   montare qualcosa: partire e fermarsi dopo avrebbe fotografato per niente.
 * @param {(esito: object) => Promise<void>|void} [props.onPacchettoRiuscito]
 *   Chiamato **solo** dopo un pacchetto completato: scaricato lo ZIP, è il
 *   momento in cui la politica `conservaGpx` va rispettata. Non qui: questo
 *   componente non conosce la bozza sull'archivio.
 */
export default function ExportTour({
  contenuto,
  sorgenti,
  disabilitato = false,
  onOccupato,
  onPacchettoRiuscito,
  primaDiEsportare,
  modo = "ordinario",
}) {
  const [ostacolo, setOstacolo] = useState(null);
  const formati = useMemo(() => PACCHETTO_TOUR.map((p) => p.formato), []);
  const registro = useRegistroFormati(formati);

  /** I nodi fuori schermo, per formato. */
  const nodi = useRef({});
  const registraNodo = useCallback(
    (quale) => (el) => {
      if (el) nodi.current[quale] = el;
      else delete nodi.current[quale];
    },
    [],
  );

  /** L'evidenza fotografica osservata, depositata da `AnteprimaBozzaTour`. */
  const evidenzeRif = useRef({});
  const raccogliEvidenze = useCallback((quale, foto) => {
    evidenzeRif.current[quale] = foto;
  }, []);

  /** Le segnalazioni della copia **fotografata**, lette adesso. */
  const leggiProblemi = useCallback(
    (quale) => letturaSincrona(registro, quale, AMBITO_CATTURA).problemi,
    [registro],
  );

  const leggiEvidenze = useCallback(
    (quale) => {
      const lettura = letturaSincrona(registro, quale, AMBITO_CATTURA);
      if (lettura.misureInSospeso === null) {
        // Il fornitore non ha ancora depositato niente: non si inventa uno zero.
        return { formato: quale, misureInSospeso: null, foto: evidenzeRif.current[quale] ?? null };
      }
      return {
        formato: quale,
        misureInSospeso: lettura.misureInSospeso,
        foto: evidenzeRif.current[quale] ?? null,
      };
    },
    [registro],
  );

  /* ---- che cosa serve alla richiesta corrente ---- */
  const richiestaRif = useRef(null);
  const contenutoRif = useRef(contenuto);
  const sorgentiRif = useRef(sorgenti);
  /*
   * Il callback del pacchetto si legge al momento dell'uso, non alla creazione
   * di `esegui`: metterlo fra le dipendenze rifarebbe `esegui` a ogni render
   * del genitore, e `useLavoroExport` lo tiene comunque in un riferimento.
   */
  const onPacchettoRiuscitoRif = useRef(onPacchettoRiuscito);
  useEffect(() => {
    contenutoRif.current = contenuto;
    sorgentiRif.current = sorgenti;
    onPacchettoRiuscitoRif.current = onPacchettoRiuscito;
  });

  const attendiPronto = useMemo(
    () =>
      creaAttendiPronto({
        leggiNodi: () => nodi.current,
        leggiFormati: () => formatiDelGesto(richiestaRif.current),
        leggiEvidenze,
        leggiProblemi,
        attendiUnFrame: () => new Promise((r) => requestAnimationFrame(() => r())),
      }),
    [leggiEvidenze, leggiProblemi],
  );

  const esegui = useCallback(
    async ({ cosa, conferma, lavoro, onAvanzamento }) => {
      const grafiche = grafichePerGesto(cosa);
      const elementi = elementiDelGesto(grafiche, nodi.current);
      onAvanzamento({ fatti: 0, totale: elementi.length, corrente: "avvio" });

      const contenutoOra = contenutoRif.current;
      const controllo = creaControlloTour({
        leggiEvidenze,
        leggiProblemi,
        sorgenti: sorgentiRif.current,
      });
      const base = nomeBase(titoloPerNomeTour(contenutoOra), RIPIEGO_NOME_TOUR);

      const comune = {
        elementi,
        contenuto: contenutoOra,
        problemi: leggiProblemi(grafiche[0].formato) || [],
        conferma,
        controllo,
        caption: captionDelPacchettoTour(contenutoOra),
        lavoro,
        onAvanzamento,
      };

      if (cosa !== "pacchetto") {
        // Un solo elemento: il motore scarica il PNG diretto, senza incartarlo.
        return esporta(comune);
      }

      const esito = await esportaPacchetto({ ...comune, nomeArchivio: nomeZipTour(base) });

      /*
       * La politica `conservaGpx`, **dentro** il ciclo che tiene occupato.
       *
       * Prima l'annuncio partiva da un effetto su `avanzamento`, cioè dopo che
       * `useLavoroExport` aveva già liberato `occupato`: fra lo ZIP scaricato e
       * la cancellazione del binario l'interfaccia tornava tutta cliccabile, e
       * la pulizia poteva ritrovarsi davanti un'altra bozza. Aspettandola qui,
       * la richiesta è ancora viva e `occupato` resta vero fino in fondo.
       *
       * Si passa l'istantanea della bozza al momento del successo: chi possiede
       * la bozza ne ricava l'identità a cui la politica si riferisce.
       */
      if (esito?.esito === "fatto") {
        await onPacchettoRiuscitoRif.current?.({ ...esito, contenuto: contenutoOra });
      }
      return esito;
    },
    [leggiEvidenze, leggiProblemi],
  );

  const {
    richiesta, avanzamento, daConfermare, occupato, chiedi, annulla, chiudiConferma,
  } = useLavoroExport({ esegui, attendiPronto });

  useEffect(() => {
    richiestaRif.current = richiesta;
  });

  useEffect(() => {
    onOccupato?.(occupato);
  }, [occupato, onOccupato]);

  /** Solo i formati che il gesto richiede si montano fuori schermo. */
  const daMontare = useMemo(() => formatiDelGesto(richiesta), [richiesta]);

  const bloccato = disabilitato || occupato;

  /**
   * Chiede l'export solo se niente, fuori di qui, lo impedisce.
   *
   * **Ci passano tutti e quattro i gesti**, non solo i tre pulsanti iniziali.
   * Prima `EsitoExport` riceveva `chiedi` nudo, e «Riprova» e «Esporta
   * comunque» saltavano questo controllo: il pannello resta aperto quanto
   * vuole chi legge, e in quel tempo può cominciare un'operazione sulla bozza
   * o la bozza può smettere di essere esportabile — un GPX da eliminare con
   * modifiche non salvate, per dirne una. Il gesto partiva lo stesso.
   *
   * Un gesto rifiutato **non consuma il pannello**: `daConfermare` resta dov'è,
   * così l'avviso o l'errore che si stava leggendo non va perso, e lo stesso
   * gesto si può ripetere quando l'ostacolo è passato.
   *
   * `conferma` resta quella di chi chiama, e la distinzione non si appiattisce:
   * `null` per i pulsanti iniziali e per «Riprova», l'impronta letta solo per
   * «Esporta comunque».
   */
  const chiediSePossibile = useCallback(
    (cosa, conferma = null) => {
      const via = primaDiEsportare?.(cosa);
      if (via && via.ok === false) {
        setOstacolo({ cosa, messaggio: via.messaggio });
        return;
      }
      setOstacolo(null);
      chiedi(cosa, conferma);
    },
    [primaDiEsportare, chiedi],
  );

  return (
    <section className="border border-[var(--border-on-dark)] p-4" data-parte="export-tour">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h4 className="font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
          {modo === "diagnostico" ? "Esportazione · diagnostica" : "Esportazione"}
        </h4>
        {modo === "diagnostico" && (
          <span className="font-button text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">
            Archivio isolato
          </span>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {PACCHETTO_TOUR.map((g) => (
          <button
            key={g.id}
            type="button"
            data-export={g.id}
            onClick={() => chiediSePossibile(g.id)}
            disabled={bloccato}
            className="btn-mech inline-flex items-center gap-2 bg-[var(--cta)] px-3 py-2 text-xs text-[var(--cta-text)] disabled:opacity-50"
          >
            <Camera size={14} aria-hidden="true" />
            {ETICHETTE_EXPORT_TOUR[g.id]}
          </button>
        ))}
        <button
          type="button"
          data-export="pacchetto"
          onClick={() => chiediSePossibile("pacchetto")}
          disabled={bloccato}
          className="btn-mech inline-flex items-center gap-2 border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] disabled:opacity-40"
        >
          <Package size={13} aria-hidden="true" />
          {ETICHETTE_EXPORT_TOUR.pacchetto}
        </button>
        {occupato && (
          <button
            type="button"
            data-export="annulla"
            onClick={annulla}
            className="btn-mech inline-flex items-center gap-1.5 border border-[#C0453B] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] text-[#E2857A]"
          >
            <XCircle size={13} aria-hidden="true" />
            Annulla
          </button>
        )}
      </div>

      {ostacolo && (
        <p className="mb-2 font-body text-xs" data-ostacolo={ostacolo.cosa} style={{ color: "#E2857A" }}>
          {ostacolo.messaggio}
        </p>
      )}

      {richiesta && (
        <p className="mb-2 font-body text-xs text-granite-mist/70" data-fase-export={richiesta.fase}>
          {richiesta.fase === "monta"
            ? "Montaggio delle grafiche a misura reale…"
            : "Cattura in corso…"}
          {avanzamento && !avanzamento.pacchetto && avanzamento.totale
            ? ` ${avanzamento.fatti}/${avanzamento.totale}`
            : ""}
        </p>
      )}

      {avanzamento?.pacchetto && (
        <p className="mb-2 font-body text-xs text-granite-mist/70" data-archivio={avanzamento.pacchetto.nome}>
          {avanzamento.pacchetto.nome} · {avanzamento.pacchetto.quanti} voci ·{" "}
          {Math.round(avanzamento.pacchetto.byte / 1024)} kB · {avanzamento.ms} ms
        </p>
      )}

      <EsitoExport
        daConfermare={daConfermare}
        chiedi={chiediSePossibile}
        onChiudi={chiudiConferma}
        accento={ACCENTO_TOUR}
      />

      <div className="mt-4">
        <AnteprimaBozzaTour
          contenuto={contenuto}
          sorgenti={sorgenti}
          registro={registro}
          onEvidenza={raccogliEvidenze}
          nodiCattura={daMontare.length ? registraNodo : null}
          formatiDaCatturare={daMontare}
        />
      </div>
    </section>
  );
}

/** I formati che un gesto richiede. Nessuna richiesta, nessun formato. */
function formatiDelGesto(richiesta) {
  if (!richiesta) return [];
  return grafichePerGesto(richiesta.cosa).map((g) => g.formato);
}
