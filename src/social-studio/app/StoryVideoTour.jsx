import React, { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, Pause, Play, RotateCcw, XCircle } from "lucide-react";
import { COLORI } from "../design/tokens";
import { DURATA_MASSIMA, FPS, statoAlTempo } from "../design/tour-video";
import { componiFotogramma } from "../motori/video/composizione";
import { PannelloPreflight } from "./anteprima-tour-nucleo";
import { useExportVideo } from "./useExportVideo";
import { DESCRIZIONE_FASE_VIDEO, chiaveRichiesta, dimensioneLeggibile } from "./video-tour";

/**
 * La sezione «Story video» dell'editor TOUR.
 *
 * Sta **accanto** all'esportazione PNG e non dentro: la Story PNG resta un
 * prodotto separato, e il video non entra nel pacchetto ZIP, che conserva il
 * suo contratto — Post PNG, Story PNG, caption. Le due cose hanno lo stesso
 * contenuto e lo stesso pre-flight, ma sono azioni diverse, con esiti diversi.
 *
 * Mostra, in quest'ordine di importanza: **se il browser può produrre l'MP4**
 * (verificato, non supposto), l'anteprima animata, l'esportazione con il suo
 * stato e il suo annullamento, e — quando qualcosa non va — un messaggio che
 * dice cosa non è riuscito e cosa resta a posto.
 *
 * L'anteprima e il file escono dalla **stessa composizione**: `statoAlTempo`
 * dice che cosa c'è a un istante, `componiFotogramma` lo disegna. Qui il tempo
 * lo detta un orologio di anteprima (`requestAnimationFrame`, che in una scheda
 * nascosta si ferma — ed è accettabile per un'anteprima); l'esportazione i
 * suoi istanti li calcola, e non ne ha bisogno.
 *
 * @param {object} props
 * @param {object} props.contenuto  la bozza aperta
 * @param {{cover: string|null, story: string|null}} props.sorgenti
 * @param {boolean} [props.disabilitato]  un'altra operazione tiene la bozza
 * @param {(occupato: boolean) => void} [props.onOccupato]
 * @param {(cosa: string) => {ok: boolean, messaggio?: string}} [props.primaDiEsportare]
 * @param {object} [props.deps]  punti di sostituzione per le prove
 */
