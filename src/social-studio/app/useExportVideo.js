import { useCallback, useEffect, useRef, useState } from "react";
import { componiFotogramma } from "../motori/video/composizione";
import { ErroreVideo, capacitaCodifica, codificaVideo } from "../motori/video/codifica";
import { preflightVideoTour } from "../motori/preflight-tour-video";
import { scarica } from "../motori/export/cattura";
import { analizzaVideo } from "./preparazione-video";
import { descriviErroreVideo, fotografiaRichiesta, nomeFileVideoTour } from "./video-tour";

/**
 * Il ciclo della Story video: anteprima animata ed esportazione MP4.
 *
 * Un solo hook, perché le due cose condividono tutto ciò che è difficile — la
 * preparazione dei livelli, il pre-flight, la pulizia — e differiscono in un
 * punto: l'esportazione **continua** fino al file, l'anteprima si ferma ai
 * livelli pronti.
 *
 * ## L'identità della richiesta: una fotografia, presa al clic
 *
 * Preparazione e codifica durano secondi, e in quei secondi la bozza può
 * cambiare: un testo, una fotografia, perfino un'altra bozza. La politica è una
 * sola, ed è questa: **la richiesta è la fotografia dell'intera bozza al
 * momento del clic**, contenuto e sorgenti, copiata e non condivisa.
 *
 * Tutto ciò che appartiene a quella richiesta nasce dalla fotografia e solo da
 * lì: ciò che si fotografa nei livelli, il pre-flight, la conferma degli
 * avvisi, il nome del file. Nessuna di queste cose rilegge più la bozza viva,
 * né dopo la preparazione né a codifica finita. Il risultato è coerente per
 * costruzione: pixel di A, controlli di A, nome di A — mai metà e metà.
 *
 * Se la bozza cambia mentre si lavora, il file resta quello della bozza al
 * clic, e l'esito lo dice (`chiave` della richiesta: la sezione la confronta con
 * la bozza attuale). Una conferma degli avvisi è l'impronta del pre-flight di
 * una specifica richiesta: vale per ciò che si esporta e per nient'altro.
 *
 * ## Occupato
 *
 * L'esportazione tiene occupato l'editor dal primo istante — **prima di
 * qualunque attesa** — fino alla fine, comprese la preparazione, la codifica e
 * la costruzione del file. È ciò che la guardia di 6.3O legge per trattenere il
 * cambio di rubrica e la navigazione: smontare l'editor a metà codifica
 * lascerebbe un encoder aperto e nessuno che ne riporti l'esito. L'occupazione
 * si libera **sempre**, in un `finally`: dopo un successo, un errore o un
 * annullamento. L'anteprima non occupa: è un'operazione che si può lasciare.
 *
 * ## Annullare
 *
 * `annulla` alza un segnale che ogni fase guarda. Un annullamento non produce
 * download né file parziali, e lo stato torna utilizzabile: un export
 * successivo riparte da zero.
 *
 * ## Pulire
 *
 * Livelli, canvas, stage montato, codificatore: tutto si rilascia a fine
 * corsa e allo smontaggio del componente, qualunque sia l'uscita.
 *
 * @param {object} p
 * @param {object} p.contenuto
 * @param {{cover?: string|null, story?: string|null}} p.sorgenti
 * @param {(occupato: boolean) => void} [p.onOccupato]
 * @param {(cosa: string) => {ok: boolean, messaggio?: string}} [p.primaDiEsportare]
 * @param {object} [p.deps]  punti di sostituzione per le prove
 */
