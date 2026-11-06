import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DURATA_MASSIMA, PARAMETRI_VIDEO, costruisciTimeline } from "../design/tour-video";
import { controlliVideo, preflightVideoTour } from "./preflight-tour-video";
import { preflightTour, selezioneFoto } from "./preflight-tour";

/**
 * Il pre-flight della Story video.
 *
 * Due cose si provano: che il giudizio sulla Story venga **riusato** — non
 * rifatto — e che ciò che è proprio del video (capacità del browser, durata,
 * leggibilità del claim) arrivi **prima** della codifica, dove costa poco.
 */

const ritaglio = (idBlob) => ({ idBlob, zoom: 1.2, x: 0.5, y: 0.5, specchiata: false });
const BOZZA = Object.freeze({
  categoria: "tour",
  fattuali: { nome: "Percorso Di Prova", categoria: "4×4", durata: "3 Giorni", km: "240 km", livello: "Medio", periodo: "Aprile", prezzo: "890 €" },
  editoriale: { titoloBreve: "Percorso Di Prova", claim: "Una frase breve di prova.", cta: "Scopri il tour" },
  media: { cover: ritaglio("b-cover"), esperienza: [], sfondi: { tourStory: ritaglio("b-story") } },
});
const SORGENTI = Object.freeze({ cover: "cover.webp", story: "story.webp" });
const TIMELINE = costruisciTimeline(["intestazione", "kicker", "titolo", "claim", "dati", "cta", "marchio"]);
const CAPACE = Object.freeze({ supportato: true });

const evidenze = (sorgente, d = { larghezza: 2400, altezza: 2600 }) => ({
  formato: "story",
  misureInSospeso: 0,
  foto: { sorgente, stato: "caricata", ...d },
});

const controlla = (extra = {}) =>
  preflightVideoTour({
    contenuto: BOZZA,
    sorgenti: SORGENTI,
    problemi: [],
    renderer: { pronto: true },
    evidenze: evidenze("story.webp"),
    timeline: TIMELINE,
    claim: { testo: BOZZA.editoriale.claim, corpo: 34 },
    capacita: CAPACE,
    ...extra,
  });

const ids = (e, livello) => e.esiti.filter((x) => x.livello === livello).map((x) => x.id);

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

describe("una bozza in regola passa", () => {
  it("nessun errore, nessun avviso, può procedere", () => {
    const e = controlla();
    expect(ids(e, "errore")).toEqual([]);
    expect(ids(e, "avviso")).toEqual([]);
    expect(e.puoiProcedere).toBe(true);
    expect(e.richiedeConferma).toBe(false);
  });

  it("riporta la durata e la capacità tra i controlli passati", () => {
    const e = controlla();
    expect(ids(e, "ok")).toEqual(expect.arrayContaining(["video-capacita", "video-durata"]));
    expect(e.esiti.find((x) => x.id === "video-durata").messaggio).toMatch(/13,2 s/);
  });
});

describe("il giudizio sulla Story si riusa, non si rifà", () => {
  it("gli esiti della Story ci sono tutti, identici", () => {
    const story = preflightTour({ contenuto: BOZZA, formato: "story", sorgenti: SORGENTI, problemi: [], evidenze: evidenze("story.webp"), conferma: null });
    const video = controlla();
    for (const s of story.esiti) expect(video.esiti).toContainEqual(s);
  });

  it("un errore della Story è un errore del video: senza fotografia non si procede", () => {
    const e = controlla({ contenuto: { ...BOZZA, media: { cover: null, esperienza: [], sfondi: {} } }, sorgenti: {}, evidenze: { formato: "story", misureInSospeso: 0, foto: null } });
    expect(ids(e, "errore")).toContain("foto-story-assente");
    expect(e.puoiProcedere).toBe(false);
  });

  it("senza CTA il video non parte, come la Story PNG: il blocco è ereditato, e lo dice", () => {
    const e = controlla({ contenuto: { ...BOZZA, editoriale: { ...BOZZA.editoriale, cta: "" } } });
    expect(ids(e, "errore")).toContain("cta");
    expect(e.puoiProcedere).toBe(false);
  });

  it("senza nemmeno un dato fattuale il video non parte", () => {
    const f = { ...BOZZA.fattuali, durata: "", km: "", livello: "", periodo: "", prezzo: "" };
    const e = controlla({ contenuto: { ...BOZZA, fattuali: f } });
    expect(ids(e, "errore")).toContain("dati");
    expect(e.puoiProcedere).toBe(false);
  });

  it("un titolo che sfora, segnalato dal renderer del video, blocca", () => {
    const e = controlla({
      problemi: [{ chiave: "cattura/titolo", livello: "errore", messaggio: "Titolo: non entra nemmeno al corpo minimo." }],
    });
    expect(e.errori.length).toBeGreaterThan(0);
    expect(e.puoiProcedere).toBe(false);
  });

  it("il trattamento fotografico fallito, segnalato dal renderer, blocca: il video non avrebbe il look dell'anteprima", () => {
    const e = controlla({
      problemi: [{ chiave: "cattura/foto-trattamento", livello: "errore", messaggio: "Fotografia: il trattamento del look non è riuscito." }],
    });
    expect(e.puoiProcedere).toBe(false);
  });

  it("senza segnalazioni leggibili non si decide: un registro mancante è un errore, non un via libera", () => {
    const e = controlla({ problemi: null });
    expect(e.puoiProcedere).toBe(false);
  });
});

