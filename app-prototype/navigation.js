/** Resolve the parent page, never a previous operation. Local editors handle their own back event first. */
export function parentPanel({ tab, detail, bookingTour, activeOverview, tripOverview, tripTab }) {
  if (bookingTour) return { bookingTour: null };
  if (detail) return { detail: null };
  if (tab === 'active' && !activeOverview) return tripTab !== 'Riepilogo' ? { tripTab: 'Riepilogo' } : { activeOverview: true };
  if (tab === 'trips' && !tripOverview) return { tripOverview: true };
  const parents = {
    foryou: 'home', likes: 'profile', 'profile-settings': 'profile', 'edit-profile': 'profile-settings',
    checklists: 'profile', rewards: 'profile', 'device-test': 'profile-settings', guide: 'profile-settings',
    customers: 'guide', feedback: 'profile', 'organizer-updates': 'guide', 'organizer-chat': 'guide',
    'vehicle-icons': 'profile-settings', access: 'start', updates: 'start',
  };
  if (tab === 'reuse-checklist') return { tab: 'active', activeOverview: false, tripTab: 'Preparazione' };
  return { tab: parents[tab] || 'start' };
}
