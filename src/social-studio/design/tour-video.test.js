import { describe, expect, it } from "vitest";
import { contenutoVuoto } from "../fondamenta/schema";
import {
  DERIVA_FOTO,
  DURATA_MASSIMA,
  FPS,
  GRUPPI,
  ID_GRUPPI,
  PARAMETRI_VIDEO,
  TENUTA_FINALE,
  celleDati,
  costruisciTimeline,
  curvaBezier,
  derivaFoto,
  gruppiDaContenuto,
  inizioCella,
  istanteDelFotogramma,
  progresso,
  rivela,
  scegliCorpoClaim,
  statoAlTempo,
  verificaTimeline,
} from "./tour-video";

/**
 * Il contratto temporale della Story video TOUR.
 *
 * Nessun pixel e nessun DOM: i tempi si provano come numeri. Il contenuto è
 * sintetico e dichiarato — nessun tour reale, nessun dato operativo.
 */

const COMPLETO = () => {
  const b = contenutoVuoto({ categoria: "tour", formato: "story" });
  return {
    ...b,
    fattuali: { ...b.fattuali, categoria: "Enduro", nome: "Tour Di Prova", durata: "2 Giorni", livello: "Medio", km: "120 km", periodo: "Aprile", prezzo: "100 €" },
    editoriale: { ...b.editoriale, titoloBreve: "Tour Di Prova", claim: "Un claim di prova", cta: "Scopri il tour" },
  };
};

const senza = (campi) => {
  const c = COMPLETO();
  for (const [ramo, nome] of campi) c[ramo] = { ...c[ramo], [nome]: "" };
  return c;
};

const SENZA_DATI = [["fattuali", "durata"], ["fattuali", "livello"], ["fattuali", "km"], ["fattuali", "periodo"], ["fattuali", "prezzo"]];

const casi = {
  completo: { contenuto: COMPLETO(), claimDisegnato: true, gruppi: ["intestazione", "kicker", "titolo", "claim", "dati", "cta", "marchio"] },
  "senza claim": { contenuto: senza([["editoriale", "claim"]]), claimDisegnato: false, gruppi: ["intestazione", "kicker", "titolo", "dati", "cta", "marchio"] },
  "senza CTA": { contenuto: senza([["editoriale", "cta"]]), claimDisegnato: true, gruppi: ["intestazione", "kicker", "titolo", "claim", "dati", "marchio"] },
  "senza dati": { contenuto: senza(SENZA_DATI), claimDisegnato: true, gruppi: ["intestazione", "kicker", "titolo", "claim", "cta", "marchio"] },
  "solo titolo": {
    contenuto: senza([["editoriale", "claim"], ["editoriale", "cta"], ["fattuali", "categoria"], ...SENZA_DATI]),
    claimDisegnato: false,
    gruppi: ["intestazione", "titolo", "marchio"],
  },
};

