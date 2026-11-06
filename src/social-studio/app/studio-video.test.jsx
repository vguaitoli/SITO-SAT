import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { creaArchivioMemoria } from "../fondamenta/archivio";
import { tagVuoti } from "../media/libreria";
import { accendiAmbienteGrafico, spegniAmbienteGrafico } from "./ambiente-di-prova";
import { guardieOccupate, guardieSporche } from "./transizione";
import Studio from "./Studio";

/**
 * La Story video dentro lo **Studio vero**.
 *
 * Il file prova ciò che nessun test di componente può dire: che la guardia di
 * 6.3O — l'«occupato» che trattiene cambio di rubrica e navigazione — tenga
 * davvero per tutta la codifica e si liberi davvero dopo ogni uscita, con
 * l'editor, il registro e la sentinella veri attorno. La preparazione dei
 * livelli e il codificatore sono finti e pilotati da cancelli: sono del browser,
 * e si provano nel browser.
 */

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const sede = vi.hoisted(() => ({ archivio: null }));

/** Il mondo del video, pilotabile dalle prove. */
const video = vi.hoisted(() => ({
  capacita: { supportato: true, configurazione: { codec: "avc1.640028", width: 1080, height: 1920 } },
  /** Se impostato, la codifica aspetta questa promessa. */
  gateCodifica: null,
  gateAnalisi: null,
  esitoCodifica: "fatto",
  erroreCodifica: null,
  scaricati: [],
  rilasciate: 0,
  segnali: [],
}));

vi.mock("@/content/TinaContentProvider", () => ({
  useSiteContent: () => ({
    tours: [{ slug: "prova-di-contratto", name: "Prova Di Contratto", type: "Enduro", descrizione: "Testo.", prezzo: "100 €", km: "50 km", durata: "1 Giorno", livello: "Facile", periodo: "Aprile", interesse: "Luogo" }],
    events: [],
    SITE: { url: "https://esempio.test", whatsapp: "+39 000" },
    TOUR_GROUP: {},
  }),
}));

vi.mock("./ContestoArchivio", async (importaOriginale) => {
  const vero = await importaOriginale();
  return { ...vero, FornitoreArchivio: (props) => <vero.FornitoreArchivio {...props} archivio={sede.archivio} /> };
});
vi.mock("./StressTest", () => ({ default: () => <div data-stress="1" /> }));
vi.mock("./StatoArchivio", () => ({ default: () => <div data-archivio="1" /> }));

// La preparazione dei livelli: finta, ma coerente con la bozza che riceve.
vi.mock("./preparazione-video", async () => {
  const { costruisciTimeline: costruisci } = await import("../design/tour-video");
  return {
    analizzaVideo: vi.fn(async ({ sorgenti, segnale }) => {
      if (video.gateAnalisi) await video.gateAnalisi;
      if (segnale?.annullato) return { stato: "annullata", rilascia: () => { video.rilasciate += 1; } };
      const sorgente = sorgenti.story || sorgenti.cover;
      const gruppi = ["intestazione", "kicker", "titolo", "claim", "dati", "cta", "marchio"];
      return {
        stato: "pronta",
        problemi: [],
        renderer: { pronto: true },
        evidenze: { formato: "story", misureInSospeso: 0, foto: sorgente ? { sorgente, stato: "caricata", larghezza: 2400, altezza: 2600 } : null },
        claim: { testo: "", corpo: null },
        presenti: gruppi,
        timeline: costruisci(gruppi, { celle: 2 }),
        catturaLivelli: async () => ({ larghezza: 1080, altezza: 1920, foto: null, telaio: null, livelli: {}, celle: 2 }),
        rilascia: () => { video.rilasciate += 1; },
      };
    }),
  };
});

vi.mock("../motori/video/codifica", async (importaOriginale) => {
  const vero = await importaOriginale();
  return {
    ...vero,
    capacitaCodifica: vi.fn(async () => video.capacita),
    codificaVideo: vi.fn(async ({ segnale, onAvanzamento }) => {
      video.segnali.push(segnale);
      // Come la codifica vera: dichiara subito l'inizio del lavoro.
      onAvanzamento?.({ fase: "codifica", fatti: 0, totale: 396 });
      if (video.gateCodifica) await video.gateCodifica;
      if (video.erroreCodifica) throw new vero.ErroreVideo("codifica", video.erroreCodifica);
      if (segnale.annullato || video.esitoCodifica === "annullato") return { esito: "annullato" };
      return { esito: "fatto", byte: new Uint8Array(1024), fotogrammi: 396 };
    }),
  };
});

