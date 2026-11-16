/**
 * Rimozione della posizione dalle foto prima del caricamento nell'album condiviso.
 *
 * Le foto da telefono portano spesso le coordinate di scatto nei metadati EXIF
 * (e talvolta nell'XMP). L'album è visibile a tutto il gruppo: chi scarica una
 * foto potrebbe ricavare, per esempio, dove abita chi l'ha scattata.
 *
 * Perché non si ricodifica l'immagine: ricodificare su telefono rallenta i
 * caricamenti multipli, riduce la qualità dell'originale scaricabile, fallisce
 * con i formati che il browser non sa decodificare (HEIC su Android) e perde
 * l'orientamento delle foto verticali. Qui invece si modificano solo i byte dei
 * metadati di posizione, lasciando identico tutto il resto del file. La
 * lunghezza non cambia, quindi non occorre ricostruire il contenitore: il
 * metodo vale per JPEG, HEIC, WebP e PNG (per il PNG si ricalcola il CRC dei
 * blocchi toccati).
 *
 * Cosa si cancella:
 * - la directory GPS dell'EXIF: le voci e i valori vengono azzerati, e la
 *   directory resta vuota ma valida;
 * - nell'XMP, gli attributi e gli elementi con coordinate o luogo (exif:GPS*,
 *   città, regione, paese, località), sostituiti da spazi.
 *
 * Una struttura viene toccata solo se supera controlli rigorosi, per non
 * scambiare per metadati un frammento casuale dei dati compressi.
 */

const TIPO_BYTE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const TAG_GPS_IFD = 0x8825;
const MAX_VOCI_IFD = 512;
const MAX_VOCI_GPS = 64;
const ULTIMO_TAG_GPS = 0x1f;

function lettore(bytes, base, bigEndian) {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    u16: (offset) => vista.getUint16(base + offset, !bigEndian),
    u32: (offset) => vista.getUint32(base + offset, !bigEndian),
    dentro: (offset, lunghezza) => offset >= 0 && base + offset + lunghezza <= bytes.length,
  };
}

/** Offset delle intestazioni TIFF plausibili ("II*\0" o "MM\0*"). */
function intestazioniTiff(bytes) {
  const trovate = [];
  for (let i = 0; i + 8 <= bytes.length; i += 1) {
    const b0 = bytes[i];
    if (b0 !== 0x49 && b0 !== 0x4d) continue;
    const little = b0 === 0x49 && bytes[i + 1] === 0x49 && bytes[i + 2] === 0x2a && bytes[i + 3] === 0x00;
    const big = b0 === 0x4d && bytes[i + 1] === 0x4d && bytes[i + 2] === 0x00 && bytes[i + 3] === 0x2a;
    if (little || big) trovate.push({ base: i, bigEndian: big });
  }
  return trovate;
}

/** Legge le voci di una IFD, o null se la struttura non è credibile. */
function leggiIfd(r, offset, massimoVoci) {
  if (offset < 8 || !r.dentro(offset, 2)) return null;
  const numero = r.u16(offset);
  if (numero < 1 || numero > massimoVoci || !r.dentro(offset, 2 + numero * 12 + 4)) return null;
  const voci = [];
  for (let i = 0; i < numero; i += 1) {
    const posizione = offset + 2 + i * 12;
    const tipo = r.u16(posizione + 2);
    if (!TIPO_BYTE[tipo]) return null;
    voci.push({ posizione, tag: r.u16(posizione), tipo, conteggio: r.u32(posizione + 4) });
  }
  return { offset, numero, voci };
}

/**
 * Azzera la directory GPS di un blocco TIFF.
 * @returns {Array<[number, number]>} intervalli di byte modificati (assoluti)
 */
function azzeraGps(bytes, { base, bigEndian }) {
  const r = lettore(bytes, base, bigEndian);
  const ifd0 = leggiIfd(r, r.dentro(4, 4) ? r.u32(4) : -1, MAX_VOCI_IFD);
  if (!ifd0) return [];
  const puntatore = ifd0.voci.find((voce) => voce.tag === TAG_GPS_IFD && (voce.tipo === 4 || voce.tipo === 13) && voce.conteggio === 1);
  if (!puntatore) return [];
  const gps = leggiIfd(r, r.u32(puntatore.posizione + 8), MAX_VOCI_GPS);
  if (!gps || gps.voci.some((voce) => voce.tag > ULTIMO_TAG_GPS)) return [];

  const intervalli = [];
  for (const voce of gps.voci) {
    const lunghezza = TIPO_BYTE[voce.tipo] * voce.conteggio;
    if (lunghezza <= 4) continue; // il valore sta dentro la voce, azzerata sotto
    const valore = r.u32(voce.posizione + 8);
    if (r.dentro(valore, lunghezza)) intervalli.push([base + valore, base + valore + lunghezza]);
  }
  // La directory diventa vuota ma valida: zero voci, nessuna directory successiva.
  intervalli.push([base + gps.offset, base + gps.offset + 2 + gps.numero * 12 + 4]);
  for (const [inizio, fine] of intervalli) bytes.fill(0, inizio, fine);
  return intervalli;
}

