import {
  PRESET_LOCATIONS,
  type GenderPref,
  type ProfileGender,
} from '../lib/constants';
import {
  addDaysToYmd,
  getMaxIstDateString,
  getTodayIstDateString,
  getTomorrowIstDateString,
} from '../lib/time';

export interface ParsedRideFields {
  origin?: string;
  originAutoSuggested?: boolean;
  destination?: string;
  date?: string; // YYYY-MM-DD
  dateError?: string;
  time?: string; // HH:mm
  flexibilityMins?: number;
  flexibilityCappedFrom?: string;
  coTravelers?: number;
  requestedCoTravelers?: number;
  coTravelersNote?: string;
  genderPref?: GenderPref;
  genderNote?: string;
  notes?: string;
}

const LOCATION_ALIASES: Array<{ aliases: string[]; value: string }> = [
  {
    aliases: ['bphc campus main gate', 'bphc main gate', 'main gate', 'bphc', 'bitsh', 'campus gate', 'campus', 'bits campus', 'bits hyderabad', 'bits', 'hostel', 'college', 'clg'],
    value: 'BPHC Campus (Main Gate)',
  },
  {
    aliases: ['rgia airport', 'shamshabad airport', 'hyderabad airport', 'hyd airport', 'rgia', 'shmb', 'airport', 'rajiv gandhi'],
    value: 'RGIA Airport (Shamshabad)',
  },
  {
    aliases: ['secunderabad railway station', 'secunderabad station', 'secunderabad junction', 'secunderabad', 'secunderbad', 'secundrabad', 'secunderabed', 'sec bad jn', 'sec bad', 'secbad jn', 'secbad', 'secbd', 'sec bd', 'scbd', 'sc junction', 'sc jn', 'sc station', 'sc'],
    value: 'Secunderabad Railway Station (SC)',
  },
  {
    aliases: ['kacheguda railway station', 'kacheguda station', 'kacheguda', 'kachiguda', 'kcg jn', 'kcg station', 'kchg', 'kcg'],
    value: 'Kacheguda Railway Station (KCG)',
  },
  {
    aliases: ['nampally', 'hyderabad deccan', 'hyd deccan', 'deccan station', 'deccan', 'hyb', 'hyd'],
    value: 'Nampally / Hyderabad Deccan (HYB)',
  },
  {
    aliases: ['cherlapally', 'charlapalli', 'cherla', 'chz'],
    value: 'Cherlapally Railway Station (CHZ)',
  },
  {
    aliases: ['lingampally', 'lingampalli', 'lpi'],
    value: 'Lingampally Railway Station (LPI)',
  },
  {
    aliases: ['begumpet railway station', 'begumpet station', 'bmt'],
    value: 'Begumpet Railway Station (BMT)',
  },
  {
    aliases: ['malkajgiri', 'mjf'],
    value: 'Malkajgiri Railway Station (MJF)',
  },
  {
    aliases: ['bolarum', 'bmo'],
    value: 'Bolarum Railway Station (BMO)',
  },
  {
    aliases: ['hitech city railway', 'hi-tech city railway', 'htcy'],
    value: 'Hi-Tech City Railway Station (HTCY)',
  },
  {
    aliases: ['hafeezpet', 'hfz'],
    value: 'Hafeezpet Railway Station (HFZ)',
  },
  {
    aliases: ['falaknuma', 'fm'],
    value: 'Falaknuma Railway Station (FM)',
  },
  {
    aliases: ['ghatkesar', 'gt'],
    value: 'Ghatkesar Railway Station (GT)',
  },
  {
    aliases: ['medchal', 'med'],
    value: 'Medchal Railway Station (MED)',
  },
  {
    aliases: ['umdanagar', 'ur'],
    value: 'Umdanagar Railway Station (UR)',
  },
  {
    aliases: ['james street', 'jet'],
    value: 'James Street Railway Station (JET)',
  },
  {
    aliases: ['sanjeevaiah park', 'sjvp'],
    value: 'Sanjeevaiah Park Station (SJVP)',
  },
  {
    aliases: ['khairatabad', 'kqd'],
    value: 'Khairatabad Railway Station (KQD)',
  },
  {
    aliases: ['lakdikapul', 'lkpl'],
    value: 'Lakdikapul Railway Station (LKPL)',
  },
  {
    aliases: ['sarath city', 'amb mall'],
    value: 'Sarath City Capital Mall (Kondapur)',
  },
  {
    aliases: ['inorbit'],
    value: 'Inorbit Mall (Madhapur)',
  },
  {
    aliases: ['nexus hyderabad', 'nexus mall', 'forum sujana'],
    value: 'Nexus Hyderabad Mall (Kukatpally)',
  },
  {
    aliases: ['gvk one', 'gvk'],
    value: 'GVK One Mall (Banjara Hills)',
  },
  {
    aliases: ['city center mall'],
    value: 'City Center Mall (Banjara Hills)',
  },
  {
    aliases: ['next galleria panjagutta', 'panjagutta galleria'],
    value: 'Next Galleria Mall (Panjagutta)',
  },
  {
    aliases: ['central mall panjagutta'],
    value: 'Central Mall (Panjagutta)',
  },
  {
    aliases: ['lulu mall', 'lulu'],
    value: 'Lulu Mall (Kukatpally)',
  },
  {
    aliases: ['dsl virtue'],
    value: 'DSL Virtue Mall (Uppal)',
  },
  {
    aliases: ['ashoka one'],
    value: 'Ashoka One Mall (Secunderabad)',
  },
  {
    aliases: ['gsm mall'],
    value: 'GSM Mall (Miyapur)',
  },
  {
    aliases: ['aparna neo'],
    value: 'Aparna Neo Mall (Nallagandla)',
  },
  {
    aliases: ['mantra mall'],
    value: 'Mantra Mall (Attapur)',
  },
  {
    aliases: ['asian m cube'],
    value: 'Asian M Cube Mall (Attapur)',
  },
  {
    aliases: ['prasads', 'imax'],
    value: 'Prasads Multiplex (Necklace Road)',
  },
  {
    aliases: ['alcazar'],
    value: 'Alcazar Mall (Jubilee Hills)',
  },
  {
    aliases: ['hyderabad next galleria', 'hitech galleria'],
    value: 'Hyderabad Next Galleria (Hitech City)',
  },
  {
    aliases: ['jbs bus stand', 'jbs', 'jubilee bus stand'],
    value: 'JBS Bus Stand',
  },
  {
    aliases: ['mgbs bus stand', 'mgbs', 'imlibun', 'mahatma gandhi bus'],
    value: 'MGBS Bus Stand',
  },
  {
    aliases: ['paradise metro', 'paradise'],
    value: 'Paradise Metro / Junction',
  },
  {
    aliases: ['ameerpet'],
    value: 'Ameerpet Metro Interchange',
  },
  {
    aliases: ['miyapur'],
    value: 'Miyapur Metro Station',
  },
  {
    aliases: ['uppal'],
    value: 'Uppal X Roads / Metro',
  },
  {
    aliases: ['lb nagar', 'lbnagar'],
    value: 'LB Nagar Metro / Ring Road',
  },
  {
    aliases: ['raidurg', 'mindspace'],
    value: 'Raidurg / Mindspace Metro',
  },
  {
    aliases: ['hussain sagar', 'tank bund'],
    value: 'Hussain Sagar Lake / Tank Bund',
  },
  {
    aliases: ['charminar', 'old city'],
    value: 'Charminar / Old City',
  },
  {
    aliases: ['golconda'],
    value: 'Golconda Fort',
  },
  {
    aliases: ['hitec city', 'hitech city', 'cyber towers'],
    value: 'HITEC City / Cyber Towers',
  },
  {
    aliases: ['gachibowli', 'financial district'],
    value: 'Gachibowli / Financial District',
  },
  {
    aliases: ['kukatpally', 'kphb'],
    value: 'Kukatpally (KPHB)',
  },
  {
    aliases: ['banjara hills'],
    value: 'Banjara Hills',
  },
  {
    aliases: ['jubilee hills'],
    value: 'Jubilee Hills',
  },
  {
    aliases: ['madhapur', 'durgam cheruvu'],
    value: 'Madhapur / Durgam Cheruvu',
  },
  {
    aliases: ['begumpet'],
    value: 'Begumpet',
  },
  {
    aliases: ['ecil', 'as rao nagar'],
    value: 'ECIL / AS Rao Nagar',
  },
  {
    aliases: ['sainikpuri'],
    value: 'Sainikpuri',
  },
  {
    aliases: ['alwal'],
    value: 'Alwal',
  },
  {
    aliases: ['shamirpet'],
    value: 'Shamirpet',
  },
];

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const MAX_PARSER_INPUT_CHARS = 400;

