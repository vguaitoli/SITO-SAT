/**
 * Eventi che appartengono a più di una categoria.
 *
 * Il campo `type` di TinaCMS ne ammette uno solo e cambiarne lo schema blocca
 * le build finché Tina Cloud non reindicizza il branch (stessa ragione di
 * src/data/hero-images.js). Il tipo principale resta in `type`; qui si
 * elencano gli altri, per slug. Compaiono nell'etichetta della scheda e della
 * pagina, e fanno rientrare l'evento anche nella pagina dell'altra categoria.
 */
export const TIPI_AGGIUNTIVI = {
  "georgia-caucasus-raid-2027": ["4x4"],
};

export function tipiEvento(item) {
  return [item?.type, ...(TIPI_AGGIUNTIVI[item?.slug] || [])].filter(Boolean);
}

export function etichettaTipo(item) {
  return tipiEvento(item).join(" · ");
}
