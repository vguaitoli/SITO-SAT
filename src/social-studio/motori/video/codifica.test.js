import { describe, expect, it, vi } from "vitest";
import { FPS, costruisciTimeline, istanteDelFotogramma, statoAlTempo } from "../../design/tour-video";
import { BITRATE, CODEC_H264, ErroreVideo, INTERVALLO_CHIAVE, capacitaCodifica, cediIlControllo, codificaVideo } from "./codifica";

/**
 * La codifica, con un `VideoEncoder` finto che si lascia pilotare.
 *
 * L'encoder vero è del browser e si prova nel browser. Qui si prova ciò che è
 * nostro: l'ordine delle chiamate, i timestamp, **chi chiude che cosa**,
 * l'annullamento in ogni fase e il fatto che nessuna uscita lasci qualcosa di
 * aperto. Il file prodotto dal finto non è video, ma passa dal muxer vero.
 */

const AVCC = Uint8Array.from([1, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x28, 0x01, 0x00, 0x03, 0x68, 0xee, 0x3c]);
const TIMELINE = costruisciTimeline(["intestazione", "titolo", "marchio"], { celle: 0 }); // 156 fotogrammi

/** Il mondo finto: tiene il conto di ciò che è stato aperto e chiuso. */
function mondo(opzioni = {}) {
  const m = {
    encoder: null,
    frame: { aperti: 0, chiusi: 0, creati: [] },
    chiamateEncode: [],
    comporre: [],
    chiusuraEncoder: 0,
    flush: { chiamate: 0 },
    opzioni,
  };

  class FrameFinto {
    constructor(sorgente, init) {
      this.sorgente = sorgente;
      this.timestamp = init.timestamp;
      this.duration = init.duration;
      this.chiuso = false;
      m.frame.aperti += 1;
      m.frame.creati.push(this);
    }
    close() {
      if (this.chiuso) return;
      this.chiuso = true;
      m.frame.chiusi += 1;
    }
  }

  class EncoderFinto {
    static async isConfigSupported(cfg) {
      m.configChiesta = cfg;
      return { supported: opzioni.supportato !== false, config: cfg };
    }
    constructor(init) {
      this.init = init;
      this.state = "unconfigured";
      this.encodeQueueSize = 0;
      this._ascoltatori = [];
      m.encoder = this;
    }
    configure(cfg) {
      this.cfg = cfg;
      this.state = "configured";
    }
    encode(frame, opz) {
      if (this.state === "closed") throw new Error("encoder chiuso");
      if (opzioni.sollevaAlFotogramma === m.chiamateEncode.length) throw new DOMException("codifica rifiutata", "EncodingError");
      m.chiamateEncode.push({ timestamp: frame.timestamp, chiave: Boolean(opz?.keyFrame), chiusoAllaChiamata: frame.chiuso });
      const n = m.chiamateEncode.length;
      const dopo = () => {
        if (this.state === "closed") return;
        if (opzioni.erroreAsincronoAl === n) {
          this.init.error(new Error("encoder in avaria"));
          return;
        }
        // Riordino simulato: coppie di fotogrammi con lo stesso timestamp.
        const timestamp = opzioni.timestampDuplicati ? Math.floor((n - 1) / 2) * 33333 : frame.timestamp;
        const dati = Uint8Array.from({ length: 12 }, (_, i) => (n + i) & 255);
        this.init.output(
          { type: opz?.keyFrame ? "key" : "delta", timestamp, duration: frame.duration, byteLength: dati.length, copyTo: (b) => b.set(dati) },
          n === 1 ? { decoderConfig: { codec: CODEC_H264, description: AVCC.buffer.slice(0) } } : {},
        );
      };
      if (opzioni.codaLenta) {
        this.encodeQueueSize += 1;
        queueMicrotask(() => queueMicrotask(() => { this.encodeQueueSize -= 1; dopo(); }));
      } else {
        queueMicrotask(dopo);
      }
    }
    async flush() {
      m.flush.chiamate += 1;
      if (opzioni.dentroFlush) await opzioni.dentroFlush();
      if (opzioni.flushFallisce) throw new Error("flush non riuscito");
      await Promise.resolve();
    }
    close() {
      m.chiusuraEncoder += 1;
      this.state = "closed";
    }
  }

  m.deps = {
    VideoEncoder: EncoderFinto,
    VideoFrame: FrameFinto,
    creaCanvas: (w, h) => {
      const canvas = { width: w, height: h };
      m.canvas = canvas;
      return opzioni.senzaCanvas ? null : { canvas, ctx: { finto: true } };
    },
    cedi: () => Promise.resolve(),
  };
  m.componi = (ctx, stato) => {
    m.comporre.push(stato);
    if (opzioni.comporreSolleva === m.comporre.length) throw new Error("composizione rotta");
    opzioni.alComporre?.(m.comporre.length, m);
  };
  return m;
}

