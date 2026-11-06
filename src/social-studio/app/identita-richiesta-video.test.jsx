import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { costruisciTimeline } from "../design/tour-video";
import { contenutoVuoto } from "../fondamenta/schema";
import { accendiAmbienteGrafico, spegniAmbienteGrafico } from "./ambiente-di-prova";
import StoryVideoTour from "./StoryVideoTour";
import { nomeFileVideoTour } from "./video-tour";

/**
 * L'identità della richiesta video (6.3Q.1).
 *
 * Preparazione e codifica durano secondi, e la bozza può cambiare in mezzo. La
 * politica dichiarata in `useExportVideo` è: **la richiesta è la fotografia
 * dell'intera bozza al clic**. Qui si prova, con promesse controllate, che
 * pixel, pre-flight, conferme e nome del file nascano tutti da quella
 * fotografia — mai metà A e metà B — per l'export e per l'anteprima.
 *
 * Il pre-flight è quello vero; la preparazione dei livelli e il codificatore
 * sono finti e **restano fermi** finché la prova non apre il loro cancello.
 */

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ritaglio = (id) => ({ idBlob: id, zoom: 1, x: 0.5, y: 0.5, specchiata: false });
const BASE = (() => {
  const b = contenutoVuoto({ categoria: "tour", formato: "post" });
  return {
    ...b,
    fattuali: { ...b.fattuali, categoria: "Enduro", durata: "2 Giorni", livello: "Avanzato" },
    media: { cover: null, esperienza: [], sfondi: { tourStory: ritaglio("b-story") } },
  };
})();
/** Una bozza con un titolo (il nome del file lo ricorda) e, se serve, altri campi editoriali. */
const bozzaDi = (titolo, editoriale = {}) => ({
  ...BASE,
  fattuali: { ...BASE.fattuali, nome: titolo },
  editoriale: { ...BASE.editoriale, titoloBreve: titolo, claim: "Un claim di prova", cta: "Scopri il tour", ...editoriale },
});
const A = bozzaDi("Barbagia Trail");
const B = bozzaDi("Gennargentu Wild");
const SORGENTI_A = { cover: null, story: "a.webp" };
const SORGENTI_B = { cover: null, story: "b.webp" };
const NOME_A = "barbagia-trail-story-video.mp4";
const NOME_B = "gennargentu-wild-story-video.mp4";

const GRUPPI = ["intestazione", "kicker", "titolo", "claim", "dati", "cta", "marchio"];
const TIMELINE = costruisciTimeline(GRUPPI, { celle: 2 });
const RISORSE = { larghezza: 1080, altezza: 1920, foto: null, telaio: null, livelli: {}, celle: 2 };
const CAPACE = { supportato: true };

let contenitore;
let radice;
let eventi;
beforeEach(() => {
  accendiAmbienteGrafico();
  contenitore = document.createElement("div");
  document.body.appendChild(contenitore);
  radice = createRoot(contenitore);
  eventi = [];
});
afterEach(() => {
  act(() => radice.unmount());
  contenitore.remove();
  spegniAmbienteGrafico();
  vi.restoreAllMocks();
});

const respiro = async (giri = 8) => {
  await act(async () => {
    for (let i = 0; i < giri; i += 1) await Promise.resolve();
  });
};
const q = (sel) => contenitore.querySelector(sel);
const stato = () => q("[data-video-stato]")?.getAttribute("data-video-stato") ?? null;
const btn = (v) => q(`[data-video="${v}"]`);
const clic = async (el) => {
  expect(el).toBeTruthy();
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await respiro();
};
const cancello = () => {
  let apri;
  const promessa = new Promise((r) => {
    apri = r;
  });
  return { promessa, apri };
};
const apriE = async (c) => {
  await act(async () => c.apri());
  await respiro();
};

/**
 * L'analisi che il renderer darebbe **per ciò che riceve**: le evidenze della
 * fotografia seguono la sorgente ricevuta, il claim segue il testo ricevuto.
 */
const analisiPer = ({ contenuto, sorgenti }, over = {}) => ({
  stato: "pronta",
  problemi: [],
  renderer: { pronto: true },
  evidenze: {
    formato: "story",
    misureInSospeso: 0,
    foto: { sorgente: sorgenti.story, stato: "caricata", larghezza: 2400, altezza: 2600 },
  },
  claim: { testo: contenuto.editoriale.claim, corpo: 34 },
  presenti: GRUPPI,
  timeline: TIMELINE,
  catturaLivelli: vi.fn(async () => RISORSE),
  rilascia: vi.fn(),
  ...over,
});

