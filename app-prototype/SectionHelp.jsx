import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, HelpCircle, X } from 'lucide-react';

const guides = {
  start: [['.sta-home-tour-cta', 'Comincia dai tour', 'Esplora le partenze STA. Il catalogo resta sempre accessibile anche dalla voce Tour in basso.'], ['.sta-home-steps .sta-home-text-link', 'La checklist può partire subito', 'Crea una lista personale dal profilo, anche prima di prenotare un tour.']],

  home: [['.layout-picker', 'Elenco o icone: scegli tu', 'Cambia visualizzazione per consultare i tour come preferisci.'], ['.tour-list .tour-row-main', 'Apri un tour', 'Apri la scheda per conoscere date, programma, difficoltà e requisiti.'], ['.tour-list .favorite', 'Salva un tour con il cuore', 'Tocca il cuore per ritrovare il tour tra i preferiti e seguirne gli aggiornamenti nell’app.']],
  foryou: [['.garage-summary', 'I tuoi interessi, in primo piano', 'Queste categorie determinano i tour mostrati in “Per te”. Tocca la riga per aggiornarle dal profilo.'], ['.tour-list .tour-row-main', 'Scopri il tour che ti interessa', 'Tocca una scheda per leggere i dettagli. Nella pagina Tour trovi tutte le partenze, anche per gli altri mezzi.']],
  likes: [['.tour-list .tour-row-main', 'Ritrova i tour che segui', 'Apri una scheda per rivedere date, programma e dettagli.'], ['.favorite.selected', 'Gestisci i preferiti', 'Tocca di nuovo il cuore per smettere di seguire quel tour.']],
  active: [['.tour-list,.empty,.page-heading', 'Scegli il tour prenotato', 'Scegli un tour confermato per preparare la partenza. Le richieste ancora in attesa sono indicate a parte.']],
  journey: [
    ['.guide-notices-heading', 'Avvisi della guida', 'Controlla qui le comunicazioni della guida prima e durante il viaggio.'],
    ['.journey-tabs[aria-label="Sezioni del viaggio"]', 'Le sezioni del tour', 'Scegli cosa aprire: riepilogo, checklist, programma oppure chat e foto.'],
    ['.tour-preparation-invite', 'La preparazione e il viaggio', 'Controlla la dotazione, aggiungi gli oggetti personali e spunta quelli pronti. Poi esplora le altre sezioni per preparare tutto il viaggio.'],
    ['[data-help="journey-chat"]', 'Entra nella chat', 'Apri la conversazione con i compagni di viaggio.'],
    ['[data-help="journey-photos"]', 'Apri foto e video', 'Aggiungi foto e video all’album del tour o rivedi quelli già salvati.'],
    ['.calendar-save', 'Salva le date', 'Scarica l’evento e aprilo per aggiungere le date al calendario del telefono.'],
    ['.pre-tour-info > summary', 'Info utili', 'Apri per leggere dove incontrarsi, cosa portare e le indicazioni prima della partenza.'],
    ['.tour-accommodation > h2', 'Dove pernotti', 'Per ogni notte trovi la struttura, i contatti e il collegamento a Google Maps.'],
    ['[data-help="journey-detail"]', 'Rivedi i dettagli del tour', 'Riapri la scheda dell’evento per consultare programma, servizi e requisiti.']
  ],
  preparation: [
    ['.preparation-progress', 'Controlla cosa manca', 'Il contatore indica quante voci hai preparato. Le spunte restano salvate per questo tour.'],
    ['[data-help="reuse-checklist"]', 'Usa una tua checklist', 'Scegli una lista precedente e controllane il contenuto prima di aggiungere le voci personali.'],
    ['.checklist-row label', 'Spunta una voce', 'Spunta la casella quando l’oggetto è pronto. Le etichette distinguono guida, promemoria e aggiunte personali.'],
    ['.checklist-add-panel', 'Aggiungi i tuoi oggetti', 'Aggiungi gli oggetti uno alla volta. Quando hai finito, tocca Dividi per categoria.'],
    ['.journey-advice > summary', 'Consigli per prepararti', 'Apri i consigli e prepara mezzo, bagagli e attrezzatura.']
  ],
  'journey-program': [['.journey-program h2', 'Le giornate del tour', 'Consulta le tappe previste e le indicazioni della guida.'], ['.journey-program .tour-section > summary', 'Apri una giornata', 'Tocca la giornata per leggere la descrizione della tappa.']],
  'journey-chat': [['.group-space .journey-tabs', 'Chat e album', 'Scegli Chat per i messaggi o Foto e video per l’album del tour.'], ['.group-compose', 'Scrivi al gruppo', 'Scrivi e premi Invia per condividere il messaggio con i partecipanti confermati e le guide del tour.']],
  'journey-photos': [['.group-space .journey-tabs', 'Chat e album', 'Scegli Chat per i messaggi o Foto e video per l’album del tour.'], ['.media-upload', 'Aggiungi foto o video', 'Scegli dal dispositivo le foto o i video da aggiungere all’album.']],
  trips: [['.history-section,.empty', 'Ritrova i tuoi viaggi', 'Nei tour conclusi trovi l’album del viaggio e la chat del gruppo.']],
  profile: [['.profile-garage', 'Gestisci i tuoi mezzi', 'Aggiungi un veicolo al garage o tocca quello già salvato per modificarlo.'], ['.profile-links', 'Il tuo spazio personale', 'Qui ritrovi preferiti, checklist, punti e premi.'], ['.profile-manage', 'Scegli le tue preferenze', 'Da Gestisci profilo modifichi dati, comunicazioni e aspetto dell’app.']],
  'profile-settings': [
    ['[data-help="appearance"]', 'Scegli il tema', 'Tocca il sole per il tema chiaro o la luna per quello scuro. L’app ricorda la tua scelta.'],
    ['[data-help="personal-data"]', 'Aggiorna i dati personali', 'Aggiorna nome, email e telefono oppure modifica i mezzi del garage.'],
    ['[data-help="checklists"]', 'Modifica le checklist', 'Apri le liste conservate e aggiorna le tue voci personali. I requisiti della guida restano separati dalle tue aggiunte.'],
    ['[data-help="interests"]', 'Seleziona i tuoi interessi', 'Seleziona le categorie che ti interessano: saranno usate per la pagina “Per te”.'],
  ],
  detail: [['.tour-title-row,.tour-title', 'Conosci il viaggio', 'Controlla date, difficoltà e caratteristiche del tour prima di scegliere.'], ['.enrolled-shortcuts,.tour-action', 'Partecipa o prepara il viaggio', 'Se sei già iscritto trovi checklist, foto e chat. Altrimenti puoi inviare una richiesta di partecipazione.'], ['.tour-sections', 'Leggi i dettagli', 'Apri le sezioni per programma, servizi e dotazione richiesta.']],
  booking: [['.booking-vehicles,.booking-account', 'Scegli con quale mezzo partire', 'Seleziona un veicolo del garage e verifica i dati personali.'], ['.booking-form', 'Completa la richiesta', 'Indica i partecipanti e le eventuali note. Potrai controllare il riepilogo prima di inviare.']],
  guide: [['.garage-summary', 'Controlla gli avvisi', 'Il centro notifiche raccoglie richieste e messaggi destinati all’organizzatore.'], ['.guide-tour-list,.guide-assignment', 'Organizza il gruppo', 'Apri un tour per assegnare la guida, gestire richieste, pernottamenti e comunicazioni.']],
  checklists: [['.personal-list-create', 'La tua lista, anche senza un tour', 'Crea una checklist dal profilo, dalle un nome e scegli il mezzo per cui è pensata.'], ['.personal-checklist-library .personal-list-open', 'Rivedi e modifica', 'Apri una lista per leggere, aggiungere o modificare le tue voci. Potrai usarla nella preparazione di un tour.']],
  updates: [['.page-heading', 'Gli aggiornamenti da leggere', 'Qui trovi le comunicazioni relative ai tour che segui o a cui partecipi.']],
  rewards: [['.reward-hero', 'Punti e premi', 'Qui sarà disponibile il saldo e il catalogo premi. Nel prototipo il programma è ancora dimostrativo.']],
  access: [['.layout-picker', 'Accedi o registrati', 'Crea il tuo profilo per salvare mezzi, preferiti e richieste di partecipazione.'], ['.booking-form', 'Compila i dati', 'Leggi l’informativa privacy prima di registrarti. Ricevere comunicazioni promozionali è una scelta facoltativa.']],
};

