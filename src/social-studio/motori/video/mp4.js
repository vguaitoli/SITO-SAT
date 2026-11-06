/**
 * Un muxer MP4 per **un solo flusso H.264**, senza dipendenze.
 *
 * ## Perché scritto qui
 *
 * La Story video ha bisogno di una cosa sola: mettere in un contenitore MP4 i
 * campioni che `VideoEncoder` produce. La libreria che la prova di 6.3P aveva
 * usato, `mp4-muxer`, è dichiarata **deprecata e non più mantenuta** dal suo
 * autore, che rimanda a Mediabunny (MPL-2.0): una libreria generale di lettura e
 * scrittura di molti formati, molto più grande di ciò che serve. Per un flusso
 * H.264 già codificato il formato è piccolo e ben definito, e scriverlo qui
 * evita di aggiungere al progetto una dipendenza — non necessaria — mantenuta
 * male o sproporzionata.
 *
 * ## Che cosa scrive
 *
 *     ftyp   isom · avc1 · mp41
 *     moov   mvhd · trak(tkhd · mdia(mdhd · hdlr · minf(vmhd · dinf · stbl)))
 *     mdat   i campioni, nell'ordine di decodifica
 *
 * `moov` sta **prima** di `mdat` («avvio rapido»): un lettore può cominciare a
 * riprodurre senza aver scaricato tutto, ed è la forma che Instagram e i browser
 * si aspettano da un file che si carica.
 *
 * ## Che cosa NON fa, e lo dichiara
 *
 * - **Niente riordino dei fotogrammi.** Chi codifica con B-frame produce
 *   timestamp di presentazione fuori ordine, e servirebbe un `ctts`. Qui i
 *   timestamp devono crescere strettamente: altrimenti si solleva, invece di
 *   scrivere un file che sembra giusto e scorre male. La codifica del progetto
 *   chiede `latencyMode: "quality"` senza B-frame, e il file prodotto si
 *   verifica comunque dal contenitore.
 * - **Niente audio**, per requisito.
 * - **Nessuna data.** `creation_time` e `modification_time` valgono 0: lo stesso
 *   ingresso produce gli stessi byte, e un export non deve portarsi dietro
 *   l'ora della macchina che l'ha fatto.
 *
 * Modulo **puro**: bytes in, bytes fuori. Si prova senza browser.
 */

export const TIMESCALE = 90000;
const FOTOGRAMMI_PER_BLOCCO = 30;

