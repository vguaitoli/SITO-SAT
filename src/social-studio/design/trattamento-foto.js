import { FOTO } from "./tokens";

/**
 * Il trattamento fotografico della Story TOUR — **calcolato**, non dichiarato.
 *
 * ## Perché esiste
 *
 * `FOTO.filtro` è una stringa CSS: `saturate(0.82) contrast(1.06)
 * brightness(0.9)`. Il browser la applica all'`<img>` dell'anteprima, e
 * html2canvas 1.4.1 **no** — non ha nessun parser per la proprietà `filter`.
 * Il risultato era una divergenza silenziosa: l'anteprima mostrava una
 * fotografia più scura e sobria, il PNG esportato una più vivida. E un video
 * disegnato su canvas avrebbe dovuto sceglierne una, o implementare la propria.
 *
 * Qui il trattamento diventa **dati**: si legge dalla stessa stringa dei token
 * (un'unica sorgente, che Post ed EVENTI continuano a usare come CSS) e si
 * applica ai pixel una volta sola, in un posto solo. Chi mostra la fotografia
 * — anteprima, PNG, fotogramma del video — riceve l'immagine **già trattata**
 * e non applica nessun filtro: non può applicarlo due volte, e non può
 * applicarlo in modi diversi.
 *
 * ## La formula
 *
 * Quella della specifica CSS Filter Effects, nell'ordine in cui compaiono nella
 * stringa: `saturate` come matrice sui tre canali, `contrast` come retta
 * attorno al grigio medio, `brightness` come moltiplicatore. Dopo ogni passo il
 * valore si riporta in 0…255. È la stessa che il browser applica quando legge
 * il CSS, e una prova nel browser lo verifica pixel per pixel.
 *
 * Modulo **puro**: nessun DOM, nessun canvas. Il lavoro sui pixel sta qui; chi
 * porta un'immagine dentro e fuori da un canvas sta in
 * `template/trattamento-foto-canvas.js`.
 */

const FUNZIONI = Object.freeze(["saturate", "contrast", "brightness"]);

/**
 * Legge una lista di funzioni di filtro CSS.
 *
 * Accetta **solo** le tre che il trattamento sa calcolare. Una funzione
 * sconosciuta solleva: ignorarla in silenzio vorrebbe dire applicare un
 * trattamento diverso da quello dichiarato nei token, che è esattamente la
 * divergenza che questo modulo esiste per impedire.
 *
 * @param {string} css  per esempio `"saturate(0.82) contrast(1.06)"`
 * @returns {Array<{funzione: string, valore: number}>}
 */
export function parsaFiltro(css) {
  const testo = String(css ?? "").trim();
  if (!testo || testo === "none") return [];
  const passi = [];
  const regola = /([a-z-]+)\(\s*([0-9]*\.?[0-9]+)\s*\)/gy;
  let resto = 0;
  let m;
  regola.lastIndex = 0;
  while (resto < testo.length) {
    // Spazi fra una funzione e la successiva.
    while (testo[resto] === " ") resto += 1;
    if (resto >= testo.length) break;
    regola.lastIndex = resto;
    m = regola.exec(testo);
    if (!m) throw new Error(`Filtro non interpretabile a «${testo.slice(resto)}».`);
    if (!FUNZIONI.includes(m[1])) {
      throw new Error(`Funzione di filtro «${m[1]}» non supportata dal trattamento fotografico.`);
    }
    passi.push(Object.freeze({ funzione: m[1], valore: Number(m[2]) }));
    resto = regola.lastIndex;
  }
  return passi;
}

/** I passi del trattamento, letti **dai token**: la sorgente è una sola. */
export const TRATTAMENTO_FOTO = Object.freeze(parsaFiltro(FOTO.filtro));

/** Rimette i passi in forma CSS: serve a dimostrare che sono quelli dei token. */
export const comeFiltroCss = (passi = TRATTAMENTO_FOTO) =>
  passi.map((p) => `${p.funzione}(${p.valore})`).join(" ");

const limita = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

/**
 * Compila i passi in tre funzioni sui canali.
 *
 * Il lavoro per pixel resta quello della specifica; qui si preparano solo i
 * coefficienti, così il ciclo sui milioni di pixel non rifà conti che non
 * cambiano.
 */
function compila(passi) {
  return passi.map(({ funzione, valore: v }) => {
    if (funzione === "saturate") {
      return {
        tipo: "matrice",
        m: [
          0.213 + 0.787 * v, 0.715 - 0.715 * v, 0.072 - 0.072 * v,
          0.213 - 0.213 * v, 0.715 + 0.285 * v, 0.072 - 0.072 * v,
          0.213 - 0.213 * v, 0.715 - 0.715 * v, 0.072 + 0.928 * v,
        ],
      };
    }
    if (funzione === "contrast") return { tipo: "retta", a: v, b: 127.5 - 127.5 * v };
    return { tipo: "retta", a: v, b: 0 }; // brightness
  });
}

/**
 * Il trattamento su un pixel.
 *
 * @returns {[number, number, number]} canali in 0…255, **non arrotondati**
 */
export function trattaPixel(r, g, b, passi = TRATTAMENTO_FOTO) {
  let R = r, G = g, B = b;
  for (const p of compila(passi)) {
    if (p.tipo === "matrice") {
      const m = p.m;
      const r1 = limita(R * m[0] + G * m[1] + B * m[2]);
      const g1 = limita(R * m[3] + G * m[4] + B * m[5]);
      const b1 = limita(R * m[6] + G * m[7] + B * m[8]);
      R = r1; G = g1; B = b1;
    } else {
      R = limita(R * p.a + p.b);
      G = limita(G * p.a + p.b);
      B = limita(B * p.a + p.b);
    }
  }
  return [R, G, B];
}

/**
 * Il trattamento su un intero buffer RGBA, **sul posto**.
 *
 * L'alfa non si tocca: il filtro CSS non lo toccava, e una fotografia non ne ha.
 * Restituisce il buffer ricevuto, per poterlo concatenare.
 *
 * @param {Uint8ClampedArray|Uint8Array} dati
 */
export function trattaRGBA(dati, passi = TRATTAMENTO_FOTO) {
  const f = compila(passi);
  const n = f.length;
  for (let i = 0; i < dati.length; i += 4) {
    let R = dati[i], G = dati[i + 1], B = dati[i + 2];
    for (let k = 0; k < n; k += 1) {
      const p = f[k];
      if (p.tipo === "matrice") {
        const m = p.m;
        const r1 = limita(R * m[0] + G * m[1] + B * m[2]);
        const g1 = limita(R * m[3] + G * m[4] + B * m[5]);
        const b1 = limita(R * m[6] + G * m[7] + B * m[8]);
        R = r1; G = g1; B = b1;
      } else {
        R = limita(R * p.a + p.b);
        G = limita(G * p.a + p.b);
        B = limita(B * p.a + p.b);
      }
    }
    dati[i] = R;
    dati[i + 1] = G;
    dati[i + 2] = B;
  }
  return dati;
}
