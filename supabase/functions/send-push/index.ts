// Self-contained Supabase Edge Function: send-push
// Hardened with timing-safe secret check, Web Push SSRF host allowlist, and per-user cap.

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

interface PushWebhookPayload {
  event?: 'request_created' | 'request_accepted';
  request_id?: string;
  ride_id?: string;
  requester_id?: string;
}

interface PushSubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const ALLOWED_PUSH_HOST_RE =
  /^([a-z0-9-]+\.)?(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com|push\.samsungosp\.com)$/i;

function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length === 0 || ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function isAllowedPushEndpoint(rawEndpoint: string): boolean {
  if (!rawEndpoint || rawEndpoint.length > 512) return false;
  try {
    const parsed = new URL(rawEndpoint);
    return parsed.protocol === 'https:' && ALLOWED_PUSH_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const expectedSecret = Deno.env.get('PUSH_WEBHOOK_SECRET')?.trim() ?? '';
  const providedSecret = req.headers.get('x-push-secret')?.trim() ?? '';

  if (!timingSafeEqualStr(expectedSecret, providedSecret)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')?.trim() ?? '';
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim() ?? '';
  const vapidSubject =
    Deno.env.get('VAPID_SUBJECT')?.trim() || 'mailto:bphccabpool@hyderabad.bits-pilani.ac.in';

  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    return new Response(JSON.stringify({ error: 'Missing required server configuration' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body: PushWebhookPayload;
  try {
    body = (await req.json()) as PushWebhookPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { event, request_id, ride_id, requester_id } = body;
  if (
    (event !== 'request_created' && event !== 'request_accepted') ||
    !ride_id ||
    !requester_id
  ) {
    return new Response(JSON.stringify({ error: 'Missing event fields' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: ride, error: rideError } = await admin
    .from('rides')
    .select('id, user_id, display_name, origin, destination')
    .eq('id', ride_id)
    .maybeSingle();

  if (rideError || !ride) {
    return new Response(JSON.stringify({ error: 'Ride not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let requesterName = 'A BPHC student';
  if (request_id) {
    const { data: reqRow } = await admin
      .from('ride_requests')
      .select('requester_name')
      .eq('id', request_id)
      .maybeSingle();
    if (reqRow?.requester_name) {
      requesterName = reqRow.requester_name;
    }
  }
  if (requesterName === 'A BPHC student') {
    const { data: requesterProfile } = await admin
      .from('profiles')
      .select('display_name')
      .eq('user_id', requester_id)
      .maybeSingle();
    if (requesterProfile?.display_name) {
      requesterName = requesterProfile.display_name;
    }
  }

  const routeText = `${ride.origin} → ${ride.destination}`;
  const targetUserId = event === 'request_created' ? ride.user_id : requester_id;
  const notificationPayload =
    event === 'request_created'
      ? {
          title: 'New Cab Join Request',
          body: `${requesterName} wants to join ${routeText}`,
          url: '/BPHC-Cab-Pool/',
          tag: `req-created-${request_id ?? ride_id}`,
        }
      : {
          title: 'Ride Request Accepted!',
          body: `${ride.display_name} accepted your request for ${routeText}. Tap to open chat`,
          url: '/BPHC-Cab-Pool/',
          tag: `req-accepted-${request_id ?? ride_id}`,
        };

  const { data: subs, error: subError } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', targetUserId)
    .limit(8);

  if (subError) {
    return new Response(JSON.stringify({ error: 'Failed to load subscriptions' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const subscriptions = (subs ?? []) as PushSubscriptionRow[];
  if (subscriptions.length === 0) {
    return new Response(JSON.stringify({ sent: 0, pruned: 0 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let sent = 0;
  const staleIds: string[] = [];
  const serialized = JSON.stringify(notificationPayload);

  await Promise.all(
    subscriptions.map(async (sub) => {
      if (!isAllowedPushEndpoint(sub.endpoint)) {
        staleIds.push(sub.id);
        return;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          serialized,
          { TTL: 86400 }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await admin.from('push_subscriptions').delete().in('id', staleIds);
  }

  return new Response(JSON.stringify({ sent, pruned: staleIds.length }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
