import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contenutoVuoto } from "../fondamenta/schema";
import { accendiAmbienteGrafico, spegniAmbienteGrafico } from "./ambiente-di-prova";
import { preflightVideoTour } from "../motori/preflight-tour-video";
import { analizzaVideo } from "./preparazione-video";

/**
 * La preparazione della Story video, col renderer vero e la cattura finta.
 *
 * html2canvas non gira in jsdom, e non serve: quel che si prova è ciò che
 * questo modulo decide — quali gruppi esistono, che cosa dice ai controlli, che
 * cosa rilascia, come reagisce all'annullamento. I livelli veri si fotografano
 * nel browser. Si osserva **che cosa il renderer ha disegnato in ciascun
 * livello** guardando il DOM nel momento in cui la cattura lo riceve.
 */

// Le attese vere (timer, React asincrono) non passano da `act`: qui non si pilota React, lo si lascia girare.
globalThis.IS_REACT_ACT_ENVIRONMENT = false;

const FOTO = { sorgente: "story.webp" };
const bozza = (rami = {}) => {
  const b = contenutoVuoto({ categoria: "tour", formato: "story" });
  const ritaglio = (id) => ({ idBlob: id, zoom: 1.3, x: 0.4, y: 0.6, specchiata: true });
  return {
    ...b,
    fattuali: { ...b.fattuali, categoria: "Enduro", nome: "Tour Di Prova", durata: "2 Giorni", livello: "Medio", ...(rami.fattuali || {}) },
    editoriale: { ...b.editoriale, titoloBreve: "Tour Di Prova", claim: "Un claim breve", cta: "Scopri il tour", ...(rami.editoriale || {}) },
    media: rami.media || { cover: null, esperienza: [], sfondi: { tourStory: ritaglio("b-story") } },
  };
};

let rilasciati;
let tracce;

/** Le dipendenze finte, con ciò che serve per osservare e per rompere. */
function finte(extra = {}) {
  rilasciati = [];
  tracce = { catture: [], tratta: [], monta: 0, smontati: 0, testi: {} };
  return {
    misuraImmagine: async () => ({ larghezza: 2400, altezza: 2600 }),
    caricaImmagine: async (url) => ({ immagine: { url }, larghezza: 2400, altezza: 2600 }),
    tratta: async (url) => {
      tracce.tratta.push(url);
      return { url: `trattata:${url}` };
    },
    assicuraFont: async () => {},
    // Metro finto: larghezza proporzionale al corpo e ai caratteri.
    misuraTesto: (t, px) => t.length * px * 0.55,
    catturaLivello: async (nodo, id) => {
      tracce.catture.push(id);
      tracce.testi[id] = nodo?.textContent ?? "";
      tracce.corpo = tracce.corpo || {};
      tracce.corpo[id] = nodo?.querySelector?.("[data-corpo]")?.getAttribute("data-corpo") ?? null;
      const sorgente = { id, width: 1080, height: 1920 };
      return { sorgente, riquadro: { x: 10, y: 20, w: 100, h: 30 } };
    },
    preparaFoto: (img) => img.immagine,
    rilasciaCanvas: (c) => rilasciati.push(c),
    passoMs: 1,
    giriMassimi: 400,
    ...extra,
  };
}

