import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { creaArchivioMemoria } from "../fondamenta/archivio";
import { contenutoVuoto } from "../fondamenta/schema";
import { ELENCO_CATEGORIE } from "../design/categorie";
import { accendiAmbienteGrafico, spegniAmbienteGrafico } from "./ambiente-di-prova";
import { guardieOccupate, guardieSporche, quanteGuardieVive } from "./transizione";
import Studio from "./Studio";

/**
 * TOUR nello Studio ordinario: l'integrazione, non i pezzi.
 *
 * Si monta **lo Studio vero** — registro vero, `EditorEvento` vero,
 * `EditorTourStudio` vero, fornitori veri, sentinella vera sotto un router di
 * dati — e si sostituiscono soltanto i confini del mondo esterno:
 *
 * - il **catalogo del sito** (`useSiteContent`), con due tour sintetici;
 * - l'**archivio locale**, con uno in memoria iniettato attraverso il fornitore
 *   dello Studio: è quello che serve per provare che le bozze
 *   finiscono nell'archivio *dello Studio* e non in uno proprio;
 * - il **banco di prova** e lo **stato dell'archivio**, che pesano e non c'entrano.
 *
 * Quel che questo file **non** prova è IndexedDB: un archivio in memoria non
 * dimostra la persistenza dopo un ricarico. Quella si dimostra nel browser, con
 * IndexedDB vera, ed è una prova a parte.
 *
 * Le corse asincrone si governano con **promesse controllate**: l'operazione
 * resta ferma finché la prova non apre il suo cancello. Nessuna attesa a tempo.
 */

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const sede = vi.hoisted(() => ({ archivio: null }));

const SITO = vi.hoisted(() => {
  const base = {
    type: "Enduro",
    descrizione: "Testo di prova importato dal sito.",
    prezzo: "100 €",
    km: "50 km",
    durata: "1 Giorno",
    livello: "Facile",
    periodo: "Aprile",
    sterrato: "40%",
    interesse: "Primo Luogo, Secondo Luogo",
  };
  return {
    tours: [
      { ...base, slug: "prova-di-contratto", name: "Prova Di Contratto" },
      { ...base, slug: "seconda-prova", name: "Seconda Prova", prezzo: "200 €" },
    ],
    events: [
      {
        slug: "primo-evento",
        name: "Primo Evento",
        type: "Enduro",
        date: "2026-05-01T00:00:00.000Z",
        prezzo: "400 €",
        km: "200 km",
        durata: "2 giorni",
        livello: "Medio",
        descrizione: "Primo.",
        tappe: [{ title: "Uno — Due", desc: "Prima" }],
      },
    ],
  };
});

vi.mock("@/content/TinaContentProvider", () => ({
  useSiteContent: () => ({
    tours: SITO.tours,
    events: SITO.events,
    SITE: { url: "https://esempio.test", whatsapp: "+39 000" },
    TOUR_GROUP: {},
  }),
}));

/*
 * L'archivio entra dal fornitore: lo Studio monta `FornitoreArchivio` senza
 * argomenti, e qui lo si avvolge perché riceva quello in memoria. È lo stesso
 * punto in cui in produzione lo Studio crea IndexedDB, senza che un file di
 * `app/` nomini l'implementazione locale (lo vieta un test di architettura).
 */
vi.mock("./ContestoArchivio", async (importaOriginale) => {
  const vero = await importaOriginale();
  return {
    ...vero,
    FornitoreArchivio: (props) => <vero.FornitoreArchivio {...props} archivio={sede.archivio} />,
  };
});

vi.mock("./StressTest", () => ({ default: () => <div data-stress="1">banco di prova</div> }));
vi.mock("./StatoArchivio", () => ({ default: () => <div data-archivio="1">archivio</div> }));

let contenitore;
let radice;
let router;

beforeEach(() => {
  accendiAmbienteGrafico();
  contenitore = document.createElement("div");
  document.body.appendChild(contenitore);
  radice = createRoot(contenitore);
});

afterEach(() => {
  act(() => radice.unmount());
  contenitore.remove();
  spegniAmbienteGrafico();
  sede.archivio = null;
  router = null;
});

