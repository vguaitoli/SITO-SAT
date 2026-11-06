import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import PostTour from "./PostTour";
import StoryTour from "./StoryTour";
import { FornitoreProblemi } from "../../primitivi";
import { FOTO } from "../../../design/tokens";
import { dimenticaTrattamenti, impostaMotoreTrattamento } from "../../trattamento-foto-canvas";

/**
 * Il look della Story TOUR: applicato **ai pixel, una volta sola**.
 *
 * La divergenza era questa: l'anteprima mostrava il filtro CSS e il PNG no,
 * perché html2canvas non lo legge. Qui si prova la correzione dal lato del
 * renderer: la Story disegna una fotografia **già trattata** e nessun filtro
 * CSS, mentre il Post — che non rientra in questo capitolo — resta com'era.
 * Che i pixel siano davvero quelli giusti, e uguali in anteprima, PNG e video,
 * si dimostra da output reali nel browser: un test DOM non lo può dire.
 */

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let contenitore;
let radice;
let ImmagineOriginale;
let motoreChiamate;
let sblocca;

/** Immagini sempre caricate, 2400×2600: lo scopo qui non è la geometria. */
function immaginiCaricate() {
  globalThis.Image = class {
    constructor() {
      this.naturalWidth = 0;
      this.naturalHeight = 0;
      this.complete = false;
    }
    set src(v) {
      this._src = v;
      queueMicrotask(() => {
        this.naturalWidth = 2400;
        this.naturalHeight = 2600;
        this.complete = true;
        this.onload?.();
      });
    }
    get src() {
      return this._src;
    }
  };
}

const ritaglio = (id) => ({ idBlob: id, zoom: 1, x: 0.5, y: 0.5, specchiata: false });
const BOZZA = {
  categoria: "tour",
  fattuali: { nome: "Prova", categoria: "Enduro", durata: "2 Giorni", livello: "Medio" },
  editoriale: { titoloBreve: "Prova", claim: "", cta: "Scopri" },
  media: { cover: ritaglio("c"), esperienza: [], sfondi: { tourStory: ritaglio("s") } },
};

let registro;
beforeEach(() => {
  ImmagineOriginale = globalThis.Image;
  immaginiCaricate();
  dimenticaTrattamenti();
  motoreChiamate = [];
  sblocca = null;
  registro = { lettore: { current: null }, misure: { current: null } };
  contenitore = document.createElement("div");
  document.body.appendChild(contenitore);
  radice = createRoot(contenitore);
});
afterEach(() => {
  act(() => radice.unmount());
  contenitore.remove();
  globalThis.Image = ImmagineOriginale;
  impostaMotoreTrattamento(null);
});

const motorePronto = () =>
  impostaMotoreTrattamento(async (sorgente) => {
    motoreChiamate.push(sorgente);
    return { url: `trattata:${sorgente}`, larghezza: 2400, altezza: 2600, rilascia() {} };
  });

const motoreFermo = () =>
  impostaMotoreTrattamento(
    (sorgente) =>
      new Promise((risolvi) => {
        motoreChiamate.push(sorgente);
        sblocca = () => risolvi({ url: `trattata:${sorgente}`, larghezza: 2400, altezza: 2600, rilascia() {} });
      }),
  );

const motoreRotto = () =>
  impostaMotoreTrattamento(async (sorgente) => {
    motoreChiamate.push(sorgente);
    throw new Error("canvas-non-disponibile");
  });

const respiro = async () => {
  await act(async () => {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  });
};
const assesta = async () => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 140));
  });
};

async function monta(albero) {
  await act(async () => {
    radice.render(
      <FornitoreProblemi onProblemi={() => {}} lettore={registro.lettore} misure={registro.misure}>
        {albero}
      </FornitoreProblemi>,
    );
  });
  await respiro();
  await assesta();
}

const storia = (sorgente = "story.webp") => <StoryTour contenuto={BOZZA} sorgenteStory={sorgente} sorgenteCover="cover.webp" />;
const foto = () => contenitore.querySelector("img[style*='position: absolute']");
const filtri = () => [...contenitore.querySelectorAll("*")].map((e) => e.style?.filter).filter((f) => f && f !== "none");
const problemi = () => (registro.lettore.current?.() || []).filter((p) => /foto-trattamento$/.test(p.chiave));

