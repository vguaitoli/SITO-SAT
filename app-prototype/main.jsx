import AppHome from './AppHome.jsx';
import AppFeedback from './AppFeedback.jsx';
import { parentPanel } from './navigation.js';
import BookingApproval from './BookingApproval.jsx';
import { transitionBooking, bookingStatuses } from './booking-lifecycle.js';
import { bookingConfirmation, bookingDecision } from './booking-confirmation.js';
import SectionHelp from './SectionHelp.jsx';
import WelcomeExperience from './WelcomeExperience.jsx';
import { tourStays } from './tour-stays.js';
import { clearAccountMedia } from './local-media.js';
import PrivacyNotice, { PRIVACY_VERSION } from './PrivacyNotice.jsx';
import PassengerNotice from './PassengerNotice.jsx';
import VehicleIcon, { VehicleIconProposal } from './VehicleIcon.jsx';
import staLogo from '../public/media/logo-sardegna-trail-avventura.png';
import { CustomerPanel } from './AccountAccess.jsx';
import AuthAccess from './AuthAccess.jsx';
import ResetPassword from './ResetPassword.jsx';
import { supabase, googleAccessPendingKey, acknowledgePrivacy, confirmPrivacyUpdate, lastPrivacyVersion, loadAccount, saveProfile, syncVehicles, createBooking, changeBooking, savePreferences } from './supabase.js';
import DeviceTest from './DeviceTest.jsx';
import TourUpdates from './TourUpdates.jsx';
import { downloadTourCalendar } from './calendar.js';
import TourAccommodation from './TourAccommodation.jsx';
import { AccountEditor, BookingForm } from './BookingFlow.jsx';
import LiveGuidePanel from './LiveGuidePanel.jsx';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpRight, ArrowLeft, ArrowRight, Sun, Moon, Bell, Check, ChevronRight, Compass, Flag, Gift, Sparkles, Image, MapPin, MessageSquare, Plus, Settings, List, LayoutGrid, CalendarDays, History, Heart, House, User, Users, X } from 'lucide-react';
import eventCatalog from '../content/events/index.json';
import { appEvents, appEventPartners } from './app-events.js';
import { tripHistory } from './trip-history.js';
import ChecklistLibrary, { ChecklistPicker, ChecklistEntryPanel, ItemCategoryField, keepChecklistEntryVisible } from './ChecklistLibrary.jsx';
import GuideNotices from './GuideNotices.jsx';
import TourChat from './TourChat.jsx';
import GroupSpace from './GroupSpace.jsx';
import galluraPhoto from './media/gallura-granite-dawn-ia.png';
import gallura4x4Photo from './media/gallura-4x4-ia.png';
import enduroTechnicalPhoto from './media/enduro-technical-ia.png';
import maxienduroJourneyPhoto from './media/maxienduro-journey-ia.png';
import quadGalluraPhoto from './media/quad-gallura-ia.webp';
import ssvGalluraPhoto from './media/ssv-gallura-ia.webp';
import { eventChecklist, legacyPreparation, reuseChecklist, mergePersonalChecklist, checklistOrigin, groupChecklistItems } from './preparation.js';
import { notifyNewBooking } from './booking-notifications.js';
import { sendPush } from './push-notifications.js';
import PushSettings from './PushSettings.jsx';
const catalogTours = [...eventCatalog.events.filter(event => !appEvents.some(extra => extra.slug === event.slug)).map(event => appEventPartners[event.slug]?.bookingOptions ? { ...event, bookingOptions: appEventPartners[event.slug].bookingOptions } : event), ...appEvents];
import './style.css';
import './expedition.css';

const categories = ['Maxienduro', 'Enduro', 'Quad', 'SSV', '4x4', 'E-Bike'];
const tourCovers = new Map([
  ['Maxienduro', maxienduroJourneyPhoto],
  ['Enduro', enduroTechnicalPhoto],
  ['Quad', quadGalluraPhoto],
  ['SSV', ssvGalluraPhoto],
  ['4x4', gallura4x4Photo],
]);

function tourCoverFor(type) {
  return tourCovers.get(type) ?? galluraPhoto;
}

const navigation = [ { id: 'start', Icon: House, label: 'Home' }, { id: 'home', Icon: Compass, label: 'Tour' }, { id: 'active', Icon: Flag, label: 'Il mio tour' }, { id: 'trips', Icon: History, label: 'I miei viaggi' }, { id: 'profile', Icon: User, label: 'Profilo' } ];
const journeySections = {
  Riepilogo: { Icon: Compass, title: 'Tutto il tour, a colpo d’occhio', copy: 'Stato della preparazione, accessi rapidi e informazioni essenziali.' },
  Preparazione: { Icon: List, title: 'Prepara ciò che serve', copy: 'Controlla la dotazione e completa la tua checklist personale.' },
  Programma: { Icon: CalendarDays, title: 'Le giornate del viaggio', copy: 'Consulta tappe e aggiornamenti pubblicati dalla guida.' },
  'Chat e foto': { Icon: Users, title: 'La chat e l’album del tour', copy: 'Scrivi al gruppo e ritrova le foto e i video del viaggio.' },
};

function JourneySectionIntro({ section }) {
  const item = journeySections[section] || journeySections.Riepilogo;
  const Icon = item.Icon;
  return <section className="journey-section-intro" aria-labelledby="journey-section-title">
    <span className="journey-section-mark"><Icon size={23} /></span>
    <div><span className="eyebrow">{section}</span><h2 id="journey-section-title">{item.title}</h2><p>{item.copy}</p></div>
  </section>;
}
const advice = [
  ['Il mezzo, prima di tutto', 'Controlla il mezzo seguendo il suo manuale. Per pneumatici, autonomia e dotazione specifica chiedi alla guida: i requisiti saranno definiti per ogni tour.'],
  ['Porta il necessario', 'Prepara i bagagli con la checklist. Aggiungi gli oggetti personali e verifica con STA cosa sarà già fornito dall’organizzazione.'],
  ['In gruppo, con il tuo passo', 'Leggi il briefing della guida prima della partenza. Ruoli, comportamento ai bivi e procedura in caso di separazione saranno indicati nel briefing del tour.'],
  ['Lasciamo spazio alla Sardegna', 'Rispetta le indicazioni delle guide, le persone che incontriamo e gli animali. Raccogli i tuoi rifiuti e lascia i luoghi come li hai trovati.'],
];

function useSaved(key, fallback) {
  const [value, update] = useState(() => {
    try { return JSON.parse(localStorage.getItem(`sta-prototype:${key}`) || 'null') ?? fallback; }
    catch { return fallback; }
  });
  const latest = useRef(value);
  function setValue(next) {
    const resolved = typeof next === 'function' ? next(latest.current) : next;
    latest.current = resolved;
    update(resolved);
    try { localStorage.setItem(`sta-prototype:${key}`, JSON.stringify(resolved)); } catch { /* Session remains usable without storage. */ }
  }
  return [value, setValue];
}

function unseenConfirmationId(bookings, userId) {
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(`sta-live-confirmations-seen:${userId}`) || '[]'); } catch { /* A failed browser store must not hide the confirmation. */ }
  return bookings.filter(item => item.userId === userId && item.status === 'confirmed' && !seen.includes(item.id))
    .sort((a, b) => (b.decidedAt || b.createdAt || '').localeCompare(a.decidedAt || a.createdAt || ''))[0]?.id || '';
}

function rememberConfirmation(userId, requestId) {
  if (!userId || !requestId) return;
  try {
    const key = `sta-live-confirmations-seen:${userId}`;
    const seen = JSON.parse(localStorage.getItem(key) || '[]');
    localStorage.setItem(key, JSON.stringify([...new Set([...seen, requestId])]));
  } catch { /* The dialog can still be closed if browser storage is unavailable. */ }
}

