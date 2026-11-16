const common = ['Documenti', 'Abbigliamento', 'Acqua e alimenti', 'Orientamento e comunicazioni', 'Elettronica', 'Primo soccorso', 'Attrezzi e ricambi', 'Bagagli e pernottamento', 'Igiene personale'];

const byVehicle = {
  Maxienduro: ['Protezioni moto', 'Pneumatici e forature', 'Bagagli moto'],
  Enduro: ['Protezioni moto', 'Pneumatici e forature', 'Idratazione in marcia'],
  Quad: ['Protezioni quad', 'Pneumatici e forature', 'Fissaggio del carico'],
  SSV: ['Equipaggiamento equipaggio', 'Pneumatici e forature', 'Recupero del mezzo', 'Fissaggio del carico'],
  '4x4': ['Equipaggiamento equipaggio', 'Recupero del mezzo', 'Pneumatici e forature', 'Fissaggio del carico', 'Campeggio e cucina'],
  'E-Bike': ['Protezioni bici', 'Pneumatici e forature', 'Batteria e ricarica', 'Idratazione in marcia'],
};

export function checklistCategoryPresets(vehicleType) {
  const specific = vehicleType === 'Generica' ? Object.values(byVehicle).flat() : byVehicle[vehicleType] || [];
  return [...new Set([...common, ...specific])];
}

/** @type {Array<[string, RegExp]>} */
const itemRules = [
  ['Primo soccorso', /\b(soccorso|cerott\w*|garz\w*|disinfettante|farmac\w*|medicin\w*)\b/],
  ['Batteria e ricarica', /\b(batteria|caricatore|caricabatterie|ricarica)\b.*\b(bici|ebike|e-bike)\b/],
  ['Pneumatici e forature', /\b(pneumatic\w*|foratur\w*|camera d aria|compressore|manometro|tubeless|gomma di scorta)\b/],
  ['Recupero del mezzo', /\b(verricello|grill\w*|strop\w*|piastre di recupero)\b/],
  ['Fissaggio del carico', /\b(cinghi\w*|cricchett\w*|rete fermacarico)\b/],
  ['Orientamento e comunicazioni', /\b(gps|bussol\w*|cartin\w*|walkie talkie|radio|interfono|navigatore)\b/],
  ['Elettronica', /\b(telefono|cellulare|smartphone|power ?bank|caric\w*|batteri\w*|cav\w* usb|usb|torcia|gopro|fotocamera|auricolari)\b/],
  ['Documenti', /\b(document\w*|patent\w*|passaport\w*|libretto|assicurazione|carta d identita|tessera sanitaria)\b/],
  ['Igiene personale', /\b(spazzolino|dentifricio|sapone|shampoo|salviett\w*|crema solare|asciugamano)\b/],
  ['Campeggio e cucina', /\b(fornell\w*|pentol\w*|posat\w*|bombol\w*)\b/],
  ['Bagagli e pernottamento', /\b(tenda|sacco a pelo|materassin\w*|zain\w*|bors\w*|valigi\w*)\b/],
  ['Acqua e alimenti', /\b(acqua|borracc\w*|snack|barrett\w*|panin\w*|cibo|sali minerali)\b/],
  ['Abbigliamento', /\b(guant\w*|stival\w*|magli\w*|pantalon\w*|giacc\w*|calz\w*|scarpe|impermeabile|felpa|occhiali|casco|ginocchier\w*|paraschiena)\b/],
  ['Attrezzi e ricambi', /\b(attrezz\w*|attrezzi|ricamb\w*|chiav\w*|pinz\w*|cacciavit\w*|fascett\w*|nastro|fusibil\w*|leva|catena|lubrificante)\b/],
];

export function inferChecklistCategory(text, vehicleType) {
  const allowed = new Set(checklistCategoryPresets(vehicleType));
  const normalized = text.trim().toLocaleLowerCase('it').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ');
  const inferred = itemRules.find(([category, pattern]) => allowed.has(category) && pattern.test(normalized))?.[0] || '';
  const protection = ({ Maxienduro: 'Protezioni moto', Enduro: 'Protezioni moto', Quad: 'Protezioni quad', SSV: 'Equipaggiamento equipaggio', '4x4': 'Equipaggiamento equipaggio', 'E-Bike': 'Protezioni bici' })[vehicleType];
  const itemCategory = inferred === 'Abbigliamento' && protection && /\b(casco|ginocchier\w*|paraschiena)\b/.test(normalized) ? protection : inferred;
  return itemCategory;
}

/** Classify existing entries without changing their text, identity or progress. */
export function organizeChecklistItems(items, vehicleType) {
  let added = 0;
  let unresolved = 0;
  const next = items.map(item => {
    if (item.personal === false || item.itemCategory?.trim() || !item.text.trim()) return item;
    const itemCategory = inferChecklistCategory(item.text, vehicleType);
    if (!itemCategory) { unresolved++; return item; }
    added++;
    return { ...item, itemCategory };
  });
  return { items: next, added, unresolved };
}
