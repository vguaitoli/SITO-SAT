import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EditorTourStudio, { URL_BASE_SITO } from "./EditorTourStudio";
import EditorTour from "./EditorTour";
import BancoTour, { dimenticaArchivioDiagnostico } from "./BancoTour";
import { FornitoreArchivio } from "./ContestoArchivio";
import { FornitoreTransizione } from "./transizione";
import { creaArchivioMemoria } from "../fondamenta/archivio";
import { accendiAmbienteGrafico, spegniAmbienteGrafico } from "./ambiente-di-prova";

/**
 * Il cablaggio ordinario dell'editor TOUR.
 *
 * `EditorTourStudio` non è un editor: dà a `EditorTour` i tour del sito, la base
 * URL pubblica e — per contesto, non per argomento — l'archivio e le
 * transizioni dello Studio. Qui si prova ciò che **solo lui** decide; il resto
 * dell'integrazione, con lo Studio vero intorno, sta in `studio-tour.test.jsx`.
 */

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SITO = vi.hoisted(() => ({
  tours: [
    {
      slug: "prova-di-contratto",
      name: "Prova Di Contratto",
      type: "Enduro",
      descrizione: "Testo di prova importato dal sito.",
      prezzo: "100 €",
      km: "50 km",
      durata: "1 Giorno",
      livello: "Facile",
      periodo: "Aprile",
      interesse: "Primo Luogo",
    },
  ],
}));

vi.mock("../../content/TinaContentProvider", () => ({
  useSiteContent: () => ({ tours: SITO.tours }),
}));

let contenitore;
let radice;

beforeEach(() => {
  accendiAmbienteGrafico();
  dimenticaArchivioDiagnostico();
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
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
  });
};
const q = (sel) => contenitore.querySelector(sel);
const qa = (sel) => [...contenitore.querySelectorAll(sel)];
const testo = () => contenitore.textContent || "";
const bottone = (nome) =>
  qa("button").find((b) => (b.textContent || "").trim().toLowerCase().includes(nome.toLowerCase()));
const clic = async (el) => {
  expect(el).toBeTruthy();
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await respiro();
};

async function montaOrdinario(archivio) {
  await act(async () => {
    radice.render(
      <FornitoreArchivio archivio={archivio}>
        <FornitoreTransizione>
          <EditorTourStudio />
        </FornitoreTransizione>
      </FornitoreArchivio>,
    );
  });
  await respiro();
}

const creaBozza = async (slug = "prova-di-contratto") => {
  const select = q("select");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, slug);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await respiro();
  await clic(bottone("Crea bozza dal tour"));
};

