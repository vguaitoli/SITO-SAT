/**
 * @typedef {Object} ChecklistItem
 * @property {string} id
 * @property {string} text
 * @property {string} kind
 * @property {boolean} done
 * @property {boolean} personal
 * @property {boolean} [imported]
 * @property {string} [sourceSlug]
 * @property {string} [sourceName]
 * @property {string} [itemCategory]
 */

/** Preserve guide snapshots, imported entries and personal additions per event.
 * @param {any} event
 * @param {ChecklistItem[]} saved
 * @returns {ChecklistItem[]}
 */
export function eventChecklist(event, saved = []) {
  if (!event) return [];
  const previous = Array.isArray(saved) ? saved : [];
  const equipment = [...new Set((event.equipment || []).map(text => text.trim()).filter(Boolean))];
  const required = equipment.map(text => ({ id: `required:${text}`, text, kind: 'required', done: false, personal: false }));
  const reminders = [
    ['documents', 'Documenti personali e del mezzo'],
    ['water', 'Acqua e borraccia'],
    ['charge', 'Telefono e caricabatterie'],
  ].map(([id, text]) => ({ id, text, kind: 'reminder', done: false, personal: false }));
  const base = [...required, ...reminders].map(item => ({ ...item, done: previous.find(old => old.id === item.id)?.done === true }));
  const ids = new Set(base.map(item => item.id));
  return base.concat(previous.filter(item => !ids.has(item.id) && !(item.imported && !item.personal) && (item.personal || item.imported || item.kind === 'required' || item.kind === 'saved-guide')).map(item => ({ ...item, kind: item.personal ? 'personal' : 'saved-guide' })));
}

export function checklistOrigin(item) {
  if (item.personal) return 'Personale';
  if (item.kind === 'reminder') return 'Promemoria';
  return 'Guida';
}

/** Copy only personal additions. Guide requirements and reminders belong to their tour. */
export function reuseChecklist(source, sourceSaved, target, targetSaved, selectedIds = null) {
  const result = eventChecklist(target, targetSaved);
  const texts = new Set(result.map(item => item.text.trim().toLocaleLowerCase('it')));
  let added = 0;
  for (const item of eventChecklist(source, sourceSaved).filter(entry => entry.personal === true && (!selectedIds || selectedIds.includes(entry.id)))) {
    const text = item.text.trim().toLocaleLowerCase('it');
    if (texts.has(text)) continue;
    texts.add(text);
    result.push({ ...item, id: `copied:${source.slug}:${item.id}`, done: false, imported: true, kind: 'personal', sourceSlug: item.sourceSlug || source.slug, sourceName: item.sourceName || source.name.split(' – ')[0] });
    added++;
  }
  return { items: result, added };
}

/** The old generic list belongs only to its previously selected event. */
export function legacyPreparation(storage, eventSlugs) {
  try {
    const slug = JSON.parse(storage.getItem('sta-prototype:booked') || 'null');
    const list = JSON.parse(storage.getItem('sta-prototype:checklist') || 'null');
    return eventSlugs.includes(slug) && Array.isArray(list) ? { [slug]: list } : {};
  } catch { return {}; }
}

/** Merge a personal template into a tour, preserving guide requirements and existing checks. */
export function mergePersonalChecklist(template, target, targetSaved) {
  const items = eventChecklist(target, targetSaved);
  const texts = new Set(items.map(item => item.text.trim().toLocaleLowerCase('it')));
  let added = 0;
  for (const entry of template.items || []) {
    const text = entry.text.trim();
    const normalized = text.toLocaleLowerCase('it');
    if (!text || texts.has(normalized)) continue;
    texts.add(normalized);
    items.push({ id: 'template:' + template.id + ':' + entry.id, text, kind: 'personal', personal: true, done: false, imported: true, sourceSlug: template.id, sourceName: template.name, itemCategory: entry.itemCategory?.trim() || '' });
    added++;
  }
  return { items, added };
}


/** @template {{ itemCategory?: string }} T
 * @param {T[]} items
 */
export function groupChecklistItems(items) {
  const groups = new Map();
  for (const item of items) {
    const name = item.itemCategory?.trim() || '';
    const key = name.toLocaleLowerCase('it');
    if (!groups.has(key)) groups.set(key, { key, name, items: [] });
    groups.get(key).items.push(item);
  }
  return [...groups.values()].sort((a, b) => Number(!a.name) - Number(!b.name));
}
