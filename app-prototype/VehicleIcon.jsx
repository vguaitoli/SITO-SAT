import vehicleArtwork from './assets/vehicle-artwork-board-sepia.png';

/** Shared vehicle marks: the same drawing in catalogue, garage and booking. */
export function OutlineVehicleIcon({ type, size = 40 }) {
  const wheels = <><circle cx="13" cy="31" r="7" /><circle cx="49" cy="31" r="7" /><circle cx="13" cy="31" r="2" fill="currentColor" stroke="none" /><circle cx="49" cy="31" r="2" fill="currentColor" stroke="none" /></>;
  return <svg width={size} height={size} viewBox="0 0 64 44" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {type === 'Maxienduro' ? <>{wheels}<path d="m13 31 12-15 10 1 14 14M24 17l-5 14h17l-9-12M35 17l4-8h6l4 22M39 9l-1-5h6l3 8M20 14h12l4 3M9 21l10-2M41 20h11l5 4M28 22h9l-2 6h-8" /><path d="M8 31h10M45 31h8" strokeWidth="1" /></> : type === 'Enduro' ? <>{wheels}<path d="m13 31 14-15h9l13 15M27 16l-7 15h16l-8-12M37 16l3-9 6 1M40 7l-4-3M16 13h18l4 3M6 20l15-3M42 18h13l3 2M29 23h8l-2 5h-8" /><path d="M8 31h10M45 31h8" strokeWidth="1" /></> : type === 'Quad' ? <><rect x="7" y="25" width="10" height="14" rx="4" fill="currentColor" stroke="none" /><rect x="45" y="25" width="10" height="14" rx="4" fill="currentColor" stroke="none" /><path d="M12 26v-7h12l5 6h9l4-6h9v7M17 32h28M24 19l3-8h9l7 11M30 11l-2-5h8M20 17h-9M43 17h11M23 26h17l-3 6H26zM12 20l-6 3M50 20l8 3" /><path d="M21 35h21" /></> : type === 'SSV' ? <>{wheels}<path d="M6 25V19h9l7-13h22l8 15 6 4v6h-3M20 31h22M18 19h30M24 7l-2 12 8 9h11l6-9M34 7v12M21 5h25M29 25v-5h7v6M46 21l8 2M7 21h7" /></> : type === '4x4' ? <>{wheels}<path d="M5 27V15l9-3 5-8h24l6 14 9 3v10h-2M20 31h22M18 13h27M23 5l-3 8v12M34 5v20M45 14v11M23 21h5M37 21h4M6 17h8M53 23h5M7 11h9M18 2h26" /><path d="M5 24h8" /></> : <>{wheels}<path d="m13 31 11-16 11 16H13l14-9 9-7 13 16M24 15h12M24 15l-3-6h7M36 15l4-9h7M40 6l-2-3M25 19l6 9" /><path d="m27 17 5 9" strokeWidth="4" /><path d="m36 27-3 4 4-1-2 4" strokeWidth="1.3" /></>}
  </svg>;
}

export default function VehicleIcon({ type, size = 64 }) {
  const artworkPositions = {
    Maxienduro: '4.2% 17%', Enduro: '50.7% 17%', Quad: '97.1% 17%',
    SSV: '4.2% 66.8%', '4x4': '50.7% 66.8%', 'E-Bike': '97.1% 66.8%',
  };
  return <span className="vehicle-artwork" aria-hidden="true" style={{ width: size, height: size * 290 / 460, backgroundImage: `url(${vehicleArtwork})`, backgroundPosition: artworkPositions[type] || artworkPositions.Enduro }} />;
}

export function VehicleIconProposal() {
  return <><div className="page-heading"><h1>I mezzi, a colpo d’occhio.</h1><p>Una famiglia di icone per tour, garage e prenotazione.</p></div><div className="vehicle-icon-proposal">{['Maxienduro', 'Enduro', 'Quad', 'SSV', '4x4', 'E-Bike'].map(type => <article key={type}><VehicleIcon type={type} size={94} /><h2>{type}</h2><small>{type === 'Maxienduro' ? 'Cupolino e serbatoio alto' : type === 'Enduro' ? 'Leggera, senza cupolino' : type === 'Quad' ? 'Ruote larghe e manubrio' : type === 'SSV' ? 'Roll-bar aperto' : type === '4x4' ? 'Abitacolo chiuso e squadrato' : 'Telaio e batteria integrata'}</small></article>)}</div><p className="micro">Verde scuro e sabbia, senza fotografie. Stesse sagome nelle schede dei tour.</p></>;
}
