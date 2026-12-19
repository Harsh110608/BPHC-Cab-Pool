export const CAMPUS_EMAIL_DOMAIN = '@hyderabad.bits-pilani.ac.in';
export const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim() ||
  '428498694059-qbn0bms9m1ei7tv2742rfdtfn104ulto.apps.googleusercontent.com';

export interface LocationCategory {
  id: 'railway' | 'malls' | 'transit' | 'landmarks';
  title: string;
  subtitle: string;
  items: readonly string[];
}

export const QUICK_LOCATIONS = [
  {
    value: 'BPHC Campus (Main Gate)',
    label: 'BPHC Main Gate',
    subtitle: 'Campus Gate',
  },
  {
    value: 'RGIA Airport (Shamshabad)',
    label: 'RGIA Airport',
    subtitle: 'Shamshabad',
  },
] as const;

export const LOCATION_CATEGORIES: readonly LocationCategory[] = [
  {
    id: 'railway',
    title: 'Railway Stations',
    subtitle: 'Hyderabad & Secunderabad stations',
    items: [
      'Secunderabad Railway Station (SC)',
      'Kacheguda Railway Station (KCG)',
      'Nampally / Hyderabad Deccan (HYB)',
      'Cherlapally Railway Station (CHZ)',
      'Lingampally Railway Station (LPI)',
      'Begumpet Railway Station (BMT)',
      'Malkajgiri Railway Station (MJF)',
      'Bolarum Railway Station (BMO)',
      'Hi-Tech City Railway Station (HTCY)',
      'Hafeezpet Railway Station (HFZ)',
      'Falaknuma Railway Station (FM)',
      'Ghatkesar Railway Station (GT)',
      'Medchal Railway Station (MED)',
      'Umdanagar Railway Station (UR)',
      'James Street Railway Station (JET)',
      'Sanjeevaiah Park Station (SJVP)',
      'Khairatabad Railway Station (KQD)',
      'Lakdikapul Railway Station (LKPL)',
    ],
  },
  {
    id: 'malls',
    title: 'Famous Malls',
    subtitle: 'Popular malls across Hyd & Secunderabad',
    items: [
      'Sarath City Capital Mall (Kondapur)',
      'Inorbit Mall (Madhapur)',
      'Nexus Hyderabad Mall (Kukatpally)',
      'GVK One Mall (Banjara Hills)',
      'City Center Mall (Banjara Hills)',
      'Next Galleria Mall (Panjagutta)',
      'Central Mall (Panjagutta)',
      'Lulu Mall (Kukatpally)',
      'DSL Virtue Mall (Uppal)',
      'Ashoka One Mall (Secunderabad)',
      'GSM Mall (Miyapur)',
      'Aparna Neo Mall (Nallagandla)',
      'Mantra Mall (Attapur)',
      'Asian M Cube Mall (Attapur)',
      'Prasads Multiplex (Necklace Road)',
      'Alcazar Mall (Jubilee Hills)',
      'Hyderabad Next Galleria (Hitech City)',
    ],
  },
  {
    id: 'transit',
    title: 'Bus Stands & Metro Hubs',
    subtitle: 'JBS, MGBS, Paradise & interchanges',
    items: [
      'JBS Bus Stand',
      'MGBS Bus Stand',
      'Paradise Metro / Junction',
      'Ameerpet Metro Interchange',
      'Miyapur Metro Station',
      'Uppal X Roads / Metro',
      'LB Nagar Metro / Ring Road',
      'Raidurg / Mindspace Metro',
    ],
  },
  {
    id: 'landmarks',
    title: 'Famous City Spots & Areas',
    subtitle: 'Lakes, landmarks & popular localities',
    items: [
      'Hussain Sagar Lake / Tank Bund',
      'Charminar / Old City',
      'Golconda Fort',
      'HITEC City / Cyber Towers',
      'Gachibowli / Financial District',
      'Kukatpally (KPHB)',
      'Banjara Hills',
      'Jubilee Hills',
      'Madhapur / Durgam Cheruvu',
      'Begumpet',
      'ECIL / AS Rao Nagar',
      'Sainikpuri',
      'Alwal',
      'Shamirpet',
    ],
  },
] as const;

export const PRESET_LOCATIONS = [
  ...QUICK_LOCATIONS.map((q) => q.value),
  ...LOCATION_CATEGORIES.flatMap((cat) => cat.items),
] as const;

export const CUSTOM_LOCATION_OPTION = '__custom__';

export const FLEXIBILITY_PILLS = [
  { value: 15, label: '±15 min' },
  { value: 30, label: '±30 min' },
  { value: 60, label: '±1 hr' },
  { value: 120, label: '±2 hr' },
] as const;
export type FlexibilityMins = number;

export const CO_TRAVELER_PILLS = [
  { value: 1, label: '1 person' },
  { value: 2, label: '2 people' },
  { value: 3, label: '3 people' },
  { value: 4, label: '4 people' },
] as const;
export type CoTravelerCount = number;

export const GENDER_PREF_OPTIONS = ['Any', 'Female Only', 'Male Only'] as const;
export type GenderPref = (typeof GENDER_PREF_OPTIONS)[number];
export type ProfileGender = 'male' | 'female';

export const TIME_WINDOW_OPTIONS = [
  { value: 15, label: '±15 min' },
  { value: 30, label: '±30 min' },
  { value: 60, label: '±1 hr' },
  { value: 120, label: '±2 hr' },
] as const;
export type TimeWindowOption = number;

export type SortModeOption = 'same_year' | 'soonest';

export const PAGE_SIZE = 25;

export const FILTERS_STORAGE_KEY = 'bphc_cab_pool_filters';

export function formatCoTravelersLabel(count: number): string {
  if (count === 1) return 'Looking for 1 co-traveler';
  return `Looking for ${count} co-travelers`;
}

export function formatFlexibilityBadge(mins: number): string {
  const safe = Math.min(360, Math.max(15, Math.round(mins || 60)));
  const hrs = Math.floor(safe / 60);
  const remMins = safe % 60;
  if (hrs === 0) return `±${remMins} min`;
  if (remMins === 0) return `±${hrs} hr`;
  return `±${hrs} hr ${remMins} min`;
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
