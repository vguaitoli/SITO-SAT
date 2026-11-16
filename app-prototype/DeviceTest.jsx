import { useEffect, useRef, useState } from 'react';
import { pushAvailability, removeGuidePushSubscription, saveGuidePushSubscription, sendGuidePush } from './push-notifications.js';

export default function DeviceTest({ userId, isGuide }) {
  const [samples, setSamples] = useState([]);
  const [message, setMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [pushActive, setPushActive] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const watch = useRef(null);
  useEffect(() => () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); }, []);
  useEffect(() => {
    let mounted = true;
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration('/').then(async registration => {
      const subscription = await registration?.pushManager.getSubscription();
      if (mounted) setPushActive(Boolean(subscription));
    }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  function stop() { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); watch.current = null; setRunning(false); }
  async function enablePush() {
    setPushBusy(true); setMessage('');
    try {
      await saveGuidePushSubscription(userId);
      setPushActive(true);
      setMessage('Notifiche push attive su questo dispositivo. Ora puoi inviare una prova.');
    } catch (error) { setMessage(error.message || 'Non è stato possibile attivare le notifiche.'); }
    finally { setPushBusy(false); }
  }
  async function testPush() {
    setPushBusy(true); setMessage('');
    try {
      const result = await sendGuidePush({ type: 'test' });
      setMessage(result.sent ? 'Notifica di prova inviata. Blocca lo schermo per verificare la ricezione.' : 'Questo dispositivo è pronto, ma non risulta ancora iscritto alle notifiche.');
    } catch (error) { setMessage(error.message || 'Invio della prova non riuscito.'); }
    finally { setPushBusy(false); }
  }
  async function disablePush() {
    setPushBusy(true); setMessage('');
    try {
      await removeGuidePushSubscription(userId);
      setPushActive(false);
      setMessage('Notifiche push disattivate su questo dispositivo.');
    } catch (error) { setMessage(error.message || 'Non è stato possibile disattivare le notifiche.'); }
    finally { setPushBusy(false); }
  }
  return <>
    <div className="page-heading"><h1>Prova sul tuo iPhone</h1><p>Controlli del dispositivo: la posizione resta solo qui; le notifiche push sono riservate alle guide.</p></div>
    <div className="paper"><h3>Installazione</h3><p>{window.matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true) ? 'Aperta come app dalla Home.' : 'Apri in Safari → Condividi → Aggiungi alla schermata Home → Apri come app web.'}</p><p className="micro">{window.isSecureContext ? 'Connessione sicura disponibile.' : 'Per posizione e notifiche serve un indirizzo HTTPS.'}</p></div>
    <div className="paper"><h3>Posizione</h3><p>Avvia, attendi qualche rilevamento, blocca lo schermo per un minuto e riapri. Confronta gli orari: questo test non garantisce il funzionamento in background.</p><button className="primary" onClick={() => { if (running) { stop(); return; } if (!window.isSecureContext || !navigator.geolocation) { setMessage('Il browser non può rilevare la posizione. Verifica di usare una connessione HTTPS e un browser compatibile.'); return; } setRunning(true); watch.current = navigator.geolocation.watchPosition(position => { setSamples(previous => [{ time: new Date(position.timestamp).toLocaleTimeString('it-IT'), accuracy: Math.round(position.coords.accuracy), lat: position.coords.latitude.toFixed(5), lng: position.coords.longitude.toFixed(5) }, ...previous].slice(0, 10)); }, error => { setMessage(error.code === 1 ? 'La posizione non è autorizzata. Puoi modificare il permesso nelle impostazioni del browser.' : 'Posizione non rilevata. Controlla i permessi e riprova in un luogo con migliore ricezione.'); stop(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }); }}>{running ? 'Ferma prova posizione' : 'Avvia prova posizione'}</button>{samples.map((sample, index) => <p key={index} className="micro">{sample.time} · precisione ±{sample.accuracy} m<br />{sample.lat}, {sample.lng}</p>)}</div>
    {isGuide && <div className="paper"><h3>Notifiche push della guida</h3><p>{pushActive ? 'Questo dispositivo riceve gli avvisi per le nuove richieste.' : 'Attivale qui per ricevere sul telefono, anche a schermo bloccato, le nuove richieste di partecipazione.'}</p>{!pushAvailability() ? <p className="micro">Apri l’Area personale dall’icona sulla schermata Home e riprova con una connessione HTTPS.</p> : <div className="button-stack">{!pushActive ? <button className="primary" disabled={pushBusy} onClick={enablePush}>{pushBusy ? 'Attivazione…' : 'Attiva notifiche push'}</button> : <><button className="primary" disabled={pushBusy} onClick={testPush}>{pushBusy ? 'Invio…' : 'Invia una notifica di prova'}</button><button className="secondary" disabled={pushBusy} onClick={disablePush}>Disattiva su questo dispositivo</button></>}</div>}</div>}
    {message && <p role="status">{message}</p>}
  </>;
}