/* ------------------------------------------------------------------ *
 * Strumenti
 * ------------------------------------------------------------------ */

/** Lascia girare le continuazioni già pronte. Microtask, mai un timer. */
const respiro = async () => {
  await act(async () => {
    for (let i = 0; i < 12; i += 1) await Promise.resolve();
  });
};

/**
 * Aspetta una **condizione**, non un tempo: l'export di EVENTI si chiude dopo i
 * frame del suo ciclo di disegno, che non hanno un cancello da aprire. Un solo
 * giro di frame per volta, con un tetto che fa fallire la prova invece di
 * lasciarla appesa.
 */
const finche = async (condizione, tetto = 80) => {
  for (let i = 0; i < tetto && !condizione(); i += 1) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 16));
    });
  }
};

/** Un cancello: l'operazione che lo attende resta ferma finché la prova non lo apre. */
const cancello = () => {
  let apri;
  const promessa = new Promise((r) => {
    apri = r;
  });
  return { promessa, apri };
};

/**
 * Un archivio in memoria che si lascia fermare e rompere.
 *
 * Avvolge soltanto `salva` ed `elimina`: tutto il resto è l'archivio vero.
 */
function archivioPilotabile() {
  const archivio = creaArchivioMemoria();
  const veri = { salva: archivio.salva.bind(archivio), elimina: archivio.elimina.bind(archivio) };
  const stato = {
    rompiSalva: false,
    rompiElimina: false,
    cancelloSalva: null,
    cancelloElimina: null,
    scritture: 0,
  };
  archivio.salva = async (c) => {
    stato.scritture += 1;
    if (stato.cancelloSalva) await stato.cancelloSalva.promessa;
    if (stato.rompiSalva) throw new Error("disco non disponibile");
    return veri.salva(c);
  };
  archivio.elimina = async (id) => {
    if (stato.cancelloElimina) await stato.cancelloElimina.promessa;
    if (stato.rompiElimina) throw new Error("disco non disponibile");
    return veri.elimina(id);
  };
  return { archivio, stato };
}

async function monta(archivio = creaArchivioMemoria()) {
  sede.archivio = archivio;
  router = createMemoryRouter(
    [
      { path: "/admin/social", element: <Studio /> },
      { path: "/altrove", element: <div data-pagina="altrove">altrove</div> },
    ],
    { initialEntries: ["/admin/social"] },
  );
  await act(async () => radice.render(<RouterProvider router={router} />));
  await respiro();
  return archivio;
}

const q = (sel) => contenitore.querySelector(sel);
const qa = (sel) => [...contenitore.querySelectorAll(sel)];
const testo = () => contenitore.textContent || "";
const dialogo = () => q('[data-transizione="dialogo"]');
const attesa = () => q('[data-transizione="attesa"]');
const percorso = () => router.state.location.pathname;

const bottone = (nome) =>
  qa("button").find((b) => (b.textContent || "").trim().toLowerCase().includes(nome.toLowerCase()));

const clic = async (el) => {
  expect(el).toBeTruthy();
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await respiro();
};
const premi = async (nome) => {
  const b = bottone(nome);
  if (!b) {
    throw new Error(`Nessun pulsante «${nome}». C'è: ${qa("button").map((x) => x.textContent.trim()).join(" | ")}`);
  }
  await clic(b);
};
const apriRubrica = (id) => clic(q(`[data-rubrica="${id}"] button`));

const scriviIn = async (el, valore) => {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, valore);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await respiro();
};

/* --- TOUR --- */

const editorTour = () => q('[data-editor="tour"]');
const campoTour = (etichetta) =>
  qa("input, textarea").find((i) => i.getAttribute("aria-label") === etichetta);

const creaBozzaTour = async (slug = "prova-di-contratto") => {
  const select = q("select");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, slug);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await respiro();
  await premi("Crea bozza dal tour");
};

/** «Salva» dell'editor TOUR: esatto, perché «Salva e continua» è del dialogo. */
const salvaTour = () =>
  clic(qa("button").find((b) => (b.textContent || "").trim() === "Salva"));

