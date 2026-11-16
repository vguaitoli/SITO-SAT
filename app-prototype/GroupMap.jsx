import { useEffect, useRef, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap, useMapEvents } from 'react-leaflet';
import { createPortal } from 'react-dom';
import { MapPin, AlertCircle, Maximize2, Minimize2 } from 'lucide-react';
import 'leaflet/dist/leaflet.css';

/** @type {{ id: string, name: string, point: [number, number], status: string, color: string }[]} */
const previewPeople = [
  { id: 'guide', name: 'Guida · esempio', point: [40.10, 9.25], status: 'Posizione illustrativa', color: '#344e40' },
  { id: 'a', name: 'Partecipante · esempio', point: [40.097, 9.254], status: 'Posizione illustrativa', color: '#6f8d73' },
  { id: 'b', name: 'Partecipante · esempio', point: [40.104, 9.243], status: 'Posizione non recente · illustrativa', color: '#8f8170' },
];

function MapViewport({ view }) {
  const map = useMap();
  useMapEvents({ moveend() { const center = map.getCenter(); view.current = { center: [center.lat, center.lng], zoom: map.getZoom() }; } });
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export default function GroupMap({ consumeSosFocus }) {
  const sosHeading = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef(null);
  const closeButton = useRef(null);
  const view = useRef({ center: [40.10, 9.25], zoom: 14 });

  useEffect(() => {
    if (consumeSosFocus?.()) {
      sosHeading.current?.focus({ preventScroll: true });
      sosHeading.current?.scrollIntoView({ block: 'center' });
    }
  }, [consumeSosFocus]);

  useEffect(() => {
    if (!expanded) return undefined;
    const previous = document.body.style.overflow;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    if (root) root.inert = true;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    function keydown(event) { if (event.key === 'Escape') setExpanded(false); }
    document.addEventListener('keydown', keydown);
    return () => { document.body.style.overflow = previous; if (root) root.inert = wasInert; document.removeEventListener('keydown', keydown); requestAnimationFrame(() => { const button = document.querySelector('[data-map-expand]'); if (button instanceof HTMLElement) button.focus(); }); };
  }, [expanded]);

  const content = <section className={`group-map ${expanded ? 'map-expanded' : ''}`} role={expanded ? 'dialog' : undefined} aria-modal={expanded ? true : undefined} aria-label="Anteprima mappa del gruppo"><div className="map-heading"><h2>Anteprima mappa{expanded && <small>Posizioni illustrative</small>}</h2><button ref={expanded ? closeButton : expandButton} data-map-expand={expanded ? undefined : true} className="secondary map-expand-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}{expanded ? 'Riduci mappa' : 'Tutto schermo'}</button></div><p className="map-purpose">Questa è l’anteprima della vista che mostrerà guida e partecipanti durante il tour.</p><p className="micro">Le persone e le posizioni qui sotto sono illustrative: nessun GPS è attivo e nessun dato viene condiviso.</p><div className="map-sharing map-coming-soon"><MapPin size={19} /><span><strong>Posizione in tempo reale · in sviluppo</strong><small>La condivisione della posizione sarà attivata solo quando il servizio sarà pronto.</small></span></div><MapContainer center={[view.current.center[0], view.current.center[1]]} zoom={view.current.zoom} scrollWheelZoom={false} style={{ height: expanded ? '100%' : 300, width: '100%' }}><MapViewport view={view} /><TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />{previewPeople.map(person => <CircleMarker key={person.id} center={person.point} radius={person.id === 'guide' ? 11 : 9} pathOptions={{ color: '#faf7f0', weight: 2, fillColor: person.color, fillOpacity: 1 }}><Popup><strong>{person.name}</strong><br />{person.status}</Popup></CircleMarker>)}</MapContainer><div className="map-legend"><span>Verde scuro: guida</span><span>Verde chiaro: partecipanti</span><span>Grigio terra: posizione non recente</span></div><div className="map-people">{previewPeople.map(person => <div key={person.id}><span style={{ background: person.color }} /><p><strong>{person.name}</strong><small>{person.status}</small></p></div>)}</div><section className="map-sos-help"><h3 ref={sosHeading} tabIndex={-1}><AlertCircle size={18} />SOS · in sviluppo</h3><p>Quando sarà attivo, il SOS segnalerà alla guida una difficoltà insieme alla posizione. Non sostituirà mai i servizi di emergenza.</p><p className="micro">Non usare questa sezione in caso di necessità: oggi non invia avvisi.</p></section></section>;
  return expanded ? createPortal(content, document.body) : content;
}
