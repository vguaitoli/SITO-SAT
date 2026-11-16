import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { supabase } from './supabase.js';

const pageSize = 50;
const messageColumns = 'id, author_id, author_name, body, created_at';

function messagePage(slug) {
  return supabase.from('sta_tour_messages').select(messageColumns).eq('tour_slug', slug)
    .order('created_at', { ascending: false }).order('id', { ascending: false });
}
const messageDate = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' });

export default function TourChat({ slug, userId }) {
  const [messages, setMessages] = useState([]);
  const [history, setHistory] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const retry = useRef(null);
  const thread = useRef(null);
  const followLatest = useRef(true);

  useEffect(() => {
    if (!supabase || !userId) return;
    const controller = new AbortController();
    let running = false;

    async function refresh() {
      if (running || document.visibilityState === 'hidden') return;
      running = true;
      try {
        const { data, error } = await messagePage(slug).limit(pageSize + 1).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw error;
        setMessages(items => {
          const newest = data.slice(0, pageSize).reverse();
          if (!newest.length) return [];
          const first = newest[0];
          const last = newest.at(-1);
          return [
            ...items.filter(item => item.created_at < first.created_at || item.created_at === first.created_at && item.id < first.id),
            ...newest,
            ...items.filter(item => item.created_at > last.created_at || item.created_at === last.created_at && item.id > last.id),
          ];
        });
        if (!data.length) setHistory(null);
        setHasMore(data.length > pageSize);
        setReadError('');
      } catch {
        if (!controller.signal.aborted) setReadError('Impossibile aggiornare la chat. L’app riproverà tra poco.');
      } finally {
        running = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 4000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [slug, userId]);

  const latestId = messages.at(-1)?.id;
  useEffect(() => {
    if (thread.current && followLatest.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [latestId]);

  async function loadEarlier() {
    const first = history?.items[0] || messages[0];
    if (!first || loadingHistory) return;
    followLatest.current = false;
    setLoadingHistory(true);
    setHistoryError('');
    try {
      const { data, error } = await messagePage(slug)
        .or(`created_at.lt.${first.created_at},and(created_at.eq.${first.created_at},id.lt.${first.id})`)
        .limit(pageSize + 1);
      if (error) throw error;
      setHistory(previous => ({
        items: [...data.slice(0, pageSize).reverse(), ...(previous?.items || [])],
        hasMore: data.length > pageSize,
      }));
    } catch {
      setHistoryError('Impossibile caricare i messaggi precedenti. Riprova.');
    } finally {
      setLoadingHistory(false);
    }
  }

  async function send(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    const id = retry.current?.body === body ? retry.current.id : crypto.randomUUID();
    retry.current = { id, body };
    setSending(true);
    setSendError('');
    try {
      const { data, error } = await supabase.rpc('sta_send_tour_message', { p_id: id, p_tour_slug: slug, p_body: body });
      if (error) throw error;
      followLatest.current = true;
      setMessages(items => items.some(item => item.id === id) ? items : [...items, data]);
      if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
      setDraft('');
      retry.current = null;
    } catch (error) {
      setSendError(error?.code === '42501'
        ? 'La chat è riservata ai partecipanti confermati e alle guide assegnate.'
        : 'Impossibile confermare l’invio. Il testo è ancora qui: premi Invia per riprovare.');
    } finally {
      setSending(false);
    }
  }

  if (!supabase || !userId) return <p className="notice">Accedi al tuo account per usare la chat condivisa del tour.</p>;

  const visible = [...new Map([...(history?.items || []), ...messages].map(item => [item.id, item])).values()];
  return <section className="tour-chat" aria-label="Chat del gruppo">
    {readError && <p role="status" className="notice">{readError}</p>}
    {loading && <p role="status">Apertura della chat…</p>}
    {!loading && !readError && !messages.length && <div className="group-empty"><MessageCircle size={28} /><h3>La conversazione comincia qui</h3><p>Scrivi alle guide e agli altri partecipanti del tour.</p></div>}
    {(history?.hasMore ?? hasMore) && <button className="secondary" type="button" onClick={loadEarlier} disabled={loadingHistory}>{loadingHistory ? 'Caricamento…' : 'Carica messaggi precedenti'}</button>}
    {historyError && <p role="alert" className="notice">{historyError}</p>}
    {messages.length > 0 && <ol className="tour-chat-thread" ref={thread} onScroll={event => {
      const list = event.currentTarget;
      followLatest.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
    }}>
      {visible.map(item => <li key={item.id} className={item.author_id === userId ? 'own-message' : ''}>
        <div><strong>{item.author_id === userId ? 'Tu' : item.author_name}</strong><time dateTime={item.created_at}>{messageDate.format(new Date(item.created_at))}</time></div>
        <p>{item.body}</p>
      </li>)}
    </ol>}
    <form className="group-compose" onSubmit={send}>
      <label htmlFor="tour-chat-text">Messaggio al gruppo</label>
      <textarea id="tour-chat-text" rows={2} maxLength={2000} placeholder="Scrivi un messaggio…" value={draft} readOnly={sending} onChange={event => setDraft(event.target.value)} />
      {sendError && <p role="alert" className="notice">{sendError}</p>}
      <button className="primary" type="submit" disabled={sending || !draft.trim()}><Send size={17} />{sending ? 'Invio…' : 'Invia'}</button>
    </form>
  </section>;
}