vi.mock("../motori/export/cattura", async (importaOriginale) => {
  const vero = await importaOriginale();
  return { ...vero, scarica: (blob, nome) => video.scaricati.push({ nome, tipo: blob.type, byte: blob.size }) };
});

let contenitore;
let radice;
let router;

beforeEach(() => {
  accendiAmbienteGrafico();
  video.capacita = { supportato: true, configurazione: { codec: "avc1.640028", width: 1080, height: 1920 } };
  video.gateCodifica = null;
  video.gateAnalisi = null;
  video.esitoCodifica = "fatto";
  video.erroreCodifica = null;
  video.scaricati = [];
  video.rilasciate = 0;
  video.segnali = [];
  contenitore = document.createElement("div");
  document.body.appendChild(contenitore);
  radice = createRoot(contenitore);
});
afterEach(() => {
  act(() => radice.unmount());
  contenitore.remove();
  spegniAmbienteGrafico();
  sede.archivio = null;
  router = null;
});

const respiro = async () => {
  await act(async () => {
    for (let i = 0; i < 14; i += 1) await Promise.resolve();
  });
};
const cancello = () => {
  let apri;
  const promessa = new Promise((r) => {
    apri = r;
  });
  return { promessa, apri };
};

async function monta(archivio) {
  sede.archivio = archivio;
  router = createMemoryRouter(
    [
      { path: "/admin/social", element: <Studio /> },
      { path: "/altrove", element: <div data-pagina="altrove" /> },
    ],
    { initialEntries: ["/admin/social"] },
  );
  await act(async () => radice.render(<RouterProvider router={router} />));
  await respiro();
}

