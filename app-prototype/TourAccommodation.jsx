import { MapPin, Phone, Globe, Mail } from 'lucide-react';

export function safeWebsite(value) {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
}

export function googleMapsLink(value, address) {
  const fallback = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
  try {
    const url = new URL(value);
    const allowed = url.hostname === 'maps.app.goo.gl' || (url.hostname === 'goo.gl' && url.pathname.startsWith('/maps')) || ['maps.google.com', 'maps.google.it'].includes(url.hostname) || (['google.com', 'www.google.com', 'google.it', 'www.google.it'].includes(url.hostname) && url.pathname.startsWith('/maps'));
    return url.protocol === 'https:' && allowed ? url.href : fallback;
  } catch { return fallback; }
}

export default function TourAccommodation({ stays = [] }) {
  if (!stays.length) return null;
  return <section className="tour-accommodation" aria-label="Dove pernotti"><h2>Dove pernotti</h2>{stays.map(stay => { const website = safeWebsite(stay.website); const phone = stay.phone.replace(/[^+\d]/g, ''); return <article className="paper accommodation-card" key={stay.id}><span className="eyebrow">{stay.type}{stay.nights && ` · ${stay.nights}`}</span><h3>{stay.name}</h3><p><MapPin size={16} aria-hidden="true" />{stay.address}</p>{stay.notes && <p className="preserve-lines">{stay.notes}</p>}<div className="accommodation-actions"><a className="primary" href={googleMapsLink(stay.mapsUrl, stay.address)} target="_blank" rel="noreferrer"><MapPin size={17} />Indicazioni</a>{phone && <a className="secondary" href={`tel:${phone}`}><Phone size={17} />{stay.phone}</a>}{stay.email && <a className="secondary" href={`mailto:${stay.email}`}><Mail size={17} />Email</a>}{website && <a className="secondary" href={website} target="_blank" rel="noreferrer"><Globe size={17} />Sito web</a>}</div></article>; })}</section>;
}
