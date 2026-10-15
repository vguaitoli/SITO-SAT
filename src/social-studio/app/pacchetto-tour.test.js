import { describe, expect, it } from "vitest";
import {
  ETICHETTE_EXPORT_TOUR,
  FORMATI_PACCHETTO_TOUR,
  PACCHETTO_TOUR,
  QUANTE_GRAFICHE_TOUR,
  RIPIEGO_NOME_TOUR,
  SUFFISSO_ZIP_TOUR,
  captionDelPacchettoTour,
  fileDelPacchettoTour,
  grafichePerGesto,
  haCaptionTour,
  nomeZipTour,
  titoloPerNomeTour,
} from "./pacchetto-tour";
import { PACCHETTO } from "./pacchetto";
import { vietaAssetSensibili } from "../motori/export/esporta";

/**
 * Il contratto del pacchetto TOUR.
 *
 * Una promessa che si può controllare solo aprendo lo ZIP non è una promessa:
 * qui la si interroga. I test leggono il contratto vero — non una copia
 * scritta dentro il file, che proverebbe che la copia è giusta e non che il
 * pacchetto lo è.
 */

const conCaption = (testo) => ({ editoriale: { caption: { testo } } });

describe("il pacchetto TOUR contiene due grafiche, in ordine", () => {
  it("Post e Story, con i nomi che dichiarano la misura", () => {
    expect(PACCHETTO_TOUR.map((p) => p.nome)).toEqual([
      "post-1080x1350.png",
      "story-1080x1920.png",
    ]);
    expect(PACCHETTO_TOUR.map((p) => p.id)).toEqual(["post", "story"]);
    expect(FORMATI_PACCHETTO_TOUR).toEqual(["post", "story"]);
    expect(QUANTE_GRAFICHE_TOUR).toBe(2);
  });

  it("non è il pacchetto EVENTI, ed è un contratto separato", () => {
    // Quindici grafiche contro due: due contratti separati, come devono essere.
    expect(PACCHETTO.length).toBeGreaterThan(QUANTE_GRAFICHE_TOUR);
    expect(PACCHETTO_TOUR).not.toBe(PACCHETTO);
    /*
     * Niente di quel che EVENTI ha in più: nessuna Story a schermate, nessuna
     * slide di carosello. Il Post porta lo stesso nome in tutte e due le
     * rubriche, ed è giusto — è la stessa misura e lo stesso posto nello ZIP.
     */
    const nomiTour = PACCHETTO_TOUR.map((p) => p.nome);
    expect(nomiTour.filter((n) => n.includes("/"))).toEqual([]);
    for (const p of PACCHETTO.filter((x) => x.nome.includes("/"))) {
      expect(nomiTour).not.toContain(p.nome);
    }
  });

  it("l'elenco e i descrittori sono congelati", () => {
    expect(Object.isFrozen(PACCHETTO_TOUR)).toBe(true);
    for (const p of PACCHETTO_TOUR) expect(Object.isFrozen(p)).toBe(true);
    expect(() => PACCHETTO_TOUR.push({ id: "x" })).toThrow(TypeError);
    expect(() => { PACCHETTO_TOUR[0].nome = "manomesso"; }).toThrow(TypeError);
    expect(PACCHETTO_TOUR[0].nome).toBe("post-1080x1350.png");
    expect(Object.isFrozen(ETICHETTE_EXPORT_TOUR)).toBe(true);
    expect(Object.isFrozen(FORMATI_PACCHETTO_TOUR)).toBe(true);
  });
});

describe("la caption entra solo se c'è davvero", () => {
  it("assente, vuota o di soli spazi: nessun caption.txt", () => {
    for (const contenuto of [
      {},
      { editoriale: {} },
      conCaption(""),
      conCaption("   "),
      conCaption("\n\t "),
      { editoriale: { caption: { testo: null } } },
      { editoriale: { caption: { testo: 42 } } },
    ]) {
      expect(haCaptionTour(contenuto)).toBe(false);
      expect(captionDelPacchettoTour(contenuto)).toBe("");
      expect(fileDelPacchettoTour(contenuto)).toEqual([
        "post-1080x1350.png",
        "story-1080x1920.png",
      ]);
    }
  });

  it("con del testo, caption.txt chiude l'elenco", () => {
    const contenuto = conCaption("Tre giorni nel Supramonte.");
    expect(haCaptionTour(contenuto)).toBe(true);
    // Il testo esce **così com'è**: non si ritaglia quello che si allega.
    expect(captionDelPacchettoTour(contenuto)).toBe("Tre giorni nel Supramonte.");
    expect(fileDelPacchettoTour(contenuto)).toEqual([
      "post-1080x1350.png",
      "story-1080x1920.png",
      "caption.txt",
    ]);
  });
});

