export interface QueryNeedResult {
  needScore: number;
  complexityK: number;
  bypassRemote: boolean;
  localOverrideIntent?: 'small_talk' | 'out_of_scope' | 'garbled_spam';
}

const MAX_ROUTER_INPUT_CHARS = 400;

const TRIVIAL_COMMANDS = new Set([
  'hi',
  'hii',
  'hiii',
  'hey',
  'hello',
  'yo',
  'thanks',
  'thank you',
  'thx',
  'ty',
  'ok',
  'okay',
  'bye',
  'cancel',
  'abort',
  'stop',
  'help',
  'status',
  'my rides',
  'post ride',
  'deploy ride',
]);

const SMALL_TALK_PHRASES = new Set([
  'how are you',
  'how r u',
  'how are you doing',
  'how are u doing',
  'how is it going',
  'how have you been',
  'who are you',
  'what are you',
  'what can you do',
  'good morning',
  'good afternoon',
  'good evening',
  'good night',
  'whats up',
  'sup',
  'kaise ho',
  'kya haal hai',
  'sab badhiya',
  'nice',
  'awesome',
  'cool',
  'sounds good',
  'all good',
  'are you awake',
  'you there',
  'you there jarvis',
  'how are things',
  'how are you jarvis',
]);

const DOMAIN_SINGLE_WORDS = new Set([
  // Core cab pool & rides
  'ride',
  'rides',
  'cab',
  'cabs',
  'taxi',
  'pool',
  'pooling',
  'seat',
  'seats',
  'seater',
  'cotraveler',
  'cotravelers',
  'traveler',
  'travelers',
  'request',
  'requests',
  'requested',
  'accept',
  'accepted',
  'decline',
  'declined',
  'pending',
  'approve',
  'approved',
  'join',
  'joined',
  'chat',
  'chats',
  'message',
  'messages',
  'inbox',
  'split',
  'fare',
  'time',
  'window',
  'flexibility',
  'date',
  'tomorrow',
  'tmrw',
  'today',
  'morning',
  'afternoon',
  'evening',
  'night',
  'am',
  'pm',
  // Hyderabad & BPHC transit aliases
  'airport',
  'rgia',
  'shamshabad',
  'bphc',
  'bits',
  'campus',
  'gate',
  'secunderabad',
  'secunderbad',
  'secbad',
  'sc',
  'kacheguda',
  'kcg',
  'lingampally',
  'lpi',
  'nampally',
  'hyb',
  'hyd',
  'cherlapally',
  'chz',
  'begumpet',
  'ameerpet',
  'jbs',
  'mgbs',
  'paradise',
  'miyapur',
  'kukatpally',
  'hitec',
  'gachibowli',
  'jubilee',
  'banjara',
  'madhapur',
  'mall',
  'malls',
  'metro',
  'station',
  'stations',
  'railway',
  'train',
  'flight',
  'hostel',
  // Hinglish transit keywords
  'kal',
  'aaj',
  'parso',
  'parson',
  'subah',
  'savere',
  'dopahar',
  'shaam',
  'sham',
  'raat',
  'rat',
  'baje',
  'log',
  'logo',
  'logon',
  'bande',
  'jan',
  'jane',
  'jaana',
  'jana',
  'daal',
  'daalo',
  'karo',
  'karde',
  'kisi',
  'aayi',
  'aaya',
  'hua',
  'hui',
  'hue',
  'meri',
  'mera',
  'mere',
  'nhi',
  'nahi',
  'chalu',
  'karna',
  'batao',
  'dikhao',
  'kitne',
  // App alerts, privacy & account features
  'alert',
  'alerts',
  'notification',
  'notifications',
  'push',
  'email',
  'emails',
  'mail',
  'gmail',
  'phone',
  'number',
  'whatsapp',
  'iphone',
  'ios',
  'safari',
  'android',
  'install',
  'pwa',
  'bell',
  'settings',
  'gear',
  'privacy',
  'expiry',
  'expire',
  'expires',
  'expired',
  'delete',
  'deleted',
  'login',
  'logout',
  'jarvis',
  'deploy',
  'post',
  'posted',
  'find',
  'search',
  'cancel',
  'edit',
  'female',
  'male',
  'gender',
  'year',
  'batch',
  'status',
  'brief',
  'summary',
  'summarize',
  'summarise',
  'help',
  'guide',
  'navigate',
  'swap',
  'refresh',
  // UI & bug reporting keywords
  'bug',
  'bugs',
  'glitch',
  'error',
  'broken',
  'suggestion',
  'suggestions',
  'suggest',
  'feature',
  'idea',
  'clock',
  'picker',
  'circular',
  'dial',
  'calendar',
  'lag',
  'lags',
  'laggy',
  'lagging',
  'slow',
  'freeze',
  'freezes',
  'freezing',
  'froze',
  'stuck',
  'crash',
  'crashes',
  'crashing',
  'crashed',
  'ui',
  'button',
  'buttons',
  'screen',
  'drawer',
  'scroll',
  'scrolling',
  'layout',
  'overlap',
  'overlaps',
  'overlapping',
  'loading',
  'load',
  'blank',
  'toggle',
  'switch',
  'menu',
  'submenu',
  'card',
  'cards',
  'badge',
  'issue',
  'issues',
  'problem',
  'problems',
  'misaligned',
  'unresponsive',
]);

