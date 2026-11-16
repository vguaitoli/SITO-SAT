import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, List, Plus, X } from 'lucide-react';
import VehicleIcon from './VehicleIcon.jsx';
import { checklistCategoryPresets, organizeChecklistItems } from './checklist-categories.js';
import { eventChecklist, checklistOrigin, groupChecklistItems } from './preparation.js';

const vehicleCategories = ['Generica', 'Maxienduro', 'Enduro', 'Quad', 'SSV', '4x4', 'E-Bike'];

export function keepChecklistEntryVisible(input) {
  if (!input) return;
  input.focus({ preventScroll: true });
  requestAnimationFrame(() => {
    if (input.isConnected && document.activeElement === input) input.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

export function ItemCategoryField({ value, onChange, items, vehicleType = 'Generica', label = 'Gruppo di oggetti' }) {
  const id = useId();
  const [creating, setCreating] = useState(false);
  const presets = checklistCategoryPresets(vehicleType);
  const presetKeys = new Set(presets.map(name => name.toLocaleLowerCase('it')));
  const personal = groupChecklistItems(items).filter(group => group.name && !presetKeys.has(group.key));
  const categories = [...presets.map(name => ({ name, key: name.toLocaleLowerCase('it') })), ...personal];
  const existing = categories.find(group => group.key === value.trim().toLocaleLowerCase('it'));
  const custom = creating || (!!value && !existing);
  const createOption = '__sta_create_group__';
  return <div className="checklist-category-field">
    <label htmlFor={id}>{label}</label>
    <select id={id} value={custom ? createOption : existing?.name || ''} onChange={event => {
      const next = event.target.value;
      setCreating(next === createOption);
      onChange(next === createOption ? '' : next);
    }}>
      <option value="">Nessun gruppo</option>
      <optgroup label={vehicleType === 'Generica' ? 'Tutte le categorie preimpostate' : 'Categorie per ' + vehicleType}>{presets.map(name => <option key={name} value={name}>{name}</option>)}</optgroup>
      {personal.length > 0 && <optgroup label="I tuoi gruppi">{personal.map(group => <option key={group.key} value={group.name}>{group.name}</option>)}</optgroup>}
      <option value={createOption}>+ Crea un gruppo</option>
    </select>
    {custom && <label className="checklist-new-group">Nome del gruppo<input maxLength={40} value={value} placeholder="Es. Attrezzi" onChange={event => onChange(event.target.value)} /></label>}
  </div>;
}

export function ChecklistEntryPanel({ children, items, vehicleType, onOrganize }) {
  const [feedback, setFeedback] = useState('');
  const hasCategories = items.some(item => item.personal !== false && item.itemCategory?.trim());
  const canOrganize = items.some(item => item.personal !== false && item.text.trim() && !item.itemCategory?.trim());
  return <section className="sta-info-section checklist-add-panel">
    <h3 className="sta-section-title"><Plus size={17} aria-hidden="true" />Aggiungi un oggetto</h3>
    {children}
    <div className="checklist-organize-actions"><div className="checklist-organize-buttons">
      <button type="button" className="secondary sta-action-secondary" disabled={!canOrganize} onClick={() => {
        const result = organizeChecklistItems(items, vehicleType);
        if (result.added) onOrganize(result.items);
        setFeedback(result.added
          ? `${result.added} ${result.added === 1 ? 'voce raggruppata' : 'voci raggruppate'}.${result.unresolved ? ` Da classificare: ${result.unresolved}.` : ''}`
          : 'Non ho riconosciuto le voci rimaste. Puoi scegliere il gruppo a mano.');
      }}>Dividi per categoria</button>
      {hasCategories && <button type="button" className="sta-action-quiet" onClick={() => {
        onOrganize(items.map(item => item.personal !== false && item.itemCategory ? { ...item, itemCategory: '' } : item));
        setFeedback('Categorie rimosse. Voci e spunte conservate.');
      }}>Rimuovi categorie</button>}
      </div>
      {feedback && <p className="micro" role="status">{feedback}</p>}
    </div>
  </section>;
}

export function ChecklistPicker({ lists, events, saved, target, onChoose, onBack, onCreate }) {
  const [previewKey, setPreviewKey] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const sources = [
    ...lists.filter(list => list.items.length).map(list => ({ key: 'personal:' + list.id, kind: 'personal', id: list.id, name: list.name, category: list.category, items: list.items, subtitle: 'Lista personale' })),
    ...events.filter(event => event.slug !== target.slug).map(event => ({ key: 'tour:' + event.slug, kind: 'tour', id: event.slug, name: event.name.split(' – ')[0], category: event.type, items: eventChecklist(event, saved[event.slug]).filter(item => item.personal), subtitle: 'Dal viaggio · ' + event.period })).filter(source => source.items.length),
  ].sort((a, b) => Number(b.category === target.type) - Number(a.category === target.type));
  const preview = sources.find(source => source.key === previewKey);
  const targetTexts = new Set(eventChecklist(target, saved[target.slug]).map(item => item.text.trim().toLocaleLowerCase('it')));
  const available = preview?.items.filter(item => item.text.trim() && !targetTexts.has(item.text.trim().toLocaleLowerCase('it'))) || [];
  const selected = available.filter(item => selectedIds.includes(item.id));
  const newCount = selected.length;
  useEffect(() => {
    function back(event) { if (previewKey) { event.preventDefault(); setPreviewKey(''); } }
    window.addEventListener('sta-panel-back', back);
    return () => window.removeEventListener('sta-panel-back', back);
  }, [previewKey]);
  if (preview) return <>
    <button className="back" onClick={() => setPreviewKey('')}><ArrowLeft size={18} />Scegli un’altra lista</button>
    <div className="page-heading"><span className="personal-list-category">{preview.category}</span><h1>{preview.name}</h1><p>Controlla le voci prima di aggiungerle a {target.name.split(' – ')[0]}.</p></div>
    <section className="sta-info-section checklist-import">
      <h2 className="sta-section-title">Scegli cosa portare</h2>
      {available.length > 0 && <div className="checklist-import-actions"><button className="secondary" onClick={() => setSelectedIds(available.map(item => item.id))}>Seleziona tutte</button><button className="secondary" disabled={!newCount} onClick={() => setSelectedIds([])}>Deseleziona tutte</button></div>}
      {groupChecklistItems(preview.items).map(group => <div key={group.key}>{(group.name || preview.items.some(item => item.itemCategory?.trim())) && <h3 className="checklist-item-category">{group.name || 'Senza categoria'}</h3>}<ul className="checklist-preview-items">{group.items.map(item => {
        const duplicate = targetTexts.has(item.text.trim().toLocaleLowerCase('it'));
        return <li key={item.id}><label><input type="checkbox" checked={!duplicate && selectedIds.includes(item.id)} disabled={duplicate || !item.text.trim()} onChange={event => setSelectedIds(event.target.checked ? [...selectedIds, item.id] : selectedIds.filter(id => id !== item.id))} /><span>{item.text}</span>{duplicate && <small>Già nel tour</small>}</label></li>;
      })}</ul></div>)}
    </section>
    <p className="checklist-hint">Le voci selezionate arrivano da spuntare. La dotazione della guida e la lista originale restano com’erano.</p>
    <button className="primary wide" disabled={!newCount} onClick={() => onChoose({ kind: preview.kind, id: preview.id, itemIds: selected.map(item => item.id) })}>{newCount ? 'Aggiungi al tour · ' + newCount + (newCount === 1 ? ' voce' : ' voci') : available.length ? 'Seleziona le voci da aggiungere' : 'Tutte le voci sono già presenti'}</button>
    <button className="preview-cancel" onClick={onBack}>Torna alla preparazione</button>
  </>;
  return <>
    <button className="back" onClick={onBack}><ArrowLeft size={18} />Preparazione</button>
    <div className="page-heading"><h1>Usa una mia checklist</h1><p>Scegli una lista personale o le tue aggiunte di un viaggio precedente. Puoi vedere il contenuto prima di usarla.</p></div>
    <p className="checklist-hint">Le liste per {target.type} compaiono per prime. Puoi usare anche quelle pensate per altri mezzi.</p>
    {!sources.length ? <div className="paper empty"><List size={30} /><h2>Crea la tua prima checklist</h2><p>Non serve aver già prenotato un tour: prepara una lista dal profilo e riutilizzala quando parti.</p><button className="primary" onClick={onCreate}>Crea una checklist</button></div> :
      <div className="reuse-source-list">{sources.map(source => <button key={source.key} onClick={() => { setSelectedIds([]); setPreviewKey(source.key); }}>{source.category === 'Generica' ? <List size={24} /> : <VehicleIcon type={source.category} size={45} />}<span><strong>{source.name}</strong><small>{source.category} · {source.items.length} voci · {source.subtitle}</small></span><ChevronRight size={18} /></button>)}</div>}
  </>;
}

export default function ChecklistLibrary({ lists, onSaveList, onRemoveList, events, saved, onChange, onBack }) {
  const [draft, setDraft] = useState(null);
  const [newItem, setNewItem] = useState('');
  const entryInput = useRef(null);
  const [newCategory, setNewCategory] = useState('');
  const [feedback, setFeedback] = useState('');
  const [removeId, setRemoveId] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    function back(event) { if (draft) { event.preventDefault(); setDraft(null); setNewItem(''); setError(''); } }
    window.addEventListener('sta-panel-back', back);
    return () => window.removeEventListener('sta-panel-back', back);
  }, [draft]);
  function edit(list) { setNewCategory(''); setDraft({ ...list, items: list.items.map(item => ({ ...item })) }); setNewItem(''); setError(''); setFeedback(''); }
  function addItem() {
    const text = newItem.trim();
    if (!text) return;
    if (draft.items.some(item => item.text.trim().toLocaleLowerCase('it') === text.toLocaleLowerCase('it'))) { setError('Questa voce è già nella lista.'); return; }
    setDraft({ ...draft, items: [...draft.items, { id: crypto.randomUUID(), text, itemCategory: newCategory.trim() }] }); setNewItem(''); setNewCategory(''); setError('');
    keepChecklistEntryVisible(entryInput.current);
  }
  if (draft) return <>
    <button className="back" onClick={() => { setDraft(null); setError(''); }}><ArrowLeft size={18} />Le mie checklist</button>
    <div className="page-heading"><h1>{lists.some(list => list.id === draft.id) ? 'Modifica checklist' : 'Crea una checklist'}</h1><p>Una lista tutta tua, pronta anche prima di scegliere il tour.</p></div>
    <form className="booking-form" onSubmit={event => {
      event.preventDefault();
      const items = draft.items.map(item => ({ ...item, text: item.text.trim(), itemCategory: item.itemCategory?.trim() || '' })).filter(item => item.text);
      if (newItem.trim()) items.push({ id: crypto.randomUUID(), text: newItem.trim(), itemCategory: newCategory.trim() });
      const unique = [...new Map(items.map(item => [item.text.toLocaleLowerCase('it'), item])).values()];
      if (!draft.name.trim() || !unique.length) { setError('Dai un nome alla checklist e aggiungi almeno una voce.'); return; }
      onSaveList({ ...draft, name: draft.name.trim(), items: unique, updatedAt: new Date().toISOString() });
      setDraft(null); setNewItem(''); setError(''); setFeedback('Checklist salvata. Puoi usarla nella preparazione di un tour.');
    }}>
      <label>Nome della checklist<input required maxLength={80} placeholder="Es. Weekend in enduro" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      <fieldset className="vehicle-category-picker"><legend>Per quale mezzo?</legend><div>{vehicleCategories.map(category => <button key={category} type="button" className={draft.category === category ? 'selected' : ''} aria-pressed={draft.category === category} onClick={() => setDraft({ ...draft, category })}>{category === 'Generica' ? <List size={24} /> : <VehicleIcon type={category} size={54} />}<span>{category}</span></button>)}</div></fieldset>
      <h3>Le tue voci</h3>
      {groupChecklistItems(draft.items).flatMap(group => [
        ...(group.name || draft.items.some(item => item.itemCategory?.trim()) ? [<h4 className="checklist-item-category" key={'group:' + group.key}>{group.name || 'Senza categoria'}</h4>] : []),
        ...group.items.map(item => { const index = draft.items.indexOf(item); return  <div className="checklist-editor-item" key={item.id}><div className="personal-checklist-edit-row"><label><span className="sr-only">Voce {index + 1}</span><input required maxLength={120} value={item.text} onChange={event => setDraft({ ...draft, items: draft.items.map(entry => entry.id === item.id ? { ...entry, text: event.target.value } : entry) })} /></label><button className="icon-button" type="button" aria-label={'Rimuovi voce ' + (index + 1)} onClick={() => setDraft({ ...draft, items: draft.items.filter(entry => entry.id !== item.id) })}><X size={17} /></button></div><details className="checklist-optional-group"><summary>{item.itemCategory ? 'Cambia gruppo' : 'Scegli gruppo'}</summary><ItemCategoryField label={'Gruppo · voce ' + (index + 1)} value={item.itemCategory || ''} items={draft.items} vehicleType={draft.category} onChange={value => setDraft({ ...draft, items: draft.items.map(entry => entry.id === item.id ? { ...entry, itemCategory: value } : entry) })} /></details></div>; }),
      ])}
      <ChecklistEntryPanel items={draft.items} vehicleType={draft.category} onOrganize={items => setDraft({ ...draft, items })}>
        <div className="checklist-add-body">
          <label>Cosa vuoi portare?<input ref={entryInput} maxLength={120} value={newItem} placeholder="Es. Guanti di ricambio" onChange={event => setNewItem(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addItem(); } }} /></label>
          <details className="checklist-optional-group"><summary>Scegli un gruppo a mano</summary><ItemCategoryField key={draft.items.length} value={newCategory} onChange={setNewCategory} items={draft.items} vehicleType={draft.category} /></details>
          <button className="secondary checklist-add-submit" type="button" disabled={!newItem.trim()} onClick={addItem}><Plus size={18} />Aggiungi alla lista</button>
        </div>
      </ChecklistEntryPanel>
      <p className="micro">Quando usi questa lista in un tour, le tue voci si aggiungono ai requisiti della guida. Modificare la lista originale non cambia i tour in cui l’hai già usata.</p>
      {error && <p role="alert">{error}</p>}
      <div className="history-actions"><button className="primary">Salva checklist</button><button type="button" onClick={() => setDraft(null)}>Annulla</button></div>
    </form>
  </>;
  return <>
    <button className="back" onClick={onBack}><ArrowLeft size={18} />Profilo</button>
    <div className="page-heading"><h1>Le mie checklist</h1><p>Crea le tue liste, scegli il mezzo e ritrovale quando prepari un tour. Non serve una prenotazione.</p></div>
    <button className="primary personal-list-create" onClick={() => edit({ id: crypto.randomUUID(), name: '', category: 'Generica', items: [], createdAt: new Date().toISOString() })}><Plus size={18} />Crea checklist</button>
    {feedback && <p role="status" className="save-feedback">{feedback}</p>}
    {!lists.length && <div className="paper empty"><List size={28} /><h2>Prepara la lista, poi scegli la strada.</h2><p>Documenti, attrezzatura e oggetti personali: organizza ciò che vuoi portare e riutilizzalo nei tuoi tour.</p></div>}
    <div className="personal-checklist-library">{lists.map(list => <article className="paper personal-checklist-card" key={list.id}><button className="personal-list-open" onClick={() => edit(list)}>{list.category === 'Generica' ? <List size={28} /> : <VehicleIcon type={list.category} size={54} />}<span><strong>{list.name}</strong><small>{list.category} · {list.items.length} {list.items.length === 1 ? 'voce' : 'voci'}</small></span><ChevronRight size={18} /></button>{list.items.some(item => item.itemCategory?.trim()) && <details className="checklist-library-groups"><summary>Vedi le categorie degli oggetti</summary>{groupChecklistItems(list.items).map(group => <div key={group.key}><h3 className="checklist-item-category">{group.name || 'Senza categoria'}</h3><ul>{group.items.map(item => <li key={item.id}>{item.text}</li>)}</ul></div>)}</details>}{removeId === list.id ? <div className="personal-list-remove"><p>Eliminare questa lista? Le copie già usate nei tour restano disponibili.</p><button className="secondary" onClick={() => { onRemoveList(list.id); setRemoveId(''); }}>Elimina lista</button><button className="secondary" onClick={() => setRemoveId('')}>Conserva lista</button></div> : <button className="personal-list-delete" onClick={() => setRemoveId(list.id)}>Elimina</button>}</article>)}</div>
    {events.length > 0 && <details className="paper tour-checklist-archive"><summary>Checklist dei miei viaggi</summary><TourChecklistArchive events={events} saved={saved} onChange={onChange} onBack={onBack} /></details>}
  </>;
}