describe("la Story disegna la fotografia trattata, senza filtro CSS", () => {
  it("l'immagine disegnata è quella TRATTATA, non l'originale", async () => {
    motorePronto();
    await monta(storia());
    expect(foto().getAttribute("src")).toBe("trattata:story.webp");
  });

  it("nessun elemento ha un filtro CSS: il look è nei pixel, e non si applica due volte", async () => {
    motorePronto();
    await monta(storia());
    expect(filtri()).toEqual([]);
    expect(foto().style.filter).toBe("none");
  });

  it("l'esito vale per il ripiego sulla cover: anche lì si disegna la cover trattata", async () => {
    motorePronto();
    const senzaStory = { ...BOZZA, media: { cover: ritaglio("c"), esperienza: [], sfondi: {} } };
    await monta(<StoryTour contenuto={senzaStory} sorgenteStory={null} sorgenteCover="cover.webp" />);
    expect(foto().getAttribute("src")).toBe("trattata:cover.webp");
    expect(filtri()).toEqual([]);
  });

  it("lo stesso file richiesto da più copie si tratta UNA volta (anteprima, copia da fotografare, livelli)", async () => {
    motorePronto();
    await monta(
      <>
        {storia("uguale.webp")}
        {storia("uguale.webp")}
        {storia("uguale.webp")}
      </>,
    );
    expect(motoreChiamate).toEqual(["uguale.webp"]);
  });

  it("cambiando fotografia si tratta la nuova, e quella vecchia non rientra", async () => {
    motorePronto();
    await monta(storia("prima.webp"));
    expect(foto().getAttribute("src")).toBe("trattata:prima.webp");
    await monta(storia("dopo.webp"));
    expect(foto().getAttribute("src")).toBe("trattata:dopo.webp");
    expect(motoreChiamate).toEqual(["prima.webp", "dopo.webp"]);
  });

  it("senza fotografia non c'è niente da trattare", async () => {
    motorePronto();
    const vuota = { ...BOZZA, media: { cover: null, esperienza: [], sfondi: {} } };
    await monta(<StoryTour contenuto={vuota} sorgenteStory={null} sorgenteCover={null} />);
    expect(motoreChiamate).toEqual([]);
    expect(foto()).toBeNull();
  });
});

describe("mentre il trattamento è in corso", () => {
  it("l'anteprima non lampeggia: si disegna l'originale con il look dell'anteprima", async () => {
    motoreFermo();
    await monta(storia());
    expect(foto().getAttribute("src")).toBe("story.webp");
    expect(foto().style.filter).toBe(FOTO.filtro);
    // Un filtro solo, anche qui.
    expect(filtri()).toEqual([FOTO.filtro]);
  });

  it("dichiara una misura in sospeso: nessun PNG parte finché la foto trattata non è quella disegnata", async () => {
    motoreFermo();
    await monta(storia());
    expect(registro.misure.current()).toBeGreaterThan(0);
    await act(async () => sblocca());
    await respiro();
    await assesta();
    expect(registro.misure.current()).toBe(0);
    expect(foto().getAttribute("src")).toBe("trattata:story.webp");
    expect(filtri()).toEqual([]);
  });

  it("la misura in sospeso si ritira anche se il componente si smonta a metà", async () => {
    motoreFermo();
    await monta(storia());
    expect(registro.misure.current()).toBeGreaterThan(0);
    await monta(<span>altro</span>);
    expect(registro.misure.current()).toBe(0);
  });
});

describe("se il trattamento fallisce, il PNG e il video non partono", () => {
  it("segnala un ERRORE: l'export non avrebbe il look dell'anteprima", async () => {
    motoreRotto();
    await monta(storia());
    const p = problemi();
    expect(p.length).toBe(1);
    expect(p[0].livello).toBe("errore");
    expect(p[0].messaggio).toMatch(/PNG e il video non avrebbero l'aspetto dell'anteprima/);
  });

  it("l'anteprima resta leggibile: originale con il filtro dell'anteprima, un filtro solo", async () => {
    motoreRotto();
    await monta(storia());
    expect(foto().getAttribute("src")).toBe("story.webp");
    expect(filtri()).toEqual([FOTO.filtro]);
  });

  it("un fallimento non si ricorda: al tentativo successivo si riprova", async () => {
    motoreRotto();
    await monta(storia("riprova.webp"));
    motorePronto();
    await monta(storia("riprova-2.webp"));
    expect(foto().getAttribute("src")).toBe("trattata:riprova-2.webp");
    expect(problemi()).toEqual([]);
  });
});

describe("Post ed EVENTI restano com'erano", () => {
  it("il Post TOUR usa ancora il filtro CSS sull'originale e non passa dal trattamento", async () => {
    motorePronto();
    await monta(<PostTour contenuto={BOZZA} sorgenteCover="cover.webp" />);
    expect(motoreChiamate).toEqual([]);
    const img = contenitore.querySelector("img[style*='position: absolute']");
    expect(img.getAttribute("src")).toBe("cover.webp");
    expect(img.style.filter).toBe(FOTO.filtro);
  });

  it("il token `FOTO.filtro` non è cambiato: è la sorgente unica anche del trattamento", () => {
    expect(FOTO.filtro).toBe("saturate(0.82) contrast(1.06) brightness(0.9)");
  });

  it("nessun file di EVENTI né il Post TOUR importa il trattamento: il perimetro resta la sola Story TOUR", () => {
    const radice = path.resolve(__dirname, "..");
    const file = [
      ...readdirSync(path.join(radice, "eventi")).filter((f) => f.endsWith(".jsx") || f.endsWith(".js")).map((f) => path.join(radice, "eventi", f)),
      path.join(radice, "tour", "PostTour.jsx"),
    ];
    expect(file.length).toBeGreaterThan(5);
    for (const f of file) {
      if (/\.test\.jsx?$/.test(f)) continue;
      expect(readFileSync(f, "utf8"), path.basename(f)).not.toMatch(/trattamento-foto/);
    }
  });
});
