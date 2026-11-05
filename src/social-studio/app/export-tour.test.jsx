import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EditorTour, { captionAggiornata, ostacoloDiEsportazione } from "./EditorTour";
import { creaAttendiPronto, creaControlloTour, elementiDelGesto, FRAME_DI_ATTESA_TOUR } from "./ExportTour";
import { FornitoreArchivio } from "./ContestoArchivio";
import { FornitoreTransizione, guardieOccupate, guardieSporche, useGuardieOccupate } from "./transizione";
import { creaArchivioMemoria } from "../fondamenta/archivio";
import { contenutoVuoto } from "../fondamenta/schema";
import { tagVuoti } from "../media/libreria";
import { fileDelPacchettoTour } from "./pacchetto-tour";
import { editorPerRubrica, statoRubrica } from "./registro-editor";
import { accendiAmbienteGrafico, spegniAmbienteGrafico } from "./ambiente-di-prova";
import AnteprimaBozzaTour from "./AnteprimaBozzaTour";
import { letturaSincrona } from "./anteprima-tour-nucleo";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * L'esportazione TOUR.
 *
 * Tre cose vanno dimostrate e non dedotte: che si fotografa il nodo a misura
 * reale e non l'anteprima scalata; che una conferma vale solo per la verifica
 * che è stata letta; e che il GPX esce dall'archivio **dopo** che la sua
 * rimozione è sul disco, mai prima.
 *
 * La cattura è finta — html2canvas non gira in jsdom — ma quel che si misura è
 * proprio ciò che html2canvas riceverebbe: quale nodo, di che misura, sotto
 * quale trasformazione.
 */

const spie = vi.hoisted(() => ({
  sequenze: [],
  scaricati: [],
  sospendi: false,
  sblocca: null,
  /** Un guasto pilotato della cattura: serve a far comparire «Riprova». */
  guasto: null,
}));

