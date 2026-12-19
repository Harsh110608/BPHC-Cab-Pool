const IST_TIMEZONE = 'Asia/Kolkata';

const istDateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const istDateFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const istTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

const istPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function getIstParts(date: Date): { year: string; month: string; day: string; hour: string; minute: string } {
  const parts = istPartsFormatter.formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === '24' ? '00' : map.hour,
    minute: map.minute,
  };
}

/** Returns current YYYY-MM-DD in Asia/Kolkata (IST). */
export function getTodayIstDateString(): string {
  const { year, month, day } = getIstParts(new Date());
  return `${year}-${month}-${day}`;
}

/** Adds N calendar days to a YYYY-MM-DD string safely in UTC. */
export function addDaysToYmd(ymd: string, days: number): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return ymd;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/** Returns tomorrow's YYYY-MM-DD in Asia/Kolkata (IST). */
export function getTomorrowIstDateString(): string {
  return addDaysToYmd(getTodayIstDateString(), 1);
}

/** Converts YYYY-MM-DD to DD/MM/YYYY for consistent cross-browser display. */
export function formatYmdToDmy(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return ymd;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/** Converts 24-hour HH:mm to 12-hour hh:mm AM/PM for consistent cross-browser display. */
export function format24hTo12h(timeStr: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return timeStr;
  const h24 = Number(match[1]);
  const mins = match[2];
  if (Number.isNaN(h24) || h24 < 0 || h24 > 23) return timeStr;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${period}`;
}

/** Returns YYYY-MM-DD strictly N calendar months ahead of today in IST (default 3 months). */
export function getMaxIstDateString(monthsAhead = 3): string {
  const { year, month, day } = getIstParts(new Date());
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const targetMonthIdx = m - 1 + monthsAhead;
  const targetYear = y + Math.floor(targetMonthIdx / 12);
  const targetMonth = (targetMonthIdx % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/** Returns a sensible default HH:mm (next rounded 30-min slot, 1 hour ahead) in IST. */
export function getDefaultIstTimeString(): string {
  const future = new Date(Date.now() + 60 * 60 * 1000);
  const { hour, minute } = getIstParts(future);
  const roundedMin = Number(minute) < 30 ? '00' : '30';
  return `${hour}:${roundedMin}`;
}

/** Converts an IST wall-clock date (YYYY-MM-DD) and time (HH:mm) to UTC ISO string. */
export function istDateTimeToIso(dateStr: string, timeStr: string): string {
  const parsed = new Date(`${dateStr}T${timeStr}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid IST date or time.');
  }
  return parsed.toISOString();
}

/** Returns [startIso, endIso] covering the full IST calendar day YYYY-MM-DD. */
export function getIstDayBoundsIso(dateStr: string): { startIso: string; endIso: string } {
  const start = new Date(`${dateStr}T00:00:00.000+05:30`);
  const end = new Date(`${dateStr}T23:59:59.999+05:30`);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

/** Formats an ISO timestamp for ride cards in explicit IST. */
export function formatIstDateTime(iso: string): string {
  return `${istDateTimeFormatter.format(new Date(iso))} IST`;
}

export function formatIstDateOnly(iso: string): string {
  return istDateFormatter.format(new Date(iso));
}

export function formatIstTimeOnly(iso: string): string {
  return `${istTimeFormatter.format(new Date(iso))} IST`;
}

const istNotifFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatIstNotificationTime(iso: string): string {
  return `${istNotifFormatter.format(new Date(iso))} IST`;
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

/** Returns epoch ms when a ride expires (target departure_time + flexibility window). */
export function getRideExpiryMs(departureIso: string, flexibilityMins?: number | null): number {
  const depMs = Date.parse(departureIso);
  if (Number.isNaN(depMs)) return 0;
  const windowMins = Math.max(0, flexibilityMins ?? 60);
  return depMs + windowMins * 60 * 1000;
}

/** True once the current time is past target departure_time + flexibility window. */
export function isRideExpired(departureIso: string, flexibilityMins?: number | null): boolean {
  const expiryMs = getRideExpiryMs(departureIso, flexibilityMins);
  if (!expiryMs) return true;
  return Date.now() >= expiryMs;
}
