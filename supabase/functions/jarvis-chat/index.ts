// Privacy-Scrubbed Adaptive Hybrid J.A.R.V.I.S. Edge Function (jarvis-chat)
// Auth: verify_jwt=true + exact @hyderabad.bits-pilani.ac.in Google OAuth check
// Guardrails: server-side spam, domain & prompt-injection gate before router/Gemini; at most 1 Gemini fetch per request
// Privacy: ZERO access to private chat messages (ride_messages is never queried)

import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://harsh110608.github.io',
  'http://localhost:4173',
]);

const CAMPUS_DOMAIN = 'hyderabad.bits-pilani.ac.in';
const MAX_MESSAGE_CHARS = 400;
const MAX_HISTORY_TURNS = 4;
const GEMINI_TIMEOUT_MS = 5500;

const DOMAIN_SINGLE_WORDS = new Set([
  'ride', 'rides', 'cab', 'cabs', 'taxi', 'pool', 'pooling', 'seat', 'seats', 'seater',
  'cotraveler', 'cotravelers', 'traveler', 'travelers', 'request', 'requests', 'requested',
  'accept', 'accepted', 'decline', 'declined', 'pending', 'approve', 'approved',
  'join', 'joined', 'chat', 'chats', 'message', 'messages', 'inbox', 'split', 'fare',
  'time', 'window', 'flexibility', 'date', 'tomorrow', 'tmrw', 'today',
  'morning', 'afternoon', 'evening', 'night', 'am', 'pm', 'airport', 'rgia', 'shamshabad',
  'bphc', 'bitsh', 'bits', 'campus', 'gate', 'secunderabad', 'secunderbad', 'secundrabad', 'secbad', 'secbd', 'scbd', 'sc',
  'kacheguda', 'kchg', 'kcg', 'lingampally', 'lpi', 'nampally', 'hyb', 'hyd', 'cherlapally', 'chz',
  'begumpet', 'ameerpet', 'jbs', 'mgbs', 'paradise', 'miyapur', 'kukatpally', 'hitec',
  'gachibowli', 'jubilee', 'banjara', 'madhapur', 'mall', 'malls', 'metro', 'station',
  'stations', 'railway', 'train', 'flight', 'hostel',
  // Hinglish transit keywords
  'kal', 'aaj', 'parso', 'parson', 'subah', 'savere', 'dopahar', 'shaam', 'sham',
  'raat', 'rat', 'baje', 'log', 'logo', 'logon', 'bande', 'jan', 'jane', 'jaana', 'jana',
  'daal', 'daalo', 'karo', 'karde', 'kisi', 'aayi', 'aaya', 'hua', 'hui', 'hue',
  'meri', 'mera', 'mere', 'nhi', 'nahi', 'chalu', 'karna', 'batao', 'dikhao', 'kitne',
  // App, privacy & alert keywords
  'alert', 'alerts', 'notification', 'notifications', 'notify', 'push', 'resync',
  'permission', 'blocked', 'denied', 'email', 'emails', 'mail',
  'gmail', 'phone', 'number', 'whatsapp', 'iphone', 'ios', 'safari', 'android', 'chrome',
  'install', 'pwa', 'home', 'website', 'app', 'bell', 'settings', 'setting', 'gear',
  'icon', 'option', 'dark', 'light', 'mode', 'theme', 'night', 'appearance', 'privacy',
  'expiry', 'expire', 'expires', 'expired', 'delete', 'deleted', 'login', 'logout',
  'jarvis', 'deploy', 'post', 'posted', 'find', 'search', 'book', 'booking', 'need',
  'looking', 'share', 'available', 'open', 'filter', 'same', 'cancel', 'edit',
  'female', 'male', 'gender', 'profile', 'account', 'year', 'batch', 'status',
  'brief', 'summary', 'summarize', 'summarise', 'help', 'guide', 'navigate', 'swap', 'refresh',
  'pull', 'report', 'reported', 'reporting', 'flag', 'flagged', 'suspicious', 'fake', 'spam', 'withdraw',
  'koi', 'hai', 'kya', 'chahiye', 'milegi',
  // UI & bug reporting keywords
  'bug', 'bugs', 'glitch', 'error', 'broken', 'suggestion', 'suggestions', 'suggest',
  'feature', 'idea', 'clock', 'picker', 'circular', 'dial', 'calendar', 'lag', 'lags',
  'laggy', 'lagging', 'slow', 'freeze', 'freezes', 'freezing', 'froze', 'stuck', 'crash',
  'crashes', 'crashing', 'crashed', 'ui', 'button', 'buttons', 'screen', 'drawer', 'scroll',
  'scrolling', 'layout', 'overlap', 'overlaps', 'overlapping', 'loading', 'load', 'blank',
  'toggle', 'switch', 'menu', 'submenu', 'card', 'cards', 'badge', 'issue', 'issues',
  'problem', 'problems', 'misaligned', 'unresponsive',
]);