describe("quali gruppi esistono, dai campi e non dai pixel", () => {
  for (const [nome, c] of Object.entries(casi)) {
    it(nome, () => {
      expect(gruppiDaContenuto(c.contenuto, { claimDisegnato: c.claimDisegnato })).toEqual(c.gruppi);
    });
  }

  it("un claim valorizzato ma NON disegnato non esiste: la Story lo omette e il video non gli dà tempo", () => {
    expect(gruppiDaContenuto(COMPLETO(), { claimDisegnato: false })).not.toContain("claim");
  });

  it("un claim disegnato ma vuoto non esiste: il segnale del renderer non inventa un gruppo", () => {
    expect(gruppiDaContenuto(senza([["editoriale", "claim"]]), { claimDisegnato: true })).not.toContain("claim");
  });

  it("senza il segnale del renderer il claim non c'è: l'assenza non è un sì", () => {
    expect(gruppiDaContenuto(COMPLETO())).not.toContain("claim");
    expect(gruppiDaContenuto(COMPLETO(), {})).not.toContain("claim");
    expect(gruppiDaContenuto(COMPLETO(), { claimDisegnato: "sì" })).not.toContain("claim");
  });

  it("un campo di soli spazi vale come vuoto", () => {
    const c = COMPLETO();
    c.editoriale.cta = "   ";
    c.fattuali.categoria = "\n";
    const g = gruppiDaContenuto(c, { claimDisegnato: true });
    expect(g).not.toContain("cta");
    expect(g).not.toContain("kicker");
  });

  it("i dati di ripiego contano: togliendo un dato ne subentra un altro, già presente nella bozza", () => {
    // Il livello manca: la Story passa al successivo in ordine di priorità (km).
    const c = senza([["fattuali", "livello"]]);
    expect(gruppiDaContenuto(c, { claimDisegnato: true })).toContain("dati");
    expect(celleDati(c)).toBe(2);
    // …e con un solo dato disponibile la cella è una.
    const uno = senza([["fattuali", "livello"], ["fattuali", "km"], ["fattuali", "periodo"], ["fattuali", "prezzo"]]);
    expect(celleDati(uno)).toBe(1);
    expect(celleDati(senza(SENZA_DATI))).toBe(0);
  });

  it("i dati NON si inventano: l'area e il mezzo, vuoti sul sito, non fanno comparire un gruppo", () => {
    const c = senza(SENZA_DATI);
    c.fattuali.area = "";
    c.fattuali.mezzo = "";
    expect(gruppiDaContenuto(c, { claimDisegnato: true })).not.toContain("dati");
  });

  it("senza titolo non c'è Story: il gruppo manca e la timeline rifiuta", () => {
    const c = COMPLETO();
    c.editoriale.titoloBreve = "";
    c.fattuali.nome = "";
    const g = gruppiDaContenuto(c, { claimDisegnato: true });
    expect(g).not.toContain("titolo");
    expect(() => costruisciTimeline(g)).toThrow(/titolo/i);
  });

  it("il titolo può venire dal nome del tour quando il titolo breve è vuoto", () => {
    const c = COMPLETO();
    c.editoriale.titoloBreve = "";
    expect(gruppiDaContenuto(c, { claimDisegnato: true })).toContain("titolo");
  });

  it("i gruppi escono sempre nell'ordine di entrata", () => {
    const g = gruppiDaContenuto(COMPLETO(), { claimDisegnato: true });
    expect(g).toEqual([...g].sort((a, b) => ID_GRUPPI.indexOf(a) - ID_GRUPPI.indexOf(b)));
  });
});