/** Le dipendenze: registrano che cosa ricevono e dove possono essere fermate. */
function dipendenze({ gateAnalisi, gateCodifica, over = () => ({}) } = {}) {
  const d = {
    richieste: [],
    capacitaCodifica: vi.fn(async () => CAPACE),
    analizzaVideo: vi.fn(async (richiesta) => {
      // Si registra una copia di ciò che si riceve: la prova non deve dipendere da chi lo modifica dopo.
      d.richieste.push({ titolo: richiesta.contenuto.editoriale.titoloBreve, story: richiesta.sorgenti.story, cta: richiesta.contenuto.editoriale.cta });
      if (gateAnalisi) await gateAnalisi.promessa;
      return analisiPer(richiesta, over(richiesta));
    }),
    codificaVideo: vi.fn(async () => {
      eventi.push("codifica");
      if (gateCodifica) await gateCodifica.promessa;
      return { esito: "fatto", byte: new Uint8Array(2 * 1024 * 1024), fotogrammi: 396 };
    }),
    scarica: vi.fn((_blob, nome) => eventi.push(`scarica:${nome}`)),
    adesso: (() => {
      let t = 0;
      return () => (t += 1500);
    })(),
  };
  return d;
}

async function monta({ deps, contenuto = A, sorgenti = SORGENTI_A } = {}) {
  const occupato = vi.fn((v) => eventi.push(`occupato:${v}`));
  const rendi = (c, s) => <StoryVideoTour contenuto={c} sorgenti={s} deps={deps} onOccupato={occupato} />;
  await act(async () => radice.render(rendi(contenuto, sorgenti)));
  await respiro();
  return { occupato, cambia: (c, s) => act(async () => radice.render(rendi(c, s))) };
}

const scaricati = () => eventi.filter((e) => e.startsWith("scarica:"));

describe("export: la richiesta è la fotografia della bozza al clic", () => {
  it("cambio di bozza durante la preparazione: pixel, pre-flight e nome sono tutti di A", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const { cambia } = await monta({ deps });

    await clic(btn("esporta")); // A: l'analisi è ferma al cancello
    expect(stato()).toBe("analisi");
    await cambia(B, SORGENTI_B); // la bozza diventa B mentre si prepara A
    await apriE(gate);

    expect(deps.richieste).toEqual([{ titolo: "Barbagia Trail", story: "a.webp", cta: "Scopri il tour" }]);
    expect(scaricati()).toEqual([`scarica:${NOME_A}`]);
    expect(eventi).not.toContain(`scarica:${NOME_B}`);
    expect(stato()).toBe("riuscita");
    expect(q("[data-video-stato]").getAttribute("data-file")).toBe(NOME_A);
  });

  it("A non passa il pre-flight, B sì: si giudica A, quindi non si codifica né si scarica niente", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const senzaCta = bozzaDi("Barbagia Trail", { cta: "" });
    const { cambia } = await monta({ deps, contenuto: senzaCta });

    await clic(btn("esporta"));
    await cambia(B, SORGENTI_B); // B sarebbe in regola
    await apriE(gate);

    expect(stato()).toBe("bloccata");
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(scaricati()).toEqual([]);
  });

  it("A è in regola, B non lo è: si esporta A (è ciò che si è chiesto), col suo nome", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const { cambia } = await monta({ deps });

    await clic(btn("esporta"));
    await cambia(bozzaDi("Gennargentu Wild", { cta: "" }), SORGENTI_B);
    await apriE(gate);

    expect(stato()).toBe("riuscita");
    expect(scaricati()).toEqual([`scarica:${NOME_A}`]);
  });

  it("cambio durante la codifica: il nome resta quello della richiesta", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateCodifica: gate });
    const { cambia } = await monta({ deps });

    await clic(btn("esporta"));
    expect(eventi).toContain("codifica"); // la codifica è partita ed è ferma
    await cambia(B, SORGENTI_B);
    await apriE(gate);

    expect(scaricati()).toEqual([`scarica:${NOME_A}`]);
  });

  it("cambio della sola fotografia: l'analisi e il pre-flight vedono la sorgente di A, e l'export riesce", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const { cambia } = await monta({ deps });

    await clic(btn("esporta"));
    await cambia(A, SORGENTI_B); // stesso testo, un'altra fotografia
    await apriE(gate);

    expect(deps.richieste[0].story).toBe("a.webp");
    expect(stato()).toBe("riuscita");
    expect(scaricati()).toEqual([`scarica:${NOME_A}`]);
  });

  it("modifica sul posto del contenuto durante la preparazione: la richiesta è una copia, il nome è quello al clic", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const vivo = structuredClone(A);
    await monta({ deps, contenuto: vivo });

    await clic(btn("esporta"));
    vivo.editoriale.titoloBreve = "Titolo Mutato Sul Posto"; // nessun nuovo oggetto: lo stesso, cambiato
    vivo.editoriale.cta = "";
    await apriE(gate);

    expect(deps.richieste[0].titolo).toBe("Barbagia Trail");
    expect(stato()).toBe("riuscita");
    expect(scaricati()).toEqual([`scarica:${NOME_A}`]);
  });

  it("l'esito dice a quale versione si riferisce: se la bozza è cambiata, lo segnala", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const { cambia } = await monta({ deps });

    await clic(btn("esporta"));
    await cambia(B, SORGENTI_B);
    await apriE(gate);

    expect(q("[data-video-versione='precedente']")).toBeTruthy();
    expect(q("[data-video-stato='riuscita']").textContent).toMatch(/versione al momento dell'export/);
  });

  it("se la bozza non cambia, non c'è nessuna segnalazione", async () => {
    const deps = dipendenze();
    await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("riuscita");
    expect(q("[data-video-versione]")).toBeNull();
  });
});