function TourChecklistArchive({ events, saved, onChange, onBack }) {
  const [sourceSlug, setSourceSlug] = useState(events[0]?.slug || '');
  const source = events.find(event => event.slug === sourceSlug);
  const items = source ? eventChecklist(source, saved[source.slug]) : [];
  return <>
    <button className="back" onClick={onBack}><ArrowLeft size={18} />Profilo</button>
    <div className="page-heading"><h1>Le mie checklist</h1><p>Ritrova le liste dei tuoi viaggi e modifica le tue aggiunte personali, anche dopo il ritorno.</p></div>
    {!source ? <div className="paper empty"><List size={30} /><h2>Le tue checklist, pronte da ritrovare</h2><p>Quando prepari un tour, la sua checklist viene conservata qui insieme alle tue aggiunte.</p></div> : <>
      <label className="group-tour-select">Checklist del viaggio<select value={sourceSlug} onChange={event => setSourceSlug(event.target.value)}>{events.map(event => <option key={event.slug} value={event.slug}>{event.name.split(' – ')[0]} · {event.period}</option>)}</select></label>
      <p className="checklist-hint">Per riutilizzare le tue aggiunte, apri Preparazione nel nuovo tour e tocca “Usa una mia checklist”.</p>
      <div className="list-heading"><span>{items.filter(item => item.done).length} di {items.length} completate</span><span>Lista conservata</span></div>
      <div className="saved-checklist">{items.map(item => <div key={item.id} className={item.done ? 'saved-item done' : 'saved-item'}><span className="saved-item-check" aria-label={item.done ? 'Completato' : 'Da completare'}>{item.done ? '✓' : '○'}</span><div>{item.personal ? <input className="checklist-personal-edit" aria-label="Modifica voce personale" value={item.text} onChange={e => onChange(source.slug, items.map(entry => entry.id === item.id ? { ...entry, text: e.target.value } : entry))} /> : <span className="checklist-item-text">{item.text}</span>}<small className={`origin-badge ${item.personal ? 'personal' : item.kind === 'reminder' ? 'reminder' : 'guide'}`}>{checklistOrigin(item)}</small></div></div>)}</div>
    </>}
  </>;
}