describe("quando entrano, e quanto dura", () => {
  it("il completo: tempi e durata", () => {
    const t = costruisciTimeline(casi.completo.gruppi, { celle: 2 });
    expect(Object.fromEntries(t.voci.map((v) => [v.id, v.inizio]))).toEqual({
      intestazione: 0, kicker: 0, titolo: 0, claim: 0.8, dati: 4.4, cta: 7.4, marchio: 8.8,
    });
    expect(t.durata).toBe(13.2);
    expect(t.fotogrammi).toBe(396);
  });

  it("l'apertura: intestazione, kicker e titolo sono già presenti a 0,00 s", () => {
    const t = costruisciTimeline(casi.completo.gruppi);
    const s = statoAlTempo(t, 0);
    for (const id of ["intestazione", "kicker", "titolo"]) {
      expect(s.gruppi[id].alfa, id).toBe(1);
      expect(s.gruppi[id].dy, id).toBe(0);
    }
    // …e il resto no: le transizioni cominciano dopo.
    expect(s.gruppi.claim.alfa).toBe(0);
    expect(s.gruppi.cta.alfa).toBe(0);
    expect(s.gruppi.marchio.alfa).toBe(0);
    expect(s.dati.celle.every((c) => c.alfa === 0)).toBe(true);
    expect(s.dati.filo).toBe(0);
  });

  it("a 1,00 s qualcosa si sta già muovendo: non è un'apertura statica", () => {
    const s = statoAlTempo(costruisciTimeline(casi.completo.gruppi), 1.0);
    expect(s.gruppi.claim.alfa).toBeGreaterThan(0);
    expect(s.gruppi.claim.alfa).toBeLessThan(1);
    expect(s.gruppi.claim.dy).toBeGreaterThan(0);
  });

  for (const [nome, c] of Object.entries(casi)) {
    it(`${nome}: nessuna pausa vuota, nessun gruppo vuoto, durata coerente e sotto i 15 s`, () => {
      const t = costruisciTimeline(c.gruppi, { celle: celleDati(c.contenuto) });
      expect(verificaTimeline(t, c.gruppi)).toEqual([]);
      expect(t.durata).toBeLessThanOrEqual(DURATA_MASSIMA);
      expect(t.voci.map((v) => v.id)).toEqual(c.gruppi);
    });
  }

  it("un gruppo assente non riserva tempo: il successivo parte dove sarebbe partito l'assente", () => {
    const con = costruisciTimeline(casi.completo.gruppi);
    const senzaClaim = costruisciTimeline(casi["senza claim"].gruppi);
    const inizio = (t, id) => t.voci.find((v) => v.id === id).inizio;
    // Con il claim i dati partono a 4,4 s; senza, a 0,8 s: partono subito dopo il titolo.
    expect(inizio(con, "dati")).toBe(4.4);
    expect(inizio(senzaClaim, "dati")).toBe(0.8);
    expect(inizio(senzaClaim, "dati")).toBe(inizio(senzaClaim, "titolo") + GRUPPI.find((g) => g.id === "titolo").passo);
  });

  it("con meno gruppi il video dura meno, non di più", () => {
    const durata = (nome) => costruisciTimeline(casi[nome].gruppi).durata;
    expect(durata("senza claim")).toBeLessThan(durata("completo"));
    expect(durata("senza CTA")).toBeLessThan(durata("completo"));
    expect(durata("senza dati")).toBeLessThan(durata("completo"));
    expect(durata("solo titolo")).toBeLessThan(durata("senza claim"));
  });

  it("la durata è un multiplo esatto di fotogramma e non supera mai il tetto", () => {
    for (const c of Object.values(casi)) {
      const t = costruisciTimeline(c.gruppi);
      expect(Math.abs(t.durata * FPS - Math.round(t.durata * FPS))).toBeLessThan(1e-9);
      expect(t.fotogrammi).toBe(Math.round(t.durata * FPS));
    }
  });

  it("anche con ritmi lunghi il video si ferma a 15 s", () => {
    // Una tenuta non può spingere oltre: lo si prova con il tetto, non con un numero.
    const t = costruisciTimeline(casi.completo.gruppi, { celle: 40 });
    expect(t.durata).toBeLessThanOrEqual(DURATA_MASSIMA);
  });

  it("la tenuta finale c'è: l'ultimo fotogramma è la composizione completa", () => {
    const t = costruisciTimeline(casi.completo.gruppi);
    const ultimaFine = Math.max(...t.voci.map((v) => v.fine));
    expect(t.durata - ultimaFine).toBeGreaterThanOrEqual(TENUTA_FINALE - 1 / FPS);
    const s = statoAlTempo(t, istanteDelFotogramma(t.fotogrammi - 1));
    for (const g of Object.values(s.gruppi)) expect(g.alfa).toBe(1);
    expect(s.dati.filo).toBe(1);
    expect(s.dati.celle.every((c) => c.alfa === 1 && c.dy === 0)).toBe(true);
  });

  it("verificaTimeline si accorge di una pausa vuota: il controllo morde", () => {
    const t = costruisciTimeline(casi.completo.gruppi);
    const rotta = { ...t, voci: t.voci.map((v) => (v.id === "dati" ? { ...v, inizio: v.inizio + 1 } : v)) };
    expect(verificaTimeline(rotta, casi.completo.gruppi).join(" ")).toMatch(/pausa vuota prima di dati/);
  });

  it("verificaTimeline si accorge di un gruppo mancante e di una durata oltre il tetto", () => {
    const t = costruisciTimeline(casi.completo.gruppi);
    expect(verificaTimeline({ ...t, voci: t.voci.slice(1) }, casi.completo.gruppi).join(" ")).toMatch(/voci diverse/);
    expect(verificaTimeline({ ...t, durata: 16 }, casi.completo.gruppi).join(" ")).toMatch(/15 secondi|durata incoerente/);
  });
});

