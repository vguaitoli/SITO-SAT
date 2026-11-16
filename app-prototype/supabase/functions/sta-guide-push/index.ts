import { createClient } from 'npm:@supabase/supabase-js@2.91.0';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';

function corsHeaders(request?: Request) {
  const origin = request?.headers.get('Origin') || '';
  const allowed = origin === 'http://localhost:5180'
    || origin === 'https://sta-app-preview.vercel.app'
    || (origin.startsWith('https://sta-app-preview-') && origin.endsWith('.vercel.app'));
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'https://sta-app-preview.vercel.app',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
  };
}

const json = (request: Request, body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: corsHeaders(request) });

async function getAppServer() {
  const exportedKeys = JSON.parse(Deno.env.get('STA_PUSH_VAPID_KEYS') || '');
  const vapidKeys = await webpush.importVapidKeys(exportedKeys, { extractable: false });
  return webpush.ApplicationServer.new({
    contactInformation: 'mailto:sardegnatrailavventura@gmail.com',
    vapidKeys,
  });
}

function secretKey() {
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  return keys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(request) });
  if (request.method !== 'POST') return json(request, { ok: false, message: 'Metodo non consentito.' }, 405);

  try {
    const authorization = request.headers.get('Authorization');
    if (!authorization) return json(request, { ok: false, message: 'Accesso richiesto.' }, 401);
    const url = Deno.env.get('SUPABASE_URL') || '';
    const publishableKeys = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}');
    const userClient = createClient(url, publishableKeys.default || Deno.env.get('SUPABASE_ANON_KEY') || '', {
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) return json(request, { ok: false, message: 'Sessione non valida.' }, 401);

    const adminKey = secretKey();
    if (!adminKey) throw new Error('Chiave di servizio non disponibile.');
    const admin = createClient(url, adminKey);
    const body = await request.json().catch(() => ({}));
    const isTest = body?.type === 'test';
    let recipientIds: string[] = [];
    let notification = { title: 'STA · Nuova richiesta', body: 'Una nuova richiesta attende la tua verifica.', url: '/' };

    if (body?.type === 'decision') {
      // Esito di una richiesta, verso il cliente che l'ha inviata. Lo può
      // chiedere solo una guida, e il testo dipende dallo stato salvato nel
      // database, non da ciò che dichiara chi chiama.
      const { data: guide } = await admin.from('sta_guides').select('user_id').eq('user_id', user.id).maybeSingle();
      if (!guide) return json(request, { ok: false, message: 'Operazione riservata alle guide.' }, 403);
      const bookingId = String(body?.bookingId || '');
      const { data: booking, error: bookingError } = await admin.from('sta_bookings')
        .select('id,user_id,tour_slug,status').eq('id', bookingId).maybeSingle();
      const messages: Record<string, { title: string; body: (tour: string) => string }> = {
        confirmed: { title: 'STA · Partecipazione confermata', body: tour => `La tua partecipazione a ${tour} è confermata. Apri l’app per prepararti.` },
        declined: { title: 'STA · Richiesta non accolta', body: tour => `La tua richiesta per ${tour} non è stata accolta. Apri l’app per i dettagli.` },
        cancelled: { title: 'STA · Partecipazione annullata', body: tour => `La tua partecipazione a ${tour} è stata annullata. Apri l’app per i dettagli.` },
      };
      const message = booking && messages[booking.status];
      if (bookingError || !booking || !booking.user_id || !message) {
        return json(request, { ok: false, message: 'Richiesta non valida.' }, 403);
      }
      recipientIds = [booking.user_id];
      notification = { title: message.title, body: message.body(booking.tour_slug.replaceAll('-', ' ')), url: '/' };
    } else if (isTest) {
      // Prova disponibile a tutti dal profilo: va solo ai dispositivi di chi la
      // chiede, quindi non serve controllare il ruolo.
      recipientIds = [user.id];
      notification = { title: 'STA · Notifiche attive', body: 'Questa è una notifica di prova inviata dall’Area personale.', url: '/' };
    } else {
      const bookingId = String(body?.bookingId || '');
      const { data: booking, error: bookingError } = await admin.from('sta_bookings')
        .select('id,user_id,tour_slug,participant_name,status').eq('id', bookingId).maybeSingle();
      if (bookingError || !booking || booking.user_id !== user.id || booking.status !== 'pending') {
        return json(request, { ok: false, message: 'Richiesta non valida.' }, 403);
      }
      const { data: guides } = await admin.from('sta_guides').select('user_id');
      recipientIds = (guides || []).map(item => item.user_id);
      notification = {
        title: 'STA · Nuova richiesta',
        body: `${booking.participant_name} ha richiesto di partecipare a ${booking.tour_slug.replaceAll('-', ' ')}.`,
        url: '/',
      };
    }

    if (!recipientIds.length) return json(request, { ok: true, sent: 0 });
    const { data: subscriptions } = await admin.from('sta_push_subscriptions')
      .select('id,endpoint,subscription').in('user_id', recipientIds);
    const appServer = await getAppServer();
    let sent = 0;
    await Promise.all((subscriptions || []).map(async item => {
      try {
        const subscriber = appServer.subscribe(item.subscription);
        await subscriber.pushTextMessage(JSON.stringify(notification), { ttl: 300 });
        sent += 1;
      } catch (error) {
        if (error instanceof webpush.PushMessageError && error.isGone()) {
          await admin.from('sta_push_subscriptions').delete().eq('id', item.id);
        }
        console.error('Push non inviata', error);
      }
    }));
    return json(request, { ok: true, sent });
  } catch (error) {
    console.error('Funzione push non riuscita', error);
    return json(request, { ok: false, message: 'Servizio notifiche temporaneamente non disponibile.' }, 500);
  }
});
