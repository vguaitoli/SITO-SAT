export const bookingStatuses = {
  pending: 'In attesa',
  confirmed: 'Confermata',
  declined: 'Rifiutata',
  withdrawn: 'Ritirata dal cliente',
  cancelled: 'Annullata',
  completed: 'Partecipazione completata',
  absent: 'Non presentato',
};

export function transitionBooking(request, status, { note = '', guideId = '', actor = 'organizer-demo', at = new Date().toISOString() } = {}) {
  if (!Object.hasOwn(bookingStatuses, status)) throw new Error('Stato non valido.');
  if (status === request.status) return request;
  const allowed = request.status === 'pending' ? ['confirmed', 'declined', 'withdrawn'] : request.status === 'confirmed' ? ['completed', 'absent', 'cancelled'] : ['confirmed'];
  if (!allowed.includes(status)) throw new Error('Questo cambio di stato non è disponibile.');
  if (request.status !== 'pending' && status === 'confirmed' && !note.trim()) throw new Error('Indica il motivo della correzione.');
  if (status === 'completed' && !guideId) throw new Error('Assegna una guida prima di registrare la partecipazione.');
  if (['declined', 'cancelled', 'absent'].includes(status) && !note.trim()) throw new Error('Indica il motivo del cambio di stato.');
  return {
    ...request, status, updatedAt: at,
    ...(status === 'completed' ? { completedAt: at, completedGuideId: guideId } : {}),
    ...(status === 'confirmed' ? { completedAt: null, completedGuideId: null } : {}),
    statusHistory: [...(request.statusHistory || []), { from: request.status, to: status, at, note: note.trim(), guideId, actor }],
  };
}

export function bookingSummary(requests) {
  const summary = { total: requests.length, pending: 0, confirmed: 0, completed: 0, absent: 0, cancelled: 0, declined: 0, withdrawn: 0, confirmedPeople: 0, completedPeople: 0 };
  for (const request of requests) {
    if (Object.hasOwn(summary, request.status)) summary[request.status]++;
    const people = Math.max(1, Number(request.people) || 1);
    if (request.status === 'confirmed') summary.confirmedPeople += people;
    if (request.status === 'completed') summary.completedPeople += people;
  }
  return summary;
}
