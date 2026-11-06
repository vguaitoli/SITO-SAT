import { describe, expect, it } from "vitest";
import { FOTO } from "../../design/tokens";
import { GEOMETRIA } from "../../design/tour";
import { costruisciTimeline, derivaFoto, statoAlTempo } from "../../design/tour-video";
import { geometriaCover } from "../../template/geometria-foto";
import { VELO_STORY, componiFotogramma, parsaVelo, rettangoliDati } from "./composizione";

/**
 * La composizione di un fotogramma, osservata da un **registratore**.
 *
 * Un contesto 2D finto annota ogni chiamata e ogni proprietà scritta. Non
 * prova che i pixel siano belli — questo lo prova il browser —, prova le cose
 * che una composizione sbagliata farebbe diversamente: quale immagine si disegna
 * e dove, con che opacità, in che ordine, e soprattutto **che nessun filtro
 * venga applicato**, perché il look è già nei pixel della fotografia trattata.
 */

function registratore() {
  const chiamate = [];
  const scritte = [];
  const gradienti = [];
  const stato = {};
  const ctx = new Proxy(
    {},
    {
      get(_, nome) {
        if (nome in stato) return stato[nome];
        if (nome === "createLinearGradient") {
          return (...a) => {
            const g = { args: a, fermate: [], addColorStop: (p, c) => g.fermate.push([p, c]) };
            gradienti.push(g);
            chiamate.push(["createLinearGradient", ...a]);
            return g;
          };
        }
        return (...a) => chiamate.push([String(nome), ...a]);
      },
      set(_, nome, valore) {
        stato[nome] = valore;
        // Un gradiente porta funzioni: si annota la sua descrizione, confrontabile.
        scritte.push([String(nome), valore && valore.fermate ? ["gradiente", valore.args, valore.fermate] : valore]);
        return true;
      },
    },
  );
  return { ctx, chiamate, scritte, gradienti };
}

const IMM = { id: "immagine-trattata" };
const TELAIO = { id: "telaio" };
const livello = (id, riquadro) => ({ sorgente: { id }, riquadro });
const RIQUADRI = {
  intestazione: { x: 88, y: 262, w: 124, h: 21 },
  kicker: { x: 66, y: 903, w: 237, h: 68 },
  titolo: { x: 93, y: 968, w: 674, h: 101 },
  claim: { x: 66, y: 1206, w: 590, h: 74 },
  cta: { x: 88, y: 1435, w: 224, h: 24 },
  marchio: { x: 88, y: 1499, w: 253, h: 56 },
  dati: { x: 88, y: 1283, w: 904, h: 121 },
};

function risorse({ celle = 2, ritaglio = { zoom: 1, x: 0.5, y: 0.5, specchiata: false }, foto = true } = {}) {
  return {
    larghezza: 1080,
    altezza: 1920,
    foto: foto ? { immagine: IMM, larghezza: 3000, altezza: 4000, ritaglio } : null,
    telaio: TELAIO,
    celle,
    livelli: {
      intestazione: livello("intestazione", RIQUADRI.intestazione),
      kicker: livello("kicker", RIQUADRI.kicker),
      titolo: livello("titolo", RIQUADRI.titolo),
      claim: livello("claim", RIQUADRI.claim),
      cta: livello("cta", RIQUADRI.cta),
      marchio: livello("marchio", RIQUADRI.marchio),
      dati: { sorgente: { id: "dati" }, riquadro: RIQUADRI.dati },
    },
  };
}

const COMPLETA = costruisciTimeline(["intestazione", "kicker", "titolo", "claim", "dati", "cta", "marchio"], { celle: 2 });
const disegni = (r) => r.chiamate.filter((c) => c[0] === "drawImage");
const daId = (d, id) => d.filter((c) => c[1].id === id);

