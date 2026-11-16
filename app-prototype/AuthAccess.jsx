import { useEffect, useRef, useState } from 'react';
import { MailCheck } from 'lucide-react';
import PrivacyNotice, { PRIVACY_VERSION } from './PrivacyNotice.jsx';
import { googleAccessEnabled, googleAccessPendingKey, rememberSessionEnabled, setRememberSession, supabase } from './supabase.js';
import staLogo from '../public/media/logo-sardegna-trail-avventura.png';
import googleLogo from './assets/google-g-logo.png';

export default function AuthAccess({ onBack, preview = false, googleError = false }) {
  const [register, setRegister] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(rememberSessionEnabled);
  const [privacyRead, setPrivacyRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmationEmail, setConfirmationEmail] = useState(preview ? 'nome@example.com' : '');
  const confirmationHeading = useRef(null);

  useEffect(() => {
    if (confirmationEmail) {
      window.scrollTo(0, 0);
      confirmationHeading.current?.focus({ preventScroll: true });
    }
  }, [confirmationEmail]);

  async function submit(event) {
    event.preventDefault();
    if (!supabase) { setError('Accesso online non configurato.'); return; }
    if (register && !privacyRead) { setError('Leggi l’informativa privacy e conferma la presa visione.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      if (!register) setRememberSession(remember);
      const result = register
        ? await supabase.auth.signUp({ email: email.trim(), password, options: {
          data: { full_name: `${firstName.trim()} ${lastName.trim()}`, privacy_version: PRIVACY_VERSION },
          emailRedirectTo: window.location.origin,
        } })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (register && !result.data.session) {
        setPassword('');
        setConfirmationEmail(email.trim());
      }
    } catch (cause) {
      setError(cause.message || 'Accesso non riuscito. Riprova.');
    } finally { setBusy(false); }
  }

  async function requestPasswordReset() {
    if (!supabase) { setError('Accesso online non configurato.'); return; }
    if (!email.trim()) { setError('Inserisci prima la tua email.'); return; }
    setBusy(true); setError(''); setMessage('');
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
    if (resetError) setError(resetError.message);
    else setMessage('Se l’indirizzo è registrato, riceverai un link per impostare una nuova password.');
    setBusy(false);
  }

  async function signInWithGoogle() {
    if (!googleAccessEnabled || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      setRememberSession(remember);
      const { data, error: googleError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: new URL('/', window.location.origin).href, skipBrowserRedirect: true },
      });
      if (googleError || !data.url) throw googleError || new Error('Indirizzo di accesso mancante');
      sessionStorage.setItem(googleAccessPendingKey, '1');
      window.location.assign(data.url);
    } catch {
      sessionStorage.removeItem(googleAccessPendingKey);
      setError('Non siamo riusciti ad aprire l’accesso con Google. Riprova tra poco.');
      setBusy(false);
    }
  }

  if (confirmationEmail) return <section className="auth-success" aria-labelledby="auth-success-title">
    {preview && <p className="auth-success-preview">ANTEPRIMA · Nessun account creato, nessuna email inviata</p>}
    <div className="auth-success-art" aria-hidden="true"><span className="auth-success-ring" /><img src={staLogo} alt="" /></div>
    <span className="auth-success-eyebrow">ACCOUNT CREATO</span>
    <h1 id="auth-success-title" ref={confirmationHeading} tabIndex={-1}>Grazie per esserti unito a noi.</h1>
    <div className="auth-success-message" role="status">
      <MailCheck size={25} strokeWidth={1.8} aria-hidden="true" />
      <div><strong>Controlla la tua email</strong><p>Ti abbiamo inviato un link per verificare l’indirizzo <b>{confirmationEmail}</b>. Aprilo per attivare il tuo account.</p></div>
    </div>
    <p className="auth-success-hint">Non vedi il messaggio? Controlla anche nella posta indesiderata. Dopo la verifica potrai accedere e scegliere il tuo prossimo tour.</p>
    <button className="primary auth-success-action" onClick={() => { setConfirmationEmail(''); setRegister(false); setMessage(''); }}>Ho verificato l’email · Accedi</button>
    <button className="auth-success-back" onClick={onBack}>Torna ai tour</button>
  </section>;

  return <><button className="back" onClick={onBack}>← Torna ai tour</button>
    <div className="page-heading"><h1>{register ? 'Crea il tuo account' : 'Accedi alla tua area personale'}</h1><p>Il tuo garage, i tour e i ricordi di ogni viaggio.</p></div>
    <div className="layout-picker"><button type="button" aria-pressed={!register} className={!register ? 'active' : ''} onClick={() => { setRegister(false); setError(''); }}>Accedi</button><button type="button" aria-pressed={register} className={register ? 'active' : ''} onClick={() => { setRegister(true); setError(''); }}>Registrati</button></div>
    <form className="booking-form" onSubmit={submit}>
      {googleAccessEnabled && <>
        <button type="button" className="auth-google" disabled={busy} onClick={signInWithGoogle}>
          <img src={googleLogo} width="18" height="18" alt="" />
          {register ? 'Registrati con Google' : 'Accedi con Google'}
        </button>
        {googleError && <p role="status">L’accesso con Google non è stato completato. Puoi riprovare.</p>}
        <p className="auth-divider"><span>Oppure usa la tua email</span></p>
      </>}
      {register && <><label>Nome<input required autoComplete="given-name" value={firstName} onChange={event => setFirstName(event.target.value)} /></label><label>Cognome<input required autoComplete="family-name" value={lastName} onChange={event => setLastName(event.target.value)} /></label></>}
      <label>Email<input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label>Password<input type="password" required minLength={8} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} /></label>
      {!register && <label className="auth-remember"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /><span><strong>Ricordami su questo dispositivo</strong><small>Resterai collegato anche dopo aver chiuso il browser. Non salviamo la password.</small></span></label>}
      {register && <><PrivacyNotice /><label className="marketing-choice"><input type="checkbox" required checked={privacyRead} onChange={event => setPrivacyRead(event.target.checked)} /><span>Ho letto l’informativa privacy · obbligatorio</span></label><p className="micro">Newsletter e comunicazioni promozionali sono facoltative. Potrai sceglierle in Gestisci profilo.</p></>}
      {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Attendi…' : register ? 'Crea account' : 'Accedi'}</button>
      {!register && <button type="button" className="secondary" disabled={busy} onClick={requestPasswordReset}>Password dimenticata?</button>}
    </form></>;
}