describe("nel pacchetto non entra niente che non sia una grafica o la caption", () => {
  /**
   * La promessa non si affida all'elenco: si affida al guardiano.
   *
   * Oggi `PACCHETTO_TOUR` contiene solo PNG, e domani qualcuno potrebbe
   * aggiungere una riga. `vietaAssetSensibili` fa fallire l'esportazione
   * davanti a qualunque cosa non sia un PNG o `caption.txt`, ed è il motivo
   * per cui il pacchetto ci passa comunque.
   */
  it("l'elenco canonico attraversa il guardiano senza problemi", () => {
    const dentro = fileDelPacchettoTour(conCaption("x")).map((nome) => ({ nome, dati: new Uint8Array() }));
    expect(() => vietaAssetSensibili(dentro)).not.toThrow();
  });

  it.each([
    ["un GPX", "percorso.gpx"],
    ["il GPX con un altro nome", "TRACCIA.GPX"],
    ["un XML", "traccia.xml"],
    ["un JSON della bozza", "bozza.json"],
    ["una fotografia sorgente", "cover.webp"],
    ["un backup", "backup.zip"],
  ])("%s farebbe fallire l'esportazione", (_nome, file) => {
    const dentro = [
      ...fileDelPacchettoTour({}).map((nome) => ({ nome, dati: new Uint8Array() })),
      { nome: file, dati: new Uint8Array() },
    ];
    expect(() => vietaAssetSensibili(dentro)).toThrow(/sono ammessi solo PNG e caption.txt/);
  });

  it("nessun nome del contratto nomina un GPX, in nessuna forma", () => {
    const tutto = [...fileDelPacchettoTour(conCaption("x")), ...Object.values(ETICHETTE_EXPORT_TOUR)]
      .join(" ")
      .toLowerCase();
    for (const parola of ["gpx", "xml", "traccia", "waypoint", "geometria"]) {
      expect(tutto).not.toContain(parola);
    }
  });
});

describe("il nome dello ZIP è prevedibile e senza dati locali", () => {
  it("si compone dalla base normalizzata e dal suffisso TOUR", () => {
    expect(nomeZipTour("supramonte-extreme")).toBe(`supramonte-extreme${SUFFISSO_ZIP_TOUR}`);
    expect(nomeZipTour("supramonte-extreme")).toBe("supramonte-extreme-tour.zip");
  });

  it("senza titolo cade su un ripiego, non su una stringa vuota", () => {
    expect(nomeZipTour("")).toBe(`${RIPIEGO_NOME_TOUR}-tour.zip`);
    expect(nomeZipTour(undefined)).toBe("tour-tour.zip");
  });

  it("è deterministico: due chiamate, lo stesso nome", () => {
    expect(nomeZipTour("x")).toBe(nomeZipTour("x"));
    // Nessun id di archivio, nessun timestamp, nessun percorso.
    expect(nomeZipTour("x")).not.toMatch(/\\d{10,}/);
    expect(nomeZipTour("x")).not.toMatch(/[/\\\\]/);
  });

  it("il titolo viene dalla bozza, poi dal nome importato", () => {
    expect(titoloPerNomeTour({ titolo: "Dal Titolo", fattuali: { nome: "Dal Sito" } })).toBe("Dal Titolo");
    expect(titoloPerNomeTour({ fattuali: { nome: "Dal Sito" } })).toBe("Dal Sito");
    expect(titoloPerNomeTour({})).toBe("");
  });
});

describe("le etichette dicono quante grafiche arrivano", () => {
  it("i tre gesti sono nominati, e il pacchetto porta il numero", () => {
    expect(ETICHETTE_EXPORT_TOUR.post).toBe("Esporta il Post");
    expect(ETICHETTE_EXPORT_TOUR.story).toBe("Esporta la Story");
    // Il numero viene dal contratto: scritto a mano invecchierebbe.
    expect(ETICHETTE_EXPORT_TOUR.pacchetto).toContain(String(QUANTE_GRAFICHE_TOUR));
  });

  it("grafichePerGesto dà una grafica sola, o tutte e due", () => {
    expect(grafichePerGesto("post").map((g) => g.id)).toEqual(["post"]);
    expect(grafichePerGesto("story").map((g) => g.id)).toEqual(["story"]);
    expect(grafichePerGesto("pacchetto").map((g) => g.id)).toEqual(["post", "story"]);
    // Un gesto che non esiste non ripiega su niente.
    expect(grafichePerGesto("carosello")).toEqual([]);
  });
});
