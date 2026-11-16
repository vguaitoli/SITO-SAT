import { useEffect, useState } from 'react';
import { assignTourGuide, loadGuideAssignments, loadGuideCustomers } from './supabase.js';
import { bookingStatuses } from './booking-lifecycle.js';
import { GuideFeedback } from './AppFeedback.jsx';
import { PASSENGER_NOTICE_PATH } from './PassengerNotice.jsx';

export default function LiveGuidePanel({ tours, requests, onChangeStatus, onBack, children }) {
  const [customers, setCustomers] = useState([]);
  const [error, setError] = useState('');
  const [section, setSection] = useState('bookings');
  const [query, setQuery] = useState('');
  const [guides, setGuides] = useState([]);
  const [assignments, setAssignments] = useState({});
  useEffect(() => {
    let active = true;
    loadGuideCustomers().then(data => { if (active) setCustomers(data); }).catch(cause => { if (active) setError(cause.message); });
    loadGuideAssignments().then(data => { if (active) { setGuides(data.guides); setAssignments(data.assignments); } }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, []);
  async function chooseGuide(slug, guideId) {
    try {
      await assignTourGuide(slug, guideId);
      setAssignments({ ...assignments, [slug]: guideId });
      setError('');
    } catch (cause) { setError(cause.message); }
  }
  const [shareMessage, setShareMessage] = useState('');
  // I passeggeri non leggono l'informativa dell'app: la guida la manda al gruppo
  // o la mostra al ritrovo, aperta dal telefono o stampata.
  async function sharePassengerNotice() {
    const url = new URL(PASSENGER_NOTICE_PATH, location.origin).href;
    setShareMessage('');
    try {
      if (navigator.share) { await navigator.share({ title: 'Informativa per i passeggeri · Sardegna Trail Avventura', url }); return; }
      await navigator.clipboard.writeText(url);
      setShareMessage('Link copiato: incollalo nel gruppo del tour o aprilo per stamparlo.');
    } catch (error) {
      if (error?.name !== 'AbortError') setShareMessage(`Copia questo link: ${url}`);
    }
  }
  const filtered = customers.filter(item => `${item.full_name} ${item.email}`.toLowerCase().includes(query.toLowerCase()));
  // Le prenotazioni di account eliminati non hanno più userId: non sono iscritti attuali.
  const participants = new Set(requests.filter(item => item.status === 'completed' && item.userId).map(item => item.userId));
  const conversion = customers.length ? Math.round(participants.size / customers.length * 100) : 0;
  return <><button className="back" onClick={onBack}>← Profilo</button>
    <div className="page-heading"><h1>Pannello guida</h1><p>Richieste e iscritti dell’area personale.</p></div>
    <div className="layout-picker"><button aria-pressed={section === 'bookings'} className={section === 'bookings' ? 'active' : ''} onClick={() => setSection('bookings')}>Prenotazioni</button><button aria-pressed={section === 'customers'} className={section === 'customers' ? 'active' : ''} onClick={() => setSection('customers')}>Clienti · {customers.length}</button></div>
    {children}
    <button className="garage-summary" type="button" onClick={sharePassengerNotice}>Condividi l’informativa per i passeggeri</button>
    {shareMessage && <p className="micro" role="status">{shareMessage}</p>}
    <button className="garage-summary" aria-expanded={section === 'feedback'} onClick={() => setSection(section === 'feedback' ? 'bookings' : 'feedback')}>Feedback ricevuti</button>
    {section === 'feedback' && <GuideFeedback />}
    {error && <p role="alert">Dati non disponibili: {error}</p>}
    {section === 'bookings' && <><div className="paper"><strong>{customers.length}</strong> iscritti · <strong>{requests.filter(item => item.status === 'pending').length}</strong> richieste in attesa · <strong>{requests.filter(item => item.status === 'confirmed').length}</strong> confermate · <strong>{participants.size}</strong> clienti che hanno completato un tour · <strong>{conversion}%</strong> iscritti diventati partecipanti</div>
      {tours.filter(tour => requests.some(item => item.slug === tour.slug)).map(tour => <section className="paper guide-panel-section" key={tour.slug}><h2>{tour.name.split(' – ')[0]}</h2><p>{tour.period}</p><label>Guida del tour<select value={assignments[tour.slug] || ''} onChange={event => chooseGuide(tour.slug, event.target.value)}><option value="">Da assegnare</option>{guides.map(guide => <option key={guide.user_id} value={guide.user_id}>{guide.display_name}</option>)}</select></label>{requests.filter(item => item.slug === tour.slug).map(item => <article className="guide-request" key={item.id}><strong>{item.name}</strong><p>{item.email} · {item.phone}<br />{item.vehicle} · {item.vehicleCategory} · {item.people} {Number(item.people) === 1 ? 'partecipante' : 'partecipanti'}<br />Stato: {bookingStatuses[item.status] || item.status}</p>{item.passengers?.length > 0 && <p>Passeggeri: {item.passengers.join(', ')}</p>}{item.selectedOptions?.length > 0 && <div className="booking-request-options"><strong>Servizi e preferenze richiesti</strong><ul>{item.selectedOptions.map(option => <li key={option.id}>{option.label} · {option.priceLabel}</li>)}</ul></div>}{item.notes && <p>Note: {item.notes}</p>}<div className="history-actions">{item.status === 'pending' && <><button className="primary" onClick={() => onChangeStatus(item, 'confirmed')}>Conferma</button><button className="secondary" onClick={() => onChangeStatus(item, 'declined')}>Non confermare</button></>}{item.status === 'confirmed' && <><button className="primary" onClick={() => onChangeStatus(item, 'completed')}>Segna completato</button><button className="secondary" onClick={() => onChangeStatus(item, 'cancelled')}>Annulla</button></>}</div></article>)}</section>)}
      {!requests.length && <p>Nessuna richiesta ancora ricevuta dall’area personale.</p>}</>}
    {section === 'customers' && <><label className="customer-search">Cerca cliente<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nome o email" /></label>{filtered.map(item => <details className="paper guide-panel-section" key={item.user_id}><summary>{item.full_name || item.email}</summary><p>{item.email}<br />{item.phone || 'Telefono non indicato'}</p><p>Iscritto il {new Date(item.created_at).toLocaleDateString('it-IT')} · {requests.filter(request => request.userId === item.user_id).length} richieste · {requests.filter(request => request.userId === item.user_id && request.status === 'completed').length} tour completati</p><p>Newsletter: {item.preferences?.newsletter ? 'Sì' : 'No'} · Marketing: {item.preferences?.marketing ? 'Sì' : 'No'} · Nuovi tour: {item.preferences?.new_tours ? 'Sì' : 'No'}</p></details>)}{!filtered.length && <p>Nessun cliente trovato.</p>}</>}
  </>;
}