const DOMAIN_PHRASES = [
  'co-traveler',
  'co traveler',
  'home screen',
  'dark mode',
  'light mode',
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

const QUESTION_PHRASE_RE =
  /\b(did|why|how|when|anyone|can you|should i|what if|accepted|waiting|kya|kisi)\b/i;

const MULTI_CLAUSE_RE =
  /\b(and|also|but|before|after|earlier|hours?\s+before|mins?\s+earlier|flight|train|ke\s+liye)\b/i;

function normalizeShortCommand(text: string): string {
  return text
    .slice(0, MAX_ROUTER_INPUT_CHARS)
    .toLowerCase()
    .replace(/[!.,?]+$/g, '')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGarbledOrSpam(text: string): boolean {
  const safe = text.slice(0, MAX_ROUTER_INPUT_CHARS).trim();
  if (!safe) return false;

  // 1. Any single character repeated 8+ times consecutively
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

  // 2. Any single unbroken non-URL token > 40 chars
  const tokens = safe.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (/^https?:\/\//i.test(tok)) continue;
    if (tok.length > 40) return true;
  }

  // 3. Repeated characters dominating the message (>=10 non-space chars with <=3 distinct chars or >75% single char)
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

export function isDomainRelevant(text: string): boolean {
  const lower = text.slice(0, MAX_ROUTER_INPUT_CHARS).toLowerCase();
  for (const phrase of DOMAIN_PHRASES) {
    if (lower.includes(phrase)) return true;
  }
  const tokens = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (DOMAIN_SINGLE_WORDS.has(tok)) return true;
  }
  return false;
}

export function shouldBypassRemote(
  text: string,
  _p1: number,
  isInWizardStep = false
): boolean {
  if (isInWizardStep) return true;
  const cleaned = normalizeShortCommand(text);
  if (!cleaned) return true;

  if (SMALL_TALK_PHRASES.has(cleaned)) return true;

  const words = cleaned.split(' ').filter(Boolean);
  if (words.length <= 2 && TRIVIAL_COMMANDS.has(cleaned)) {
    return true;
  }
  return false;
}

export function computeQueryNeed(
  text: string,
  p1: number,
  p2: number,
  isInWizardStep = false,
  rawIntent = '',
  maxCabIntentConfidence = p1
): QueryNeedResult {
  const safeText = typeof text === 'string' ? text.slice(0, MAX_ROUTER_INPUT_CHARS) : '';
  const safeP1 = Math.min(1, Math.max(0, Number.isFinite(p1) ? p1 : 0));
  const safeP2 = Math.min(1, Math.max(0, Number.isFinite(p2) ? p2 : 0));
  const safeMaxCab = Math.min(
    1,
    Math.max(0, Number.isFinite(maxCabIntentConfidence) ? maxCabIntentConfidence : safeP1)
  );

  if (isGarbledOrSpam(safeText)) {
    return {
      needScore: 0,
      complexityK: 0,
      bypassRemote: true,
      localOverrideIntent: 'garbled_spam',
    };
  }

  const cleaned = normalizeShortCommand(safeText);

  if (!isInWizardStep) {
    if (SMALL_TALK_PHRASES.has(cleaned) || (rawIntent === 'small_talk' && safeP1 >= 0.45)) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'small_talk',
      };
    }

    if (shouldBypassRemote(safeText, safeP1, false)) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
      };
    }

    const looksOutOfScope =
      (rawIntent === 'out_of_scope' && safeP1 >= 0.35) ||
      (!isDomainRelevant(safeText) && safeMaxCab < 0.45);

    if (looksOutOfScope) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'out_of_scope',
      };
    }
  } else {
    return {
      needScore: 0,
      complexityK: 0,
      bypassRemote: true,
    };
  }

  let complexityK = 0;
  if (safeText.includes('?') || QUESTION_PHRASE_RE.test(safeText)) {
    complexityK += 0.15;
  }

  const wordCount = safeText.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount > 7 || MULTI_CLAUSE_RE.test(safeText)) {
    complexityK += 0.2;
  }

  complexityK = Math.min(0.35, complexityK);

  const margin = Math.max(0, safeP1 - safeP2);
  const rawNeed = 0.55 * (1 - safeP1) + 0.2 * (1 - margin) + complexityK;
  const needScore = Math.min(1, Math.max(0, Number(rawNeed.toFixed(3))));

  return {
    needScore,
    complexityK: Number(complexityK.toFixed(3)),
    bypassRemote: false,
  };
}
