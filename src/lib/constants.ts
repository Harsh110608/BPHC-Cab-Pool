export const CAMPUS_EMAIL_DOMAIN = '@hyderabad.bits-pilani.ac.in';

export const PRESET_LOCATIONS = [
  'BPHC Campus (Main Gate)',
  'RGIA Airport (Shamshabad)',
  'Secunderabad Railway Station (SC)',
  'Cherlapally Railway Station (CHZ)',
  'Kacheguda Railway Station (KCG)',
  'Nampally / Hyderabad Deccan (HYB)',
  'Lingampally Railway Station (LPI)',
  'JBS Bus Stand',
  'MGBS Bus Stand',
] as const;

export const CUSTOM_LOCATION_OPTION = '__custom__';

export const FLEXIBILITY_PILLS = [
  { value: 15, label: '±15m' },
  { value: 30, label: '±30m' },
  { value: 60, label: '±60m' },
  { value: 120, label: 'Flexible' },
] as const;
export type FlexibilityMins = (typeof FLEXIBILITY_PILLS)[number]['value'];

export const CO_TRAVELER_PILLS = [
  { value: 1, label: '1 person' },
  { value: 2, label: '2 people' },
  { value: 3, label: '3 people' },
  { value: 4, label: '4+ people' },
] as const;
export type CoTravelerCount = (typeof CO_TRAVELER_PILLS)[number]['value'];

export const GENDER_PREF_OPTIONS = ['Any', 'Female Only', 'Male Only'] as const;
export type GenderPref = (typeof GENDER_PREF_OPTIONS)[number];
export type ProfileGender = 'male' | 'female';

export const TIME_WINDOW_OPTIONS = [
  { value: '1', label: '±1 hr' },
  { value: '2', label: '±2 hrs' },
  { value: 'day', label: 'Full Day' },
] as const;
export type TimeWindowOption = (typeof TIME_WINDOW_OPTIONS)[number]['value'];

export const YEAR_FILTER_OPTIONS = [
  { value: 'all', label: 'All Years' },
  { value: 'my_year', label: 'My Year Only' },
  { value: '1', label: '1st Year' },
  { value: '2', label: '2nd Year' },
  { value: '3', label: '3rd Year' },
  { value: '4', label: '4th Year' },
  { value: '5', label: '5th Year' },
  { value: 'pg_phd', label: 'PG / PhD' },
] as const;
export type YearFilterOption = (typeof YEAR_FILTER_OPTIONS)[number]['value'];

export type SortModeOption = 'same_year' | 'soonest';

export const PAGE_SIZE = 25;

export const FILTERS_STORAGE_KEY = 'bphc_cab_pool_filters';
export const WHATSAPP_STORAGE_KEY = 'bphc_cab_pool_whatsapp';
export const WHATSAPP_REGEX = /^[6-9]\d{9}$/;

export function formatCoTravelersLabel(count: number): string {
  if (count >= 4) return 'Looking for 4+ co-travelers';
  if (count === 1) return 'Looking for 1 co-traveler';
  return `Looking for ${count} co-travelers`;
}

export function formatFlexibilityBadge(mins: number): string {
  if (mins >= 120) return 'Flexible';
  return `±${mins}m`;
}

export function getAllowedGenderPrefs(gender: ProfileGender): GenderPref[] {
  return gender === 'female' ? ['Any', 'Female Only'] : ['Any', 'Male Only'];
}

export function isCampusEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split('@');
  return parts.length === 2 && parts[0].length > 0 && parts[1] === 'hyderabad.bits-pilani.ac.in';
}