const righeTour = () => qa('[data-elenco="bozze-tour"] li');

/** Scrive nel titolo breve della bozza TOUR aperta: lavoro vero, non salvato. */
const sporcaTour = async (valore = "Titolo TOUR scritto a mano") => {
  await scriviIn(campoTour("Titolo breve"), valore);
  return valore;
};

/* --- EVENTI --- */

const campoEventi = () => {
  const etichetta = qa("label").find((l) => /Titolo breve/i.test(l.textContent || ""));
  const campo =
    etichetta?.querySelector("input[type=text]") ||
    etichetta?.parentElement?.querySelector("input[type=text]");
  if (!campo) throw new Error("campo «Titolo breve» di EVENTI non trovato");
  return campo;
};

const creaBozzaEventi = () => premi("primo evento");


/** Sporca la bozza EVENTI con una modifica vera. */
const sporcaEventi = async (valore = "Titolo EVENTI scritto a mano") => {
  await creaBozzaEventi();
  await scriviIn(campoEventi(), valore);
  return valore;
};

const eventiAperto = () => /Bozze nell'archivio/.test(testo());
const tourAperto = () => Boolean(editorTour());

/** Tutto il JSON dei record di una categoria, per cercarci dentro un testo. */
const registriDi = async (archivio, categoria) => {
  const elenco = await archivio.elenca({ categoria });
  const pieni = await Promise.all(elenco.map((r) => archivio.leggi(r.id)));
  return JSON.stringify(pieni);
};

/* ================================================================== *
 * L'ingresso ordinario
 * ================================================================== */

describe("TOUR si apre dallo Studio, non solo dal banco", () => {
  it("EVENTI resta la rubrica iniziale; TOUR ed EVENTI disponibili, le altre sei pianificate", async () => {
    await monta();

    const stati = Object.fromEntries(
      ELENCO_CATEGORIE.map((c) => [c.id, q(`[data-rubrica="${c.id}"]`).dataset.stato]),
    );
    expect(stati.eventi).toBe("disponibile");
    expect(stati.tour).toBe("disponibile");
    const altre = Object.entries(stati).filter(([id]) => id !== "eventi" && id !== "tour");
    expect(altre).toHaveLength(6);
    for (const [, stato] of altre) expect(stato).toBe("da-implementare");

    // Si parte da EVENTI, come sempre: TOUR è un gesto, non il nuovo default.
    expect(q('[data-rubrica="eventi"]').dataset.aperta).toBe("sì");
    expect(q('[data-rubrica="tour"]').dataset.aperta).toBe("no");
    expect(eventiAperto()).toBe(true);
    expect(tourAperto()).toBe(false);
    expect(q("header").textContent).toContain("Rubrica 02 / EVENTI");
  });

  it("dalla card di TOUR si apre l'editor TOUR, con i tour del sito nel selettore", async () => {
    await monta();
    await apriRubrica("tour");

    expect(tourAperto()).toBe(true);
    // Nessun ripiego su EVENTI: l'editor EVENTI non c'è più.
    expect(eventiAperto()).toBe(false);
    expect(q("header").textContent).toContain("Rubrica 01 / TOUR");
    expect(q('[data-rubrica="tour"]').dataset.aperta).toBe("sì");

    /*
     * Il collegamento che conta: registrare `EditorTour` nudo lo avrebbe
     * montato con `tours = []`, cioè con un selettore che non offre niente.
     */
    expect(testo()).toContain("Tour dal sito (2)");
    const opzioni = qa("select option").map((o) => o.textContent);
    expect(opzioni).toContain("Prova Di Contratto");
    expect(opzioni).toContain("Seconda Prova");
  });

  it("nell'ordinario le parole sono quelle di chi lavora, non del banco", async () => {
    await monta();
    await apriRubrica("tour");
    await creaBozzaTour();

    const sezione = editorTour().textContent;
    expect(sezione).toContain("Editor TOUR");
    expect(sezione).toContain("Esportazione");
    expect(sezione).toMatch(/non salvato|Nessuna modifica in sospeso/i);

    // Né l'editor né il resto della pagina parlano di diagnostica o di
    // rubriche chiuse: chi lavora qui sta facendo un lavoro vero.
    for (const vietata of [
      /diagnostic/i,
      /rubrica pianificata/i,
      /resta pianificata/i,
      /non selezionabile/i,
      /archivio in memoria/i,
      /archivio isolato/i,
    ]) {
      expect(testo(), String(vietata)).not.toMatch(vietata);
    }
  });

  it("le bozze finiscono nell'archivio dello Studio e si ritrovano rimontando", async () => {
    const archivio = await monta();
    await apriRubrica("tour");
    await creaBozzaTour();
    await sporcaTour("Titolo da ritrovare");
    await salvaTour();

    // L'archivio è quello che lo Studio ha creato: la bozza è lì, con il suo testo.
    const elenco = await archivio.elenca({ categoria: "tour" });
    expect(elenco).toHaveLength(1);
    expect(await registriDi(archivio, "tour")).toContain("Titolo da ritrovare");

    // Si rimonta tutto lo Studio sullo stesso archivio, come dopo un ricarico.
    act(() => radice.unmount());
    radice = createRoot(contenitore);
    await monta(archivio);
    await apriRubrica("tour");
    expect(righeTour()).toHaveLength(1);
    expect(testo()).toContain("Bozze TOUR salvate (1)");
    await clic(righeTour()[0].querySelector("button"));
    expect(campoTour("Titolo breve").value).toBe("Titolo da ritrovare");
  });
});