describe("le conferme valgono per ciò che si esporta", () => {
  // Un claim che entra solo al corpo minimo: un avviso del video, che va confermato.
  const conAvviso = () => ({ claim: { testo: "Un claim di prova", corpo: 26 } });

  it("«Esporta comunque» su A, poi la bozza diventa B durante la preparazione: si esporta A, quello confermato", async () => {
    const deps = dipendenze({ over: conAvviso });
    const { cambia } = await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("da-confermare");

    const gate = cancello();
    deps.analizzaVideo.mockImplementationOnce(async (richiesta) => {
      deps.richieste.push({ titolo: richiesta.contenuto.editoriale.titoloBreve, story: richiesta.sorgenti.story });
      await gate.promessa;
      return analisiPer(richiesta, conAvviso());
    });
    await clic(btn("comunque"));
    await cambia(B, SORGENTI_B);
    await apriE(gate);

    expect(stato()).toBe("riuscita");
    expect(scaricati()).toEqual([`scarica:${NOME_A}`]);
  });

  it("la conferma data per A non autorizza B: se la bozza è cambiata prima del clic, si torna a chiedere", async () => {
    const deps = dipendenze({ over: conAvviso });
    const { cambia } = await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("da-confermare");
    const impronta = q("[data-video-controllo]") && true;
    expect(impronta).toBe(true);

    await cambia(B, SORGENTI_B);
    await clic(btn("comunque")); // porta l'impronta di A

    expect(stato()).toBe("da-confermare"); // B ha un'impronta diversa: nessun lasciapassare
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(scaricati()).toEqual([]);
  });
});

describe("anteprima animata: stessa politica", () => {
  it("la bozza cambia durante la preparazione: l'anteprima è di A, giudicata su A, e lo dice", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const { cambia } = await monta({ deps });

    await clic(btn("anteprima"));
    expect(stato()).toBe("analisi");
    // B non avrebbe il pre-flight a posto: se l'anteprima rileggesse la bozza viva, verrebbe rifiutata.
    await cambia(bozzaDi("Gennargentu Wild", { cta: "" }), SORGENTI_B);
    await apriE(gate);

    expect(deps.richieste).toEqual([{ titolo: "Barbagia Trail", story: "a.webp", cta: "Scopri il tour" }]);
    expect(q("[data-video-anteprima='aperta']")).toBeTruthy();
    expect(q("[data-anteprima-superata='sì']")).toBeTruthy();
  });

  it("A senza CTA, B in regola: l'anteprima è rifiutata sul pre-flight di A", async () => {
    const gate = cancello();
    const deps = dipendenze({ gateAnalisi: gate });
    const { cambia } = await monta({ deps, contenuto: bozzaDi("Barbagia Trail", { cta: "" }) });

    await clic(btn("anteprima"));
    await cambia(B, SORGENTI_B);
    await apriE(gate);

    expect(stato()).toBe("bloccata");
    expect(q("[data-video-anteprima]")).toBeNull();
  });

  it("senza modifiche, l'anteprima non è segnata come superata", async () => {
    const deps = dipendenze();
    await monta({ deps });
    await clic(btn("anteprima"));
    expect(q("[data-video-anteprima='aperta']")).toBeTruthy();
    expect(q("[data-anteprima-superata]")).toBeNull();
  });
});

describe("il nome del file non si rilegge", () => {
  it("nomeFileVideoTour è puro: lo stesso contenuto dà lo stesso nome", () => {
    expect(nomeFileVideoTour(A)).toBe(NOME_A);
    expect(nomeFileVideoTour(B)).toBe(NOME_B);
  });
});