const XMP_INIZIO = '<x:xmpmeta';
const XMP_FINE = '</x:xmpmeta>';
const PROPRIETA_LUOGO = '(?:exif:GPS\\w*|photoshop:(?:City|State|Country)|Iptc4xmpCore:(?:Location|CountryCode)|Iptc4xmpExt:LocationShown|Iptc4xmpExt:LocationCreated)';
const ATTRIBUTO_LUOGO = new RegExp(`\\s${PROPRIETA_LUOGO}\\s*=\\s*("[^"]*"|'[^']*')`, 'g');
const ELEMENTO_LUOGO = new RegExp(`<(${PROPRIETA_LUOGO})(?:\\s[^>]*)?>[\\s\\S]*?</\\1>|<${PROPRIETA_LUOGO}(?:\\s[^>]*)?/>`, 'g');

function cerca(bytes, testo, da = 0) {
  const ago = Array.from(testo, (c) => c.charCodeAt(0));
  outer: for (let i = da; i + ago.length <= bytes.length; i += 1) {
    for (let j = 0; j < ago.length; j += 1) if (bytes[i + j] !== ago[j]) continue outer;
    return i;
  }
  return -1;
}

/** Sostituisce con spazi le proprietà di luogo nei pacchetti XMP. */
function svuotaXmp(bytes) {
  const intervalli = [];
  let da = 0;
  for (;;) {
    const inizio = cerca(bytes, XMP_INIZIO, da);
    if (inizio < 0) break;
    const chiusura = cerca(bytes, XMP_FINE, inizio);
    if (chiusura < 0) break;
    const fine = chiusura + XMP_FINE.length;
    // latin1 conserva la corrispondenza 1:1 fra caratteri e byte, anche con UTF-8.
    const testo = new TextDecoder('latin1').decode(bytes.subarray(inizio, fine));
    for (const regola of [ELEMENTO_LUOGO, ATTRIBUTO_LUOGO]) {
      for (const trovato of testo.matchAll(regola)) {
        const a = inizio + trovato.index;
        const b = a + trovato[0].length;
        if (bytes.subarray(a, b).every((byte) => byte === 0x20)) continue;
        bytes.fill(0x20, a, b);
        intervalli.push([a, b]);
      }
    }
    da = fine;
  }
  return intervalli;
}

let tabellaCrc;
function crc32(bytes) {
  if (!tabellaCrc) {
    tabellaCrc = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabellaCrc[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = tabellaCrc[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Ricalcola il CRC dei blocchi PNG che contengono byte modificati. */
function correggiCrcPng(bytes, intervalli) {
  if (!FIRMA_PNG.every((byte, i) => bytes[i] === byte)) return;
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let posizione = 8; posizione + 12 <= bytes.length;) {
    const lunghezza = vista.getUint32(posizione);
    const dati = posizione + 8;
    const fine = dati + lunghezza;
    if (fine + 4 > bytes.length) return;
    if (intervalli.some(([a, b]) => a < fine && b > dati)) {
      vista.setUint32(fine, crc32(bytes.subarray(posizione + 4, fine)));
    }
    posizione = fine + 4;
  }
}

/**
 * Toglie i dati di posizione da un buffer d'immagine, modificandolo sul posto.
 * @returns {boolean} vero se qualcosa è stato rimosso
 */
export function rimuoviPosizioneDaiByte(bytes) {
  const intervalli = [];
  for (const tiff of intestazioniTiff(bytes)) intervalli.push(...azzeraGps(bytes, tiff));
  intervalli.push(...svuotaXmp(bytes));
  if (intervalli.length) correggiCrcPng(bytes, intervalli);
  return intervalli.length > 0;
}

/**
 * Restituisce una copia del file senza posizione. Video e altri tipi passano
 * invariati: per i video l'app avvisa l'utente prima del caricamento.
 *
 * @param {File} file
 * @returns {Promise<{ file: File, rimossa: boolean }>}
 */
export async function rimuoviPosizione(file) {
  if (!file.type.startsWith('image/')) return { file, rimossa: false };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const rimossa = rimuoviPosizioneDaiByte(bytes);
  if (!rimossa) return { file, rimossa };
  return { file: new File([bytes], file.name, { type: file.type, lastModified: file.lastModified }), rimossa };
}