describe("ciò che è proprio del video", () => {
  it("capacità non verificata: errore — non sapere non è un sì", () => {
    for (const capacita of [null, undefined, {}, { supportato: "sì" }]) {
      const e = controlla({ capacita });
      expect(ids(e, "errore"), JSON.stringify(capacita)).toContain("video-capacita-non-verificata");
      expect(e.puoiProcedere).toBe(false);
    }
  });

  it("browser senza codifica: errore con il motivo, e dice che PNG e pacchetto restano", () => {
    const e = controlla({ capacita: { supportato: false, motivo: "VideoEncoder non disponibile" } });
    const voce = e.esiti.find((x) => x.id === "video-capacita");
    expect(voce.livello).toBe("errore");
    expect(voce.messaggio).toMatch(/VideoEncoder non disponibile/);
    expect(voce.messaggio).toMatch(/PNG/);
    expect(e.puoiProcedere).toBe(false);
  });

  it("durata oltre il tetto: errore", () => {
    const e = controlla({ timeline: { ...TIMELINE, durata: DURATA_MASSIMA + 1 } });
    expect(ids(e, "errore")).toContain("video-durata");
  });

  it("durata nulla o assente: errore", () => {
    expect(ids(controlla({ timeline: { ...TIMELINE, durata: 0 } }), "errore")).toContain("video-durata");
    expect(ids(controlla({ timeline: null }), "errore")).toContain("video-durata");
  });

  it("claim al corpo minimo: avviso che dice cosa fare, e richiede conferma", () => {
    const e = controlla({ claim: { testo: "x", corpo: PARAMETRI_VIDEO.claimCorpoStaticoPx } });
    expect(ids(e, "avviso")).toEqual(["video-claim-piccolo"]);
    expect(e.esiti.find((x) => x.id === "video-claim-piccolo").messaggio).toMatch(/Accorcialo/);
    expect(e.richiedeConferma).toBe(true);
    expect(e.puoiProcedere).toBe(false);
  });

  it("claim al corpo pieno, o assente: nessun avviso", () => {
    expect(ids(controlla({ claim: { testo: "x", corpo: 34 } }), "avviso")).toEqual([]);
    expect(ids(controlla({ claim: { testo: "", corpo: null } }), "avviso")).toEqual([]);
  });

  it("un claim omesso perché non entra è un avviso del renderer, e passa da `problemi`", () => {
    const e = controlla({
      problemi: [{ chiave: "cattura/claim", livello: "avviso", messaggio: "Claim: omesso dal video perché non entra in una riga." }],
      claim: { testo: "troppo lungo", corpo: null },
    });
    expect(ids(e, "avviso").length).toBeGreaterThan(0);
    expect(e.richiedeConferma).toBe(true);
  });
});

