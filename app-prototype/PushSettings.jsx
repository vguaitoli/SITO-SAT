import { useEffect, useState } from 'react';
import { needsHomeScreenInstall, pushAvailability, pushSubscriptionActive, removePushSubscription, savePushSubscription, sendPush } from './push-notifications.js';

/**
 * Notifiche sul dispositivo, per clienti e guide.
 * Il cliente riceve l'esito delle proprie richieste; la guida anche le nuove richieste.
 */
export default function PushSettings({ userId, isGuide }) {
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const available = pushAvailability();
  const installFirst = !available && needsHomeScreenInstall();

  useEffect(() => {
    let mounted = true;
    pushSubscriptionActive().then(value => { if (mounted) setActive(value); }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  async function run(action) {
    setBusy(true); setMessage('');
    try { await action(); } catch (error) { setMessage(error.message || 'Operazione non riuscita. Riprova.'); }
    finally { setBusy(false); }
  }

  const enable = () => run(async () => {
    await savePushSubscription(userId);
    setActive(true);
    setMessage('Notifiche attive su questo dispositivo.');
  });
  const disable = () => run(async () => {
    await removePushSubscription(userId);
    setActive(false);
    setMessage('Notifiche disattivate su questo dispositivo.');
  });
  const test = () => run(async () => {
    const result = await sendPush({ type: 'test' });
    setMessage(result.sent ? 'Notifica di prova inviata.' : 'Questo dispositivo non risulta ancora iscritto: disattiva e riattiva le notifiche.');
  });

  const description = isGuide
    ? 'Ricevi sul telefono le nuove richieste di partecipazione e gli esiti delle tue richieste.'
    : 'Ricevi sul telefono la conferma, il rifiuto o l’annullamento delle tue richieste di partecipazione.';

  return <div className="push-settings">
    <div className="switch-label"><span>Notifiche su questo dispositivo<small>{description} Facoltativo.</small></span>
      {available && <input type="checkbox" role="switch" checked={active} disabled={busy} onChange={event => (event.target.checked ? enable() : disable())} aria-label="Notifiche su questo dispositivo" />}
    </div>
    {installFirst && <p className="micro">Su iPhone e iPad le notifiche arrivano solo all’app aggiunta alla schermata Home: in Safari tocca Condividi, poi «Aggiungi alla schermata Home», e apri l’app da lì.</p>}
    {!available && !installFirst && <p className="micro">Questo browser non supporta le notifiche dell’Area personale.</p>}
    {available && active && <button className="secondary" type="button" onClick={test} disabled={busy}>Invia una notifica di prova</button>}
    {message && <p className="micro" role="status">{message}</p>}
  </div>;
}
