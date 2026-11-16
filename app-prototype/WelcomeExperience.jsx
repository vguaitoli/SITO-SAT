import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Compass, Sparkles, Flag, History, User, X } from 'lucide-react';

const steps = [
  { target: 'home', Icon: Compass, label: 'ESPLORA', title: 'Scegli la tua prossima avventura.', text: 'Tutte le partenze STA, in un unico posto. Apri un tour e scopri date, programma e requisiti.' },
  { target: 'foryou', Icon: Sparkles, label: 'IL TUO MEZZO, LA TUA STRADA', title: 'Trova i tour per il tuo mezzo.', text: 'Salva i tuoi mezzi nel garage. Da Tour apri “Per te” per trovare le categorie che ti interessano; il cuore conserva i tuoi preferiti.' },
  { target: 'active', Icon: Flag, label: 'PREPARATI E PARTI', title: 'Pronto a partire, insieme.', text: 'Quando STA conferma la richiesta, trovi tutto in “Il mio tour”: preparazione, programma, pernottamenti e spazio del gruppo.' },
  { target: 'trips', Icon: History, label: 'CONSERVA I RICORDI', title: 'Il tour finisce. I ricordi restano.', text: 'In “I miei viaggi” ritrovi i tour conclusi e gli album del gruppo.' },
  { target: 'profile', Icon: User, label: 'IL TUO SPAZIO', title: 'Il tuo spazio, prima e dopo il tour.', text: 'Ritrova garage, preferiti e checklist. Da “Gestisci profilo” aggiorni i dati, scegli le comunicazioni e cambi tema.' },
];

export default function WelcomeExperience({ logo, replay, onTarget, onBusy, skipIntro = false }) {
  const [intro, setIntro] = useState(!skipIntro);
  const [step, setStep] = useState(0);
  const [show, setShow] = useState(() => { if (skipIntro) return false; try { return localStorage.getItem('sta-prototype:tutorial-v1') !== 'done'; } catch { return true; } });
  const panel = useRef(null);
  const previousReplay = useRef(replay);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 400 : 1500);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => { if (replay !== previousReplay.current) { previousReplay.current = replay; setStep(0); setShow(true); setIntro(false); } }, [replay]);
  const active = !intro && show;
  useEffect(() => { onBusy(intro || show); }, [intro, show, onBusy]);
  useEffect(() => { onTarget(active ? steps[step].target : ''); return () => onTarget(''); }, [active, step, onTarget]);
  useEffect(() => {
    if (!intro && !show) return;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (active) panel.current?.focus();
    return () => { document.body.style.overflow = overflow; if (previous instanceof HTMLElement) previous.focus(); };
  }, [intro, show, active, step]);
  function close() { try { localStorage.setItem('sta-prototype:tutorial-v1', 'done'); } catch { /* Still usable without storage. */ } setShow(false); }
  if (intro) return <div className="sta-intro" role="status" aria-label="Benvenuto in Sardegna Trail Avventura"><div className="sta-intro-mark"><img src={logo} alt="Sardegna Trail Avventura" /></div><div className="sta-intro-copy"><strong>SARDEGNA TRAIL AVVENTURA</strong><p>Non visitare la Sardegna. Vivila.</p></div><span className="sta-intro-line" aria-hidden="true" /></div>;
  if (!show) return null;
  const { Icon, label, title, text } = steps[step];
  return <div className="sta-walkthrough" onKeyDown={event => {
    if (event.key === 'Escape') close();
    if (event.key === 'Tab') { const buttons = [...panel.current.querySelectorAll('button')]; const first = buttons[0]; const last = buttons[buttons.length - 1]; if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }
  }}>
    <section className="sta-welcome-card" role="dialog" aria-modal="true" aria-labelledby="welcome-title" aria-describedby="welcome-description" ref={panel} tabIndex={-1}>
      <div className="sta-welcome-top"><span>PRIMA DI PARTIRE</span><button onClick={close} aria-label="Salta il tutorial"><X size={20} /></button></div>
      <div className="sta-welcome-symbol" aria-hidden="true"><Icon size={30} strokeWidth={1.4} /></div>
      <div key={step} className="sta-welcome-content"><span className="eyebrow">{label}</span><h2 id="welcome-title">{title}</h2><p id="welcome-description">{text}</p></div>
      <div className="sta-welcome-progress" aria-label={`Passaggio ${step + 1} di ${steps.length}`}>{steps.map((item, index) => <span key={item.target} className={index === step ? 'active' : index < step ? 'done' : ''} />)}</div>
      <div className="sta-welcome-actions"><button className="sta-welcome-back" onClick={step ? () => setStep(step - 1) : close}>{step ? 'Indietro' : 'Salta'}</button><button className="primary" onClick={() => step === steps.length - 1 ? close() : setStep(step + 1)}>{step === steps.length - 1 ? 'Inizia a esplorare' : 'Avanti'}<ArrowRight size={18} /></button></div>
      <p className="sta-welcome-footnote">{step + 1} / {steps.length} · Puoi rivedere la guida da Gestisci profilo.</p>
    </section>
  </div>;
}