function extractRoutePairLinear(safeText: string): { left?: string; right?: string } {
  const separators = [' -> ', ' to ', ' se '];
  const lower = safeText.toLowerCase();
  const stopPattern =
    /\s+(?:from|on|at|for|tomorrow|today|tmrw|kal|aaj|parso|parson|subah|savere|dopahar|shaam|sham|raat|rat|with|ke\s+liye|jaana|jana)\b/i;

  for (const sep of separators) {
    let searchFrom = 0;
    while (searchFrom < lower.length) {
      let idx = -1;
      let sepLen = sep.length;

      if (sep === ' to ' && searchFrom === 0 && lower.startsWith('to ')) {
        idx = 0;
        sepLen = 3;
      } else {
        idx = lower.indexOf(sep, searchFrom);
      }
      if (idx === -1) break;

      const rawLeft = idx > 0 ? safeText.slice(Math.max(0, idx - 80), idx).trim() : '';
      const leftClean = rawLeft.replace(/^(?:.*\bfrom\s+)/i, '').trim();

      const rawRight = safeText.slice(idx + sepLen, idx + sepLen + 80).trim();
      const rightStopMatch = stopPattern.exec(rawRight);
      const rightClean = (rightStopMatch ? rawRight.slice(0, rightStopMatch.index) : rawRight).trim();

      let leftLoc = leftClean ? matchSingleLocation(leftClean) : undefined;
      const rightLoc = rightClean ? matchSingleLocation(rightClean) : undefined;

      // Support inverted phrasing: "to <destination> from <origin>"
      if (sep === ' to ' && !leftLoc) {
        const afterFromMatch = /\bfrom\s+(.+)$/i.exec(rawRight);
        if (afterFromMatch) {
          const rawFrom = afterFromMatch[1].trim();
          const fromStopMatch = stopPattern.exec(rawFrom);
          const fromClean = (fromStopMatch ? rawFrom.slice(0, fromStopMatch.index) : rawFrom).trim();
          if (fromClean) {
            leftLoc = matchSingleLocation(fromClean);
          }
        }
      }

      if (rightLoc && (!leftLoc || leftLoc !== rightLoc)) {
        return { left: leftLoc, right: rightLoc };
      }

      searchFrom = idx + sepLen;
    }
  }

  return {};
}