export default function StoryVideoTour({ contenuto, sorgenti, disabilitato = false, onOccupato, primaDiEsportare, deps }) {
  const video = useExportVideo({ contenuto, sorgenti, onOccupato, primaDiEsportare, deps });
  const { capacita, stato, anteprima } = video;

  /*
   * L'anteprima e l'export fotografano la bozza com'era **al clic** (vedi
   * `useExportVideo`) e ne portano la chiave. Se la bozza cambia dopo, l'anteprima
   * resta com'è e lo dice, e un export riuscito dice a quale versione si riferisce:
   * mostrare come «attuale» il video di un testo che nessuno ha più davanti
   * sarebbe peggio di nessuna anteprima.
   */
  const chiave = useMemo(() => chiaveRichiesta(contenuto, sorgenti), [contenuto, sorgenti]);
  const superata = Boolean(anteprima) && anteprima.chiave !== chiave;
  const apri = () => video.apriAnteprima();

  const supportato = capacita?.supportato === true;
  const nonSupportato = capacita?.supportato === false;
  const bloccato = disabilitato || video.inCorso;
  const conControllo = ["bloccata", "da-confermare"].includes(stato.fase) ? stato.controllo : null;

  return (
    <section className="border border-[var(--border-on-dark)] p-4" data-parte="story-video">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h4 className="font-button text-[10px] uppercase tracking-[0.22em] text-[var(--accent-soft)]">
          Story video
        </h4>
        <span className="font-button text-[10px] uppercase tracking-[0.2em] text-granite-mist/40">
          MP4 verticale 1080×1920 · fino a {DURATA_MASSIMA} s · senza audio
        </span>
      </div>

      <p className="mb-3 font-body text-[11px] leading-snug text-granite-mist/55">
        La Story in movimento: stessi testi, stessi dati e stessa fotografia della Story PNG, con
        i testi che entrano uno dopo l&apos;altro. È un export <strong>separato</strong>: la Story PNG
        non cambia e il video non entra nel pacchetto ZIP.
      </p>

      <p
        className="mb-3 font-body text-xs"
        data-capacita={capacita === null ? "in-verifica" : supportato ? "disponibile" : "non-disponibile"}
        style={{ color: nonSupportato ? "#E2857A" : undefined }}
      >
        {capacita === null && "Verifica della codifica MP4 in questo browser…"}
        {supportato && "Codifica MP4 H.264 disponibile in questo browser."}
        {nonSupportato &&
          `L'MP4 non è disponibile in questo browser: ${capacita.motivo}. La Story PNG, il Post e il pacchetto restano disponibili.`}
      </p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-video="anteprima"
          onClick={apri}
          disabled={bloccato}
          className="btn-mech inline-flex items-center gap-2 border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] disabled:opacity-40"
        >
          <Play size={13} aria-hidden="true" />
          {anteprima ? "Aggiorna l'anteprima" : "Anteprima animata"}
        </button>
        <button
          type="button"
          data-video="esporta"
          onClick={() => video.esporta()}
          disabled={bloccato || !supportato}
          className="btn-mech inline-flex items-center gap-2 bg-[var(--cta)] px-3 py-2 text-xs text-[var(--cta-text)] disabled:opacity-50"
        >
          <Clapperboard size={14} aria-hidden="true" />
          Esporta MP4
        </button>
        {video.inCorso && (
          <button
            type="button"
            data-video="annulla"
            onClick={video.annulla}
            className="btn-mech inline-flex items-center gap-1.5 border border-[#C0453B] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] text-[#E2857A]"
          >
            <XCircle size={13} aria-hidden="true" />
            Annulla
          </button>
        )}
      </div>

      <Stato stato={stato} video={video} chiaveAttuale={chiave} />

      {conControllo && (
        <div className="mb-3" data-video-controllo={stato.fase}>
          <PannelloPreflight rapporto={[{ quale: "video", esito: conControllo }]} />
          {stato.fase === "da-confermare" && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                data-video="comunque"
                onClick={() => video.esporta({ conferma: { impronta: conControllo.impronta } })}
                disabled={bloccato}
                className="btn-mech border px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] disabled:opacity-40"
                style={{ borderColor: COLORI.verdeChiaro, color: COLORI.verdeChiaro }}
              >
                Esporta comunque
              </button>
              <button
                type="button"
                data-video="chiudi"
                onClick={video.chiudi}
                className="btn-mech border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em]"
              >
                Annulla
              </button>
            </div>
          )}
        </div>
      )}

      {anteprima && (
        <div className="mt-4" data-video-anteprima="aperta">
          {superata && (
            <p className="mb-2 font-body text-xs" data-anteprima-superata="sì" style={{ color: "#E2857A" }}>
              La bozza è cambiata dopo aver preparato questa anteprima: mostra la versione precedente.
              Usa «Aggiorna l&apos;anteprima».
            </p>
          )}
          <PlayerVideo risorse={anteprima.risorse} timeline={anteprima.timeline} />
          {anteprima.controllo?.avvisi?.length > 0 && (
            <PannelloPreflight rapporto={[{ quale: "video", esito: anteprima.controllo }]} />
          )}
          <button
            type="button"
            data-video="chiudi-anteprima"
            onClick={video.chiudiAnteprima}
            disabled={video.inCorso}
            className="btn-mech mt-3 border border-[var(--border-on-dark)] px-3 py-2 font-button text-[10px] uppercase tracking-[0.16em] disabled:opacity-40"
          >
            Chiudi l&apos;anteprima
          </button>
        </div>
      )}
    </section>
  );
}

/** Lo stato dell'ultima azione, in una riga che una prova può leggere. */
function Stato({ stato, video, chiaveAttuale }) {
  const { fase } = stato;
  if (fase === "inattiva" || fase === "anteprima" || fase === "bloccata" || fase === "da-confermare") {
    if (fase === "bloccata") {
      return (
        <p className="mb-2 font-body text-xs" data-video-stato="bloccata" style={{ color: "#E2857A" }}>
          {stato.scopo === "anteprima" ? "L'anteprima non si può preparare" : "Il video non può partire"}: il pre-flight ha trovato
          un problema.
        </p>
      );
    }
    if (fase === "da-confermare") {
      return (
        <p className="mb-2 font-body text-xs text-granite-mist/70" data-video-stato="da-confermare">
          Il pre-flight segnala degli avvisi. Non bloccano il video, ma vanno superati consapevolmente.
        </p>
      );
    }
    return null;
  }
  if (fase === "analisi") {
    return (
      <p className="mb-2 font-body text-xs text-granite-mist/70" data-video-stato="analisi">
        {stato.dettaglio === "cattura" ? DESCRIZIONE_FASE_VIDEO.cattura : DESCRIZIONE_FASE_VIDEO.analisi}
      </p>
    );
  }
  if (fase === "cattura") {
    return (
      <p className="mb-2 font-body text-xs text-granite-mist/70" data-video-stato="cattura">
        {DESCRIZIONE_FASE_VIDEO.cattura}
      </p>
    );
  }
  if (fase === "codifica") {
    return (
      <p className="mb-2 font-body text-xs text-granite-mist/70" data-video-stato="codifica" role="status">
        {DESCRIZIONE_FASE_VIDEO.codifica} {stato.fatti}/{stato.totale}
      </p>
    );
  }
  if (fase === "finalizzazione") {
    return (
      <p className="mb-2 font-body text-xs text-granite-mist/70" data-video-stato="finalizzazione" role="status">
        {DESCRIZIONE_FASE_VIDEO.finalizzazione}
      </p>
    );
  }
  if (fase === "riuscita") {
    return (
      <p className="mb-2 font-body text-xs" data-video-stato="riuscita" data-file={stato.nome} role="status" style={{ color: COLORI.verdeChiaro }}>
        {stato.nome} · {dimensioneLeggibile(stato.byte)} · {String(stato.durata).replace(".", ",")} s ·{" "}
        {stato.fotogrammi} fotogrammi · codificato in {(stato.ms / 1000).toFixed(1).replace(".", ",")} s
        {stato.chiave && stato.chiave !== chiaveAttuale && (
          <span data-video-versione="precedente" style={{ color: "#E2857A" }}>
            {" "}
            · La bozza è cambiata dopo il clic: il file è la versione al momento dell&apos;export.
          </span>
        )}
        <button
          type="button"
          data-video="chiudi"
          onClick={video.chiudi}
          className="ml-3 underline underline-offset-2"
        >
          Chiudi
        </button>
      </p>
    );
  }
  if (fase === "annullata") {
    return (
      <p className="mb-2 font-body text-xs text-granite-mist/70" data-video-stato="annullata" role="status">
        {stato.scopo === "anteprima" ? "Anteprima annullata." : "Esportazione annullata: nessun file è stato scaricato."}
      </p>
    );
  }
  if (fase === "errore") {
    return (
      <p className="mb-2 font-body text-xs" data-video-stato="errore" data-codice={stato.codice} role="alert" style={{ color: "#E2857A" }}>
        {stato.messaggio}
      </p>
    );
  }
  if (fase === "ostacolo") {
    return (
      <p className="mb-2 font-body text-xs" data-video-stato="ostacolo" style={{ color: "#E2857A" }}>
        {stato.messaggio}
      </p>
    );
  }
  return null;
}

