const CONFIG_URL = 'https://www.sardegnatrailavventura.it/modulo-tour/config.json';
const GUIDE_ACCESS_KEY = import.meta.env.VITE_WEB3FORMS_GUIDE_ACCESS_KEY?.trim();

function isReady(config) {
  const key = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return config?.recipientsVerified === true && key.test(config.primaryKey) && key.test(config.copyKey) && config.primaryKey !== config.copyKey;
}

function isAccessKey(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || '');
}

async function deliver(accessKey, fields, notificationType) {
  const response = await fetch('https://api.web3forms.com/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ ...fields, access_key: accessKey, tipo_notifica: notificationType }),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json().catch(() => ({}));
  return response.ok && result.success === true;
}

export async function notifyNewBooking(tour, booking) {
  const configResponse = await fetch(CONFIG_URL, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  const config = await configResponse.json();
  if (!configResponse.ok || !isReady(config)) throw new Error('Servizio email non configurato.');

  const fields = {
    subject: `Nuova richiesta Area personale · ${tour.name.split(' – ')[0]} · ${booking.name}`,
    from_name: 'Sardegna Trail Avventura · Area personale',
    email: booking.email,
    replyto: booking.email,
    riferimento: crypto.randomUUID(),
    evento: tour.name,
    periodo: tour.period,
    nome: booking.name,
    telefono: booking.phone,
    mezzo: `${booking.vehicle} · ${booking.vehicleCategory}`,
    partecipanti_totali: booking.people,
    altri_partecipanti: booking.passengers?.join(', ') || 'Nessuno',
    servizi_richiesti: booking.selectedOptions?.map(option => `${option.label} · ${option.priceLabel}`).join('\n') || 'Nessuno',
    note: booking.notes || 'Nessuna',
    stato: 'Richiesta da verificare. Nessuna conferma di posto o pagamento.',
    inviata_il: new Date().toISOString(),
  };

  const deliveries = await Promise.allSettled([
    deliver(config.primaryKey, fields, 'Richiesta STA'),
    deliver(config.copyKey, fields, 'Copia interna della richiesta'),
    isAccessKey(GUIDE_ACCESS_KEY) ? deliver(GUIDE_ACCESS_KEY, fields, 'Notifica guida Area personale') : Promise.resolve(false),
  ]);
  const [primary, copy, guide] = deliveries.map(result => result.status === 'fulfilled' && result.value === true);
  return { primary, copy, guide };
}
