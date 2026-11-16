import { PASSENGER_NOTICE_PATH } from './PassengerNotice.jsx';
import { useEffect, useRef } from 'react';
import { Check, List, X } from 'lucide-react';

export default function BookingApproval({ tour, onPrepare, onExplore, onClose, live = false, hasPassengers = false }) {
  const dialog = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.focus();
    return () => { document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <div className="approval-backdrop" onKeyDown={event => {
    if (event.key === 'Escape') onClose();
    if (event.key === 'Tab') { const buttons = [...dialog.current.querySelectorAll('button')]; const first = buttons[0]; const last = buttons[buttons.length - 1]; if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }
  }}>
    <section className="approval-card" role="dialog" aria-modal="true" aria-labelledby="approval-title" aria-describedby="approval-description" ref={dialog} tabIndex={-1}>
      <button className="icon-button approval-close" onClick={onClose} aria-label="Chiudi conferma"><X size={20} /></button>
      <span className="approval-check" aria-hidden="true"><Check size={29} /></span>
      <span className="eyebrow">{live ? 'CONFERMA DI STA' : 'CONFERMA AUTOMATICA · DEMO'}</span>
      <h2 id="approval-title">Partecipazione confermata!</h2>
      <p className="approval-tour"><strong>{tour.name.split(' – ')[0]}</strong><span>{tour.period}</span></p>
      <p id="approval-description">Inizia dalla checklist: controlla la dotazione richiesta, aggiungi ciò che serve a te e spunta gli oggetti pronti.</p>
      <button className="primary wide" onClick={onPrepare}><List size={18} />Prepara la checklist</button>
      <button className="secondary wide" onClick={onExplore}>Esplora il tour prenotato</button>
      {hasPassengers && <p className="micro">Hai indicato dei passeggeri: giragli l’<a href={PASSENGER_NOTICE_PATH} target="_blank" rel="noreferrer">informativa per i passeggeri</a>, che spiega come STA usa i loro nomi.</p>}
      <p className="micro">{live ? 'In Il mio tour trovi ritrovo, programma, pernottamenti, chat e album del gruppo.' : 'Ritrovo, programma, pernottamenti, chat e foto: trovi tutto nel tuo tour. Questa conferma è simulata, senza prenotazioni, pagamenti o invii reali.'}</p>
    </section>
  </div>;
}