/* ================================================================== *
 * Le bozze non si mescolano fra rubriche
 * ================================================================== */

describe("cambiare rubrica non cancella né mescola le bozze", () => {
  it("TOUR mostra solo bozze TOUR, EVENTI solo bozze EVENTI, e l'archivio le tiene tutte", async () => {
    const archivio = creaArchivioMemoria();
    await archivio.salva({
      ...contenutoVuoto({ categoria: "eventi", formato: "post" }),
      titolo: "Bozza evento di prova",
    });
    await monta(archivio);
    expect(testo()).toContain("Bozze nell'archivio · 1");

    await apriRubrica("tour");
    await creaBozzaTour();
    await sporcaTour("Titolo TOUR persistito");
    await salvaTour();
    expect(testo()).toContain("Bozze TOUR salvate (1)");
    // La bozza EVENTI non compare fra quelle TOUR.
    expect(righeTour().map((r) => r.textContent).join(" ")).not.toContain("Bozza evento di prova");

    await apriRubrica("eventi");
    expect(testo()).toContain("Bozze nell'archivio · 1");
    expect(testo()).not.toContain("Titolo TOUR persistito");

    // Nessun record è sparito, e ciascuno ha la sua categoria.
    expect((await archivio.elenca({ categoria: "eventi" })).map((r) => r.categoria)).toEqual(["eventi"]);
    expect((await archivio.elenca({ categoria: "tour" })).map((r) => r.categoria)).toEqual(["tour"]);
    expect(await archivio.elenca()).toHaveLength(2);

    // E tornando a TOUR la sua bozza c'è ancora.
    await apriRubrica("tour");
    expect(testo()).toContain("Bozze TOUR salvate (1)");
  });

  it("un solo editor alla volta sotto il fornitore, quindi una sola guardia", async () => {
    await monta();
    expect(quanteGuardieVive()).toBe(1);
    await apriRubrica("tour");
    expect(quanteGuardieVive()).toBe(1);
    expect(eventiAperto()).toBe(false);
    await apriRubrica("eventi");
    expect(quanteGuardieVive()).toBe(1);
    expect(tourAperto()).toBe(false);
  });
});

/* ================================================================== *
 * Cambio rubrica con lavoro non salvato, nelle due direzioni
 * ================================================================== */

