import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  conImpronta,
  controlloPacchettoEventi,
  controlloPreflightEventi,
  creaLavoroExport,
  esporta,
  esportaPacchetto,
  improntaGenerica,
  normalizzaControllo,
  vietaAssetSensibili,
} from "./esporta";
import { creaZip } from "./zip";

/** Il motore fotografa con html2canvas: qui la cattura è finta e contata. */
const spie = vi.hoisted(() => ({ sequenze: [], scaricati: [], durante: null }));

vi.mock("./cattura", async (importaOriginale) => {
  const vero = await importaOriginale();
  return {
    ...vero,
    catturaSequenza: async (elementi) => {
      spie.sequenze.push(elementi.map((e) => e.nome));
      // Una battuta per annullare **mentre** la cattura è già partita: è il
      // caso che html2canvas non sa interrompere, e che il motore deve
      // comunque non consegnare.
      spie.durante?.();
      return {
        file: elementi.map((e) => ({ nome: e.nome, blob: new Blob([e.nome]), ms: 1 })),
        msTotale: 1,
        memoria: null,
      };
    },
    scarica: (blob, nome) => spie.scaricati.push({ nome, byte: blob.size }),
  };
});

/**
 * Ciò che entra in un pacchetto.
 *
 * Il requisito «il GPX non finisce mai in un export» è la ragione per cui il
 * controllo esiste come funzione invece che come commento: si può verificare.
 */

describe("vietaAssetSensibili", () => {
  const vuoto = new Uint8Array([0]);

  it("lascia passare i PNG e la caption", () => {
    const file = [
      { nome: "01-cover.png", dati: vuoto },
      { nome: "story/03-mappa.png", dati: vuoto },
      { nome: "caption.txt", dati: vuoto },
    ];
    expect(vietaAssetSensibili(file)).toHaveLength(3);
  });

  it("rifiuta un GPX, anche mascherato", () => {
    expect(() => vietaAssetSensibili([{ nome: "percorso.gpx", dati: vuoto }]))
      .toThrow(/percorso\.gpx/);
    expect(() => vietaAssetSensibili([{ nome: "TRACCIA.GPX", dati: vuoto }]))
      .toThrow(/ammessi solo PNG/);
  });

  it("rifiuta qualsiasi altro allegato", () => {
    for (const nome of ["dati.json", "backup.zip", "note.txt", "foto.jpg"]) {
      expect(() => vietaAssetSensibili([{ nome, dati: vuoto }])).toThrow();
    }
  });
});