describe("la fotografia", () => {
  it("si disegna con la geometria `cover` del renderer, a zoom 1 all'inizio", () => {
    const r = registratore();
    componiFotogramma(r.ctx, statoAlTempo(COMPLETA, 0), risorse());
    const [foto] = daId(disegni(r), "immagine-trattata");
    const g = geometriaCover({ intrinseca: { larghezza: 3000, altezza: 4000 }, contenitore: { larghezza: 1080, altezza: 1920 }, zoom: 1, x: 0.5, y: 0.5 });
    expect(foto.slice(2)).toEqual([g.sinistra, g.alto, g.larghezza, g.altezza]);
  });

  it("lo zoom del ritaglio e la deriva si moltiplicano: alla fine l'inquadratura è più stretta del 6%", () => {
    const r = registratore();
    const fine = COMPLETA.durata;
    componiFotogramma(r.ctx, statoAlTempo(COMPLETA, fine), risorse({ ritaglio: { zoom: 1.5, x: 0.3, y: 0.7 } }));
    const [foto] = daId(disegni(r), "immagine-trattata");
    const g = geometriaCover({ intrinseca: { larghezza: 3000, altezza: 4000 }, contenitore: { larghezza: 1080, altezza: 1920 }, zoom: 1.5 * derivaFoto(fine, fine), x: 0.3, y: 0.7 });
    expect(foto.slice(2)).toEqual([g.sinistra, g.alto, g.larghezza, g.altezza]);
  });

  it("con ritaglio specchiato la fotografia si ribalta attorno al proprio centro, e il ribaltamento non si propaga ai testi", () => {
    const r = registratore();
    componiFotogramma(r.ctx, statoAlTempo(COMPLETA, 0), risorse({ ritaglio: { zoom: 1, x: 0.5, y: 0.5, specchiata: true } }));
    const nomi = r.chiamate.map((c) => c[0]);
    expect(nomi.indexOf("scale")).toBeGreaterThan(-1);
    expect(r.chiamate.find((c) => c[0] === "scale").slice(1)).toEqual([-1, 1]);
    // save/restore a coppie: il ribaltamento resta confinato alla fotografia.
    expect(nomi.filter((n) => n === "save").length).toBe(nomi.filter((n) => n === "restore").length);
    expect(nomi.indexOf("restore")).toBeLessThan(nomi.indexOf("createLinearGradient"));
  });

  it("senza specchio non si tocca la trasformazione", () => {
    const r = registratore();
    componiFotogramma(r.ctx, statoAlTempo(COMPLETA, 0), risorse());
    expect(r.chiamate.some((c) => c[0] === "scale")).toBe(false);
  });

  it("una geometria non calcolabile solleva: non si disegna con numeri provvisori", () => {
    const r = registratore();
    const rs = risorse();
    rs.foto.larghezza = 0;
    expect(() => componiFotogramma(r.ctx, statoAlTempo(COMPLETA, 0), rs)).toThrow(/Geometria/);
  });

  it("senza fotografia si compone lo stesso (fondo, velo, testi): è il pre-flight a vietarlo, non il disegno", () => {
    const r = registratore();
    expect(() => componiFotogramma(r.ctx, statoAlTempo(COMPLETA, 3), risorse({ foto: false }))).not.toThrow();
    expect(daId(disegni(r), "immagine-trattata")).toEqual([]);
  });
});

describe("il look è nei pixel: nessun filtro, mai", () => {
  it("la composizione non scrive `filter` — né un secondo trattamento né quello CSS", () => {
    for (const t of [0, 1, 5, COMPLETA.durata]) {
      const r = registratore();
      componiFotogramma(r.ctx, statoAlTempo(COMPLETA, t), risorse());
      const filtri = r.scritte.filter(([nome]) => nome === "filter");
      expect(filtri, `t=${t}`).toEqual([]);
    }
  });

  it("e quel filtro, se qualcuno lo scrivesse, il registratore lo vedrebbe: la prova morde", () => {
    const r = registratore();
    r.ctx.filter = FOTO.filtro;
    expect(r.scritte.some(([nome, v]) => nome === "filter" && v === FOTO.filtro)).toBe(true);
  });
});

