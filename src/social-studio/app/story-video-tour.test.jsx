import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { costruisciTimeline } from "../design/tour-video";
import { contenutoVuoto } from "../fondamenta/schema";
import { ErroreVideo } from "../motori/video/codifica";
import { accendiAmbienteGrafico, spegniAmbienteGrafico } from "./ambiente-di-prova";
import StoryVideoTour from "./StoryVideoTour";
import { nomeFileVideoTour } from "./video-tour";

/**
 * La sezione «Story video», con dipendenze finte.
 *
 * Il codificatore e il fotografo di livelli sono del browser e si provano nel
 * browser. Qui si prova l'**orchestrazione**: che cosa dice la sezione in ogni
 * stato, quando dichiara «occupato» e quando smette, che cosa rilascia, e che
 * annullare non produca mai un download. Il pre-flight è quello vero.
 */

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ritaglio = (id) => ({ idBlob: id, zoom: 1, x: 0.5, y: 0.5, specchiata: false });
const BOZZA = (() => {
  const b = contenutoVuoto({ categoria: "tour", formato: "post" });
  return {
    ...b,
    fattuali: { ...b.fattuali, nome: "Barbagia Trail", categoria: "Enduro", durata: "2 Giorni", livello: "Avanzato" },
    editoriale: { ...b.editoriale, titoloBreve: "Barbagia Trail", claim: "Un claim di prova", cta: "Scopri il tour" },
    media: { cover: null, esperienza: [], sfondi: { tourStory: ritaglio("b-story") } },
  };
})();
const SORGENTI = { cover: null, story: "story.webp" };
const GRUPPI = ["intestazione", "kicker", "titolo", "claim", "dati", "cta", "marchio"];
const TIMELINE = costruisciTimeline(GRUPPI, { celle: 2 });
const RISORSE = { larghezza: 1080, altezza: 1920, foto: null, telaio: null, livelli: {}, celle: 2 };
const CAPACE = { supportato: true, configurazione: { codec: "avc1.640028", width: 1080, height: 1920 } };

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
  vi.unstubAllGlobals();
});

const respiro = async (giri = 6) => {
  await act(async () => {
    for (let i = 0; i < giri; i += 1) await Promise.resolve();
  });
};
const q = (sel) => contenitore.querySelector(sel);
const stato = () => q("[data-video-stato]")?.getAttribute("data-video-stato") ?? null;
const testo = () => contenitore.textContent || "";
const clic = async (el) => {
  expect(el).toBeTruthy();
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await respiro();
};
const btn = (v) => q(`[data-video="${v}"]`);

/** Un cancello: l'operazione che lo attende resta ferma finché la prova non lo apre. */
const cancello = () => {
  let apri;
  const promessa = new Promise((r) => {
    apri = r;
  });
  return { promessa, apri };
};

/** Una analisi che passa il pre-flight vero, con la cattura e il rilascio osservabili. */
const analisiOk = (extra = {}) => {
  const a = {
    stato: "pronta",
    problemi: [],
    renderer: { pronto: true },
    evidenze: { formato: "story", misureInSospeso: 0, foto: { sorgente: "story.webp", stato: "caricata", larghezza: 2400, altezza: 2600 } },
    claim: { testo: "Un claim di prova", corpo: 34 },
    presenti: GRUPPI,
    timeline: TIMELINE,
    catturaLivelli: vi.fn(async () => RISORSE),
    rilascia: vi.fn(),
    ...extra,
  };
  return a;
};

/** Le dipendenze: ogni chiamata è registrata, e si può fermare o far fallire. */
function dipendenze(over = {}) {
  const d = {
    capacitaCodifica: vi.fn(async () => CAPACE),
    analizzaVideo: vi.fn(async () => {
      eventi.push("analizza");
      return d.analisi;
    }),
    codificaVideo: vi.fn(async () => {
      eventi.push("codifica");
      return { esito: "fatto", byte: new Uint8Array(2 * 1024 * 1024), fotogrammi: 396 };
    }),
    scarica: vi.fn((blob, nome) => eventi.push(`scarica:${nome}`)),
    adesso: (() => {
      let t = 0;
      return () => (t += 1500);
    })(),
    analisi: analisiOk(),
    ...over,
  };
  return d;
}