const DIREZIONI = [
  {
    nome: "EVENTI → TOUR",
    da: "eventi",
    a: "tour",
    prepara: async () => sporcaEventi("Lavoro EVENTI non salvato"),
    lavoro: "Lavoro EVENTI non salvato",
    categoria: "eventi",
    resta: () => eventiAperto() && campoEventi().value === "Lavoro EVENTI non salvato",
    arrivato: () => tourAperto(),
    sorgente: () => eventiAperto(),
  },
  {
    nome: "TOUR → EVENTI",
    da: "tour",
    a: "eventi",
    prepara: async () => {
      await apriRubrica("tour");
      await creaBozzaTour();
      return sporcaTour("Lavoro TOUR non salvato");
    },
    lavoro: "Lavoro TOUR non salvato",
    categoria: "tour",
    resta: () => tourAperto() && campoTour("Titolo breve").value === "Lavoro TOUR non salvato",
    arrivato: () => eventiAperto(),
    sorgente: () => tourAperto(),
  },
];

describe.each(DIREZIONI)("cambio rubrica $nome con lavoro non salvato", (d) => {
  it("«Annulla»: l'editor e il lavoro restano dov'erano, e non si scrive niente", async () => {
    const { archivio, stato } = archivioPilotabile();
    await monta(archivio);
    await d.prepara();
    const scritture = stato.scritture;

    await apriRubrica(d.a);
    expect(dialogo()).toBeTruthy();
    // Mentre si decide l'editor non si è mosso.
    expect(d.resta()).toBe(true);

    await premi("Annulla");
    expect(dialogo()).toBeNull();
    expect(d.resta()).toBe(true);
    expect(d.arrivato()).toBe(false);
    expect(q(`[data-rubrica="${d.da}"]`).dataset.aperta).toBe("sì");
    expect(stato.scritture).toBe(scritture);
    expect(await registriDi(archivio, d.categoria)).not.toContain(d.lavoro);
  });

  it("«Salva e continua»: il lavoro è nell'archivio, e solo dopo la rubrica cambia", async () => {
    const { archivio, stato } = archivioPilotabile();
    await monta(archivio);
    await d.prepara();

    await apriRubrica(d.a);
    // Si ferma la scrittura: finché il cancello è chiuso, la rubrica non cambia.
    stato.cancelloSalva = cancello();
    await premi("Salva e continua");
    expect(d.sorgente()).toBe(true);
    expect(d.arrivato()).toBe(false);

    await act(async () => stato.cancelloSalva.apri());
    await respiro();
    expect(d.arrivato()).toBe(true);
    expect(dialogo()).toBeNull();
    expect(await registriDi(archivio, d.categoria)).toContain(d.lavoro);
  });

  it("«Scarta modifiche»: la rubrica cambia e il lavoro scartato non entra nell'archivio", async () => {
    const { archivio } = archivioPilotabile();
    await monta(archivio);
    await d.prepara();

    await apriRubrica(d.a);
    await premi("Scarta modifiche");
    expect(d.arrivato()).toBe(true);
    expect(dialogo()).toBeNull();
    expect(await registriDi(archivio, d.categoria)).not.toContain(d.lavoro);
  });

  it("salvataggio fallito: non si procede, il lavoro resta aperto e il dialogo lo dice", async () => {
    const { archivio, stato } = archivioPilotabile();
    await monta(archivio);
    await d.prepara();

    await apriRubrica(d.a);
    stato.rompiSalva = true;
    await premi("Salva e continua");

    expect(d.arrivato()).toBe(false);
    expect(d.resta()).toBe(true);
    expect(dialogo()).toBeTruthy();
    expect(testo()).toMatch(/salvataggio non è riuscito/i);
    expect(await registriDi(archivio, d.categoria)).not.toContain(d.lavoro);
    // Il lavoro è ancora sporco: nessuno l'ha dichiarato al sicuro.
    expect(guardieSporche()).toHaveLength(1);
  });
});

/* ================================================================== *
 * Operazioni esclusive: l'editor pulito non basta a poter uscire
 * ================================================================== */

/**
 * Due bozze TOUR salvate, la prima aperta e **pulita**; ne restano da eliminare
 * la seconda. L'eliminazione è un'operazione esclusiva — scrive sull'archivio —
 * e il cancello la tiene ferma a metà.
 */