describe("il velo viene dai token", () => {
  it("parsaVelo legge `FOTO.velo.medio`: tre fermate, 0 / 55 / 100 per cento", () => {
    const f = parsaVelo(FOTO.velo.medio);
    expect(f.map((x) => x.posizione)).toEqual([0, 0.55, 1]);
    expect(f.map((x) => x.colore)).toEqual(["rgba(28,24,20,0.25)", "rgba(28,24,20,0.60)", "rgba(28,24,20,0.92)"]);
    expect(VELO_STORY.length).toBe(3);
  });

  it("si disegna dall'alto al basso della tela, con le fermate dei token", () => {
    const r = registratore();
    componiFotogramma(r.ctx, statoAlTempo(COMPLETA, 0), risorse());
    expect(r.gradienti.length).toBe(1);
    expect(r.gradienti[0].args).toEqual([0, 0, 0, 1920]);
    expect(r.gradienti[0].fermate).toEqual(VELO_STORY.map((f) => [f.posizione, f.colore]));
  });

  it("un gradiente che non è a 180° o senza fermate non si accetta in silenzio", () => {
    expect(() => parsaVelo("linear-gradient(90deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0) 100%)")).toThrow(/180deg/);
    expect(() => parsaVelo("linear-gradient(180deg, rgba(0,0,0,1) 0%)")).toThrow(/due fermate/);
    expect(() => parsaVelo("rosso")).toThrow(/interpretabile/);
  });
});

describe("l'ordine di disegno", () => {
  it("fondo, fotografia, velo, telaio, poi i testi nell'ordine di entrata", () => {
    const r = registratore();
    componiFotogramma(r.ctx, statoAlTempo(COMPLETA, COMPLETA.durata), risorse());
    const ordine = disegni(r).map((c) => c[1].id);
    expect(ordine).toEqual(["immagine-trattata", "telaio", "intestazione", "kicker", "titolo", "claim", "dati", "dati", "dati", "cta", "marchio"]);
    const nomi = r.chiamate.map((c) => c[0]);
    // Il velo si crea dopo la fotografia e prima del telaio.
    const iFoto = r.chiamate.findIndex((c) => c[0] === "drawImage" && c[1].id === "immagine-trattata");
    const iVelo = nomi.indexOf("createLinearGradient");
    const iTelaio = r.chiamate.findIndex((c) => c[0] === "drawImage" && c[1].id === "telaio");
    expect(iFoto).toBeLessThan(iVelo);
    expect(iVelo).toBeLessThan(iTelaio);
  });
});

