/**
 * App-only event from the existing poster, without Social Studio workflows.
 * Source: outputs/tour-gallura-padru-2026/
 * locandina-la-via-del-granito-last-minute-2160x3840.png (6 November 2026).
 * Meeting time, exact venue, accommodation and equipment were not specified.
 */
export const appEvents = [
  {
    slug: 'la-via-del-granito-2026',
    name: 'La Via del Granito – Quattro giorni di guida in Gallura',
    type: 'Maxienduro',
    duration: '4 Giorni',
    period: '19–22 novembre 2026',
    startDate: '2026-11-19T00:00:00.000Z',
    endDate: '2026-11-22T00:00:00.000Z',
    updatedAt: '2026-11-06T00:00:00.000Z',
    price: '500 € a persona · Last minute',
    distance: 'Circa 150 km al giorno',
    level: 'Medio-Avanzato',
    offroad: '85%',
    startLocation: 'Olbia',
    description: 'Quattro giorni di guida off-road in Gallura, dedicati a maxienduro e dual. Base del tour a Padru, con ritrovo e rientro a Olbia. Circa 150 km al giorno, con l’85% del percorso su sterrato e livello medio-avanzato.',
    programNote: '19–22 novembre 2026: quattro giorni di guida in Gallura, con base a Padru. Ritrovo e rientro a Olbia. Il programma dettagliato delle giornate non è specificato nella locandina.',
    meeting: 'Ritrovo e rientro a Olbia. Punto esatto e orario da confermare da STA.',
    accommodation: 'Mezza pensione in agriturismo o hotel. Base del tour a Padru; struttura da confermare.',
    usefulInfo: 'Mezzi indicati nella locandina: maxienduro e dual.\nQuota last minute: 500 € a persona, rispetto alla precedente quota di 580 €.\nInvia la richiesta dall’Area personale. La partecipazione è confermata da STA.',
    included: ['Mezza pensione in agriturismo o hotel', 'Guida esperta', 'Assistenza'],
    exclusions: ['Benzina', 'Pranzi'],
    bookingOptions: [
      { id: 'single-room', label: 'Camera singola', priceLabel: '+30 € a notte', unit: 'night', amount: 30 },
      { id: 'luggage', label: 'Trasporto bagagli', priceLabel: 'Prezzo da concordare in base alle adesioni', unit: 'quote' },
      { id: 'insurance', label: 'Assicurazione personale', priceLabel: '+70 € a persona', unit: 'person', amount: 70 },
    ],
    equipment: [],
    stages: [],
  },
];

/**
 * App-only partner data for catalog events organised by a partner.
 * The card shows the organiser and the official contacts next to the in-app
 * participation request; bookingOptions are added to the catalog entry.
 */
export const appEventPartners = {
  'capodanno-in-quad-nord-sardegna-2026': {
    organizer: 'Excursion Academy',
    contacts: [
      { name: 'Excursion Academy · Luca Atzori', phone: '+39 340 422 1666' },
      { name: 'Sardegna Trail Avventura', phone: '+39 348 798 1591' },
    ],
    bookingOptions: [
      { id: 'quad-rental', label: 'Noleggio quad', priceLabel: 'Per chi ha già esperienza nella guida del mezzo · Prezzo da confermare', unit: 'quote' },
    ],
  },
};
