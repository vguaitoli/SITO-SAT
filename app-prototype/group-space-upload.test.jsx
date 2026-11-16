import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const carica = vi.fn();
vi.mock('./tour-media.js', () => ({
  MEDIA_BATCH_LIMIT: 50,
  MEDIA_FILE_LIMIT: 45 * 1024 * 1024,
  loadOnlineTourMedia: async () => [],
  uploadOnlineTourMedia: (...args) => carica(...args),
  validateTourMedia: () => '',
}));
vi.mock('./TourChat.jsx', () => ({ default: () => null }));
vi.mock('./local-media.js', () => ({ readTourMedia: async () => [], saveTourMedia: async () => {} }));

const { default: GroupSpace } = await import('./GroupSpace.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let contenitore;
let radice;

beforeEach(async () => {
  carica.mockReset();
  contenitore = document.createElement('div');
  document.body.append(contenitore);
  radice = createRoot(contenitore);
  await act(async () => {
    radice.render(<GroupSpace tour={{ slug: 'granito' }} completed={false} userId="u1" uploaderName="Anna" onlineMedia initialSection="Foto e video" />);
  });
});

afterEach(() => {
  act(() => radice.unmount());
  contenitore.remove();
});

const file = (nome, tipo) => new File([new Uint8Array([1])], nome, { type: tipo });

async function scegli(files) {
  const input = contenitore.querySelector('input[type="file"]');
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}

const pulsante = (testo) => Array.from(contenitore.querySelectorAll('button')).find((b) => b.textContent.includes(testo));

describe('album: scelta dei video e caricamenti parziali', () => {
  it('con un video chiede prima conferma e permette di caricare solo le foto', async () => {
    carica.mockResolvedValue({ uploaded: [{ id: 1 }], failed: [] });
    const foto = file('a.jpg', 'image/jpeg');
    await scegli([foto, file('clip.mov', 'video/quicktime')]);
    expect(carica).not.toHaveBeenCalled();
    expect(contenitore.textContent).toContain('luogo in cui sono stati girati');

    await act(async () => { pulsante('Carica solo le foto').click(); });
    expect(carica).toHaveBeenCalledTimes(1);
    expect(carica.mock.calls[0][3]).toEqual([foto]);
    expect(contenitore.textContent).toContain('1 file aggiunto');
  });

  it('senza video carica subito', async () => {
    carica.mockResolvedValue({ uploaded: [{ id: 1 }], failed: [] });
    await scegli([file('a.jpg', 'image/jpeg')]);
    expect(carica).toHaveBeenCalledTimes(1);
  });

  it('dopo un caricamento parziale dice cosa manca e riprova solo quei file', async () => {
    const b = file('b.jpg', 'image/jpeg');
    carica.mockResolvedValueOnce({ uploaded: [{ id: 1 }], failed: [{ file: b, reason: 'rete assente' }] });
    await scegli([file('a.jpg', 'image/jpeg'), b]);
    expect(contenitore.textContent).toContain('1 file aggiunto');
    expect(contenitore.textContent).toContain('b.jpg (rete assente)');
    expect(contenitore.textContent).toContain('Gli altri sono già nell’album');

    carica.mockResolvedValueOnce({ uploaded: [{ id: 2 }], failed: [] });
    await act(async () => { pulsante('Riprova il file non caricato').click(); });
    expect(carica.mock.calls[1][3]).toEqual([b]);
    expect(pulsante('Riprova')).toBeUndefined();
  });
});