describe("i testi: opacità, posizione, assenza", () => {
  it("a 0,00 s si vedono intestazione, kicker e titolo, a opacità piena e senza salita", () => {
    const r = registratore();
    componiFotogramma(r.ctx, statoAlTempo(COMPLETA, 0), risorse());
    const ids = disegni(r).map((c) => c[1].id);
    expect(ids).toContain("intestazione");
    expect(ids).toContain("kicker");
    expect(ids).toContain("titolo");
    // Nessun gruppo ancora da entrare compare: un gruppo a opacità 0 non si disegna.
    for (const assente of ["claim", "cta", "marchio", "dati"]) expect(ids).not.toContain(assente);
    const t = daId(disegni(r), "titolo")[0];
    expect(t.slice(6, 8)).toEqual([RIQUADRI.titolo.x, RIQUADRI.titolo.y]);
  });

  it("l'opacità e la salita di un gruppo in entrata sono quelle dello stato", () => {
    const r = registratore();
    const s = statoAlTempo(COMPLETA, 1.0);
    // Il registratore non conosce l'opacità al momento di drawImage: la si legge dalla scrittura precedente.
    const globale = [];
    r.ctx.drawImage = undefined;
    const proxy = new Proxy(r.ctx, {
      get(t, n) {
        if (n === "drawImage") return (...a) => globale.push({ id: a[0].id, alfa: r.ctx.globalAlpha, a });
        return t[n];
      },
    });
    componiFotogramma(proxy, s, risorse());
    const claim = globale.find((g) => g.id === "claim");
    expect(claim.alfa).toBeCloseTo(s.gruppi.claim.alfa, 12);
    expect(claim.a[6]).toBeCloseTo(RIQUADRI.claim.y + s.gruppi.claim.dy, 9);
    expect(claim.alfa).toBeGreaterThan(0);
    expect(claim.alfa).toBeLessThan(1);
  });

  it("alla fine ogni testo è alla sua posizione e a opacità piena", () => {
    const globale = [];
    const r = registratore();
    const proxy = new Proxy(r.ctx, {
      get(t, n) {
        if (n === "drawImage") return (...a) => globale.push({ id: a[0].id, alfa: r.ctx.globalAlpha, a });
        return t[n];
      },
    });
    componiFotogramma(proxy, statoAlTempo(COMPLETA, COMPLETA.durata), risorse());
    for (const id of ["intestazione", "kicker", "titolo", "claim", "cta", "marchio"]) {
      const g = globale.find((x) => x.id === id);
      expect(g.alfa, id).toBe(1);
      expect(g.a[6], id).toBe(RIQUADRI[id].y);
    }
  });

  it("un gruppo assente dallo stato non si disegna, anche se il livello esiste", () => {
    const tl = costruisciTimeline(["intestazione", "titolo", "marchio"], { celle: 0 });
    const r = registratore();
    componiFotogramma(r.ctx, statoAlTempo(tl, tl.durata), risorse({ celle: 0 }));
    const ids = disegni(r).map((c) => c[1].id);
    expect(ids).toEqual(["immagine-trattata", "telaio", "intestazione", "titolo", "marchio"]);
  });

  it("il filetto dei dati si traccia da sinistra: la larghezza di destinazione cresce con l'avanzamento", () => {
    const dati = COMPLETA.voci.find((v) => v.id === "dati");
    const rett = rettangoliDati(2).filo;
    const larg = (t) => {
      const r = registratore();
      componiFotogramma(r.ctx, statoAlTempo(COMPLETA, t), risorse());
      const f = daId(disegni(r), "dati").find((c) => c[2] === rett.x && c[3] === rett.y);
      return f ? f[8] : 0;
    };
    expect(larg(dati.inizio - 0.01)).toBe(0);
    const meta = larg(dati.inizio + 0.2);
    expect(meta).toBeGreaterThan(0);
    expect(meta).toBeLessThan(rett.w);
    expect(larg(dati.inizio + dati.entrata + 0.1)).toBeCloseTo(rett.w, 6);
  });

  it("le celle dati hanno i rettangoli del renderer: stessa larghezza di colonna e stesso passo", () => {
    const due = rettangoliDati(2);
    const g = GEOMETRIA.story;
    expect(due.celle.length).toBe(2);
    expect(due.celle[0].y).toBe(g.righe.dati.y - 6);
    expect(due.celle[1].x - due.celle[0].x).toBe(due.celle[0].w + 24);
    // Con una cella sola riempie l'area utile.
    expect(rettangoliDati(1).celle[0].w).toBe(g.area.larghezza);
    expect(rettangoliDati(0).celle).toEqual([]);
  });
});

describe("è una funzione dello stato: preview ed export non possono divergere", () => {
  it("stesso stato, stesse chiamate, chiunque la chieda", () => {
    const a = registratore();
    const b = registratore();
    const s = statoAlTempo(COMPLETA, 5.37);
    componiFotogramma(a.ctx, s, risorse());
    componiFotogramma(b.ctx, structuredClone(s), risorse());
    expect(b.chiamate).toEqual(a.chiamate);
    expect(b.scritte).toEqual(a.scritte);
  });

  it("non dipende dalla storia: disegnare prima altri istanti non cambia il fotogramma", () => {
    const pulito = registratore();
    componiFotogramma(pulito.ctx, statoAlTempo(COMPLETA, 7), risorse());
    const sporco = registratore();
    for (const t of [0, 3, 12, 1]) componiFotogramma(sporco.ctx, statoAlTempo(COMPLETA, t), risorse());
    const ultimo = registratore();
    componiFotogramma(ultimo.ctx, statoAlTempo(COMPLETA, 7), risorse());
    expect(ultimo.chiamate).toEqual(pulito.chiamate);
  });

  it("due istanti diversi producono fotogrammi diversi: il tempo conta davvero", () => {
    const a = registratore();
    const b = registratore();
    componiFotogramma(a.ctx, statoAlTempo(COMPLETA, 1), risorse());
    componiFotogramma(b.ctx, statoAlTempo(COMPLETA, 2), risorse());
    expect(b.chiamate).not.toEqual(a.chiamate);
  });
});
