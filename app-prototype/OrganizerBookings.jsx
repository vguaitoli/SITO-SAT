import { useState } from 'react';
import { bookingStatuses, bookingSummary } from './booking-lifecycle.js';

export default function OrganizerBookings({ requests, guideId, guides, onChange }) {
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState('');
  const [nextStatus, setNextStatus] = useState('completed');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const summary = bookingSummary(requests);
  const visible = requests.filter(item => filter === 'all' || item.status === filter);
  function start(request, status) { setEditing(request.id); setNextStatus(status); setNote(''); setError(''); }
  return <section className="organizer-bookings">
    <div className="organizer-metrics" aria-label="Riepilogo richieste del tour">
      <div><strong>{summary.pending}</strong><span>In attesa</span></div>
      <div><strong>{summary.confirmedPeople}</strong><span>Persone confermate</span></div>
      <div><strong>{summary.completedPeople}</strong><span>Partecipazioni completate</span></div>
      <div><strong>{summary.absent}</strong><span>Richieste con assenza</span></div>
    </div>
    <p className="micro">{summary.total} {summary.total === 1 ? 'richiesta totale' : 'richieste totali'} · {summary.declined} rifiutate · {summary.cancelled} annullate · {summary.withdrawn} ritirate. I conteggi delle persone includono i passeggeri dichiarati.</p>
    <label className="organizer-status-filter">Mostra richieste<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Tutte</option>{Object.entries(bookingStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    {!visible.length && <p>Nessuna richiesta{filter !== 'all' ? ' con questo stato' : ' per questo tour'}.</p>}
    {visible.map(request => <article className="guide-request" key={request.id}>
      <div className="organizer-request-heading"><strong>{request.name}</strong><span className={'booking-status status-' + request.status}>{bookingStatuses[request.status] || request.status}</span></div>
      <p>{request.people} {Number(request.people) === 1 ? 'persona' : 'persone'} · {request.vehicle}<br />{request.email} · {request.phone}</p>
      {request.passengers?.length > 0 && <p>Passeggeri: {request.passengers.join(', ')}</p>}
      {request.selectedOptions?.length > 0 && <div className="booking-request-options"><strong>Servizi e preferenze richiesti</strong><ul>{request.selectedOptions.map(option => <li key={option.id}>{option.label} · {option.priceLabel}</li>)}</ul></div>}
      {request.notes && <p><strong>Note del cliente:</strong> {request.notes}</p>}
      {request.createdAt && <p className="micro">Richiesta del {new Date(request.createdAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</p>}
      {request.status === 'completed' && <p className="micro">Guida alla partecipazione: {guides.find(item => item.id === request.completedGuideId)?.name || 'Non registrata'} · I punti non sono ancora attivi.</p>}
      {editing !== request.id ? <div className="history-actions">
        {request.status === 'pending' ? <><button className="primary" onClick={() => onChange(request, 'confirmed', '')}>Conferma iscrizione</button><button onClick={() => start(request, 'declined')}>Rifiuta richiesta</button></> :
          request.status === 'confirmed' ? <button onClick={() => start(request, 'completed')}>Registra esito</button> : <button onClick={() => start(request, 'confirmed')}>Correggi stato</button>}
      </div> : <form className="booking-form organizer-outcome" onSubmit={event => { event.preventDefault(); try { onChange(request, nextStatus, note); setEditing(''); setError(''); } catch (cause) { setError(cause.message); } }}>
        <label>Nuovo stato<select value={nextStatus} onChange={event => { setNextStatus(event.target.value); setError(''); }}>
          {(request.status === 'pending' ? ['declined'] : request.status === 'confirmed' ? ['completed', 'absent', 'cancelled'] : ['confirmed']).map(status => <option key={status} value={status}>{bookingStatuses[status]}</option>)}
        </select></label>
        <label>{['declined', 'cancelled', 'absent'].includes(nextStatus) || request.status !== 'confirmed' ? (['declined', 'cancelled'].includes(nextStatus) ? 'Motivo per il cliente · obbligatorio' : 'Nota interna · obbligatoria') : 'Nota interna · facoltativa'}<textarea required={['declined', 'cancelled', 'absent'].includes(nextStatus) || request.status !== 'confirmed'} value={note} onChange={event => setNote(event.target.value)} /></label>
        {nextStatus === 'completed' && !guideId && <p role="status">Assegna la guida del gruppo prima di registrare la partecipazione.</p>}
        <p className="micro">L’esito riguarda questa richiesta e le persone incluse. Nella demo puoi correggerlo; ogni modifica resta nello storico.</p>
        {error && <p role="alert">{error}</p>}
        <div className="history-actions"><button className="primary" disabled={nextStatus === 'completed' && !guideId}>Salva esito · demo</button><button type="button" onClick={() => setEditing('')}>Annulla</button></div>
      </form>}
      {!!request.statusHistory?.length && <details className="booking-audit"><summary>Storico della richiesta</summary>{[...request.statusHistory].reverse().map((entry, index) => <div key={entry.at + index}><strong>{bookingStatuses[entry.from]} → {bookingStatuses[entry.to]}</strong><small>{new Date(entry.at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</small>{entry.note && <p>{entry.note}</p>}</div>)}</details>}
    </article>)}
  </section>;
}