vi.mock("../motori/export/cattura", async (importaOriginale) => {
  const vero = await importaOriginale();
  return {
    ...vero,
    catturaSequenza: async (elementi, { segnale } = {}) => {
      spie.sequenze.push(
        elementi.map((e) => ({
          nome: e.nome,
          formato: e.formato,
          // Quel che html2canvas vedrebbe: misura reale del nodo e la
          // trasformazione che ci sta sopra. L'anteprima ne ha una; la copia
          // fuori schermo no, ed è il punto.
          larghezza: e.nodo?.style?.width ?? null,
          altezza: e.nodo?.style?.height ?? null,
          trasformazione: e.nodo?.style?.transform || "",
        })),
      );
      if (spie.sospendi) {
        await new Promise((r) => {
          spie.sblocca = r;
        });
      }
      if (spie.guasto) throw new Error(spie.guasto);
      if (segnale?.aborted) throw new vero.Annullato();
      return {
        file: elementi.map((e) => ({ nome: e.nome, blob: new Blob([e.nome]), ms: 1 })),
        msTotale: 1,
        memoria: null,
      };
    },
    scarica: (blob, nome) => spie.scaricati.push({ nome, byte: blob.size, blob }),
  };
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TOUR = Object.freeze({
  slug: "prova-di-contratto",
  name: "Prova Di Contratto",
  type: "Enduro",
  descrizione: "Testo di prova importato dal sito.",
  prezzo: "100 €",
  km: "50 km",
  durata: "1 Giorno",
  livello: "Facile",
  periodo: "Aprile",
});

const ALTRO_TOUR = Object.freeze({ ...TOUR, slug: "seconda-prova", name: "Seconda Prova" });

/** Un GPX sintetico: tre punti inventati, nessun percorso reale. */
const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1"><trk><trkseg>
<trkpt lat="40.90" lon="9.50"><ele>10</ele></trkpt>
<trkpt lat="40.95" lon="9.60"><ele>120</ele></trkpt>
<trkpt lat="41.00" lon="9.70"><ele>80</ele></trkpt>
</trkseg></trk></gpx>`;

function fileGpx(nome = "prova.gpx") {
  const b = new Blob([GPX], { type: "application/gpx+xml" });
  Object.defineProperty(b, "name", { value: nome });
  return b;
}

let contenitore;
let radice;
let immagini;

beforeEach(() => {
  spie.sequenze = [];
  spie.scaricati = [];
  spie.sospendi = false;
  spie.sblocca = null;
  spie.guasto = null;
  immagini = accendiAmbienteGrafico();
  contenitore = document.createElement("div");
  document.body.appendChild(contenitore);
  radice = createRoot(contenitore);
});

afterEach(() => {
  act(() => radice.unmount());
  contenitore.remove();
  spegniAmbienteGrafico();
});

const respiro = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

/** Lascia girare i frame e le promesse finché il ciclo non si assesta. */
const assesta = async (giri = 8) => {
  for (let i = 0; i < giri; i += 1) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 16));
    });
  }
};

const testo = () => contenitore.textContent || "";
const q = (sel) => contenitore.querySelector(sel);
const qa = (sel) => [...contenitore.querySelectorAll(sel)];
const bottone = (nome) =>
  qa("button").find((b) => (b.textContent || "").trim().toLowerCase().includes(nome.toLowerCase()));

const clic = async (el) => {
  if (!el) throw new Error("Elemento assente");
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await respiro();
};
const premi = (nome) => clic(bottone(nome));
/**
 * Chiede un export e lascia che il ciclo arrivi in fondo.
 *
 * Fra il clic e la cattura c'è il **montaggio** delle copie fuori schermo: sono
 * istanze nuove di `Foto`, e ciascuna carica la propria immagine da capo. Il
 * cancello di prontezza le aspetta — è il suo mestiere — quindi le si fa
 * rispondere dopo il montaggio, come farebbe il browser.
 */
const esporta = async (cosa) => {
  await clic(q(`[data-export="${cosa}"]`));
  await assesta(2);
  await risolviFoto();
  await assesta(10);
};

const campo = (etichetta) =>
  qa("input, textarea").find((i) => i.getAttribute("aria-label") === etichetta);

const scrivi = async (etichetta, valore) => {
  const el = campo(etichetta);
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
      "value",
    ).set;
    setter.call(el, valore);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await respiro();
};

const risolviFoto = async () => {
  await act(async () => {
    immagini.risolviTutte(2400, 2600);
  });
  await respiro();
};

async function aggiungiFoto(archivio, nome) {
  return archivio.salvaBlob("immagine", new Blob(["x"], { type: "image/webp" }), {
    nome, tipoMime: "image/webp", larghezza: 2400, altezza: 2600, tag: tagVuoti(),
  });
}

/** Chi mostra «aspetta»: si ridisegna solo se qualcuno gli annuncia il cambio. */
const osservato = { n: null };
function Osservatore() {
  osservato.n = useGuardieOccupate();
  return null;
}

async function monta({ archivio = creaArchivioMemoria() } = {}) {
  await act(async () => {
    radice.render(
      <FornitoreArchivio archivio={archivio}>
        <FornitoreTransizione>
          <Osservatore />
          <EditorTour tours={[TOUR, ALTRO_TOUR]} urlBase="https://esempio.test" />
        </FornitoreTransizione>
      </FornitoreArchivio>,
    );
  });
  await respiro();
  return archivio;
}

const creaBozza = async (slug = TOUR.slug) => {
  const select = q('select[aria-label="Tour dal sito"]');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    setter.call(select, slug);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await respiro();
  await premi("Crea bozza dal tour");
};

const scegliSlot = (slot) => clic(q(`[data-rubrica-slot="tour"] [data-slot="${slot}"]`));
const scegliFoto = async (nome) => {
  const b = qa("button[title]").find((x) => (x.getAttribute("title") || "").startsWith(nome));
  await clic(b);
};

/** Una bozza pronta a esportare: testi, cover, Story, fotografie misurate. */
async function bozzaEsportabile(archivio) {
  await aggiungiFoto(archivio, "cover.webp");
  await aggiungiFoto(archivio, "story.webp");
  await monta({ archivio });
  await creaBozza();
  await scrivi("CTA", "Scopri il tour");
  await scegliSlot("cover");
  await scegliFoto("cover.webp");
  await premi("Assegna la foto selezionata");
  await scegliSlot("story");
  await scegliFoto("story.webp");
  await premi("Assegna la foto selezionata");
  await risolviFoto();
  await premi("Salva");
  await assesta(2);
}

async function recordSalvato(archivio) {
  const [b] = await archivio.elenca({ categoria: "tour" });
  return b ? archivio.leggi(b.id) : null;
}

/* ================================================================== *
 * A. L'adattatore: il pre-flight TOUR nella forma del motore
 * ================================================================== */

describe("il controllo TOUR iniettato nel motore", () => {
  const bozza = () => ({
    ...contenutoVuoto({ categoria: "tour", formato: "post" }),
    editoriale: {
      ...contenutoVuoto({ categoria: "tour" }).editoriale,
      titoloBreve: "Titolo", cta: "Invito",
    },
    fattuali: {
      ...contenutoVuoto({ categoria: "tour" }).fattuali,
      durata: "1 Giorno", km: "50 km", livello: "Facile",
    },
    media: {
      cover: { idBlob: "c", zoom: 1, x: 0.5, y: 0.5, specchiata: false },
      esperienza: [],
      sfondi: { tourStory: { idBlob: "s", zoom: 1, x: 0.5, y: 0.5, specchiata: false } },
    },
  });

  const pronto = (formato) => ({
    formato,
    misureInSospeso: 0,
    foto: {
      sorgente: formato === "post" ? "blob:cover" : "blob:story",
      stato: "caricata",
      larghezza: 2400,
      altezza: 2600,
    },
  });

  const controllo = creaControlloTour({
    leggiEvidenze: pronto,
    leggiProblemi: () => [],
    sorgenti: { cover: "blob:cover", story: "blob:story" },
  });

  it("un formato solo produce la forma che il motore pretende", () => {
    const e = controllo({ contenuto: bozza(), formati: ["post"], conferma: null });
    for (const campoAtteso of ["esiti", "errori", "avvisi", "puoiCatturare", "impronta", "confermaValida"]) {
      expect(e, campoAtteso).toHaveProperty(campoAtteso);
    }
    expect(typeof e.impronta).toBe("string");
    expect(e.puoiCatturare).toBe(true);
  });

  /**
   * Il difetto che questa prova esclude: una conferma che vale per tutto.
   *
   * L'impronta di `preflightTour` porta il formato, la selezione fotografica e
   * le evidenze osservate: quella del Post non coincide con quella della Story
   * e nessuna delle due coincide con quella del pacchetto.
   */
  it("l'impronta del Post non è quella della Story né quella del pacchetto", () => {
    const c = bozza();
    const post = controllo({ contenuto: c, formati: ["post"], conferma: null }).impronta;
    const story = controllo({ contenuto: c, formati: ["story"], conferma: null }).impronta;
    const pacco = controllo({ contenuto: c, formati: ["post", "story"], conferma: null }).impronta;

    expect(post).not.toBe(story);
    expect(pacco).not.toBe(post);
    expect(pacco).not.toBe(story);

    // E una conferma non attraversa il confine del proprio gesto.
    expect(controllo({ contenuto: c, formati: ["story"], conferma: { impronta: post } }).confermaValida).toBe(false);
    expect(controllo({ contenuto: c, formati: ["post", "story"], conferma: { impronta: post } }).confermaValida).toBe(false);
    expect(controllo({ contenuto: c, formati: ["post", "story"], conferma: { impronta: story } }).confermaValida).toBe(false);
    // Solo la propria vale.
    expect(controllo({ contenuto: c, formati: ["post", "story"], conferma: { impronta: pacco } }).confermaValida).toBe(true);
  });

  /**
   * Il pacchetto guarda **tutte e due** le grafiche: controllare la prima
   * lascerebbe passare uno ZIP in cui la Story è rotta.
   */
  it("il pacchetto non si ferma al primo elemento, e conserva l'identità del formato", () => {
    const rotta = bozza();
    // Story assegnata ma non risolvibile: per il solo Post non cambia niente.
    const controlloRotto = creaControlloTour({
      leggiEvidenze: pronto,
      leggiProblemi: () => [],
      sorgenti: { cover: "blob:cover", story: null },
    });

    expect(controlloRotto({ contenuto: rotta, formati: ["post"], conferma: null }).errori).toEqual([]);

    const pacco = controlloRotto({ contenuto: rotta, formati: ["post", "story"], conferma: null });
    expect(pacco.puoiCatturare).toBe(false);
    expect(pacco.errori.length).toBeGreaterThan(0);
    // Ogni voce dice da quale formato viene.
    for (const e of pacco.esiti) {
      expect(["post", "story"]).toContain(e.formato);
      expect(e.id.startsWith(`${e.formato}/`)).toBe(true);
    }
    expect(pacco.errori.some((e) => e.formato === "story")).toBe(true);
  });

  it("senza impronta calcolabile nessuna conferma autorizza", () => {
    // Rubrica sbagliata: `preflightTour` rifiuta e non produce impronta.
    const e = controllo({ contenuto: { categoria: "eventi" }, formati: ["post"], conferma: { impronta: "x" } });
    expect(e.impronta).toBeNull();
    expect(e.confermaValida).toBe(false);
    expect(e.puoiCatturare).toBe(false);
  });
});

/* ================================================================== *
 * B. Il cancello di prontezza, fail-closed
 * ================================================================== */

describe("il cancello di prontezza non autorizza per omissione", () => {
  const nodo = {};
  const base = {
    leggiNodi: () => ({ post: nodo, story: nodo }),
    leggiFormati: () => ["post"],
    leggiEvidenze: () => ({ formato: "post", misureInSospeso: 0, foto: { stato: "caricata" } }),
    leggiProblemi: () => [],
    attendiUnFrame: () => Promise.resolve(),
  };

  const gate = (patch) => creaAttendiPronto({ ...base, ...patch })();

  it("con tutto a posto dichiara pronto", async () => {
    await expect(gate({})).resolves.toEqual({ pronto: true });
  });

  it("un nodo mancante non è pronto, e dice quale", async () => {
    const e = await gate({ leggiNodi: () => ({}) });
    expect(e.pronto).toBe(false);
    expect(e.mancanti).toEqual(["post"]);
    expect(e.messaggio).toMatch(/non ancora montate/i);
  });

  it("il registro che non ha depositato niente non è pronto", async () => {
    const e = await gate({
      leggiEvidenze: () => ({ formato: "post", misureInSospeso: null, foto: null }),
    });
    expect(e.pronto).toBe(false);
    expect(e.senzaRegistro).toEqual(["post"]);
    expect(e.messaggio).toMatch(/registro del renderer non ha risposto/i);
  });

  it("una misura in sospeso non è pronta", async () => {
    const e = await gate({
      leggiEvidenze: () => ({ formato: "post", misureInSospeso: 2, foto: { stato: "caricata" } }),
    });
    expect(e.pronto).toBe(false);
    expect(e.misureInSospeso).toBe(2);
  });

  it.each([["in-corso"], ["fallita"]])("una fotografia %s non è pronta", async (stato) => {
    const e = await gate({
      leggiEvidenze: () => ({ formato: "post", misureInSospeso: 0, foto: { stato } }),
    });
    expect(e.pronto).toBe(false);
    expect(e.fotoNonPronte).toEqual([`post: ${stato}`]);
  });

  it("un registro che continua a muoversi non è pronto, e non aspetta per sempre", async () => {
    let n = 0;
    let frame = 0;
    const e = await creaAttendiPronto({
      ...base,
      leggiProblemi: () => [{ chiave: `x${(n += 1)}` }],
      attendiUnFrame: () => {
        frame += 1;
        return Promise.resolve();
      },
    })();
    expect(e.pronto).toBe(false);
    expect(e.registroInMovimento).toBe(true);
    // La scadenza è un fallimento, non un via libera — e non è infinita.
    expect(frame).toBe(FRAME_DI_ATTESA_TOUR);
    expect(e.frame).toBe(FRAME_DI_ATTESA_TOUR);
  });

  it("per il pacchetto si aspettano entrambi i formati", async () => {
    const e = await gate({
      leggiFormati: () => ["post", "story"],
      leggiNodi: () => ({ post: nodo }),
    });
    expect(e.mancanti).toEqual(["story"]);
  });

  it("per un formato solo non si aspetta l'altro", async () => {
    await expect(gate({ leggiNodi: () => ({ post: nodo }) })).resolves.toEqual({ pronto: true });
  });

  it("senza nessun gesto in corso non c'è niente da attendere", async () => {
    await expect(gate({ leggiFormati: () => [] })).resolves.toEqual({ pronto: true });
  });
});

/* ================================================================== *
 * C. Nell'editor vero
 * ================================================================== */

describe("i tre gesti nell'editor diagnostico", () => {
  it("si fotografa il nodo a misura reale, non l'anteprima scalata", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    await esporta("post");
    expect(spie.sequenze).toHaveLength(1);
    const [post] = spie.sequenze[0];
    expect(post.nome).toBe("post-1080x1350.png");
    expect(post.larghezza).toBe("1080px");
    expect(post.altezza).toBe("1350px");
    // Il nodo dell'anteprima vive sotto una `scale()`: questo no.
    expect(post.trasformazione).toBe("");
    expect(spie.scaricati.map((s) => s.nome)).toEqual(["prova-di-contratto-post-1080x1350.png"]);
  });

  it("la Story si cattura a 1080×1920", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    await esporta("story");
    const [story] = spie.sequenze[0];
    expect(story.nome).toBe("story-1080x1920.png");
    expect(story.larghezza).toBe("1080px");
    expect(story.altezza).toBe("1920px");
    expect(story.trasformazione).toBe("");
  });

  it("il pacchetto produce due PNG e uno ZIP con il nome del tour", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    await esporta("pacchetto");
    expect(spie.sequenze[0].map((e) => e.nome)).toEqual([
      "post-1080x1350.png",
      "story-1080x1920.png",
    ]);
    expect(spie.sequenze[0].map((e) => e.formato)).toEqual(["post", "story"]);
    expect(spie.scaricati.map((s) => s.nome)).toEqual(["prova-di-contratto-tour.zip"]);
    // L'elenco viene dal contratto, non da una copia scritta qui.
    const record = await recordSalvato(archivio);
    expect(fileDelPacchettoTour(record)).toEqual(["post-1080x1350.png", "story-1080x1920.png"]);
  });

  it("mentre esporta, la bozza non si può cambiare sotto la cattura", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    spie.sospendi = true;
    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(10);

    // I campi editoriali, i media e il GPX sono fermi.
    expect(campo("Claim").disabled).toBe(true);
    expect(bottone("Assegna la foto selezionata").disabled).toBe(true);
    expect(q('[data-azione="rimuovi-foto"]').disabled).toBe(true);
    expect(q('[data-azione="rimuovi-gpx"]').disabled).toBe(true);
    expect(q('input[aria-label="File GPX"]').disabled).toBe(true);
    expect(q('input[aria-label="Zoom"]').disabled).toBe(true);
    // E le transizioni: creare, aprire, salvare, eliminare, chiudere.
    expect(bottone("Crea bozza dal tour").disabled).toBe(true);
    expect(bottone("Salva").disabled).toBe(true);
    expect(q('[data-elenco="bozze-tour"] button').disabled).toBe(true);
    expect(q('[data-azione="elimina"]').disabled).toBe(true);
    // I tre gesti di export sono spenti, «Annulla» è acceso.
    expect(q('[data-export="post"]').disabled).toBe(true);
    expect(q('[data-export="annulla"]')).toBeTruthy();

    await act(async () => spie.sblocca());
    await assesta(3);

    // Finito, tutto torna operativo.
    expect(campo("Claim").disabled).toBe(false);
    expect(q('[data-export="post"]').disabled).toBe(false);
    expect(q('[data-export="annulla"]')).toBeFalsy();
  });

  it("annullando durante il montaggio non parte nessuna cattura", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    // Si annulla subito, prima che i due frame di montaggio siano passati.
    await clic(q('[data-export="pacchetto"]'));
    await clic(q('[data-export="annulla"]'));
    await assesta(4);

    expect(spie.sequenze).toEqual([]);
    expect(spie.scaricati).toEqual([]);
    expect(q('[data-export="post"]').disabled).toBe(false);
  });

  it("annullando durante la cattura non esce nessun file", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    spie.sospendi = true;
    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(10);
    expect(spie.sequenze).toHaveLength(1);

    await clic(q('[data-export="annulla"]'));
    await act(async () => spie.sblocca());
    await assesta(3);

    // La cattura finta è arrivata in fondo — html2canvas farebbe lo stesso —
    // ma dopo non è successo niente di utile: nessuno ZIP, nessun download.
    expect(spie.scaricati).toEqual([]);
    expect(q('[data-export="post"]').disabled).toBe(false);
  });

  it("esportare da qui non cambia lo stato della rubrica nel registro", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    await esporta("post");

    // Dal 6.3O TOUR è nel flusso ordinario dello Studio: questo è l'editor
    // diagnostico con il suo archivio isolato, e usarlo non tocca il registro.
    expect(editorPerRubrica("tour")).toBeTruthy();
    expect(statoRubrica("tour")).toBe("disponibile");
  });
});

/* ================================================================== *
 * C-bis. L'export tiene occupato l'editor, anche quando è pulito
 * ================================================================== */

/**
 * «Sporco» e «occupato» sono due domande.
 *
 * Una bozza salvata è pulita: nessuno ha niente da salvare. Un'esportazione in
 * corso, però, sta fotografando e costruendo uno ZIP, e smontare l'editor — con
 * una navigazione o un cambio di rubrica — la lascerebbe a metà. La guardia che
 * l'editor registra presso il fornitore delle transizioni dice entrambe le
 * cose, e questi test leggono proprio quella: è ciò che interrogano la
 * sentinella e il guscio dello Studio.
 */
describe("la guardia dichiara l'export in corso, e la rilascia sempre", () => {
  it("a bozza pulita: occupata dall'avvio dell'export alla sua fine", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    expect(guardieSporche()).toHaveLength(0);
    expect(guardieOccupate()).toHaveLength(0);

    spie.sospendi = true;
    await clic(q('[data-export="pacchetto"]'));
    // Già nella fase di montaggio, prima di ogni cattura: l'export è vivo.
    expect(guardieOccupate()).toHaveLength(1);
    await assesta(2);
    await risolviFoto();
    await assesta(10);
    expect(spie.sequenze).toHaveLength(1);

    // A metà cattura: pulita e occupata nello stesso istante.
    expect(guardieSporche()).toHaveLength(0);
    expect(guardieOccupate()).toHaveLength(1);

    await act(async () => spie.sblocca());
    await assesta(4);
    expect(spie.scaricati).toHaveLength(1);
    expect(guardieOccupate()).toHaveLength(0);
  });

  it("chi ascolta vede l'export cominciare e finire, senza annunci a mano", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    expect(osservato.n).toBe(0);

    spie.sospendi = true;
    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(10);
    expect(osservato.n).toBe(1);

    await act(async () => spie.sblocca());
    await assesta(4);
    expect(osservato.n).toBe(0);
  });

  it("dopo un errore della cattura non resta occupata", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    spie.guasto = "cattura guasta";
    await esporta("post");

    expect(spie.scaricati).toEqual([]);
    expect(q('[data-export="post"]').disabled).toBe(false);
    expect(guardieOccupate()).toHaveLength(0);
  });

  it("dopo un annullamento a metà cattura non resta occupata", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    spie.sospendi = true;
    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(10);
    expect(guardieOccupate()).toHaveLength(1);

    await clic(q('[data-export="annulla"]'));
    await act(async () => spie.sblocca());
    await assesta(4);

    expect(spie.scaricati).toEqual([]);
    expect(guardieOccupate()).toHaveLength(0);
  });

  it("dopo un annullamento durante il montaggio non resta occupata", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);

    await clic(q('[data-export="pacchetto"]'));
    expect(guardieOccupate()).toHaveLength(1);
    await clic(q('[data-export="annulla"]'));
    await assesta(4);

    expect(spie.sequenze).toEqual([]);
    expect(guardieOccupate()).toHaveLength(0);
  });

  it("la pulizia GPX dopo il pacchetto è parte dell'export: finché dura, occupata", async () => {
    const archivio = creaArchivioMemoria();
    const eliminaVero = archivio.eliminaBlob.bind(archivio);
    let apriCancellazione;
    const cancello = new Promise((r) => {
      apriCancellazione = r;
    });
    let attesa = false;
    archivio.eliminaBlob = async (id) => {
      attesa = true;
      await cancello;
      return eliminaVero(id);
    };

    await bozzaEsportabile(archivio);
    const input = q('input[aria-label="File GPX"]');
    Object.defineProperty(input, "files", { configurable: true, value: [fileGpx()] });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await respiro();
    const conserva = qa("input").find((i) => /Conserva il GPX/.test(i.getAttribute("aria-label") || ""));
    if (conserva.checked) {
      await act(async () => conserva.click());
      await respiro();
    }
    await premi("Salva");
    await assesta(2);
    expect(guardieSporche()).toHaveLength(0);

    await esporta("pacchetto");
    await assesta(3);

    // Lo ZIP è già uscito, ma la cancellazione del GPX è ferma al cancello:
    // l'export non è finito, e smontare l'editor adesso lascerebbe il file —
    // o il riferimento — in uno stato che nessuno ha deciso.
    expect(spie.scaricati.map((x) => x.nome)).toEqual(["prova-di-contratto-tour.zip"]);
    expect(attesa).toBe(true);
    expect(guardieSporche()).toHaveLength(0);
    expect(guardieOccupate()).toHaveLength(1);

    await act(async () => apriCancellazione());
    await assesta(4);
    expect(q("[data-esito-pulizia]")?.getAttribute("data-esito-pulizia")).toBe("gpx-pulito");
    expect(guardieOccupate()).toHaveLength(0);
  });
});

/* ================================================================== *
 * D. La politica `conservaGpx`
 * ================================================================== */

describe("il GPX esce solo dopo un pacchetto, e solo se la bozza lo chiede", () => {
  const caricaGpx = async () => {
    const input = q('input[aria-label="File GPX"]');
    Object.defineProperty(input, "files", { configurable: true, value: [fileGpx()] });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await respiro();
  };

  const spuntaConserva = async (valore) => {
    const c = qa("input").find((i) => /Conserva il GPX/.test(i.getAttribute("aria-label") || ""));
    if (Boolean(c.checked) !== valore) {
      await act(async () => c.click());
      await respiro();
    }
  };

  const esitoPulizia = () => q("[data-esito-pulizia]")?.getAttribute("data-esito-pulizia") ?? null;

  /** Bozza esportabile, con GPX e `conservaGpx` al valore chiesto, salvata. */
  async function conGpx(archivio, conserva) {
    await bozzaEsportabile(archivio);
    await caricaGpx();
    await spuntaConserva(conserva);
    await premi("Salva");
    await assesta(2);
  }

  it("un Post singolo non pulisce niente", async () => {
    const archivio = creaArchivioMemoria();
    await conGpx(archivio, false);

    await esporta("post");

    expect(spie.scaricati).toHaveLength(1);
    expect(esitoPulizia()).toBeNull();
    expect((await recordSalvato(archivio)).mappa.gpx).toBeTruthy();
    expect(await archivio.elencaMedia({ tipo: "gpx" })).toHaveLength(1);
  });

  it("una Story singola non pulisce niente", async () => {
    const archivio = creaArchivioMemoria();
    await conGpx(archivio, false);

    await esporta("story");

    expect(esitoPulizia()).toBeNull();
    expect((await recordSalvato(archivio)).mappa.gpx).toBeTruthy();
  });

  it("con conservaGpx acceso il pacchetto non tocca il file", async () => {
    const archivio = creaArchivioMemoria();
    await conGpx(archivio, true);

    await esporta("pacchetto");

    expect(esitoPulizia()).toBe("gpx-conservato");
    expect((await recordSalvato(archivio)).mappa.gpx).toBeTruthy();
    expect(await archivio.elencaMedia({ tipo: "gpx" })).toHaveLength(1);
  });

  it("senza GPX la pulizia è un no-op, e l'export resta riuscito", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    await spuntaConserva(false);
    await premi("Salva");

    await esporta("pacchetto");

    expect(spie.scaricati).toHaveLength(1);
    expect(esitoPulizia()).toBe("nessun-gpx");
  });

  /**
   * La volontà di cancellare dev'essere **già sul disco** quando il file
   * sparisce. Con lavoro non salvato il pacchetto si ferma prima di montare
   * qualunque cosa: salvare dentro il pulsante significherebbe persistire di
   * nascosto modifiche che nessuno ha chiesto di persistere.
   */
  it("bozza sporca con conservaGpx spento: il pacchetto si blocca e non cattura", async () => {
    const archivio = creaArchivioMemoria();
    await conGpx(archivio, false);
    await scrivi("Claim", "Modifica non salvata.");

    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);

    expect(q('[data-ostacolo="pacchetto"]')).toBeTruthy();
    expect(testo()).toMatch(/salva prima/i);
    expect(spie.sequenze).toEqual([]);
    expect(spie.scaricati).toEqual([]);
    // Un export che non è mai partito non occupa niente: la guardia non resta
    // appesa a un'operazione che non esiste.
    expect(guardieOccupate()).toHaveLength(0);
    // Il singolo Post non incontra questo blocco: non attiva la pulizia.
    await esporta("post");
    expect(spie.scaricati).toHaveLength(1);
  });

  it("salvata, il pacchetto va e il GPX se ne va nell'ordine giusto", async () => {
    const archivio = creaArchivioMemoria();
    await conGpx(archivio, false);
    const [voce] = await archivio.elencaMedia({ tipo: "gpx" });
    expect(await archivio.leggiBlob(voce.id)).toBeTruthy();

    await esporta("pacchetto");
    await assesta(3);

    expect(spie.scaricati.map((s) => s.nome)).toEqual(["prova-di-contratto-tour.zip"]);
    expect(esitoPulizia()).toBe("gpx-pulito");
    // Il riferimento è uscito dal record persistito…
    expect((await recordSalvato(archivio)).mappa.gpx).toBeNull();
    // …e solo allora il binario è sparito.
    expect(await archivio.leggiBlob(voce.id)).toBeNull();
    // La cronologia resta: una revisione può ancora citare il vecchio file.
    expect((await recordSalvato(archivio)).versioni.length).toBeGreaterThan(0);
  });

  it("se la persistenza non è confermata, il binario resta dov'è", async () => {
    const archivio = creaArchivioMemoria();
    const salvaVero = archivio.salva.bind(archivio);
    await conGpx(archivio, false);
    const [voce] = await archivio.elencaMedia({ tipo: "gpx" });

    // Da qui in poi le scritture falliscono: la rimozione non arriva sul disco.
    archivio.salva = async () => {
      throw new Error("disco non disponibile");
    };

    await esporta("pacchetto");
    await assesta(3);

    // L'export **è** riuscito: non lo si trasforma in un fallimento.
    expect(spie.scaricati.map((s) => s.nome)).toEqual(["prova-di-contratto-tour.zip"]);
    expect(esitoPulizia()).toBe("gpx-pulizia-non-persistita");
    expect(testo()).toMatch(/pulizia GPX non completata/i);
    // Il binario non si tocca: cancellarlo lascerebbe un riferimento orfano.
    expect(await archivio.leggiBlob(voce.id)).toBeTruthy();
    archivio.salva = salvaVero;
  });

  it("se la cancellazione del binario fallisce, si dichiara l'orfano", async () => {
    const archivio = creaArchivioMemoria();
    await conGpx(archivio, false);

    archivio.eliminaBlob = async () => {
      throw new Error("archivio non disponibile");
    };

    await esporta("pacchetto");
    await assesta(3);

    expect(spie.scaricati).toHaveLength(1);
    expect(esitoPulizia()).toBe("gpx-orfano-rimasto");
    expect(testo()).toMatch(/binario orfano/i);
    // Il contenuto è persistito senza riferimento: quella parte è riuscita.
    expect((await recordSalvato(archivio)).mappa.gpx).toBeNull();
  });

  /**
   * Una revisione può ancora portare il vecchio riferimento. Ripristinarla
   * dopo la cancellazione non deve ricreare un file immaginario: il ciclo GPX
   * risponde `gpx-blob-assente`, che è la verità.
   */
  it("ripristinando una revisione con il vecchio riferimento si ottiene gpx-blob-assente", async () => {
    const archivio = creaArchivioMemoria();
    await conGpx(archivio, false);

    await esporta("pacchetto");
    await assesta(3);
    expect(esitoPulizia()).toBe("gpx-pulito");

    // La revisione che precede la rimozione porta ancora il GPX.
    const conRiferimento = qa("[data-revisione]").find((r) => r.dataset.ripristinabile === "si");
    expect(conRiferimento).toBeTruthy();
    await clic(conRiferimento.querySelector("button"));
    await assesta(4);

    expect(q("[data-esito-gpx]")?.getAttribute("data-esito-gpx")).toBe("gpx-blob-assente");
    // Il riferimento è tornato, il file no — e non lo si inventa.
    expect(q('[data-gpx="riferimento"]').textContent).toMatch(/nome:/i);
    expect(q('[data-gpx="geometria"]').textContent).toMatch(/il riferimento c'è, la traccia no/i);
  });

  it("nessun GPX entra mai nello ZIP, comunque sia impostata la conserva", async () => {
    for (const conserva of [true, false]) {
      const archivio = creaArchivioMemoria();
      await conGpx(archivio, conserva);
      await esporta("pacchetto");
      await assesta(3);

      // Lo ZIP contiene solo quel che il contratto dichiara.
      expect(spie.sequenze.at(-1).map((e) => e.nome)).toEqual([
        "post-1080x1350.png",
        "story-1080x1920.png",
      ]);
      expect(spie.scaricati.at(-1).nome).toBe("prova-di-contratto-tour.zip");

      act(() => radice.unmount());
      contenitore.remove();
      contenitore = document.createElement("div");
      document.body.appendChild(contenitore);
      radice = createRoot(contenitore);
    }
  });
});

/* ================================================================== *
 * F. Si giudica la copia che verrà fotografata, non l'anteprima
 * ================================================================== */

/**
 * L'ambito da cui il pre-flight legge le segnalazioni.
 *
 * Le due copie dello stesso template convivono nello **stesso** registro di
 * formato e si distinguono solo per il prefisso della chiave: `vista/…` per
 * quella sullo schermo, scalata a 420 px d'altezza, `cattura/…` per quella
 * fuori schermo, a 1080×1350. Leggere l'ambito sbagliato significa autorizzare
 * la cattura sulla base di misure prese su una grafica **diversa** da quella
 * che html2canvas riceverà.
 *
 * In jsdom le due copie non possono divergere nei contenuti — nessuna
 * tipografia viene misurata, e `misureInSospeso` non è filtrato per ambito,
 * quindi qualunque scarto di caricamento blocca comunque il cancello prima che
 * l'ambito conti. Quel che si può dimostrare qui, e si dimostra, è che i due
 * ambiti **esistono davvero separati**, che la scelta fra l'uno e l'altro
 * cambia la decisione, e che `ExportTour` legge quello della cattura.
 */
describe("il pre-flight legge l'ambito della cattura, non quello dell'anteprima", () => {
  const registroVuoto = () =>
    Object.fromEntries(
      ["post", "story"].map((f) => [f, { lettore: { current: null }, misure: { current: null } }]),
    );

  const COVER = { idBlob: "img-cover", zoom: 1, x: 0.5, y: 0.5, specchiata: false };

  const bozzaConFoto = () => {
    const base = contenutoVuoto({ categoria: "tour", formato: "post" });
    return {
      ...base,
      editoriale: { ...base.editoriale, titoloBreve: "Titolo", cta: "Invito" },
      fattuali: { ...base.fattuali, nome: TOUR.name, durata: "1 Giorno", km: "50 km", livello: "Facile" },
      media: { cover: COVER, esperienza: [], sfondi: {} },
    };
  };

  const montaAnteprima = async (registro, formatiDaCatturare) => {
    await act(async () => {
      radice.render(
        <AnteprimaBozzaTour
          contenuto={bozzaConFoto()}
          sorgenti={{ cover: "https://esempio.test/cover.webp", story: null }}
          registro={registro}
          nodiCattura={formatiDaCatturare.length ? () => () => {} : null}
          formatiDaCatturare={formatiDaCatturare}
        />,
      );
    });
    await respiro();
  };

  it("le due copie registrano in due ambiti distinti, e nessuna vede l'altra", async () => {
    const registro = registroVuoto();
    await montaAnteprima(registro, ["post", "story"]);
    await act(async () => {
      immagini.falliscilTutte();
    });
    await assesta(3);

    const vista = letturaSincrona(registro, "post", "vista").problemi;
    const cattura = letturaSincrona(registro, "post", "cattura").problemi;

    // Due elenchi, entrambi pieni: la fotografia rotta la dichiarano tutt'e due.
    expect(vista.length).toBeGreaterThan(0);
    expect(cattura.length).toBeGreaterThan(0);
    // E ciascuno porta soltanto le proprie chiavi.
    expect(vista.every((p) => p.chiave.startsWith("vista/"))).toBe(true);
    expect(cattura.every((p) => p.chiave.startsWith("cattura/"))).toBe(true);
  });

  it("senza copia da fotografare l'ambito della cattura è vuoto mentre l'anteprima parla", async () => {
    const registro = registroVuoto();
    // Nessun gesto di export in corso: la copia fuori schermo non si monta.
    await montaAnteprima(registro, []);
    await act(async () => {
      immagini.falliscilTutte();
    });
    await assesta(3);

    expect(letturaSincrona(registro, "post", "vista").problemi.length).toBeGreaterThan(0);
    expect(letturaSincrona(registro, "post", "cattura").problemi).toEqual([]);
  });

  it("la scelta dell'ambito cambia la decisione del controllo", async () => {
    const registro = registroVuoto();
    await montaAnteprima(registro, []);
    await act(async () => {
      immagini.falliscilTutte();
    });
    await assesta(3);

    const evidenze = () => ({
      formato: "post",
      misureInSospeso: 0,
      foto: { sorgente: "https://esempio.test/cover.webp", stato: "fallita" },
    });
    const controllo = (ambito) =>
      creaControlloTour({
        leggiEvidenze: evidenze,
        leggiProblemi: (quale) => letturaSincrona(registro, quale, ambito).problemi,
        sorgenti: { cover: "https://esempio.test/cover.webp", story: null },
      })({ contenuto: bozzaConFoto(), formati: ["post"], conferma: null });

    /*
     * La stessa fotografia fallita, letta nei due ambiti, non produce lo stesso
     * esito: dall'anteprima la voce del registro c'è e il pre-flight non ne
     * aggiunge una seconda; dalla cattura il registro tace e il pre-flight
     * dichiara lui il fallimento. Due verità diverse sullo stesso momento —
     * ed è esattamente perché l'ambito non è un dettaglio.
     */
    const idDi = (c) => c.errori.map((e) => e.id).sort();
    expect(idDi(controllo("vista"))).not.toEqual(idDi(controllo("cattura")));
    expect(idDi(controllo("cattura"))).toContain("foto-non-caricata");
    expect(idDi(controllo("vista"))).not.toContain("foto-non-caricata");
    // In nessuno dei due casi si può fotografare: sbagliare ambito non
    // autorizzerebbe qui, ma direbbe una cosa falsa su che cosa non va.
    expect(controllo("vista").puoiCatturare).toBe(false);
    expect(controllo("cattura").puoiCatturare).toBe(false);
  });

  it("ExportTour legge l'ambito della cattura, e non nomina l'anteprima per decidere", () => {
    const sorgente = readFileSync(path.resolve(__dirname, "ExportTour.jsx"), "utf8");
    const codice = sorgente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

    // La costante esiste e vale «cattura»: è la sola definizione di ambito qui.
    expect(codice).toMatch(/const AMBITO_CATTURA = "cattura";/);
    // Le due letture che decidono passano da quella costante, non da un literal.
    const letture = [...codice.matchAll(/letturaSincrona\(\s*registro,\s*\w+,\s*([^)]+)\)/g)]
      .map((m) => m[1].trim());
    expect(letture.length).toBeGreaterThan(0);
    expect([...new Set(letture)]).toEqual(["AMBITO_CATTURA"]);
    // E l'ambito dell'anteprima non compare da nessuna parte nel codice.
    expect(codice).not.toContain('"vista"');
  });
});

/* ================================================================== *
 * G. 6.3N.1 — la caption, l'interblocco, la pulizia dentro il ciclo
 * ================================================================== */

/**
 * Legge uno ZIP "store" senza dipendenze.
 *
 * Il pacchetto non comprime — i PNG sono già compressi — quindi i byte di ogni
 * voce stanno in chiaro dopo la propria intestazione locale. Si legge da lì e
 * non dall'elenco che il codice dichiara: una prova che interroga la stessa
 * lista che vuole verificare non verifica niente.
 */
async function vociDelloZip(blob) {
  const byte = new Uint8Array(await blob.arrayBuffer());
  const vista = new DataView(byte.buffer);
  const voci = [];
  let i = 0;
  while (i + 4 <= byte.length && vista.getUint32(i, true) === 0x04034b50) {
    const lunghezzaNome = vista.getUint16(i + 26, true);
    const lunghezzaExtra = vista.getUint16(i + 28, true);
    const dimensione = vista.getUint32(i + 18, true);
    const inizioNome = i + 30;
    const nome = new TextDecoder().decode(byte.slice(inizioNome, inizioNome + lunghezzaNome));
    const inizioDati = inizioNome + lunghezzaNome + lunghezzaExtra;
    voci.push({ nome, byte: dimensione, dati: byte.slice(inizioDati, inizioDati + dimensione) });
    i = inizioDati + dimensione;
  }
  return voci;
}

const ultimoZip = () => spie.scaricati.at(-1)?.blob;

describe("la caption si scrive, si salva, si rilegge ed esce nello ZIP", () => {
  const campoCaption = () => campo("Caption del pacchetto");

  it("il campo esiste, ed è collegato al contenuto della bozza", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    expect(campoCaption()).toBeTruthy();
    expect(campoCaption().value).toBe("");

    await scrivi("Caption del pacchetto", "Tre giorni nel Supramonte. 📍 Sardegna");
    expect(campoCaption().value).toBe("Tre giorni nel Supramonte. 📍 Sardegna");
    expect(q('[data-caption-stato]').dataset.captionStato).toBe("presente");
  });

  it("scritta, salvata e riaperta, esce come caption.txt con gli stessi byte", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    const testo = "Tre giorni nel Supramonte.\nSterrato vero, curve à gomito — e 260 km. 📍";
    await scrivi("Caption del pacchetto", testo);
    await premi("Salva");
    await assesta(3);

    // Si riapre davvero: quel che conta è che il testo sia **sul disco**.
    const [b] = await archivio.elenca({ categoria: "tour" });
    const record = await archivio.leggi(b.id);
    expect(record.editoriale.caption.testo).toBe(testo);
    // Gli altri attributi della caption non sono stati buttati via.
    expect(record.editoriale.caption.lunghezza).toBeTruthy();
    expect(Array.isArray(record.editoriale.caption.paragrafiBloccati)).toBe(true);

    await esporta("pacchetto");
    await assesta(3);

    const voci = await vociDelloZip(ultimoZip());
    expect(voci.map((v) => v.nome)).toEqual([
      "post-1080x1350.png",
      "story-1080x1920.png",
      "caption.txt",
    ]);
    // Gli stessi byte UTF-8 del testo inserito, non una sua normalizzazione.
    const attesi = new TextEncoder().encode(testo);
    const dentro = voci.at(-1).dati;
    expect(dentro.length).toBe(attesi.length);
    expect([...dentro]).toEqual([...attesi]);
  });

  it("una caption di soli spazi non aggiunge nessun caption.txt", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    await scrivi("Caption del pacchetto", "   \n\t  ");
    expect(q('[data-caption-stato]').dataset.captionStato).toBe("assente");
    await premi("Salva");
    await assesta(2);

    await esporta("pacchetto");
    await assesta(3);

    const voci = await vociDelloZip(ultimoZip());
    expect(voci.map((v) => v.nome)).toEqual(["post-1080x1350.png", "story-1080x1920.png"]);
  });

  it("la caption non entra nei PNG singoli", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    await scrivi("Caption del pacchetto", "Testo che non deve uscire da solo.");
    await esporta("post");
    await assesta(2);
    expect(spie.scaricati).toHaveLength(1);
    expect(spie.scaricati[0].nome).toMatch(/-post-1080x1350\.png$/);
    expect(spie.scaricati[0].nome).not.toContain("caption");
  });
});

/**
 * L'interblocco, nelle due direzioni.
 *
 * `EditorTour` montava `ExportTour` **senza** passargli `disabilitato`, benché
 * la prop esistesse: durante un salvataggio, un'apertura, un ripristino o un
 * gesto sul GPX i tre pulsanti di export restavano accesi, e la cattura poteva
 * partire su una bozza che stava cambiando sotto.
 *
 * Nell'altra direzione il blocco c'era ma si fermava all'attributo `disabled`:
 * un gesto che non passa dal pulsante — un `onChange` già in volo, un click
 * arrivato nello stesso frame — lo superava. Adesso ogni gesto si difende da
 * sé, e lo dice invece di sparire in silenzio.
 */
describe("export e operazioni sulla bozza si escludono a vicenda", () => {
  /** Un archivio la cui scrittura si sblocca quando lo decide la prova. */
  function archivioConSalvataggioSospeso() {
    const archivio = creaArchivioMemoria();
    const vero = archivio.salva.bind(archivio);
    let sblocca = null;
    archivio.salva = async (c) => {
      await new Promise((r) => { sblocca = r; });
      return vero(c);
    };
    return { archivio, rilascia: () => sblocca?.() };
  }

  /*
   * Il percorso del comando si interroga **dove decide**.
   *
   * Un click su un pulsante spento non arriva al gestore React — React scarta
   * gli eventi sinteticamente in base alle proprie prop, non all'attributo del
   * DOM — quindi passare da lì proverebbe soltanto l'attributo. La decisione
   * è una funzione pura, e la si chiama.
   */
  it("la decisione rifiuta qualunque gesto mentre un'operazione tocca la bozza", () => {
    for (const cosa of ["post", "story", "pacchetto"]) {
      const via = ostacoloDiEsportazione({
        cosa, operazioneInCorso: true, sporco: false, richiedePulizia: false,
      });
      expect(via.ok).toBe(false);
      expect(via.messaggio).toMatch(/operazione in corso/i);
    }
  });

  it("la decisione lascia passare quando niente tocca la bozza", () => {
    for (const cosa of ["post", "story", "pacchetto"]) {
      expect(ostacoloDiEsportazione({
        cosa, operazioneInCorso: false, sporco: true, richiedePulizia: false,
      })).toEqual({ ok: true });
    }
  });

  it("solo il pacchetto incontra l'ostacolo della pulizia GPX", () => {
    const stato = { operazioneInCorso: false, sporco: true, richiedePulizia: true };
    expect(ostacoloDiEsportazione({ ...stato, cosa: "post" })).toEqual({ ok: true });
    expect(ostacoloDiEsportazione({ ...stato, cosa: "story" })).toEqual({ ok: true });
    const pacco = ostacoloDiEsportazione({ ...stato, cosa: "pacchetto" });
    expect(pacco.ok).toBe(false);
    expect(pacco.messaggio).toMatch(/salva prima/i);
    // Salvata, l'ostacolo sparisce: non è un divieto permanente.
    expect(ostacoloDiEsportazione({ ...stato, cosa: "pacchetto", sporco: false })).toEqual({ ok: true });
  });

  it("mentre un salvataggio è in volo i tre pulsanti sono spenti, e nessuna cattura parte", async () => {
    const { archivio, rilascia } = archivioConSalvataggioSospeso();
    await aggiungiFoto(archivio, "cover.webp");
    await aggiungiFoto(archivio, "story.webp");
    await monta({ archivio });
    await creaBozza();
    await scrivi("CTA", "Scopri il tour");
    await scegliSlot("cover");
    await scegliFoto("cover.webp");
    await premi("Assegna la foto selezionata");
    await risolviFoto();
    spie.sequenze = [];
    spie.scaricati = [];

    // Il salvataggio parte e resta sospeso.
    await clic(bottone("Salva"));
    await assesta(2);

    for (const cosa of ["post", "story", "pacchetto"]) {
      expect(q(`[data-export="${cosa}"]`).disabled).toBe(true);
    }
    await clic(q('[data-export="pacchetto"]'));
    await assesta(3);
    expect(spie.sequenze).toEqual([]);
    expect(spie.scaricati).toEqual([]);

    await act(async () => { rilascia(); });
    await assesta(4);
    // Finito il salvataggio, l'export torna possibile: non resta bloccato.
    expect(q('[data-export="pacchetto"]').disabled).toBe(false);
  });

  it("durante l'export, salvare e toccare il GPX non fanno niente e lo dicono", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaEsportabile(archivio);
    const primaDelleModifiche = (await archivio.leggi((await archivio.elenca({ categoria: "tour" }))[0].id));
    spie.sospendi = true;
    spie.sequenze = [];
    spie.scaricati = [];

    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(6);
    // Si è dentro la cattura: la spia la tiene ferma.
    expect(spie.sequenze.length).toBe(1);

    /*
     * Tutti i gesti che cambierebbero la bozza sono spenti insieme: salvare,
     * scrivere, toccare il GPX, ripristinare, aprire, eliminare.
     *
     * Si verifica l'attributo, e poi si verifica il **fatto** — che è ciò che
     * conta: alla fine della cattura il record sul disco è quello di prima.
     * Premere i pulsanti spenti non aggiungerebbe niente, perché React scarta
     * gli eventi sinteticamente in base alle proprie prop: un click su un
     * pulsante disabilitato non raggiunge mai il gestore, nemmeno riaccendendo
     * l'attributo dal DOM.
     */
    expect(bottone("Salva").disabled).toBe(true);
    expect(campo("Caption del pacchetto").disabled).toBe(true);
    expect(bottone("Togli il GPX").disabled).toBe(true);
    expect(qa("input").find((i) => /Conserva il GPX/.test(i.getAttribute("aria-label") || "")).disabled)
      .toBe(true);
    await assesta(2);

    await act(async () => { spie.sblocca?.(); });
    await assesta(8);

    // Il record sul disco non è cambiato durante la cattura.
    const dopo = await archivio.leggi(primaDelleModifiche.id);
    expect(dopo.modificato).toBe(primaDelleModifiche.modificato);
    expect(spie.scaricati).toHaveLength(1);
  });

  it("il ciclo resta occupato finché la pulizia del GPX non è finita", async () => {
    const archivio = creaArchivioMemoria();
    await aggiungiFoto(archivio, "cover.webp");
    await aggiungiFoto(archivio, "story.webp");
    await monta({ archivio });
    await creaBozza();
    await scrivi("CTA", "Scopri il tour");
    await scegliSlot("cover");
    await scegliFoto("cover.webp");
    await premi("Assegna la foto selezionata");
    await scegliSlot("story");
    await scegliFoto("story.webp");
    await premi("Assegna la foto selezionata");
    await risolviFoto();

    // GPX presente e politica «elimina dopo il pacchetto».
    const input = qa("input").find((i) => i.type === "file" && /gpx/i.test(i.accept || ""));
    await act(async () => {
      Object.defineProperty(input, "files", { value: [fileGpx()], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await assesta(3);
    const conserva = qa("input").find((i) => /Conserva il GPX/.test(i.getAttribute("aria-label") || ""));
    await clic(conserva);
    await premi("Salva");
    await assesta(3);

    /*
     * La cancellazione del binario si sospende: è la finestra in cui, prima,
     * `occupato` era già tornato falso e tutta l'interfaccia era cliccabile.
     */
    let sbloccaPulizia;
    const eliminaVero = archivio.eliminaBlob.bind(archivio);
    archivio.eliminaBlob = async (id) => {
      await new Promise((r) => { sbloccaPulizia = r; });
      return eliminaVero(id);
    };

    spie.scaricati = [];
    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(10);

    // Lo ZIP è uscito, ma la pulizia è ancora in volo.
    expect(spie.scaricati).toHaveLength(1);
    expect(sbloccaPulizia).toBeTruthy();
    /*
     * «Annulla» esiste **solo** mentre `occupato` è vero: è l'osservabile
     * diretto del ciclo, e distingue «il ciclo è ancora aperto» da «il ciclo
     * si è chiuso e a tenere il blocco è rimasta soltanto l'operazione».
     * Senza questa riga la prova reggerebbe anche annunciando il pacchetto
     * senza aspettarlo, cioè proprio il difetto che deve escludere.
     */
    expect(q('[data-export="annulla"]')).toBeTruthy();
    expect(q('[data-export="pacchetto"]').disabled).toBe(true);
    expect(bottone("Salva").disabled).toBe(true);

    await act(async () => { sbloccaPulizia(); });
    await assesta(6);

    // Finita la pulizia, tutto torna libero — e l'esito è quello giusto.
    expect(q("[data-esito-pulizia]")?.dataset.esitoPulizia).toBe("gpx-pulito");
    expect(q('[data-export="annulla"]')).toBeFalsy();
    expect(q('[data-export="pacchetto"]').disabled).toBe(false);
    expect(bottone("Salva").disabled).toBe(false);
  });
});

/**
 * Il nodo che sparisce fra il cancello di prontezza e l'esecuzione.
 *
 * `esegui` filtrava via gli elementi senza nodo — `elementi.filter((e) => e.nodo)`
 * — e il gesto si rimpiccioliva da solo: un Post senza nodo diventava una
 * lista vuota, e il motore ci costruiva sopra un archivio senza grafiche
 * dentro, dichiarandolo riuscito. Adesso l'elemento resta nella lista e il
 * motore risponde `incompleto` nominando la grafica mancante.
 */
describe("gli elementi del gesto non si accorciano da soli", () => {
  const grafiche = [
    { id: "post", formato: "post", nome: "post-1080x1350.png" },
    { id: "story", formato: "story", nome: "story-1080x1920.png" },
  ];

  it("un nodo assente resta nella lista, con nodo null", () => {
    const elementi = elementiDelGesto(grafiche, { post: { id: "p" } });
    expect(elementi).toHaveLength(2);
    expect(elementi[0].nodo).toEqual({ id: "p" });
    expect(elementi[1].nodo).toBeNull();
    // I descrittori restano interi: nome e formato servono al pannello.
    expect(elementi.map((e) => e.nome)).toEqual(["post-1080x1350.png", "story-1080x1920.png"]);
  });

  it("nessun nodo: due elementi, non zero", () => {
    const elementi = elementiDelGesto(grafiche, {});
    expect(elementi).toHaveLength(2);
    expect(elementi.every((e) => e.nodo === null)).toBe(true);
  });

  it("con tutti i nodi non cambia niente", () => {
    const nodi = { post: { id: "p" }, story: { id: "s" } };
    expect(elementiDelGesto(grafiche, nodi).map((e) => e.nodo)).toEqual([nodi.post, nodi.story]);
  });

  it("`esegui` non filtra: il modulo non contiene più lo scarto silenzioso", () => {
    const sorgente = readFileSync(path.resolve(__dirname, "ExportTour.jsx"), "utf8");
    const codice = sorgente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(codice).not.toMatch(/\.filter\(\s*\(e\)\s*=>\s*e\.nodo\s*\)/);
  });
});

/**
 * La caption è un oggetto, e se ne scrive un attributo solo.
 *
 * Con `{ testo }` al posto della fusione la prova dello ZIP passerebbe lo
 * stesso: lo schema rimette i valori predefiniti in lettura, quindi la perdita
 * si vedrebbe solo su una bozza che aveva scelte **diverse** da quelle. Qui si
 * usano proprio quelle.
 */
describe("scrivere la caption non butta via il resto della caption", () => {
  const conScelte = {
    testo: "Vecchio testo.",
    lunghezza: "lunga",
    paragrafiBloccati: [0, 2],
  };

  it("conserva lunghezza e paragrafi bloccati", () => {
    const dopo = captionAggiornata(conScelte, "Nuovo testo.");
    expect(dopo).toEqual({ testo: "Nuovo testo.", lunghezza: "lunga", paragrafiBloccati: [0, 2] });
  });

  it("parte da zero quando non c'è ancora niente", () => {
    for (const vuoto of [undefined, null, "", 42, []]) {
      expect(captionAggiornata(vuoto, "Testo.")).toEqual({ testo: "Testo." });
    }
  });

  it("una caption svuotata resta una stringa vuota, non un'assenza", () => {
    expect(captionAggiornata(conScelte, "")).toEqual({
      testo: "", lunghezza: "lunga", paragrafiBloccati: [0, 2],
    });
  });
});

/**
 * Il ritentativo della pulizia è un'operazione come le altre.
 *
 * Gira **fuori** dal ciclo dell'export — l'utente lo preme quando vuole — e in
 * quel momento `occupato` è falso: a tenere il blocco resta soltanto
 * l'operazione `pulizia-gpx`. Se non fosse fra quelle che bloccano, si
 * potrebbe salvare o esportare mentre un binario sta per essere cancellato.
 */
describe("riprendere la pulizia blocca la bozza come ogni altra operazione", () => {
  async function bozzaConGpxDaPulire(archivio) {
    await aggiungiFoto(archivio, "cover.webp");
    await aggiungiFoto(archivio, "story.webp");
    await monta({ archivio });
    await creaBozza();
    await scrivi("CTA", "Scopri il tour");
    await scegliSlot("cover");
    await scegliFoto("cover.webp");
    await premi("Assegna la foto selezionata");
    await scegliSlot("story");
    await scegliFoto("story.webp");
    await premi("Assegna la foto selezionata");
    await risolviFoto();
    const input = qa("input").find((i) => i.type === "file" && /gpx/i.test(i.accept || ""));
    await act(async () => {
      Object.defineProperty(input, "files", { value: [fileGpx()], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await assesta(3);
    await clic(qa("input").find((i) => /Conserva il GPX/.test(i.getAttribute("aria-label") || "")));
    await premi("Salva");
    await assesta(3);
  }

  it("dopo un orfano compare il ritentativo, e mentre gira niente si muove", async () => {
    const archivio = creaArchivioMemoria();
    await bozzaConGpxDaPulire(archivio);
    const [b] = await archivio.elencaMedia({ tipo: "gpx" });
    const idBlob = b.id;

    // La cancellazione fallisce: resta un orfano, e con esso il ritentativo.
    const eliminaVero = archivio.eliminaBlob.bind(archivio);
    archivio.eliminaBlob = async () => { throw new Error("archivio non disponibile"); };
    await esporta("pacchetto");
    await assesta(4);

    expect(q("[data-esito-pulizia]").dataset.esitoPulizia).toBe("gpx-orfano-rimasto");
    expect(q('[data-riprendi-pulizia="gpx"]')).toBeTruthy();
    // L'export è comunque riuscito: la pulizia non lo falsifica.
    expect(spie.scaricati.at(-1).nome).toMatch(/-tour\.zip$/);
    expect(await archivio.leggiBlob(idBlob)).toBeTruthy();

    // Il ritentativo si sospende: è la finestra in cui niente deve muoversi.
    let sblocca;
    archivio.eliminaBlob = async (id) => {
      await new Promise((r) => { sblocca = r; });
      return eliminaVero(id);
    };
    await clic(q('[data-riprendi-pulizia="gpx"]'));
    await assesta(2);

    expect(sblocca).toBeTruthy();
    expect(bottone("Salva").disabled).toBe(true);
    expect(q('[data-export="pacchetto"]').disabled).toBe(true);
    expect(q('[data-export="post"]').disabled).toBe(true);

    await act(async () => { sblocca(); });
    await assesta(4);

    expect(q("[data-esito-pulizia]").dataset.esitoPulizia).toBe("gpx-pulito");
    expect(q('[data-riprendi-pulizia="gpx"]')).toBeFalsy();
    expect(await archivio.leggiBlob(idBlob)).toBeNull();
    expect(bottone("Salva").disabled).toBe(false);
  });
});

/* ================================================================== *
 * 6.3N.2 — anche «Riprova» e «Esporta comunque» passano dal controllo
 * ================================================================== */

/**
 * Il difetto: il pannello degli avvisi scavalcava l'ostacolo.
 *
 * I tre pulsanti iniziali passano da `chiediSePossibile`, che interroga
 * `primaDiEsportare`. `EsitoExport` riceveva invece `chiedi` nudo: una volta
 * aperto il pannello, «Riprova» e «Esporta comunque» partivano comunque, anche
 * se nel frattempo era cominciata un'operazione sulla bozza o la bozza aveva
 * smesso di essere esportabile. Il pannello resta aperto quanto vuole l'utente,
 * quindi quella finestra non è un istante: è tutto il tempo che passa fra il
 * leggere un avviso e il decidere.
 *
 * I due gesti restano distinti: «Riprova» riparte **senza** conferma, «Esporta
 * comunque» porta la sola impronta che è stata letta.
 */
describe("la conferma e il ritentativo passano dallo stesso controllo dei pulsanti", () => {
  function archivioConSalvataggioSospeso() {
    const archivio = creaArchivioMemoria();
    const vero = archivio.salva.bind(archivio);
    let sblocca = null;
    archivio.salva = async (c) => {
      await new Promise((r) => { sblocca = r; });
      return vero(c);
    };
    return { archivio, rilascia: () => sblocca?.() };
  }

  /** Una bozza esportabile a cui manca la foto propria della Story: un avviso. */
  async function conUnAvviso(archivio) {
    await aggiungiFoto(archivio, "cover.webp");
    await monta({ archivio });
    await creaBozza();
    await scrivi("CTA", "Scopri il tour");
    await scegliSlot("cover");
    await scegliFoto("cover.webp");
    await premi("Assegna la foto selezionata");
    await risolviFoto();
    await premi("Salva");
    await assesta(2);
  }

  /**
   * Il pannello **dell'export**, non quello della bozza.
   *
   * `data-esito` lo porta anche il messaggio dell'hook — «salvata», «creata» —
   * e cercarlo nel documento intero significherebbe leggere quello e credere
   * di aver letto questo.
   */
  const sezioneExport = () =>
    document.querySelector('[data-parte="export-tour"]') || contenitore;
  const pannello = () => sezioneExport().querySelector("[data-esito]");
  const bottonePannello = (re) =>
    [...(pannello()?.querySelectorAll("button") || [])].find((b) => re.test(b.textContent || ""));

  async function apriIlPannelloAvvisi() {
    spie.sequenze = [];
    spie.scaricati = [];
    await clic(q('[data-export="pacchetto"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(10);
    expect(pannello()?.dataset.esito).toBe("avvisi");
  }

  it("con un'operazione sulla bozza in volo, «Esporta comunque» non parte", async () => {
    const { archivio, rilascia } = archivioConSalvataggioSospeso();
    await conUnAvviso(archivio);
    await act(async () => { rilascia(); });   // il salvataggio iniziale va in fondo
    await assesta(3);
    await apriIlPannelloAvvisi();

    // Mentre il pannello è aperto comincia un salvataggio, e resta sospeso.
    await clic(bottone("Salva"));
    await assesta(2);

    const prima = spie.sequenze.length;
    await clic(bottonePannello(/Esporta comunque/));
    /*
     * Si dà al gesto tutto quello che gli servirebbe per riuscire — le
     * fotografie risolte e il tempo di montare — così «non è successo niente»
     * è una prova e non un effetto dell'attesa troppo corta.
     */
    await assesta(2);
    await risolviFoto();
    await assesta(12);

    // Nessuna cattura, nessun download, e l'ostacolo è detto.
    expect(spie.sequenze.length).toBe(prima);
    expect(spie.scaricati).toEqual([]);
    expect(sezioneExport().querySelector("[data-ostacolo]")?.textContent).toMatch(/operazione in corso su questa bozza/i);
    // Il pannello resta: l'avviso letto non si perde per un gesto rifiutato.
    expect(pannello()?.dataset.esito).toBe("avvisi");

    // Finita l'operazione, lo stesso gesto passa.
    await act(async () => { rilascia(); });
    await assesta(4);
    await clic(bottonePannello(/Esporta comunque/));
    await assesta(2);
    await risolviFoto();
    await assesta(12);
    expect(spie.scaricati.map((s) => s.nome)).toEqual(["prova-di-contratto-tour.zip"]);
  });

  /** Un pannello d'errore: è lì che vive «Riprova», non fra gli avvisi. */
  async function apriIlPannelloErrore() {
    spie.sequenze = [];
    spie.scaricati = [];
    spie.guasto = "canvas esaurito";
    await clic(q('[data-export="post"]'));
    await assesta(2);
    await risolviFoto();
    await assesta(10);
    expect(pannello()?.dataset.esito).toBe("errore");
    spie.guasto = null;
  }

  it("con un'operazione in volo nemmeno «Riprova» parte", async () => {
    const { archivio, rilascia } = archivioConSalvataggioSospeso();
    await conUnAvviso(archivio);
    await act(async () => { rilascia(); });
    await assesta(3);
    await apriIlPannelloErrore();

    await clic(bottone("Salva"));
    await assesta(2);
    const prima = spie.sequenze.length;
    await clic(bottonePannello(/Riprova/));
    await assesta(2);
    await risolviFoto();
    await assesta(12);

    expect(spie.sequenze.length).toBe(prima);
    expect(spie.scaricati).toEqual([]);
    expect(sezioneExport().querySelector("[data-ostacolo]")?.textContent).toMatch(/operazione in corso/i);
    // Il pannello d'errore resta: il gesto è stato rifiutato, non consumato.
    expect(pannello()?.dataset.esito).toBe("errore");

    // Finita l'operazione, «Riprova» riparte davvero e il PNG esce.
    await act(async () => { rilascia(); });
    await assesta(4);
    await clic(bottonePannello(/Riprova/));
    await assesta(2);
    await risolviFoto();
    await assesta(12);
    expect(spie.scaricati).toHaveLength(1);
    expect(spie.scaricati[0].nome).toMatch(/-post-1080x1350\.png$/);
  });

  it("se nel frattempo il GPX va eliminato e la bozza è sporca, la conferma si ferma", async () => {
    const archivio = creaArchivioMemoria();
    await conUnAvviso(archivio);

    // Si carica un GPX e si salva: la bozza è pulita e il file c'è.
    const input = qa("input").find((i) => i.type === "file" && /gpx/i.test(i.accept || ""));
    await act(async () => {
      Object.defineProperty(input, "files", { value: [fileGpx()], configurable: true });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await assesta(3);
    await premi("Salva");
    await assesta(3);

    await apriIlPannelloAvvisi();

    /*
     * Ora, con il pannello aperto, si cambia la politica: il GPX va eliminato
     * dopo il pacchetto, e la bozza è di nuovo sporca. È esattamente la
     * condizione che `ostacoloDiEsportazione` esiste per fermare, e che prima
     * «Esporta comunque» scavalcava.
     */
    const conserva = qa("input").find((i) => /Conserva il GPX/.test(i.getAttribute("aria-label") || ""));
    await clic(conserva);
    await assesta(2);

    const prima = spie.sequenze.length;
    await clic(bottonePannello(/Esporta comunque/));
    await assesta(2);
    await risolviFoto();
    await assesta(12);

    expect(spie.sequenze.length).toBe(prima);
    expect(spie.scaricati).toEqual([]);
    expect(sezioneExport().querySelector("[data-ostacolo]")?.textContent).toMatch(/salva prima/i);

    // Salvata la volontà, lo stesso gesto passa — e il GPX se ne va.
    await premi("Salva");
    await assesta(3);
    await clic(bottonePannello(/Esporta comunque/));
    await assesta(2);
    await risolviFoto();
    await assesta(14);
    expect(spie.scaricati).toHaveLength(1);
    expect(q("[data-esito-pulizia]")?.dataset.esitoPulizia).toBe("gpx-pulito");
  });

  it("«Riprova» riparte senza conferma, «Esporta comunque» con la sola impronta letta", async () => {
    const archivio = creaArchivioMemoria();
    await conUnAvviso(archivio);
    await apriIlPannelloAvvisi();

    /*
     * Si supera l'avviso, ma la cattura si guasta: il pannello passa a
     * «errore», e lì compare «Riprova». È il punto esatto in cui la
     * distinzione conta — la conferma è stata data un istante fa, e il
     * ritentativo **non** deve ereditarla.
     */
    spie.guasto = "canvas esaurito";
    await clic(bottonePannello(/Esporta comunque/));
    await assesta(2);
    await risolviFoto();
    await assesta(12);
    expect(pannello()?.dataset.esito).toBe("errore");
    expect(spie.scaricati).toEqual([]);
    spie.guasto = null;

    // «Riprova» riparte senza conferma: l'avviso torna a chiedere.
    await clic(bottonePannello(/Riprova/));
    await assesta(2);
    await risolviFoto();
    await assesta(12);
    expect(spie.scaricati).toEqual([]);
    expect(pannello()?.dataset.esito).toBe("avvisi");

    // Riletto e riconfermato, il file esce.
    await clic(bottonePannello(/Esporta comunque/));
    await assesta(2);
    await risolviFoto();
    await assesta(12);
    expect(spie.scaricati).toHaveLength(1);
    expect(pannello()).toBeFalsy();
  });
});