export default function SectionHelp({ section, blocked, hasStays }) {
  const [open, setOpen] = useState(false);
  const [stepIndex, setStep] = useState(0);
  const [cardBox, setCardBox] = useState(null);
  const [rect, setRect] = useState(null);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const card = useRef(null);
  const trigger = useRef(null);
  const entries = (guides[section]?.filter(entry => entry[0] !== '.tour-accommodation > h2' || hasStays)) || [['.page-heading, h1, h2', 'Esplora questa sezione', 'Apri le voci disponibili per consultare i dettagli. La freccia in alto ti riporta alla pagina precedente.']];
  const step = Math.min(stepIndex, entries.length - 1);
  useEffect(() => {
    setOpen(false); setStep(0);
    // The contextual guide is always available from “Come funziona”, but it
    // never opens by itself while the user is trying to use the app.
  }, [section, blocked]);
  useEffect(() => {
    if (!open || blocked) return;
    const element = entries[step][0].split(',').map(selector => document.querySelector('#main ' + selector.trim())).find(Boolean);
    if (!element) { if (step + 1 < entries.length) setStep(step + 1); else setOpen(false); return; }
    element?.scrollIntoView({ block: 'center', behavior: 'instant' });
    function measure() {
      const box = element?.getBoundingClientRect();
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      setRect(box ? { x: Math.max(8, box.left - 6), y: Math.max(8, box.top - 6), width: Math.min(box.width + 12, window.innerWidth - 16), height: Math.min(box.height + 12, window.innerHeight - 32) } : null);
    }
    card.current?.focus({ preventScroll: true }); measure();
    const observer = new ResizeObserver(() => { const bounds = card.current?.getBoundingClientRect(); if (bounds) setCardBox({ top: bounds.top, bottom: bounds.bottom, left: bounds.left, right: bounds.right }); });
    if (card.current) observer.observe(card.current);
    window.addEventListener('resize', measure); window.addEventListener('scroll', measure);
    const previous = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure); document.body.style.overflow = previous; };
  // Each section has a fixed set of instructions.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, section, blocked]);
  function close() { setOpen(false); trigger.current?.focus(); }
  const cardOnTop = rect && rect.y > viewport.height * .48;
  useLayoutEffect(() => {
    if (!open || blocked || !card.current) return;
    const bounds = card.current.getBoundingClientRect();
    setCardBox(previous => previous && previous.top === bounds.top && previous.bottom === bounds.bottom && previous.left === bounds.left && previous.right === bounds.right ? previous : { top: bounds.top, bottom: bounds.bottom, left: bounds.left, right: bounds.right });
  }, [open, blocked, step, rect, viewport, cardOnTop]);
  const centerX = viewport.width / 2;
  const startX = cardBox ? Math.min(cardBox.right - 28, centerX + 90) : centerX + 90;
  const targetX = rect ? Math.max(24, Math.min(viewport.width - 24, rect.x + rect.width * .65)) : centerX;
  const targetY = rect ? (cardOnTop ? rect.y - 10 : rect.y + rect.height + 10) : 0;
  const startY = cardBox ? (cardOnTop ? cardBox.bottom + 8 : cardBox.top - 8) : (cardOnTop ? 300 : viewport.height - 330);
  return <>
    <div className="section-help-entry"><button ref={trigger} aria-label="Guida di questa sezione" onClick={() => { setStep(0); setOpen(true); }}><HelpCircle size={19} /><span>Come funziona</span></button></div>
    {open && !blocked && createPortal(<div className="context-help" data-placement={cardOnTop ? 'top' : 'bottom'} onKeyDown={event => { if (event.key === 'Escape') close(); if (event.key === 'Tab') { const buttons = [...card.current.querySelectorAll('button')]; if (event.shiftKey && (document.activeElement === buttons[0] || document.activeElement === card.current)) { event.preventDefault(); buttons[buttons.length - 1].focus(); } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) { event.preventDefault(); buttons[0].focus(); } } }}>
      {rect ? <div className="context-spotlight" style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }} /> : <div className="context-dimmer" />}
      {rect && <svg className="context-arrow" viewBox={`0 0 ${viewport.width} ${viewport.height}`} aria-hidden="true"><defs><marker id="hand-arrow" markerWidth="14" markerHeight="14" refX="10" refY="6" orient="auto"><path d="M2 2 Q7 4 10 6 Q6 7 3 11" /></marker></defs><path d={`M ${startX} ${startY} Q ${Math.min(viewport.width - 20, centerX + 170)} ${(startY + targetY) / 2} ${targetX} ${targetY}`} markerEnd="url(#hand-arrow)" /></svg>}
      <section className="context-card" ref={card} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="context-title" aria-describedby="context-description">
        <div className="context-card-top"><span>COME FUNZIONA · {step + 1}/{entries.length}</span><button onClick={close} aria-label="Chiudi guida della sezione"><X size={19} /></button></div>
        <h2 id="context-title">{entries[step][1]}</h2><p id="context-description">{entries[step][2]}</p>
        <div className="context-actions"><button className="context-back" onClick={step ? () => setStep(step - 1) : close}>{step ? 'Indietro' : 'Salta'}</button><button className="primary" onClick={() => step + 1 === entries.length ? close() : setStep(step + 1)}>{step + 1 === entries.length ? 'Ho capito' : 'Avanti'}<ArrowRight size={17} /></button></div>
      </section>
    </div>, document.querySelector('.workspace'))}
  </>;
}