export function useExportVideo({ contenuto, sorgenti, onOccupato, primaDiEsportare, deps }) {
  /*
   * Le dipendenze si leggono **al momento dell'uso**, da un riferimento. Un
   * oggetto nuovo a ogni render — e `deps = {}` come valore predefinito lo
   * sarebbe — metterebbe in dipendenza di ogni callback qualcosa che cambia
   * sempre: l'effetto della capacità girerebbe a ogni giro, e con lui il
   * render, per sempre.
   */
  const dRif = useRef(null);
  dRif.current = {
    capacitaCodifica,
    analizzaVideo,
    codificaVideo,
    scarica,
    adesso: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
    ...(deps || {}),
  };

  const [capacita, setCapacita] = useState(null);
  const [stato, setStato] = useState({ fase: "inattiva" });
  /** L'anteprima pronta: risorse e timeline, finché non si chiude o si rifà. */
  const [anteprima, setAnteprima] = useState(null);

  const contenutoRif = useRef(contenuto);
  const sorgentiRif = useRef(sorgenti);
  const onOccupatoRif = useRef(onOccupato);
  const primaRif = useRef(primaDiEsportare);
  const capacitaRif = useRef(null);
  useEffect(() => {
    contenutoRif.current = contenuto;
    sorgentiRif.current = sorgenti;
    onOccupatoRif.current = onOccupato;
    primaRif.current = primaDiEsportare;
  });

  /** Una corsa alla volta: export o anteprima. */
  const inCorsoRif = useRef(false);
  const segnaleRif = useRef(null);
  const vivoRif = useRef(true);
  const analisiAnteprimaRif = useRef(null);

  /** Aggiorna lo stato solo se il componente c'è ancora. */
  const imposta = useCallback((s) => {
    if (vivoRif.current) setStato(s);
  }, []);

  /* ---- la capacità del browser, verificata subito ---- */
  const verificaCapacita = useCallback(async () => {
    const c = await dRif.current.capacitaCodifica();
    capacitaRif.current = c;
    if (vivoRif.current) setCapacita(c);
    return c;
  }, []);

  useEffect(() => {
    vivoRif.current = true;
    verificaCapacita();
    return () => {
      vivoRif.current = false;
      // Lo smontaggio è un annullamento: niente corsa che continui senza nessuno.
      if (segnaleRif.current) segnaleRif.current.annullato = true;
      analisiAnteprimaRif.current?.rilascia();
      analisiAnteprimaRif.current = null;
    };
  }, [verificaCapacita]);

  const rilasciaAnteprima = useCallback(() => {
    analisiAnteprimaRif.current?.rilascia();
    analisiAnteprimaRif.current = null;
    if (vivoRif.current) setAnteprima(null);
  }, []);

  /* ---- il controllo comune ad anteprima ed export ---- */
  // Giudica **la richiesta**, non la bozza viva: contenuto e sorgenti sono quelli fotografati al clic.
  const controlla = useCallback((analisi, cap, conferma, richiesta) =>
    preflightVideoTour({
      contenuto: richiesta.contenuto,
      sorgenti: richiesta.sorgenti,
      problemi: analisi.problemi,
      evidenze: analisi.evidenze,
      renderer: analisi.renderer,
      conferma,
      timeline: analisi.timeline,
      claim: analisi.claim,
      capacita: cap,
    }), []);

  /* ================================================================ *
   * L'anteprima animata
   * ================================================================ */

  const apriAnteprima = useCallback(async () => {
    if (inCorsoRif.current) return;
    inCorsoRif.current = true;
    const segnale = { annullato: false };
    segnaleRif.current = segnale;
    rilasciaAnteprima();
    imposta({ fase: "analisi", scopo: "anteprima" });
    let analisi = null;
    let tenuta = false;
    try {
      // Una fotografia della richiesta, subito: da qui la bozza viva non si rilegge.
      const richiesta = fotografiaRichiesta(contenutoRif.current, sorgentiRif.current);
      const cap = capacitaRif.current ?? (await verificaCapacita());
      analisi = await dRif.current.analizzaVideo({ contenuto: richiesta.contenuto, sorgenti: richiesta.sorgenti, segnale });
      if (analisi.stato === "annullata") return imposta({ fase: "annullata", scopo: "anteprima" });

      // L'anteprima si può guardare con degli avvisi: non si decide di pubblicare.
      // La capacità di codifica non serve a guardare, quindi non la blocca.
      const controllo = controlla(analisi, { supportato: true }, null, richiesta);
      const erroriDaVedere = controllo.errori.filter((e) => !String(e.id).startsWith("video-capacita"));
      if (erroriDaVedere.length) {
        return imposta({ fase: "bloccata", scopo: "anteprima", controllo: { ...controllo, errori: erroriDaVedere } });
      }

      imposta({ fase: "analisi", scopo: "anteprima", dettaglio: "cattura" });
      const risorse = await analisi.catturaLivelli();
      if (!risorse || segnale.annullato) return imposta({ fase: "annullata", scopo: "anteprima" });

      analisiAnteprimaRif.current = analisi;
      tenuta = true;
      if (vivoRif.current) {
        setAnteprima({ risorse, timeline: analisi.timeline, controllo: controlla(analisi, cap, null, richiesta), chiave: richiesta.chiave });
      }
      imposta({ fase: "anteprima" });
    } catch (errore) {
      imposta({ fase: "errore", messaggio: descriviErroreVideo(errore instanceof ErroreVideo ? errore : new ErroreVideo("preparazione", errore?.message, errore)) });
    } finally {
      // Se l'anteprima non è stata tenuta, si rilascia ciò che si era montato.
      if (!tenuta) analisi?.rilascia();
      inCorsoRif.current = false;
    }
    return undefined;
  }, [controlla, imposta, rilasciaAnteprima, verificaCapacita]);

  /* ================================================================ *
   * L'esportazione
   * ================================================================ */

  const esporta = useCallback(
    async ({ conferma = null } = {}) => {
      if (inCorsoRif.current) return;

      // Gli ostacoli che appartengono alla bozza, e non all'export: si chiedono prima di montare.
      const via = primaRif.current?.("video");
      if (via && via.ok === false) {
        imposta({ fase: "ostacolo", messaggio: via.messaggio });
        return;
      }

      inCorsoRif.current = true;
      const segnale = { annullato: false };
      segnaleRif.current = segnale;
      // **Prima di qualunque attesa**: da qui la guardia dice «occupato».
      onOccupatoRif.current?.(true);
      imposta({ fase: "analisi", scopo: "esporta" });

      let analisi = null;
      try {
        // Una fotografia della richiesta, subito: da qui la bozza viva non si rilegge.
        const richiesta = fotografiaRichiesta(contenutoRif.current, sorgentiRif.current);
        const cap = capacitaRif.current ?? (await verificaCapacita());
        analisi = await dRif.current.analizzaVideo({ contenuto: richiesta.contenuto, sorgenti: richiesta.sorgenti, segnale });
        if (analisi.stato === "annullata" || segnale.annullato) return imposta({ fase: "annullata", scopo: "esporta" });

        const controllo = controlla(analisi, cap, conferma, richiesta);
        if (!controllo.puoiProcedere) {
          // Un errore blocca; un avviso chiede una conferma che vale per questo video.
          return imposta({ fase: controllo.senzaErrori ? "da-confermare" : "bloccata", scopo: "esporta", controllo });
        }

        imposta({ fase: "cattura" });
        const risorse = await analisi.catturaLivelli();
        if (!risorse || segnale.annullato) return imposta({ fase: "annullata", scopo: "esporta" });

        const timeline = analisi.timeline;
        const adesso = dRif.current.adesso;
        const inizio = adesso();
        let ultimoMostrato = -1;
        const esito = await dRif.current.codificaVideo({
          timeline,
          componi: (ctx, s) => componiFotogramma(ctx, s, risorse),
          segnale,
          capacita: cap,
          onAvanzamento: (a) => {
            // 396 aggiornamenti di stato non servono a nessuno: se ne mostra uno ogni mezzo secondo di video.
            if (a.fase === "codifica" && a.fatti !== a.totale && a.fatti % 15 !== 0) return;
            if (a.fatti === ultimoMostrato) return;
            ultimoMostrato = a.fatti;
            imposta({ fase: a.fase, fatti: a.fatti, totale: a.totale });
          },
        });

        // Strettamente: un annullamento non produce download, nemmeno all'ultimo istante.
        if (esito.esito !== "fatto" || segnale.annullato) return imposta({ fase: "annullata", scopo: "esporta" });

        // Il nome è della richiesta, non della bozza di adesso.
        const nome = nomeFileVideoTour(richiesta.contenuto);
        dRif.current.scarica(new Blob([esito.byte], { type: "video/mp4" }), nome);
        imposta({
          fase: "riuscita",
          nome,
          byte: esito.byte.length,
          fotogrammi: esito.fotogrammi,
          durata: timeline.durata,
          chiave: richiesta.chiave,
          ms: Math.round(adesso() - inizio),
        });
      } catch (errore) {
        const e = errore instanceof ErroreVideo ? errore : new ErroreVideo("preparazione", errore?.message, errore);
        imposta({ fase: "errore", messaggio: descriviErroreVideo(e), codice: e.fase });
      } finally {
        // Sempre: successo, errore, annullamento o blocco del pre-flight.
        analisi?.rilascia();
        inCorsoRif.current = false;
        segnaleRif.current = null;
        onOccupatoRif.current?.(false);
      }
      return undefined;
    },
    [controlla, imposta, verificaCapacita],
  );

  const annulla = useCallback(() => {
    if (segnaleRif.current) segnaleRif.current.annullato = true;
  }, []);

  /** Chiude un esito o un pannello e torna alla quiete. */
  const chiudi = useCallback(() => imposta({ fase: "inattiva" }), [imposta]);

  const occupato = ["analisi", "cattura", "codifica", "finalizzazione"].includes(stato.fase) && stato.scopo !== "anteprima";

  return {
    capacita,
    stato,
    anteprima,
    /** Vero mentre un'esportazione tiene la bozza. L'anteprima non conta. */
    occupato,
    inCorso: ["analisi", "cattura", "codifica", "finalizzazione"].includes(stato.fase),
    apriAnteprima,
    chiudiAnteprima: rilasciaAnteprima,
    esporta,
    annulla,
    chiudi,
  };
}