async function conBozzaPulitaEUnaDaEliminare() {
  const pilota = archivioPilotabile();
  await monta(pilota.archivio);
  await apriRubrica("tour");

  await creaBozzaTour("prova-di-contratto");
  await sporcaTour("Prima bozza");
  await salvaTour();
  await creaBozzaTour("seconda-prova");
  await sporcaTour("Seconda bozza");
  await salvaTour();

  // Riapre la prima: è quella che resta aperta e pulita.
  const riga = righeTour().find((r) => r.textContent.includes("Prova Di Contratto"));
  await clic(riga.querySelector("button"));
  expect(guardieSporche()).toHaveLength(0);
  return pilota;
}

const eliminaLaSeconda = async () => {
  const riga = righeTour().find((r) => r.textContent.includes("Seconda Prova"));
  await clic([...riga.querySelectorAll("button")].find((b) => b.textContent.trim() === "Elimina"));
  await premi("Conferma eliminazione");
};

describe("un'operazione esclusiva in corso trattiene il cambio di rubrica", () => {
  it("con la bozza pulita il cambio non parte, e lo dice; finita l'operazione sparisce da solo", async () => {
    const { stato } = await conBozzaPulitaEUnaDaEliminare();

    stato.cancelloElimina = cancello();
    await eliminaLaSeconda();

    // Pulita e, nello stesso istante, occupata: sono due fatti diversi.
    expect(guardieSporche()).toHaveLength(0);
    expect(guardieOccupate()).toHaveLength(1);

    await apriRubrica("eventi");
    // Niente dialogo del lavoro non salvato — non c'è niente da salvare — e
    // niente smontaggio: l'editor è lì, e c'è un avviso che dice di aspettare.
    expect(dialogo()).toBeNull();
    expect(tourAperto()).toBe(true);
    expect(eventiAperto()).toBe(false);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();
    expect(q('[data-rubrica="tour"]').dataset.aperta).toBe("sì");

    await act(async () => stato.cancelloElimina.apri());
    await respiro();
    // L'operazione è finita: l'avviso se n'è andato senza che nessuno chiedesse.
    expect(guardieOccupate()).toHaveLength(0);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeNull();

    /*
     * L'avviso appartiene a **quel tentativo**: se più tardi parte un'altra
     * operazione, e nessuno ha provato a cambiare rubrica, non deve ricomparire.
     */
    await sporcaTour("Nuova modifica");
    stato.cancelloSalva = cancello();
    await salvaTour();
    expect(guardieOccupate()).toHaveLength(1);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeNull();
    await act(async () => stato.cancelloSalva.apri());
    await respiro();
    expect(guardieOccupate()).toHaveLength(0);

    // E adesso il cambio è possibile.
    await apriRubrica("eventi");
    expect(eventiAperto()).toBe(true);
    expect(tourAperto()).toBe(false);
  });

  it("se l'operazione fallisce, la protezione si rilascia comunque", async () => {
    const { stato } = await conBozzaPulitaEUnaDaEliminare();

    stato.cancelloElimina = cancello();
    stato.rompiElimina = true;
    await eliminaLaSeconda();
    expect(guardieOccupate()).toHaveLength(1);

    await act(async () => stato.cancelloElimina.apri());
    await respiro();
    // La bozza è ancora lì, e l'editor non è più occupato.
    expect(righeTour().map((r) => r.textContent).join(" ")).toContain("Seconda Prova");
    expect(guardieOccupate()).toHaveLength(0);

    await apriRubrica("eventi");
    expect(eventiAperto()).toBe(true);
  });

  it("un salvataggio in corso trattiene il cambio anche se la bozza è sporca: si aspetta, non si chiede", async () => {
    const { archivio, stato } = archivioPilotabile();
    await monta(archivio);
    await apriRubrica("tour");
    await creaBozzaTour();
    await sporcaTour("In salvataggio");

    stato.cancelloSalva = cancello();
    await salvaTour();
    expect(guardieOccupate()).toHaveLength(1);

    await apriRubrica("eventi");
    // Sporca *e* occupata: vince «occupato». Un dialogo «salvi o scarti?» ora
    // proporrebbe di salvare mentre si sta già salvando.
    expect(dialogo()).toBeNull();
    expect(tourAperto()).toBe(true);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();

    await act(async () => stato.cancelloSalva.apri());
    await respiro();
    expect(guardieOccupate()).toHaveLength(0);
    expect(await registriDi(archivio, "tour")).toContain("In salvataggio");
  });
});