const u8 = (...v) => Uint8Array.from(v);
const u16 = (n) => u8((n >>> 8) & 255, n & 255);
const u32 = (n) => u8((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
const testo = (s) => u8(...[...s].map((c) => c.charCodeAt(0)));
const zeri = (n) => new Uint8Array(n);

function concatena(parti) {
  const totale = parti.reduce((n, p) => n + p.length, 0);
  const fuori = new Uint8Array(totale);
  let o = 0;
  for (const p of parti) {
    fuori.set(p, o);
    o += p.length;
  }
  return fuori;
}

/** Un box: dimensione, tipo, contenuto. */
const box = (tipo, ...contenuto) => {
  const corpo = concatena(contenuto);
  return concatena([u32(8 + corpo.length), testo(tipo), corpo]);
};

/** Un «full box»: versione e flag davanti al contenuto. */
const boxCompleto = (tipo, versione, flag, ...contenuto) =>
  box(tipo, u8(versione, (flag >>> 16) & 255, (flag >>> 8) & 255, flag & 255), ...contenuto);

/** Matrice identità, come la vogliono mvhd e tkhd. */
const MATRICE = concatena([
  u32(0x00010000), u32(0), u32(0),
  u32(0), u32(0x00010000), u32(0),
  u32(0), u32(0), u32(0x40000000),
]);

/**
 * @param {object} opzioni
 * @param {number} opzioni.larghezza
 * @param {number} opzioni.altezza
 * @param {number} opzioni.fps  fotogrammi al secondo, per la durata dell'ultimo campione
 * @param {Uint8Array} opzioni.avcC  il record `AVCDecoderConfigurationRecord`
 *   (`decoderConfig.description` del primo chunk): SPS, PPS, profilo e livello
 * @param {{primarie: number, trasferimento: number, matrice: number, pienaGamma: boolean}} [opzioni.colore]
 *   Come l'encoder ha dichiarato i colori; predefinito BT.709 a gamma limitata,
 *   quello con cui `VideoEncoder` codifica un canvas.
 */
export function creaMuxerMp4({
  larghezza,
  altezza,
  fps,
  avcC,
  colore = { primarie: 1, trasferimento: 1, matrice: 1, pienaGamma: false },
}) {
  if (!(Number.isInteger(larghezza) && larghezza > 0 && Number.isInteger(altezza) && altezza > 0)) {
    throw new Error("Dimensioni non valide per il file MP4.");
  }
  if (!(fps > 0)) throw new Error("Frequenza di fotogrammi non valida.");
  if (!(avcC instanceof Uint8Array) || avcC.length < 7 || avcC[0] !== 1) {
    throw new Error("Configurazione H.264 (avcC) mancante o non valida.");
  }

  /** @type {Array<{dati: Uint8Array, dts: number, chiave: boolean}>} */
  const campioni = [];
  let ultimoIstante = -Infinity;
  let finalizzato = false;

  return {
    /**
     * @param {{dati: Uint8Array, istanteUs: number, chiave: boolean}} c
     *   `istanteUs` è il timestamp in microsecondi, quello del `VideoFrame`.
     */
    aggiungiCampione({ dati, istanteUs, chiave }) {
      if (finalizzato) throw new Error("Il file è già stato chiuso.");
      if (!(dati instanceof Uint8Array) || dati.length === 0) throw new Error("Campione vuoto.");
      if (!(istanteUs > ultimoIstante)) {
        throw new Error(
          "Timestamp non crescenti: la codifica ha riordinato i fotogrammi (B-frame) e questo contenitore non li supporta.",
        );
      }
      ultimoIstante = istanteUs;
      campioni.push({ dati, dts: Math.round((istanteUs * TIMESCALE) / 1e6), chiave: Boolean(chiave) });
    },

    get quanti() {
      return campioni.length;
    },

    /** Chiude il file e restituisce i byte. Si può chiamare una volta sola. */
    finalizza() {
      if (finalizzato) throw new Error("Il file è già stato chiuso.");
      if (campioni.length === 0) throw new Error("Nessun fotogramma da scrivere.");
      if (!campioni[0].chiave) throw new Error("Il primo campione non è un fotogramma chiave.");
      finalizzato = true;

      // Durate in unità del timescale: la differenza dei tempi; l'ultimo dura quanto un passo.
      const passoNominale = Math.round(TIMESCALE / fps);
      const durate = campioni.map((c, i) => (i + 1 < campioni.length ? campioni[i + 1].dts - c.dts : passoNominale));
      if (durate.some((d) => d <= 0)) throw new Error("Durata di campione non positiva.");
      const durataTotale = durate.reduce((a, b) => a + b, 0);

      const ftyp = box("ftyp", testo("isom"), u32(512), testo("isom"), testo("avc1"), testo("mp41"));
      const dimensioniMdat = campioni.reduce((n, c) => n + c.dati.length, 0);
      if (dimensioniMdat + 8 > 0xffffffff) throw new Error("File troppo grande per un mdat a 32 bit.");

      // Prima con offset provvisori per misurare `moov`; poi con quelli veri.
      const costruisciMoov = (primoOffset) =>
        moov({ larghezza, altezza, avcC, colore, campioni, durate, durataTotale, primoOffset });
      const lunghezzaMoov = costruisciMoov(0).length;
      const primoOffset = ftyp.length + lunghezzaMoov + 8;
      if (primoOffset + dimensioniMdat > 0xffffffff) throw new Error("File troppo grande per offset a 32 bit.");

      return concatena([
        ftyp,
        costruisciMoov(primoOffset),
        concatena([u32(8 + dimensioniMdat), testo("mdat")]),
        ...campioni.map((c) => c.dati),
      ]);
    },
  };
}

function moov({ larghezza, altezza, avcC, colore, campioni, durate, durataTotale, primoOffset }) {
  const mvhd = boxCompleto(
    "mvhd", 0, 0,
    u32(0), u32(0), // creazione e modifica: 0, per avere byte riproducibili
    u32(TIMESCALE), u32(durataTotale),
    u32(0x00010000), u16(0x0100), zeri(10), // velocità 1.0, volume pieno (nessun audio), riservati
    MATRICE,
    zeri(24), // pre_defined
    u32(2), // prossimo track id
  );

  const tkhd = boxCompleto(
    "tkhd", 0, 0x000003, // traccia abilitata e nel filmato
    u32(0), u32(0), u32(1), u32(0), u32(durataTotale),
    zeri(8), u16(0), u16(0), u16(0), u16(0), // layer, gruppo alternativo, volume, riservato
    MATRICE,
    u32(larghezza * 65536), u32(altezza * 65536),
  );

  const mdhd = boxCompleto("mdhd", 0, 0, u32(0), u32(0), u32(TIMESCALE), u32(durataTotale), u16(0x55c4), u16(0));
  const hdlr = boxCompleto("hdlr", 0, 0, u32(0), testo("vide"), zeri(12), testo("Story video TOUR"), u8(0));

  const vmhd = boxCompleto("vmhd", 0, 1, zeri(8));
  const dinf = box("dinf", boxCompleto("dref", 0, 0, u32(1), boxCompleto("url ", 0, 1)));

  // Il campione visivo: avc1 con la configurazione H.264 e, se c'è, il colore.
  const nclx = box(
    "colr", testo("nclx"),
    u16(colore.primarie), u16(colore.trasferimento), u16(colore.matrice),
    u8(colore.pienaGamma ? 0x80 : 0),
  );
  const avc1 = box(
    "avc1",
    zeri(6), u16(1), // riservati, indice del riferimento ai dati
    u16(0), u16(0), zeri(12), // pre_defined, riservato, pre_defined
    u16(larghezza), u16(altezza),
    u32(0x00480000), u32(0x00480000), // 72 dpi
    u32(0), u16(1), // riservato, un fotogramma per campione
    zeri(32), // nome del compressore
    u16(0x0018), u16(0xffff), // profondità, pre_defined
    box("avcC", avcC),
    nclx,
  );
  const stsd = boxCompleto("stsd", 0, 0, u32(1), avc1);

  // stts: una voce per ogni gruppo di campioni con la stessa durata.
  const voci = [];
  for (const d of durate) {
    const ultima = voci[voci.length - 1];
    if (ultima && ultima[1] === d) ultima[0] += 1;
    else voci.push([1, d]);
  }
  const stts = boxCompleto("stts", 0, 0, u32(voci.length), ...voci.map(([n, d]) => concatena([u32(n), u32(d)])));

  const chiavi = campioni.map((c, i) => (c.chiave ? i + 1 : 0)).filter(Boolean);
  const stss = boxCompleto("stss", 0, 0, u32(chiavi.length), ...chiavi.map(u32));

  // Campioni raggruppati in blocchi da ~1 s: `stsc` dice quanti, `stco` dove.
  const blocchi = [];
  for (let i = 0; i < campioni.length; i += FOTOGRAMMI_PER_BLOCCO) {
    blocchi.push(campioni.slice(i, i + FOTOGRAMMI_PER_BLOCCO));
  }
  const righeStsc = [];
  blocchi.forEach((b, i) => {
    const ultima = righeStsc[righeStsc.length - 1];
    if (!ultima || ultima[1] !== b.length) righeStsc.push([i + 1, b.length]);
  });
  const stsc = boxCompleto("stsc", 0, 0, u32(righeStsc.length), ...righeStsc.map(([primo, n]) => concatena([u32(primo), u32(n), u32(1)])));

  const stsz = boxCompleto("stsz", 0, 0, u32(0), u32(campioni.length), ...campioni.map((c) => u32(c.dati.length)));

  let offset = primoOffset;
  const offsetBlocchi = blocchi.map((b) => {
    const qui = offset;
    offset += b.reduce((n, c) => n + c.dati.length, 0);
    return qui;
  });
  const stco = boxCompleto("stco", 0, 0, u32(offsetBlocchi.length), ...offsetBlocchi.map(u32));

  const stbl = box("stbl", stsd, stts, stss, stsc, stsz, stco);
  const minf = box("minf", vmhd, dinf, stbl);
  const mdia = box("mdia", mdhd, hdlr, minf);
  return box("moov", mvhd, box("trak", tkhd, mdia));
}
