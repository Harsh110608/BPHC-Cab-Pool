export interface QueryNeedResult {
  needScore: number;
  complexityK: number;
  bypassRemote: boolean;
  localOverrideIntent?:
    | 'small_talk'
    | 'out_of_scope'
    | 'garbled_spam'
    | 'manage_notifications'
    | 'theme_settings_help'
    | 'gender_isolation_help'
    | 'report_ride_help'
    | 'app_features_overview'
    | 'browse_open_rides';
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
  'bitsh',
  'bits',
  'campus',
  'gate',
  'secunderabad',
  'secunderbad',
  'secundrabad',
  'secbad',
  'secbd',
  'scbd',
  'sc',
  'kacheguda',
  'kchg',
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
  'notify',
  'push',
  'resync',
  'permission',
  'blocked',
  'denied',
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
  'chrome',
  'install',
  'pwa',
  'home',
  'website',
  'app',
  'bell',
  'settings',
  'setting',
  'gear',
  'icon',
  'option',
  'dark',
  'light',
  'mode',
  'theme',
  'night',
  'appearance',
  'book',
  'booking',
  'need',
  'looking',
  'share',
  'available',
  'open',
  'filter',
  'same',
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
  'profile',
  'account',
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
  'pull',
  'report',
  'reported',
  'reporting',
  'flag',
  'flagged',
  'suspicious',
  'fake',
  'spam',
  'withdraw',
  'koi',
  'hai',
  'kya',
  'chahiye',
  'milegi',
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
  'features',
  'parameters',
  'parameter',
  'model',
  'capabilities',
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

    // Zero-API live device diagnostics & direct controls
    const isNotifDiag =
      (rawIntent === 'manage_notifications' && safeP1 >= 0.42) ||
      /\b(?:turn on|enable|fix|unblock|resync|check|not getting|not coming|not receiving|blocked|denied|chalu)\b.{0,24}\b(?:notif\w*|alerts?|push|bell)\b/i.test(
        safeText
      ) ||
      /\b(?:notif\w*|alerts?|push)\b.{0,24}\b(?:not working|not coming|blocked|denied|off|on kar|chalu|fix|nhi aa|nahi aa)\b/i.test(
        safeText
      );
    if (isNotifDiag) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'manage_notifications',
      };
    }

    const isThemeReq =
      /\b(?:dark\s*mode|light\s*mode|night\s*mode|theme|appearance)\b/i.test(safeText) ||
      (rawIntent === 'theme_settings_help' && safeP1 >= 0.55);
    if (isThemeReq) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'theme_settings_help',
      };
    }

    const isGenderRuleReq =
      (rawIntent === 'gender_isolation_help' && safeP1 >= 0.45) ||
      /\b(?:why\b.{0,25}(?:female|male)\s*only|(?:female|male)\s*only\s*(?:rule|rides?|hidden|filter|safe)|who can see (?:female|male)|change my gender|boys join female|girls join male)\b/i.test(
        safeText
      );
    if (isGenderRuleReq) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'gender_isolation_help',
      };
    }

    const isFeaturesOverviewReq =
      /\b(?:all\s+(?:the\s+)?features|website\s+features|app\s+features|know\s+(?:website\s+)?features|what\s+features|list\s+features|features\s+of\s+(?:this|the)\s+(?:website|app|site)|how\s+many\s+parameters|parameter\s+count|ai\s+model)\b/i.test(
        safeText
      );
    if (isFeaturesOverviewReq) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'app_features_overview',
      };
    }

    const isReportRideReq =
      /\b(?:how\s+(?:do\s+i|to|can\s+i)\s+)?(?:report|flag)\s+(?:a\s+|this\s+|that\s+|the\s+|suspicious\s+|fake\s+|spam\s+)?rides?\b/i.test(
        safeText
      ) ||
      /\bride\s+(?:ko\s+)?(?:report|flag)\s*(?:kaise|karna|karu|kar\s+de)?\b/i.test(safeText);
    if (isReportRideReq) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'report_ride_help',
      };
    }

    const isBrowseRidesReq =
      (rawIntent === 'browse_open_rides' && safeP1 >= 0.42) ||
      /\b(?:book\s+(?:a\s+)?(?:ride|cab)|need\s+(?:a\s+)?(?:ride|cab)|looking\s+for\s+(?:a\s+)?(?:ride|cab)|share\s+(?:a\s+)?cab|find\s+(?:a\s+)?(?:ride|cab)|what\s+(?:are\s+)?(?:the\s+)?rides?\s+available|available\s+rides?|open\s+rides?|cab\s+book\s+karni|koi\s+(?:ride|cab)\s+(?:hai|milegi))\b/i.test(
        safeText
      );
    if (isBrowseRidesReq) {
      return {
        needScore: 0,
        complexityK: 0,
        bypassRemote: true,
        localOverrideIntent: 'browse_open_rides',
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