describe("EditorTourStudio", () => {
  it("passa all'editor i tour del sito: il selettore non è vuoto", async () => {
    await montaOrdinario(creaArchivioMemoria());
    expect(testo()).toContain("Tour dal sito (1)");
    expect(qa("select option").map((o) => o.textContent)).toContain("Prova Di Contratto");

    // Il confronto che dà senso al collegamento: `EditorTour` nudo, senza
    // `tours`, offre un selettore vuoto — ed è quello che registrare il
    // componente direttamente avrebbe prodotto.
    await act(async () => {
      radice.render(
        <FornitoreArchivio archivio={creaArchivioMemoria()}>
          <FornitoreTransizione>
            <EditorTour />
          </FornitoreTransizione>
        </FornitoreArchivio>,
      );
    });
    await respiro();
    expect(testo()).toContain("Tour dal sito (0)");
  });

  it("la base URL è quella pubblica, non l'origine da cui si sta lavorando", async () => {
    const archivio = creaArchivioMemoria();
    await montaOrdinario(archivio);
    await creaBozza();
    await clic(qa("button").find((b) => (b.textContent || "").trim() === "Salva"));

    const [voce] = await archivio.elenca({ categoria: "tour" });
    const registro = JSON.stringify(await archivio.leggi(voce.id));

    expect(URL_BASE_SITO).toBe("https://www.sardegnatrailavventura.it");
    expect(registro).toContain("https://www.sardegnatrailavventura.it/tour/prova-di-contratto");
    // Con `window.location.origin` lo stesso tour avrebbe dato un indirizzo
    // diverso a seconda di dove è stato aperto.
    expect(window.location.origin).not.toBe(URL_BASE_SITO);
    expect(registro).not.toContain(window.location.origin);
  });

  it("scrive nell'archivio che il fornitore gli dà e non ne crea uno proprio", async () => {
    const dello_studio = creaArchivioMemoria();
    await montaOrdinario(dello_studio);
    await creaBozza();
    await clic(qa("button").find((b) => (b.textContent || "").trim() === "Salva"));
    expect(await dello_studio.elenca({ categoria: "tour" })).toHaveLength(1);

    // Il banco, invece, ha il suo archivio: quello dello Studio non lo vede.
    await act(async () => {
      radice.render(
        <FornitoreArchivio archivio={dello_studio}>
          <BancoTour tours={SITO.tours} />
        </FornitoreArchivio>,
      );
    });
    await respiro();
    await creaBozza();
    await clic(qa("button").find((b) => (b.textContent || "").trim() === "Salva"));
    expect(await dello_studio.elenca({ categoria: "tour" })).toHaveLength(1);
  });
});

describe("le parole cambiano, il componente no", () => {
  const etichettaDeiGesti = () =>
    qa("button")
      .map((b) => (b.textContent || "").trim())
      .filter(Boolean)
      .sort();

  it("ordinario e diagnostico offrono gli stessi gesti, con parole diverse", async () => {
    await act(async () => {
      radice.render(
        <FornitoreArchivio archivio={creaArchivioMemoria()}>
          <FornitoreTransizione>
            <EditorTour tours={SITO.tours} modo="ordinario" />
          </FornitoreTransizione>
        </FornitoreArchivio>,
      );
    });
    await respiro();
    await creaBozza();
    const ordinario = { gesti: etichettaDeiGesti(), testo: testo() };

    await act(async () => {
      radice.render(
        // Un'altra chiave: un montaggio nuovo, senza la bozza del primo.
        <FornitoreArchivio key="diagnostico" archivio={creaArchivioMemoria()}>
          <FornitoreTransizione>
            <EditorTour tours={SITO.tours} modo="diagnostico" />
          </FornitoreTransizione>
        </FornitoreArchivio>,
      );
    });
    await respiro();
    await creaBozza();
    const diagnostico = { gesti: etichettaDeiGesti(), testo: testo() };

    // Stessi comandi: nessuna logica dipende dal modo.
    expect(diagnostico.gesti).toEqual(ordinario.gesti);

    expect(ordinario.testo).toContain("Editor TOUR");
    expect(ordinario.testo).toContain("Esportazione");
    expect(ordinario.testo).not.toMatch(/diagnostic|pianificat|non selezionabile|archivio isolato/i);

    expect(diagnostico.testo).toMatch(/Editor TOUR · diagnostico/);
    expect(diagnostico.testo).toMatch(/Esportazione · diagnostica/);
    // E nemmeno il banco dice più che la rubrica è chiusa: non lo è.
    expect(diagnostico.testo).not.toMatch(/pianificat|non selezionabile/i);
  });

  it("il banco dichiara il suo archivio isolato, con parole coerenti alla sua funzione", async () => {
    await act(async () => {
      radice.render(
        <FornitoreArchivio archivio={creaArchivioMemoria()}>
          <BancoTour tours={SITO.tours} />
        </FornitoreArchivio>,
      );
    });
    await respiro();
    expect(testo()).toMatch(/in memoria/i);
    expect(testo()).toMatch(/diagnostico/i);
    expect(testo()).not.toMatch(/pianificat|non selezionabile/i);
  });
});
