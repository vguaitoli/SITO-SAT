import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_STA_SUPABASE_URL;
const key = import.meta.env.VITE_STA_SUPABASE_PUBLISHABLE_KEY;
const REMEMBER_AUTH_KEY = 'sta-auth-remember';

const authStorage = {
  getItem(storageKey) {
    return sessionStorage.getItem(storageKey) ?? localStorage.getItem(storageKey);
  },
  setItem(storageKey, value) {
    if (localStorage.getItem(REMEMBER_AUTH_KEY) === '1') {
      localStorage.setItem(storageKey, value);
      sessionStorage.removeItem(storageKey);
    } else {
      sessionStorage.setItem(storageKey, value);
      localStorage.removeItem(storageKey);
    }
  },
  removeItem(storageKey) {
    sessionStorage.removeItem(storageKey);
    localStorage.removeItem(storageKey);
  },
};

export function rememberSessionEnabled() {
  return localStorage.getItem(REMEMBER_AUTH_KEY) === '1';
}

export function setRememberSession(enabled) {
  if (enabled) localStorage.setItem(REMEMBER_AUTH_KEY, '1');
  else localStorage.removeItem(REMEMBER_AUTH_KEY);
}

export const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage },
}) : null;

export const googleAccessEnabled = !!supabase && import.meta.env.VITE_STA_GOOGLE_AUTH === 'true';
export const googleAccessPendingKey = 'sta-google-access-pending';

export async function acknowledgePrivacy(version) {
  const { error } = await supabase.rpc('sta_acknowledge_privacy', { p_version: version });
  if (error) throw error;
}

/** Registra la presa visione di una versione aggiornata, senza toccare la prima. */
export async function confirmPrivacyUpdate(version) {
  const { error } = await supabase.rpc('sta_confirm_privacy_update', { p_version: version });
  if (error) throw error;
}

/** Ultima versione dell'informativa di cui il profilo ha preso visione. */
export function lastPrivacyVersion(profile) {
  return profile?.privacy_current_version || profile?.privacy_version || '';
}

function bookingFromRow(item) {
  return {
    id: item.id, userId: item.user_id, slug: item.tour_slug, status: item.status, name: item.participant_name,
    email: item.email, phone: item.phone, vehicle: item.vehicle_name,
    vehicleCategory: item.vehicle_category, people: String(item.people),
    passengers: item.passengers, selectedOptions: item.selected_options,
    notes: item.notes, createdAt: item.created_at, decidedAt: item.decided_at,
  };
}

export async function loadAccount(user) {
  if (!supabase || !user) return null;
  const [profile, preferences, vehicles, bookings, role, guides, assignments] = await Promise.all([
    supabase.from('sta_profiles').select('*').eq('user_id', user.id).single(),
    supabase.from('sta_preferences').select('*').eq('user_id', user.id).single(),
    supabase.from('sta_vehicles').select('*').eq('user_id', user.id).order('created_at'),
    supabase.from('sta_bookings').select('*').order('created_at', { ascending: false }),
    supabase.from('sta_guides').select('user_id').eq('user_id', user.id).maybeSingle(),
    supabase.from('sta_guides').select('user_id,display_name'),
    supabase.from('sta_tour_guides').select('tour_slug,guide_id'),
  ]);
  for (const result of [profile, preferences, vehicles, bookings, role, guides, assignments]) {
    if (result.error) throw result.error;
  }
  return {
    profile: profile.data,
    preferences: preferences.data,
    vehicles: vehicles.data.map(item => ({ id: item.id, name: item.name, category: item.category })),
    bookings: bookings.data.map(bookingFromRow),
    isGuide: !!role.data,
    guides: guides.data,
    assignments: assignments.data,
  };
}

export async function saveProfile(userId, account) {
  const { error } = await supabase.from('sta_profiles').update({
    full_name: account.name.trim(), phone: account.phone.trim(),
  }).eq('user_id', userId);
  if (error) throw error;
}

export async function syncVehicles(userId, before, after) {
  const removed = before.filter(item => !after.some(next => next.id === item.id));
  const added = after.filter(item => !before.some(previous => previous.id === item.id));
  for (const item of removed) {
    const { error } = await supabase.from('sta_vehicles').delete().eq('id', item.id).eq('user_id', userId);
    if (error) throw error;
  }
  if (added.length) {
    const { error } = await supabase.from('sta_vehicles').insert(added.map(item => ({
      id: item.id, user_id: userId, name: item.name, category: item.category,
    })));
    if (error) throw error;
  }
}

export async function createBooking(userId, slug, data) {
  const row = {
    id: crypto.randomUUID(), user_id: userId, tour_slug: slug, status: 'pending',
    participant_name: data.name, email: data.email, phone: data.phone,
    vehicle_name: data.vehicle, vehicle_category: data.vehicleCategory,
    people: Number(data.people), passengers: data.passengers,
    selected_options: data.selectedOptions, notes: data.notes,
  };
  const { data: saved, error } = await supabase.from('sta_bookings').insert(row).select().single();
  if (error?.code === '23505') throw new Error('Hai già una richiesta o una partecipazione per questo tour. La trovi in Il mio tour.');
  if (error) throw error;
  return bookingFromRow(saved);
}

export async function changeBooking(id, status) {
  const { data, error } = await supabase.rpc('sta_change_booking_status', { p_id: id, p_status: status }).single();
  if (error) throw error;
  return bookingFromRow(data);
}

export async function savePreferences(userId, preferences) {
  const { error } = await supabase.from('sta_preferences').update(preferences).eq('user_id', userId);
  if (error) throw error;
}

export async function loadGuideCustomers() {
  const [profiles, preferences] = await Promise.all([
    supabase.from('sta_profiles').select('user_id,email,full_name,phone,created_at').order('created_at', { ascending: false }),
    supabase.from('sta_preferences').select('user_id,newsletter,marketing,new_tours'),
  ]);
  if (profiles.error) throw profiles.error;
  if (preferences.error) throw preferences.error;
  const byUser = new Map(preferences.data.map(item => [item.user_id, item]));
  return profiles.data.map(item => ({ ...item, preferences: byUser.get(item.user_id) }));
}

export async function loadGuideAssignments() {
  const [guides, assignments] = await Promise.all([
    supabase.from('sta_guides').select('user_id,display_name'),
    supabase.from('sta_tour_guides').select('tour_slug,guide_id'),
  ]);
  if (guides.error) throw guides.error;
  if (assignments.error) throw assignments.error;
  return { guides: guides.data, assignments: Object.fromEntries(assignments.data.map(item => [item.tour_slug, item.guide_id])) };
}

export async function assignTourGuide(slug, guideId) {
  const { error } = await supabase.rpc('sta_assign_guide', { p_tour_slug: slug, p_guide_id: guideId || null });
  if (error) throw error;
}
