import { describe, expect, it } from "vitest";
import { TIMESCALE, creaMuxerMp4 } from "./mp4";

/**
 * Il muxer MP4, letto **da un parser indipendente**.
 *
 * Il parser qui sotto non condivide codice col muxer: legge i box dai byte,
 * come farebbe un lettore. Si verifica che il contenitore dica la verità — chi
 * è, quanti campioni ha, dove stanno — e che gli offset portino davvero ai byte
 * dei campioni, che è il guasto più facile da scrivere e più difficile da
 * vedere. I byte dei campioni sono sintetici: non sono video decodificabile, ma
 * il contenitore non lo sa e non deve saperlo.
 */

const AVCC = Uint8Array.from([1, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x28, 0x01, 0x00, 0x03, 0x68, 0xee, 0x3c]);

const campione = (n, lunghezza = 16) => Uint8Array.from({ length: lunghezza }, (_, i) => (n * 7 + i) & 255);

function fabbrica({ quanti = 5, fps = 30, chiaveOgni = 2, lunghezze = null, avcC = AVCC } = {}) {
  const m = creaMuxerMp4({ larghezza: 1080, altezza: 1920, fps, avcC });
  const originali = [];
  for (let i = 0; i < quanti; i += 1) {
    const dati = campione(i, lunghezze ? lunghezze[i] : 16 + (i % 3));
    originali.push(dati);
    m.aggiungiCampione({ dati, istanteUs: Math.round((i * 1e6) / fps), chiave: i % chiaveOgni === 0 });
  }
  return { m, originali };
}

/* ---- un parser dei box, indipendente dal muxer ---- */
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const tipo = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

function* boxes(b, da, a) {
  let o = da;
  while (o + 8 <= a) {
    const size = dv(b).getUint32(o);
    if (size < 8 || o + size > a) throw new Error(`box rotto a ${o}`);
    yield { tipo: tipo(b, o + 4), o, size, corpo: o + 8, fine: o + size };
    o += size;
  }
}
const figlio = (b, p, t) => [...boxes(b, p.corpo, p.fine)].find((x) => x.tipo === t) || null;

function leggi(b) {
  const top = [...boxes(b, 0, b.length)];
  const moov = top.find((x) => x.tipo === "moov");
  const mdat = top.find((x) => x.tipo === "mdat");
  const v = dv(b);
  const mvhd = figlio(b, moov, "mvhd");
  const trak = figlio(b, moov, "trak");
  const tkhd = figlio(b, trak, "tkhd");
  const mdia = figlio(b, trak, "mdia");
  const mdhd = figlio(b, mdia, "mdhd");
  const hdlr = figlio(b, mdia, "hdlr");
  const minf = figlio(b, mdia, "minf");
  const stbl = figlio(b, minf, "stbl");
  const stsd = figlio(b, stbl, "stsd");
  const avc1 = [...boxes(b, stsd.corpo + 8, stsd.fine)][0];
  const figliAvc1 = [...boxes(b, avc1.corpo + 78, avc1.fine)];
  const avcC = figliAvc1.find((x) => x.tipo === "avcC");
  const colr = figliAvc1.find((x) => x.tipo === "colr");

  const stts = figlio(b, stbl, "stts");
  const nStts = v.getUint32(stts.corpo + 4);
  const voci = Array.from({ length: nStts }, (_, i) => [v.getUint32(stts.corpo + 8 + i * 8), v.getUint32(stts.corpo + 12 + i * 8)]);
  const stss = figlio(b, stbl, "stss");
  const chiavi = Array.from({ length: v.getUint32(stss.corpo + 4) }, (_, i) => v.getUint32(stss.corpo + 8 + i * 4));
  const stsc = figlio(b, stbl, "stsc");
  const righeStsc = Array.from({ length: v.getUint32(stsc.corpo + 4) }, (_, i) => [
    v.getUint32(stsc.corpo + 8 + i * 12), v.getUint32(stsc.corpo + 12 + i * 12),
  ]);
  const stsz = figlio(b, stbl, "stsz");
  const nCampioni = v.getUint32(stsz.corpo + 8);
  const dimensioni = Array.from({ length: nCampioni }, (_, i) => v.getUint32(stsz.corpo + 12 + i * 4));
  const stco = figlio(b, stbl, "stco");
  const offsetBlocchi = Array.from({ length: v.getUint32(stco.corpo + 4) }, (_, i) => v.getUint32(stco.corpo + 8 + i * 4));

  // Ricostruisce i campioni **dagli offset**, non dall'ordine dei byte.
  const campioni = [];
  let k = 0;
  for (let c = 0; c < offsetBlocchi.length; c += 1) {
    let per = righeStsc[0][1];
    for (const [primo, n] of righeStsc) if (c + 1 >= primo) per = n;
    let o = offsetBlocchi[c];
    for (let j = 0; j < per && k < nCampioni; j += 1, k += 1) {
      campioni.push(b.slice(o, o + dimensioni[k]));
      o += dimensioni[k];
    }
  }

  return {
    ordine: top.map((x) => x.tipo),
    ftyp: { major: tipo(b, top[0].corpo), compatibili: [...Array(3)].map((_, i) => tipo(b, top[0].corpo + 8 + i * 4)) },
    mvhd: { scala: v.getUint32(mvhd.corpo + 12), durata: v.getUint32(mvhd.corpo + 16), creazione: v.getUint32(mvhd.corpo + 4), modifica: v.getUint32(mvhd.corpo + 8) },
    tkhd: { flag: v.getUint32(tkhd.corpo) & 0xffffff, larghezza: v.getUint32(tkhd.fine - 8) / 65536, altezza: v.getUint32(tkhd.fine - 4) / 65536, durata: v.getUint32(tkhd.corpo + 20) },
    mdhd: { scala: v.getUint32(mdhd.corpo + 12), durata: v.getUint32(mdhd.corpo + 16) },
    gestore: tipo(b, hdlr.corpo + 8),
    avc1: { larghezza: v.getUint16(avc1.corpo + 24), altezza: v.getUint16(avc1.corpo + 26) },
    avcC: b.slice(avcC.corpo, avcC.fine),
    colr: colr && { tipo: tipo(b, colr.corpo), primarie: v.getUint16(colr.corpo + 4), trasferimento: v.getUint16(colr.corpo + 6), matrice: v.getUint16(colr.corpo + 8), gamma: b[colr.corpo + 10] >> 7 },
    stts: voci, chiavi, stsc: righeStsc, dimensioni, offsetBlocchi, campioni,
    mdat: { inizio: mdat.corpo, fine: mdat.fine },
    haCtts: Boolean(figlio(b, stbl, "ctts")),
    haAudio: [...boxes(b, moov.corpo, moov.fine)].filter((x) => x.tipo === "trak").length !== 1,
  };
}

