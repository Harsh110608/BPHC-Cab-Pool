// Self-contained Supabase Edge Function: send-push
// Supports request_created, request_accepted, chat_message, and bug_report with Web Push SSRF guard.

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

interface PushWebhookPayload {
  event?: 'request_created' | 'request_accepted' | 'chat_message' | 'bug_report';
  request_id?: string;
  ride_id?: string;
  requester_id?: string;
  sender_id?: string;
  message_preview?: string;
  bug_id?: string;
  admin_user_id?: string;
  reporter_name?: string;
  reporter_email?: string;
  device_info?: string;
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

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

function isAllowedPushEndpoint(rawEndpoint: string): boolean {
  if (!rawEndpoint || rawEndpoint.length > 512) return false;
  try {
    const parsed = new URL(rawEndpoint);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      parsed.port === '' &&
      ALLOWED_PUSH_HOST_RE.test(parsed.hostname)
    );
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

  const MAX_BODY_BYTES = 16384;
  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ error: 'Payload too large' }), {
      status: 413,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body: PushWebhookPayload;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return new Response(JSON.stringify({ error: 'Payload too large' }), {
        status: 413,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    body = JSON.parse(rawBody) as PushWebhookPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const {
    event,
    request_id,
    ride_id,
    requester_id,
    sender_id,
    message_preview,
    bug_id,
    admin_user_id,
    reporter_name,
    reporter_email,
    device_info,
  } = body;

  const isBugReportEvent = event === 'bug_report';
  if (
    (!isBugReportEvent &&
      event !== 'request_created' &&
      event !== 'request_accepted' &&
      event !== 'chat_message') ||
    (isBugReportEvent && !isValidUuid(bug_id)) ||
    (!isBugReportEvent &&
      (!isValidUuid(ride_id) ||
        !isValidUuid(requester_id) ||
        (request_id !== undefined && request_id !== null && !isValidUuid(request_id)) ||
        (event === 'chat_message' && !isValidUuid(sender_id))))
  ) {
    return new Response(JSON.stringify({ error: 'Missing or invalid event fields' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let targetUserId = '';
  let notificationPayload: Record<string, unknown> = {};

  if (isBugReportEvent) {
    const { data: bugRow, error: bugError } = await admin
      .from('bug_reports')
      .select('id, message, device_info, reporter_name, reporter_email')
      .eq('id', bug_id)
      .maybeSingle();

    if (bugError || !bugRow) {
      return new Response(JSON.stringify({ error: 'Bug report not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const adminEmailEnv = Deno.env.get('ADMIN_EMAIL')?.trim().toLowerCase() ?? '';
    if (adminEmailEnv) {
      const { data: adminProfile } = await admin
        .from('profiles')
        .select('user_id')
        .ilike('email', adminEmailEnv)
        .maybeSingle();
      if (adminProfile?.user_id) {
        targetUserId = adminProfile.user_id;
      }
    }

    if (!targetUserId && typeof admin_user_id === 'string' && admin_user_id.trim()) {
      targetUserId = admin_user_id.trim();
    }

    if (!targetUserId) {
      return new Response(JSON.stringify({ sent: 0, pruned: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rawSnippet =
      (typeof bugRow.message === 'string' && bugRow.message) ||
      (typeof message_preview === 'string' && message_preview) ||
      'New glitch reported';
    const cleanSnippet = rawSnippet.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 100);
    const rawReporterName =
      (typeof bugRow.reporter_name === 'string' && bugRow.reporter_name) ||
      (typeof reporter_name === 'string' && reporter_name) ||
      '';
    const cleanReporterName = rawReporterName.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 50);
    const rawReporterEmail =
      (typeof bugRow.reporter_email === 'string' && bugRow.reporter_email) ||
      (typeof reporter_email === 'string' && reporter_email) ||
      '';
    const cleanReporterEmail = rawReporterEmail.trim().replace(/[\r\n\t]+/g, '').slice(0, 80);
    const rawDevice =
      (typeof bugRow.device_info === 'string' && bugRow.device_info) ||
      (typeof device_info === 'string' && device_info) ||
      '';
    const cleanDevice = rawDevice.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 60);

    const reporterTag = cleanReporterName
      ? cleanReporterEmail
        ? `${cleanReporterName} (${cleanReporterEmail})`
        : cleanReporterName
      : cleanReporterEmail;

    const bodyParts = [
      reporterTag ? `From ${reporterTag}` : '',
      cleanSnippet,
      cleanDevice,
    ].filter(Boolean);

    notificationPayload = {
      type: 'bug_report',
      title: 'BPHC Cab Pool — New Glitch Report',
      body: bodyParts.join(' • ').slice(0, 180),
      url: '/BPHC-Cab-Pool/?bugs=open',
      tag: `bug-report-${bug_id}`,
    };
  } else {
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
        .select('requester_name, status')
        .eq('id', request_id)
        .eq('ride_id', ride_id)
        .eq('requester_id', requester_id)
        .maybeSingle();
      if (!reqRow) {
        return new Response(JSON.stringify({ error: 'Ride request mismatch' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (event === 'chat_message' && reqRow.status !== 'accepted') {
        return new Response(JSON.stringify({ error: 'Chat not accepted' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (reqRow.requester_name) {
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
    targetUserId = event === 'request_created' ? ride.user_id : requester_id!;

    if (event === 'chat_message') {
      if (sender_id !== ride.user_id && sender_id !== requester_id) {
        return new Response(JSON.stringify({ error: 'Invalid chat sender' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const isPosterSender = sender_id === ride.user_id;
      targetUserId = isPosterSender ? requester_id! : ride.user_id;
      const senderName = isPosterSender ? ride.display_name : requesterName;
      const cleanPreview =
        typeof message_preview === 'string' && message_preview.trim()
          ? message_preview.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 120)
          : `New message on ${routeText}`;

      notificationPayload = {
        type: 'chat_message',
        title: `Message from ${senderName}`,
        body: cleanPreview,
        url: '/BPHC-Cab-Pool/?tab=my-rides',
        tag: `chat-${request_id ?? ride_id}`,
      };
    } else if (event === 'request_created') {
      notificationPayload = {
        type: 'request_created',
        title: 'New Cab Join Request',
        body: `${requesterName} wants to join ${routeText}`,
        url: '/BPHC-Cab-Pool/?tab=my-rides',
        tag: `req-created-${request_id ?? ride_id}`,
      };
    } else {
      notificationPayload = {
        type: 'request_accepted',
        title: 'Ride Request Accepted!',
        body: `${ride.display_name} accepted your request for ${routeText}. Tap to open chat`,
        url: '/BPHC-Cab-Pool/?tab=my-rides',
        tag: `req-accepted-${request_id ?? ride_id}`,
      };
    }
  }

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