export function matchSingleLocation(fragment: string): string | undefined {
  const lower = fragment.slice(0, MAX_PARSER_INPUT_CHARS).toLowerCase().trim();
  if (!lower) return undefined;

  // Check exact preset match first
  for (const preset of PRESET_LOCATIONS) {
    if (lower === preset.toLowerCase()) return preset;
  }

  for (const entry of LOCATION_ALIASES) {
    for (const alias of entry.aliases) {
      const re = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i');
      if (re.test(lower)) {
        return entry.value;
      }
    }
  }

  return undefined;
}

function findAllLocationsInOrder(text: string): string[] {
  const lower = text.toLowerCase();
  const hits: Array<{ index: number; end: number; value: string }> = [];

  for (const entry of LOCATION_ALIASES) {
    for (const alias of entry.aliases) {
      const re = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'gi');
      const m = re.exec(lower);
      if (m) {
        hits.push({ index: m.index, end: m.index + m[0].length, value: entry.value });
        break;
      }
    }
  }

  hits.sort((a, b) => a.index - b.index || b.end - a.end);

  const unique: string[] = [];
  let lastEnd = -1;
  for (const hit of hits) {
    if (hit.index < lastEnd) continue;
    if (!unique.includes(hit.value)) {
      unique.push(hit.value);
      lastEnd = hit.end;
    }
  }
  return unique;
}