describe("la conferma vale per quell'esatto video", () => {
  const conAvviso = () => controlla({ claim: { testo: "x", corpo: 26 } });

  it("con l'impronta letta, gli avvisi passano", () => {
    const primo = conAvviso();
    const e = controlla({ claim: { testo: "x", corpo: 26 }, conferma: { impronta: primo.impronta } });
    expect(e.confermaValida).toBe(true);
    expect(e.puoiProcedere).toBe(true);
  });

  it("una conferma di un'altra verifica non vale", () => {
    const e = controlla({ claim: { testo: "x", corpo: 26 }, conferma: { impronta: "altra" } });
    expect(e.confermaValida).toBe(false);
    expect(e.puoiProcedere).toBe(false);
  });

  it("cambiando il contenuto l'impronta cambia, e la conferma precedente smette di valere", () => {
    const primo = conAvviso();
    const cambiato = controlla({
      contenuto: { ...BOZZA, editoriale: { ...BOZZA.editoriale, cta: "Prenota ora" } },
      claim: { testo: "x", corpo: 26 },
      conferma: { impronta: primo.impronta },
    });
    expect(cambiato.impronta).not.toBe(primo.impronta);
    expect(cambiato.confermaValida).toBe(false);
  });

  it("cambiando la timeline (un gruppo in meno) l'impronta cambia", () => {
    const primo = conAvviso();
    const senzaClaim = controlla({ claim: { testo: "x", corpo: 26 }, timeline: costruisciTimeline(["intestazione", "kicker", "titolo", "dati", "cta", "marchio"]) });
    expect(senzaClaim.impronta).not.toBe(primo.impronta);
  });

  it("l'impronta del video non coincide con quella della Story: le due conferme non si scambiano", () => {
    const story = preflightTour({ contenuto: BOZZA, formato: "story", sorgenti: SORGENTI, problemi: [], evidenze: evidenze("story.webp"), conferma: null });
    expect(conAvviso().impronta).not.toBe(story.impronta);
  });

  it("senza impronta della Story (controllo rifiutato) nessuna conferma autorizza", () => {
    const e = controlla({ contenuto: { ...BOZZA, categoria: "eventi" }, conferma: { impronta: "qualunque" } });
    expect(e.impronta).toBeNull();
    expect(e.confermaValida).toBe(false);
    expect(e.puoiProcedere).toBe(false);
  });
});

describe("controlliVideo da solo", () => {
  it("ok su tutto: due voci ok e nessun avviso", () => {
    const e = controlliVideo({ timeline: TIMELINE, claim: { corpo: 34 }, capacita: CAPACE, renderer: { pronto: true } });
    expect(e.map((x) => x.livello)).toEqual(["ok", "ok"]);
  });

  it("la selezione della fotografia è quella della Story, non una ricalcolata qui", () => {
    const e = controlla();
    expect(e.selezione).toEqual(selezioneFoto(BOZZA, "story", SORGENTI));
  });
});

describe("la prontezza del renderer, dichiarata: fail-closed", () => {
  it("pronto: nessun errore sul renderer, può procedere", () => {
    const e = controlla({ renderer: { pronto: true } });
    expect(ids(e, "errore")).not.toContain("video-renderer");
    expect(e.puoiProcedere).toBe(true);
  });

  it("non pronto: errore con il motivo dell'analisi, non si procede", () => {
    const motivo = "Il renderer del video non ha risposto: riprova.";
    const e = controlla({ renderer: { pronto: false, codice: "assente", motivo } });
    expect(e.puoiProcedere).toBe(false);
    expect(e.errori.find((x) => x.id === "video-renderer").messaggio).toBe(motivo);
  });

  it.each([
    ["assente", undefined],
    ["null", null],
    ["oggetto vuoto", {}],
    ["pronto come testo", { pronto: "true" }],
    ["pronto come 1", { pronto: 1 }],
    ["pronto indefinito", { pronto: undefined }],
    ["un numero", 7],
    ["un testo", "pronto"],
  ])("dichiarazione %s: non è «pronto» e non autorizza", (_nome, renderer) => {
    const e = controlla({ renderer });
    expect(e.puoiProcedere).toBe(false);
    expect(ids(e, "errore")).toContain("video-renderer");
    expect(e.errori.find((x) => x.id === "video-renderer").messaggio).toMatch(/non ha dichiarato di essere pronto/);
  });

  it("nemmeno una conferma degli avvisi autorizza un renderer non pronto", () => {
    const prima = controlla({ renderer: { pronto: true }, claim: { testo: BOZZA.editoriale.claim, corpo: PARAMETRI_VIDEO.claimCorpoStaticoPx } });
    expect(prima.richiedeConferma).toBe(true);
    const dopo = controlla({ renderer: { pronto: false, motivo: "x" }, claim: { testo: BOZZA.editoriale.claim, corpo: PARAMETRI_VIDEO.claimCorpoStaticoPx }, conferma: { impronta: prima.impronta } });
    expect(dopo.puoiProcedere).toBe(false);
  });
});