const capacitaOk = { supportato: true, configurazione: { codec: CODEC_H264, width: 1080, height: 1920, bitrate: BITRATE, framerate: FPS, hardwareAcceleration: "no-preference", latencyMode: "quality", avc: { format: "avc" } } };

const esegui = (m, extra = {}) =>
  codificaVideo({ timeline: TIMELINE, componi: m.componi, segnale: extra.segnale || { annullato: false }, capacita: capacitaOk, deps: m.deps, onAvanzamento: extra.onAvanzamento });

/** Dopo qualunque uscita: niente aperto. */
const nienteAperto = (m) => {
  expect(m.frame.chiusi, "ogni VideoFrame creato è chiuso").toBe(m.frame.aperti);
  expect(m.encoder.state, "il codificatore è chiuso").toBe("closed");
  expect(m.canvas.width, "il canvas è azzerato").toBe(0);
  expect(m.canvas.height).toBe(0);
};

describe("la capacità, chiesta al browser", () => {
  const classi = (supportato = true) => {
    const m = mondo({ supportato });
    return { VideoEncoderClasse: m.deps.VideoEncoder, VideoFrameClasse: m.deps.VideoFrame, m };
  };

  it("con codifica disponibile: supportata, e restituisce la configurazione da usare", async () => {
    const { m, ...c } = classi();
    const r = await capacitaCodifica(c);
    expect(r.supportato).toBe(true);
    expect(r.configurazione).toMatchObject({ codec: CODEC_H264, width: 1080, height: 1920, framerate: 30, latencyMode: "quality", avc: { format: "avc" } });
    expect(m.configChiesta.bitrate).toBe(BITRATE);
  });

  it("senza WebCodecs: no, con il motivo, e senza sollevare", async () => {
    for (const c of [{ VideoEncoderClasse: undefined, VideoFrameClasse: undefined }, { VideoEncoderClasse: class {}, VideoFrameClasse: undefined }]) {
      const r = await capacitaCodifica(c);
      expect(r.supportato).toBe(false);
      expect(r.motivo).toMatch(/WebCodecs/);
    }
  });

  it("il browser dice che non codifica: no, con il motivo", async () => {
    const { m, ...c } = classi(false);
    const r = await capacitaCodifica(c);
    expect(r.supportato).toBe(false);
    expect(r.motivo).toMatch(/non codifica H\.264 1080×1920 a 30 fps/);
    // Ha provato prima l'accelerazione hardware, poi senza preferenza.
    expect(m.configChiesta.hardwareAcceleration).toBe("no-preference");
  });

  it("la verifica solleva: no, e il messaggio dell'eccezione arriva a chi legge", async () => {
    const m = mondo();
    m.deps.VideoEncoder.isConfigSupported = async () => { throw new TypeError("config non valida"); };
    const r = await capacitaCodifica({ VideoEncoderClasse: m.deps.VideoEncoder, VideoFrameClasse: m.deps.VideoFrame });
    expect(r.supportato).toBe(false);
    expect(r.motivo).toMatch(/config non valida/);
  });

  it("senza accelerazione hardware ma con il software: sì", async () => {
    const m = mondo();
    m.deps.VideoEncoder.isConfigSupported = async (cfg) => ({ supported: cfg.hardwareAcceleration === "no-preference" });
    const r = await capacitaCodifica({ VideoEncoderClasse: m.deps.VideoEncoder, VideoFrameClasse: m.deps.VideoFrame });
    expect(r.supportato).toBe(true);
    expect(r.configurazione.hardwareAcceleration).toBe("no-preference");
  });
});