const q = (sel) => contenitore.querySelector(sel);
const qa = (sel) => [...contenitore.querySelectorAll(sel)];
const testo = () => contenitore.textContent || "";
const dialogo = () => q('[data-transizione="dialogo"]');
const attesa = () => q('[data-transizione="attesa"]');
const percorso = () => router.state.location.pathname;
const clic = async (el) => {
  expect(el, "elemento da cliccare").toBeTruthy();
  await act(async () => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await respiro();
};
const bottone = (nome) => qa("button").find((b) => (b.textContent || "").trim().toLowerCase().includes(nome.toLowerCase()));
const stato = () => q("[data-video-stato]")?.getAttribute("data-video-stato") ?? null;
const vid = (v) => q(`[data-video="${v}"]`);
const campo = (etichetta) => qa("input, textarea").find((i) => i.getAttribute("aria-label") === etichetta);

async function bozzaConFoto(archivio) {
  for (const nome of ["cover.webp", "story.webp"]) {
    await archivio.salvaBlob("immagine", new Blob(["x"], { type: "image/webp" }), {
      nome, tipoMime: "image/webp", larghezza: 2400, altezza: 2600, tag: tagVuoti(),
    });
  }
  await monta(archivio);
  await clic(q('[data-rubrica="tour"] button'));
  const select = q("select");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, "prova-di-contratto");
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await respiro();
  await clic(bottone("Crea bozza dal tour"));
  await clic(q('[data-rubrica-slot="tour"] [data-slot="story"]'));
  await clic(qa("button[title]").find((x) => (x.getAttribute("title") || "").startsWith("story.webp")));
  await clic(bottone("Assegna la foto selezionata"));
  const scrivi = async (et, v) => {
    const el = campo(et);
    await act(async () => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await respiro();
  };
  await scrivi("CTA", "Scopri il tour");
  // Salvata: l'editor è pulito, e quindi «sporco» non c'entra con ciò che si prova.
  await clic(qa("button").find((b) => (b.textContent || "").trim() === "Salva"));
  expect(guardieSporche()).toHaveLength(0);
}

describe("il video nell'editor TOUR", () => {
  it("la sezione «Story video» c'è, distinta dall'esportazione PNG, e dice cosa è", async () => {
    await bozzaConFoto(creaArchivioMemoria());
    const sezione = q('[data-parte="story-video"]');
    expect(sezione).toBeTruthy();
    expect(sezione.textContent).toMatch(/MP4 verticale 1080×1920/);
    expect(sezione.textContent).toMatch(/non entra nel pacchetto ZIP/);
    // L'esportazione PNG resta dov'è, con i suoi tre gesti.
    for (const g of ["post", "story", "pacchetto"]) expect(q(`[data-export="${g}"]`)).toBeTruthy();
    // E il pacchetto non menziona il video: conserva il suo contratto.
    expect(q('[data-parte="export-tour"]').textContent).not.toMatch(/mp4|video/i);
  });

  it("senza capacità: lo dice, spegne l'MP4, e PNG e resto dello Studio funzionano", async () => {
    video.capacita = { supportato: false, motivo: "questo browser non ha WebCodecs (VideoEncoder/VideoFrame)" };
    const archivio = creaArchivioMemoria();
    await bozzaConFoto(archivio);
    expect(q("[data-capacita]").getAttribute("data-capacita")).toBe("non-disponibile");
    expect(testo()).toMatch(/L'MP4 non è disponibile in questo browser: questo browser non ha WebCodecs/);
    expect(vid("esporta").disabled).toBe(true);
    // PNG: i tre gesti sono accesi.
    for (const g of ["post", "story", "pacchetto"]) expect(q(`[data-export="${g}"]`).disabled).toBe(false);
    // L'editor continua a lavorare: si cambia rubrica senza ostacoli.
    await clic(q('[data-rubrica="eventi"] button'));
    expect(q("header").textContent).toContain("EVENTI");
    expect(attesa()).toBeNull();
  });
});

describe("durante la codifica la guardia trattiene: bozza PULITA, quindi non è «sporco»", () => {
  it("cambio rubrica: non parte, c'è l'avviso; a export finito, il cambio riesce", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaConFoto(archivio);
    const g = cancello();
    video.gateCodifica = g.promessa;
    await clic(vid("esporta"));
    expect(stato()).toBe("codifica");
    expect(guardieSporche()).toHaveLength(0);
    expect(guardieOccupate()).toHaveLength(1);

    await clic(q('[data-rubrica="eventi"] button'));
    expect(dialogo()).toBeNull();
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();
    expect(q("header").textContent).toContain("TOUR");
    expect(q('[data-editor="tour"]')).toBeTruthy();

    await act(async () => g.apri());
    await respiro();
    expect(video.scaricati).toHaveLength(1);
    expect(guardieOccupate()).toHaveLength(0);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeNull();

    await clic(q('[data-rubrica="eventi"] button'));
    expect(q("header").textContent).toContain("EVENTI");
  });

  it("navigazione del router: avviso di attesa, «Resta qui» lascia tutto, poi si può uscire", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaConFoto(archivio);
    const g = cancello();
    video.gateCodifica = g.promessa;
    await clic(vid("esporta"));

    await act(async () => { router.navigate("/altrove"); });
    await respiro();
    expect(attesa()).toBeTruthy();
    expect(attesa().dataset.fase).toBe("in-corso");
    expect(dialogo()).toBeNull();
    expect(percorso()).toBe("/admin/social");

    await clic(bottone("Resta qui"));
    expect(attesa()).toBeNull();
    // L'annullamento dell'export resta raggiungibile: è la via d'uscita dichiarata.
    expect(vid("annulla")).toBeTruthy();

    await act(async () => g.apri());
    await respiro();
    await act(async () => { router.navigate("/altrove"); });
    await respiro();
    expect(percorso()).toBe("/altrove");
  });

  it("la preparazione dei livelli è già «occupato»: anche prima della codifica", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaConFoto(archivio);
    const g = cancello();
    video.gateAnalisi = g.promessa;
    await clic(vid("esporta"));
    expect(stato()).toBe("analisi");
    expect(guardieOccupate()).toHaveLength(1);
    await clic(q('[data-rubrica="eventi"] button'));
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();
    await act(async () => g.apri());
    await respiro();
    expect(guardieOccupate()).toHaveLength(0);
  });

  it("mentre il video si codifica la bozza non si modifica e i PNG non partono; e viceversa", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaConFoto(archivio);
    const g = cancello();
    video.gateCodifica = g.promessa;
    await clic(vid("esporta"));
    expect(campo("CTA").disabled).toBe(true);
    for (const x of ["post", "story", "pacchetto"]) expect(q(`[data-export="${x}"]`).disabled, x).toBe(true);
    expect(vid("anteprima").disabled).toBe(true);
    await act(async () => g.apri());
    await respiro();
    expect(campo("CTA").disabled).toBe(false);
    for (const x of ["post", "story", "pacchetto"]) expect(q(`[data-export="${x}"]`).disabled, x).toBe(false);
  });
});

