import { describe, expect, it } from 'vitest';
import { rimuoviPosizione, rimuoviPosizioneDaiByte } from './media-privacy.js';

/** Costruisce un blocco TIFF con orientamento e una directory GPS completa. */
function tiffConGps(bigEndian = false) {
  const tiff = new Uint8Array(8 + 30 + 42 + 24);
  const v = new DataView(tiff.buffer);
  const le = !bigEndian;
  tiff.set(bigEndian ? [0x4d, 0x4d, 0x00, 0x2a] : [0x49, 0x49, 0x2a, 0x00]);
  v.setUint32(4, 8, le);
  // IFD0 a 8: due voci
  v.setUint16(8, 2, le);
  v.setUint16(10, 0x0112, le); v.setUint16(12, 3, le); v.setUint32(14, 1, le); v.setUint16(18, 6, le);
  v.setUint16(22, 0x8825, le); v.setUint16(24, 4, le); v.setUint32(26, 1, le); v.setUint32(30, 38, le);
  v.setUint32(34, 0, le);
  // IFD GPS a 38: tre voci
  v.setUint16(38, 3, le);
  v.setUint16(40, 0x0000, le); v.setUint16(42, 1, le); v.setUint32(44, 4, le); tiff.set([2, 2, 0, 0], 48);
  v.setUint16(52, 0x0001, le); v.setUint16(54, 2, le); v.setUint32(56, 2, le); tiff.set([0x4e, 0], 60);
  v.setUint16(64, 0x0002, le); v.setUint16(66, 5, le); v.setUint32(68, 3, le); v.setUint32(72, 80, le);
  v.setUint32(76, 0, le);
  // Latitudine 40° 55' 12" a 80
  [[40, 1], [55, 1], [12, 1]].forEach(([n, d], i) => { v.setUint32(80 + i * 8, n, le); v.setUint32(84 + i * 8, d, le); });
  return tiff;
}

function jpeg(tiff, extra = new Uint8Array()) {
  const exif = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff]);
  const app1 = [0xff, 0xe1, ((exif.length + 2) >> 8) & 0xff, (exif.length + 2) & 0xff, ...exif];
  const immagine = [0xff, 0xda, 0x00, 0x04, 0x11, 0x22, 0x33, 0x44, 0x49, 0x49, 0x55, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...app1, ...extra, ...immagine]);
}

const ascii = (testo) => new Uint8Array(Array.from(testo, (c) => c.charCodeAt(0)));

describe('rimozione della posizione dalle foto', () => {
  for (const bigEndian of [false, true]) {
    it(`azzera la directory GPS e lascia l'orientamento (${bigEndian ? 'big' : 'little'} endian)`, () => {
      const originale = jpeg(tiffConGps(bigEndian));
      const bytes = originale.slice();
      expect(rimuoviPosizioneDaiByte(bytes)).toBe(true);
      expect(bytes.length).toBe(originale.length);

      const base = 2 + 4 + 6;
      const v = new DataView(bytes.buffer);
      const le = !bigEndian;
      expect(v.getUint16(base + 18, le)).toBe(6); // orientamento intatto
      expect(v.getUint16(base + 38, le)).toBe(0); // directory GPS vuota
      expect(bytes.subarray(base + 80, base + 104).every((b) => b === 0)).toBe(true); // latitudine cancellata
      // I dati dell'immagine non cambiano
      expect(Array.from(bytes.slice(-13))).toEqual(Array.from(originale.slice(-13)));
    });
  }

  it('cancella coordinate e luogo dall\'XMP con spazi, senza cambiare la lunghezza', () => {
    const xmp = ascii('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:Description exif:GPSLatitude="40,55.2N" exif:GPSLongitude=\'9,30E\' photoshop:City="Olbia" dc:format="image/jpeg"><exif:GPSAltitude>12/1</exif:GPSAltitude></rdf:Description></x:xmpmeta>');
    const bytes = jpeg(tiffConGps(), xmp);
    const lunghezza = bytes.length;
    rimuoviPosizioneDaiByte(bytes);
    const testo = new TextDecoder('latin1').decode(bytes);
    expect(bytes.length).toBe(lunghezza);
    expect(testo).not.toMatch(/GPS|Olbia|40,55/);
    expect(testo).toContain('dc:format="image/jpeg"');
  });

  it('non tocca un file senza metadati di posizione', () => {
    const bytes = new Uint8Array(4096).map((_, i) => (i * 37) % 256);
    const copia = bytes.slice();
    expect(rimuoviPosizioneDaiByte(bytes)).toBe(false);
    expect(bytes).toEqual(copia);
  });

  it('ignora un\'intestazione TIFF casuale nei dati compressi', () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0x49, 0x49, 0x2a, 0x00, 0x08, 0, 0, 0, 0xff, 0xff, 0x01, 0x02, 0xff, 0xd9]);
    const copia = bytes.slice();
    expect(rimuoviPosizioneDaiByte(bytes)).toBe(false);
    expect(bytes).toEqual(copia);
  });

  it('ricalcola il CRC dei blocchi PNG modificati', () => {
    const crc = (b) => { let c = 0xffffffff; for (const x of b) { c ^= x; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ 0xffffffff) >>> 0; };
    const blocco = (tipo, dati) => {
      const out = new Uint8Array(12 + dati.length);
      const v = new DataView(out.buffer);
      v.setUint32(0, dati.length); out.set(ascii(tipo), 4); out.set(dati, 8);
      v.setUint32(8 + dati.length, crc(out.subarray(4, 8 + dati.length)));
      return out;
    };
    const tiff = tiffConGps();
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...blocco('eXIf', tiff), ...blocco('IEND', new Uint8Array())]);
    expect(rimuoviPosizioneDaiByte(png)).toBe(true);
    const v = new DataView(png.buffer);
    const lunghezza = v.getUint32(8);
    expect(v.getUint32(16 + lunghezza)).toBe(crc(png.subarray(12, 16 + lunghezza)));
  });

  it('restituisce un nuovo File con lo stesso nome e tipo, e lascia passare i video', async () => {
    const foto = new File([jpeg(tiffConGps())], 'IMG_0001.jpg', { type: 'image/jpeg' });
    const pulita = await rimuoviPosizione(foto);
    expect(pulita.rimossa).toBe(true);
    expect(pulita.file.name).toBe('IMG_0001.jpg');
    expect(pulita.file.type).toBe('image/jpeg');
    expect(pulita.file.size).toBe(foto.size);

    const video = new File([new Uint8Array(16)], 'clip.mov', { type: 'video/quicktime' });
    expect(await rimuoviPosizione(video)).toEqual({ file: video, rimossa: false });
  });
});