describe("la codifica riuscita", () => {
  it("produce un MP4 (ftyp), con tanti fotogrammi quanti la timeline", async () => {
    const m = mondo();
    const r = await esegui(m);
    expect(r.esito).toBe("fatto");
    expect(r.fotogrammi).toBe(TIMELINE.fotogrammi);
    expect(String.fromCharCode(...r.byte.slice(4, 8))).toBe("ftyp");
    expect(m.chiamateEncode.length).toBe(TIMELINE.fotogrammi);
    nienteAperto(m);
  });

  it("i timestamp sono deterministici: il fotogramma i porta round(i·10⁶/30), mai un orologio", async () => {
    const m = mondo();
    await esegui(m);
    m.chiamateEncode.forEach((c, i) => expect(c.timestamp).toBe(Math.round((i * 1e6) / FPS)));
    expect(m.frame.creati.every((f) => f.duration === Math.round(1e6 / FPS))).toBe(true);
  });

  it("un fotogramma chiave all'inizio e poi ogni INTERVALLO_CHIAVE", async () => {
    const m = mondo();
    await esegui(m);
    m.chiamateEncode.forEach((c, i) => expect(c.chiave, `fotogramma ${i}`).toBe(i % INTERVALLO_CHIAVE === 0));
  });

  it("ogni fotogramma si compone con lo STATO di quell'istante: la stessa funzione dell'anteprima", async () => {
    const m = mondo();
    await esegui(m);
    expect(m.comporre.length).toBe(TIMELINE.fotogrammi);
    for (const i of [0, 1, 40, 100, TIMELINE.fotogrammi - 1]) {
      expect(m.comporre[i]).toEqual(statoAlTempo(TIMELINE, istanteDelFotogramma(i)));
    }
  });

  it("ogni VideoFrame è chiuso PRIMA della chiamata successiva: mai due aperti insieme", async () => {
    const m = mondo();
    let apertiMassimi = 0;
    m.deps.VideoFrame = class extends m.deps.VideoFrame {
      constructor(...a) {
        super(...a);
        apertiMassimi = Math.max(apertiMassimi, m.frame.aperti - m.frame.chiusi);
      }
    };
    await esegui(m);
    expect(apertiMassimi).toBe(1);
  });

  it("non dipende da requestAnimationFrame né dalla visibilità della scheda", async () => {
    const m = mondo();
    const raf = vi.fn(() => { throw new Error("requestAnimationFrame non deve essere usato"); });
    vi.stubGlobal("requestAnimationFrame", raf);
    const nascosta = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    const vis = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    try {
      const r = await esegui(m);
      expect(r.esito).toBe("fatto");
      expect(raf).not.toHaveBeenCalled();
    } finally {
      nascosta.mockRestore();
      vis.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("riferisce l'avanzamento, in ordine, fino alla finalizzazione", async () => {
    const m = mondo();
    const visti = [];
    await esegui(m, { onAvanzamento: (a) => visti.push(a) });
    const codifica = visti.filter((a) => a.fase === "codifica").map((a) => a.fatti);
    expect(codifica[0]).toBe(0);
    expect(codifica.at(-1)).toBe(TIMELINE.fotogrammi);
    expect(codifica).toEqual([...codifica].sort((a, b) => a - b));
    expect(visti.at(-1)).toMatchObject({ fase: "finalizzazione", fatti: TIMELINE.fotogrammi, totale: TIMELINE.fotogrammi });
  });

  it("con il codificatore lento aspetta la coda invece di accumulare", async () => {
    const m = mondo({ codaLenta: true });
    let cedute = 0;
    m.deps.cedi = async () => { cedute += 1; await Promise.resolve(); };
    const r = await esegui(m);
    expect(r.esito).toBe("fatto");
    expect(cedute).toBeGreaterThan(0);
  });

  it("due export di fila funzionano e non condividono stato", async () => {
    const a = mondo();
    const b = mondo();
    const [ra, rb] = [await esegui(a), await esegui(b)];
    expect([...ra.byte]).toEqual([...rb.byte]);
  });
});

describe("annullare, in ogni fase, senza produrre niente", () => {
  it("prima di cominciare: nessun fotogramma, nessun file, tutto chiuso", async () => {
    const m = mondo();
    const r = await esegui(m, { segnale: { annullato: true } });
    expect(r).toEqual({ esito: "annullato" });
    expect(m.chiamateEncode.length).toBe(0);
    expect(m.comporre.length).toBe(0);
    nienteAperto(m);
  });

  it("a metà codifica: si ferma subito, non si compone più niente, nessun byte", async () => {
    const segnale = { annullato: false };
    const m = mondo({ alComporre: (n) => { if (n === 50) segnale.annullato = true; } });
    const r = await esegui(m, { segnale });
    expect(r).toEqual({ esito: "annullato" });
    expect(r.byte).toBeUndefined();
    expect(m.comporre.length).toBe(50);
    expect(m.chiamateEncode.length).toBe(50);
    expect(m.flush.chiamate).toBe(0);
    nienteAperto(m);
  });

  it("durante il flush: nessun file", async () => {
    const segnale = { annullato: false };
    const m = mondo({ dentroFlush: async () => { segnale.annullato = true; } });
    const r = await esegui(m, { segnale });
    expect(r).toEqual({ esito: "annullato" });
    expect(m.flush.chiamate).toBe(1);
    nienteAperto(m);
  });

  it("all'ultimo istante, dopo la costruzione del file ma prima di restituirlo: nessun file", async () => {
    // Si conta quante volte la codifica interroga il segnale in una corsa intera…
    let letture = 0;
    const conta = { get annullato() { letture += 1; return false; } };
    expect((await esegui(mondo(), { segnale: conta })).esito).toBe("fatto");
    const ultima = letture;
    // …e si fa scattare il segnale proprio sull'ultima lettura: quella che segue il muxer.
    let n = 0;
    const alFondo = { get annullato() { n += 1; return n === ultima; } };
    const m = mondo();
    const r = await esegui(m, { segnale: alFondo });
    expect(r.esito).toBe("annullato");
    expect(r.byte).toBeUndefined();
    nienteAperto(m);
  });

  it("un export dopo un annullamento funziona, e produce un file intero", async () => {
    const segnale = { annullato: false };
    const primo = mondo({ alComporre: (n) => { if (n === 30) segnale.annullato = true; } });
    expect((await esegui(primo, { segnale })).esito).toBe("annullato");
    const secondo = mondo();
    const r = await esegui(secondo);
    expect(r.esito).toBe("fatto");
    expect(r.fotogrammi).toBe(TIMELINE.fotogrammi);
    nienteAperto(secondo);
  });
});

describe("gli errori, e la pulizia che li segue", () => {
  const prova = async (opzioni, fase, messaggio, extra) => {
    const m = mondo(opzioni);
    const errore = await esegui(m, extra).then(() => null, (e) => e);
    expect(errore, "doveva sollevare").toBeInstanceOf(ErroreVideo);
    expect(errore.fase).toBe(fase);
    expect(errore.message).toMatch(messaggio);
    nienteAperto(m);
    return { m, errore };
  };

  it("canvas non disponibile", async () => {
    const m = mondo({ senzaCanvas: true });
    const errore = await esegui(m).then(() => null, (e) => e);
    expect(errore).toBeInstanceOf(ErroreVideo);
    expect(errore.fase).toBe("canvas");
  });

  it("capacità non verificata o negativa: non si parte", async () => {
    for (const capacita of [null, { supportato: false, motivo: "H.264 assente" }, { supportato: true }]) {
      const m = mondo();
      const errore = await codificaVideo({ timeline: TIMELINE, componi: m.componi, segnale: { annullato: false }, capacita, deps: m.deps }).then(() => null, (e) => e);
      expect(errore.fase).toBe("capacita");
      expect(m.encoder).toBeNull();
    }
  });

  it("l'encoder rifiuta un fotogramma (eccezione sincrona): errore di codifica, e il fotogramma è chiuso", async () => {
    const { m } = await prova({ sollevaAlFotogramma: 20 }, "codifica", /fotogramma 21/);
    expect(m.frame.creati[20].chiuso).toBe(true);
  });

  it("l'encoder va in avaria a metà (errore asincrono): si ferma e lo dice", async () => {
    const { m } = await prova({ erroreAsincronoAl: 10 }, "codifica", /si è fermato: encoder in avaria/);
    expect(m.chiamateEncode.length).toBeLessThan(TIMELINE.fotogrammi);
  });

  it("il flush fallisce", async () => {
    await prova({ flushFallisce: true }, "codifica", /non ha chiuso il flusso/);
  });

  it("la composizione di un fotogramma si rompe: errore di composizione, nessun VideoFrame creato per quello", async () => {
    const { m } = await prova({ comporreSolleva: 7 }, "composizione", /fotogramma 7/);
    expect(m.frame.creati.length).toBe(6);
  });

  it("l'encoder produce timestamp non crescenti (riordino): il contenitore lo rifiuta con un errore comprensibile", async () => {
    await prova({ timestampDuplicati: true }, "contenitore", /B-frame|crescenti/);
  });

  it("l'encoder non produce abbastanza fotogrammi: non si scrive un file corto", async () => {
    const m = mondo();
    const Originale = m.deps.VideoEncoder;
    m.deps.VideoEncoder = class extends Originale {
      constructor(init) {
        let visti = 0;
        // Perde un chunk su due.
        super({ ...init, output: (chunk, meta) => { visti += 1; if (visti % 2 === 1) init.output(chunk, meta); } });
      }
    };
    const errore = await esegui(m).then(() => null, (e) => e);
    expect(errore).toBeInstanceOf(ErroreVideo);
    expect(errore.message).toMatch(/su 156/);
    nienteAperto(m);
  });

  it("un errore non è mai un annullamento, e un annullamento non è mai un errore", async () => {
    const segnale = { annullato: false };
    const m = mondo({ alComporre: (n) => { if (n === 5) segnale.annullato = true; } });
    const r = await esegui(m, { segnale });
    expect(r.esito).toBe("annullato");
  });
});

describe("cedere il controllo", () => {
  it("non si appoggia a timer rallentati nelle schede nascoste: usa un canale di messaggi", async () => {
    vi.useFakeTimers();
    try {
      // Con i timer finti fermi, una promessa che dipendesse da setTimeout non si risolverebbe mai.
      const p = cediIlControllo();
      await expect(Promise.race([p.then(() => "ok"), new Promise((r) => setTimeout(() => r("timer"), 10))])).resolves.toBe("ok");
    } finally {
      vi.useRealTimers();
    }
  });
});