describe("il contenitore dice la verità", () => {
  it("ordine dei box: ftyp, moov, mdat (avvio rapido)", () => {
    const { m } = fabbrica();
    expect(leggi(m.finalizza()).ordine).toEqual(["ftyp", "moov", "mdat"]);
  });

  it("ftyp: MP4 ISO con compatibilità avc1 e mp41", () => {
    const { m } = fabbrica();
    const r = leggi(m.finalizza());
    expect(r.ftyp.major).toBe("isom");
    expect(r.ftyp.compatibili).toEqual(["isom", "avc1", "mp41"]);
  });

  it("una sola traccia, di tipo video, senza audio", () => {
    const { m } = fabbrica();
    const r = leggi(m.finalizza());
    expect(r.gestore).toBe("vide");
    expect(r.haAudio).toBe(false);
  });

  it("dimensioni: 1080×1920 sia nella traccia sia nel campione avc1", () => {
    const { m } = fabbrica();
    const r = leggi(m.finalizza());
    expect(r.tkhd.larghezza).toBe(1080);
    expect(r.tkhd.altezza).toBe(1920);
    expect(r.avc1).toEqual({ larghezza: 1080, altezza: 1920 });
  });

  it("la configurazione H.264 (avcC) è copiata byte per byte", () => {
    const { m } = fabbrica();
    expect([...leggi(m.finalizza()).avcC]).toEqual([...AVCC]);
  });

  it("il colore dichiarato è BT.709 a gamma limitata, come l'encoder lo produce", () => {
    const { m } = fabbrica();
    expect(leggi(m.finalizza()).colr).toEqual({ tipo: "nclx", primarie: 1, trasferimento: 1, matrice: 1, gamma: 0 });
  });

  it("durata: quanti campioni per il passo, in tutti e tre i punti che la dichiarano", () => {
    const { m } = fabbrica({ quanti: 90, fps: 30 });
    const r = leggi(m.finalizza());
    expect(r.mvhd.scala).toBe(TIMESCALE);
    expect(r.mvhd.durata / r.mvhd.scala).toBe(3);
    expect(r.tkhd.durata).toBe(r.mvhd.durata);
    expect(r.mdhd.durata).toBe(r.mvhd.durata);
    // Un solo gruppo di campioni con lo stesso passo: 30 fps costanti.
    expect(r.stts).toEqual([[90, TIMESCALE / 30]]);
  });

  it("nessuna data: lo stesso ingresso dà gli stessi byte, e creazione/modifica valgono 0", () => {
    const a = fabbrica({ quanti: 12 }).m.finalizza();
    const b = fabbrica({ quanti: 12 }).m.finalizza();
    expect([...a]).toEqual([...b]);
    const r = leggi(a);
    expect(r.mvhd.creazione).toBe(0);
    expect(r.mvhd.modifica).toBe(0);
  });

  it("nessun riordino: niente `ctts`", () => {
    expect(leggi(fabbrica().m.finalizza()).haCtts).toBe(false);
  });
});