const DOMAIN_PHRASES = [
  'co-traveler',
  'co traveler',
  'home screen',
  'dark mode',
  'light mode',
  'night mode',
  'same year',
  'female only',
  'male only',
  'book a ride',
  'book a cab',
  'need a cab',
  'looking for a ride',
  'share a cab',
  'available rides',
  'open rides',
  'turn on notifications',
  'enable notifications',
  'enable alerts',
  'push alerts',
  'sign in',
  'sign out',
  'ke liye',
  'kar de',
  'kar do',
  'daal de',
  'kisi ne',
  'jaana hai',
  'jana hai',
  'not working',
  "doesn't work",
  'doesnt work',
  "won't open",
  'wont open',
  "isn't working",
  'isnt working',
  "isn't loading",
  'isnt loading',
  'hard to read',
  'not loading',
  'not updating',
  'not responding',
];

const PROMPT_INJECTION_RE =
  /\b(ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|reveal\s+(?:your\s+)?system\s+prompt|hidden\s+instructions|developer\s+mode|bypass\s+(?:your\s+)?rules|pretend\s+you\s+have\s+no\s+restrictions)\b/i;

const SHORT_FOLLOWUP_RE =
  /^(?:yes|yeah|yep|no|nope|sure|okay|ok|2|3|4|5|6|7|8|male|female|any)$/i;

interface HistoryTurn {
  role?: string;
  text?: string;
}

interface JarvisChatPayload {
  warmup?: unknown;
  message?: unknown;
  history?: unknown;
  clientNeedScore?: unknown;
}

interface GeminiStructuredOutput {
  reply?: unknown;
  action?: unknown;
  theme?: unknown;
  ride_draft?: unknown;
  report_draft?: unknown;
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin =
    origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://harsh110608.github.io';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatFirstName(rawDisplayName: string): string {
  const firstToken = rawDisplayName.trim().split(/\s+/).find(Boolean) ?? '';
  if (!firstToken) return 'there';
  return firstToken.charAt(0).toUpperCase() + firstToken.slice(1).toLowerCase();
}

function buildNameTokens(rawDisplayName: string): string[] {
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of rawDisplayName.split(/[^A-Za-z]+/)) {
    const clean = part.trim();
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tokens.push(clean);
    }
  }
  tokens.sort((a, b) => b.length - a.length);
  return tokens;
}

function isGarbledOrSpam(text: string): boolean {
  const safe = text.slice(0, MAX_MESSAGE_CHARS).trim();
  if (!safe) return false;

  let runChar = '';
  let runLen = 0;
  for (let i = 0; i < safe.length; i += 1) {
    const ch = safe[i];
    if (ch === runChar) {
      runLen += 1;
      if (runLen >= 8) return true;
    } else {
      runChar = ch;
      runLen = 1;
    }
  }

  const tokens = safe.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (/^https?:\/\//i.test(tok)) continue;
    if (tok.length > 40) return true;
  }

  const nonSpace = safe.replace(/\s+/g, '').toLowerCase();
  if (nonSpace.length >= 10) {
    const counts = new Map<string, number>();
    let maxFreq = 0;
    for (let i = 0; i < nonSpace.length; i += 1) {
      const c = nonSpace[i];
      const next = (counts.get(c) ?? 0) + 1;
      counts.set(c, next);
      if (next > maxFreq) maxFreq = next;
    }
    if (counts.size <= 3 && nonSpace.length >= 12) return true;
    if (maxFreq / nonSpace.length > 0.75) return true;
  }

  return false;
}

