export function bookingConfirmation(tour, requestId, createdAt = new Date().toISOString()) {
  return {
    id: 'confirmation:' + requestId,
    kind: 'confirmation',
    title: 'Partecipazione confermata!',
    text: 'Ti aspettiamo per ' + (tour?.name.split(' – ')[0] || 'il tour') + ' · ' + (tour?.period || '') + '. Inizia dalla checklist: controlla la dotazione richiesta, aggiungi ciò che serve a te e spunta gli oggetti pronti. Poi esplora il tour: programma, ritrovo, pernottamenti, mappa e spazio del gruppo.',
    createdAt
  };
}

export function bookingDecision(tour, request) {
  const createdAt = request.decidedAt || request.createdAt;
  if (request.status === 'confirmed' || request.status === 'completed') {
    return bookingConfirmation(tour, request.id, createdAt);
  }
  const title = request.status === 'cancelled' ? 'Partecipazione annullata' :
    request.status === 'declined' ? 'Richiesta non confermata' : '';
  if (!title || !tour) return null;
  const name = tour.name.split(' – ')[0];
  return {
    id: `booking-status:${request.id}:${request.status}`,
    kind: 'booking-status', title, createdAt,
    text: `${name} · ${tour.period}. Per informazioni, contatta Sardegna Trail Avventura.`,
  };
}