beforeEach(() => {
  accendiAmbienteGrafico();
});
afterEach(() => {
  spegniAmbienteGrafico();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const analizza = (c, deps, sorgenti = FOTO, segnale = { annullato: false }) =>
  analizzaVideo({ contenuto: c, sorgenti: { cover: null, story: sorgenti.sorgente }, segnale, deps });

describe("che cosa osserva, per il pre-flight", () => {
  it("bozza completa: tutti i gruppi, nessun problema, claim disegnato, timeline di 13,2 s", async () => {
    const a = await analizza(bozza(), finte());
    expect(a.stato).toBe("pronta");
    expect(a.presenti).toEqual(["intestazione", "kicker", "titolo", "claim", "dati", "cta", "marchio"]);
    expect(a.problemi).toEqual([]);
    expect(a.claim).toEqual({ testo: "Un claim breve", corpo: 34 });
    expect(a.timeline.durata).toBe(13.2);
    expect(a.evidenze).toEqual({ formato: "story", misureInSospeso: 0, foto: { sorgente: "story.webp", stato: "caricata", larghezza: 2400, altezza: 2600 } });
    a.rilascia();
  });

  it("la fotografia scelta è quella della Story, con il suo ritaglio", async () => {
    const a = await analizza(bozza(), finte());
    expect(a.selezione.sorgente).toBe("story.webp");
    expect(a.selezione.ritaglio).toMatchObject({ zoom: 1.3, x: 0.4, y: 0.6, specchiata: true });
    a.rilascia();
  });

  it("claim troppo lungo: il video lo omette e lo SEGNALA come avviso, e il gruppo non esiste", async () => {
    const a = await analizza(bozza({ editoriale: { claim: "x".repeat(200) } }), finte());
    expect(a.claim.corpo).toBeNull();
    expect(a.presenti).not.toContain("claim");
    expect(a.problemi.map((p) => [p.chiave, p.livello])).toEqual([["cattura/claim", "avviso"]]);
    expect(a.timeline.voci.map((v) => v.id)).not.toContain("claim");
    a.rilascia();
  });

  it("claim vuoto: nessun avviso — è una scelta di scrittura", async () => {
    const a = await analizza(bozza({ editoriale: { claim: "" } }), finte());
    expect(a.problemi).toEqual([]);
    expect(a.presenti).not.toContain("claim");
    a.rilascia();
  });

  it("corpo del claim: il più grande che sta in una riga", async () => {
    const lungo = "x".repeat(50); // a 34 px: 935 > 898; a 30 px: 825 → ci sta
    const a = await analizza(bozza({ editoriale: { claim: lungo } }), finte());
    expect(a.claim.corpo).toBe(30);
    a.rilascia();
  });

  it("senza fotografia: l'evidenza è assente e la timeline si costruisce lo stesso (lo vieta il pre-flight)", async () => {
    const a = await analizzaVideo({ contenuto: bozza({ media: { cover: null, esperienza: [], sfondi: {} } }), sorgenti: {}, deps: finte() });
    expect(a.evidenze.foto).toBeNull();
    expect(a.selezione.sorgente).toBeNull();
    expect(a.timeline).not.toBeNull();
    a.rilascia();
  });

  it("fotografia non caricabile: evidenza «fallita», e non si tenta di trattarla", async () => {
    const d = finte({ misuraImmagine: async () => { throw new Error("404"); } });
    const a = await analizza(bozza(), d);
    expect(a.evidenze.foto).toEqual({ sorgente: "story.webp", stato: "fallita" });
    expect(tracce.tratta).toEqual([]);
    a.rilascia();
  });

  it("trattamento fotografico fallito: errore proprio, perché il video non avrebbe il look dell'anteprima", async () => {
    const d = finte({ tratta: async () => { throw new Error("canvas-non-disponibile"); } });
    const a = await analizza(bozza(), d);
    const e = a.problemi.find((p) => p.chiave === "cattura/foto-trattamento");
    expect(e.livello).toBe("errore");
    expect(e.messaggio).toMatch(/canvas-non-disponibile/);
    await expect(a.catturaLivelli()).rejects.toThrow(/trattata non disponibile/);
    a.rilascia();
  });

  it("senza titolo la timeline è null: non si inventa, lo dice il pre-flight", async () => {
    const a = await analizza(bozza({ editoriale: { titoloBreve: "" }, fattuali: { nome: "" } }), finte());
    expect(a.timeline).toBeNull();
    a.rilascia();
  });

  it("i gruppi si decidono dai campi: senza dati e senza CTA mancano, e il tempo si accorcia", async () => {
    const a = await analizza(bozza({ fattuali: { durata: "", livello: "", km: "", periodo: "", prezzo: "" }, editoriale: { cta: "" } }), finte());
    expect(a.presenti).toEqual(["intestazione", "kicker", "titolo", "claim", "marchio"]);
    expect(a.timeline.durata).toBeLessThan(13.2);
    a.rilascia();
  });
});

describe("i livelli sono quelli del renderer vero", () => {
  it("ciascun livello contiene il proprio gruppo, e il kicker e il claim hanno il corpo del video", async () => {
    const a = await analizza(bozza(), finte());
    const risorse = await a.catturaLivelli();
    expect(tracce.testi.kicker).toBe("TOUR / ENDURO");
    expect(tracce.testi.titolo.toLowerCase()).toContain("tour di prova");
    expect(tracce.testi.claim).toBe("Un claim breve");
    expect(tracce.corpo.claim).toBe("34");
    expect(tracce.testi.dati).toContain("2 Giorni");
    expect(tracce.testi.dati).toContain("Medio");
    expect(tracce.testi.cta).toContain("Scopri il tour");
    expect(tracce.testi.intestazione).toContain("01 / TOUR");
    expect(Object.keys(risorse.livelli).sort()).toEqual(["claim", "cta", "dati", "intestazione", "kicker", "marchio", "titolo"]);
    a.rilascia();
  });

  it("si catturano il telaio e i soli gruppi dichiarati, nell'ordine", async () => {
    const a = await analizza(bozza({ editoriale: { claim: "", cta: "" } }), finte());
    await a.catturaLivelli();
    expect(tracce.catture).toEqual(["telaio", "intestazione", "kicker", "titolo", "dati", "marchio"]);
    a.rilascia();
  });

  it("le risorse portano ritaglio, dimensioni intrinseche della fotografia trattata, telaio e numero di celle", async () => {
    const a = await analizza(bozza(), finte());
    const r = await a.catturaLivelli();
    expect(r.larghezza).toBe(1080);
    expect(r.altezza).toBe(1920);
    expect(r.foto.larghezza).toBe(2400);
    expect(r.foto.altezza).toBe(2600);
    expect(r.foto.ritaglio).toMatchObject({ zoom: 1.3, x: 0.4, y: 0.6, specchiata: true });
    expect(r.foto.immagine).toEqual({ url: "trattata:story.webp" });
    expect(r.telaio.id).toBe("telaio");
    expect(r.celle).toBe(2);
    a.rilascia();
  });

  it("la fotografia che si disegna è la TRATTATA, mai l'originale", async () => {
    const a = await analizza(bozza(), finte());
    const r = await a.catturaLivelli();
    expect(tracce.tratta).toEqual(["story.webp"]);
    expect(r.foto.immagine.url).toBe("trattata:story.webp");
    a.rilascia();
  });

  it("un gruppo dichiarato che non ha disegnato niente è un errore, non un silenzio", async () => {
    const d = finte({ catturaLivello: async (nodo, id) => ({ sorgente: { id }, riquadro: id === "titolo" ? null : { x: 0, y: 0, w: 1, h: 1 } }) });
    const a = await analizza(bozza(), d);
    await expect(a.catturaLivelli()).rejects.toThrow(/«titolo» è dichiarato ma non ha disegnato niente/);
    a.rilascia();
  });
});

describe("rilasciare", () => {
  it("rilascia smonta lo stage e azzera i canvas catturati", async () => {
    const a = await analizza(bozza(), finte());
    expect(document.body.querySelectorAll("[data-livello]").length).toBeGreaterThan(0);
    await a.catturaLivelli();
    a.rilascia();
    expect(document.body.querySelectorAll("[data-livello]").length).toBe(0);
    // telaio + sette gruppi
    expect(rilasciati.length).toBe(8);
  });

  it("rilasciare due volte non fa danni", async () => {
    const a = await analizza(bozza(), finte());
    a.rilascia();
    expect(() => a.rilascia()).not.toThrow();
  });

  it("dopo la cattura lo stage è già smontato: i nodi non servono più", async () => {
    const a = await analizza(bozza(), finte());
    await a.catturaLivelli();
    expect(document.body.querySelectorAll("[data-livello]").length).toBe(0);
    a.rilascia();
  });

  it("se la cattura solleva, si può rilasciare comunque", async () => {
    const d = finte({ catturaLivello: async () => { throw new Error("html2canvas rotto"); } });
    const a = await analizza(bozza(), d);
    await expect(a.catturaLivelli()).rejects.toThrow(/html2canvas rotto/);
    expect(() => a.rilascia()).not.toThrow();
    expect(document.body.querySelectorAll("[data-livello]").length).toBe(0);
  });
});

describe("annullare", () => {
  it("prima di cominciare: niente montato, niente catturato", async () => {
    const a = await analizza(bozza(), finte(), FOTO, { annullato: true });
    expect(a.stato).toBe("annullata");
    expect(document.body.querySelectorAll("[data-livello]").length).toBe(0);
    expect(tracce.catture).toEqual([]);
  });

  it("durante l'assestamento: si smonta e si restituisce «annullata»", async () => {
    const segnale = { annullato: false };
    const d = finte({ assicuraFont: async () => { segnale.annullato = true; } });
    const a = await analizza(bozza(), d, FOTO, segnale);
    expect(a.stato).toBe("annullata");
    expect(document.body.querySelectorAll("[data-livello]").length).toBe(0);
  });

  it("a metà cattura: la cattura restituisce null, e tutto ciò che era stato fatto si rilascia", async () => {
    const segnale = { annullato: false };
    const d = finte();
    const originale = d.catturaLivello;
    d.catturaLivello = async (nodo, id) => {
      const r = await originale(nodo, id);
      if (id === "kicker") segnale.annullato = true;
      return r;
    };
    const a = await analizza(bozza(), d, FOTO, segnale);
    const r = await a.catturaLivelli();
    expect(r).toBeNull();
    expect(tracce.catture).toEqual(["telaio", "intestazione", "kicker"]);
    expect(rilasciati.length).toBe(3);
    expect(document.body.querySelectorAll("[data-livello]").length).toBe(0);
  });

  it("non usa requestAnimationFrame: con la scheda nascosta si completa lo stesso", async () => {
    vi.stubGlobal("requestAnimationFrame", () => { throw new Error("requestAnimationFrame non deve essere usato"); });
    const a = await analizza(bozza(), finte());
    expect(a.stato).toBe("pronta");
    const r = await a.catturaLivelli();
    expect(r).not.toBeNull();
    a.rilascia();
  });
});

/* ------------------------------------------------------------------ *
 * 6.3Q.1 — Il renderer che non diventa pronto non è un renderer pronto
 * ------------------------------------------------------------------ */

describe("prontezza del renderer: fail-closed", () => {
  let fontOriginali;
  beforeEach(() => {
    // jsdom non ha `document.fonts`: il controllo comune dei font darebbe un avviso in ogni prova.
    fontOriginali = Object.getOwnPropertyDescriptor(document, "fonts");
    Object.defineProperty(document, "fonts", { configurable: true, value: { check: () => true, load: () => Promise.resolve([]), ready: Promise.resolve() } });
  });
  afterEach(() => {
    if (fontOriginali) Object.defineProperty(document, "fonts", fontOriginali);
    else delete document.fonts;
  });

  /** Un montaggio che non disegna niente: del registro risponde solo ciò che la prova decide. */
  const registro = ({ lettore, misure } = {}) => (elemento) => {
    tracce.monta += 1;
    if (lettore) elemento.props.lettore.current = lettore;
    if (misure) elemento.props.misure.current = misure;
    return {
      smonta() {
        tracce.smontati += 1;
      },
    };
  };

  /** Il giudizio che il pre-flight darebbe, con ciò che l'analisi ha restituito. */
  const giudica = (a) =>
    preflightVideoTour({
      contenuto: bozza(),
      sorgenti: { cover: null, story: FOTO.sorgente },
      problemi: a.problemi,
      evidenze: a.evidenze,
      timeline: a.timeline,
      claim: a.claim,
      capacita: { supportato: true },
      renderer: a.renderer,
    });
  const idErrori = (g) => g.errori.map((e) => e.id);
  const attendiSubito = () => vi.fn(async () => {});

  it("controllo: un registro sano e stabile è pronto e il pre-flight non ha nulla da ridire sul renderer", async () => {
    const d = finte({ monta: registro({ lettore: () => [], misure: () => 0 }), attendi: attendiSubito(), giriMassimi: 5 });
    const a = await analizza(bozza(), d);
    expect(a.renderer).toEqual({ pronto: true });
    expect(a.evidenze.misureInSospeso).toBe(0);
    expect(a.problemi).toEqual([]);
    expect(idErrori(giudica(a))).not.toContain("video-renderer");
  });

  it("il renderer vero, con una bozza completa, è dichiarato pronto", async () => {
    const a = await analizza(bozza(), finte());
    expect(a.renderer).toEqual({ pronto: true });
    a.rilascia();
  });

  it("registro che non risponde mai: attese limitate, nessun «pronto», motivo esplicito, nessuna autorizzazione", async () => {
    const d = finte({ monta: registro(), attendi: attendiSubito(), giriMassimi: 3 });
    const a = await analizza(bozza(), d);

    expect(d.attendi).toHaveBeenCalledTimes(3);
    expect(a.stato).toBe("pronta");
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("assente");
    expect(a.renderer.motivo).toMatch(/non ha risposto/);
    // Il silenzio resta silenzio: non diventa «nessun problema» né «nessuna misura in sospeso».
    expect(a.problemi).toBeNull();
    expect(a.evidenze.misureInSospeso).toBeNull();

    const g = giudica(a);
    expect(g.puoiProcedere).toBe(false);
    expect(idErrori(g)).toContain("video-renderer");
    expect(g.errori.find((e) => e.id === "video-renderer").messaggio).toMatch(/non ha risposto/);

    // Difesa in profondità: nemmeno chiamando la cattura si fotografa un renderer non pronto.
    await expect(a.catturaLivelli()).rejects.toThrow(/renderer/);
    expect(tracce.catture).toEqual([]);
    a.rilascia();
  });

  it("zero attese concesse: nessuna lettura, quindi nessun «pronto»", async () => {
    const d = finte({ monta: registro({ lettore: () => [], misure: () => 0 }), attendi: attendiSubito(), giriMassimi: 0 });
    const a = await analizza(bozza(), d);
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("assente");
    expect(giudica(a).puoiProcedere).toBe(false);
  });

  it("misure che restano in sospeso: lo dice con il numero, e non le trasforma in zero", async () => {
    const d = finte({ monta: registro({ lettore: () => [], misure: () => 2 }), attendi: attendiSubito(), giriMassimi: 4 });
    const a = await analizza(bozza(), d);
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("misure");
    expect(a.renderer.motivo).toMatch(/2 misure/);
    expect(a.evidenze.misureInSospeso).toBe(2);
    expect(giudica(a).puoiProcedere).toBe(false);
  });

  it("segnalazioni che continuano a cambiare: il registro non si assesta, e l'ultima lettura non vale come stabile", async () => {
    let n = 0;
    const lettore = () => [{ chiave: "cattura/titolo", livello: "avviso", messaggio: `lettura ${(n += 1)}` }];
    const d = finte({ monta: registro({ lettore, misure: () => 0 }), attendi: attendiSubito(), giriMassimi: 6 });
    const a = await analizza(bozza(), d);
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("instabile");
    expect(a.renderer.motivo).toMatch(/non si è assestato/);
    expect(giudica(a).puoiProcedere).toBe(false);
  });

  it.each([
    ["segnalazioni che non sono un elenco", () => "boh", () => 0],
    ["misure indefinite", () => [], () => undefined],
    ["misure come testo", () => [], () => "0"],
    ["misure NaN", () => [], () => Number.NaN],
    ["misure negative", () => [], () => -1],
    ["misure frazionarie", () => [], () => 1.5],
    ["misure nulle (null)", () => [], () => null],
  ])("esito malformato (%s): mai «pronto», e mai convertito in un «nessun problema»", async (_nome, lettore, misure) => {
    const d = finte({ monta: registro({ lettore, misure }), attendi: attendiSubito(), giriMassimi: 4 });
    const a = await analizza(bozza(), d);
    expect(a.renderer.pronto).toBe(false);
    expect(["malformato", "assente"]).toContain(a.renderer.codice);
    // Ciò che il renderer ha detto passa com'è: né un elenco né un intero ricostruiti al suo posto.
    const lettoCoerente = Array.isArray(a.problemi) && Number.isInteger(a.evidenze.misureInSospeso) && a.evidenze.misureInSospeso >= 0;
    expect(lettoCoerente).toBe(false);
    const g = giudica(a);
    expect(g.puoiProcedere).toBe(false);
    expect(idErrori(g)).toContain("video-renderer");
  });

  it("un registro che lancia un'eccezione: non pronto, con il motivo", async () => {
    const lettore = () => {
      throw new Error("il registro è esploso");
    };
    const d = finte({ monta: registro({ lettore, misure: () => 0 }), attendi: attendiSubito(), giriMassimi: 3 });
    const a = await analizza(bozza(), d);
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("errore");
    expect(a.renderer.motivo).toMatch(/il registro è esploso/);
    expect(giudica(a).puoiProcedere).toBe(false);
  });

  it("senza dichiarazione del renderer il pre-flight non autorizza: il silenzio non è «pronto»", async () => {
    const a = await analizza(bozza(), finte());
    const g = preflightVideoTour({
      contenuto: bozza(),
      sorgenti: { cover: null, story: FOTO.sorgente },
      problemi: a.problemi,
      evidenze: a.evidenze,
      timeline: a.timeline,
      claim: a.claim,
      capacita: { supportato: true },
      // niente `renderer`
    });
    expect(g.puoiProcedere).toBe(false);
    expect(idErrori(g)).toContain("video-renderer");
    a.rilascia();
  });

  it("annullare mentre si attende l'assestamento: stato annullato, niente verdetto, montaggio rilasciato", async () => {
    const segnale = { annullato: false };
    let chiamate = 0;
    const d = finte({
      monta: registro(),
      giriMassimi: 10,
      attendi: vi.fn(async () => {
        chiamate += 1;
        if (chiamate === 2) segnale.annullato = true;
      }),
    });
    const a = await analizza(bozza(), d, FOTO, segnale);
    expect(a.stato).toBe("annullata");
    expect(a.renderer).toBeUndefined();
    expect(d.attendi).toHaveBeenCalledTimes(2);
    expect(tracce.smontati).toBe(1);
  });

  it("rilasciare più volte è innocuo, anche per un renderer non pronto", async () => {
    const d = finte({ monta: registro(), attendi: attendiSubito(), giriMassimi: 2 });
    const a = await analizza(bozza(), d);
    a.rilascia();
    a.rilascia();
    expect(tracce.smontati).toBe(1);
    expect(rilasciati).toEqual([]);
  });
});

/* ------------------------------------------------------------------ *
 * 6.3Q — correzione finale: due letture DAVVERO pronte
 * ------------------------------------------------------------------ */

describe("assestamento: due letture consecutive valide, a zero misure, con problemi stabili", () => {
  let fontOriginali;
  beforeEach(() => {
    fontOriginali = Object.getOwnPropertyDescriptor(document, "fonts");
    Object.defineProperty(document, "fonts", { configurable: true, value: { check: () => true, load: () => Promise.resolve([]), ready: Promise.resolve() } });
  });
  afterEach(() => {
    if (fontOriginali) Object.defineProperty(document, "fonts", fontOriginali);
    else delete document.fonts;
  });

  const OK = { p: [], m: 0 };
  const IN_SOSPESO = { p: [], m: 1 };
  /** Stesso elenco di problemi (vuoto) ma misure illeggibili: nessun confronto sui soli problemi deve salvarla. */
  const MISURE_INDEFINITE = { p: [], m: undefined };
  const NON_ELENCO = { p: "boh", m: 0 };
  const LANCIA = { lancia: true };

  /**
   * Un registro che risponde con la **sequenza** decisa dalla prova: la lettura
   * numero `k` è quella che si fa dopo `k` attese. L'ultima si ripete.
   */
  function conSequenza(letture, extra = {}) {
    let attese = 0;
    const corrente = () => letture[Math.min(attese, letture.length - 1)];
    const d = finte({
      monta: (elemento) => {
        tracce.monta += 1;
        elemento.props.lettore.current = () => {
          const r = corrente();
          if (r.lancia) throw new Error("lettura impossibile");
          return r.p;
        };
        elemento.props.misure.current = () => corrente().m;
        return { smonta: () => { tracce.smontati += 1; } };
      },
      attendi: vi.fn(async () => {
        attese += 1;
        await extra.dopoAttesa?.(attese);
      }),
      giriMassimi: extra.giriMassimi ?? 10,
    });
    return d;
  }

  const giudica = (a) =>
    preflightVideoTour({
      contenuto: bozza(),
      sorgenti: { cover: null, story: FOTO.sorgente },
      problemi: a.problemi,
      evidenze: a.evidenze,
      timeline: a.timeline,
      claim: a.claim,
      capacita: { supportato: true },
      renderer: a.renderer,
    });

  it("1 → 0 → 0: la prima lettura pronta è la seconda, il via libera arriva solo alla terza", async () => {
    const d = conSequenza([IN_SOSPESO, OK, OK]);
    const a = await analizza(bozza(), d);
    expect(a.renderer).toEqual({ pronto: true });
    // Tre letture = due attese fra l'una e l'altra. Con una sola attesa si era dato il via libera dopo UNA lettura pronta.
    expect(d.attendi).toHaveBeenCalledTimes(2);
    expect(a.evidenze.misureInSospeso).toBe(0);
    a.rilascia();
  });

  it("1 → 0 e poi le attese finiscono: non pronto, con motivo; nessuna cattura, nessun download", async () => {
    const d = conSequenza([IN_SOSPESO, OK], { giriMassimi: 2 });
    const a = await analizza(bozza(), d);
    expect(d.attendi).toHaveBeenCalledTimes(2);
    expect(a.stato).toBe("pronta");
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("non-confermato");
    expect(a.renderer.motivo).toMatch(/una sola lettura pronta/);
    // L'ultima lettura era a zero misure, ma una lettura sola non è una conferma.
    expect(a.evidenze.misureInSospeso).toBe(0);

    const g = giudica(a);
    expect(g.puoiProcedere).toBe(false);
    expect(g.errori.map((e) => e.id)).toContain("video-renderer");
    await expect(a.catturaLivelli()).rejects.toThrow(/renderer non pronto/);
    expect(tracce.catture).toEqual([]);
    a.rilascia();
    expect(tracce.smontati).toBe(1);
  });

  it("l'attesa che finisce su una sola lettura pronta, senza nemmeno una precedente, non è «pronto»", async () => {
    const d = conSequenza([OK], { giriMassimi: 1 });
    const a = await analizza(bozza(), d);
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("non-confermato");
    expect(giudica(a).puoiProcedere).toBe(false);
  });

  it.each([
    ["misure indefinite", MISURE_INDEFINITE],
    ["segnalazioni non-elenco", NON_ELENCO],
    ["lettura che lancia", LANCIA],
    ["misure in sospeso", IN_SOSPESO],
  ])("valida → %s → valida → valida: la lettura interrotta non vale come precedente, pronto solo dopo le ultime due", async (_nome, guasta) => {
    const d = conSequenza([OK, guasta, OK, OK]);
    const a = await analizza(bozza(), d);
    expect(a.renderer).toEqual({ pronto: true });
    // Quattro letture, tre attese: le prime due non fanno una coppia, le ultime due sì.
    expect(d.attendi).toHaveBeenCalledTimes(3);
    a.rilascia();
  });

  it("valida → guasta → valida e poi le attese finiscono: la valida isolata non basta", async () => {
    const d = conSequenza([OK, MISURE_INDEFINITE, OK], { giriMassimi: 3 });
    const a = await analizza(bozza(), d);
    expect(a.renderer.pronto).toBe(false);
    expect(a.renderer.codice).toBe("non-confermato");
    expect(giudica(a).puoiProcedere).toBe(false);
  });

  it("problemi diversi fra due letture pronte non fanno una coppia: serve la stabilità dei problemi", async () => {
    const avviso = (n) => ({ chiave: "cattura/titolo", livello: "avviso", messaggio: `m${n}` });
    const d = conSequenza([{ p: [avviso(1)], m: 0 }, { p: [avviso(2)], m: 0 }, { p: [avviso(2)], m: 0 }]);
    const a = await analizza(bozza(), d);
    expect(a.renderer).toEqual({ pronto: true });
    expect(d.attendi).toHaveBeenCalledTimes(2);
    a.rilascia();
  });

  it("annullare mentre si attende la seconda lettura pronta: nessun verdetto positivo, montaggio rilasciato", async () => {
    const segnale = { annullato: false };
    const d = conSequenza([IN_SOSPESO, OK, OK], { dopoAttesa: (n) => { if (n === 2) segnale.annullato = true; } });
    const a = await analizza(bozza(), d, FOTO, segnale);
    // Alla seconda lettura il codice originale dichiarava già «pronto», prima di poter vedere l'annullamento.
    expect(a.stato).toBe("annullata");
    expect(a.renderer).toBeUndefined();
    expect(a.evidenze).toBeUndefined();
    expect(tracce.smontati).toBe(1);
    expect(tracce.catture).toEqual([]);
  });

  it("annullare dopo l'ultima attesa concessa: ancora nessun verdetto, nemmeno un rifiuto", async () => {
    const segnale = { annullato: false };
    const d = conSequenza([IN_SOSPESO, OK], { giriMassimi: 2, dopoAttesa: (n) => { if (n === 2) segnale.annullato = true; } });
    const a = await analizza(bozza(), d, FOTO, segnale);
    expect(a.stato).toBe("annullata");
    expect(tracce.smontati).toBe(1);
  });
});