describe("creaZip", () => {
  it("produce un archivio con la firma ZIP e una voce per file", async () => {
    const codifica = new TextEncoder();
    const zip = creaZip([
      { nome: "01-cover.png", dati: codifica.encode("finto png") },
      { nome: "caption.txt", dati: codifica.encode("Quattro giorni di sterrato.") },
    ]);
    const byte = new Uint8Array(await zip.arrayBuffer());

    // "PK\x03\x04": intestazione locale del primo file.
    expect([...byte.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    // Il record di fine dichiara due voci.
    const fine = byte.length - 22;
    expect(byte[fine + 8] + (byte[fine + 9] << 8)).toBe(2);
    expect(zip.type).toBe("application/zip");
  });
});

/* ================================================================== *
 * 6.3N — il controllo arriva da fuori, e non si crede sulla parola
 * ================================================================== */

const voce = (livello, id) => ({ livello, id, messaggio: `${id} (${livello})` });

/** Una bozza EVENTI abbastanza completa da non produrre errori strutturali. */
const evento = () => ({
  id: "e1",
  categoria: "eventi",
  formato: "post",
  variante: "standard",
  titolo: "Evento Di Prova",
  fattuali: { nome: "Evento Di Prova", prezzo: "10 €", periodo: "Aprile", luogo: "Sardegna" },
  editoriale: { cta: "Scrivici", kicker: "Sardegna", caption: { testo: "Testo." } },
  media: { cover: { idBlob: "b1", zoom: 1, x: 0.5, y: 0.5 }, esperienza: [], sfondi: {} },
  mappa: { gpx: null, conservaGpx: true },
  visual: {},
});

const VOCI = [{ id: "b1", larghezza: 3000, altezza: 2000 }];
const elemento = (nome = "post.png", formato = "post") => ({
  id: nome, nome, formato, nodo: { id: nome },
});

beforeEach(() => {
  spie.sequenze = [];
  spie.scaricati = [];
  spie.durante = null;
});

describe("normalizzaControllo è chiusa in difetto", () => {
  const buono = {
    esiti: [voce("ok", "a")], errori: [], avvisi: [],
    puoiCatturare: true, impronta: "x", confermaValida: false,
  };

  it("accetta soltanto la forma completa", () => {
    expect(normalizzaControllo(buono)).toMatchObject({ puoiCatturare: true, impronta: "x" });
    // Un'impronta assente è legittima: significa «non identificabile».
    expect(normalizzaControllo({ ...buono, impronta: null })).toBeTruthy();
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["un oggetto vuoto", {}],
    ["una stringa", "va bene"],
    ["un numero", 1],
    ["true", true],
    ["esiti non array", { ...buono, esiti: "niente" }],
    ["errori non array", { ...buono, errori: null }],
    ["avvisi con voci senza livello", { ...buono, avvisi: [{ id: "a" }] }],
    ["autorizzazione di stringa", { ...buono, puoiCatturare: "true" }],
    ["autorizzazione mancante", { ...buono, puoiCatturare: undefined }],
    ["impronta numerica", { ...buono, impronta: 7 }],
    ["confermaValida mancante", { ...buono, confermaValida: undefined }],
  ])("rifiuta %s", (_nome, grezzo) => {
    expect(normalizzaControllo(grezzo)).toBeNull();
  });
});

describe("il motore non si fida del controllo che riceve", () => {
  const eseguiCon = (controllo, extra = {}) =>
    esporta({
      elementi: [elemento()],
      contenuto: evento(),
      vociMedia: VOCI,
      controllo,
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
      ...extra,
    });

  it("un controllo che lancia blocca, e non cattura niente", async () => {
    const esito = await eseguiCon(() => { throw new Error("caduto"); });
    expect(esito.esito).toBe("bloccato");
    expect(esito.malformato).toMatch(/ha sollevato: caduto/);
    expect(spie.sequenze).toEqual([]);
    expect(spie.scaricati).toEqual([]);
  });

  it.each([
    ["undefined", () => undefined],
    ["null", () => null],
    ["un oggetto vuoto", () => ({})],
    ["un booleano", () => true],
    ["un'autorizzazione di stringa", () => ({
      esiti: [], errori: [], avvisi: [], puoiCatturare: "true", impronta: "x", confermaValida: true,
    })],
  ])("un controllo che risponde %s fallisce chiuso", async (_n, controllo) => {
    const esito = await eseguiCon(controllo);
    expect(esito.esito).toBe("bloccato");
    expect(esito.malformato).toBeTruthy();
    expect(spie.sequenze).toEqual([]);
    expect(spie.scaricati).toEqual([]);
  });

  it("un controllo che non è una funzione blocca", async () => {
    const esito = await eseguiCon({ puoiCatturare: true });
    expect(esito.esito).toBe("bloccato");
    expect(esito.malformato).toMatch(/non è una funzione/);
  });

  /**
   * L'autorizzazione dev'essere **dichiarata**: un esito senza errori e senza
   * avvisi che non dice `puoiCatturare: true` resta un blocco. Il motore non
   * deduce un sì dall'assenza di no.
   */
  it("senza errori e senza avvisi, ma senza autorizzazione, non si cattura", async () => {
    const esito = await eseguiCon(() => ({
      esiti: [voce("ok", "a")], errori: [], avvisi: [],
      puoiCatturare: false, impronta: "x", confermaValida: false,
    }));
    expect(esito.esito).toBe("bloccato");
    expect(esito.soloAvvisi).toBe(false);
    expect(spie.sequenze).toEqual([]);
  });

  it("il controllo iniettato viene davvero chiamato, con i formati del gesto", async () => {
    const visti = [];
    await eseguiCon((ctx) => {
      visti.push(ctx);
      return { esiti: [], errori: [], avvisi: [], puoiCatturare: true, impronta: "x", confermaValida: false };
    });
    expect(visti).toHaveLength(1);
    expect(visti[0].formati).toEqual(["post"]);
    expect(visti[0].contenuto.id).toBe("e1");
    expect(spie.sequenze).toEqual([["post.png"]]);
  });
});

describe("il percorso predefinito resta quello di EVENTI", () => {
  it("senza controllo iniettato si usa il pre-flight EVENTI", async () => {
    const opzioni = {
      elementi: [elemento()],
      contenuto: evento(),
      vociMedia: VOCI,
      onAvanzamento: () => {},
    };
    const primo = await esporta({ ...opzioni, lavoro: creaLavoroExport() });

    /*
     * Si ferma sugli avvisi, e sono **quelli di EVENTI**: caption corta,
     * caption senza CTA, font. È la prova che il percorso predefinito non è
     * cambiato — nessun controllo iniettato, nessuna rubrica indovinata.
     */
    expect(primo.esito).toBe("bloccato");
    expect(primo.soloAvvisi).toBe(true);
    expect(primo.controllo.avvisi.map((a) => a.id)).toContain("caption-corta");
    expect(spie.sequenze).toEqual([]);

    // E con la conferma esatta l'esportazione arriva in fondo, come prima.
    const secondo = await esporta({
      ...opzioni, conferma: { impronta: primo.impronta }, lavoro: creaLavoroExport(),
    });
    expect(secondo.esito).toBe("fatto");
    expect(spie.scaricati).toHaveLength(1);
  });

  it("il pacchetto predefinito somma un pre-flight per formato", () => {
    const controllo = controlloPacchettoEventi({
      contenuto: evento(), vociMedia: VOCI, problemi: [], formati: ["post", "story"], conferma: null,
    });
    expect(controllo.impronta).toBeTruthy();
    expect(controllo.esiti.length).toBeGreaterThan(0);
  });

  /**
   * Il motore generico non conosce TOUR: non lo importa, non lo nomina, non ha
   * un ramo per rubrica. È il vincolo che questo capitolo esiste per rispettare.
   */
  it("il modulo del motore non importa TOUR e non si dirama per rubrica", () => {
    const sorgente = readFileSync(path.resolve(__dirname, "esporta.js"), "utf8");
    // Il codice, senza i commenti: la prosa può nominare TOUR per spiegare
    // perché il motore non lo conosce, e nominarlo lì non è un ramo.
    const codice = sorgente
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");

    expect(codice).not.toContain("preflight-tour");
    expect(codice).not.toContain("preflightTour");
    expect(codice).not.toContain("PostTour");
    expect(codice).not.toContain("StoryTour");
    expect(codice).not.toContain("pacchetto-tour");
    // Nessun ramo per rubrica, in nessuna delle forme consuete.
    expect(codice).not.toMatch(/categoria\s*===/);
    expect(codice).not.toMatch(/switch\s*\(\s*[\w.?]*categoria/);
    // E un solo import di pre-flight: quello generale.
    const importati = [...sorgente.matchAll(/^import .*from\s+"([^"]+)"/gm)].map((m) => m[1]);
    expect(importati).toEqual(["../preflight", "./cattura", "./zip"]);
  });
});

describe("la conferma vale per la verifica che è stata letta", () => {
  /** Un controllo con un avviso solo, che usa l'impronta generica. */
  const conUnAvviso = (extra = {}) => (ctx) =>
    conImpronta({
      esiti: [voce("avviso", "a")],
      errori: [],
      avvisi: [voce("avviso", "a")],
      contenuto: ctx.contenuto,
      vociMedia: ctx.vociMedia,
      problemi: ctx.problemi,
      formati: ctx.formati,
      conferma: ctx.conferma,
      ...extra,
    });

  const giro = (conferma, contenuto = evento(), problemi = []) =>
    esporta({
      elementi: [elemento()],
      contenuto,
      vociMedia: VOCI,
      problemi,
      conferma,
      controllo: conUnAvviso(),
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });

  it("senza conferma si blocca e si offre l'impronta", async () => {
    const esito = await giro(null);
    expect(esito.esito).toBe("bloccato");
    expect(esito.soloAvvisi).toBe(true);
    expect(typeof esito.impronta).toBe("string");
    expect(spie.sequenze).toEqual([]);
  });

  it("con l'impronta esatta si cattura", async () => {
    const primo = await giro(null);
    const secondo = await giro({ impronta: primo.impronta });
    expect(secondo.esito).toBe("fatto");
    expect(secondo.controllo.confermaValida).toBe(true);
    expect(spie.scaricati).toHaveLength(1);
  });

  it.each([
    ["un'impronta inventata", { impronta: "qualunque-cosa" }],
    ["un booleano travestito", { impronta: true }],
    ["un oggetto vuoto", {}],
  ])("con %s non si cattura", async (_n, conferma) => {
    await giro(null);
    const esito = await giro(conferma);
    expect(esito.esito).toBe("bloccato");
    expect(esito.controllo.confermaValida).toBe(false);
    expect(spie.scaricati).toEqual([]);
  });

  it("cambiato il contenuto dopo la conferma, si torna a chiedere", async () => {
    const primo = await giro(null);
    const modificato = { ...evento(), editoriale: { ...evento().editoriale, kicker: "Altro" } };
    const esito = await giro({ impronta: primo.impronta }, modificato);
    expect(esito.esito).toBe("bloccato");
    expect(esito.soloAvvisi).toBe(true);
  });

  it("cambiata la fotografia o il ritaglio, si torna a chiedere", async () => {
    const primo = await giro(null);
    const base = evento();
    for (const media of [
      { ...base.media, cover: { idBlob: "altro", zoom: 1, x: 0.5, y: 0.5 } },
      { ...base.media, cover: { idBlob: "b1", zoom: 1.6, x: 0.5, y: 0.5 } },
      { ...base.media, cover: { idBlob: "b1", zoom: 1, x: 0.2, y: 0.9 } },
    ]) {
      const esito = await giro({ impronta: primo.impronta }, { ...base, media });
      expect(esito.esito).toBe("bloccato");
    }
    expect(spie.scaricati).toEqual([]);
  });

  it("cambiati i problemi del renderer, si torna a chiedere", async () => {
    const primo = await giro(null);
    const esito = await giro({ impronta: primo.impronta }, evento(), [
      { chiave: "vista/foto", livello: "avviso", messaggio: "comparso dopo" },
    ]);
    expect(esito.esito).toBe("bloccato");
  });

  it("cambiato l'insieme degli avvisi, si torna a chiedere", async () => {
    const primo = await esporta({
      elementi: [elemento()], contenuto: evento(), vociMedia: VOCI,
      conferma: null, controllo: conUnAvviso(),
      lavoro: creaLavoroExport(), onAvanzamento: () => {},
    });
    // Stessa bozza, stesso renderer: cambia solo che il pre-flight trova due
    // avvisi invece di uno. La conferma di prima non può coprire il secondo.
    const esito = await esporta({
      elementi: [elemento()], contenuto: evento(), vociMedia: VOCI,
      conferma: { impronta: primo.impronta },
      controllo: (ctx) => conImpronta({
        esiti: [voce("avviso", "a"), voce("avviso", "b")],
        errori: [],
        avvisi: [voce("avviso", "a"), voce("avviso", "b")],
        contenuto: ctx.contenuto, vociMedia: ctx.vociMedia, problemi: ctx.problemi,
        formati: ctx.formati, conferma: ctx.conferma,
      }),
      lavoro: creaLavoroExport(), onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("bloccato");
    expect(esito.controllo.avvisi).toHaveLength(2);
  });

  it("gli errori non si superano con nessuna conferma", async () => {
    const controllo = (ctx) => conImpronta({
      esiti: [voce("errore", "rotto")], errori: [voce("errore", "rotto")], avvisi: [],
      contenuto: ctx.contenuto, vociMedia: ctx.vociMedia, problemi: ctx.problemi,
      formati: ctx.formati, conferma: ctx.conferma,
    });
    const opzioni = {
      elementi: [elemento()], contenuto: evento(), vociMedia: VOCI, controllo,
      onAvanzamento: () => {},
    };
    const primo = await esporta({ ...opzioni, conferma: null, lavoro: creaLavoroExport() });
    expect(primo.esito).toBe("bloccato");
    const secondo = await esporta({
      ...opzioni, conferma: { impronta: primo.impronta }, lavoro: creaLavoroExport(),
    });
    expect(secondo.esito).toBe("bloccato");
    expect(spie.sequenze).toEqual([]);
  });

  it("l'impronta generica è deterministica e non dipende dall'ordine delle chiavi", () => {
    const a = improntaGenerica({
      contenuto: { categoria: "eventi", editoriale: { a: 1, b: 2 } },
      vociMedia: VOCI, problemi: [], formati: ["post"], esiti: [voce("ok", "x")],
    });
    const b = improntaGenerica({
      contenuto: { editoriale: { b: 2, a: 1 }, categoria: "eventi" },
      vociMedia: VOCI, problemi: [], formati: ["post"], esiti: [voce("ok", "x")],
    });
    expect(a).toBe(b);
  });

  it("l'impronta non cambia con le revisioni né con l'orologio", () => {
    const base = evento();
    const comune = { vociMedia: VOCI, problemi: [], formati: ["post"], esiti: [voce("ok", "x")] };
    expect(improntaGenerica({ contenuto: { ...base, versioni: [{ n: 1 }] }, ...comune }))
      .toBe(improntaGenerica({ contenuto: { ...base, versioni: [] }, ...comune }));
    expect(improntaGenerica({ contenuto: { ...base, modificato: "2026-01-01" }, ...comune }))
      .toBe(improntaGenerica({ contenuto: { ...base, modificato: "2027-02-02" }, ...comune }));
  });

  it("il controllo EVENTI predefinito produce comunque un'impronta", () => {
    const c = controlloPreflightEventi({
      contenuto: evento(), vociMedia: VOCI, problemi: [], formati: ["post"], conferma: null,
    });
    expect(typeof c.impronta).toBe("string");
    expect(c.confermaValida).toBe(false);
  });
});

describe("il pacchetto controlla tutto l'insieme, non il primo elemento", () => {
  it("riceve i formati di tutte le grafiche", async () => {
    const visti = [];
    await esportaPacchetto({
      elementi: [elemento("post.png", "post"), elemento("story.png", "story")],
      contenuto: evento(),
      controllo: (ctx) => {
        visti.push(ctx.formati);
        return { esiti: [], errori: [], avvisi: [], puoiCatturare: true, impronta: "x", confermaValida: false };
      },
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });
    expect(visti).toEqual([["post", "story"]]);
  });

  it("un nodo mancante ferma tutto prima di controllare", async () => {
    let chiamato = false;
    const esito = await esportaPacchetto({
      elementi: [elemento(), { id: "story", nome: "story.png", formato: "story", nodo: null }],
      contenuto: evento(),
      controllo: () => { chiamato = true; return null; },
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("incompleto");
    expect(esito.mancanti).toEqual(["story"]);
    expect(chiamato).toBe(false);
    expect(spie.sequenze).toEqual([]);
  });

  it("il nome dell'archivio si può imporre dall'esterno", async () => {
    const esito = await esportaPacchetto({
      elementi: [elemento("post.png", "post"), elemento("story.png", "story")],
      contenuto: evento(),
      controllo: () => ({ esiti: [], errori: [], avvisi: [], puoiCatturare: true, impronta: "x", confermaValida: false }),
      nomeArchivio: "supramonte-extreme-tour.zip",
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("fatto");
    expect(spie.scaricati.map((s) => s.nome)).toEqual(["supramonte-extreme-tour.zip"]);
  });
});

/* ================================================================== *
 * Senza elementi, o senza il nodo di un elemento, non si esporta
 * ================================================================== */

/**
 * Un gesto che non ha niente da fotografare non è un gesto riuscito.
 *
 * Il difetto che queste prove escludono nasce a monte: chi chiama può passare
 * una lista vuota — perché ha filtrato via gli elementi senza nodo, o perché i
 * nodi sono spariti fra il controllo di prontezza e l'esecuzione. Il motore
 * arrivava in fondo comunque: `catturaSequenza([])` restituisce zero file,
 * `file.length === 1` è falso, e il ramo del pacchetto produceva e **scaricava
 * uno ZIP senza nessuna grafica dentro**. Un archivio vuoto che si presenta
 * come export riuscito è peggio di un errore: nessuno lo apre subito.
 *
 * Il rifiuto è generico e non sa niente delle rubriche: guarda gli elementi che
 * ha ricevuto, non la categoria del contenuto.
 */
const controlloPermissivo = () => ({
  esiti: [], errori: [], avvisi: [], puoiCatturare: true, impronta: "x", confermaValida: false,
});

describe("senza elementi non si esporta, e non si scarica niente", () => {
  it.each([
    ["esporta", esporta],
    ["esportaPacchetto", esportaPacchetto],
  ])("%s con una lista vuota non produce un file", async (_nome, fn) => {
    const esito = await fn({
      elementi: [],
      contenuto: evento(),
      controllo: controlloPermissivo,
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).not.toBe("fatto");
    expect(esito.esito).toBe("incompleto");
    // Si distingue «non c'era niente da fotografare» da «una grafica manca».
    expect(esito.vuoto).toBe(true);
    expect(esito.mancanti).toEqual([]);
    expect(spie.sequenze).toEqual([]);
    expect(spie.scaricati).toEqual([]);
  });

  it("nemmeno il controllo pre-volo viene consultato: non c'è niente da verificare", async () => {
    let consultato = false;
    const esito = await esporta({
      elementi: [],
      contenuto: evento(),
      controllo: () => { consultato = true; return controlloPermissivo(); },
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("incompleto");
    expect(consultato).toBe(false);
  });

  it.each([
    ["esporta", esporta],
    ["esportaPacchetto", esportaPacchetto],
  ])("%s rifiuta un elemento senza nodo, e dice quale formato manca", async (_nome, fn) => {
    const esito = await fn({
      elementi: [
        { id: "post.png", nome: "post.png", formato: "post", nodo: { id: "post.png" } },
        { id: "story.png", nome: "story.png", formato: "story", nodo: null },
      ],
      contenuto: evento(),
      controllo: controlloPermissivo,
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("incompleto");
    // L'identità che il pannello mostra è quella della grafica, cioè il suo id.
    expect(esito.mancanti).toEqual(["story.png"]);
    // Non si fotografa il solo elemento buono: mezzo pacchetto non è il gesto
    // che è stato chiesto, e un PNG solo non è lo ZIP che si aspettava.
    expect(spie.sequenze).toEqual([]);
    expect(spie.scaricati).toEqual([]);
  });

  it("il rifiuto non nomina nessuna rubrica", () => {
    const sorgente = readFileSync(path.resolve(__dirname, "esporta.js"), "utf8");
    const codice = sorgente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(codice).not.toMatch(/categoria\s*===/);
    expect(codice).not.toContain("tour");
  });
});

/* ================================================================== *
 * L'annullamento che arriva a cattura finita
 * ================================================================== */

/**
 * Il difetto: «Annulla» premuto tardi produceva comunque il file.
 *
 * `catturaSequenza` controlla il segnale prima di ogni elemento, e `cattura`
 * lo controlla attorno a html2canvas. Ma fra l'ultimo di quei controlli e il
 * download restano due attese — `canvas.toBlob` e la costruzione dello ZIP — e
 * lì il segnale non veniva più guardato. Premendo «Annulla» mentre l'ultima
 * grafica stava finendo, il PNG o lo ZIP uscivano lo stesso: l'utente aveva
 * detto di fermarsi e un file compariva nei download.
 *
 * Riprodotto in browser annullando a «Cattura in corso… 1/2».
 *
 * Il motore non può abortire html2canvas — non accetta un segnale — ma può
 * **non consegnare** quel che ha prodotto, ed è l'unica cosa che conta.
 */
describe("un annullamento tardivo non consegna niente", () => {
  /** Un lavoro che viene annullato mentre la cattura è già partita. */
  const annullaDurante = () => {
    const lavoro = creaLavoroExport();
    spie.durante = () => lavoro.annulla();
    return lavoro;
  };

  it.each([
    ["esporta", esporta, 2],
    ["esportaPacchetto", esportaPacchetto, 2],
  ])("%s: annullato dopo l'ultima cattura, nessun file esce", async (_nome, fn, quanti) => {
    const elementi = [elemento("post.png", "post"), elemento("story.png", "story")].slice(0, quanti);
    const esito = await fn({
      elementi,
      contenuto: evento(),
      controllo: controlloPermissivo,
      lavoro: annullaDurante(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("annullato");
    // La cattura è avvenuta — non si può fermare html2canvas — ma niente è uscito.
    expect(spie.sequenze.length).toBe(1);
    expect(spie.scaricati).toEqual([]);
  });

  it("un PNG singolo annullato tardi non si scarica", async () => {
    const esito = await esporta({
      elementi: [elemento("post.png", "post")],
      contenuto: evento(),
      controllo: controlloPermissivo,
      lavoro: annullaDurante(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("annullato");
    expect(spie.scaricati).toEqual([]);
  });

  it("senza annullamento il file esce come sempre", async () => {
    const esito = await esporta({
      elementi: [elemento("post.png", "post")],
      contenuto: evento(),
      controllo: controlloPermissivo,
      lavoro: creaLavoroExport(),
      onAvanzamento: () => {},
    });
    expect(esito.esito).toBe("fatto");
    expect(spie.scaricati).toHaveLength(1);
  });
});
