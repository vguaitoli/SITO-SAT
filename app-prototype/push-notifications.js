import { supabase } from './supabase.js';

const publicKey = import.meta.env.VITE_STA_PUSH_PUBLIC_KEY?.trim();

function decodePublicKey(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(raw, character => character.charCodeAt(0));
}

export function pushAvailability() {
  return Boolean(publicKey && window.isSecureContext && 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window);
}

export async function saveGuidePushSubscription(userId) {
  if (!pushAvailability()) throw new Error('Le notifiche push non sono disponibili su questo dispositivo. Apri l’Area personale da un indirizzo HTTPS aggiornato.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Le notifiche non sono autorizzate. Puoi abilitarle dalle impostazioni del browser o dell’app.');
  const registration = await navigator.serviceWorker.register('/device-sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodePublicKey(publicKey) });
  }
  const { error } = await supabase.from('sta_push_subscriptions').upsert({
    user_id: userId,
    endpoint: subscription.endpoint,
    subscription: subscription.toJSON(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'endpoint' });
  if (error) throw error;
  return subscription;
}

export async function removeGuidePushSubscription(userId) {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  const { error } = await supabase.from('sta_push_subscriptions').delete().eq('user_id', userId).eq('endpoint', endpoint);
  if (error) throw error;
}

export async function sendGuidePush(payload) {
  // Pass the account session explicitly. This avoids iOS standalone apps
  // falling back to the public key when they invoke an Edge Function.
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('La sessione non è più attiva. Esci e accedi di nuovo per riattivare le notifiche.');
  const { data, error } = await supabase.functions.invoke('sta-guide-push', {
    body: payload,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) throw error;
  if (!data?.ok) throw new Error(data?.message || 'Invio della notifica non riuscito.');
  return data;
}
