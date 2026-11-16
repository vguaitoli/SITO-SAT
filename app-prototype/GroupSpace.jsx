import { useEffect, useRef, useState } from 'react';
import { Image, Upload, Users, Download, Expand, X } from 'lucide-react';
import TourChat from './TourChat.jsx';
import { readTourMedia, saveTourMedia } from './local-media.js';
import { MEDIA_BATCH_LIMIT, MEDIA_FILE_LIMIT, loadOnlineTourMedia, uploadOnlineTourMedia, validateTourMedia } from './tour-media.js';

const isVideo = file => file.type.startsWith('video/');

function MediaPreview({ item, onOpen }) {
  const [unavailable, setUnavailable] = useState(false);
  return <figure className="group-media-item">
    {unavailable ? <div className="media-fallback"><Image size={26} /><p>Anteprima non disponibile per questo formato.</p></div> : item.type.startsWith('video/') ? <div className="media-thumbnail"><video src={item.url} controls playsInline preload="metadata" onError={() => setUnavailable(true)} aria-label={item.name} /><button className="media-expand" type="button" onClick={event => onOpen(item, event.currentTarget)} aria-label={`Apri ${item.name} a tutto schermo`}><Expand size={18} /></button></div> : <button className="media-thumbnail" type="button" onClick={event => onOpen(item, event.currentTarget)} aria-label={`Apri ${item.name} a tutto schermo`}><img src={item.url} alt={item.name} loading="lazy" onError={() => setUnavailable(true)} /><span className="media-expand" aria-hidden="true"><Expand size={18} /></span></button>}
    <figcaption><button type="button" onClick={event => onOpen(item, event.currentTarget)}>Caricata da {item.uploaderName || 'Partecipante STA'}</button><a href={item.url} download={item.name} aria-label={`Scarica ${item.name}`}><Download size={18} /></a></figcaption>
  </figure>;
}

