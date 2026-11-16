import { describe, expect, it } from 'vitest';
import { uploadOnlineTourMedia } from './tour-media.js';

/** Client Supabase finto: registra i caricamenti e fallisce sui file indicati. */
function finto({ falliscono = [] } = {}) {
  const caricati = [];
  const rimossi = [];
  return {
    caricati, rimossi,
    storage: { from: () => ({
      upload: async (percorso, file) => falliscono.includes(file.name) ? { error: new Error('rete assente') } : (caricati.push({ percorso, file }), { error: null }),
      remove: async (percorsi) => { rimossi.push(...percorsi); return { error: null }; },
    }) },
    from: () => ({ insert: (riga) => ({ select: () => ({ single: async () => ({ data: riga, error: null }) }) }) }),
  };
}

const file = (nome, tipo = 'image/jpeg') => new File([new Uint8Array([1, 2, 3])], nome, { type: tipo });

describe('caricamento nell\'album condiviso', () => {
  it('prosegue dopo un errore e dice quali file non sono passati', async () => {
    const client = finto({ falliscono: ['b.jpg'] });
    const { uploaded, failed } = await uploadOnlineTourMedia('granito', 'u1', 'Anna', [file('a.jpg'), file('b.jpg'), file('c.jpg')], { client });
    expect(uploaded.map((riga) => riga.original_name)).toEqual(['a.jpg', 'c.jpg']);
    expect(failed).toHaveLength(1);
    expect(failed[0].file.name).toBe('b.jpg');
    expect(failed[0].reason).toBe('rete assente');
  });

  it('carica la versione senza posizione e scarta la foto che non si riesce a pulire', async () => {
    const client = finto();
    const pulita = file('a.jpg');
    const prepare = async (originale) => {
      if (originale.name === 'rotta.jpg') throw new Error('struttura non valida');
      return { file: originale.name === 'a.jpg' ? pulita : originale, rimossa: true };
    };
    const { uploaded, failed } = await uploadOnlineTourMedia('granito', 'u1', '', [file('a.jpg'), file('rotta.jpg')], { client, prepare });
    expect(client.caricati.map((voce) => voce.file)).toEqual([pulita]);
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0].uploader_name).toBe('Partecipante STA');
    expect(failed.map((voce) => voce.file.name)).toEqual(['rotta.jpg']);
    expect(failed[0].reason).toMatch(/posizione/);
  });
});