describe("la guardia si libera sempre", () => {
  const passaPerLaGuardia = async () => {
    // Dopo ogni uscita: niente occupato, e la rubrica si cambia.
    expect(guardieOccupate()).toHaveLength(0);
    await clic(q('[data-rubrica="eventi"] button'));
    expect(q("header").textContent).toContain("EVENTI");
  };

  it("dopo un successo", async () => {
    await bozzaConFoto(creaArchivioMemoria());
    await clic(vid("esporta"));
    expect(stato()).toBe("riuscita");
    expect(video.scaricati).toEqual([{ nome: "prova-di-contratto-story-video.mp4", tipo: "video/mp4", byte: 1024 }]);
    await passaPerLaGuardia();
  });

  it("dopo un errore della codifica: messaggio comprensibile, nessun download", async () => {
    await bozzaConFoto(creaArchivioMemoria());
    video.erroreCodifica = "il codificatore H.264 si è fermato: avaria";
    await clic(vid("esporta"));
    expect(stato()).toBe("errore");
    expect(testo()).toMatch(/La codifica del video non è riuscita: il codificatore H\.264 si è fermato: avaria/);
    expect(video.scaricati).toEqual([]);
    await passaPerLaGuardia();
  });

  it("dopo un annullamento: nessun download, e un export successivo riesce", async () => {
    await bozzaConFoto(creaArchivioMemoria());
    const g = cancello();
    video.gateCodifica = g.promessa;
    await clic(vid("esporta"));
    await clic(vid("annulla"));
    expect(video.segnali[0].annullato).toBe(true);
    await act(async () => g.apri());
    await respiro();
    expect(stato()).toBe("annullata");
    expect(video.scaricati).toEqual([]);
    expect(guardieOccupate()).toHaveLength(0);

    video.gateCodifica = null;
    await clic(vid("esporta"));
    expect(stato()).toBe("riuscita");
    expect(video.scaricati).toHaveLength(1);
    await passaPerLaGuardia();
  });

  it("dopo un annullamento durante la preparazione", async () => {
    await bozzaConFoto(creaArchivioMemoria());
    const g = cancello();
    video.gateAnalisi = g.promessa;
    await clic(vid("esporta"));
    await clic(vid("annulla"));
    await act(async () => g.apri());
    await respiro();
    expect(stato()).toBe("annullata");
    expect(video.scaricati).toEqual([]);
    expect(video.rilasciate).toBeGreaterThan(0);
    await passaPerLaGuardia();
  });
});

describe("la bozza resta al suo posto", () => {
  it("l'export non tocca l'archivio: la bozza salvata si ritrova identica rimontando lo Studio", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaConFoto(archivio);
    const prima = JSON.stringify(await Promise.all((await archivio.elenca({ categoria: "tour" })).map((r) => archivio.leggi(r.id))));
    await clic(vid("esporta"));
    expect(stato()).toBe("riuscita");
    const dopo = JSON.stringify(await Promise.all((await archivio.elenca({ categoria: "tour" })).map((r) => archivio.leggi(r.id))));
    expect(dopo).toBe(prima);

    act(() => radice.unmount());
    radice = createRoot(contenitore);
    await monta(archivio);
    await clic(q('[data-rubrica="tour"] button'));
    expect(qa('[data-elenco="bozze-tour"] li').length).toBe(1);
    // La bozza ritrovata si riapre, e con lei la sezione del video.
    await clic(qa('[data-elenco="bozze-tour"] li button').find((b) => b.textContent.trim() === "Apri"));
    expect(q('[data-parte="story-video"]')).toBeTruthy();
    expect(q("[data-capacita]").getAttribute("data-capacita")).toBe("disponibile");
  });

  it("senza fotografia il pre-flight spiega il problema PRIMA della codifica", async () => {
    await monta(creaArchivioMemoria());
    await clic(q('[data-rubrica="tour"] button'));
    const select = q("select");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, "prova-di-contratto");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await respiro();
    await clic(bottone("Crea bozza dal tour"));
    await clic(vid("esporta"));
    expect(stato()).toBe("bloccata");
    expect(q("[data-video-controllo]").textContent).toMatch(/Nessuna fotografia utilizzabile per la Story/);
    expect(video.scaricati).toEqual([]);
    expect(guardieOccupate()).toHaveLength(0);
  });
});