function App() {
  const [approvalRequestId, setApprovalRequestId] = useState('');
  const autoApprovalHandler = useRef(null);
  const [welcomeBusy, setWelcomeBusy] = useState(true);
  const [tutorialReplay, setTutorialReplay] = useState(0);
  const [tutorialTarget, setTutorialTarget] = useState('');

  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState('');
  async function deleteDemoAccount() {
    setDeletingAccount(true); setDeleteAccountError('');
    try {
      await clearAccountMedia();
      const preserved = new Set(['sta-prototype:preview-theme', 'sta-prototype:appearance', 'sta-prototype:tour-overrides', 'sta-prototype:published-notices', 'sta-prototype:guide-assignments']);
      Object.keys(localStorage).filter(key => key.startsWith('sta-prototype:') && !preserved.has(key)).forEach(key => localStorage.removeItem(key));
      location.reload();
    } catch {
      setDeleteAccountError('Eliminazione non completata. Riprova tra poco.');
      setDeletingAccount(false);
    }
  }

  const [appearance, setAppearance] = useSaved('appearance', 'light');
  const [newsletter, setNewsletter] = useSaved('newsletter-email-demo', false);
  const previewTheme = 'ivory';
  const [tab, setTab] = useState(() => {
    const params = new URLSearchParams(location.search);
    if (sessionStorage.getItem('sta-reset-password')) return 'reset-password';
    if (params.has('privacy')) return 'privacy';
    if (params.get('proposta') === 'icone') return 'vehicle-icons';
    if (params.get('anteprima') === 'conferma') return 'home';
    if (params.get('anteprima') === 'account-creato') return 'access';
    if (sessionStorage.getItem(googleAccessPendingKey)) return 'access';
    return 'start';
  });
  const [googleError, setGoogleError] = useState(false);
  const [privacyAccount, setPrivacyAccount] = useState(false);
  const [privacyRead, setPrivacyRead] = useState(false);
  const [privacySaving, setPrivacySaving] = useState(false);
  const [privacyError, setPrivacyError] = useState('');

  async function saveGooglePrivacy(event) {
    event.preventDefault();
    if (!privacyRead || privacySaving || !privacyAccount) return;
    setPrivacySaving(true);
    setPrivacyError('');
    try {
      await acknowledgePrivacy(PRIVACY_VERSION);
      location.reload();
    } catch {
      setPrivacyError('Non siamo riusciti a registrare la presa visione. Riprova.');
      setPrivacySaving(false);
    }
  }
  function previousPanel() {
    const event = new CustomEvent('sta-panel-back', { cancelable: true });
    if (!window.dispatchEvent(event)) return;
    if (tab === 'access' && returnFromAccess()) return;
    const parent = parentPanel({ tab, detail, bookingTour, activeOverview, tripOverview, tripTab });
    if (parent.tab) go(parent.tab);
    if (Object.hasOwn(parent, 'detail')) setDetail(parent.detail);
    if (Object.hasOwn(parent, 'bookingTour')) setBookingTour(parent.bookingTour);
    if (Object.hasOwn(parent, 'activeOverview')) setActiveOverview(parent.activeOverview);
    if (Object.hasOwn(parent, 'tripOverview')) setTripOverview(parent.tripOverview);
    if (parent.tripTab) setTripTab(parent.tripTab);
    setNotice(''); window.scrollTo(0, 0);
  }
  const [signedIn, setSignedIn] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [isGuide, setIsGuide] = useState(false);
  async function updatePreference(field, value) {
    if (!authUser) return;
    try {
      await savePreferences(authUser.id, { [field]: value });
      if (field === 'newsletter') setNewsletter(value);
      if (field === 'marketing') setMarketing(value);
      if (field === 'new_tours') setNotifications(value);
    } catch (error) { setNotice('Preferenza non salvata: ' + error.message); }
  }
  const [marketing, setMarketing] = useSaved('marketing-email-demo', false);
  function askAccess(action) { sessionStorage.setItem('sta-pending-access', JSON.stringify({ ...action, from: tab, detailSlug: detail?.slug })); setDetail(null); setBookingTour(null); setTab('access'); window.scrollTo(0, 0); }
  function returnFromAccess() {
    const pending = JSON.parse(sessionStorage.getItem('sta-pending-access') || 'null');
    sessionStorage.removeItem('sta-pending-access');
    if (!['start', 'home'].includes(pending?.from)) return false;
    go(pending.from);
    const event = allTours.find(item => item.slug === pending.detailSlug);
    if (event) setDetail(event);
    return true;
  }
  const [bookingTour, setBookingTour] = useState(null);
  const [account, setAccount] = useSaved('account', { name: '', email: '', phone: '' });
  const [ownedVehicles, setOwnedVehicles] = useSaved('owned-vehicles', []);
  async function saveAccount(next, garage) {
    if (!authUser || !supabase) { setNotice('Accedi per salvare il profilo online.'); return false; }
    try {
      await saveProfile(authUser.id, next);
      await syncVehicles(authUser.id, ownedVehicles, garage);
      setAccount({ ...next, email: authUser.email });
      setOwnedVehicles(garage);
      setVehicles([...new Set([...vehicles, ...garage.map(item => item.category)])]);
      return true;
    } catch (error) { setNotice('Salvataggio non riuscito: ' + error.message); return false; }
  }
  const [organizerRead, setOrganizerRead] = useSaved('organizer-read', []);
  const [guideAssignments, setGuideAssignments] = useSaved('guide-assignments', {});
  const [guideRoster, setGuideRoster] = useState([]);
  const [participationUpdates, setParticipationUpdates] = useSaved('participation-updates', {});
  const [bookingRequests, setBookingRequests] = useSaved('booking-requests', []);
  const [publishedNotices] = useSaved('published-notices', {});
  const [tourOverrides] = useSaved('tour-overrides', {});
  const allTours = catalogTours.map(event => ({ ...event, stays: tourStays[event.slug] || [], ...tourOverrides[event.slug], siteEquipment: event.equipment || [], equipment: [...new Set([...(event.equipment || []), ...(tourOverrides[event.slug]?.extraEquipment || [])])] }));
  const [layout, setLayout] = useSaved('layout', new URLSearchParams(location.search).get('vista') === 'icone' ? 'icons' : 'list');
  const [vehicles, setVehicles] = useSaved('vehicles', ['Maxienduro']);
  const [favorites, setFavorites] = useSaved('favorites', []);
  const [booked, setBooked] = useSaved('booked', '');
  const [requested, setRequested] = useSaved('requested', '');
  const [joinedTours, setJoinedTours] = useSaved('joined-tours', booked ? [booked] : []);
  const [tripOverview, setTripOverview] = useState(true);
  const [activeOverview, setActiveOverview] = useState(true);
  const [guideChatSlug, setGuideChatSlug] = useState('');
  const [groupSection, setGroupSection] = useState('Chat');
  const [completedDemo, setCompletedDemo] = useSaved('completed-demo', []);
  const [personalChecklists, setPersonalChecklists] = useSaved('personal-checklists', []);
  const [tripChecklists, setTripChecklists] = useSaved('trip-checklists', legacyPreparation(localStorage, allTours.map(event => event.slug))); 
  const [notifications, setNotifications] = useSaved('notifications', false);
  const [detail, setDetail] = useState(null);
  const [tripTab, setTripTab] = useState('Riepilogo');
  const tourInfo = useRef(null);
  function openTourInfo() {
    if (!tourInfo.current) return;
    tourInfo.current.open = true;
    tourInfo.current.scrollIntoView({ block: 'start' });
    tourInfo.current.querySelector('summary')?.focus({ preventScroll: true });
  }
  const [personal, setPersonal] = useState('');
  const personalEntryInput = useRef(null);
  const [personalCategory, setPersonalCategory] = useState('');
  const [notice, setNotice] = useState('');
  const [privacyUpdate, setPrivacyUpdate] = useState(false);
  const [privacyUpdateSaving, setPrivacyUpdateSaving] = useState(false);
  const [readGuideNotices, setReadGuideNotices] = useSaved('read-guide-notices', []);
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    let syncRevision = 0;
    async function syncUser(user) {
      if (!active) return;
      const revision = ++syncRevision;
      if (!user) {
        setAuthUser(null); setSignedIn(false); setIsGuide(false);
        setPrivacyAccount(false);
        if (sessionStorage.getItem(googleAccessPendingKey)) {
          sessionStorage.removeItem(googleAccessPendingKey);
          setGoogleError(true);
          const url = new URL(location.href);
          for (const key of ['error', 'error_code', 'error_description']) url.searchParams.delete(key);
          url.hash = '';
          window.history.replaceState(null, '', url);
        }
        if (localStorage.getItem('sta-live-user') || !localStorage.getItem('sta-live-cleaned')) {
          Object.keys(localStorage).filter(key => key.startsWith('sta-prototype:') && key !== 'sta-prototype:appearance').forEach(key => localStorage.removeItem(key));
          localStorage.removeItem('sta-live-user');
          localStorage.setItem('sta-live-cleaned', '1');
          location.reload();
        }
        return;
      }
      if (localStorage.getItem('sta-live-user') !== user.id) {
        Object.keys(localStorage).filter(key => key.startsWith('sta-prototype:') && key !== 'sta-prototype:appearance').forEach(key => localStorage.removeItem(key));
        localStorage.setItem('sta-live-user', user.id);
        location.reload();
        return;
      }
      try {
        const data = await loadAccount(user);
        if (!active || revision !== syncRevision) return;
        const googleAccount = user.app_metadata?.providers?.includes('google') || user.app_metadata?.provider === 'google';
        if (googleAccount && !data.profile.privacy_acknowledged_at) {
          setPrivacyAccount(true);
          return;
        }
        setPrivacyAccount(false);
        sessionStorage.removeItem(googleAccessPendingKey);
        setAuthUser(user); setSignedIn(true); setIsGuide(data.isGuide);
        setAccount({ name: data.profile.full_name, email: data.profile.email, phone: data.profile.phone });
        // Informativa cambiata dopo l'ultima presa visione: avviso non bloccante.
        let dismissedUpdate = '';
        try { dismissedUpdate = sessionStorage.getItem('sta-privacy-update-dismissed') || ''; } catch { /* storage non disponibile */ }
        setPrivacyUpdate(Boolean(data.profile.privacy_acknowledged_at) && lastPrivacyVersion(data.profile) !== PRIVACY_VERSION && dismissedUpdate !== PRIVACY_VERSION);
        setOwnedVehicles(data.vehicles);
        setVehicles(data.vehicles.length ? [...new Set(data.vehicles.map(item => item.category))] : ['Maxienduro']);
        setMarketing(data.preferences.marketing);
        setNewsletter(data.preferences.newsletter);
        setNotifications(data.preferences.new_tours);
        setBookingRequests(data.bookings);
        const newConfirmation = unseenConfirmationId(data.bookings, user.id);
        if (newConfirmation) setApprovalRequestId(newConfirmation);
        setGuideRoster(data.guides.map(item => ({ id: item.user_id, name: item.display_name })));
        setGuideAssignments(Object.fromEntries(data.assignments.map(item => [item.tour_slug, { guideId: item.guide_id }])));
        const joined = data.bookings.filter(item => item.userId === user.id && ['confirmed', 'completed'].includes(item.status)).map(item => item.slug);
        setJoinedTours([...new Set(joined)]);
        setCompletedDemo(data.bookings.filter(item => item.userId === user.id && item.status === 'completed').map(item => item.slug));
        setRequested(data.bookings.find(item => item.userId === user.id && item.status === 'pending')?.slug || '');
        const pending = JSON.parse(sessionStorage.getItem('sta-pending-access') || 'null');
        sessionStorage.removeItem('sta-pending-access');
        if (pending?.type === 'booking') {
          const event = allTours.find(item => item.slug === pending.slug);
          if (event) { setDetail(event); setBookingTour(event); setTab('home'); }
        } else if (pending?.type === 'favorite') {
          setFavorites([...new Set([...favorites, pending.slug])]); setTab('likes');
        } else setTab(current => current === 'access' ? pending?.next || 'profile' : current);
      } catch (error) { if (active && revision === syncRevision) setNotice('Impossibile caricare il tuo account: ' + error.message); }
    }
    supabase.auth.getUser().then(({ data, error }) => { if (!active) return; if (error && error.name !== 'AuthSessionMissingError') setNotice('Verifica dell’accesso non riuscita.'); else syncUser(data.user); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => { if (event === 'PASSWORD_RECOVERY') { sessionStorage.setItem('sta-reset-password', '1'); setTab('reset-password'); } setTimeout(() => syncUser(session?.user || null), 0); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!supabase || !authUser) return;
    let active = true;
    async function refresh() {
      if (document.visibilityState !== 'visible') return;
      try {
        const remote = await loadAccount(authUser);
        if (!active) return;
        const confirmed = remote.bookings.find(item => item.userId === authUser.id && item.status === 'confirmed' && bookingRequests.some(previous => previous.id === item.id && previous.status === 'pending'));
        const newConfirmation = unseenConfirmationId(remote.bookings, authUser.id);
        if (confirmed || newConfirmation) setApprovalRequestId(confirmed?.id || newConfirmation);
        setBookingRequests(remote.bookings);
        setGuideRoster(remote.guides.map(item => ({ id: item.user_id, name: item.display_name })));
        setGuideAssignments(Object.fromEntries(remote.assignments.map(item => [item.tour_slug, { guideId: item.guide_id }])));
        setJoinedTours([...new Set(remote.bookings.filter(item => item.userId === authUser.id && ['confirmed', 'completed'].includes(item.status)).map(item => item.slug))]);
        setCompletedDemo(remote.bookings.filter(item => item.userId === authUser.id && item.status === 'completed').map(item => item.slug));
        setRequested(remote.bookings.find(item => item.userId === authUser.id && item.status === 'pending')?.slug || '');
      } catch { /* The next refresh will retry; existing data stays visible. */ }
    }
    const timer = window.setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [authUser, bookingRequests]);
  const tour = allTours.find(t => t.slug === booked);
  const currentBooking = tour && authUser ? bookingRequests.find(request => request.userId === authUser.id && request.slug === tour.slug && ['confirmed', 'completed'].includes(request.status)) : null;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
  const scheduled = allTours.filter(t => t.startDate && t.endDate && Number.isFinite(Date.parse(t.startDate)) && Number.isFinite(Date.parse(t.endDate)) && t.endDate.slice(0, 10) >= today).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const { completedTours, upcomingTours } = tripHistory(allTours, joinedTours, today, completedDemo);
  const exampleNotices = tour && new URLSearchParams(location.search).get('avviso') === 'demo' ? [{ id: `${tour.slug}:example`, title: 'Avviso di esempio · demo', text: 'Qui compare una comunicazione della guida durante il tour. Questo messaggio è solo una prova.' }] : [];
  const guideNotices = tour ? [...(publishedNotices[tour.slug] || []), ...exampleNotices] : [];
  const tourCompleted = !!tour && completedTours.some(event => event.slug === tour.slug);
  const liveDecisions = supabase && authUser ? bookingRequests.filter(request => request.userId === authUser.id).flatMap(request => {
    const notice = bookingDecision(allTours.find(event => event.slug === request.slug), request);
    return notice ? [{ slug: request.slug, notice }] : [];
  }) : [];
  const customerNotices = Object.fromEntries(allTours.map(event => [event.slug, [...liveDecisions.filter(item => item.slug === event.slug).map(item => item.notice), ...(participationUpdates[event.slug] || []), ...(publishedNotices[event.slug] || [])]]));
  const unreadUpdates = allTours.flatMap(event => (customerNotices[event.slug] || []).filter(item => favorites.includes(event.slug) || joinedTours.includes(event.slug) || item.kind === 'confirmation' || item.kind === 'booking-status')).filter(item => !readGuideNotices.includes(item.id)).length;
  const pendingGuideRequests = isGuide ? bookingRequests.filter(request => request.status === 'pending').length : 0;
  const pendingOwnRequests = bookingRequests.filter(request => request.status === 'pending' && (!supabase || request.userId === authUser?.id));
  const detailPending = detail && pendingOwnRequests.some(request => request.slug === detail.slug);
  const detailEnded = Boolean(detail?.endDate && detail.endDate.slice(0, 10) < today);
  const notificationCount = isGuide ? pendingGuideRequests : unreadUpdates;
  const liked = allTours.filter(t => favorites.includes(t.slug));
  const shown = tab === 'likes' ? liked : tab === 'foryou' ? scheduled.filter(t => vehicles.some(v => v.toLocaleLowerCase('it') === t.type.toLocaleLowerCase('it'))) : scheduled;
  const checklist = eventChecklist(tour, tour ? tripChecklists[tour.slug] : []);
  const checked = checklist.filter(item => item.done).length;
  const previewDuringTour = import.meta.env.DEV && new URLSearchParams(location.search).get('fase') === 'durante';
  const tourInProgress = !!tour && !tourCompleted && (previewDuringTour || (!!tour.startDate && tour.startDate.slice(0, 10) <= today && !!tour.endDate && today <= tour.endDate.slice(0, 10)));
  const assignedGuideName = guideRoster.find(guide => guide.id === guideAssignments[tour?.slug]?.guideId)?.name;

  function go(next, authenticated = false) { if (['guide', 'customers', 'organizer-updates'].includes(next) && !isGuide) { setNotice('Il pannello guida è riservato agli account autorizzati.'); return; } if (!signedIn && !authenticated && !['start', 'home', 'access'].includes(next)) { askAccess({ type: 'page', next }); return; } if (next === 'active') { setActiveOverview(true); const selected = upcomingTours.find(event => event.slug === booked) || upcomingTours[0]; if (selected) setBooked(selected.slug); setTripTab('Riepilogo'); } if (next === 'trips') setTripOverview(true); setTab(next); setBookingTour(null); setDetail(null); setNotice(''); window.scrollTo(0, 0); }
  function openJourney(slug, section = 'Riepilogo') { go(completedTours.some(event => event.slug === slug) ? 'trips' : 'active', false); setBooked(slug); setActiveOverview(false); setTripOverview(false); setTripTab(section); }
  function openGroup(slug, section = 'Chat') { setGroupSection(section); openJourney(slug, 'Chat e foto'); }
  function confirmTrip(slug) { const event = allTours.find(item => item.slug === slug); if (event) setTripChecklists({ ...tripChecklists, [slug]: eventChecklist(event, tripChecklists[slug]) }); setBooked(slug); if (!joinedTours.includes(slug)) setJoinedTours([...joinedTours, slug]); setRequested(''); }
  async function changeBookingStatus(request, status, note) {
    if (supabase) {
      if (!authUser || (status !== 'withdrawn' && !isGuide)) return;
      try {
        const updated = await changeBooking(request.id, status);
        setBookingRequests(current => current.map(item => item.id === updated.id ? updated : item));
        // Il cliente riceve l'esito sul telefono, se ha attivato le notifiche.
        // Un invio non riuscito non deve bloccare la decisione già salvata.
        if (isGuide && ['confirmed', 'declined', 'cancelled'].includes(updated.status) && updated.userId && updated.userId !== authUser.id) {
          void sendPush({ type: 'decision', bookingId: updated.id }).catch(() => {});
        }
        if (status === 'confirmed' && request.userId === authUser.id) setApprovalRequestId(request.id);
        if (updated.userId === authUser.id) {
          if (['confirmed', 'completed'].includes(updated.status)) setJoinedTours(current => [...new Set([...current, updated.slug])]);
          if (updated.status === 'completed') setCompletedDemo(current => [...new Set([...current, updated.slug])]);
          if (['cancelled', 'absent'].includes(updated.status)) setJoinedTours(current => current.filter(slug => slug !== updated.slug));
          setRequested(current => current === updated.slug ? '' : current);
        }
        setNotice('Stato aggiornato: ' + bookingStatuses[status] + '.');
      } catch (error) { setNotice('Aggiornamento non riuscito: ' + error.message); }
      return;
    }
    const now = new Date().toISOString();
    const next = transitionBooking(request, status, { note, guideId: guideAssignments[request.slug]?.guideId || '', at: now });
    if (next === request) return;
    const own = request.email.trim().toLowerCase() === account.email.trim().toLowerCase();
    setBookingRequests(bookingRequests.map(item => item.id === request.id ? next : item));
    if (own) {
      if (status === 'confirmed') { confirmTrip(request.slug); setCompletedDemo(completedDemo.filter(slug => slug !== request.slug)); }
      if (status === 'completed') { setCompletedDemo([...new Set([...completedDemo, request.slug])]); }
      if (['cancelled', 'absent'].includes(status)) { setJoinedTours(joinedTours.filter(slug => slug !== request.slug)); setCompletedDemo(completedDemo.filter(slug => slug !== request.slug)); }
      if (requested === request.slug) setRequested('');
      const event = allTours.find(item => item.slug === request.slug);
      const update = status === 'confirmed' ? bookingConfirmation(event, request.id + ':' + now) : {
        id: 'booking:' + request.id + ':' + now, kind: 'booking-status', createdAt: now,
        title: status === 'completed' ? 'Viaggio completato' : status === 'declined' ? 'Richiesta non confermata' : status === 'cancelled' ? 'Partecipazione annullata' : 'Partecipazione aggiornata',
        text: (event?.name.split(' – ')[0] || 'Tour') + ' · ' + bookingStatuses[status] + (['declined', 'cancelled'].includes(status) && note ? '. ' + note : '.') + (status === 'completed' ? ' Ritrovi album e chat in I miei viaggi. Il programma punti non è ancora attivo.' : ''),
      };
      setParticipationUpdates({ ...participationUpdates, [request.slug]: [update, ...(participationUpdates[request.slug] || [])] });
    }
    setNotice('Stato aggiornato: ' + bookingStatuses[status] + '. Modifica salvata nello storico della demo.');
  }
  autoApprovalHandler.current = id => {
    const request = bookingRequests.find(item => item.id === id && item.status === 'pending');
    if (!request) return;
    changeBookingStatus(request, 'confirmed', 'Conferma automatica per la prova utente.');
    setApprovalRequestId(request.id);
  };
  useEffect(() => {
    if (supabase) return;
    const next = bookingRequests.filter(item => item.status === 'pending' && item.demoAutoApprovalAt && item.email.trim().toLowerCase() === account.email.trim().toLowerCase()).sort((a, b) => a.demoAutoApprovalAt - b.demoAutoApprovalAt)[0];
    if (!next) return;
    const timer = window.setTimeout(() => autoApprovalHandler.current(next.id), Math.max(0, next.demoAutoApprovalAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [bookingRequests, account.email]);
  const approvalRequest = bookingRequests.find(item => item.id === approvalRequestId);
  const approvalTour = approvalRequest ? allTours.find(item => item.slug === approvalRequest.slug) : null;
  function openTour(item) { setDetail(item); window.scrollTo(0, 0); }
  function favorite(slug, authenticated = false) {
    if (!signedIn && !authenticated) { askAccess({ type: 'favorite', slug }); return; }
    const removing = favorites.includes(slug);
    setFavorites(removing ? favorites.filter(s => s !== slug) : [...favorites, slug]);
    setNotice(removing ? 'Tour rimosso dai preferiti. Non seguirai più i suoi aggiornamenti.' : 'Tour salvato nei preferiti. Ritrovi gli aggiornamenti nella campanella. Email e notifiche sul telefono non sono ancora attive.');
  }
  function toggleVehicle(category) { setVehicles(vehicles.includes(category) ? vehicles.filter(v => v !== category) : [...vehicles, category]); }
  function setChecklist(next) { if (tour) setTripChecklists({ ...tripChecklists, [tour.slug]: next }); }
  function reuseSavedChecklist(sourceSlug, targetSlug, itemIds) {
    const source = allTours.find(event => event.slug === sourceSlug);
    const target = allTours.find(event => event.slug === targetSlug);
    const result = reuseChecklist(source, tripChecklists[sourceSlug], target, tripChecklists[targetSlug], itemIds);
    setTripChecklists({ ...tripChecklists, [targetSlug]: result.items });
    return result.added;
  }
  function addPersonal(event) {
    event.preventDefault();
    if (!personal.trim()) return;
    setChecklist([...checklist, { id: crypto.randomUUID(), text: personal.trim(), done: false, personal: true, itemCategory: personalCategory.trim() }]);
    setPersonal('');
    setPersonalCategory('');
    keepChecklistEntryVisible(personalEntryInput.current);
  }

  function TourCard({ item, iconView = layout === 'icons', bookedView = false }) {
    const cover = tourCoverFor(item.type);
    return <article className={`tour-row ${iconView ? 'tour-tile' : ''}`} data-vehicle-type={item.type}>
      <button className="tour-row-main" onClick={() => bookedView ? openJourney(item.slug) : openTour(item)} aria-label={`${bookedView ? 'Apri' : 'Scopri'} ${item.name}`}>
        {iconView ? <>
          <span className="tour-card-cover" data-vehicle-type={item.type} aria-hidden="true"><img src={cover} alt="" /></span>
          <span className="tour-tile-mast"><span className="vehicle-symbol" aria-hidden="true"><VehicleIcon type={item.type} size={104} /></span><span className="row-category">{item.type}{vehicles.includes(item.type) && <span className="garage-match">Nel tuo garage</span>}</span></span>
          <h3>{item.name.split(' – ')[0]}</h3>
          <span className="row-meta"><span className="tour-period">{item.startDate ? item.period : item.duration}</span>{item.level && <span className="tour-level">{item.level}</span>}</span>
          {item.endDate && item.endDate.slice(0, 10) < today && <span className="past-label">Evento concluso</span>}
          {!bookedView && <span className="tour-card-price"><small>Quota</small><strong>{item.price?.trim() || 'Su richiesta'}</strong><ArrowRight size={16} className="tour-discover-arrow" aria-hidden="true" /></span>}
        </> : <>
          <span className="vehicle-symbol" aria-hidden="true"><VehicleIcon type={item.type} size={76} /></span>
          <span className="tour-row-copy">
            <span className="tour-card-cover" data-vehicle-type={item.type} aria-hidden="true"><img src={cover} alt="" /></span>
            <span className="row-category">{item.type}{vehicles.includes(item.type) && <span className="garage-match">Nel tuo garage</span>}</span>
            <h3>{item.name.split(' – ')[0]}</h3>
            <span className="row-meta"><span className="tour-period">{item.startDate ? item.period : item.duration}</span>{item.level && <span className="tour-level">{item.level}</span>}</span>
            {item.endDate && item.endDate.slice(0, 10) < today && <span className="past-label">Evento concluso</span>}
            {!bookedView && <span className="tour-card-price"><small>Quota</small><strong>{item.price?.trim() || 'Su richiesta'}</strong><ArrowRight size={16} className="tour-discover-arrow" aria-hidden="true" /></span>}
          </span>
        </>}

      </button>
      <>{!bookedView && <button className={`favorite ${favorites.includes(item.slug) ? 'selected' : ''}`} aria-label={`${favorites.includes(item.slug) ? 'Non mi piace più:' : 'Mi piace:'} ${item.name}`} aria-pressed={favorites.includes(item.slug)} title={favorites.includes(item.slug) ? 'Rimuovi dai preferiti e smetti di seguire gli aggiornamenti' : 'Salva e segui gli aggiornamenti del tour'} onClick={() => favorite(item.slug)}><Heart size={25} /></button>}</>
    </article>;
  }

  const history = <>
    <div className="page-heading"><h1>I miei viaggi</h1><p>I tour conclusi, con i compagni di viaggio e tutti i ricordi.</p></div>
    {!completedTours.length ? <div className="paper empty"><History size={30} /><h2>I tuoi viaggi, anche dopo il ritorno</h2><p>Al termine del tour ritroverai qui la chat e l’album del gruppo.</p><button className="secondary" onClick={() => go('home')}>Scopri i tour</button></div> : <section className="history-section"><div className="list-heading"><h2>Tour completati</h2><span>{completedTours.length}</span></div>{completedTours.map(event => <article key={event.slug} className="history-card"><span className="eyebrow">{event.type} · Completato{!supabase && ' · demo'}</span><h3>{event.name.split(' – ')[0]}</h3><p>{event.period}</p><div className="history-actions"><button onClick={() => openJourney(event.slug)}><Image size={17} />Album del viaggio</button><button onClick={() => openGroup(event.slug)}><Users size={17} />Chat</button></div></article>)}</section>}
  </>;

  const archivedJourney = tour ? <>
    <button className="back" onClick={() => setTripOverview(true)}><ArrowLeft size={18} />I miei viaggi</button>
    <div className="archive-heading"><h1>{tour.name.split(' – ')[0]}</h1><p>{tour.period} · {tour.type}</p></div>
    <GroupSpace key={tour.slug + (tripTab === 'Chat e foto' ? groupSection : 'Foto e video')} tour={tour} userId={authUser?.id || ''} uploaderName={account.name} onlineMedia={!!(supabase && authUser)} onSectionChange={setGroupSection} completed initialSection={tripTab === 'Chat e foto' ? groupSection : 'Foto e video'} />
  </> : history;

  const journey = <>
    {tab === 'active' && <button className="back" onClick={() => { setActiveOverview(true); window.scrollTo(0, 0); }}><ArrowLeft size={18} />Tutti i miei tour</button>}
    {tab === 'trips' && <button className="back" onClick={() => setTripOverview(true)}><ArrowLeft size={18} />Tutti i miei viaggi</button>}
    <div className="journey-heading">{tour && <figure className="journey-cover"><img src={tourCoverFor(tour.type)} alt="Paesaggio illustrativo del viaggio, generato con IA" /><figcaption>{tour.type} · Immagine illustrativa</figcaption></figure>}<span className="eyebrow">{tourCompleted ? 'VIAGGIO CONCLUSO' : 'IL MIO TOUR'}</span><div className="journey-title-line"><h1>{tour?.name.split(' – ')[0] || 'Il tuo prossimo tour'}</h1>{tour && <span className="enrolled-badge"><Check size={13} />{tourCompleted ? 'Completato' : 'Confermato'}</span>}</div>{tour && <div className="journey-essential"><span><CalendarDays size={15} />{tour.period}</span><span><Users size={15} />Guida: {assignedGuideName || 'da assegnare'}</span></div>}{tour && !tourCompleted && <ol className="journey-progress" aria-label="Stato del viaggio"><li className="done"><Check size={13} /><span>Richiesta</span></li><li className="done"><Check size={13} /><span>Confermato</span></li><li><span className="journey-progress-dot" /><span>In viaggio</span></li><li><span className="journey-progress-dot" /><span>Ricordi</span></li></ol>}</div>
    {!tour ? <div className="paper empty"><Compass size={34} /><h3>Scegli il tour da vivere.</h3><p>{requested ? 'Hai una richiesta in attesa di conferma. Apri il tour per rivederla.' : 'Apri un tour e richiedi di partecipare. Dopo la conferma troverai qui tutto per prepararti.'}</p><button className="primary" onClick={() => { const pending = allTours.find(event => event.slug === requested); if (pending) openTour(pending); else go('home'); }}>{requested ? 'Apri la richiesta' : 'Esplora i tour'}<ArrowUpRight size={18} /></button></div> : <>
      {!supabase && <span className="journey-simulation-label">Partecipazione simulata · demo</span>}
      <GuideNotices notices={guideNotices} readIds={readGuideNotices} onRead={id => setReadGuideNotices([...readGuideNotices, id])} />
      <div className="journey-tabs" aria-label="Sezioni del viaggio">{['Riepilogo', 'Preparazione', 'Programma', 'Chat e foto'].map(label => <button key={label} aria-pressed={tripTab === label} className={tripTab === label ? 'active' : ''} onClick={() => setTripTab(label)}>{label}</button>)}</div>
      <JourneySectionIntro section={tripTab} />
      {tripTab === 'Riepilogo' && <>
        {!tourInProgress && <section className="paper tour-preparation-invite">
          <span className="eyebrow">LA TUA PROSSIMA PARTENZA</span>
          <h2>{checked === checklist.length && checklist.length > 0 ? 'La tua lista è pronta.' : 'Prepariamo la partenza.'}</h2>
          <p>Dotazione della guida e oggetti personali: tutto nella tua checklist.</p>
          <div className="journey-checklist-count"><strong>{checked}<small> / {checklist.length}</small></strong><span>elementi pronti</span></div>
          <progress value={checked} max={Math.max(checklist.length, 1)} aria-label="Avanzamento della checklist" />
          <button className="primary" onClick={() => setTripTab('Preparazione')}><List size={18} />{checked === checklist.length && checklist.length > 0 ? 'Rivedi la checklist' : 'Completa la preparazione'}<ArrowRight size={17} /></button>
        </section>}
        <div className="journey-quick-actions" aria-label="Accessi rapidi del tour"><button onClick={openTourInfo}><MapPin size={22} /><strong>Ritrovo</strong><small>Orari e info utili</small></button><button data-help="journey-chat" onClick={() => openGroup(tour.slug)}><Users size={22} /><strong>Chat</strong><small>Conversazione del gruppo</small></button><button data-help="journey-photos" onClick={() => openGroup(tour.slug, 'Foto e video')}><Image size={22} /><strong>Foto e video</strong><small>Album condiviso</small></button></div>
        <button className="secondary calendar-save" onClick={() => { try { downloadTourCalendar(tour); setNotice('File calendario pronto: aprilo per aggiungere il tour al calendario del telefono. Gli aggiornamenti restano nell’app.'); } catch { setNotice('Non è possibile creare il calendario: controlla le date del tour.'); } }}><CalendarDays size={17} />Salva nel calendario</button>
        <dl className="event-facts"><div><dt>Mezzo</dt><dd>{tour.type}</dd></div><div><dt>Difficoltà</dt><dd>{tour.level || 'Da confermare'}</dd></div><div><dt>Durata</dt><dd>{tour.duration}</dd></div><div><dt>Località di partenza</dt><dd>{tour.startLocation || 'Da confermare'}</dd></div></dl>
        {currentBooking && <section className="sta-info-section journey-booking-summary"><h3 className="sta-section-title"><Check size={17} aria-hidden="true" />La tua prenotazione</h3><dl><div><dt>Mezzo</dt><dd>{currentBooking.vehicle}<small>{currentBooking.vehicleCategory}</small></dd></div><div><dt>Partecipanti</dt><dd>{currentBooking.people}</dd></div></dl><div className="journey-booking-services"><strong>Servizi richiesti</strong>{currentBooking.selectedOptions?.length ? <ul>{currentBooking.selectedOptions.map(option => <li key={option.id}>{option.label}<span>{option.priceLabel}</span></li>)}</ul> : <p>Nessun servizio aggiuntivo.</p>}</div>{currentBooking.notes && <details><summary>Note inviate a STA</summary><p className="preserve-lines">{currentBooking.notes}</p></details>}<p className="micro">Servizi, supplementi e disponibilità restano soggetti alla conferma di STA.</p></section>}
        <details className="pre-tour-info" ref={tourInfo}><summary><MapPin size={19} /><span>Info utili</span><Plus size={18} /></summary><div className="pre-tour-info-content"><p className="micro">Prima della partenza</p><h3>Ritrovo</h3><p>{tour.startLocation ? `Località di partenza: ${tour.startLocation}. ` : ''}{tour.meeting || 'Punto esatto e orario da confermare da STA.'}</p>{tour.usefulInfo && <><h3>Prima di partire</h3><p className="preserve-lines">{tour.usefulInfo}</p></>}{tour.accommodation && <><h3>Pernottamento</h3><p>{tour.accommodation}</p></>}<h3>Mezzo e dotazione</h3>{tour.equipment?.length ? <ul>{tour.equipment.map(text => <li key={text}>{text}</li>)}</ul> : <p>Le indicazioni specifiche saranno confermate da STA.</p>}<button className="secondary" onClick={() => setTripTab('Preparazione')}>Apri la checklist</button></div></details>

        <TourAccommodation stays={tour.stays} /><div className="journey-links"><button data-help="journey-detail" onClick={() => openTour(tour)}><Compass size={19} /><span>Scheda completa del tour</span><ChevronRight size={17} /></button></div>
        <p className="micro">La checklist è salvata in questo browser.</p>
        {!supabase && !tourCompleted && <details className="demo-lifecycle"><summary>Prova il passaggio a fine tour</summary><p>Questa azione simula soltanto la conclusione: sposta il viaggio nello storico e conserva tutti i contenuti.</p><button className="secondary" onClick={() => { setChecklist(checklist); setCompletedDemo([...completedDemo, tour.slug]); go('trips'); }}>Simula fine tour</button></details>}
      </>}
      {tripTab === 'Preparazione' && <>
        <section className="preparation-progress"><div><h2>La tua checklist</h2><span>{checked}/{checklist.length}</span></div><progress value={checked} max={Math.max(checklist.length, 1)} aria-label="Preparazione checklist" /><p>Le spunte vengono salvate per questo tour, su questo dispositivo.</p></section>
        <button className="garage-summary" data-help="reuse-checklist" onClick={() => go('reuse-checklist')}><List size={19} /><span>Usa una mia checklist</span><ChevronRight size={17} /></button>
        {['required', 'saved-guide', 'reminder', 'personal'].filter(kind => kind !== 'saved-guide' || checklist.some(item => item.kind === kind)).map(kind => <section className="sta-info-section checklist-group" key={kind}><h3 className="sta-section-title">{kind === 'required' ? 'Mezzo e requisiti dell’evento' : kind === 'saved-guide' ? 'Dalle checklist precedenti' : kind === 'reminder' ? 'Promemoria generali' : 'Le tue aggiunte'}</h3><p className="checklist-hint">{kind === 'required' ? 'Dalla dotazione e dai requisiti pubblicati per questo evento.' : kind === 'saved-guide' ? 'Voci della guida conservate: verifica se servono anche per questo tour.' : kind === 'reminder' ? 'Suggerimenti personali da verificare con la guida.' : 'Le tue aggiunte restano salvate per questo viaggio.'}</p>
          {!checklist.some(item => item.kind === kind) && <p className="checklist-hint">{kind === 'required' ? 'Nessuna dotazione specificata per ora: chiedi conferma a STA.' : 'Aggiungi gli oggetti che vuoi portare con te.'}</p>}
          {groupChecklistItems(checklist.filter(item => item.kind === kind)).map(group => <div className="checklist" key={group.key}>{kind === 'personal' && (group.name || checklist.some(item => item.personal && item.itemCategory?.trim())) && <h4 className="checklist-item-category">{group.name || 'Senza categoria'}</h4>}{group.items.map(item => <div className="checklist-row" key={item.id}><label className={item.done ? 'done' : ''}><input type="checkbox" checked={item.done} onChange={() => setChecklist(checklist.map(row => row.id === item.id ? { ...row, done: !row.done } : row))} /><span className="checklist-item-copy"><span className="checklist-item-text">{item.text}</span><small className={`origin-badge ${item.personal ? 'personal' : item.kind === 'reminder' ? 'reminder' : 'guide'}`} title={item.sourceName ? `Da ${item.sourceName}` : undefined}>{checklistOrigin(item)}</small></span></label>{item.personal && <button className="icon-button" aria-label={`Rimuovi ${item.text} dalla checklist`} onClick={() => setChecklist(checklist.filter(row => row.id !== item.id))}><X size={17} /></button>}</div>)}</div> )}
        </section>)}
        <ChecklistEntryPanel key={tour.slug} items={checklist} vehicleType={tour.type} onOrganize={setChecklist}>
        <form onSubmit={addPersonal}>
          <div className="checklist-add-body">
            <label htmlFor="personal">Cosa vuoi portare?<input id="personal" ref={personalEntryInput} value={personal} maxLength={120} onChange={e => setPersonal(e.target.value)} placeholder="Es. Guanti di ricambio" /></label>
            <details className="checklist-optional-group"><summary>Scegli un gruppo a mano</summary><ItemCategoryField key={checklist.length} value={personalCategory} onChange={setPersonalCategory} items={checklist.filter(item => item.personal)} vehicleType={tour.type} /></details>
            <button className="secondary checklist-add-submit" type="submit" disabled={!personal.trim()}><Plus size={18} />Aggiungi alla checklist</button>
          </div>
        </form>
        </ChecklistEntryPanel>
        <details className="journey-advice"><summary>Consigli per prepararti<span className="advice-toggle" aria-hidden="true" /></summary>{advice.map(([title, body]) => <details key={title} className="advice"><summary>{title}<span className="advice-toggle" aria-hidden="true" /></summary><p>{body}</p></details>)}</details>
      </>}
      {tripTab === 'Chat e foto' && <GroupSpace key={tour.slug + groupSection} tour={tour} userId={authUser?.id || ''} uploaderName={account.name} onlineMedia={!!(supabase && authUser)} onSectionChange={setGroupSection} completed={tourCompleted} initialSection={groupSection} />}
      {tripTab === 'Programma' && <section className="journey-program"><h2>Le giornate del tour</h2>{tour.programNote && <p>{tour.programNote}</p>}{tour.stages?.length ? tour.stages.map((stage, i) => <details className="tour-section" key={stage.title}><summary><span className="stage-number">{String(i + 1).padStart(2, '0')}</span>{stage.title}<Plus size={18} /></summary><p>{stage.description}</p></details>) : <p>Il programma dettagliato non è ancora pubblicato: sarà confermato da STA.</p>}<p className="micro">Programma e aggiornamenti vengono confermati da STA.</p></section>}

    </>}
  </>;

  if (privacyAccount && tab !== 'privacy') return <div className="workspace" data-theme={previewTheme} data-appearance={appearance}>
    <div className="phone"><main id="main">
      <div className="page-heading"><h1>Prima di entrare</h1><p>Leggi l’informativa per completare il primo accesso con Google.</p></div>
      <form className="booking-form" onSubmit={saveGooglePrivacy}>
        <PrivacyNotice />
        <label className="marketing-choice">
          <input type="checkbox" required checked={privacyRead} onChange={event => setPrivacyRead(event.target.checked)} />
          <span>Ho letto l’informativa privacy</span>
        </label>
        {privacyError && <p role="alert">{privacyError}</p>}
        <button className="primary" disabled={!privacyRead || privacySaving}>Entra nell’Area personale</button>
        <button className="secondary" type="button" disabled={privacySaving} onClick={async () => {
          sessionStorage.removeItem(googleAccessPendingKey);
          const { error } = await supabase.auth.signOut({ scope: 'local' });
          if (error) { setPrivacyError('Non siamo riusciti a chiudere l’accesso. Riprova.'); return; }
          location.reload();
        }}>Esci</button>
      </form>
    </main></div>
  </div>;

  return <div className="workspace" data-theme={previewTheme} data-appearance={appearance} data-tutorial-target={tutorialTarget}>

    {approvalTour && <BookingApproval tour={approvalTour} live={!!supabase} hasPassengers={(bookingRequests.find(request => request.id === approvalRequestId)?.passengers?.length || 0) > 0} onClose={() => { rememberConfirmation(authUser?.id, approvalRequestId); setApprovalRequestId(''); }} onPrepare={() => { rememberConfirmation(authUser?.id, approvalRequestId); setApprovalRequestId(''); openJourney(approvalTour.slug, 'Preparazione'); }} onExplore={() => { rememberConfirmation(authUser?.id, approvalRequestId); setApprovalRequestId(''); openJourney(approvalTour.slug); }} />}
    <WelcomeExperience logo={staLogo} replay={tutorialReplay} onTarget={setTutorialTarget} onBusy={setWelcomeBusy} skipIntro={tab === 'privacy' || new URLSearchParams(location.search).get('anteprima') === 'account-creato'} />
    <div className="phone">
      <div className="demo-strip">AREA PERSONALE · account, garage, richieste, checklist, album e chat sono attivi</div>
      <header {...((tutorialTarget || approvalTour) ? { inert: '' } : {})}>{(tab !== 'start' || detail || bookingTour) && <button className="icon-button header-back" onClick={previousPanel} aria-label="Torna alla pagina precedente"><ArrowLeft size={21} /></button>}<button className="wordmark app-brand" onClick={() => go('start')} aria-label="Sardegna Trail Avventura, Home"><img src={staLogo} alt="" /><span className="brand-copy"><strong>SARDEGNA TRAIL AVVENTURA</strong><small>Non visitare la Sardegna. Vivila.</small></span></button><div className="header-actions"><button className="icon-button liked-shortcut" aria-label={`Tour che ti piacciono, ${liked.length} salvati`} title="Tour che ti piacciono" onClick={() => go('likes')}><Heart size={23} />{liked.length > 0 && <span>{liked.length}</span>}</button><button className="icon-button liked-shortcut" aria-label={isGuide ? `Richieste da gestire, ${pendingGuideRequests}` : `Aggiornamenti, ${unreadUpdates} da leggere`} onClick={() => go(isGuide ? 'organizer-updates' : 'updates')}><Bell size={22} />{notificationCount > 0 && <span>{notificationCount}</span>}</button></div></header>
      <main id="main" {...((tutorialTarget || approvalTour) ? { inert: '' } : {})} className={`${detail ? 'detail-main ' : ''}page-enter`} key={tab + (detail?.slug || '')}>
        {tab !== 'edit-profile' && tab !== 'privacy' && <SectionHelp hasStays={!!tour?.stays?.length} section={bookingTour ? 'booking' : detail ? 'detail' : tab === 'active' && !activeOverview && tour ? (tripTab === 'Preparazione' ? 'preparation' : tripTab === 'Programma' ? 'journey-program' : tripTab === 'Chat e foto' ? (groupSection === 'Foto e video' ? 'journey-photos' : 'journey-chat') : 'journey') : tab} blocked={welcomeBusy || !!approvalTour || new URLSearchParams(location.search).get('anteprima') === 'conferma'} />}
        {notice && <div className="notice" role="status">{notice}<button aria-label="Chiudi messaggio" onClick={() => setNotice('')}><X size={18} /></button></div>}
        {privacyUpdate && tab !== 'privacy' && <div className="notice privacy-update" role="status"><div><strong>Abbiamo aggiornato l’informativa privacy.</strong> Ti spieghiamo come trattiamo notifiche, foto dell’album e dati dopo l’eliminazione dell’account.<div className="privacy-update-actions"><button className="secondary" type="button" onClick={() => go('privacy')}>Leggi l’informativa</button><button className="primary" type="button" disabled={privacyUpdateSaving} onClick={async () => { setPrivacyUpdateSaving(true); try { await confirmPrivacyUpdate(PRIVACY_VERSION); setPrivacyUpdate(false); } catch { setNotice('Non siamo riusciti a registrare la presa visione. Riprova più tardi.'); } finally { setPrivacyUpdateSaving(false); } }}>Ho letto</button></div></div><button aria-label="Chiudi avviso" onClick={() => { try { sessionStorage.setItem('sta-privacy-update-dismissed', PRIVACY_VERSION); } catch { /* storage non disponibile */ } setPrivacyUpdate(false); }}><X size={18} /></button></div>}
        {new URLSearchParams(location.search).get('anteprima') === 'conferma' && !detail && !bookingTour && tab === 'home' ? <><p className="micro">Anteprima del messaggio · nessuna iscrizione modificata</p><TourUpdates tours={allTours.filter(event => event.slug === 'la-via-dei-giganti-2026')} notices={{ 'la-via-dei-giganti-2026': [bookingConfirmation(allTours.find(event => event.slug === 'la-via-dei-giganti-2026'), 'preview')] }} favorites={[]} joined={['la-via-dei-giganti-2026']} readIds={[]} onRead={() => {}} onPrepare={event => openJourney(event.slug, 'Preparazione')} onOpen={event => openJourney(event.slug)} /></> : bookingTour ? <BookingForm account={account} garage={ownedVehicles} onAccountSave={saveAccount} tour={bookingTour} onBack={() => setBookingTour(null)} onSave={async (data, newGarageVehicle) => {
            if (!supabase || !authUser) { setNotice('Accedi per inviare la richiesta.'); return; }
            try {
              const bookingAccount = { ...account, phone: data.phone.trim() };
              if (bookingAccount.phone !== account.phone) {
                await saveProfile(authUser.id, bookingAccount);
                setAccount(bookingAccount);
              }
              const submittedTour = bookingTour;
              const createdBooking = await createBooking(authUser.id, submittedTour.slug, data);
              setBookingRequests(current => [createdBooking, ...current.filter(item => item.id !== createdBooking.id)]);
              setRequested(submittedTour.slug);
              setBookingTour(null);
              const message = 'Richiesta inviata a STA. La trovi in Il mio tour, in attesa di conferma.';
              setNotice(message);
              window.scrollTo(0, 0);
              const silentTest = import.meta.env.DEV && new URLSearchParams(location.search).get('collaudo') === '1';
              if (!silentTest) {
                void Promise.allSettled([
                  notifyNewBooking(submittedTour, data),
                  sendPush({ bookingId: createdBooking.id }),
                ]);
              }
              if (newGarageVehicle && !await saveAccount(bookingAccount, [...ownedVehicles, newGarageVehicle])) {
                setNotice(`${message} Puoi aggiungere il mezzo al garage dal profilo.`);
              }
            } catch (error) { setNotice('Invio non riuscito: ' + error.message); }
          }} /> : detail ? <>
          <section className="expedition-ticket"><div className="expedition-ticket-top"><span className="expedition-kicker"><Compass size={14} aria-hidden="true" />{detail.type}</span><button className={`favorite ${favorites.includes(detail.slug) ? 'selected' : ''}`} aria-label={`${favorites.includes(detail.slug) ? 'Non mi piace più:' : 'Mi piace:'} ${detail.name}`} aria-pressed={favorites.includes(detail.slug)} onClick={() => favorite(detail.slug)}><Heart size={25} /></button></div><div className="tour-title-row"><h1 className="tour-title">{detail.name.split(' – ')[0]}</h1>{joinedTours.includes(detail.slug) && <span className="enrolled-badge"><Check size={14} />Iscritto</span>}</div>
          {detail.name.includes(' – ') && <p className="tour-subtitle">{detail.name.split(' – ').slice(1).join(' – ')}</p>}
          {appEventPartners[detail.slug] && <p className="tour-subtitle">Organizzato da <strong>{appEventPartners[detail.slug].organizer}</strong> · In collaborazione con Sardegna Trail Avventura</p>}
          <figure className="tour-detail-cover"><img src={tourCoverFor(detail.type)} alt="Paesaggio illustrativo del tour, generato con IA" /><figcaption>Immagine illustrativa · IA</figcaption></figure>
          <div className="event-date"><CalendarDays size={20} /><strong>{detail.period}</strong></div></section>
          <dl className="event-facts">
            <div><dt>Mezzo</dt><dd>{detail.type}</dd></div><div><dt>Difficoltà</dt><dd>{detail.level || 'Da confermare'}</dd></div>
            <div><dt>Durata</dt><dd>{detail.duration || 'Da confermare'}</dd></div><div><dt>Partenza</dt><dd>{detail.startLocation || 'Da confermare'}</dd></div>
            {detail.distance && <div><dt>Percorrenza</dt><dd>{/^\d+([.,]\d+)?$/.test(String(detail.distance).trim()) ? `${detail.distance} km` : detail.distance}</dd></div>}{detail.offroad && <div><dt>Fuoristrada</dt><dd>{detail.offroad}</dd></div>}
          </dl>
          <section className="tour-route-map" aria-label="Percorso illustrativo del tour">
            <div><span className="eyebrow">PERCORSO ILLUSTRATIVO</span><strong>{detail.startLocation || 'Partenza'} · {detail.duration || 'Tour STA'}</strong><small>La traccia dettagliata viene condivisa dalla guida.</small></div>
            <svg viewBox="0 0 150 72" aria-hidden="true"><path d="M8 55C29 47 29 17 54 23s18 37 43 25 27-31 45-19" /><circle cx="8" cy="55" r="4" /><circle cx="142" cy="29" r="4" /></svg>
          </section>
          {joinedTours.includes(detail.slug) ? <div className="enrolled-shortcuts"><button onClick={() => openJourney(detail.slug, 'Preparazione')}><List size={21} /><span>Checklist</span></button><button onClick={() => openGroup(detail.slug, 'Foto e video')}><Image size={21} /><span>Foto e video</span></button><button onClick={() => openGroup(detail.slug, 'Chat')}><Users size={21} /><span>Chat</span></button></div> : (requested === detail.slug || bookingRequests.some(request => request.slug === detail.slug && request.status === 'pending')) ? <div className="request-status"><Flag size={19} /><div><strong>Richiesta in attesa</strong><p>{'STA deve ancora confermare la tua partecipazione.'}</p><button className="secondary" onClick={() => { const request = bookingRequests.find(item => item.userId === authUser?.id && item.slug === detail.slug && item.status === 'pending'); if (request) changeBookingStatus(request, 'withdrawn'); }}>Ritira la richiesta</button></div></div> : null}
          <div className="tour-sections">
            <details className="tour-section"><summary>Il viaggio<Plus size={18} /></summary><p>{detail.description}</p>{detail.interest && <p><strong>Luoghi e interessi</strong><br />{detail.interest}</p>}{detail.accommodation && <p><strong>Pernottamento</strong><br />{detail.accommodation}</p>}</details>
            <details className="tour-section"><summary>Programma<span>{detail.stages?.length ? `${detail.stages.length} tappe` : 'Da definire'}</span><Plus size={18} /></summary>{detail.programNote && <p>{detail.programNote}</p>}{detail.stages?.length ? detail.stages.map((stage, i) => <div className="stage" key={stage.title}><span>{String(i + 1).padStart(2, '0')}</span><div><h3>{stage.title}</h3><p>{stage.description}</p></div></div>) : <p>Il programma dettagliato sarà confermato da STA.</p>}</details>
            <details className="tour-section"><summary>Cosa è incluso<Plus size={18} /></summary>{detail.included?.length ? <ul>{detail.included.map(text => <li key={text}>{text}</li>)}</ul> : <p>I servizi inclusi saranno confermati da STA.</p>}</details>
            <details className="tour-section"><summary>Cosa non è incluso<Plus size={18} /></summary>{detail.exclusions?.length ? <ul>{detail.exclusions.map(text => <li key={text}>{text}</li>)}</ul> : <p>Le esclusioni non sono ancora specificate nei dettagli dell’evento. Chiedi conferma a STA.</p>}</details>
            <details className="tour-section"><summary>Mezzo e dotazione richiesti<Plus size={18} /></summary>{detail.equipment?.length ? <ul>{detail.equipment.map(text => <li key={text}>{text}</li>)}</ul> : <p>I requisiti specifici saranno confermati da STA prima della partenza.</p>}</details>
          </div>

          <p className="micro">Informazioni dai contenuti dell’evento sul sito STA. La disponibilità dei posti richiede conferma.</p>
          <div className="tour-action"><div><span>Quota di partecipazione</span><strong>{detail.price?.trim() || (appEventPartners[detail.slug] ? 'Da confermare' : 'Su richiesta')}</strong></div>
            {!joinedTours.includes(detail.slug) && <button className="primary" disabled={detailPending || detailEnded} onClick={() => {
              if (!signedIn) { askAccess({ type: 'booking', slug: detail.slug }); return; }
              setBookingTour(detail);
              setNotice('');
              window.scrollTo(0, 0);
            }}>{detailEnded ? 'Evento concluso' : detailPending ? 'In attesa' : 'Richiedi di partecipare'}</button>}
            {appEventPartners[detail.slug]?.contacts.map(contact => <a key={contact.phone} className="secondary wide" style={{ textDecoration: 'none' }} href={`tel:${contact.phone.replace(/\s+/g, '')}`}>Chiama {contact.name} · {contact.phone}</a>)}
            <small>Nessun pagamento online. STA conferma ogni richiesta.</small>
          </div>

        </> : <>
          {tab === 'start' && <AppHome signedIn={signedIn} live={!!supabase} onTours={() => go('home')} onProfile={() => go('profile')} onChecklists={() => go('checklists')} />}
          {(tab === 'home' || tab === 'foryou' || tab === 'likes') && <>
            <div className="page-heading"><h1>{tab === 'likes' ? 'Tour che ti piacciono' : tab === 'foryou' ? 'Per te' : 'Tour in programma'}</h1>{tab === 'foryou' && <p>I tour delle categorie che ti interessano.</p>}{tab === 'likes' && <p>I tour che segui, con aggiornamenti e promemoria.</p>}</div>
            {tab === 'home' && <section className="catalogue-scene" aria-label="Paesaggio della Gallura, immagine illustrativa generata con IA"><img src={galluraPhoto} alt="Motociclisti su una pista tra i graniti della Gallura all’alba" /><div><span className="eyebrow">PARTENZE IN SARDEGNA</span><strong>Strade bianche, granito e orizzonti aperti.</strong></div></section>}
            {tab === 'likes' && <div className="paper followed-tour-info"><div className="section-heading compact"><Bell size={20} /><h3>Segui questi tour</h3></div><p>Il cuore raccoglie qui i tour che ti interessano. Dalla campanella puoi leggere gli avvisi pubblicati per quei tour.</p><p className="micro">Togli il cuore per smettere di seguirli. Email e notifiche sul telefono non sono ancora attive.</p></div>}
            {(tab === 'home' || tab === 'foryou') && <div className="tour-catalog-sections" aria-label="Sezioni del catalogo"><button aria-pressed={tab === 'home'} onClick={() => go('home')}>Tutti i tour</button><button aria-pressed={tab === 'foryou'} onClick={() => go('foryou')}><Sparkles size={15} />Per te</button></div>}
            <div className="layout-picker" aria-label="Visualizzazione tour"><button className={layout === 'list' ? 'active' : ''} aria-pressed={layout === 'list'} onClick={() => setLayout('list')}><List size={18} /> Elenco</button><button className={layout === 'icons' ? 'active' : ''} aria-pressed={layout === 'icons'} onClick={() => setLayout('icons')}><LayoutGrid size={18} /> Icone</button></div>
            {tab === 'foryou' && <button className="garage-summary category-summary" onClick={() => go('profile')}><span className="category-summary-items">{vehicles.length ? vehicles.map(category => <span className="category-summary-item" key={category}><VehicleIcon type={category} size={42} /><span>{category}</span></span>) : <span>Aggiungi i tuoi mezzi</span>}</span><ChevronRight size={16} /></button>}
            <div className="list-heading"><span>{tab === 'likes' ? 'I tuoi tour salvati' : tab === 'foryou' ? 'Compatibili con il garage' : 'Tutte le partenze'}</span><span role="status">{shown.length} tour</span></div>
            <div className={`tour-list ${layout === 'icons' ? 'icon-grid' : 'compact-list'}`}>{shown.map(item => <TourCard key={item.slug} item={item} />)}</div>
            {!shown.length && <div className="paper empty"><h3>{tab === 'likes' ? 'Salva i tour che ti interessano' : tab === 'foryou' ? 'Nessun tour per queste categorie' : 'Nessun tour in programma'}</h3><p>{tab === 'likes' ? 'Tocca il cuore in una scheda: ritroverai qui il tour e i suoi aggiornamenti.' : tab === 'foryou' ? 'Modifica i tuoi interessi dal profilo oppure esplora tutte le partenze.' : 'Le prossime partenze compariranno qui quando saranno pubblicate.'}</p>{(tab === 'foryou' || tab === 'likes') && <button className="secondary" onClick={() => go('home')}>Vedi tutti i tour</button>}</div>}

          </>}
          {tab === 'active' && <>{pendingOwnRequests.map(request => { const event = allTours.find(item => item.slug === request.slug); return event && <button key={request.id} className="booked-summary" onClick={() => openTour(event)}><Flag size={19} /><span><small>Richiesta in attesa</small><strong>{event.name.split(' – ')[0]}</strong></span><ChevronRight size={18} /></button>; })}
            {upcomingTours.length > 0 ? activeOverview ? <>
              <div className="page-heading"><h1>Il mio tour</h1><p>Apri il tour che vuoi preparare o seguire.</p></div>
              <div className="list-heading"><span>Le tue prenotazioni</span><span>{upcomingTours.length} tour</span></div>
              <div className="tour-list icon-grid">{upcomingTours.map(item => <TourCard key={item.slug} item={item} iconView bookedView />)}</div>
            </> : upcomingTours.some(event => event.slug === booked) ? journey : <div className="paper empty"><Flag size={32} /><h1>Il mio tour</h1><p>Questa partecipazione non è più tra i tuoi tour attivi.</p><button className="primary" onClick={() => setActiveOverview(true)}>Torna ai miei tour</button></div> : <div className="paper empty"><Flag size={32} /><h1>Il mio tour</h1><p>Quando la partecipazione è confermata, qui trovi tutto per prepararti e seguire il tour.</p><p>Non hai tour attivi. Puoi rivedere quelli conclusi in “I miei viaggi”.</p><button className="primary" onClick={() => go('home')}>Scopri i tour</button><button className="secondary" onClick={() => go('trips')}>I miei viaggi</button></div>}
          </>}
          {tab === 'trips' && (tripOverview ? history : archivedJourney)}
          {tab === 'reuse-checklist' && tour && <ChecklistPicker lists={personalChecklists} onCreate={() => go('checklists')} events={allTours.filter(event => joinedTours.includes(event.slug) || Object.hasOwn(tripChecklists, event.slug))} saved={tripChecklists} target={tour} onBack={() => openJourney(tour.slug, 'Preparazione')} onChoose={source => { let count = 0; if (source.kind === 'personal') { const list = personalChecklists.find(item => item.id === source.id); if (!list) return; const result = mergePersonalChecklist({ ...list, items: list.items.filter(item => source.itemIds.includes(item.id)) }, tour, tripChecklists[tour.slug]); setTripChecklists({ ...tripChecklists, [tour.slug]: result.items }); count = result.added; } else count = reuseSavedChecklist(source.id, tour.slug, source.itemIds); openJourney(tour.slug, 'Preparazione'); setNotice(count ? `${count} ${count === 1 ? 'voce personale aggiunta' : 'voci personali aggiunte'}. La dotazione della guida resta nella checklist.` : 'Le tue voci personali sono già presenti.'); }} />}
          {tab === 'checklists' && <ChecklistLibrary lists={personalChecklists} onSaveList={list => setPersonalChecklists(personalChecklists.some(item => item.id === list.id) ? personalChecklists.map(item => item.id === list.id ? list : item) : [...personalChecklists, list])} onRemoveList={id => setPersonalChecklists(personalChecklists.filter(item => item.id !== id))} events={allTours.filter(event => joinedTours.includes(event.slug) || Object.hasOwn(tripChecklists, event.slug))} saved={tripChecklists} onChange={(slug, items) => setTripChecklists({ ...tripChecklists, [slug]: items })} onBack={() => go('profile')} />}
          {tab === 'vehicle-icons' && <VehicleIconProposal />}
          {tab === 'access' && <AuthAccess onBack={() => { if (!returnFromAccess()) go('home'); }} googleError={googleError} preview={new URLSearchParams(location.search).get('anteprima') === 'account-creato'} />}
          {tab === 'privacy' && (new URLSearchParams(location.search).get('privacy') === 'passeggeri' ? <PassengerNotice /> : <PrivacyNotice standalone />)}
          {tab === 'reset-password' && <ResetPassword onComplete={() => go('profile', true)} onCancel={() => go('access', true)} />}
          {tab === 'edit-profile' && <AccountEditor account={account} garage={ownedVehicles} onPersist={saveAccount} onCancel={() => go('profile-settings')} onSave={async (next, garage) => { if (await saveAccount(next, garage)) { go('profile-settings'); setNotice('Profilo e garage salvati nel tuo account.'); } }} />}
          {tab === 'customers' && isGuide && <CustomerPanel assignments={guideAssignments} guides={guideRoster} account={account} marketing={marketing} garage={ownedVehicles} tours={allTours} joined={joinedTours} favorites={favorites} requests={bookingRequests} onBack={() => go('guide')} />}
          {import.meta.env.DEV && tab === 'device-test' && <DeviceTest userId={authUser?.id || ''} isGuide={isGuide} />}
          {tab === 'updates' && <TourUpdates live={!!supabase} onPrepare={event => openJourney(event.slug, 'Preparazione')} tours={allTours} notices={customerNotices} favorites={favorites} joined={joinedTours} readIds={readGuideNotices} onRead={ids => setReadGuideNotices([...new Set([...readGuideNotices, ...ids])])} onOpen={event => { if (joinedTours.includes(event.slug)) openJourney(event.slug); else openTour(event); }} />}
          {tab === 'organizer-updates' && <><div className="page-heading"><h1>Richieste da gestire</h1><p>Le nuove richieste compaiono qui e nel contatore della campanella.</p></div>
            <h3>Richieste di prenotazione</h3>
            {!bookingRequests.some(item => item.status === 'pending') && <p>Nessuna richiesta in attesa.</p>}
            {bookingRequests.filter(item => item.status === 'pending').map(item => <button className="garage-summary" key={item.id} onClick={() => { setOrganizerRead([...new Set([...organizerRead, item.id])]); go('guide'); }}><Flag size={20} /><span>{!organizerRead.includes(item.id) && <strong>Nuova richiesta · </strong>}{item.name}<small>{allTours.find(event => event.slug === item.slug)?.name}</small></span><ChevronRight size={18} /></button>)}
            <button className="secondary" onClick={() => go('guide')}>Apri le chat dei tour</button>
          </>}
          {tab === 'guide' && isGuide && authUser && <LiveGuidePanel tours={allTours} requests={bookingRequests} onChangeStatus={changeBookingStatus} onBack={() => go('profile')}>
            <section className="paper"><h2>Chat dei tour assegnati</h2>
              {allTours.filter(event => guideAssignments[event.slug]?.guideId === authUser?.id).map(event => <button className="garage-summary" key={event.slug} onClick={() => { setGuideChatSlug(event.slug); go('organizer-chat'); }}><Users size={20} /><span>{event.name}</span><ChevronRight size={18} /></button>)}
              {!allTours.some(event => guideAssignments[event.slug]?.guideId === authUser?.id) && <p>Le chat compariranno qui quando ti verrà assegnato un tour.</p>}
            </section>
          </LiveGuidePanel>}
          {tab === 'organizer-chat' && isGuide && authUser && guideAssignments[guideChatSlug]?.guideId === authUser?.id && <>
            <div className="page-heading"><h1>Chat del gruppo</h1><p>{allTours.find(event => event.slug === guideChatSlug)?.name}</p></div>
            <TourChat key={guideChatSlug + authUser.id} slug={guideChatSlug} userId={authUser.id} />
          </>}
          {tab === 'feedback' && authUser && <AppFeedback userId={authUser.id} />}
          {tab === 'profile' && <>
            <div className="profile-identity expedition-ticket"><div><span className="expedition-kicker">IL MIO PROFILO</span><h1>{account.name || 'Il mio account'}</h1></div><User size={24} aria-hidden="true" className="profile-avatar" /></div>
            <section className="profile-garage"><div className="section-heading"><h3>Il mio garage</h3><button className="secondary" onClick={() => go('edit-profile')}>+ Aggiungi mezzo</button></div>
              {ownedVehicles.length ? ownedVehicles.map(item => <button className="owned-vehicle-row profile-vehicle" key={item.id} onClick={() => go('edit-profile')}><VehicleIcon type={item.category} size={58} /><span className="owned-vehicle-name"><strong>{item.name}</strong><small>{item.category}</small></span><ChevronRight size={18} /></button>) : <p>Salva il tuo mezzo per ritrovarlo quando richiedi di partecipare a un tour.</p>}
            </section>
            <div className="profile-links">
              <button className="garage-summary" onClick={() => go('likes')}><Heart size={21} /><span>Tour che mi piacciono</span><span className="liked-count">{liked.length}</span><ChevronRight size={18} /></button>
              <button className="garage-summary" onClick={() => go('checklists')}><List size={21} /><span>Le mie checklist</span><ChevronRight size={18} /></button>
              <button className="garage-summary" onClick={() => go('rewards')}><Gift size={21} /><span>Punti e premi</span><ChevronRight size={18} /></button>
              {authUser && <button className="garage-summary" onClick={() => go('feedback')}><MessageSquare size={21} /><span>Lascia un feedback</span><ChevronRight size={18} /></button>}
            </div>
            {isGuide && <button className="garage-summary" onClick={() => go('guide')}><Flag size={21} /><span>Pannello guida</span><ChevronRight size={18} /></button>}
            <button className="secondary wide profile-manage" onClick={() => go('profile-settings')}><Settings size={19} />Gestisci profilo</button>
            <div className="profile-signout"><button className="secondary" onClick={async () => { await supabase?.auth.signOut(); localStorage.removeItem('sta-live-user'); Object.keys(localStorage).filter(key => key.startsWith('sta-prototype:') && key !== 'sta-prototype:appearance').forEach(key => localStorage.removeItem(key)); location.reload(); }}>Esci dall’account</button></div>
          </>}
          {tab === 'profile-settings' && <>
            <div className="page-heading"><div className="profile-settings-heading" data-help="appearance"><h1>Gestisci profilo</h1><div className="appearance-segment" role="group" aria-label="Aspetto"><button aria-label="Tema chiaro" title="Chiaro" aria-pressed={appearance === 'light'} onClick={() => setAppearance('light')}><Sun size={18} /></button><button aria-label="Tema scuro" title="Scuro" aria-pressed={appearance === 'dark'} onClick={() => setAppearance('dark')}><Moon size={18} /></button></div></div><p>I tuoi dati, le tue scelte.</p></div>
            <button className="garage-summary" data-help="personal-data" onClick={() => go('edit-profile')}><User size={21} /><span>Dati personali<small>{account.phone ? account.email : 'Aggiungi il tuo numero di telefono'}</small></span><ChevronRight size={18} /></button>
            <section className="paper preferences sta-info-section"><h3 className="sta-section-title">Email e notifiche</h3>
              <label className="switch-label" data-help="new-tours"><span>Avvisi sui nuovi tour<small>Ricevi avvisi sulle nuove partenze delle categorie che ti interessano. Facoltativo.</small></span><input type="checkbox" role="switch" checked={notifications} onChange={e => updatePreference('new_tours', e.target.checked)} /></label>
              <label className="switch-label" data-help="newsletter"><span>Newsletter STA<small>Ricevi via email novità STA e racconti di viaggio. Facoltativo.</small></span><input type="checkbox" role="switch" checked={newsletter} onChange={e => updatePreference('newsletter', e.target.checked)} /></label>
              <label className="switch-label" data-help="marketing"><span>Marketing e promozioni<small>Ricevi via email offerte e iniziative commerciali STA. Facoltativo.</small></span><input type="checkbox" role="switch" checked={marketing} onChange={e => updatePreference('marketing', e.target.checked)} /></label>
              <p className="micro">Puoi cambiare queste scelte quando vuoi. Le preferenze vengono salvate nel tuo account. Le email automatiche non sono ancora attive.</p>
              {supabase && authUser && <PushSettings userId={authUser.id} isGuide={isGuide} />}
            </section>
            <button className="garage-summary" data-help="checklists" onClick={() => go('checklists')}><List size={21} /><span>Modifica le mie checklist</span><ChevronRight size={18} /></button>
            <section className="preferences" data-help="interests"><h3>I miei interessi</h3><p>Le categorie da mostrare in “Per te”.</p><div className="vehicle-grid">{categories.map(category => <button className={vehicles.includes(category) ? 'vehicle selected' : 'vehicle'} key={category} aria-pressed={vehicles.includes(category)} onClick={() => toggleVehicle(category)}><VehicleIcon type={category} size={44} /><strong>{category}</strong>{vehicles.includes(category) ? <Check size={18} /> : <Plus size={18} />}</button>)}</div></section>
            <button className="garage-summary" data-help="replay-guide" onClick={() => { go('start'); setTutorialReplay(value => value + 1); }}><Compass size={21} /><span>Rivedi la guida dell’app</span><ChevronRight size={18} /></button><PrivacyNotice />{import.meta.env.DEV && <details className="profile-demo-tools"><summary>Strumenti di prova</summary><p className="micro">Il GPS a schermo bloccato resta da collaudare nella versione nativa.</p><button className="garage-summary" onClick={() => go('device-test')}>Prova sul tuo iPhone<ChevronRight size={18} /></button></details>}
            <div className="account-delete-footer">{supabase ? <a className="delete-account-link" href="mailto:sardegnatrailavventura@gmail.com?subject=Richiesta%20eliminazione%20account%20STA">Richiedi eliminazione account</a> : <button className="delete-account-link" onClick={() => { setDeleteAccountError(''); setDeleteAccountOpen(true); }}>Elimina account</button>}</div>
            {deleteAccountOpen && <div className="account-delete-backdrop"><section className="account-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-description" onKeyDown={event => { if (event.key === 'Escape' && !deletingAccount) setDeleteAccountOpen(false); if (event.key === 'Tab') { const buttons = [...event.currentTarget.querySelectorAll('button')]; const first = buttons[0]; const last = buttons[buttons.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } } }}>
              <h2 id="delete-account-title">Vuoi eliminare il tuo account?</h2>
              <p id="delete-account-description">Eliminando l’account perderai l’accesso a foto e video dei tour, chat, viaggi, garage e checklist. Perderai anche i punti e i premi associati. L’operazione non può essere annullata.</p>
              <p className="micro">In questa demo vengono eliminati il profilo e i dati personali salvati in questo browser.</p>
              {deleteAccountError && <p role="alert">{deleteAccountError}</p>}
              <div className="account-delete-actions"><button className="primary" autoFocus disabled={deletingAccount} onClick={() => setDeleteAccountOpen(false)}>Conserva account</button><button className="secondary delete-account-confirm" disabled={deletingAccount} onClick={deleteDemoAccount}>{deletingAccount ? 'Eliminazione…' : 'Sì, sono sicuro'}</button></div>
            </section></div>}

          </>}
          {tab === 'rewards' && <><span className="eyebrow">OGNI VIAGGIO LASCIA QUALCOSA</span><h1>I tuoi viaggi, i tuoi premi.</h1><div className="reward-hero"><Gift size={42} /><h2>Ogni viaggio conta.<br />Nuove avventure.</h2><p>Qui troverai i punti dei tour completati e i premi da scegliere quando il programma sarà attivo.</p></div><div className="paper"><h3>Come funzionerà</h3><div className="stage"><span>01</span><p>Partecipa a un tour STA.</p></div><div className="stage"><span>02</span><p>A viaggio concluso ricevi i punti previsti.</p></div><div className="stage"><span>03</span><p>Scegli fra sconti e gadget disponibili.</p></div><p className="micro">Il programma è in preparazione. Punti, soglie e premi non sono ancora attivi.</p></div></>}
        </>}
      </main>
      <nav aria-label="Navigazione principale" aria-hidden={!!tutorialTarget || !!approvalTour} {...((tutorialTarget || approvalTour) ? { inert: '' } : {})}>{navigation.map(({id, Icon, label}) => <button data-nav={id} key={id} className={(tab === id || (id === 'home' && tab === 'foryou')) ? 'current' : ''} aria-current={(tab === id || (id === 'home' && tab === 'foryou')) ? 'page' : undefined} onClick={() => go(id)}><Icon size={22} strokeWidth={tab === id ? 2.3 : 1.7} /><span>{id === 'profile' && !signedIn ? 'Accedi' : label}</span></button>)}</nav>
    </div>
  </div>;
}

const root = createRoot(document.getElementById('root'));
root.render(<App />);
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