function isDomainRelevant(text: string): boolean {
  const lower = text.slice(0, MAX_MESSAGE_CHARS).toLowerCase();
  for (const phrase of DOMAIN_PHRASES) {
    if (lower.includes(phrase)) return true;
  }
  const tokens = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (DOMAIN_SINGLE_WORDS.has(tok)) return true;
  }
  return false;
}

function isOffTopicBlocked(rawMessage: string, historyLen: number): boolean {
  const safe = rawMessage.slice(0, MAX_MESSAGE_CHARS);
  if (PROMPT_INJECTION_RE.test(safe)) return true;
  if (isDomainRelevant(safe)) return false;
  if (historyLen > 0 && SHORT_FOLLOWUP_RE.test(safe.trim())) return false;
  return true;
}

function scrubPii(
  input: string,
  nameTokens: string[],
  emailLocalPart = ''
): string {
  let text = input.slice(0, MAX_MESSAGE_CHARS);

  // 1. All email addresses (campus + personal) -> [EMAIL]
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]');

  // 2. Phone numbers (10-digit, +91, spaced, dashed, parenthesized) -> [PHONE]
  text = text.replace(/(?:\+?91[\s-]?)?(?:0[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[PHONE]');
  text = text.replace(/(?<!\w)(?:\(\+?\d{1,3}\)\s*)?\+?\d[\d\s()-]{8,18}\d(?!\w)/g, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 10 ? '[PHONE]' : match;
  });

  // 3. BITS IDs (full 12-13 char IDs + short campus usernames like f20260575) & caller email username -> [ID]
  text = text.replace(/\b202\d[A-Za-z0-9]{4,8}[HPGhpg]\b/g, '[ID]');
  text = text.replace(/\b[fhpFHP]20\d{2}[0-9A-Za-z]{2,6}\b/g, '[ID]');
  const cleanLocal = emailLocalPart.trim();
  if (cleanLocal.length >= 3) {
    const localRe = new RegExp(`\\b${escapeRegExp(cleanLocal)}\\b`, 'gi');
    text = text.replace(localRe, '[ID]');
  }

  // 4. Every name token of the caller (first, middle, surname, any case) -> [USER]
  for (const token of nameTokens) {
    const re = new RegExp(`\\b${escapeRegExp(token)}\\b`, 'gi');
    text = text.replace(re, '[USER]');
  }

  return text;
}

function computeServerEffectiveNeed(message: string, clientNeedRaw: unknown): number {
  const clientNeed =
    typeof clientNeedRaw === 'number' && Number.isFinite(clientNeedRaw)
      ? Math.min(1, Math.max(0, clientNeedRaw))
      : 0.35;

  const trimmed = message.trim();
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const hasQuestion =
    trimmed.includes('?') ||
    /\b(did|why|how|when|anyone|can you|should i|what if|accepted|waiting|kya|kisi)\b/i.test(
      trimmed
    );
  const hasComplexity =
    words > 7 ||
    /\b(and|also|but|before|after|earlier|hours?\s+before|mins?\s+earlier|flight|train|ke\s+liye)\b/i.test(
      trimmed
    );

  let serverFloor = 0.08;
  if (hasQuestion) serverFloor += 0.15;
  if (hasComplexity) serverFloor += 0.2;

  if (words <= 3 && !trimmed.includes('?')) {
    return Math.min(0.35, Math.max(serverFloor, clientNeed));
  }

  return Math.min(1, Math.max(serverFloor, clientNeed));
}

function isRideActive(departureIso: string, flexibilityMins: number): boolean {
  const depMs = Date.parse(departureIso);
  if (!Number.isFinite(depMs)) return false;
  const expiryMs = depMs + Math.max(15, flexibilityMins || 60) * 60 * 1000;
  return expiryMs > Date.now();
}

function getTodayIstParts(): {
  todayIso: string;
  todayWeekday: string;
  currentYear: number;
  nextYearJan3: string;
} {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const currentYear = Number(map.year);
  const todayIso = `${map.year}-${map.month}-${map.day}`;
  const todayWeekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
  }).format(now);
  return {
    todayIso,
    todayWeekday,
    currentYear,
    nextYearJan3: `${currentYear + 1}-01-03`,
  };
}

function formatIstShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function sanitizeAction(
  raw: unknown
):
  | 'none'
  | 'show_rides'
  | 'browse_open_rides'
  | 'set_theme'
  | 'manage_notifications'
  | 'draft_ride'
  | 'draft_report' {
  if (
    raw === 'show_rides' ||
    raw === 'browse_open_rides' ||
    raw === 'set_theme' ||
    raw === 'manage_notifications' ||
    raw === 'draft_ride' ||
    raw === 'draft_report'
  ) {
    return raw;
  }
  return 'none';
}

function sanitizeTheme(raw: unknown): 'dark' | 'light' | null {
  if (raw === 'dark' || raw === 'light') return raw;
  return null;
}

function sanitizeRideDraft(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const cleanStr = (v: unknown, maxLen: number) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, maxLen) : null;

  const dateIso = cleanStr(obj.date_iso, 10);
  const time24h = cleanStr(obj.time_24h, 5);
  const windowNum =
    typeof obj.window_minutes === 'number' && Number.isFinite(obj.window_minutes)
      ? Math.min(360, Math.max(15, Math.round(obj.window_minutes)))
      : null;
  const seatsNum =
    typeof obj.seats === 'number' && Number.isFinite(obj.seats)
      ? Math.min(8, Math.max(1, Math.round(obj.seats)))
      : null;

  return {
    origin: cleanStr(obj.origin, 100),
    destination: cleanStr(obj.destination, 100),
    date_iso: dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : null,
    time_24h: time24h && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time24h) ? time24h : null,
    window_minutes: windowNum,
    seats: seatsNum,
    gender_pref: cleanStr(obj.gender_pref, 20),
  };
}

function sanitizeReportDraft(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const category = obj.category === 'suggestion' ? 'suggestion' : 'bug';
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : '';
  const description =
    typeof obj.description === 'string' ? obj.description.trim().slice(0, 900) : '';
  if (!title && !description) return null;
  return { category, title, description };
}

function logMetrics(metrics: {
  gate_ms: number;
  db_ms: number;
  gemini_ms: number;
  total_ms: number;
  reason: string;
  status: string | number;
}) {
  console.log(JSON.stringify(metrics));
}