describe("l'attesa segue il ciclo vero delle operazioni, senza annunci a mano", () => {
  it("una scrittura della guardia che finisce quando l'altra attività è già finita: l'avviso sparisce", async () => {
    const { stato } = await conBozzaPulitaEUnaDaEliminare();
    await sporcaTour("Lavoro in corso");

    // Prima attività: un'eliminazione, ferma al cancello.
    stato.cancelloElimina = cancello();
    await eliminaLaSeconda();
    await apriRubrica("eventi");
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();

    // Seconda attività: il salvataggio che avvierebbe «Salva e continua»,
    // partito dalla guardia e non da un gesto dell'editor.
    stato.cancelloSalva = cancello();
    let salvataggio;
    await act(async () => {
      salvataggio = guardieSporche()[0].salva();
    });
    await respiro();

    // Finisce la prima: la guardia è ancora occupata, per la seconda.
    await act(async () => stato.cancelloElimina.apri());
    await respiro();
    expect(guardieOccupate()).toHaveLength(1);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();

    // Finisce la seconda: nessuno annuncia niente a mano, l'avviso deve sparire.
    await act(async () => {
      stato.cancelloSalva.apri();
      await salvataggio;
    });
    await respiro();
    expect(guardieOccupate()).toHaveLength(0);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeNull();
  });
});

describe("il cambio rubrica rilegge le operazioni anche dopo il dialogo", () => {
  it("«Scarta» con un'operazione sopraggiunta a dialogo aperto: la rubrica non cambia e il lavoro resta", async () => {
    const { stato } = await conBozzaPulitaEUnaDaEliminare();
    await sporcaTour("Lavoro da non perdere");

    await apriRubrica("eventi");
    expect(dialogo()).toBeTruthy();

    // Sopraggiunge un'eliminazione, ferma a metà.
    stato.cancelloElimina = cancello();
    await eliminaLaSeconda();
    expect(guardieOccupate()).toHaveLength(1);

    await premi("Scarta modifiche");
    expect(tourAperto()).toBe(true);
    expect(eventiAperto()).toBe(false);
    expect(dialogo()).toBeNull();
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();
    // Il lavoro non è stato scartato.
    expect(campoTour("Titolo breve").value).toBe("Lavoro da non perdere");
    expect(guardieSporche()).toHaveLength(1);

    await act(async () => stato.cancelloElimina.apri());
    await respiro();
    expect(q('[data-avviso="operazione-in-corso"]')).toBeNull();
  });

  it("«Salva e continua» con un'operazione sopraggiunta durante il salvataggio: salva, non cambia", async () => {
    const { archivio, stato } = await conBozzaPulitaEUnaDaEliminare();
    await sporcaTour("Salvato ma non lasciato");
    await apriRubrica("eventi");

    stato.cancelloSalva = cancello();
    stato.cancelloElimina = cancello();
    await premi("Salva e continua");
    // Mentre si scrive parte un'eliminazione.
    await eliminaLaSeconda();
    stato.cancelloSalva.apri();
    await respiro();

    expect(tourAperto()).toBe(true);
    expect(await registriDi(archivio, "tour")).toContain("Salvato ma non lasciato");
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();

    await act(async () => stato.cancelloElimina.apri());
    await respiro();
    // Finita l'eliminazione si può cambiare, con un gesto nuovo.
    await apriRubrica("eventi");
    expect(eventiAperto()).toBe(true);
  });
});