function toYmd(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIstDateFromText(text: string): { date?: string; error?: string } {
  const lower = text.slice(0, MAX_PARSER_INPUT_CHARS).toLowerCase();
  const today = getTodayIstDateString();
  const tomorrow = getTomorrowIstDateString();
  const maxDate = getMaxIstDateString(3);
  const [todayY, todayM, todayD] = today.split('-').map(Number);

  const validateRange = (ymd: string | null): { date?: string; error?: string } => {
    if (!ymd) return { error: 'That calendar date does not look valid.' };
    if (ymd < today) {
      return { error: 'That date has already passed—please pick today or an upcoming date.' };
    }
    if (ymd > maxDate) {
      return { error: 'Rides can only be scheduled up to 3 months in advance.' };
    }
    return { date: ymd };
  };

  if (/\b(today|aaj)\b/i.test(lower)) return { date: today };
  if (/\b(tomorrow|tmrw|kal)\b/i.test(lower)) return { date: tomorrow };
  if (/\b(?:day after tomorrow|parso|parson)\b/i.test(lower)) {
    return validateRange(addDaysToYmd(today, 2));
  }

  // DD/MM/YYYY or DD/MM or DD-MM-YYYY
  const dmyMatch = /\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?\b/.exec(lower);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    let year = dmyMatch[3] ? Number(dmyMatch[3]) : todayY;
    if (year < 100) year += 2000;
    let candidate = toYmd(year, month, day);
    if (!dmyMatch[3] && candidate && candidate < today) {
      // If e.g. "03/01" in late December, roll forward to next year cleanly
      candidate = toYmd(todayY + 1, month, day);
    }
    return validateRange(candidate);
  }

  // "3 Jan", "3Jan", "03Jan", "3rd Jan 2027"
  const dmTextMatch = /\b(\d{1,2})(?:st|nd|rd|th)?\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*(\d{4}))?\b/i.exec(
    lower
  );
  if (dmTextMatch) {
    const day = Number(dmTextMatch[1]);
    const month = MONTH_MAP[dmTextMatch[2].toLowerCase()];
    const year = dmTextMatch[3] ? Number(dmTextMatch[3]) : todayY;
    let candidate = toYmd(year, month, day);
    if (!dmTextMatch[3] && candidate && candidate < today) {
      candidate = toYmd(todayY + 1, month, day);
    }
    return validateRange(candidate);
  }

  // "Jan 3", "Jan3", "Jan 3rd 2027"
  const mdTextMatch = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?\b/i.exec(
    lower
  );
  if (mdTextMatch) {
    const month = MONTH_MAP[mdTextMatch[1].toLowerCase()];
    const day = Number(mdTextMatch[2]);
    const year = mdTextMatch[3] ? Number(mdTextMatch[3]) : todayY;
    let candidate = toYmd(year, month, day);
    if (!mdTextMatch[3] && candidate && candidate < today) {
      candidate = toYmd(todayY + 1, month, day);
    }
    return validateRange(candidate);
  }

  // Weekday names ("monday", "fri", "next wednesday")
  const weekdayMatch = /\b(?:next\s+|this\s+)?(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/i.exec(
    lower
  );
  if (weekdayMatch) {
    const targetDow = WEEKDAY_MAP[weekdayMatch[1].toLowerCase()];
    const todayDow = new Date(Date.UTC(todayY, todayM - 1, todayD)).getUTCDay();
    let delta = (targetDow - todayDow + 7) % 7;
    if (delta === 0) delta = 7;
    return validateRange(addDaysToYmd(today, delta));
  }

  return {};
}

