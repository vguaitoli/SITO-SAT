import { ArrowRight, Check, Compass, List, MapPin, Users, Image } from 'lucide-react';
import journeyPhoto from './media/sardegna-offroad-ia.jpg';

export default function AppHome({ signedIn, live, onTours, onProfile, onChecklists }) {
  return <div className="sta-home">
    <section className="sta-home-hero">
      <figure><img src={journeyPhoto} alt="Scena illustrativa di motociclisti in sosta tra le colline della Sardegna" fetchPriority="high" /><figcaption>Immagine generata con IA</figcaption></figure>
      <div className="sta-home-hero-copy">
        <span className="sta-home-hero-tag"><MapPin size={13} />SARDEGNA · OFF-ROAD</span>
        <h1>La strada finisce.<br /><em>L’avventura comincia.</em></h1>
        <p>Scopri la Sardegna con chi la vive.</p>
        <div className="sta-home-hero-actions">
          <button className="primary sta-home-tour-cta" onClick={onTours}>Esplora i tour<ArrowRight size={16} /></button>
          <button className="sta-home-checklist-cta" onClick={onChecklists}><List size={17} />Checklist</button>
        </div>
      </div>
    </section>
    <section className="home-checklist-feature" aria-labelledby="home-checklist-title">
      <div className="home-checklist-copy">
        <span className="expedition-kicker"><List size={16} />PRIMA DI PARTIRE</span>
        <h2 id="home-checklist-title">La tua checklist</h2>
        <p>Crea una lista per il tuo mezzo e riusala ai prossimi tour. Non serve prenotare.</p>
      </div>
      <div className="home-checklist-sample" aria-label="Esempio di checklist: documenti pronti, attrezzatura da preparare">
        <span>ESEMPIO</span>
        <span><i className="sample-checked"><Check size={11} /></i>Documenti</span>
        <span><i />Attrezzatura</span>
      </div>
      <button className="home-checklist-open" onClick={onChecklists}>Apri le checklist<ArrowRight size={18} /></button>
    </section>
    <section className="sta-home-about">
      <span className="eyebrow">IL MONDO STA</span>
      <h2>Il viaggio comincia<br />prima della partenza.</h2>
      <p>Siamo Sardegna Trail Avventura. Portiamo persone e passione per l’off-road sui sentieri della nostra isola. Questa app è il tuo compagno di viaggio: prepara ciò che serve, ritrova il gruppo e conserva i ricordi del ritorno.</p>
    </section>
    <section className="sta-home-steps" aria-label="Prima durante e dopo il viaggio">
      <article><span className="sta-home-step-number">01</span><div><span className="eyebrow">PRIMA</span><h3>Prepara il tuo viaggio.</h3><p>Salva i tuoi mezzi, scegli un tour e crea la tua checklist. Puoi iniziare la lista anche senza una prenotazione.</p><button className="sta-home-text-link" onClick={onChecklists}>Crea la tua checklist<ArrowRight size={16} /></button></div><List size={21} /></article>
      <article><span className="sta-home-step-number">02</span><div><span className="eyebrow">DURANTE</span><h3>Resta vicino al gruppo.</h3><p>Consulta ritrovo e pernottamenti e scrivi alle guide e agli altri partecipanti nella chat del tour.</p></div><Users size={21} /></article>
      <article><span className="sta-home-step-number">03</span><div><span className="eyebrow">DOPO</span><h3>Ritrova i tuoi ricordi.</h3><p>In I miei viaggi ritrovi l’album e la chat dei tour conclusi.</p></div><Image size={21} /></article>
    </section>
    <section className="sta-home-account"><Compass size={26} /><h2>{signedIn ? 'Il tuo spazio è pronto.' : 'Fai spazio alla prossima avventura.'}</h2><p>{signedIn ? 'Garage e richieste di partecipazione ti aspettano nel profilo.' : 'Crea un profilo per salvare i mezzi e richiedere di partecipare ai tour.'}</p><button className="secondary" onClick={onProfile}>{signedIn ? 'Apri il profilo' : 'Crea il tuo profilo'}<ArrowRight size={17} /></button><span className="sta-home-demo"><Check size={13} />{live ? 'Le richieste vengono confermate da STA.' : 'Anteprima locale.'}</span></section>
  </div>;
}