async function monta({ deps = dipendenze(), contenuto = BOZZA, sorgenti = SORGENTI, ...props } = {}) {
  const occupato = vi.fn((v) => eventi.push(`occupato:${v}`));
  const rendi = (c, s) => (
    <StoryVideoTour contenuto={c} sorgenti={s} deps={deps} onOccupato={occupato} {...props} />
  );
  await act(async () => radice.render(rendi(contenuto, sorgenti)));
  await respiro();
  return { deps, occupato, rendi, rirenderizza: (c, s) => act(async () => radice.render(rendi(c, s))) };
}

describe("la capacità del browser, detta prima di promettere", () => {
  it("senza WebCodecs (jsdom): lo dice, spegne l'MP4 e lascia l'anteprima", async () => {
    // Nessuna dipendenza finta: si usa la verifica vera, e jsdom non ha VideoEncoder.
    await act(async () => radice.render(<StoryVideoTour contenuto={BOZZA} sorgenti={SORGENTI} />));
    await respiro();
    expect(q("[data-capacita]").getAttribute("data-capacita")).toBe("non-disponibile");
    expect(testo()).toMatch(/L'MP4 non è disponibile in questo browser: questo browser non ha WebCodecs/);
    expect(testo()).toMatch(/La Story PNG, il Post e il pacchetto restano disponibili/);
    expect(btn("esporta").disabled).toBe(true);
    expect(btn("anteprima").disabled).toBe(false);
  });

  it("con la codifica disponibile l'MP4 si può esportare", async () => {
    await monta();
    expect(q("[data-capacita]").getAttribute("data-capacita")).toBe("disponibile");
    expect(btn("esporta").disabled).toBe(false);
  });

  it("finché non lo si sa, non si può esportare: non sapere non è un sì", async () => {
    const g = cancello();
    await monta({ deps: dipendenze({ capacitaCodifica: vi.fn(() => g.promessa) }) });
    expect(q("[data-capacita]").getAttribute("data-capacita")).toBe("in-verifica");
    expect(btn("esporta").disabled).toBe(true);
    await act(async () => g.apri(CAPACE));
    await respiro();
    expect(btn("esporta").disabled).toBe(false);
  });

  it("la verifica che fallisce lascia il resto dello Studio al suo posto: nessuna eccezione", async () => {
    const d = dipendenze({ capacitaCodifica: vi.fn(async () => ({ supportato: false, motivo: "H.264 non disponibile" })) });
    await monta({ deps: d });
    expect(testo()).toMatch(/H\.264 non disponibile/);
    expect(btn("esporta").disabled).toBe(true);
  });
});

describe("l'esportazione riuscita", () => {
  it("analizza, codifica e scarica un solo file con il nome del titolo, e lo dice", async () => {
    const { deps } = await monta();
    await clic(btn("esporta"));
    expect(eventi.filter((e) => !e.startsWith("occupato"))).toEqual(["analizza", "codifica", "scarica:barbagia-trail-story-video.mp4"]);
    expect(deps.scarica).toHaveBeenCalledTimes(1);
    const [blob, nome] = deps.scarica.mock.calls[0];
    expect(blob.type).toBe("video/mp4");
    expect(blob.size).toBe(2 * 1024 * 1024);
    expect(nome).toBe(nomeFileVideoTour(BOZZA));
    expect(stato()).toBe("riuscita");
    expect(q("[data-video-stato='riuscita']").getAttribute("data-file")).toBe("barbagia-trail-story-video.mp4");
    expect(testo()).toMatch(/2,0 MB/);
    expect(testo()).toMatch(/13,2 s/);
    expect(testo()).toMatch(/396 fotogrammi/);
  });

  it("il file non finisce nello ZIP: il video è un export separato, e lo dice", async () => {
    await monta();
    expect(testo()).toMatch(/export <strong>separato<\/strong>|export separato/i);
    expect(testo()).toMatch(/non entra nel pacchetto ZIP/);
  });

  it("la composizione che si passa al codificatore è quella condivisa: stessa timeline dell'anteprima", async () => {
    const { deps } = await monta();
    await clic(btn("esporta"));
    expect(deps.codificaVideo.mock.calls[0][0].timeline).toBe(TIMELINE);
    expect(typeof deps.codificaVideo.mock.calls[0][0].componi).toBe("function");
  });

  it("rilascia ciò che aveva preparato, a fine corsa", async () => {
    const { deps } = await monta();
    await clic(btn("esporta"));
    expect(deps.analisi.rilascia).toHaveBeenCalledTimes(1);
  });

  it("un export dopo l'altro: il secondo parte da zero e riesce", async () => {
    const { deps } = await monta();
    await clic(btn("esporta"));
    deps.analisi = analisiOk();
    await clic(btn("esporta"));
    expect(deps.scarica).toHaveBeenCalledTimes(2);
    expect(stato()).toBe("riuscita");
  });
});

describe("«occupato»: la guardia di 6.3O", () => {
  it("si dichiara PRIMA di qualunque attesa: già alla fine del gestore del clic", async () => {
    const g = cancello();
    const deps = dipendenze({ analizzaVideo: vi.fn(() => g.promessa) });
    const { occupato } = await monta({ deps });
    act(() => {
      btn("esporta").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    // Nessun `await` fra il clic e questa riga: la guardia lo sa già.
    expect(occupato).toHaveBeenCalledWith(true);
    expect(occupato).not.toHaveBeenCalledWith(false);
    await act(async () => g.apri(analisiOk()));
    await respiro(12);
    expect(occupato).toHaveBeenLastCalledWith(false);
  });

  it("dura per tutta la codifica e si libera DOPO il download", async () => {
    const g = cancello();
    const deps = dipendenze({ codificaVideo: vi.fn(async () => { eventi.push("codifica-inizio"); await g.promessa; return { esito: "fatto", byte: new Uint8Array(10), fotogrammi: 396 }; }) });
    const { occupato } = await monta({ deps });
    await clic(btn("esporta"));
    expect(eventi).toContain("codifica-inizio");
    expect(occupato).toHaveBeenLastCalledWith(true);
    await act(async () => g.apri());
    await respiro(10);
    expect(eventi.indexOf("occupato:false")).toBeGreaterThan(eventi.findIndex((e) => e.startsWith("scarica")));
  });

  it("si libera dopo un errore", async () => {
    const deps = dipendenze({ codificaVideo: vi.fn(async () => { throw new ErroreVideo("codifica", "encoder in avaria"); }) });
    const { occupato } = await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("errore");
    expect(occupato).toHaveBeenLastCalledWith(false);
  });

  it("si libera dopo un annullamento", async () => {
    const deps = dipendenze({
      codificaVideo: vi.fn(async ({ segnale }) => {
        await new Promise((r) => { const i = setInterval(() => { if (segnale.annullato) { clearInterval(i); r(); } }, 1); });
        return { esito: "annullato" };
      }),
    });
    const { occupato } = await monta({ deps });
    await clic(btn("esporta"));
    expect(occupato).toHaveBeenLastCalledWith(true);
    await clic(btn("annulla"));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(stato()).toBe("annullata");
    expect(occupato).toHaveBeenLastCalledWith(false);
  });

  it("si libera quando il pre-flight blocca, prima di aver codificato niente", async () => {
    const deps = dipendenze();
    deps.analisi = analisiOk({ problemi: [{ chiave: "cattura/titolo", livello: "errore", messaggio: "Titolo: non entra." }] });
    const { occupato } = await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("bloccata");
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(occupato).toHaveBeenLastCalledWith(false);
  });

  it("l'anteprima NON occupa: è un'operazione che si può lasciare", async () => {
    const { occupato } = await monta();
    await clic(btn("anteprima"));
    expect(q("[data-video-anteprima]")).toBeTruthy();
    expect(occupato).not.toHaveBeenCalled();
  });

  it("un secondo clic mentre l'export è in corso non ne avvia un altro", async () => {
    const g = cancello();
    const deps = dipendenze({ analizzaVideo: vi.fn(() => g.promessa) });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(btn("esporta").disabled).toBe(true);
    await clic(btn("esporta")).catch(() => {});
    expect(deps.analizzaVideo).toHaveBeenCalledTimes(1);
    await act(async () => g.apri(analisiOk({ stato: "annullata" })));
    await respiro();
  });

  it("un ostacolo della bozza (un'altra operazione in corso) impedisce di partire e non occupa", async () => {
    const primaDiEsportare = vi.fn(() => ({ ok: false, messaggio: "C'è un'operazione in corso su questa bozza." }));
    const deps = dipendenze();
    const { occupato } = await monta({ deps, primaDiEsportare });
    await clic(btn("esporta"));
    expect(primaDiEsportare).toHaveBeenCalledWith("video");
    expect(stato()).toBe("ostacolo");
    expect(testo()).toMatch(/operazione in corso su questa bozza/);
    expect(occupato).not.toHaveBeenCalled();
    expect(deps.analizzaVideo).not.toHaveBeenCalled();
  });

  it("mentre un'operazione tiene la bozza (prop disabilitato) niente parte", async () => {
    await monta({ disabilitato: true });
    expect(btn("esporta").disabled).toBe(true);
    expect(btn("anteprima").disabled).toBe(true);
  });
});

describe("annullare, in più fasi, senza scaricare mai niente", () => {
  it("durante la preparazione: nessuna codifica, nessun download, tutto rilasciato", async () => {
    const g = cancello();
    const analisi = analisiOk();
    const deps = dipendenze({ analizzaVideo: vi.fn(async ({ segnale }) => { await g.promessa; return segnale.annullato ? { stato: "annullata", rilascia: analisi.rilascia } : analisi; }) });
    const { occupato } = await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("analisi");
    await clic(btn("annulla"));
    await act(async () => g.apri());
    await respiro(10);
    expect(stato()).toBe("annullata");
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(deps.scarica).not.toHaveBeenCalled();
    expect(occupato).toHaveBeenLastCalledWith(false);
  });

  it("durante la cattura dei livelli: nessuna codifica, nessun download", async () => {
    const g = cancello();
    const analisi = analisiOk({ catturaLivelli: vi.fn(async () => { await g.promessa; return null; }) });
    const deps = dipendenze({ analisi });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("cattura");
    await clic(btn("annulla"));
    await act(async () => g.apri());
    await respiro(10);
    expect(stato()).toBe("annullata");
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(deps.scarica).not.toHaveBeenCalled();
    expect(analisi.rilascia).toHaveBeenCalled();
  });

  it("durante la codifica: nessun download, e il messaggio dice che nessun file è stato scaricato", async () => {
    const deps = dipendenze({
      codificaVideo: vi.fn(async ({ segnale }) => {
        await new Promise((r) => { const i = setInterval(() => { if (segnale.annullato) { clearInterval(i); r(); } }, 1); });
        return { esito: "annullato" };
      }),
    });
    await monta({ deps });
    await clic(btn("esporta"));
    await clic(btn("annulla"));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(stato()).toBe("annullata");
    expect(testo()).toMatch(/nessun file è stato scaricato/);
    expect(deps.scarica).not.toHaveBeenCalled();
  });

  it("anche se il codificatore ha finito proprio mentre si annullava: il segnale vince, niente download", async () => {
    let segnaleVisto;
    const deps = dipendenze({
      codificaVideo: vi.fn(async ({ segnale }) => {
        segnaleVisto = segnale;
        segnale.annullato = true; // l'annullamento arriva all'ultimo istante…
        return { esito: "fatto", byte: new Uint8Array(10), fotogrammi: 396 }; // …ma il file era già pronto
      }),
    });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(segnaleVisto.annullato).toBe(true);
    expect(deps.scarica).not.toHaveBeenCalled();
    expect(stato()).toBe("annullata");
  });

  it("un export dopo un annullamento funziona", async () => {
    let n = 0;
    const deps = dipendenze({
      codificaVideo: vi.fn(async ({ segnale }) => {
        n += 1;
        if (n === 1) {
          segnale.annullato = true;
          return { esito: "annullato" };
        }
        return { esito: "fatto", byte: new Uint8Array(100), fotogrammi: 396 };
      }),
    });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("annullata");
    deps.analisi = analisiOk();
    await clic(btn("esporta"));
    expect(stato()).toBe("riuscita");
    expect(deps.scarica).toHaveBeenCalledTimes(1);
  });

  it("lo smontaggio durante l'export lo annulla: il segnale scatta e nessun download parte", async () => {
    const g = cancello();
    let segnaleVisto;
    const deps = dipendenze({ codificaVideo: vi.fn(async ({ segnale }) => { segnaleVisto = segnale; await g.promessa; return segnale.annullato ? { esito: "annullato" } : { esito: "fatto", byte: new Uint8Array(1), fotogrammi: 1 }; }) });
    const { occupato } = await monta({ deps });
    await clic(btn("esporta"));
    act(() => radice.unmount());
    expect(segnaleVisto.annullato).toBe(true);
    await act(async () => g.apri());
    await respiro(10);
    expect(deps.scarica).not.toHaveBeenCalled();
    expect(deps.analisi.rilascia).toHaveBeenCalled();
    expect(occupato).toHaveBeenLastCalledWith(false);
    radice = createRoot(contenitore); // per il teardown
  });
});

describe("gli errori, comprensibili", () => {
  const conErrore = async (errore, dove = "codificaVideo") => {
    const deps = dipendenze({ [dove]: vi.fn(async () => { throw errore; }) });
    await monta({ deps });
    await clic(btn("esporta"));
    return { deps, avviso: q("[data-video-stato='errore']") };
  };

  it("errore di codifica: dice che cosa non è riuscito e che la bozza è intatta; PNG e resto restano", async () => {
    const { avviso } = await conErrore(new ErroreVideo("codifica", "il codificatore H.264 si è fermato: encoder in avaria"));
    expect(avviso.getAttribute("role")).toBe("alert");
    expect(avviso.textContent).toMatch(/La codifica del video non è riuscita: il codificatore H\.264 si è fermato: encoder in avaria/);
    expect(avviso.textContent).toMatch(/La bozza non è stata toccata e puoi riprovare/);
  });

  it("errore del contenitore", async () => {
    const { avviso } = await conErrore(new ErroreVideo("contenitore", "Timestamp non crescenti"));
    expect(avviso.textContent).toMatch(/Il file MP4 non si è potuto costruire: Timestamp non crescenti/);
  });

  it("capacità venuta meno a metà: il messaggio ricorda che PNG e pacchetto restano", async () => {
    const { avviso } = await conErrore(new ErroreVideo("capacita", "il browser non codifica H.264"));
    expect(avviso.textContent).toMatch(/La Story PNG, il Post e il pacchetto restano disponibili/);
  });

  it("un errore qualunque nella preparazione non è un'eccezione che esce dal clic", async () => {
    const { avviso, deps } = await conErrore(new Error("html2canvas rotto"), "analizzaVideo");
    expect(avviso.textContent).toMatch(/Non è stato possibile preparare i livelli del video: html2canvas rotto/);
    expect(deps.scarica).not.toHaveBeenCalled();
  });

  it("l'errore della cattura dei livelli è un errore di preparazione, e rilascia l'analisi", async () => {
    const analisi = analisiOk({ catturaLivelli: vi.fn(async () => { throw new Error("livello rotto"); }) });
    const deps = dipendenze({ analisi });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(q("[data-video-stato='errore']").textContent).toMatch(/preparare i livelli del video: livello rotto/);
    expect(analisi.rilascia).toHaveBeenCalled();
    expect(deps.codificaVideo).not.toHaveBeenCalled();
  });

  it("dopo un errore si può riprovare, e riesce", async () => {
    let n = 0;
    const deps = dipendenze({ codificaVideo: vi.fn(async () => { n += 1; if (n === 1) throw new ErroreVideo("codifica", "avaria"); return { esito: "fatto", byte: new Uint8Array(10), fotogrammi: 396 }; }) });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("errore");
    deps.analisi = analisiOk();
    await clic(btn("esporta"));
    expect(stato()).toBe("riuscita");
  });
});

describe("il pre-flight prima della codifica", () => {
  it("un errore blocca, lo spiega, e non si codifica niente", async () => {
    const deps = dipendenze();
    deps.analisi = analisiOk({ evidenze: { formato: "story", misureInSospeso: 0, foto: { sorgente: "story.webp", stato: "caricata", larghezza: 200, altezza: 300 } } });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("bloccata");
    expect(q("[data-video-controllo='bloccata']").textContent).toMatch(/sfocata|risoluzione|foto/i);
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(btn("comunque")).toBeNull();
  });

  it("un avviso chiede conferma, che vale per quel video: «Esporta comunque» procede", async () => {
    const deps = dipendenze();
    deps.analisi = analisiOk({ claim: { testo: "x", corpo: 26 } });
    await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("da-confermare");
    expect(q("[data-video-controllo]").textContent).toMatch(/Accorcialo/);
    expect(deps.codificaVideo).not.toHaveBeenCalled();

    deps.analisi = analisiOk({ claim: { testo: "x", corpo: 26 } });
    await clic(btn("comunque"));
    expect(deps.codificaVideo).toHaveBeenCalledTimes(1);
    expect(stato()).toBe("riuscita");
  });

  it("se nel frattempo la bozza cambia, la conferma non vale più e si torna a chiedere", async () => {
    const deps = dipendenze();
    deps.analisi = analisiOk({ claim: { testo: "x", corpo: 26 } });
    const { rirenderizza } = await monta({ deps });
    await clic(btn("esporta"));
    expect(stato()).toBe("da-confermare");

    // Il testo della CTA cambia mentre l'avviso è sul tavolo.
    const cambiata = { ...BOZZA, editoriale: { ...BOZZA.editoriale, cta: "Prenota ora" } };
    await rirenderizza(cambiata, SORGENTI);
    await respiro();
    deps.analisi = analisiOk({ claim: { testo: "x", corpo: 26 } });
    await clic(btn("comunque"));
    // L'impronta letta era quella della bozza di prima: non autorizza questa.
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(stato()).toBe("da-confermare");
  });

  it("l'avviso si può chiudere senza esportare", async () => {
    const deps = dipendenze();
    deps.analisi = analisiOk({ claim: { testo: "x", corpo: 26 } });
    await monta({ deps });
    await clic(btn("esporta"));
    await clic(btn("chiudi"));
    expect(stato()).toBeNull();
    expect(deps.codificaVideo).not.toHaveBeenCalled();
  });

  it("il browser che non codifica blocca l'export anche se la preparazione è andata bene", async () => {
    const deps = dipendenze({ capacitaCodifica: vi.fn(async () => ({ supportato: false, motivo: "H.264 assente" })) });
    await monta({ deps });
    // Il pulsante è spento: l'unica strada è il clic forzato, che il pre-flight ferma comunque.
    expect(btn("esporta").disabled).toBe(true);
    expect(deps.codificaVideo).not.toHaveBeenCalled();
  });
});

describe("l'anteprima animata", () => {
  let contesto2d;
  beforeEach(() => {
    contesto2d = new Proxy({}, {
      get: (_, nome) => (nome === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}),
      set: () => true,
    });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => contesto2d);
  });

  it("si apre un lettore con il suo canvas a misura piena, mostrato in piccolo", async () => {
    await monta();
    await clic(btn("anteprima"));
    expect(q("[data-player-video]")).toBeTruthy();
    const canvas = q("canvas");
    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBe(1920);
    expect(btn("play-pausa")).toBeTruthy();
    expect(q("input[type=range]").max).toBe(String(TIMELINE.fotogrammi - 1));
  });

  it("disegna con la composizione condivisa: il cursore sposta l'istante", async () => {
    await monta();
    await clic(btn("anteprima"));
    await clic(btn("play-pausa")); // pausa
    const cursore = q("input[type=range]");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(cursore, "150");
      cursore.dispatchEvent(new Event("input", { bubbles: true }));
      cursore.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(q("canvas").getAttribute("data-istante")).toBe("5.000");
  });

  it("non esporta niente e non occupa", async () => {
    const { deps, occupato } = await monta();
    await clic(btn("anteprima"));
    expect(deps.codificaVideo).not.toHaveBeenCalled();
    expect(deps.scarica).not.toHaveBeenCalled();
    expect(occupato).not.toHaveBeenCalled();
  });

  it("chiuderla rilascia ciò che aveva preparato", async () => {
    const { deps } = await monta();
    await clic(btn("anteprima"));
    expect(deps.analisi.rilascia).not.toHaveBeenCalled(); // tenuta finché il lettore è aperto
    await clic(btn("chiudi-anteprima"));
    expect(deps.analisi.rilascia).toHaveBeenCalledTimes(1);
    expect(q("[data-video-anteprima]")).toBeNull();
  });

  it("smontando con l'anteprima aperta, si rilascia", async () => {
    const { deps } = await monta();
    await clic(btn("anteprima"));
    act(() => radice.unmount());
    expect(deps.analisi.rilascia).toHaveBeenCalledTimes(1);
    radice = createRoot(contenitore);
  });

  it("se la bozza cambia dopo l'apertura, lo dice: non spaccia per attuale una versione vecchia", async () => {
    const { rirenderizza } = await monta();
    await clic(btn("anteprima"));
    expect(q("[data-anteprima-superata]")).toBeNull();
    await rirenderizza({ ...BOZZA, editoriale: { ...BOZZA.editoriale, claim: "Un altro claim" } }, SORGENTI);
    await respiro();
    expect(q("[data-anteprima-superata]")).toBeTruthy();
    expect(testo()).toMatch(/La bozza è cambiata/);
    expect(btn("anteprima").textContent).toMatch(/Aggiorna/);
  });

  it("un pre-flight con errori non apre il lettore e dice perché", async () => {
    const deps = dipendenze();
    deps.analisi = analisiOk({ problemi: [{ chiave: "cattura/titolo", livello: "errore", messaggio: "Titolo: non entra." }] });
    await monta({ deps });
    await clic(btn("anteprima"));
    expect(q("[data-video-anteprima]")).toBeNull();
    expect(stato()).toBe("bloccata");
    expect(testo()).toMatch(/L'anteprima non si può preparare/);
    expect(deps.analisi.rilascia).toHaveBeenCalled();
  });

  it("con il browser che non codifica l'anteprima si guarda lo stesso", async () => {
    const deps = dipendenze({ capacitaCodifica: vi.fn(async () => ({ supportato: false, motivo: "H.264 assente" })) });
    await monta({ deps });
    await clic(btn("anteprima"));
    expect(q("[data-player-video]")).toBeTruthy();
  });

  it("l'anteprima non usa requestAnimationFrame finché è in pausa, e riparte a richiesta", async () => {
    const raf = vi.fn(() => 1);
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    await monta();
    await clic(btn("anteprima"));
    await clic(btn("play-pausa"));
    raf.mockClear();
    await respiro();
    expect(raf).not.toHaveBeenCalled();
    await clic(btn("play-pausa"));
    expect(raf).toHaveBeenCalled();
  });
});

describe("l'export non dipende dall'orologio dell'anteprima", () => {
  it("non usa requestAnimationFrame: con la scheda nascosta si completa lo stesso", async () => {
    vi.stubGlobal("requestAnimationFrame", () => { throw new Error("requestAnimationFrame non deve essere usato nell'export"); });
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await monta();
    await clic(btn("esporta"));
    expect(stato()).toBe("riuscita");
  });
});