export function parseTimeFromText(text: string): string | undefined {
  const lower = text.slice(0, MAX_PARSER_INPUT_CHARS).toLowerCase();

  // Ignore flexibility/duration spans and co-traveler numbers
  const stripped = lower
    .replace(/\b\d+(?:\.\d+)?\s*(?:mins?|minutes?|hrs?|hours?)\b/gi, ' ')
    .replace(/\b\d+\s*(?:people|persons?|pax|seats?|seater|co-?travelers?|cotravelers?|friends?|log|logo|logon|bande|jan|jane)\b/gi, ' ');

  // 1. Explicit 12-hour with AM/PM: "5pm", "5:30 pm", "6.15am", "9:30PM"
  const amPmMatch = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i.exec(stripped);
  if (amPmMatch) {
    const hRaw = Number(amPmMatch[1]);
    const mins = amPmMatch[2] ? Number(amPmMatch[2]) : 0;
    const isPm = amPmMatch[3].toLowerCase().startsWith('p');
    if (hRaw >= 1 && hRaw <= 12 && mins >= 0 && mins <= 59) {
      let h24 = hRaw % 12;
      if (isPm) h24 += 12;
      return `${String(h24).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    }
  }

  // 2. Context words before number ("morning 7", "subah 6 baje", "savere 7:30", "dopahar 2 baje", "shaam 6", "raat 9 baje")
  const ctxBefore = /\b(morning|subah|savere|afternoon|dopahar|evening|shaam|sham|night|raat|rat)\s+(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?(?:\s*baje)?\b/i.exec(
    stripped
  );
  if (ctxBefore) {
    const kw = ctxBefore[1].toLowerCase();
    const hRaw = Number(ctxBefore[2]);
    const mins = ctxBefore[3] ? Number(ctxBefore[3]) : 0;
    if (hRaw >= 1 && hRaw <= 12 && mins >= 0 && mins <= 59) {
      const isAmWord = ['morning', 'subah', 'savere'].includes(kw);
      let h24 = hRaw % 12;
      if (!isAmWord) h24 += 12;
      if ((kw === 'night' || kw === 'raat' || kw === 'rat') && hRaw === 12) h24 = 0;
      return `${String(h24).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    }
  }

  // 2b. Number + "baje" with optional trailing context ("6 baje subah", "9 baje raat", "5:30 baje")
  const bajeMatch = /\b(\d{1,2})(?:[:.](\d{2}))?\s*baje(?:\s+(subah|savere|morning|dopahar|afternoon|shaam|sham|evening|raat|rat|night))?\b/i.exec(
    stripped
  );
  if (bajeMatch) {
    const hRaw = Number(bajeMatch[1]);
    const mins = bajeMatch[2] ? Number(bajeMatch[2]) : 0;
    const kw = (bajeMatch[3] ?? '').toLowerCase();
    if (hRaw >= 1 && hRaw <= 12 && mins >= 0 && mins <= 59) {
      if (kw) {
        const isAmWord = ['morning', 'subah', 'savere'].includes(kw);
        let h24 = hRaw % 12;
        if (!isAmWord) h24 += 12;
        if ((kw === 'night' || kw === 'raat' || kw === 'rat') && hRaw === 12) h24 = 0;
        return `${String(h24).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
      }
      const h24 = hRaw >= 1 && hRaw <= 6 ? hRaw + 12 : hRaw;
      return `${String(h24).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    }
  }

  // 3. Explicit 24-hour "17:30" or "06:45"
  const hhMmMatch = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(stripped);
  if (hhMmMatch) {
    return `${String(Number(hhMmMatch[1])).padStart(2, '0')}:${hhMmMatch[2]}`;
  }

  // 4. "at 6" / "at 10" when user only answers a single time step
  const atHourMatch = /\bat\s+(\d{1,2})\b/i.exec(stripped);
  if (atHourMatch) {
    const hRaw = Number(atHourMatch[1]);
    if (hRaw >= 1 && hRaw <= 12) {
      // Heuristic: 1..6 default PM unless context says morning; 7..11 morning; 12 noon
      const h24 = hRaw >= 1 && hRaw <= 5 ? hRaw + 12 : hRaw;
      return `${String(h24).padStart(2, '0')}:00`;
    }
  }

  return undefined;
}

export function parseCoTravelersFromText(text: string): {
  count?: number;
  requestedCount?: number;
  note?: string;
} {
  const lower = text.slice(0, MAX_PARSER_INPUT_CHARS).toLowerCase();
  const explicit =
    /\b(\d+)\s*(?:people|persons?|pax|seats?|seater|co-?travelers?|cotravelers?|friends?|log|logo|logon|bande|jan|jane)\b/i.exec(
      lower
    ) ?? /\b(?:for|with|sharing\s+with)\s+(\d+)\b/i.exec(lower);

  if (explicit) {
    const val = Number(explicit[1]);
    if (val >= 1 && val <= 8) return { count: val };
    if (val > 8) {
      return {
        count: 8,
        requestedCount: val,
        note: `Co-travelers capped from ${val} → 8 (maximum allowed)`,
      };
    }
  }

  // Standalone single number when answering the co-travelers prompt directly
  const trimmedNum = /^\s*(\d+)\s*$/.exec(lower);
  if (trimmedNum) {
    const val = Number(trimmedNum[1]);
    if (val >= 1 && val <= 8) return { count: val };
    if (val > 8) {
      return {
        count: 8,
        requestedCount: val,
        note: `Co-travelers capped from ${val} → 8 (maximum allowed)`,
      };
    }
  }

  return {};
}

export function parseFlexibilityDetails(text: string): {
  mins?: number;
  cappedFromLabel?: string;
} {
  const lower = text.slice(0, MAX_PARSER_INPUT_CHARS).toLowerCase();
  const hrMatch = /±?\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b/i.exec(lower);
  if (hrMatch) {
    const hrs = Number(hrMatch[1]);
    const mins = Math.round(hrs * 60);
    if (!Number.isNaN(mins) && mins > 0) {
      if (mins > 360) {
        return { mins: 360, cappedFromLabel: `±${hrMatch[1]} hr` };
      }
      return { mins: Math.max(15, mins) };
    }
  }

  const minMatch = /±?\s*(\d+)\s*(?:mins?|minutes?)\b/i.exec(lower);
  if (minMatch) {
    const mins = Number(minMatch[1]);
    if (!Number.isNaN(mins) && mins > 0) {
      if (mins > 360) {
        return { mins: 360, cappedFromLabel: `±${minMatch[1]} min` };
      }
      return { mins: Math.max(15, mins) };
    }
  }

  return {};
}

export function parseFlexibilityFromText(text: string): number | undefined {
  return parseFlexibilityDetails(text).mins;
}

export function parseRideUtterance(
  text: string,
  userGender: ProfileGender
): ParsedRideFields {
  const result: ParsedRideFields = {};
  const safeText = typeof text === 'string' ? text.slice(0, MAX_PARSER_INPUT_CHARS) : '';
  const lower = safeText.toLowerCase();

  // Linear route extraction ("from X to Y", "X se Y", or "X -> Y") with zero ReDoS risk
  const linearPair = extractRoutePairLinear(safeText);

  let origin: string | undefined;
  let destination: string | undefined;

  if (linearPair.left && linearPair.right && linearPair.left !== linearPair.right) {
    origin = linearPair.left;
    destination = linearPair.right;
  } else if (!linearPair.left && linearPair.right) {
    destination = linearPair.right;
  }

  if (!origin && !destination) {
    const hits = findAllLocationsInOrder(safeText);
    if (hits.length >= 2) {
      origin = hits[0];
      destination = hits[1];
    } else if (hits.length === 1) {
      const only = hits[0];
      const hasFromBefore = new RegExp(`\\bfrom\\s+[^,.]*${escapeRegExp(only.split(' ')[0])}`, 'i').test(lower);
      if (hasFromBefore || only === 'BPHC Campus (Main Gate)') {
        origin = only;
      } else {
        destination = only;
      }
    }
  }

  // If only destination was provided and it's off-campus, suggest BPHC Main Gate as origin
  if (!origin && destination && destination !== 'BPHC Campus (Main Gate)') {
    origin = 'BPHC Campus (Main Gate)';
    result.originAutoSuggested = true;
  }

  if (origin) result.origin = origin;
  if (destination && destination !== origin) result.destination = destination;

  const dateParsed = parseIstDateFromText(safeText);
  if (dateParsed.date) result.date = dateParsed.date;
  if (dateParsed.error) result.dateError = dateParsed.error;

  const parsedTime = parseTimeFromText(safeText);
  if (parsedTime) result.time = parsedTime;

  const parsedFlex = parseFlexibilityDetails(safeText);
  if (parsedFlex.mins) result.flexibilityMins = parsedFlex.mins;
  if (parsedFlex.cappedFromLabel) result.flexibilityCappedFrom = parsedFlex.cappedFromLabel;

  const parsedSeats = parseCoTravelersFromText(safeText);
  if (parsedSeats.count) result.coTravelers = parsedSeats.count;
  if (parsedSeats.requestedCount) result.requestedCoTravelers = parsedSeats.requestedCount;
  if (parsedSeats.note) result.coTravelersNote = parsedSeats.note;

  if (/\b(female\s*only|girls?\s*only|women\s*only|ladies\s*only)\b/i.test(lower)) {
    if (userGender === 'female') {
      result.genderPref = 'Female Only';
    } else {
      result.genderNote =
        'Female-only rides are restricted to verified female accounts — switched to Any (you can select Male Only below).';
    }
  } else if (/\b(male\s*only|boys?\s*only|men\s*only|guys?\s*only)\b/i.test(lower)) {
    if (userGender === 'male') {
      result.genderPref = 'Male Only';
    } else {
      result.genderNote =
        'Male-only rides are restricted to verified male accounts — switched to Any (you can select Female Only below).';
    }
  }

  const noteParts: string[] = [];
  if (/\b(equal\s*split|fare\s*split|split\s*equally)\b/i.test(lower)) {
    noteParts.push('Equal fare split');
  }
  if (/\b(same\s*year|batchmates?)\b/i.test(lower)) {
    noteParts.push('Same year preferred');
  }
  if (noteParts.length > 0) {
    result.notes = noteParts.join(' • ').slice(0, 200);
  }

  return result;
}