/**
 * Il lettore dell'anteprima.
 *
 * Disegna con **`componiFotogramma`**, la stessa funzione dell'esportazione, su
 * un canvas a misura piena mostrato in piccolo. Il tempo avanza con
 * `requestAnimationFrame`: è l'anteprima, e se la scheda è nascosta si ferma;
 * il file, che calcola i propri istanti, no.
 */
function PlayerVideo({ risorse, timeline }) {
  const canvas = useRef(null);
  const [t, setT] = useState(0);
  const [inRiproduzione, setInRiproduzione] = useState(true);
  const tRif = useRef(0);
  tRif.current = t;

  // Ogni istante si disegna con la composizione condivisa.
  useEffect(() => {
    const ctx = canvas.current?.getContext?.("2d");
    if (!ctx) return;
    componiFotogramma(ctx, statoAlTempo(timeline, t), risorse);
  }, [t, risorse, timeline]);

  // Il tempo dell'anteprima: un orologio, a ciclo.
  useEffect(() => {
    if (!inRiproduzione) return undefined;
    let id = 0;
    let partenza = performance.now();
    let base = tRif.current >= timeline.durata ? 0 : tRif.current;
    const passo = (ora) => {
      let nuovo = base + (ora - partenza) / 1000;
      if (nuovo >= timeline.durata) {
        // Riparte dall'inizio: l'ultimo fotogramma è già la composizione completa.
        partenza = ora;
        base = 0;
        nuovo = 0;
      }
      setT(nuovo);
      id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
  }, [inRiproduzione, timeline.durata]);

  return (
    <div data-player-video="sì">
      <div className="mb-2 mx-auto" style={{ width: 270, maxWidth: "100%" }}>
        <canvas
          ref={canvas}
          width={risorse.larghezza}
          height={risorse.altezza}
          aria-label="Anteprima animata della Story video"
          data-istante={t.toFixed(3)}
          style={{ width: "100%", height: "auto", aspectRatio: "9 / 16", background: COLORI.fondo, display: "block" }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-video="play-pausa"
          onClick={() => setInRiproduzione((v) => !v)}
          className="btn-mech inline-flex items-center gap-1.5 border border-[var(--border-on-dark)] px-2.5 py-1.5 font-button text-[10px] uppercase tracking-[0.16em]"
        >
          {inRiproduzione ? <Pause size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
          {inRiproduzione ? "Pausa" : "Riproduci"}
        </button>
        <button
          type="button"
          data-video="riavvia"
          onClick={() => {
            setT(0);
            setInRiproduzione(true);
          }}
          className="btn-mech inline-flex items-center gap-1.5 border border-[var(--border-on-dark)] px-2.5 py-1.5 font-button text-[10px] uppercase tracking-[0.16em]"
        >
          <RotateCcw size={12} aria-hidden="true" />
          Dall&apos;inizio
        </button>
        <input
          type="range"
          aria-label="Istante dell'anteprima"
          min={0}
          max={timeline.fotogrammi - 1}
          step={1}
          value={Math.min(timeline.fotogrammi - 1, Math.round(t * FPS))}
          onChange={(e) => {
            setInRiproduzione(false);
            setT(Number(e.target.value) / FPS);
          }}
          className="min-w-[10rem] flex-1"
        />
        <span className="font-body text-[11px] tabular-nums text-granite-mist/55">
          {t.toFixed(1).replace(".", ",")} / {String(timeline.durata).replace(".", ",")} s
        </span>
      </div>
    </div>
  );
}