describe("lo stato a un istante", () => {
  const timeline = costruisciTimeline(casi.completo.gruppi);

  it("è una funzione pura: stesso istante, stesso stato", () => {
    expect(statoAlTempo(timeline, 5.3)).toEqual(statoAlTempo(timeline, 5.3));
    // …e non dipende dall'ordine in cui lo si chiede.
    const a = statoAlTempo(timeline, 9);
    statoAlTempo(timeline, 2);
    expect(statoAlTempo(timeline, 9)).toEqual(a);
  });

  it("l'opacità non scende mai: un testo, una volta entrato, resta", () => {
    let prima = null;
    for (let i = 0; i < timeline.fotogrammi; i += 1) {
      const s = statoAlTempo(timeline, istanteDelFotogramma(i));
      const ora = [...Object.values(s.gruppi).map((g) => g.alfa), s.dati.filo, ...s.dati.celle.map((c) => c.alfa)];
      if (prima) ora.forEach((v, k) => expect(v).toBeGreaterThanOrEqual(prima[k] - 1e-12));
      prima = ora;
    }
  });

  it("la salita si azzera quando il gruppo è entrato", () => {
    const s = statoAlTempo(timeline, 3.0);
    expect(s.gruppi.claim.alfa).toBe(1);
    expect(s.gruppi.claim.dy).toBe(0);
  });

  it("le celle entrano una dopo l'altra, scaglionate", () => {
    const dati = timeline.voci.find((v) => v.id === "dati");
    expect(inizioCella(dati, 1) - inizioCella(dati, 0)).toBeCloseTo(dati.scaglione, 9);
    const s = statoAlTempo(timeline, inizioCella(dati, 0) + 0.4);
    expect(s.dati.celle[0].alfa).toBeGreaterThan(s.dati.celle[1].alfa);
  });

  it("il filetto precede le celle", () => {
    const dati = timeline.voci.find((v) => v.id === "dati");
    const s = statoAlTempo(timeline, dati.inizio + 0.1);
    expect(s.dati.filo).toBeGreaterThan(0);
    expect(s.dati.celle.every((c) => c.alfa === 0)).toBe(true);
  });

  it("senza dati lo stato non ha il blocco dati", () => {
    const t = costruisciTimeline(casi["senza dati"].gruppi, { celle: 0 });
    expect(statoAlTempo(t, 5).dati).toBeNull();
  });

  it("un gruppo assente non compare nello stato", () => {
    const t = costruisciTimeline(casi["solo titolo"].gruppi, { celle: 0 });
    const s = statoAlTempo(t, 2);
    expect(Object.keys(s.gruppi).sort()).toEqual(["intestazione", "marchio", "titolo"]);
  });

  it("gli istanti dei fotogrammi sono numeri, non letture di un orologio", () => {
    expect(istanteDelFotogramma(0)).toBe(0);
    expect(istanteDelFotogramma(30)).toBe(1);
    expect(istanteDelFotogramma(395)).toBeCloseTo(13.1667, 4);
  });
});

