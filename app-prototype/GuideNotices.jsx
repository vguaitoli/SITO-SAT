import { Bell, Check } from 'lucide-react';

/** Guide announcements are operational: always visible, separate from preparation info. */
export default function GuideNotices({ notices, readIds, onRead }) {
  const unread = notices.filter(notice => !readIds.includes(notice.id));
  return <section className={`guide-notices ${unread.length ? 'has-unread' : ''}`} aria-label="Avvisi della guida">
    <div className="guide-notices-heading"><Bell size={18} /><h2>Avvisi della guida</h2>{unread.length > 0 && <span role="status">{unread.length} {unread.length === 1 ? 'nuovo' : 'nuovi'}</span>}</div>
    {!notices.length ? <p>Nessun avviso della guida.</p> : notices.map(notice => <article key={notice.id} className={readIds.includes(notice.id) ? 'notice-read' : ''}><strong>{notice.title}</strong><p>{notice.text}</p>{readIds.includes(notice.id) ? <small><Check size={14} />Letto</small> : <button onClick={() => onRead(notice.id)}>Segna come letto</button>}</article>)}
  </section>;
}
