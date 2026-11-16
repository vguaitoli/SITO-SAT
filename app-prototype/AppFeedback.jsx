import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

const categories = {
  suggestion: 'Consiglio',
  feature: 'Nuova funzionalità',
  issue: 'Qualcosa non funziona',
  other: 'Altro',
};

export default function AppFeedback({ userId }) {
  const [category, setCategory] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');

  async function send(event) {
    event.preventDefault();
    if (!userId || status === 'sending' || !category || message.trim().length < 5) return;
    setStatus('sending');
    const { error } = await supabase.from('sta_app_feedback').insert({ user_id: userId, category, message: message.trim() });
    if (error) {
      setStatus('error');
      return;
    }
    setCategory('');
    setMessage('');
    setStatus('sent');
  }

  return <>
    <div className="page-heading"><h1>Feedback</h1><p>Raccontaci cosa possiamo migliorare nell’app.</p></div>
    <form className="paper booking-form" onSubmit={send}>
      <fieldset disabled={!userId || status === 'sending'}>
        <legend>Che tipo di feedback vuoi inviare?</legend>
        {Object.entries(categories).map(([value, label]) => <label className="app-feedback-option" key={value}>
          <input type="radio" name="category" value={value} checked={category === value} onChange={() => { setCategory(value); setStatus(''); }} required />{label}
        </label>)}
      </fieldset>
      <label>Messaggio<textarea rows={5} minLength={5} maxLength={2000} required disabled={!userId || status === 'sending'} value={message} onChange={event => { setMessage(event.target.value); setStatus(''); }} placeholder="Se qualcosa non va, indicaci in quale schermata e cosa è successo." /></label>
      {status === 'sent' && <p role="status" className="save-feedback">Feedback ricevuto. Grazie!</p>}
      {status === 'error' && <p role="alert" className="notice">Invio non riuscito. Il messaggio è ancora qui, puoi riprovare.</p>}
      <button className="primary" type="submit" disabled={!userId || !category || message.trim().length < 5 || status === 'sending'}>{status === 'sending' ? 'Invio in corso…' : 'Invia feedback'}</button>
    </form>
  </>;
}

export function GuideFeedback() {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const request = new AbortController();
    async function load() {
      const response = await supabase.from('sta_app_feedback').select('id,category,message,created_at').order('created_at', { ascending: false }).limit(100).abortSignal(request.signal);
      if (!request.signal.aborted) setResult(response);
    }
    void load();
    return () => request.abort();
  }, []);

  return <>
    <div className="page-heading"><h1>Feedback ricevuti</h1><p>Gli ultimi 100 messaggi inviati dall’Area personale.</p></div>
    {!result && <p role="status">Caricamento…</p>}
    {result?.error && <p className="notice" role="alert">Impossibile caricare i feedback. Riapri questa sezione per riprovare.</p>}
    {result?.data?.length === 0 && <p>Nessun feedback ricevuto.</p>}
    {result?.data?.map(item => <article key={item.id} className="paper app-feedback-entry">
      <h2>{categories[item.category]}</h2>
      <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString('it-IT')}</time>
      <p>{item.message}</p>
    </article>)}
  </>;
}