describe("la deriva della fotografia", () => {
  it("parte da 1: il primo fotogramma ha la stessa inquadratura della Story statica", () => {
    expect(derivaFoto(0, 13.2)).toBe(1);
  });

  it("arriva al 6% alla fine, senza oltrepassarlo", () => {
    expect(derivaFoto(13.2, 13.2)).toBeCloseTo(1 + DERIVA_FOTO, 12);
    expect(derivaFoto(99, 13.2)).toBeCloseTo(1 + DERIVA_FOTO, 12);
  });

  it("cresce senza mai tornare indietro", () => {
    let prima = 1;
    for (let i = 0; i <= 396; i += 1) {
      const z = derivaFoto(i / FPS, 13.2);
      expect(z).toBeGreaterThanOrEqual(prima - 1e-12);
      prima = z;
    }
  });

  it("non parte e non si ferma di scatto: la velocità ai due estremi è quasi nulla", () => {
    const v0 = derivaFoto(1 / FPS, 13.2) - derivaFoto(0, 13.2);
    const vMedia = derivaFoto(6.6 + 1 / FPS / 2, 13.2) - derivaFoto(6.6 - 1 / FPS / 2, 13.2);
    expect(v0).toBeLessThan(vMedia / 20);
  });
});

describe("il corpo del claim, solo per il video", () => {
  /** Un metro finto: larghezza proporzionale al corpo, come farebbe un font. */
  const misura = (testo, px) => testo.length * px * 0.55;

  it("prende il più grande che sta in una riga", () => {
    expect(scegliCorpoClaim("corto", 900, misura)).toBe(34);
    // 45 caratteri: a 34 px è 841, ci sta; con 52 non più.
    expect(scegliCorpoClaim("x".repeat(52), 900, misura)).toBe(30);
    expect(scegliCorpoClaim("x".repeat(60), 900, misura)).toBe(26);
  });

  it("non sta nemmeno al corpo statico: nessun corpo, il claim non si disegna", () => {
    expect(scegliCorpoClaim("x".repeat(100), 900, misura)).toBeNull();
  });

  it("non si tronca e non va a due righe: o una riga o niente", () => {
    for (const n of [10, 40, 55, 62, 80, 200]) {
      const px = scegliCorpoClaim("x".repeat(n), 900, misura);
      if (px !== null) expect(misura("x".repeat(n), px)).toBeLessThanOrEqual(898);
    }
  });

  it("un claim vuoto non ha corpo", () => {
    expect(scegliCorpoClaim("", 900, misura)).toBeNull();
    expect(scegliCorpoClaim("   ", 900, misura)).toBeNull();
  });

  it("i corpi del video sono maggiori di quelli della Story statica", () => {
    expect(PARAMETRI_VIDEO.claimCandidatiPx[0]).toBeGreaterThan(PARAMETRI_VIDEO.claimCorpoStaticoPx);
    expect(PARAMETRI_VIDEO.claimCandidatiPx.at(-1)).toBe(PARAMETRI_VIDEO.claimCorpoStaticoPx);
    expect(PARAMETRI_VIDEO.kickerPx).toBeGreaterThan(22);
  });
});

describe("la curva del sito", () => {
  it("è la `[0.22, 1, 0.36, 1]` di Reveal.jsx: 0 e 1 agli estremi, monotona, in anticipo", () => {
    expect(rivela(0)).toBe(0);
    expect(rivela(1)).toBe(1);
    let prima = 0;
    for (let i = 1; i <= 100; i += 1) {
      const y = rivela(i / 100);
      expect(y).toBeGreaterThanOrEqual(prima - 1e-9);
      prima = y;
    }
    // Ease-out forte: a metà del tempo è già oltre l'80%.
    expect(rivela(0.5)).toBeGreaterThan(0.8);
  });

  it("curvaBezier riproduce una curva nota: la lineare", () => {
    const lineare = curvaBezier([0, 0, 1, 1]);
    for (const x of [0.1, 0.37, 0.8]) expect(lineare(x)).toBeCloseTo(x, 4);
  });

  it("progresso: prima dell'inizio 0, dopo la fine 1, e l'entrata 0 vale 1 subito", () => {
    expect(progresso(-1, 0.8, 0.9)).toBe(0);
    expect(progresso(0.8, 0.8, 0.9)).toBe(0);
    expect(progresso(1.25, 0.8, 0.9)).toBeCloseTo(0.5, 9);
    expect(progresso(5, 0.8, 0.9)).toBe(1);
    expect(progresso(0, 0, 0)).toBe(1);
  });
});
