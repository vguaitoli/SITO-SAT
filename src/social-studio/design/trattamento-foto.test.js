import { describe, expect, it } from "vitest";
import { FOTO } from "./tokens";
import {
  TRATTAMENTO_FOTO,
  comeFiltroCss,
  parsaFiltro,
  trattaPixel,
  trattaRGBA,
} from "./trattamento-foto";

/**
 * Il trattamento fotografico della Story TOUR, come numeri.
 *
 * Le prove stanno sui valori, non sulla forma: ciò che conta è che la formula
 * sia quella della specifica CSS e che i passi vengano dai token, perché è da
 * lì che preview, PNG e video prendono lo stesso look.
 */

describe("i passi vengono dai token, non da una copia", () => {
  it("ricomposti, sono esattamente `FOTO.filtro`", () => {
    expect(comeFiltroCss()).toBe(FOTO.filtro);
    expect(TRATTAMENTO_FOTO.map((p) => p.funzione)).toEqual(["saturate", "contrast", "brightness"]);
    expect(TRATTAMENTO_FOTO.map((p) => p.valore)).toEqual([0.82, 1.06, 0.9]);
  });

  it("il trattamento è immutabile", () => {
    expect(Object.isFrozen(TRATTAMENTO_FOTO)).toBe(true);
    expect(() => {
      "use strict";
      TRATTAMENTO_FOTO[0].valore = 1;
    }).toThrow();
  });

  it("una funzione che non sa calcolare solleva, non si ignora in silenzio", () => {
    // Ignorarla applicherebbe un trattamento diverso da quello dichiarato.
    expect(() => parsaFiltro("saturate(0.8) blur(2)")).toThrow(/blur/);
    expect(() => parsaFiltro("saturate(0.8")).toThrow(/interpretabile/);
  });

  it("nessun filtro è una lista vuota", () => {
    expect(parsaFiltro("none")).toEqual([]);
    expect(parsaFiltro("")).toEqual([]);
    expect(parsaFiltro(undefined)).toEqual([]);
  });
});

describe("la formula è quella della specifica CSS", () => {
  const vicino = (a, b, tol = 1e-9) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(tol));

  it("il nero resta nero", () => {
    vicino(trattaPixel(0, 0, 0), [0, 0, 0]);
  });

  it("un grigio neutro: la saturazione non lo sposta, il contrasto lo lascia al centro, la luminosità lo scende del 10%", () => {
    // Le righe della matrice di saturate sommano 1: un grigio resta grigio.
    vicino(trattaPixel(127.5, 127.5, 127.5), [127.5 * 0.9, 127.5 * 0.9, 127.5 * 0.9], 1e-9);
  });

  it("il bianco: il contrasto lo porta oltre 255, si ferma lì, poi la luminosità lo scende", () => {
    // contrast: (255 − 127,5) × 1,06 + 127,5 = 262,6 → 255 → × 0,9 = 229,5
    vicino(trattaPixel(255, 255, 255), [229.5, 229.5, 229.5], 1e-9);
  });

  it("un colore: calcolato passo per passo", () => {
    const [r, g, b] = [120, 160, 200];
    const s = 0.82;
    const sr = 0.213 + 0.787 * s, sg = 0.715 - 0.715 * s, sb = 0.072 - 0.072 * s;
    const R1 = r * sr + g * sg + b * sb;
    const G1 = r * (0.213 - 0.213 * s) + g * (0.715 + 0.285 * s) + b * (0.072 - 0.072 * s);
    const B1 = r * (0.213 - 0.213 * s) + g * (0.715 - 0.715 * s) + b * (0.072 + 0.928 * s);
    const c = (v) => (v - 127.5) * 1.06 + 127.5;
    vicino(trattaPixel(r, g, b), [c(R1) * 0.9, c(G1) * 0.9, c(B1) * 0.9], 1e-9);
  });

  it("il risultato resta in 0…255 anche con colori estremi", () => {
    for (const px of [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0], [10, 250, 5]]) {
      for (const v of trattaPixel(...px)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(255);
      }
    }
  });

  it("è più scuro e meno saturo di ciò che riceve: il look sobrio, non un'altra cosa", () => {
    const [r, g, b] = trattaPixel(200, 120, 60);
    const luminanza = (x, y, z) => 0.2126 * x + 0.7152 * y + 0.0722 * z;
    expect(luminanza(r, g, b)).toBeLessThan(luminanza(200, 120, 60));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(200 - 60);
  });
});

describe("applicato a un buffer", () => {
  it("agisce sul posto, non tocca l'alfa e restituisce lo stesso buffer", () => {
    const dati = new Uint8ClampedArray([120, 160, 200, 255, 30, 30, 30, 128]);
    const fuori = trattaRGBA(dati);
    expect(fuori).toBe(dati);
    expect(dati[3]).toBe(255);
    expect(dati[7]).toBe(128);
    const [r, g, b] = trattaPixel(120, 160, 200);
    expect(dati[0]).toBe(Math.round(r));
    expect(dati[1]).toBe(Math.round(g));
    expect(dati[2]).toBe(Math.round(b));
  });

  it("senza passi non cambia niente", () => {
    const dati = new Uint8ClampedArray([1, 2, 3, 255]);
    trattaRGBA(dati, []);
    expect([...dati]).toEqual([1, 2, 3, 255]);
  });

  it("applicarlo due volte NON è la stessa cosa che una: è il «filtro doppio» da evitare", () => {
    const una = new Uint8ClampedArray([120, 160, 200, 255]);
    const due = new Uint8ClampedArray([120, 160, 200, 255]);
    trattaRGBA(una);
    trattaRGBA(due);
    trattaRGBA(due);
    // Il test non prova che il codice eviti il doppio, prova che il doppio si
    // **vedrebbe**: i canali scendono ancora. È ciò che rende significativa la
    // prova «applicato una volta sola» sul renderer.
    expect(due[0]).toBeLessThan(una[0]);
    expect(due[2]).toBeLessThan(una[2]);
  });
});