export default function GroupSpace({ tour, completed, userId = '', uploaderName = '', onlineMedia = false, initialSection = 'Chat', onSectionChange = (value) => { void value; } }) {
  const [section, setSection] = useState(initialSection === 'Avvisi' ? 'Chat' : initialSection);
  const [media, setMedia] = useState([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [pendingVideos, setPendingVideos] = useState(null);
  const [retryFiles, setRetryFiles] = useState([]);
  const [openMedia, setOpenMedia] = useState(null);
  const mediaDialogRef = useRef(null);
  const mediaTriggerRef = useRef(null);

  function openPreview(item, trigger) {
    mediaTriggerRef.current = trigger;
    setOpenMedia(item);
  }

  useEffect(() => {
    if (!openMedia) return undefined;
    const dialog = mediaDialogRef.current;
    if (!dialog) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      mediaTriggerRef.current?.focus({ preventScroll: true });
    };
  }, [openMedia]);

  useEffect(() => {
    let active = true;
    const urls = [];
    setLoading(true);
    const source = onlineMedia ? loadOnlineTourMedia(tour.slug) : readTourMedia(tour.slug);
    source.then(items => {
      if (!active) return;
      setMedia(onlineMedia ? items : items.map(item => { const url = URL.createObjectURL(item.blob); urls.push(url); return { ...item, uploaderName: item.uploaderName || 'Tu', url }; }));
    }).catch(() => { if (active) setError(onlineMedia ? 'Impossibile aprire l’album online. Riprova tra poco.' : 'Impossibile aprire l’album locale. Riprova con un browser che consenta l’archiviazione sul dispositivo.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [tour.slug, revision, onlineMedia]);

  async function upload(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    setFeedback(''); setError('');
    if (!files.length) return;
    const validationError = onlineMedia ? validateTourMedia(files) : (files.length > MEDIA_BATCH_LIMIT || files.some(file => !/^(image|video)\//.test(file.type) || file.size > 40 * 1024 * 1024) ? `Scegli fino a ${MEDIA_BATCH_LIMIT} foto o video alla volta, massimo 40 MB ciascuno nella prova locale.` : '');
    if (validationError) { setError(`${validationError} Nessun file è stato aggiunto.`); return; }
    // I video conservano il luogo di ripresa: chi carica sceglie prima di inviarli.
    if (onlineMedia && files.some(isVideo)) { setPendingVideos(files); return; }
    await send(files);
  }

  async function send(files) {
    setPendingVideos(null); setRetryFiles([]);
    setFeedback(''); setError('');
    if (!files.length) return;
    setBusy(true);
    try {
      if (!onlineMedia) {
        await saveTourMedia(tour.slug, uploaderName, files);
        setRevision(value => value + 1);
        setFeedback(`${files.length} ${files.length === 1 ? 'file aggiunto' : 'file aggiunti'} nell’album locale del tour.`);
        return;
      }
      const { uploaded, failed } = await uploadOnlineTourMedia(tour.slug, userId, uploaderName, files);
      if (uploaded.length) {
        setRevision(value => value + 1);
        setFeedback(`${uploaded.length} ${uploaded.length === 1 ? 'file aggiunto' : 'file aggiunti'} nell’album condiviso del tour.`);
      }
      if (failed.length) {
        const shown = failed.slice(0, 5).map(item => `${item.file.name} (${item.reason})`).join('; ');
        const others = failed.length > 5 ? ` e altri ${failed.length - 5}` : '';
        setError(`${failed.length === 1 ? 'Un file non è stato caricato' : `${failed.length} file non sono stati caricati`}: ${shown}${others}.${uploaded.length ? ' Gli altri sono già nell’album: riprova solo questi.' : ''}`);
        setRetryFiles(failed.map(item => item.file));
      }
    } catch (uploadError) { setError(`Caricamento non riuscito. I file non sono stati aggiunti${onlineMedia ? `: ${uploadError.message}` : ': controlla lo spazio disponibile del browser e riprova.'}`); }
    finally { setBusy(false); }
  }

  const pendingVideoCount = pendingVideos?.filter(isVideo).length || 0;
  const pendingPhotos = pendingVideos?.filter(file => !isVideo(file)) || [];
  const videoNotice = pendingVideos && <div className="notice" role="alertdialog" aria-labelledby="video-location-title">
    <p id="video-location-title"><strong>{pendingVideoCount === 1 ? 'Hai scelto un video.' : `Hai scelto ${pendingVideoCount} video.`}</strong> I video possono contenere il luogo in cui sono stati girati, visibile a chi li scarica dall’album. Dalle foto la posizione viene tolta automaticamente.</p>
    <div className="media-upload-choice">
      <button className="primary" type="button" onClick={() => send(pendingVideos)}>Carica anche i video</button>
      {pendingPhotos.length > 0 && <button className="secondary" type="button" onClick={() => send(pendingPhotos)}>Carica solo le foto</button>}
      <button className="secondary" type="button" onClick={() => setPendingVideos(null)}>Annulla</button>
    </div>
  </div>;
  const retryControl = retryFiles.length > 0 && !busy && <button className="secondary media-retry" type="button" onClick={() => send(retryFiles)}>Riprova {retryFiles.length === 1 ? 'il file non caricato' : `i ${retryFiles.length} file non caricati`}</button>;

  const uploadControl = <label className={`media-upload ${busy ? 'disabled' : ''}`}><Upload size={20} /><span>{busy ? 'Salvataggio…' : completed ? 'Aggiungi' : 'Aggiungi foto o video'}</span><input type="file" accept="image/*,video/*" multiple onChange={upload} disabled={busy} className="sr-only" aria-label="Aggiungi foto o video al gruppo" /></label>;

  return <section className={`group-space ${completed ? 'archived-group' : ''}`}>
    {!completed && <><div className="group-lifetime"><Users size={19} /><div><strong>{completed ? 'Il tour è concluso. Il gruppo continua.' : 'Il gruppo resta, anche dopo il tour.'}</strong><p>Messaggi e ricordi, raccolti nello stesso viaggio.</p></div></div>
    <div className="group-demo-note">{onlineMedia ? 'Chat e album sono riservati ai partecipanti confermati e alle guide assegnate.' : 'Prova locale: i file restano in questo browser. Cancellare i dati del browser li rimuove; conserva gli originali.'}</div></>}
    <div className="journey-tabs" aria-label="Sezioni del gruppo">{(completed ? ['Foto e video', 'Chat'] : ['Chat', 'Foto e video']).map(label => <button key={label} className={section === label ? 'active' : ''} aria-pressed={section === label} onClick={() => { setSection(label); onSectionChange(label); setError(''); setFeedback(''); }}>{label}</button>)}</div>
    {error && <p role="alert" className="notice">{error}</p>}{feedback && <p role="status" className="group-feedback">{feedback}</p>}{videoNotice}{retryControl}
    {section === 'Chat' && <>
      {!completed && <h2 className="group-section-title">La conversazione del gruppo</h2>}
      <TourChat key={tour.slug + userId} slug={tour.slug} userId={userId} />
    </>}
    {section === 'Foto e video' && <>
      <div className="album-heading"><div>{!completed && <h2 className="group-section-title">L’album del tour</h2>}<p>{media.length} {media.length === 1 ? 'ricordo' : 'ricordi'}</p></div>{completed ? uploadControl : <Image size={22} />}</div>
      {!completed && <>{uploadControl}<p className="micro">Fino a {MEDIA_BATCH_LIMIT} file per volta, massimo {Math.round(MEDIA_FILE_LIMIT / 1024 / 1024)} MB ciascuno{onlineMedia ? '. Album privato condiviso con il gruppo; dalle foto la posizione viene tolta prima del caricamento.' : ' nella prova locale.'}</p></>}
      {loading ? <p role="status">Apertura dell’album…</p> : !media.length ? <div className="group-empty"><Image size={30} /><h3>Il vostro album comincia qui.</h3><p>Aggiungi foto e video per ritrovarli nell’album del tour.</p></div> : <div className="group-media-grid">{media.map(item => <MediaPreview key={item.id} item={item} onOpen={openPreview} />)}</div>}
    </>}
    {completed && section === 'Foto e video' && <details className="archive-storage-note"><summary>Come funziona l’album</summary><p>{onlineMedia ? 'Foto e video restano nell’album privato, accessibile ai partecipanti confermati e alle guide assegnate.' : 'I file restano in questo browser. Conserva gli originali prima di cancellare i dati del browser.'} Puoi aggiungere fino a {MEDIA_BATCH_LIMIT} file per volta, massimo {Math.round((onlineMedia ? MEDIA_FILE_LIMIT : 40 * 1024 * 1024) / 1024 / 1024)} MB ciascuno.</p></details>}
    {openMedia && <dialog ref={mediaDialogRef} className="media-lightbox" aria-label={`Visualizzazione di ${openMedia.name}`} onCancel={event => { event.preventDefault(); setOpenMedia(null); }} onClick={() => setOpenMedia(null)}>
      <div className="media-lightbox-bar" onClick={event => event.stopPropagation()}><span>Caricata da {openMedia.uploaderName || 'Partecipante STA'}</span><div><a href={openMedia.url} download={openMedia.name} aria-label={`Scarica ${openMedia.name}`}><Download size={20} /></a><button autoFocus type="button" onClick={() => setOpenMedia(null)} aria-label="Chiudi visualizzazione"><X size={24} /></button></div></div>
      <div className="media-lightbox-content" onClick={event => event.stopPropagation()}>{openMedia.type.startsWith('video/') ? <video src={openMedia.url} controls autoPlay playsInline aria-label={openMedia.name} /> : <img src={openMedia.url} alt={openMedia.name} />}</div>
    </dialog>}
  </section>;
}
