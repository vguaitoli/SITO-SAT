import { useState } from 'react';
import { supabase } from './supabase.js';

export default function ResetPassword({ onComplete, onCancel }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const result = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (result.error) setError(result.error.message);
    else { sessionStorage.removeItem('sta-reset-password'); onComplete(); }
  }
  return <><div className="page-heading"><h1>Scegli una nuova password</h1><p>Usala per accedere alla tua Area personale.</p></div><form className="booking-form" onSubmit={submit}><label>Nuova password<input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label>{error && <p role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Salvataggio…' : 'Salva la nuova password'}</button><button type="button" className="secondary" onClick={() => { sessionStorage.removeItem('sta-reset-password'); onCancel(); }}>Torna all’accesso</button></form></>;
}