describe("un'operazione esclusiva in corso trattiene anche la navigazione del router", () => {
  it("la sentinella chiede di aspettare; «Resta qui» lascia tutto; poi si può uscire", async () => {
    const { stato } = await conBozzaPulitaEUnaDaEliminare();

    stato.cancelloElimina = cancello();
    await eliminaLaSeconda();

    await act(async () => {
      router.navigate("/altrove");
    });
    await respiro();

    // Un avviso di attesa, non il dialogo del lavoro non salvato.
    expect(attesa()).toBeTruthy();
    expect(dialogo()).toBeNull();
    expect(attesa().dataset.fase).toBe("in-corso");
    expect(percorso()).toBe("/admin/social");
    expect(tourAperto()).toBe(true);

    await premi("Resta qui");
    expect(attesa()).toBeNull();
    expect(percorso()).toBe("/admin/social");
    expect(tourAperto()).toBe(true);

    // L'operazione finisce; stavolta la navigazione passa.
    await act(async () => stato.cancelloElimina.apri());
    await respiro();
    expect(guardieOccupate()).toHaveLength(0);
    await act(async () => {
      router.navigate("/altrove");
    });
    await respiro();
    expect(percorso()).toBe("/altrove");
    expect(attesa()).toBeNull();
  });

  it("se l'operazione finisce mentre l'avviso è aperto, l'avviso lo dice e offre «Continua»", async () => {
    const { stato } = await conBozzaPulitaEUnaDaEliminare();

    stato.cancelloElimina = cancello();
    await eliminaLaSeconda();
    await act(async () => {
      router.navigate("/altrove");
    });
    await respiro();
    expect(attesa().dataset.fase).toBe("in-corso");
    expect(bottone("Continua")).toBeFalsy();

    await act(async () => stato.cancelloElimina.apri());
    await respiro();

    // Nessun polling: la guardia ha annunciato la fine e l'avviso si è ridisegnato.
    expect(attesa().dataset.fase).toBe("conclusa");
    // Non naviga da sé: l'ha chiesto una persona e decide lei.
    expect(percorso()).toBe("/admin/social");
    await premi("Continua");
    expect(percorso()).toBe("/altrove");
  });

  it("con lavoro non salvato e nessuna operazione, resta il dialogo di sempre", async () => {
    await monta();
    await apriRubrica("tour");
    await creaBozzaTour();
    await sporcaTour();

    await act(async () => {
      router.navigate("/altrove");
    });
    await respiro();
    expect(dialogo()).toBeTruthy();
    expect(attesa()).toBeNull();
    await premi("Annulla");
    expect(percorso()).toBe("/admin/social");
  });
});


/* ================================================================== *
 * EVENTI: la sua protezione resta, e dichiara anche l'export in corso
 * ================================================================== */

describe("EVENTI dichiara l'export in corso come TOUR", () => {
  it("con un export a metà il cambio verso TOUR è trattenuto; annullandolo si libera", async () => {
    await monta();
    await creaBozzaEventi();
    await premi("Salva la bozza");
    // Pulita: non c'è niente da salvare, e tuttavia l'export può essere a metà.
    expect(guardieSporche()).toHaveLength(0);

    await clic(bottone("Esporta il Post"));
    expect(guardieOccupate()).toHaveLength(1);

    await apriRubrica("tour");
    expect(dialogo()).toBeNull();
    expect(eventiAperto()).toBe(true);
    expect(tourAperto()).toBe(false);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeTruthy();

    // L'annullamento dell'export è raggiungibile — è la via d'uscita dichiarata.
    await premi("Annulla");
    await finche(() => guardieOccupate().length === 0);
    expect(guardieOccupate()).toHaveLength(0);
    expect(q('[data-avviso="operazione-in-corso"]')).toBeNull();

    await apriRubrica("tour");
    expect(tourAperto()).toBe(true);
  });

  it("la sua protezione del lavoro non salvato è intatta anche con TOUR registrata", async () => {
    await monta();
    await creaBozzaEventi();
    expect(guardieSporche()).toHaveLength(1);

    await apriRubrica("tour");
    expect(dialogo()).toBeTruthy();
    expect(attesa()).toBeNull();
    await premi("Annulla");
    expect(eventiAperto()).toBe(true);
  });
});