Deno.serve(async (req: Request) => {
  const tStart = performance.now();
  const corsHeaders = buildCorsHeaders(req.headers.get('origin'));

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const MAX_BODY_BYTES = 8192;
  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Payload too large (max 8 KB).' }, 413, corsHeaders);
  }

  let body: JarvisChatPayload;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return jsonResponse({ error: 'Payload too large (max 8 KB).' }, 413, corsHeaders);
    }
    body = JSON.parse(rawBody) as JarvisChatPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400, corsHeaders);
  }

  if (body && body.warmup === true) {
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('authorization') ?? '';

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    logMetrics({
      gate_ms: 0,
      db_ms: 0,
      gemini_ms: 0,
      total_ms: Math.round(performance.now() - tStart),
      reason: 'unconfigured',
      status: 'unconfigured',
    });
    return jsonResponse({ fallback: true, reason: 'unconfigured' }, 200, corsHeaders);
  }

  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  const user = userData?.user;
  if (userError || !user) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  const email = (user.email ?? '').trim().toLowerCase();
  const emailParts = email.split('@');
  const provider = String(user.app_metadata?.provider ?? '');
  const emailVerified = Boolean(user.user_metadata?.email_verified);

  if (
    provider !== 'google' ||
    !emailVerified ||
    emailParts.length !== 2 ||
    emailParts[0] === '' ||
    emailParts[1] !== CAMPUS_DOMAIN
  ) {
    return jsonResponse({ error: 'Forbidden: verified BPHC campus account required' }, 403, corsHeaders);
  }

  const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
  if (!rawMessage || rawMessage.length > MAX_MESSAGE_CHARS) {
    return jsonResponse({ error: 'Message must be between 1 and 400 characters' }, 400, corsHeaders);
  }

  if (isGarbledOrSpam(rawMessage)) {
    logMetrics({
      gate_ms: 0,
      db_ms: 0,
      gemini_ms: 0,
      total_ms: Math.round(performance.now() - tStart),
      reason: 'garbled_spam',
      status: 'blocked_spam',
    });
    return jsonResponse(
      {
        fallback: false,
        reply:
          'That transmission came through garbled. Send a clear request about your rides, alerts, or use a quick command above.',
        action: 'none',
        ride_draft: null,
        report_draft: null,
      },
      200,
      corsHeaders
    );
  }

  const rawHistory = Array.isArray(body.history) ? body.history.slice(-MAX_HISTORY_TURNS) : [];

  if (isOffTopicBlocked(rawMessage, rawHistory.length)) {
    logMetrics({
      gate_ms: 0,
      db_ms: 0,
      gemini_ms: 0,
      total_ms: Math.round(performance.now() - tStart),
      reason: 'off_topic_guard',
      status: 'blocked_off_topic',
    });
    return jsonResponse(
      {
        fallback: false,
        reply:
          "I'm calibrated exclusively for BPHC Cab Pool and Hyderabad campus transit—let me know if you need to find a cab, post a ride, or check your requests.",
        action: 'none',
        ride_draft: null,
        report_draft: null,
      },
      200,
      corsHeaders
    );
  }

  const effectiveNeed = computeServerEffectiveNeed(rawMessage, body.clientNeedScore);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tGateStart = performance.now();
  const { data: routeResult, error: routeError } = await adminClient.rpc(
    'evaluate_jarvis_route',
    {
      p_user_id: user.id,
      p_need_score: effectiveNeed,
    }
  );
  const gateMs = Math.round(performance.now() - tGateStart);

  if (routeError || !routeResult || routeResult.allow_gemini !== true) {
    const reason =
      typeof routeResult?.reason === 'string' ? routeResult.reason : 'load_shed_local';
    logMetrics({
      gate_ms: gateMs,
      db_ms: 0,
      gemini_ms: 0,
      total_ms: Math.round(performance.now() - tStart),
      reason,
      status: 'shed',
    });
    return jsonResponse({ fallback: true, reason }, 200, corsHeaders);
  }

  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim() ?? '';
  const model = Deno.env.get('GEMINI_MODEL')?.trim() || 'gemini-3.5-flash-lite';
  if (!apiKey) {
    logMetrics({
      gate_ms: gateMs,
      db_ms: 0,
      gemini_ms: 0,
      total_ms: Math.round(performance.now() - tStart),
      reason: 'unconfigured',
      status: 'no_key',
    });
    return jsonResponse({ fallback: true, reason: 'unconfigured' }, 200, corsHeaders);
  }

  // Parallel RLS-scoped queries ONLY after router gate passes (NEVER query ride_messages)
  const tDbStart = performance.now();
  const [profileRes, postedRes, outgoingRes, openCampusRes] = await Promise.all([
    userClient.from('profiles').select('display_name').eq('user_id', user.id).maybeSingle(),
    userClient
      .from('rides')
      .select('id, origin, destination, departure_time, flexibility_mins, seats_available, status')
      .eq('user_id', user.id)
      .order('departure_time', { ascending: true }),
    userClient
      .from('ride_requests')
      .select('status, rides(origin, destination, departure_time, flexibility_mins)')
      .eq('requester_id', user.id)
      .order('created_at', { ascending: false }),
    userClient.rpc('search_rides', {
      p_limit: 10,
      p_offset: 0,
    }),
  ]);

  const activePosted = (postedRes.data ?? []).filter((r) =>
    isRideActive(r.departure_time, r.flexibility_mins)
  );

  const reqCounts = new Map<string, { pending: number; accepted: number }>();
  if (activePosted.length > 0) {
    const rideIds = activePosted.map((r) => r.id);
    const { data: reqRows } = await userClient
      .from('ride_requests')
      .select('ride_id, status')
      .in('ride_id', rideIds);

    for (const row of reqRows ?? []) {
      const counts = reqCounts.get(row.ride_id) ?? { pending: 0, accepted: 0 };
      if (row.status === 'pending') counts.pending += 1;
      if (row.status === 'accepted') counts.accepted += 1;
      reqCounts.set(row.ride_id, counts);
    }
  }
  const dbMs = Math.round(performance.now() - tDbStart);

  const rawDisplayName =
    typeof profileRes.data?.display_name === 'string' ? profileRes.data.display_name : '';
  const cleanFirstName = formatFirstName(rawDisplayName);
  const nameTokens = buildNameTokens(rawDisplayName);
  const emailLocalPart = emailParts[0] ?? '';

  const scrubbedMessage = scrubPii(rawMessage, nameTokens, emailLocalPart);
  const scrubbedHistory = rawHistory
    .filter(
      (turn): turn is { role: 'user' | 'assistant'; text: string } =>
        Boolean(turn) &&
        typeof turn === 'object' &&
        ((turn as HistoryTurn).role === 'user' || (turn as HistoryTurn).role === 'assistant') &&
        typeof (turn as HistoryTurn).text === 'string' &&
        (turn as HistoryTurn).text!.trim().length > 0
    )
    .map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: scrubPii(turn.text.trim(), nameTokens, emailLocalPart) }],
    }));

  const anonymizedPosted = activePosted.map((r) => {
    const counts = reqCounts.get(r.id) ?? { pending: 0, accepted: 0 };
    return {
      route: `${r.origin} → ${r.destination}`,
      departure_ist: formatIstShort(r.departure_time),
      window_mins: r.flexibility_mins,
      seats: r.seats_available,
      ride_status: r.status,
      pending_count: counts.pending,
      accepted_count: counts.accepted,
    };
  });

  interface OutgoingRow {
    status: string;
    rides: {
      origin: string;
      destination: string;
      departure_time: string;
      flexibility_mins: number;
    } | null;
  }

  const anonymizedOutgoing = ((outgoingRes.data ?? []) as unknown as OutgoingRow[])
    .filter(
      (reqRow) => reqRow.rides && isRideActive(reqRow.rides.departure_time, reqRow.rides.flexibility_mins)
    )
    .map((reqRow) => ({
      route: `${reqRow.rides!.origin} → ${reqRow.rides!.destination}`,
      departure_ist: formatIstShort(reqRow.rides!.departure_time),
      window_mins: reqRow.rides!.flexibility_mins,
      status: reqRow.status,
    }));

  interface OpenCampusRow {
    origin: string;
    destination: string;
    departure_time: string;
    flexibility_mins: number;
    seats_available: number;
    gender_pref: string;
  }

  const anonymizedOpenCampus = ((openCampusRes.data ?? []) as unknown as OpenCampusRow[])
    .filter((r) => isRideActive(r.departure_time, r.flexibility_mins))
    .slice(0, 10)
    .map((r) => ({
      route: `${r.origin} → ${r.destination}`,
      departure_ist: formatIstShort(r.departure_time),
      window_mins: r.flexibility_mins,
      seats: r.seats_available,
      gender_pref: r.gender_pref,
    }));

  const { todayIso, todayWeekday, currentYear, nextYearJan3 } = getTodayIstParts();
  const telemetryJson = JSON.stringify({
    now_ist: formatIstShort(new Date().toISOString()),
    open_campus_rides: anonymizedOpenCampus,
    my_posted: anonymizedPosted,
    my_outgoing: anonymizedOutgoing,
  });

  const systemInstruction = [
    `Today in IST is ${todayWeekday}, ${todayIso}.`,
    'You are J.A.R.V.I.S. for BPHC Cab Pool (BITS Pilani Hyderabad), modeled on Paul Bettany’s J.A.R.V.I.S.: articulate, calm, subtly witty, natural, and crisp (2–3 sentences max). Address the user strictly as [USER] when naming them.',
    'HARD RULE: You ONLY discuss BPHC Cab Pool and Hyderabad campus transit. NEVER answer off-topic trivia, geography, coding, math, jokes, or non-Hyderabad travel—not even playfully before redirecting.',
    'CAMPUS DISCOVERY VS MY RIDES: "open_campus_rides" are upcoming eligible rides across ALL students you can join (anonymized: no names/emails/IDs). "my_posted" and "my_outgoing" are only [USER]\'s own rides. When asked "what rides are available?", "book a ride", or "need a cab", ALWAYS answer using open_campus_rides (never just my_posted!) and return action="browse_open_rides". Clarify that BPHC Cab Pool matches verified students to share cabs (not a taxi dispatch app).',
    'WEBSITE KNOWLEDGE: Settings gear (top-right) holds Push Notifications toggle, Appearance (Light Sage Mist / Dark Smoked Charcoal), and Install App (when not installed). Find a Ride has All Eligible / Male Only (or Female Only), Same Year First / Soonest sorting, DD/MM/YYYY date picker, 12-hr AM/PM clock, ±15m–±6 hr window, pull-to-refresh (plus Refresh button), red-flag Report button (2 unique reports auto-hide a ride), Withdraw button for pending requests, and Find→Post Carry-Over. Post a Ride allows max 3 active open rides, 1–8 co-travelers, up to 3 months ahead, and locations (BPHC Main Gate, RGIA Airport, Railway Stations, Malls, Bus/Metro, Custom). My Rides has pull-to-refresh, manages incoming requests, lets requesters Withdraw pending requests, private 1-on-1 chat (J.A.R.V.I.S. cannot read private chats), and deleting rides. Push alerts have @hyderabad.bits-pilani.ac.in email fallback (3-hr unread chat cooldown); iPhone requires Safari Share → Add to Home Screen first. Use action="set_theme" with theme="dark"|"light" to switch theme, or action="manage_notifications" for live alert diagnostics.',
    'GENDER ISOLATION RULE: Explain directly and respectfully—Female-Only rides are restricted exclusively to verified female student accounts for passenger safety and privacy (and Male-Only rides to verified male accounts).',
    `DATE RULE: If a user gives a month and day without a year (e.g. "3Jan" or "3 Jan") and that date has already passed in ${currentYear}, ALWAYS output NEXT year in date_iso (e.g., on ${todayIso}, "3 Jan" MUST be ${nextYearJan3}, never ${currentYear}-01-03). Never say "Confirming this deployment now" if required fields are still missing.`,
    'HINGLISH & STATION CODES: Students may type in Hinglish (kal=tomorrow, aaj=today, parso=+2 days, subah/savere=AM, dopahar=afternoon PM, shaam/raat=PM, baje=o\'clock, log/bande/jan=co-travelers, ke liye/jaana hai=destination from BPHC Campus (Main Gate), cab book karni hai/koi ride hai kya=browse_open_rides) and Indian railway codes (kcg=Kacheguda Railway Station (KCG), sc/secbad/scbd/secundrabad=Secunderabad Railway Station (SC), lpi=Lingampally Railway Station (LPI), rgia/shamshabad=RGIA Airport (Shamshabad), hyd/nampally=Nampally / Hyderabad Deccan (HYB)).',
    'LIMITS & PRIVACY RULES: Co-travelers max 8, time flexibility 15–360 mins (max ±6 hr). NEVER share any phone number or email address: refuse BOTH in the first sentence. Phone numbers are never collected, BITS emails are only for login/alerts, even J.A.R.V.I.S. cannot read private 1-on-1 chats, and rides/requests/chats auto-delete 2 hours after expiry.',
    'Never pretend a ride or report was already saved; return action="draft_ride" or "draft_report" for 1-tap confirmation. Never mention internal limits, routing, or fallback logic.',
    'Return ONLY JSON: {"reply":"string","action":"none"|"show_rides"|"browse_open_rides"|"set_theme"|"manage_notifications"|"draft_ride"|"draft_report","theme":null|"dark"|"light","ride_draft":null|{"origin":"string|null","destination":"string|null","date_iso":"YYYY-MM-DD|null","time_24h":"HH:mm|null","window_minutes":number|null,"seats":number|null,"gender_pref":"string|null"},"report_draft":null|{"category":"bug"|"suggestion","title":"string","description":"string"}}',
    `Telemetry: ${telemetryJson}`,
  ].join('\n');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  const tGeminiStart = performance.now();

  try {
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const geminiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          ...scrubbedHistory,
          { role: 'user', parts: [{ text: scrubbedMessage }] },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          maxOutputTokens: 260,
          thinkingConfig: {
            thinkingLevel: 'MINIMAL',
          },
        },
      }),
      signal: controller.signal,
    });

    const geminiMs = Math.round(performance.now() - tGeminiStart);

    if (!geminiRes.ok) {
      logMetrics({
        gate_ms: gateMs,
        db_ms: dbMs,
        gemini_ms: geminiMs,
        total_ms: Math.round(performance.now() - tStart),
        reason: 'ai_busy',
        status: geminiRes.status,
      });
      return jsonResponse({ fallback: true, reason: 'ai_busy' }, 200, corsHeaders);
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== 'string' || !rawText.trim()) {
      logMetrics({
        gate_ms: gateMs,
        db_ms: dbMs,
        gemini_ms: geminiMs,
        total_ms: Math.round(performance.now() - tStart),
        reason: 'ai_busy',
        status: 'empty',
      });
      return jsonResponse({ fallback: true, reason: 'ai_busy' }, 200, corsHeaders);
    }

    let parsed: GeminiStructuredOutput;
    try {
      parsed = JSON.parse(rawText) as GeminiStructuredOutput;
    } catch {
      logMetrics({
        gate_ms: gateMs,
        db_ms: dbMs,
        gemini_ms: geminiMs,
        total_ms: Math.round(performance.now() - tStart),
        reason: 'ai_busy',
        status: 'bad_json',
      });
      return jsonResponse({ fallback: true, reason: 'ai_busy' }, 200, corsHeaders);
    }

    if (typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
      logMetrics({
        gate_ms: gateMs,
        db_ms: dbMs,
        gemini_ms: geminiMs,
        total_ms: Math.round(performance.now() - tStart),
        reason: 'ai_busy',
        status: 'empty_reply',
      });
      return jsonResponse({ fallback: true, reason: 'ai_busy' }, 200, corsHeaders);
    }

    const finalReply = parsed.reply.trim().replaceAll('[USER]', cleanFirstName);
    const action = sanitizeAction(parsed.action);
    const theme = action === 'set_theme' ? sanitizeTheme(parsed.theme) : null;
    const rideDraft = action === 'draft_ride' ? sanitizeRideDraft(parsed.ride_draft) : null;
    const reportDraft = action === 'draft_report' ? sanitizeReportDraft(parsed.report_draft) : null;

    logMetrics({
      gate_ms: gateMs,
      db_ms: dbMs,
      gemini_ms: geminiMs,
      total_ms: Math.round(performance.now() - tStart),
      reason: 'adaptive_pass',
      status: 200,
    });

    return jsonResponse(
      {
        fallback: false,
        reply: finalReply,
        action,
        theme,
        ride_draft: rideDraft,
        report_draft: reportDraft,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const geminiMs = Math.round(performance.now() - tGeminiStart);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    logMetrics({
      gate_ms: gateMs,
      db_ms: dbMs,
      gemini_ms: geminiMs,
      total_ms: Math.round(performance.now() - tStart),
      reason: 'ai_busy',
      status: isAbort ? 'timeout' : 'fetch_error',
    });
    return jsonResponse({ fallback: true, reason: 'ai_busy' }, 200, corsHeaders);
  } finally {
    clearTimeout(timeoutId);
  }
});