describe("i campioni stanno dove il contenitore dice", () => {
  it("gli offset portano ai byte originali, nell'ordine, anche con lunghezze diverse", () => {
    const { m, originali } = fabbrica({ quanti: 7, lunghezze: [10, 25, 3, 40, 17, 8, 31] });
    const r = leggi(m.finalizza());
    expect(r.dimensioni).toEqual(originali.map((c) => c.length));
    expect(r.campioni.map((c) => [...c])).toEqual(originali.map((c) => [...c]));
  });

  it("con più blocchi da 30 campioni gli offset ritornano comunque ai campioni giusti", () => {
    const { m, originali } = fabbrica({ quanti: 95 });
    const r = leggi(m.finalizza());
    expect(r.offsetBlocchi.length).toBe(4); // 30 + 30 + 30 + 5
    expect(r.stsc).toEqual([[1, 30], [4, 5]]);
    expect(r.campioni.length).toBe(95);
    expect(r.campioni.map((c) => [...c])).toEqual(originali.map((c) => [...c]));
  });

  it("il primo offset cade subito dopo l'intestazione di mdat, e i campioni riempiono mdat fino in fondo", () => {
    const { m, originali } = fabbrica({ quanti: 40 });
    const r = leggi(m.finalizza());
    expect(r.offsetBlocchi[0]).toBe(r.mdat.inizio);
    expect(r.mdat.fine - r.mdat.inizio).toBe(originali.reduce((n, c) => n + c.length, 0));
  });

  it("i fotogrammi chiave sono quelli dichiarati, numerati da 1", () => {
    const { m } = fabbrica({ quanti: 7, chiaveOgni: 3 });
    expect(leggi(m.finalizza()).chiavi).toEqual([1, 4, 7]);
  });
});

describe("rifiuta ciò che non sa scrivere bene", () => {
  it("timestamp non crescenti: segnala i B-frame invece di scrivere un file che scorre male", () => {
    const m = creaMuxerMp4({ larghezza: 1080, altezza: 1920, fps: 30, avcC: AVCC });
    m.aggiungiCampione({ dati: campione(0), istanteUs: 0, chiave: true });
    expect(() => m.aggiungiCampione({ dati: campione(1), istanteUs: 0, chiave: false })).toThrow(/B-frame|crescenti/);
    expect(() => m.aggiungiCampione({ dati: campione(1), istanteUs: -5, chiave: false })).toThrow(/crescenti/);
  });

  it("nessun campione: non esiste un file vuoto", () => {
    const m = creaMuxerMp4({ larghezza: 1080, altezza: 1920, fps: 30, avcC: AVCC });
    expect(() => m.finalizza()).toThrow(/Nessun fotogramma/);
  });

  it("il primo campione deve essere un fotogramma chiave", () => {
    const m = creaMuxerMp4({ larghezza: 1080, altezza: 1920, fps: 30, avcC: AVCC });
    m.aggiungiCampione({ dati: campione(0), istanteUs: 0, chiave: false });
    expect(() => m.finalizza()).toThrow(/chiave/);
  });

  it("campione vuoto o non binario", () => {
    const m = creaMuxerMp4({ larghezza: 1080, altezza: 1920, fps: 30, avcC: AVCC });
    expect(() => m.aggiungiCampione({ dati: new Uint8Array(0), istanteUs: 0, chiave: true })).toThrow(/vuoto/);
    expect(() => m.aggiungiCampione({ dati: [1, 2, 3], istanteUs: 0, chiave: true })).toThrow(/vuoto/);
  });

  it("senza configurazione H.264 valida non parte", () => {
    for (const avcC of [undefined, new Uint8Array(3), Uint8Array.from([2, 0, 0, 0, 0, 0, 0, 0])]) {
      expect(() => creaMuxerMp4({ larghezza: 1080, altezza: 1920, fps: 30, avcC })).toThrow(/avcC/);
    }
  });

  it("dimensioni o fps non validi", () => {
    expect(() => creaMuxerMp4({ larghezza: 0, altezza: 1920, fps: 30, avcC: AVCC })).toThrow(/Dimensioni/);
    expect(() => creaMuxerMp4({ larghezza: 1080.5, altezza: 1920, fps: 30, avcC: AVCC })).toThrow(/Dimensioni/);
    expect(() => creaMuxerMp4({ larghezza: 1080, altezza: 1920, fps: 0, avcC: AVCC })).toThrow(/Frequenza/);
  });

  it("si chiude una volta sola", () => {
    const { m } = fabbrica();
    m.finalizza();
    expect(() => m.finalizza()).toThrow(/già stato chiuso/);
    expect(() => m.aggiungiCampione({ dati: campione(9), istanteUs: 9e9, chiave: false })).toThrow(/già stato chiuso/);
  });
});
