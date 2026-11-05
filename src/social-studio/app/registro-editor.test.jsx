import { afterEach, describe, expect, it, vi } from "vitest";
import EditorEvento from "./EditorEvento";
import EditorTourStudio from "./EditorTourStudio";
import { editorDisponibile, editorPerRubrica, statoRubrica } from "./registro-editor";
import { ELENCO_CATEGORIE } from "../design/categorie";
import { rubricaImplementata } from "../design/registro-template";

/**
 * Quale editor apre una rubrica.
 *
 * Il registro dice `null` per le sei rubriche non ancora costruite, e `null`
 * è la risposta giusta: aprire l'editor EVENTI su una rubrica che non è la sua
 * produrrebbe una bozza con la categoria sbagliata e trenta campi che non le
 * appartengono. Da 6.3O le rubriche con un editor sono due, EVENTI e TOUR.
 *
 * Disponibile vuol dire **entrambe** le cose: un editor e almeno un template.
 * I due registri possono divergere, e i due stati intermedi promettono un
 * flusso che si interrompe a metà — si apre una schermata che poi non esporta,
 * oppure esiste una grafica che nessuno può riempire.
 */

describe("registro degli editor", () => {
  it("espone due editor: EVENTI e TOUR, ciascuno per la propria rubrica", () => {
    expect(editorPerRubrica("eventi")).toBe(EditorEvento);
    expect(editorPerRubrica("tour")).toBe(EditorTourStudio);
    expect(editorDisponibile("eventi")).toBe(true);
    expect(editorDisponibile("tour")).toBe(true);
    const altre = ELENCO_CATEGORIE.filter((c) => c.id !== "eventi" && c.id !== "tour");
    expect(altre).toHaveLength(6);
    for (const c of altre) {
      expect(editorPerRubrica(c.id)).toBeNull();
      expect(editorDisponibile(c.id)).toBe(false);
    }
  });

  it("non usa un editor come ripiego per un'altra rubrica", () => {
    for (const id of ["trail", "sardegna", "guide", "garage", "crew", "info", "inesistente"]) {
      expect(editorPerRubrica(id)).not.toBe(EditorEvento);
      expect(editorPerRubrica(id)).not.toBe(EditorTourStudio);
    }
    // E i due editor registrati non si scambiano.
    expect(editorPerRubrica("eventi")).not.toBe(EditorTourStudio);
    expect(editorPerRubrica("tour")).not.toBe(EditorEvento);
  });

  it("distingue una rubrica pianificata da un id sconosciuto", () => {
    expect(statoRubrica("eventi")).toBe("disponibile");
    expect(statoRubrica("tour")).toBe("disponibile");
    // Prevista in categorie.js, editor non ancora scritto: è lavoro in coda.
    expect(statoRubrica("info")).toBe("pianificata");
    expect(statoRubrica("trail")).toBe("pianificata");
    // Non esiste affatto: è un errore di chiamata, e va detto diversamente.
    expect(statoRubrica("inesistente")).toBe("sconosciuta");
    expect(statoRubrica(undefined)).toBe("sconosciuta");
  });

  it("due rubriche disponibili, sei pianificate", () => {
    const stati = ELENCO_CATEGORIE.map((c) => statoRubrica(c.id));
    expect(stati.filter((s) => s === "disponibile")).toHaveLength(2);
    expect(stati.filter((s) => s === "pianificata")).toHaveLength(6);
    expect(stati.filter((s) => s === "sconosciuta")).toHaveLength(0);
    expect(
      ELENCO_CATEGORIE.filter((c) => statoRubrica(c.id) === "disponibile").map((c) => c.id).sort(),
    ).toEqual(["eventi", "tour"]);
  });

  it("EVENTI e TOUR sono disponibili perché hanno tutti e due i lati", () => {
    for (const id of ["eventi", "tour"]) {
      expect(editorDisponibile(id)).toBe(true);
      expect(rubricaImplementata(id)).toBe(true);
    }
    expect(editorPerRubrica("eventi")).toBe(EditorEvento);
    expect(editorPerRubrica("tour")).toBe(EditorTourStudio);
  });
});

/* ------------------------------------------------------------------ *
 * Quando i due registri divergono
 * ------------------------------------------------------------------ */

describe("editor e template devono esserci entrambi", () => {
  /*
   * I due stati intermedi non si possono produrre col registro vero, e
   * aggiungere un mutatore di produzione per fabbricarli sarebbe peggio del
   * difetto: si isola il solo registro dei template e si rilegge quello degli
   * editor sopra la versione isolata. La produzione resta senza ganci.
   */
  afterEach(() => {
    vi.doUnmock("../design/registro-template");
    vi.resetModules();
  });

  const conTemplateFinti = async (implementate) => {
    vi.doMock("../design/registro-template", () => ({
      rubricaImplementata: (categoria) => implementate.includes(categoria),
      templateDisponibile: () => false,
      formatiImplementati: () => [],
      variantiImplementate: () => [],
      richiediTemplate: () => { throw new Error("non implementato"); },
      COMBINAZIONI_IMPLEMENTATE: Object.freeze([]),
      costruisciIndice: () => new Set(),
    }));
    vi.resetModules();
    return import("./registro-editor");
  };

  it("editor presente ma nessun template: non disponibile, e null", async () => {
    // EVENTI ha l'editor; nella versione isolata non ha template. Aprirlo
    // significherebbe far scrivere una bozza che il pre-flight poi blocca.
    const reg = await conTemplateFinti([]);
    expect(reg.editorDisponibile("eventi")).toBe(false);
    expect(reg.editorPerRubrica("eventi")).toBeNull();
    expect(reg.statoRubrica("eventi")).toBe("pianificata");
  });

  it("TOUR ha l'editor ma, senza template, non è disponibile", async () => {
    // Il lato editor di TOUR c'è dal 6.3O: toglierle i template la richiude, e
    // non si apre una schermata che poi non sa esportare.
    const reg = await conTemplateFinti(["eventi"]);
    expect(reg.editorDisponibile("tour")).toBe(false);
    expect(reg.editorPerRubrica("tour")).toBeNull();
    expect(reg.statoRubrica("tour")).toBe("pianificata");
  });

  it("template presente ma nessun editor: non disponibile", async () => {
    // TRAIL (finto) ha il template, non l'editor: una grafica che nessuno può
    // riempire. Nei registri veri non esiste più un caso così: le due rubriche
    // con template hanno entrambe un editor.
    const reg = await conTemplateFinti(["trail"]);
    expect(reg.editorDisponibile("trail")).toBe(false);
    expect(reg.editorPerRubrica("trail")).toBeNull();
    expect(reg.statoRubrica("trail")).toBe("pianificata");
  });

  it("con entrambi i lati la rubrica è disponibile", async () => {
    const reg = await conTemplateFinti(["eventi"]);
    expect(reg.editorDisponibile("eventi")).toBe(true);
    expect(reg.editorPerRubrica("eventi")).toBeTruthy();
    expect(reg.statoRubrica("eventi")).toBe("disponibile");
  });

  it("nemmeno divergendo si ripiega su un altro editor", async () => {
    const reg = await conTemplateFinti(["trail", "sardegna", "info"]);
    for (const id of ["trail", "sardegna", "info"]) {
      expect(reg.editorPerRubrica(id)).toBeNull();
    }
  });

  it("un id sconosciuto resta sconosciuto, non pianificato", async () => {
    const reg = await conTemplateFinti(["inesistente"]);
    expect(reg.statoRubrica("inesistente")).toBe("sconosciuta");
    expect(reg.editorPerRubrica("inesistente")).toBeNull();
  });
});
