import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Bug,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageCircle,
  Rocket,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { classifyMessage } from '../assistant/classifier';
import {
  matchSingleLocation,
  parseCoTravelersFromText,
  parseFlexibilityFromText,
  parseIstDateFromText,
  parseRideUtterance,
  parseTimeFromText,
} from '../assistant/rideParser';
import { useNotifications, type UnreadChatAlert } from '../context/NotificationsContext';
import {
  formatFlexibilityBadge,
  getAllowedGenderPrefs,
  type GenderPref,
  type ProfileGender,
} from '../lib/constants';
import { supabase } from '../lib/supabase';
import {
  format24hTo12h,
  formatIstDateTime,
  formatRelativeTime,
  formatYmdToDmy,
  getTodayIstDateString,
  getTomorrowIstDateString,
  istDateTimeToIso,
  isRideExpired,
} from '../lib/time';
import type { Database } from '../types/database';
import type { ActiveChatTarget } from './ChatModal';

type SearchRideRow = Database['public']['Functions']['search_rides']['Returns'][number];

export interface CabAssistantDrawerProps {
  isOpen: boolean;
  userId: string;
  firstName: string;
  displayName: string;
  userGender: ProfileGender;
  currentScreen: string;
  onClose: () => void;
  onNavigateToMyRides: () => void;
  onNavigateToFindRides: () => void;
  onOpenChat: (target: ActiveChatTarget) => void;
  onRequestsUpdated: () => void;
  onRideDeployed: (toastMessage: string) => void;
  onReportSubmitted: (toastMessage: string) => void;
}

type ReportCategory = 'bug' | 'suggestion';
type WizardField = 'origin' | 'destination' | 'date' | 'time' | 'coTravelers' | 'flexibility';

interface RideDraft {
  origin: string;
  destination: string;
  date: string;
  time: string;
  flexibilityMins: number;
  coTravelers: number | null;
  genderPref: GenderPref;
  notes: string;
}

interface PostedRideSummary {
  id: string;
  origin: string;
  destination: string;
  departureTime: string;
  status: string;
  pendingCount: number;
  acceptedCount: number;
}

interface OutgoingRequestSummary {
  id: string;
  origin: string;
  destination: string;
  departureTime: string;
  posterName: string;
  status: string;
  rideId: string;
}

interface LiveBriefingItem {
  key: string;
  kind: 'request_created' | 'request_accepted' | 'chat_message';
  title: string;
  body: string;
  createdAt: string;
  requestId: string | null;
  rideId: string;
  partnerName: string;
  partnerYearLabel?: string;
  origin: string;
  destination: string;
  departureTimeIso: string;
  introNote?: string | null;
  requestStatus?: string;
  actionBusy?: boolean;
  actionResult?: 'accepted' | 'declined';
}

interface ExecutiveSummaryData {
  posted: PostedRideSummary[];
  outgoing: OutgoingRequestSummary[];
  pendingIncomingItems: LiveBriefingItem[];
  recentChats: UnreadChatAlert[];
  firstAcceptedChatTarget: ActiveChatTarget | null;
}

interface HelpSubChip {
  label: string;
  intent:
    | 'ios_notifications_help'
    | 'android_install_help'
    | 'privacy_and_expiry_help'
    | 'find_and_post_help'
    | 'railway_locations_help'
    | 'notifications_settings_help';
}

interface DraftReportData {
  category: ReportCategory;
  title: string;
  description: string;
  state: 'editing' | 'submitting' | 'submitted' | 'cancelled';
  error?: string;
}

interface DispatchCardData {
  draft: RideDraft;
  state: 'ready' | 'modifying' | 'deploying' | 'deployed' | 'aborted';
  error?: string;
}

interface MatchAlertData {
  draft: RideDraft;
  matches: SearchRideRow[];
  resolved: boolean;
}

interface PromptQuickOption {
  label: string;
  value: string;
}

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isThinking?: boolean;
  bullets?: string[];
  subChips?: HelpSubChip[];
  showQuickActions?: boolean;
  wizardPrompt?: {
    field: WizardField;
    options: PromptQuickOption[];
  };
  briefingItems?: LiveBriefingItem[];
  summaryData?: ExecutiveSummaryData;
  coachActions?: Array<'find' | 'deploy' | 'my_rides' | 'open_chat'>;
  coachChatTarget?: ActiveChatTarget | null;
  statusLoading?: boolean;
  statusData?: {
    posted: PostedRideSummary[];
    outgoing: OutgoingRequestSummary[];
    error?: string;
  };
  matchAlert?: MatchAlertData;
  dispatchCard?: DispatchCardData;
  reportCard?: DraftReportData;
  showMyRidesButton?: boolean;
}

const TELEMETRY_LINES = [
  'J.A.R.V.I.S. • Calibrating...',
  'Scanning campus network...',
  'Compiling brief...',
] as const;

const HELP_SUB_CHIPS: HelpSubChip[] = [
  { label: 'iPhone Alerts Setup', intent: 'ios_notifications_help' },
  { label: 'Install App', intent: 'android_install_help' },
  { label: 'Expiry & Privacy', intent: 'privacy_and_expiry_help' },
  { label: 'Locations & Clock Picker', intent: 'railway_locations_help' },
];

const QUICK_LOC_CHIPS: PromptQuickOption[] = [
  { label: 'BPHC Main Gate', value: 'BPHC Campus (Main Gate)' },
  { label: 'RGIA Airport', value: 'RGIA Airport (Shamshabad)' },
  { label: 'Secunderabad (SC)', value: 'Secunderabad Railway Station (SC)' },
  { label: 'Kacheguda (KCG)', value: 'Kacheguda Railway Station (KCG)' },
  { label: 'JBS Bus Stand', value: 'JBS Bus Stand' },
];

const QUICK_TIME_CHIPS: PromptQuickOption[] = [
  { label: '6:00 AM', value: '06:00' },
  { label: '9:00 AM', value: '09:00' },
  { label: '5:00 PM', value: '17:00' },
  { label: '8:00 PM', value: '20:00' },
];

const QUICK_SEAT_CHIPS: PromptQuickOption[] = [
  { label: '1 co-traveler', value: '1' },
  { label: '2 co-travelers', value: '2' },
  { label: '3 co-travelers', value: '3' },
  { label: '4 co-travelers', value: '4' },
];

const QUICK_FLEX_CHIPS: PromptQuickOption[] = [
  { label: '±30 min', value: '30' },
  { label: '±1 hr', value: '60' },
  { label: '±2 hr', value: '120' },
  { label: '±3 hr', value: '180' },
];

function getIstTimeOfDayGreeting(): string {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).format(new Date());
  const hour = Number(hourStr);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getIstDateKey(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function getRotatedLine(lines: string[], idx: number): string {
  return lines[idx % lines.length];
}

function getDeviceSummary(): string {
  if (typeof window === 'undefined') return 'Unknown';
  const ua = window.navigator.userAgent;
  const isIpadOs =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  const os = /iPhone|iPod/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua) || isIpadOs
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Mac OS X/i.test(ua)
            ? 'macOS'
            : /Linux/i.test(ua)
              ? 'Linux'
              : 'Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /CriOS|Chrome/i.test(ua)
      ? 'Chrome'
      : /FxiOS|Firefox/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : 'Browser';
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const width = Math.round(window.innerWidth || 0);
  const mode = standalone ? ' (PWA)' : '';
  return width > 0 ? `${os} • ${browser}${mode} • ${width}px` : `${os} • ${browser}${mode}`;
}

function buildAutoTitle(rawText: string): string {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 54) return cleaned;
  return `${cleaned.slice(0, 51).trim()}...`;
}

function makeId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function MiniArcIcon({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_0_6px_rgba(92,225,184,0.65)]"
    >
      <circle
        cx="18"
        cy="18"
        r="15"
        stroke="#5CE1B8"
        strokeOpacity="0.65"
        strokeWidth="1.6"
        strokeDasharray="6 3.5"
        className="arc-ring-cw"
      />
      <circle
        cx="18"
        cy="18"
        r="10.5"
        stroke="#A7F3D0"
        strokeOpacity="0.8"
        strokeWidth="1.2"
        strokeDasharray="3 3"
        className="arc-ring-ccw"
      />
      <circle cx="18" cy="18" r="4" fill="#A7F3D0" className="arc-core-pulse" />
    </svg>
  );
}

const EMPTY_DRAFT: RideDraft = {
  origin: '',
  destination: '',
  date: '',
  time: '',
  flexibilityMins: 60,
  coTravelers: null,
  genderPref: 'Any',
  notes: '',
};

export default function CabAssistantDrawer({
  isOpen,
  userId,
  firstName,
  displayName,
  userGender,
  currentScreen,
  onClose,
  onNavigateToMyRides,
  onNavigateToFindRides,
  onOpenChat,
  onRequestsUpdated,
  onRideDeployed,
  onReportSubmitted,
}: CabAssistantDrawerProps) {
  const safeName = firstName.trim() || 'there';
  const {
    notifications,
    unreadChatAlerts,
    unreadTotal,
    markChatAsRead,
    markAllJarvisBriefed,
  } = useNotifications();

  const [messages, setMessages] = useState<AssistantMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: `${getIstTimeOfDayGreeting()}, ${safeName}. All transit systems are online—where are we heading?`,
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [wizardField, setWizardField] = useState<WizardField | null>(null);
  const [rideDraft, setRideDraft] = useState<RideDraft>(EMPTY_DRAFT);
  const [thinking, setThinking] = useState(false);

  const briefedKeysRef = useRef<Set<string>>(new Set());
  const replyTurnRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      for (const t of timersRef.current) {
        window.clearTimeout(t);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  // Automatic Click-to-Brief when opening J.A.R.V.I.S. with unread updates
  useEffect(() => {
    if (!isOpen || unreadTotal === 0) return;

    const unreadNotifs = notifications.filter((n) => !n.is_read);
    const pendingNotifIds = unreadNotifs.map((n) => `n:${n.id}`);
    const pendingChatIds = unreadChatAlerts.map((c) => `c:${c.id}`);
    const unbriefedKeys = [...pendingNotifIds, ...pendingChatIds].filter(
      (k) => !briefedKeysRef.current.has(k)
    );

    if (unbriefedKeys.length === 0) return;
    for (const k of unbriefedKeys) {
      briefedKeysRef.current.add(k);
    }

    let cancelled = false;
    void (async () => {
      const reqIds = unreadNotifs
        .map((n) => n.request_id)
        .filter((id): id is string => Boolean(id));

      interface ReqMetaJoined {
        id: string;
        status: string;
        intro_note: string | null;
        requester_name: string;
        requester_year_label: string;
        rides: {
          id: string;
          display_name: string;
          origin: string;
          destination: string;
          departure_time: string;
        } | null;
      }

      const reqMap = new Map<string, ReqMetaJoined>();
      if (reqIds.length > 0) {
        const { data: reqRows } = await supabase
          .from('ride_requests')
          .select(
            'id, status, intro_note, requester_name, requester_year_label, rides(id, display_name, origin, destination, departure_time)'
          )
          .in('id', reqIds);
        for (const r of (reqRows ?? []) as unknown as ReqMetaJoined[]) {
          reqMap.set(r.id, r);
        }
      }

      if (cancelled) return;

      const items: LiveBriefingItem[] = [];

      for (const n of unreadNotifs) {
        const reqMeta = n.request_id ? reqMap.get(n.request_id) : undefined;
        const rideMeta = reqMeta?.rides;
        items.push({
          key: `n:${n.id}`,
          kind: n.type === 'request_accepted' ? 'request_accepted' : 'request_created',
          title: n.title,
          body: n.body,
          createdAt: n.created_at,
          requestId: n.request_id,
          rideId: n.ride_id,
          partnerName:
            n.type === 'request_accepted'
              ? rideMeta?.display_name ?? 'Ride Poster'
              : reqMeta?.requester_name ?? 'A BPHC student',
          partnerYearLabel: reqMeta?.requester_year_label,
          origin: rideMeta?.origin ?? 'BPHC Campus',
          destination: rideMeta?.destination ?? 'Destination',
          departureTimeIso: rideMeta?.departure_time ?? n.rides?.departure_time ?? n.created_at,
          introNote: reqMeta?.intro_note,
          requestStatus: reqMeta?.status,
        });
      }

      for (const chat of unreadChatAlerts) {
        items.push({
          key: `c:${chat.id}`,
          kind: 'chat_message',
          title: `Message from ${chat.senderName}`,
          body: chat.message,
          createdAt: chat.createdAt,
          requestId: chat.requestId,
          rideId: chat.rideId,
          partnerName: chat.senderName,
          partnerYearLabel: chat.partnerYearLabel,
          origin: chat.origin,
          destination: chat.destination,
          departureTimeIso: chat.departureTimeIso,
        });
      }

      items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          role: 'assistant',
          text: `Right away, ${safeName}. Here is what happened while you were away:`,
          briefingItems: items,
        },
      ]);

      void markAllJarvisBriefed();
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, unreadTotal, notifications, unreadChatAlerts, safeName, markAllJarvisBriefed]);

  const scheduleAssistantReply = useCallback(
    (buildMessage: (turnIdx: number) => Omit<AssistantMessage, 'id' | 'role'>) => {
      const thinkingId = makeId();
      const turnIdx = replyTurnRef.current;
      replyTurnRef.current += 1;
      const telemetryText = TELEMETRY_LINES[turnIdx % TELEMETRY_LINES.length];

      setThinking(true);
      setMessages((prev) => [
        ...prev,
        { id: thinkingId, role: 'assistant', text: telemetryText, isThinking: true },
      ]);

      const timer = window.setTimeout(() => {
        const finalPayload = buildMessage(turnIdx);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkingId ? { id: thinkingId, role: 'assistant', ...finalPayload } : m
          )
        );
        setThinking(false);
      }, 280);

      timersRef.current.push(timer);
    },
    []
  );

  function updateBriefingItem(
    msgId: string,
    itemKey: string,
    updater: (item: LiveBriefingItem) => LiveBriefingItem
  ) {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.briefingItems) return m;
        return {
          ...m,
          briefingItems: m.briefingItems.map((it) => (it.key === itemKey ? updater(it) : it)),
        };
      })
    );
  }

  async function handleAcceptFromJarvis(msgId: string, item: LiveBriefingItem) {
    if (!item.requestId) return;
    updateBriefingItem(msgId, item.key, (it) => ({ ...it, actionBusy: true }));

    const { error } = await supabase
      .from('ride_requests')
      .update({ status: 'accepted' })
      .eq('id', item.requestId);

    if (error) {
      updateBriefingItem(msgId, item.key, (it) => ({ ...it, actionBusy: false }));
      scheduleAssistantReply(() => ({
        text: `Unable to accept that request right now, ${safeName}: ${error.message}`,
      }));
      return;
    }

    updateBriefingItem(msgId, item.key, (it) => ({
      ...it,
      actionBusy: false,
      actionResult: 'accepted',
      requestStatus: 'accepted',
    }));
    onRequestsUpdated();
    onClose();
    onOpenChat({
      requestId: item.requestId,
      rideId: item.rideId,
      partnerName: item.partnerName,
      partnerYearLabel: item.partnerYearLabel,
      origin: item.origin,
      destination: item.destination,
      departureTimeIso: item.departureTimeIso,
    });
  }

  async function handleDeclineFromJarvis(msgId: string, item: LiveBriefingItem) {
    if (!item.requestId) return;
    updateBriefingItem(msgId, item.key, (it) => ({ ...it, actionBusy: true }));

    const { error } = await supabase
      .from('ride_requests')
      .update({ status: 'declined' })
      .eq('id', item.requestId);

    if (error) {
      updateBriefingItem(msgId, item.key, (it) => ({ ...it, actionBusy: false }));
      return;
    }

    updateBriefingItem(msgId, item.key, (it) => ({
      ...it,
      actionBusy: false,
      actionResult: 'declined',
      requestStatus: 'declined',
    }));
    onRequestsUpdated();
  }

  function handleOpenChatFromItem(item: {
    requestId: string | null;
    rideId: string;
    partnerName: string;
    partnerYearLabel?: string;
    origin: string;
    destination: string;
    departureTimeIso: string;
  }) {
    if (!item.requestId) {
      onClose();
      onNavigateToMyRides();
      return;
    }
    markChatAsRead(item.requestId);
    onClose();
    onOpenChat({
      requestId: item.requestId,
      rideId: item.rideId,
      partnerName: item.partnerName,
      partnerYearLabel: item.partnerYearLabel,
      origin: item.origin,
      destination: item.destination,
      departureTimeIso: item.departureTimeIso,
    });
  }

  function buildIntentResponse(
    intent: string,
    turnIdx: number
  ): Omit<AssistantMessage, 'id' | 'role'> {
    switch (intent) {
      case 'ios_notifications_help':
        return {
          text: getRotatedLine(
            [
              `Apple keeps Web Push locked until the app lives on your Home Screen, ${safeName}. Here's the three-step sequence:`,
              `Easy fix on iPhone or iPad, ${safeName}—Safari just needs the app pinned first:`,
              `Let's wire up your iPhone alerts, ${safeName}. Follow this quick routine:`,
            ],
            turnIdx
          ),
          bullets: [
            '1. Tap Share (square with upward arrow) at the bottom of Safari.',
            '2. Scroll down and select Add to Home Screen.',
            '3. Launch BPHC Cab Pool from your Home Screen icon, then open Settings (gear) and switch Push Notifications on.',
          ],
        };
      case 'android_install_help':
        return {
          text: getRotatedLine(
            [
              `Deploying BPHC Cab Pool to your Home Screen takes one tap, ${safeName}:`,
              `You can pin the full-screen app cleanly on Android, Windows, or macOS, ${safeName}:`,
              `Here's how to install the standalone app shell, ${safeName}:`,
            ],
            turnIdx
          ),
          bullets: [
            'Tap Install App in the top notice (or Chrome menu -> Add to Home screen / Install app).',
            'Once installed, ride requests and incoming chat alerts arrive reliably right on your screen.',
          ],
        };
      case 'notifications_settings_help':
        return {
          text: getRotatedLine(
            [
              `Alert telemetry and controls are right in the top bar, ${safeName}:`,
              `You have full control over push alerts and notification history, ${safeName}:`,
              `Here's the rundown on notifications, ${safeName}:`,
            ],
            turnIdx
          ),
          bullets: [
            'Use the Settings gear icon anytime to toggle Push Notifications On or Off.',
            'Tap the Bell icon to review your recent ride & request updates.',
            'When push alerts are active, redundant backup emails are suppressed automatically.',
          ],
        };
      case 'find_and_post_help':
        return {
          text: getRotatedLine(
            [
              `Planning a trip is built for speed, ${safeName}—you can even have me deploy a ride right here:`,
              `Here's how our search and scheduling controls operate, ${safeName}:`,
              `Quick briefing on Find & Post, ${safeName}:`,
            ],
            turnIdx
          ),
          bullets: [
            'Find -> Post Carry-Over: if search finds 0 rides, tapping Post This Ride brings your route, DD/MM/YYYY date, 12-hr AM/PM clock time, and window right over.',
            'Time Window supports ±15m to ±2 hr presets plus Custom hours/minutes up to ±6 hr.',
            'Co-travelers supports 1–4 quick pills or Custom (max 8), up to 3 months ahead and 3 active open rides.',
          ],
        };
      case 'railway_locations_help':
        return {
          text: getRotatedLine(
            [
              `All stations, malls, and campus hubs are tucked cleanly inside the Location Picker, ${safeName}:`,
              `Secunderabad, Kacheguda, and 16+ other stations sit neatly inside the Railway Stations submenu, ${safeName}:`,
              `Here's how to navigate the location directory, ${safeName}:`,
            ],
            turnIdx
          ),
          bullets: [
            'Tap BPHC Campus (Main Gate) or RGIA Airport directly, or select Railway Stations / Famous Malls / Bus Stands & Metro / City Spots.',
            'Use the top-left Back arrow (<-) inside any submenu to return, or choose Custom Location.',
          ],
        };
      case 'privacy_and_expiry_help':
        return {
          text: getRotatedLine(
            [
              `Privacy protocols are locked down by default, ${safeName}:`,
              `Your contact details stay off the public board completely, ${safeName}:`,
              `Here's how we safeguard student data across campus, ${safeName}:`,
            ],
            turnIdx
          ),
          bullets: [
            'Zero stored phone numbers — numbers are never asked on signup or posting; coordinate only inside approved 1-on-1 chats.',
            'Strict @hyderabad.bits-pilani.ac.in Google verification + gender-isolated Male Only / Female Only rides.',
            'All rides, requests, and chat histories auto-delete 2 hours after the ride expires.',
          ],
        };
      case 'thanks':
        return {
          text: getRotatedLine(
            [
              `Always a pleasure, ${safeName}. Smooth rides ahead.`,
              `Anytime, ${safeName}. Ping me whenever you need a cab deployed.`,
              `All set, ${safeName}. Safe travels from BPHC.`,
            ],
            turnIdx
          ),
        };
      case 'greeting':
      default:
        return {
          text: getRotatedLine(
            [
              `At your service, ${safeName}. Say the word if you'd like me to deploy a ride, summarize your updates, or walk you through the app.`,
              `${getIstTimeOfDayGreeting()}, ${safeName}. Ready when you are—want a quick status brief, a ride deployed, or help navigating?`,
              `Standing by, ${safeName}. Tell me where you're heading or pick a command below.`,
            ],
            turnIdx
          ),
          subChips: HELP_SUB_CHIPS,
        };
    }
  }

  const runLiveSummaryOrCoach = useCallback(
    async (mode: 'summary' | 'coach') => {
      const msgId = makeId();
      setMessages((prev) => [
        ...prev,
        {
          id: msgId,
          role: 'assistant',
          text:
            mode === 'summary'
              ? `Compiling your executive cab briefing, ${safeName}...`
              : `Checking your current mission step, ${safeName}...`,
          statusLoading: true,
        },
      ]);

      try {
        const [postedRes, outgoingRes] = await Promise.all([
          supabase
            .from('rides')
            .select('id, origin, destination, departure_time, flexibility_mins, status')
            .eq('user_id', userId)
            .order('departure_time', { ascending: true }),
          supabase
            .from('ride_requests')
            .select(
              'id, ride_id, status, rides(id, display_name, origin, destination, departure_time, flexibility_mins)'
            )
            .eq('requester_id', userId)
            .order('created_at', { ascending: false }),
        ]);

        if (postedRes.error) throw postedRes.error;
        if (outgoingRes.error) throw outgoingRes.error;

        const activePostedRaw = (postedRes.data ?? []).filter(
          (r) => !isRideExpired(r.departure_time, r.flexibility_mins)
        );

        const reqCountsByRide = new Map<string, { pending: number; accepted: number }>();
        const pendingIncomingItems: LiveBriefingItem[] = [];
        let firstAcceptedTarget: ActiveChatTarget | null = null;

        if (activePostedRaw.length > 0) {
          const rideMap = new Map(activePostedRaw.map((r) => [r.id, r]));
          const postedIds = activePostedRaw.map((r) => r.id);
          const { data: incomingRows } = await supabase
            .from('ride_requests')
            .select('id, ride_id, requester_name, requester_year_label, intro_note, status, created_at')
            .in('ride_id', postedIds)
            .order('created_at', { ascending: false });

          for (const row of incomingRows ?? []) {
            const entry = reqCountsByRide.get(row.ride_id) ?? { pending: 0, accepted: 0 };
            if (row.status === 'pending') {
              entry.pending += 1;
              const parentRide = rideMap.get(row.ride_id);
              if (parentRide) {
                pendingIncomingItems.push({
                  key: `sum:${row.id}`,
                  kind: 'request_created',
                  title: `${row.requester_name} requested to join`,
                  body: `${parentRide.origin} → ${parentRide.destination}`,
                  createdAt: row.created_at,
                  requestId: row.id,
                  rideId: parentRide.id,
                  partnerName: row.requester_name,
                  partnerYearLabel: row.requester_year_label,
                  origin: parentRide.origin,
                  destination: parentRide.destination,
                  departureTimeIso: parentRide.departure_time,
                  introNote: row.intro_note,
                  requestStatus: row.status,
                });
              }
            } else if (row.status === 'accepted') {
              entry.accepted += 1;
              const parentRide = rideMap.get(row.ride_id);
              if (parentRide && !firstAcceptedTarget) {
                firstAcceptedTarget = {
                  requestId: row.id,
                  rideId: parentRide.id,
                  partnerName: row.requester_name,
                  partnerYearLabel: row.requester_year_label,
                  origin: parentRide.origin,
                  destination: parentRide.destination,
                  departureTimeIso: parentRide.departure_time,
                };
              }
            }
            reqCountsByRide.set(row.ride_id, entry);
          }
        }

        const posted: PostedRideSummary[] = activePostedRaw.map((r) => {
          const counts = reqCountsByRide.get(r.id) ?? { pending: 0, accepted: 0 };
          return {
            id: r.id,
            origin: r.origin,
            destination: r.destination,
            departureTime: r.departure_time,
            status: r.status,
            pendingCount: counts.pending,
            acceptedCount: counts.accepted,
          };
        });

        interface OutgoingJoinedRow {
          id: string;
          ride_id: string;
          status: string;
          rides: {
            id: string;
            display_name: string;
            origin: string;
            destination: string;
            departure_time: string;
            flexibility_mins: number;
          } | null;
        }

        const outgoing: OutgoingRequestSummary[] = (
          (outgoingRes.data ?? []) as unknown as OutgoingJoinedRow[]
        )
          .filter(
            (req) => req.rides && !isRideExpired(req.rides.departure_time, req.rides.flexibility_mins)
          )
          .map((req) => {
            if (req.status === 'accepted' && !firstAcceptedTarget && req.rides) {
              firstAcceptedTarget = {
                requestId: req.id,
                rideId: req.ride_id,
                partnerName: req.rides.display_name,
                origin: req.rides.origin,
                destination: req.rides.destination,
                departureTimeIso: req.rides.departure_time,
              };
            }
            return {
              id: req.id,
              rideId: req.ride_id,
              origin: req.rides!.origin,
              destination: req.rides!.destination,
              departureTime: req.rides!.departure_time,
              posterName: req.rides!.display_name,
              status: req.status,
            };
          });

        if (mode === 'summary') {
          const pendingTotal = pendingIncomingItems.length;
          const unreadChatsCount = unreadChatAlerts.length;
          const acceptedOutgoing = outgoing.filter((o) => o.status === 'accepted').length;
          const pendingOutgoing = outgoing.filter((o) => o.status === 'pending').length;

          const headline =
            posted.length === 0 && outgoing.length === 0 && unreadChatsCount === 0
              ? `All quiet on the radar, ${safeName}. You have 0 active rides, 0 pending requests, and 0 unread messages.`
              : `Executive summary, ${safeName}: ${posted.length} active ride${posted.length === 1 ? '' : 's'}, ${pendingTotal} incoming request${pendingTotal === 1 ? '' : 's'} to review, ${acceptedOutgoing} accepted trip${acceptedOutgoing === 1 ? '' : 's'} (${pendingOutgoing} awaiting reply), and ${unreadChatsCount} unread chat text${unreadChatsCount === 1 ? '' : 's'}.`;

          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    text: headline,
                    statusLoading: false,
                    summaryData: {
                      posted,
                      outgoing,
                      pendingIncomingItems: pendingIncomingItems.slice(0, 3),
                      recentChats: unreadChatAlerts.slice(0, 3),
                      firstAcceptedChatTarget: firstAcceptedTarget,
                    },
                  }
                : m
            )
          );
          return;
        }

        // Guided Navigation Coach based on user's live state
        if (pendingIncomingItems.length > 0) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    text: `Your immediate next step, ${safeName}: ${pendingIncomingItems.length} student${pendingIncomingItems.length === 1 ? ' is' : 's are'} waiting on your posted ride!`,
                    statusLoading: false,
                    bullets: [
                      '1. Review the pending request below (or open My Rides).',
                      '2. Tap Accept & Open Chat to approve them and unlock your private 1-on-1 chat box.',
                      '3. Drop your phone number or pickup coordination inside the chat — or tap Decline if the cab is full.',
                    ],
                    briefingItems: pendingIncomingItems.slice(0, 2),
                    coachActions: ['my_rides'],
                  }
                : m
            )
          );
          return;
        }

        if (firstAcceptedTarget) {
          const targetChat: ActiveChatTarget = firstAcceptedTarget;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    text: `You're matched with ${targetChat.partnerName}, ${safeName}! Next step: open the private chat box to coordinate.`,
                    statusLoading: false,
                    bullets: [
                      '1. Tap Open Chat below (or go to My Rides -> Open Chat).',
                      '2. Send your WhatsApp number, cab pickup gate, or luggage note inside the private chat.',
                      '3. Once your cab is full, tap Mark as Full in My Rides so others stop requesting.',
                    ],
                    coachActions: ['open_chat', 'my_rides'],
                    coachChatTarget: targetChat,
                  }
                : m
            )
          );
          return;
        }

        if (outgoing.some((o) => o.status === 'pending')) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msgId
                ? {
                    ...m,
                    text: `Your join request is awaiting the poster's approval, ${safeName}. Here's what happens next:`,
                    statusLoading: false,
                    bullets: [
                      '1. Once the poster accepts, my orb badge pings you and Open Chat unlocks in My Rides.',
                      '2. You can then open the private chat box to exchange numbers or meetup details.',
                      '3. Need a backup option? You can search other open rides on Find a Ride.',
                    ],
                    coachActions: ['my_rides', 'find'],
                  }
                : m
            )
          );
          return;
        }

        // Brand-new user walkthrough
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: `Welcome aboard, ${safeName}. Navigating BPHC Cab Pool takes 4 simple steps:`,
                  statusLoading: false,
                  bullets: [
                    '1. Find a Ride: Pick Origin, Destination & Date/Time. If a ride fits, tap Request to Join.',
                    '2. Post a Ride: No match? Tap Post This Ride (or click Deploy a Ride right here) to publish yours.',
                    '3. Accept or Decline: When someone requests your ride, open My Rides and tap Accept & Message.',
                    '4. Private 1-on-1 Chat: Once accepted, tap Open Chat to share your phone number safely — everything auto-deletes 2 hours after expiry.',
                  ],
                  coachActions: ['find', 'deploy', 'my_rides'],
                }
              : m
          )
        );
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: `Telemetry hiccup, ${safeName}—couldn't reach your live rides right now.`,
                  statusLoading: false,
                  statusData: {
                    posted: [],
                    outgoing: [],
                    error: err instanceof Error ? err.message : 'Network error',
                  },
                }
              : m
          )
        );
      }
    },
    [userId, safeName, unreadChatAlerts]
  );

  const runLiveRideStatusCheck = useCallback(async () => {
    const msgId = makeId();
    const sweepLine = getRotatedLine(
      [
        `Running a live sweep of your active dispatches, ${safeName}...`,
        `Scanning your posted rides and incoming requests, ${safeName}...`,
        `Pulling your current cab telemetry, ${safeName}...`,
      ],
      replyTurnRef.current++
    );

    setMessages((prev) => [
      ...prev,
      {
        id: msgId,
        role: 'assistant',
        text: sweepLine,
        statusLoading: true,
      },
    ]);

    try {
      const [postedRes, outgoingRes] = await Promise.all([
        supabase
          .from('rides')
          .select('id, origin, destination, departure_time, flexibility_mins, status')
          .eq('user_id', userId)
          .order('departure_time', { ascending: true }),
        supabase
          .from('ride_requests')
          .select(
            'id, ride_id, status, rides(id, display_name, origin, destination, departure_time, flexibility_mins)'
          )
          .eq('requester_id', userId)
          .order('created_at', { ascending: false }),
      ]);

      if (postedRes.error) throw postedRes.error;
      if (outgoingRes.error) throw outgoingRes.error;

      const activePostedRaw = (postedRes.data ?? []).filter(
        (r) => !isRideExpired(r.departure_time, r.flexibility_mins)
      );

      const reqCountsByRide = new Map<string, { pending: number; accepted: number }>();
      if (activePostedRaw.length > 0) {
        const postedIds = activePostedRaw.map((r) => r.id);
        const { data: incomingRows } = await supabase
          .from('ride_requests')
          .select('ride_id, status')
          .in('ride_id', postedIds);

        for (const row of incomingRows ?? []) {
          const entry = reqCountsByRide.get(row.ride_id) ?? { pending: 0, accepted: 0 };
          if (row.status === 'pending') entry.pending += 1;
          if (row.status === 'accepted') entry.accepted += 1;
          reqCountsByRide.set(row.ride_id, entry);
        }
      }

      const posted: PostedRideSummary[] = activePostedRaw.map((r) => {
        const counts = reqCountsByRide.get(r.id) ?? { pending: 0, accepted: 0 };
        return {
          id: r.id,
          origin: r.origin,
          destination: r.destination,
          departureTime: r.departure_time,
          status: r.status,
          pendingCount: counts.pending,
          acceptedCount: counts.accepted,
        };
      });

      interface OutgoingJoinedRow {
        id: string;
        ride_id: string;
        status: string;
        rides: {
          id: string;
          display_name: string;
          origin: string;
          destination: string;
          departure_time: string;
          flexibility_mins: number;
        } | null;
      }

      const outgoing: OutgoingRequestSummary[] = (
        (outgoingRes.data ?? []) as unknown as OutgoingJoinedRow[]
      )
        .filter((req) => req.rides && !isRideExpired(req.rides.departure_time, req.rides.flexibility_mins))
        .map((req) => ({
          id: req.id,
          rideId: req.ride_id,
          origin: req.rides!.origin,
          destination: req.rides!.destination,
          departureTime: req.rides!.departure_time,
          posterName: req.rides!.display_name,
          status: req.status,
        }));

      const summaryText =
        posted.length === 0 && outgoing.length === 0
          ? `Radar's completely clear, ${safeName}—no active rides on the board right now. Shall I deploy one for you?`
          : `Telemetry locked, ${safeName}: ${posted.length} active posted ride${posted.length === 1 ? '' : 's'} and ${outgoing.length} outgoing request${outgoing.length === 1 ? '' : 's'}.`;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                text: summaryText,
                statusLoading: false,
                statusData: { posted, outgoing },
              }
            : m
        )
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                text: `Telemetry hiccup, ${safeName}—couldn't reach your live rides right now.`,
                statusLoading: false,
                statusData: {
                  posted: [],
                  outgoing: [],
                  error: err instanceof Error ? err.message : 'Network error',
                },
              }
            : m
        )
      );
    }
  }, [userId, safeName]);

  function openReportCard(category: ReportCategory, prefilledText = '') {
    const trimmed = prefilledText.trim();
    const intro = trimmed
      ? `Noted, ${safeName}. I've compiled a clean brief for engineering—just confirm below and I'll transmit it straight to the admin deck.`
      : `Select Incident or Idea below and give me the specifics, ${safeName}.`;

    scheduleAssistantReply(() => ({
      text: intro,
      reportCard: {
        category,
        title: trimmed ? buildAutoTitle(trimmed) : '',
        description: trimmed,
        state: 'editing',
      },
    }));
  }

  function handleQuickHelpMenu() {
    scheduleAssistantReply(() => ({
      text: `Which subsystem can I clarify for you, ${safeName}?`,
      subChips: HELP_SUB_CHIPS,
    }));
  }

  function handleSubChipClick(chip: HelpSubChip) {
    setMessages((prev) => [...prev, { id: makeId(), role: 'user', text: chip.label }]);
    scheduleAssistantReply((turnIdx) => buildIntentResponse(chip.intent, turnIdx));
  }

  function promptNextWizardField(draft: RideDraft, introPrefix?: string) {
    const prefix = introPrefix ? `${introPrefix} ` : '';

    if (!draft.origin) {
      setWizardField('origin');
      scheduleAssistantReply(() => ({
        text: `${prefix}Where should I set your pickup point (Origin)?`,
        wizardPrompt: {
          field: 'origin',
          options: QUICK_LOC_CHIPS,
        },
      }));
      return;
    }

    if (!draft.destination || draft.destination.toLowerCase() === draft.origin.toLowerCase()) {
      setWizardField('destination');
      scheduleAssistantReply(() => ({
        text: `${prefix}Where are we heading from ${draft.origin}?`,
        wizardPrompt: {
          field: 'destination',
          options: QUICK_LOC_CHIPS.filter((c) => c.value !== draft.origin),
        },
      }));
      return;
    }

    if (!draft.date) {
      setWizardField('date');
      scheduleAssistantReply(() => ({
        text: `${prefix}Which date (IST) are you departing? Type a date like "tomorrow" or "3 Jan", or pick one below:`,
        wizardPrompt: {
          field: 'date',
          options: [
            { label: `Today (${formatYmdToDmy(getTodayIstDateString())})`, value: getTodayIstDateString() },
            { label: `Tomorrow (${formatYmdToDmy(getTomorrowIstDateString())})`, value: getTomorrowIstDateString() },
          ],
        },
      }));
      return;
    }

    if (!draft.time) {
      setWizardField('time');
      scheduleAssistantReply(() => ({
        text: `${prefix}What target departure time (12-hr AM/PM)?`,
        wizardPrompt: {
          field: 'time',
          options: QUICK_TIME_CHIPS,
        },
      }));
      return;
    }

    if (!draft.coTravelers) {
      setWizardField('coTravelers');
      scheduleAssistantReply(() => ({
        text: `${prefix}How many co-travelers (1–8) do you want to split this cab with?`,
        wizardPrompt: {
          field: 'coTravelers',
          options: QUICK_SEAT_CHIPS,
        },
      }));
      return;
    }

    setWizardField(null);
    void runPreDispatchCheck(draft, prefix);
  }

  async function runPreDispatchCheck(draft: RideDraft, prefix = '') {
    let departureIso: string;
    try {
      departureIso = istDateTimeToIso(draft.date, draft.time);
    } catch {
      const reset = { ...draft, time: '' };
      setRideDraft(reset);
      promptNextWizardField(reset, 'That time looked off.');
      return;
    }

    const targetMs = Date.parse(departureIso);
    if (targetMs <= Date.now() - 5 * 60 * 1000) {
      const reset = { ...draft, time: '' };
      setRideDraft(reset);
      promptNextWizardField(
        reset,
        `${format24hTo12h(draft.time)} on ${formatYmdToDmy(draft.date)} has already passed.`
      );
      return;
    }

    const windowMs = 2 * 60 * 60 * 1000;
    const minTimeIso = new Date(targetMs - windowMs).toISOString();
    const maxTimeIso = new Date(targetMs + windowMs).toISOString();

    const [existingOwnRes, matchSearchRes] = await Promise.all([
      supabase
        .from('rides')
        .select('id, origin, destination, departure_time, status')
        .eq('user_id', userId)
        .eq('status', 'open'),
      supabase.rpc('search_rides', {
        p_origin: draft.origin,
        p_destination: draft.destination,
        p_min_time: minTimeIso,
        p_max_time: maxTimeIso,
        p_gender_pref: 'All',
        p_year_filter: 'all',
        p_sort_mode: 'same_year',
        p_limit: 10,
        p_offset: 0,
      }),
    ]);

    const hasDuplicate = (existingOwnRes.data ?? []).some(
      (r) =>
        r.origin.trim().toLowerCase() === draft.origin.toLowerCase() &&
        r.destination.trim().toLowerCase() === draft.destination.toLowerCase() &&
        getIstDateKey(r.departure_time) === draft.date
    );

    if (hasDuplicate) {
      scheduleAssistantReply(() => ({
        text: `Hold on, ${safeName}—you already have an active ride on ${draft.origin} -> ${draft.destination} for ${formatYmdToDmy(draft.date)}.`,
        showMyRidesButton: true,
      }));
      return;
    }

    const matches = (matchSearchRes.data ?? []).filter((r) => {
      if (r.user_id === userId) return false;
      if (r.origin.trim().toLowerCase() !== draft.origin.toLowerCase()) return false;
      if (r.destination.trim().toLowerCase() !== draft.destination.toLowerCase()) return false;
      if (getIstDateKey(r.departure_time) !== draft.date) return false;
      if (Math.abs(Date.parse(r.departure_time) - targetMs) > windowMs) return false;

      const eligibleForMe =
        r.gender_pref === 'Any' ||
        (r.gender_pref === 'Female Only' && userGender === 'female') ||
        (r.gender_pref === 'Male Only' && userGender === 'male');
      if (!eligibleForMe) return false;
      if (draft.genderPref !== 'Any' && r.gender_pref !== draft.genderPref) return false;
      return true;
    });

    if (matches.length > 0) {
      scheduleAssistantReply(() => ({
        text: `Heads up, ${safeName}—I've spotted ${matches.length} existing open cab${matches.length === 1 ? '' : 's'} on that corridor. Want to inspect it or deploy yours anyway?`,
        matchAlert: {
          draft,
          matches: matches.slice(0, 3),
          resolved: false,
        },
      }));
      return;
    }

    showDispatchCard(draft, prefix);
  }

  function showDispatchCard(draft: RideDraft, prefix = '') {
    scheduleAssistantReply(() => ({
      text: `${prefix}Tactical brief compiled, ${safeName}. Confirm launch when ready:`.trim(),
      dispatchCard: {
        draft,
        state: 'ready',
      },
    }));
  }

  function updateDispatchCard(msgId: string, updater: (prev: DispatchCardData) => DispatchCardData) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.dispatchCard ? { ...m, dispatchCard: updater(m.dispatchCard) } : m
      )
    );
  }

  async function executeDeployRide(msgId: string, card: DispatchCardData) {
    const { draft } = card;
    if (!draft.origin || !draft.destination || !draft.date || !draft.time || !draft.coTravelers) {
      updateDispatchCard(msgId, (c) => ({ ...c, error: 'Missing required ride parameters.' }));
      return;
    }

    updateDispatchCard(msgId, (c) => ({ ...c, state: 'deploying', error: undefined }));

    try {
      const departureIso = istDateTimeToIso(draft.date, draft.time);
      const { error } = await supabase.rpc('create_ride', {
        p_display_name: displayName,
        p_origin: draft.origin,
        p_destination: draft.destination,
        p_departure_time: departureIso,
        p_flexibility_mins: Math.min(360, Math.max(15, draft.flexibilityMins)),
        p_seats_available: Math.min(8, Math.max(1, draft.coTravelers)),
        p_gender_pref: draft.genderPref,
        p_notes: draft.notes,
      });

      if (error) {
        updateDispatchCard(msgId, (c) => ({
          ...c,
          state: 'ready',
          error: error.message || 'Could not deploy ride.',
        }));
        return;
      }

      updateDispatchCard(msgId, (c) => ({ ...c, state: 'deployed', error: undefined }));
      setRideDraft(EMPTY_DRAFT);
      setWizardField(null);

      onRideDeployed('Ride deployed! All open campus rides refreshed.');

      scheduleAssistantReply(() => ({
        text: `Ride deployed, ${safeName}. Your ${draft.destination} dispatch is now live on the BPHC network—I'll notify you the moment a co-traveler requests in.`,
        showMyRidesButton: true,
      }));
    } catch (err) {
      updateDispatchCard(msgId, (c) => ({
        ...c,
        state: 'ready',
        error: err instanceof Error ? err.message : 'Unexpected deployment error.',
      }));
    }
  }

  function startPostRideFlow(initialUtterance = '') {
    const parsed = initialUtterance
      ? parseRideUtterance(initialUtterance, userGender)
      : {};

    const nextDraft: RideDraft = {
      origin: parsed.origin ?? '',
      destination: parsed.destination ?? '',
      date: parsed.date ?? '',
      time: parsed.time ?? '',
      flexibilityMins: parsed.flexibilityMins ?? 60,
      coTravelers: parsed.coTravelers ?? null,
      genderPref: parsed.genderPref ?? 'Any',
      notes: parsed.notes ?? '',
    };

    setRideDraft(nextDraft);

    const capturedParts: string[] = [];
    if (nextDraft.origin && nextDraft.destination) {
      capturedParts.push(`${nextDraft.origin} -> ${nextDraft.destination}`);
    } else if (nextDraft.destination) {
      capturedParts.push(nextDraft.destination);
    } else if (nextDraft.origin) {
      capturedParts.push(`from ${nextDraft.origin}`);
    }
    if (nextDraft.date) capturedParts.push(formatYmdToDmy(nextDraft.date));
    if (nextDraft.time) capturedParts.push(format24hTo12h(nextDraft.time));
    if (nextDraft.coTravelers) capturedParts.push(`${nextDraft.coTravelers} co-travelers`);

    const notesPrefix = [
      parsed.dateError,
      parsed.coTravelersNote,
      parsed.genderNote,
      capturedParts.length > 0 ? `Locked in — ${capturedParts.join(' • ')}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    promptNextWizardField(nextDraft, notesPrefix);
  }

  function applyWizardAnswer(field: WizardField, rawValue: string, displayLabel?: string) {
    const clean = rawValue.trim();
    if (!clean) return;

    setMessages((prev) => [
      ...prev,
      { id: makeId(), role: 'user', text: displayLabel ?? clean },
    ]);

    if (/^(cancel|abort|stop|nevermind|exit)$/i.test(clean)) {
      setWizardField(null);
      setRideDraft(EMPTY_DRAFT);
      scheduleAssistantReply(() => ({
        text: `Mission aborted, ${safeName}. Let me know whenever you want to deploy a ride.`,
      }));
      return;
    }

    const updated = { ...rideDraft };

    if (field === 'origin') {
      const matched = matchSingleLocation(clean) ?? clean.slice(0, 60);
      if (matched.length < 2) {
        promptNextWizardField(updated, 'Please provide a valid pickup location (2+ chars).');
        return;
      }
      updated.origin = matched;
      setRideDraft(updated);
      promptNextWizardField(updated);
      return;
    }

    if (field === 'destination') {
      const matched = matchSingleLocation(clean) ?? clean.slice(0, 60);
      if (matched.length < 2 || matched.toLowerCase() === updated.origin.toLowerCase()) {
        promptNextWizardField(updated, 'Destination must be different from your pickup point.');
        return;
      }
      updated.destination = matched;
      setRideDraft(updated);
      promptNextWizardField(updated);
      return;
    }

    if (field === 'date') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        updated.date = clean;
        setRideDraft(updated);
        promptNextWizardField(updated);
        return;
      }
      const parsedDate = parseIstDateFromText(clean);
      if (parsedDate.error || !parsedDate.date) {
        promptNextWizardField(
          updated,
          parsedDate.error || 'I could not read that date—try "today", "tomorrow", or DD/MM/YYYY.'
        );
        return;
      }
      updated.date = parsedDate.date;
      setRideDraft(updated);
      promptNextWizardField(updated);
      return;
    }

    if (field === 'time') {
      if (/^\d{2}:\d{2}$/.test(clean)) {
        updated.time = clean;
        setRideDraft(updated);
        promptNextWizardField(updated);
        return;
      }
      const parsedTime = parseTimeFromText(clean);
      if (!parsedTime) {
        promptNextWizardField(
          updated,
          'Please include AM or PM (e.g., "5:30 PM" or "6:00 AM").'
        );
        return;
      }
      updated.time = parsedTime;
      setRideDraft(updated);
      promptNextWizardField(updated);
      return;
    }

    if (field === 'coTravelers') {
      const parsed = parseCoTravelersFromText(clean);
      if (!parsed.count) {
        promptNextWizardField(updated, 'Please enter a number between 1 and 8 co-travelers.');
        return;
      }
      updated.coTravelers = parsed.count;
      setRideDraft(updated);
      promptNextWizardField(updated, parsed.note);
      return;
    }

    if (field === 'flexibility') {
      const mins = /^\d+$/.test(clean)
        ? Math.min(360, Math.max(15, Number(clean)))
        : parseFlexibilityFromText(clean);
      if (!mins) {
        setWizardField('flexibility');
        scheduleAssistantReply(() => ({
          text: 'Please specify a window between 15 minutes and 6 hours (e.g., "30 min", "2 hr").',
          wizardPrompt: { field: 'flexibility', options: QUICK_FLEX_CHIPS },
        }));
        return;
      }
      updated.flexibilityMins = mins;
      setRideDraft(updated);
      setWizardField(null);
      showDispatchCard(updated);
    }
  }

  function updateReportCard(msgId: string, updater: (prev: DraftReportData) => DraftReportData) {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.reportCard ? { ...m, reportCard: updater(m.reportCard) } : m
      )
    );
  }

  async function submitReportCard(msgId: string, card: DraftReportData) {
    const cleanTitle = card.title.trim();
    const cleanDesc = card.description.trim();
    const combined =
      cleanTitle && cleanDesc && cleanTitle.toLowerCase() !== cleanDesc.toLowerCase()
        ? `${cleanTitle}: ${cleanDesc}`
        : cleanDesc || cleanTitle;

    if (combined.length < 3) {
      updateReportCard(msgId, (c) => ({
        ...c,
        error: 'Please enter at least 3 characters before transmitting.',
      }));
      return;
    }

    updateReportCard(msgId, (c) => ({ ...c, state: 'submitting', error: undefined }));
    const truncatedMessage = combined.slice(0, 1000);
    const screen = currentScreen.slice(0, 120);

    const { error: insertError } =
      card.category === 'bug'
        ? await supabase.from('bug_reports').insert({
            user_id: userId,
            message: truncatedMessage,
            current_screen: screen,
            device_info: getDeviceSummary().slice(0, 200),
          })
        : await supabase.from('feature_suggestions').insert({
            user_id: userId,
            message: truncatedMessage,
            current_screen: screen,
          });

    if (insertError) {
      updateReportCard(msgId, (c) => ({
        ...c,
        state: 'editing',
        error: insertError.message || 'Transmission failed. Please try again.',
      }));
      return;
    }

    updateReportCard(msgId, (c) => ({ ...c, state: 'submitted', error: undefined }));
    onReportSubmitted(
      card.category === 'bug' ? 'Incident logged to engineering.' : 'Suggestion transmitted.'
    );
  }

  function handleSendMessage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || thinking) return;

    setInputText('');

    if (wizardField) {
      applyWizardAnswer(wizardField, trimmed);
      return;
    }

    setMessages((prev) => [...prev, { id: makeId(), role: 'user', text: trimmed }]);

    const { intent } = classifyMessage(trimmed);

    if (intent === 'post_ride') {
      startPostRideFlow(trimmed);
      return;
    }

    if (intent === 'summarize_activity') {
      void runLiveSummaryOrCoach('summary');
      return;
    }

    if (intent === 'navigation_help') {
      void runLiveSummaryOrCoach('coach');
      return;
    }

    if (intent === 'check_ride_status') {
      void runLiveRideStatusCheck();
      return;
    }

    if (intent === 'report_bug') {
      openReportCard('bug', trimmed);
      return;
    }

    if (intent === 'submit_suggestion') {
      openReportCard('suggestion', trimmed);
      return;
    }

    if (intent === 'fallback') {
      scheduleAssistantReply(() => ({
        text: `I didn't quite catch that transmission, ${safeName}. Ask me to summarize your updates, guide your next step, deploy a ride, or pick a quick command below.`,
        showQuickActions: true,
      }));
      return;
    }

    scheduleAssistantReply((turnIdx) => buildIntentResponse(intent, turnIdx));
  }

  if (!isOpen) return null;

  const allowedGenderPrefs = getAllowedGenderPrefs(userGender);

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-[#08100C]/45 dark:bg-black/70 backdrop-blur-[3px] transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Cinematic Stark-Meets-Botanical Drawer */}
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="jarvis-title"
        className="fixed bottom-3 right-3 left-3 sm:left-auto sm:bottom-6 sm:right-6 z-50 mx-auto sm:mx-0 w-auto max-w-[430px] sm:w-[412px] h-[min(80dvh,630px)] flex flex-col overflow-hidden rounded-3xl border border-[#5CE1B8]/30 bg-[#F8F7F4] text-[#2D3430] shadow-[0_24px_64px_-14px_rgba(11,23,19,0.45)] dark:border-[#5CE1B8]/35 dark:bg-[#0B120F] dark:text-[#E8EFEA] dark:shadow-[0_24px_70px_-14px_rgba(0,0,0,0.85)] transition-all duration-200 ease-out"
      >
        {/* Obsidian-Emerald Glass HUD Header */}
        <header className="relative overflow-hidden flex items-center justify-between gap-3 border-b border-[#5CE1B8]/25 bg-gradient-to-r from-[#0B1713] via-[#12261F] to-[#0B1713] px-4 py-3 text-[#ECFDF5]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 left-1.5 h-2.5 w-2.5 border-t border-l border-[#5CE1B8]/50"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 right-1.5 h-2.5 w-2.5 border-t border-r border-[#5CE1B8]/50"
          />

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#5CE1B8]/35 bg-[#0F211A]">
              <MiniArcIcon size={26} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="jarvis-title"
                  className="text-sm font-extrabold tracking-[0.14em] text-[#ECFDF5]"
                >
                  J.A.R.V.I.S.
                </h2>
                <span className="rounded-md border border-[#5CE1B8]/40 bg-[#5CE1B8]/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#A7F3D0]">
                  MK-I
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.08em] text-[#A7F3D0]/85 truncate">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#5CE1B8] animate-pulse" aria-hidden="true" />
                <span className="truncate">SYSTEMS NOMINAL • BPHC TRANSIT CONCIERGE</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close J.A.R.V.I.S."
            className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-white/10 text-[#A7F3D0] transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        </header>

        {/* Quick-Protocol Command Bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[rgba(71,95,78,0.12)] bg-[#F1F5F2]/90 px-3 py-2 dark:border-[#5CE1B8]/15 dark:bg-[#0E1915]">
          <button
            type="button"
            disabled={thinking}
            onClick={() => startPostRideFlow('')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#5CE1B8]/40 bg-[#0F241C] px-2.5 py-1 text-[11px] font-semibold text-[#A7F3D0] shadow-2xs transition hover:border-[#5CE1B8]/70 hover:bg-[#153126] disabled:opacity-50 cursor-pointer"
          >
            <Rocket className="h-3 w-3 text-[#5CE1B8]" aria-hidden="true" />
            Deploy a Ride
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={() => void runLiveSummaryOrCoach('summary')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <FileText className="h-3 w-3 text-[#46604E] dark:text-[#5CE1B8]" aria-hidden="true" />
            Summarize Brief
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={() => void runLiveSummaryOrCoach('coach')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <Compass className="h-3 w-3 text-[#46604E] dark:text-[#5CE1B8]" aria-hidden="true" />
            Next Step Guide
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={handleQuickHelpMenu}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <HelpCircle className="h-3 w-3 text-[#46604E] dark:text-[#5CE1B8]" aria-hidden="true" />
            System Help
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={() => openReportCard('bug', '')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <Bug className="h-3 w-3 text-[#B8544E] dark:text-[#E08983]" aria-hidden="true" />
            Log Incident / Idea
          </button>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed ${
                    isUser
                      ? 'bg-[#46604E] text-white shadow-2xs dark:bg-[#1E4434] dark:text-[#ECFDF5] dark:border dark:border-[#5CE1B8]/25'
                      : 'border border-[rgba(71,95,78,0.14)] border-l-2 border-l-[#46604E] bg-[#F1F5F2] text-[#2D3430] dark:border-[#5CE1B8]/18 dark:border-l-[#5CE1B8]/70 dark:bg-[#16241E]/85 dark:text-[#E8EFEA]'
                  }`}
                >
                  {msg.isThinking ? (
                    <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-[#46604E] dark:text-[#A7F3D0]">
                      <MiniArcIcon size={16} />
                      <span>{msg.text}</span>
                    </div>
                  ) : (
                    <p>{msg.text}</p>
                  )}

                  {msg.bullets && msg.bullets.length > 0 && (
                    <ul className="mt-2 space-y-1.5 text-xs text-[#45514A] dark:text-[#C8D6CD]">
                      {msg.bullets.map((line) => (
                        <li key={line} className="leading-snug">
                          {line}
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Unread Live Briefing Cards */}
                  {msg.briefingItems && msg.briefingItems.length > 0 && (
                    <div className="mt-2.5 space-y-2">
                      {msg.briefingItems.map((item) => (
                        <div
                          key={item.key}
                          className="rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] p-2.5 text-xs dark:border-[#5CE1B8]/22 dark:bg-[#0E1915] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-bold text-[#2D3430] dark:text-[#ECFDF5] leading-snug">
                              {item.kind === 'request_created'
                                ? `${item.partnerName}${item.partnerYearLabel ? ` (${item.partnerYearLabel})` : ''} requested to join`
                                : item.kind === 'request_accepted'
                                  ? `${item.partnerName} accepted your request`
                                  : `Message from ${item.partnerName}`}
                            </p>
                            <span className="shrink-0 text-[10px] text-[#5E6B63] dark:text-[#9BB0A3]">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>

                          <p className="text-[11px] font-medium text-[#3A5442] dark:text-[#A7F3D0]">
                            {item.origin} → {item.destination}
                          </p>

                          {item.kind === 'chat_message' && (
                            <p className="rounded-lg bg-[#EFF4F0] px-2.5 py-1.5 text-[11px] italic text-[#2D3430] dark:bg-[#162720] dark:text-[#E8EFEA]">
                              &ldquo;{item.body}&rdquo;
                            </p>
                          )}

                          {item.kind === 'request_created' && item.introNote && (
                            <p className="rounded-lg bg-[#EFF4F0] px-2.5 py-1.5 text-[11px] italic text-[#2D3430] dark:bg-[#162720] dark:text-[#E8EFEA]">
                              &ldquo;{item.introNote}&rdquo;
                            </p>
                          )}

                          {item.actionResult ? (
                            <p
                              className={`text-[11px] font-semibold ${
                                item.actionResult === 'accepted'
                                  ? 'text-[#3A5442] dark:text-[#5CE1B8]'
                                  : 'text-[#B8544E] dark:text-[#E08983]'
                              }`}
                            >
                              {item.actionResult === 'accepted' ? 'Accepted!' : 'Declined.'}
                            </p>
                          ) : item.kind === 'request_created' &&
                            item.requestId &&
                            item.requestStatus === 'pending' ? (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              <button
                                type="button"
                                disabled={item.actionBusy}
                                onClick={() => void handleAcceptFromJarvis(msg.id, item)}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3A5141] disabled:opacity-50 dark:bg-[#1E4434] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                              >
                                {item.actionBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                )}
                                Accept &amp; Open Chat
                              </button>
                              <button
                                type="button"
                                disabled={item.actionBusy}
                                onClick={() => void handleDeclineFromJarvis(msg.id, item)}
                                className="inline-flex items-center gap-1 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-2.5 py-1.5 text-[11px] font-semibold text-[#B8544E] disabled:opacity-50 dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] cursor-pointer"
                              >
                                Decline
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenChatFromItem(item)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3A5141] dark:bg-[#1E4434] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                            >
                              <MessageCircle className="h-3 w-3" aria-hidden="true" />
                              Open Chat
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Executive Summary Card */}
                  {msg.summaryData && (
                    <div className="mt-2.5 space-y-2">
                      {msg.summaryData.posted.map((ride) => (
                        <div
                          key={ride.id}
                          className="rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] p-2.5 text-xs dark:border-[#5CE1B8]/20 dark:bg-[#0E1915]"
                        >
                          <p className="font-semibold text-[#2D3430] dark:text-[#E8EFEA]">
                            {ride.origin} → {ride.destination}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#5E6B63] dark:text-[#9BB0A3]">
                            {formatIstDateTime(ride.departureTime)} • {ride.pendingCount} pending •{' '}
                            {ride.acceptedCount} accepted
                          </p>
                        </div>
                      ))}

                      {msg.summaryData.pendingIncomingItems.map((req) => (
                        <div
                          key={req.key}
                          className="rounded-xl border border-[#5CE1B8]/30 bg-[#F8F7F4] p-2.5 text-xs dark:bg-[#0E1915] space-y-1.5"
                        >
                          <p className="font-semibold text-[#2D3430] dark:text-[#ECFDF5]">
                            Action needed: {req.partnerName} wants to join
                          </p>
                          <p className="text-[11px] text-[#5E6B63] dark:text-[#9BB0A3]">{req.body}</p>
                          {!req.actionResult ? (
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={req.actionBusy}
                                onClick={() => void handleAcceptFromJarvis(msg.id, req)}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:text-[#ECFDF5] cursor-pointer"
                              >
                                <Check className="h-3 w-3" />
                                Accept &amp; Open Chat
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ))}

                      {msg.summaryData.recentChats.map((chat) => (
                        <div
                          key={chat.id}
                          className="rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] p-2.5 text-xs dark:border-[#5CE1B8]/20 dark:bg-[#0E1915] space-y-1.5"
                        >
                          <p className="font-semibold text-[#2D3430] dark:text-[#ECFDF5]">
                            {chat.senderName}: &ldquo;{chat.message}&rdquo;
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenChatFromItem({
                                requestId: chat.requestId,
                                rideId: chat.rideId,
                                partnerName: chat.senderName,
                                partnerYearLabel: chat.partnerYearLabel,
                                origin: chat.origin,
                                destination: chat.destination,
                                departureTimeIso: chat.departureTimeIso,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:text-[#ECFDF5] cursor-pointer"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Reply in Chat
                          </button>
                        </div>
                      ))}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.summaryData.firstAcceptedChatTarget && (
                          <button
                            type="button"
                            onClick={() => {
                              const t = msg.summaryData!.firstAcceptedChatTarget!;
                              markChatAsRead(t.requestId);
                              onClose();
                              onOpenChat(t);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-2.5 py-1.5 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:text-[#ECFDF5] cursor-pointer"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Open Chat
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToMyRides();
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1.5 text-[11px] font-semibold text-[#2D3430] dark:border-[#5CE1B8]/25 dark:bg-[#0E1915] dark:text-[#ECFDF5] cursor-pointer"
                        >
                          Open My Rides
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Navigation Coach Buttons */}
                  {msg.coachActions && msg.coachActions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {msg.coachActions.includes('open_chat') && msg.coachChatTarget && (
                        <button
                          type="button"
                          onClick={() => {
                            markChatAsRead(msg.coachChatTarget!.requestId);
                            onClose();
                            onOpenChat(msg.coachChatTarget!);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                        >
                          <MessageCircle className="h-3 w-3" />
                          Open Chat
                        </button>
                      )}
                      {msg.coachActions.includes('find') && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToFindRides();
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:text-[#ECFDF5] cursor-pointer"
                        >
                          <Search className="h-3 w-3" />
                          Go to Find a Ride
                        </button>
                      )}
                      {msg.coachActions.includes('deploy') && (
                        <button
                          type="button"
                          onClick={() => startPostRideFlow('')}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#5CE1B8]/40 bg-[#0F241C] px-3 py-1.5 text-[11px] font-semibold text-[#A7F3D0] cursor-pointer"
                        >
                          <Rocket className="h-3 w-3 text-[#5CE1B8]" />
                          Deploy a Ride
                        </button>
                      )}
                      {msg.coachActions.includes('my_rides') && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToMyRides();
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-3 py-1.5 text-[11px] font-semibold text-[#2D3430] dark:border-[#5CE1B8]/25 dark:bg-[#0E1915] dark:text-[#ECFDF5] cursor-pointer"
                        >
                          Open My Rides
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {msg.subChips && msg.subChips.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {msg.subChips.map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => handleSubChipClick(chip)}
                          className="rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#3A5442] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#0E1915] dark:text-[#A7F3D0] dark:hover:bg-[#182B23] cursor-pointer"
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {msg.wizardPrompt && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {msg.wizardPrompt.options.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            applyWizardAnswer(msg.wizardPrompt!.field, opt.value, opt.label)
                          }
                          className="rounded-xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#3A5442] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/30 dark:bg-[#0E1915] dark:text-[#A7F3D0] dark:hover:bg-[#182B23] cursor-pointer"
                        >
                          {opt.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => applyWizardAnswer(msg.wizardPrompt!.field, 'cancel', 'Cancel')}
                        className="rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-2.5 py-1 text-[11px] font-semibold text-[#B8544E] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {msg.showQuickActions && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => startPostRideFlow('')}
                        className="rounded-xl bg-[#0F241C] border border-[#5CE1B8]/35 px-2.5 py-1.5 text-[11px] font-semibold text-[#A7F3D0] cursor-pointer"
                      >
                        Deploy a Ride
                      </button>
                      <button
                        type="button"
                        onClick={() => void runLiveSummaryOrCoach('summary')}
                        className="rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1.5 text-[11px] font-semibold text-[#2D3430] dark:border-[#5CE1B8]/25 dark:bg-[#0E1915] dark:text-[#E8EFEA] cursor-pointer"
                      >
                        Summarize Brief
                      </button>
                      <button
                        type="button"
                        onClick={() => void runLiveSummaryOrCoach('coach')}
                        className="rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2.5 py-1.5 text-[11px] font-semibold text-[#2D3430] dark:border-[#5CE1B8]/25 dark:bg-[#0E1915] dark:text-[#E8EFEA] cursor-pointer"
                      >
                        Next Step Guide
                      </button>
                    </div>
                  )}

                  {msg.statusLoading && (
                    <div className="mt-2 inline-flex items-center gap-2 text-xs text-[#5E6B63] dark:text-[#A7F3D0]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Querying live campus dispatches...</span>
                    </div>
                  )}

                  {msg.statusData && (
                    <div className="mt-2.5 space-y-2.5">
                      {msg.statusData.error && (
                        <p className="text-xs text-[#B8544E] dark:text-[#E08983]">
                          {msg.statusData.error}
                        </p>
                      )}

                      {msg.statusData.posted.map((ride) => (
                        <div
                          key={ride.id}
                          className="rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] p-2.5 text-xs dark:border-[#5CE1B8]/20 dark:bg-[#0E1915]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[#2D3430] dark:text-[#E8EFEA] leading-snug">
                              {ride.origin} → {ride.destination}
                            </p>
                            <span className="shrink-0 rounded-full bg-[#E1ECE4] px-2 py-0.5 text-[10px] font-semibold text-[#3A5442] dark:bg-[#1A3329] dark:text-[#A7F3D0]">
                              Posted ({ride.status})
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#5E6B63] dark:text-[#9BB0A3]">
                            {formatIstDateTime(ride.departureTime)}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                            <span className="rounded-md bg-[#EFF4F0] px-2 py-0.5 font-medium text-[#3A5442] dark:bg-[#162720] dark:text-[#A7F3D0]">
                              {ride.pendingCount} pending
                            </span>
                            <span className="rounded-md bg-[#EFF4F0] px-2 py-0.5 font-medium text-[#3A5442] dark:bg-[#162720] dark:text-[#A7F3D0]">
                              {ride.acceptedCount} accepted
                            </span>
                          </div>
                        </div>
                      ))}

                      {msg.statusData.outgoing.map((req) => (
                        <div
                          key={req.id}
                          className="rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] p-2.5 text-xs dark:border-[#5CE1B8]/20 dark:bg-[#0E1915]"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[#2D3430] dark:text-[#E8EFEA] leading-snug">
                              {req.origin} → {req.destination}
                            </p>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                req.status === 'accepted'
                                  ? 'bg-[#E1ECE4] text-[#3A5442] dark:bg-[#1A3329] dark:text-[#A7F3D0]'
                                  : req.status === 'declined'
                                    ? 'bg-[#F9EBE9] text-[#B8544E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983]'
                                    : 'bg-[#EFF4F0] text-[#5E6B63] dark:bg-[#222926] dark:text-[#C8D6CD]'
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#5E6B63] dark:text-[#9BB0A3]">
                            With {req.posterName} • {formatIstDateTime(req.departureTime)}
                          </p>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigateToMyRides();
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#46604E] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#3A5141] dark:bg-[#1B4232] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                      >
                        Open My Rides
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {msg.matchAlert && (
                    <div className="mt-2.5 rounded-2xl border border-[#D97706]/35 bg-[#FEF3C7]/60 p-3 text-xs dark:border-[#F59E0B]/35 dark:bg-[#2A2212]/70 space-y-2">
                      {msg.matchAlert.matches.map((match) => (
                        <div
                          key={match.id}
                          className="rounded-xl border border-[#D97706]/25 bg-white/85 p-2 dark:border-[#F59E0B]/25 dark:bg-[#18150C]"
                        >
                          <p className="font-semibold text-[#2D3430] dark:text-[#FEF3C7]">
                            {match.display_name} ({match.poster_year_label})
                          </p>
                          <p className="text-[11px] text-[#5E6B63] dark:text-[#E5D3A8]">
                            {formatIstDateTime(match.departure_time)} • {match.seats_available} seat(s)
                          </p>
                        </div>
                      ))}

                      {!msg.matchAlert.resolved && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigateToFindRides();
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#92400E]/30 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#78350F] dark:border-[#F59E0B]/35 dark:bg-[#1C170D] dark:text-[#FDE68A] cursor-pointer"
                          >
                            <Search className="h-3 w-3" aria-hidden="true" />
                            Inspect on Find a Ride
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const draftSnapshot = msg.matchAlert!.draft;
                              setMessages((prev) =>
                                prev.map((m) =>
                                  m.id === msg.id && m.matchAlert
                                    ? { ...m, matchAlert: { ...m.matchAlert, resolved: true } }
                                    : m
                                )
                              );
                              showDispatchCard(draftSnapshot);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-2.5 py-1.5 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:text-[#ECFDF5] cursor-pointer"
                          >
                            Deploy Anyway
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {msg.dispatchCard && (
                    <div className="mt-2.5 rounded-2xl border border-[#5CE1B8]/35 bg-[#F8F7F4] p-3 text-xs shadow-sm dark:border-[#5CE1B8]/35 dark:bg-[#0D1814] space-y-2.5">
                      <div className="flex items-center justify-between gap-2 border-b border-[rgba(71,95,78,0.12)] pb-2 dark:border-[#5CE1B8]/18">
                        <span className="inline-flex items-center gap-1.5 font-bold tracking-wider uppercase text-[10px] text-[#3A5442] dark:text-[#5CE1B8]">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Ride Dispatch Brief
                        </span>
                        <span className="rounded-full bg-[#E1ECE4] px-2 py-0.5 text-[10px] font-semibold text-[#3A5442] dark:bg-[#183026] dark:text-[#A7F3D0]">
                          {msg.dispatchCard.state === 'deployed'
                            ? 'Live'
                            : msg.dispatchCard.state === 'aborted'
                              ? 'Aborted'
                              : 'Ready'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-bold text-[#2D3430] dark:text-[#ECFDF5] leading-snug">
                          {msg.dispatchCard.draft.origin} → {msg.dispatchCard.draft.destination}
                        </p>
                        <div className="flex flex-wrap gap-2 text-[11px] text-[#5E6B63] dark:text-[#A7F3D0]/85">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" aria-hidden="true" />
                            {formatYmdToDmy(msg.dispatchCard.draft.date)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {format24hTo12h(msg.dispatchCard.draft.time)} IST
                          </span>
                          <span>• {formatFlexibilityBadge(msg.dispatchCard.draft.flexibilityMins)}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#EFF4F0] px-2 py-0.5 font-medium text-[#3A5442] dark:bg-[#162720] dark:text-[#A7F3D0]">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            {msg.dispatchCard.draft.coTravelers} co-traveler
                            {msg.dispatchCard.draft.coTravelers === 1 ? '' : 's'}
                          </span>
                          <span className="rounded-md bg-[#EFF4F0] px-2 py-0.5 font-medium text-[#3A5442] dark:bg-[#162720] dark:text-[#A7F3D0]">
                            {msg.dispatchCard.draft.genderPref}
                          </span>
                        </div>
                        {msg.dispatchCard.draft.notes && (
                          <p className="text-[11px] italic text-[#5E6B63] dark:text-[#9BB0A3]">
                            Note: {msg.dispatchCard.draft.notes}
                          </p>
                        )}
                      </div>

                      {(msg.dispatchCard.state === 'ready' ||
                        msg.dispatchCard.state === 'modifying') && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {allowedGenderPrefs.map((pref) => {
                            const active = msg.dispatchCard!.draft.genderPref === pref;
                            return (
                              <button
                                key={pref}
                                type="button"
                                onClick={() =>
                                  updateDispatchCard(msg.id, (c) => ({
                                    ...c,
                                    draft: { ...c.draft, genderPref: pref },
                                  }))
                                }
                                className={`rounded-lg px-2 py-1 text-[10px] font-semibold border transition cursor-pointer ${
                                  active
                                    ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] dark:border-[#5CE1B8]/50 dark:bg-[#1A3329] dark:text-[#A7F3D0]'
                                    : 'border-[rgba(71,95,78,0.16)] text-[#5E6B63] dark:border-[#5CE1B8]/20 dark:text-[#9BB0A3]'
                                }`}
                              >
                                {pref}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {msg.dispatchCard.state === 'modifying' && (
                        <div className="flex flex-wrap gap-1.5 border-t border-[rgba(71,95,78,0.12)] pt-2 dark:border-[#5CE1B8]/15">
                          {(
                            [
                              ['Origin', 'origin'],
                              ['Destination', 'destination'],
                              ['Date', 'date'],
                              ['Time', 'time'],
                              ['Window', 'flexibility'],
                              ['Co-travelers', 'coTravelers'],
                            ] as const
                          ).map(([label, fld]) => (
                            <button
                              key={fld}
                              type="button"
                              onClick={() => {
                                const snapshot = msg.dispatchCard!.draft;
                                setRideDraft(snapshot);
                                updateDispatchCard(msg.id, (c) => ({ ...c, state: 'aborted' }));
                                if (fld === 'flexibility') {
                                  setWizardField('flexibility');
                                  scheduleAssistantReply(() => ({
                                    text: 'Select a flexibility window (up to ±6 hr) or type e.g. "90 min":',
                                    wizardPrompt: {
                                      field: 'flexibility',
                                      options: QUICK_FLEX_CHIPS,
                                    },
                                  }));
                                } else {
                                  const cleared = {
                                    ...snapshot,
                                    [fld]: fld === 'coTravelers' ? null : '',
                                  } as RideDraft;
                                  setRideDraft(cleared);
                                  promptNextWizardField(cleared);
                                }
                              }}
                              className="rounded-lg border border-[rgba(71,95,78,0.2)] bg-[#EFF4F0] px-2 py-1 text-[10px] font-semibold text-[#2D3430] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] cursor-pointer"
                            >
                              Edit {label}
                            </button>
                          ))}
                        </div>
                      )}

                      {msg.dispatchCard.error && (
                        <p className="flex items-center gap-1 text-[11px] font-medium text-[#B8544E] dark:text-[#E08983]">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{msg.dispatchCard.error}</span>
                        </p>
                      )}

                      {msg.dispatchCard.state === 'deployed' ? (
                        <div className="flex items-center gap-1.5 font-semibold text-[#3A5442] dark:text-[#5CE1B8]">
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Published to BPHC Cab Pool!</span>
                        </div>
                      ) : msg.dispatchCard.state === 'aborted' ? (
                        <p className="text-[11px] text-[#5E6B63] dark:text-[#9BB0A3]">
                          Dispatch cancelled.
                        </p>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={msg.dispatchCard.state === 'deploying'}
                              onClick={() =>
                                updateDispatchCard(msg.id, (c) => ({ ...c, state: 'aborted' }))
                              }
                              className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[#B8544E] hover:bg-[#F9EBE9] dark:text-[#E08983] dark:hover:bg-[rgba(200,90,83,0.14)] cursor-pointer"
                            >
                              Abort
                            </button>
                            <button
                              type="button"
                              disabled={msg.dispatchCard.state === 'deploying'}
                              onClick={() =>
                                updateDispatchCard(msg.id, (c) => ({
                                  ...c,
                                  state: c.state === 'modifying' ? 'ready' : 'modifying',
                                }))
                              }
                              className="rounded-lg border border-[rgba(71,95,78,0.18)] px-2.5 py-1.5 text-[11px] font-medium text-[#5E6B63] hover:bg-[#EFF4F0] dark:border-[#5CE1B8]/25 dark:text-[#A7F3D0] dark:hover:bg-[#14221C] cursor-pointer"
                            >
                              Modify
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={msg.dispatchCard.state === 'deploying'}
                            onClick={() => void executeDeployRide(msg.id, msg.dispatchCard!)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0F2A20] to-[#1A4334] border border-[#5CE1B8]/45 px-3.5 py-1.5 text-[11px] font-bold text-[#ECFDF5] shadow-[0_0_14px_rgba(92,225,184,0.3)] hover:border-[#5CE1B8]/80 disabled:opacity-55 cursor-pointer"
                          >
                            {msg.dispatchCard.state === 'deploying' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5CE1B8]" />
                            ) : (
                              <Rocket className="h-3.5 w-3.5 text-[#5CE1B8]" aria-hidden="true" />
                            )}
                            Deploy Ride
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {msg.showMyRidesButton && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateToMyRides();
                      }}
                      className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#46604E] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#3A5141] dark:bg-[#1B4232] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                    >
                      View in My Rides
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  {msg.reportCard && (
                    <div className="mt-2.5 rounded-2xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] p-3 text-xs dark:border-[#5CE1B8]/22 dark:bg-[#0D1814] space-y-2.5">
                      {msg.reportCard.state === 'submitted' ? (
                        <div className="flex items-center gap-2 text-[#3A5442] dark:text-[#5CE1B8] font-semibold">
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            {msg.reportCard.category === 'bug'
                              ? 'Incident transmitted to engineering.'
                              : 'Suggestion logged for review.'}
                          </span>
                        </div>
                      ) : msg.reportCard.state === 'cancelled' ? (
                        <p className="text-[#5E6B63] dark:text-[#9BB0A3]">Brief discarded.</p>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={msg.reportCard.state === 'submitting'}
                              onClick={() =>
                                updateReportCard(msg.id, (c) => ({ ...c, category: 'bug' }))
                              }
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                msg.reportCard.category === 'bug'
                                  ? 'border-[#B8544E] bg-[#F9EBE9] text-[#B8544E] dark:border-[#E08983] dark:bg-[rgba(200,90,83,0.18)] dark:text-[#E08983]'
                                  : 'border-[rgba(71,95,78,0.16)] bg-[#EFF4F0] text-[#5E6B63] dark:border-[#5CE1B8]/20 dark:bg-[#14221C] dark:text-[#A5B3AA]'
                              }`}
                            >
                              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                              Bug
                            </button>
                            <button
                              type="button"
                              disabled={msg.reportCard.state === 'submitting'}
                              onClick={() =>
                                updateReportCard(msg.id, (c) => ({ ...c, category: 'suggestion' }))
                              }
                              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                                msg.reportCard.category === 'suggestion'
                                  ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] dark:border-[#5CE1B8]/50 dark:bg-[#1A3329] dark:text-[#A7F3D0]'
                                  : 'border-[rgba(71,95,78,0.16)] bg-[#EFF4F0] text-[#5E6B63] dark:border-[#5CE1B8]/20 dark:bg-[#14221C] dark:text-[#A5B3AA]'
                              }`}
                            >
                              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                              Suggestion
                            </button>
                          </div>

                          <input
                            type="text"
                            maxLength={120}
                            disabled={msg.reportCard.state === 'submitting'}
                            value={msg.reportCard.title}
                            onChange={(e) =>
                              updateReportCard(msg.id, (c) => ({ ...c, title: e.target.value }))
                            }
                            placeholder="Brief headline (optional)"
                            className="w-full rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#EFF4F0] px-2.5 py-1.5 text-xs text-[#2D3430] placeholder:text-[#5E6B63]/70 focus:border-[#46604E] focus:outline-none dark:border-[#5CE1B8]/20 dark:bg-[#101915] dark:text-[#E8EFEA] dark:placeholder:text-[#8EA195]"
                          />

                          <textarea
                            rows={3}
                            maxLength={900}
                            disabled={msg.reportCard.state === 'submitting'}
                            value={msg.reportCard.description}
                            onChange={(e) =>
                              updateReportCard(msg.id, (c) => ({
                                ...c,
                                description: e.target.value,
                              }))
                            }
                            placeholder={
                              msg.reportCard.category === 'bug'
                                ? 'Describe what went wrong...'
                                : 'Share your idea or improvement...'
                            }
                            className="w-full rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#EFF4F0] px-2.5 py-1.5 text-xs text-[#2D3430] placeholder:text-[#5E6B63]/70 focus:border-[#46604E] focus:outline-none dark:border-[#5CE1B8]/20 dark:bg-[#101915] dark:text-[#E8EFEA] dark:placeholder:text-[#8EA195]"
                          />

                          {msg.reportCard.error && (
                            <p className="flex items-center gap-1 text-[11px] font-medium text-[#B8544E] dark:text-[#E08983]">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{msg.reportCard.error}</span>
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <button
                              type="button"
                              disabled={msg.reportCard.state === 'submitting'}
                              onClick={() =>
                                updateReportCard(msg.id, (c) => ({ ...c, state: 'cancelled' }))
                              }
                              className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[#5E6B63] hover:bg-[#EFF4F0] dark:text-[#9BB0A3] dark:hover:bg-[#14221C] cursor-pointer"
                            >
                              Cancel
                            </button>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={msg.reportCard.state === 'submitting'}
                                onClick={() =>
                                  updateReportCard(msg.id, (c) => ({
                                    ...c,
                                    category: c.category === 'bug' ? 'suggestion' : 'bug',
                                  }))
                                }
                                className="rounded-lg border border-[rgba(71,95,78,0.16)] px-2.5 py-1.5 text-[11px] font-medium text-[#5E6B63] hover:bg-[#EFF4F0] dark:border-[#5CE1B8]/20 dark:text-[#A5B3AA] dark:hover:bg-[#14221C] cursor-pointer"
                              >
                                Switch Category
                              </button>
                              <button
                                type="button"
                                disabled={msg.reportCard.state === 'submitting'}
                                onClick={() => void submitReportCard(msg.id, msg.reportCard!)}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#46604E] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#3A5141] disabled:opacity-50 dark:bg-[#1B4232] dark:border dark:border-[#5CE1B8]/35 cursor-pointer"
                              >
                                {msg.reportCard.state === 'submitting' ? (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Bell className="h-3 w-3" aria-hidden="true" />
                                )}
                                Confirm &amp; Submit
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={threadEndRef} />
        </div>

        {/* Input Box */}
        <form
          onSubmit={handleSendMessage}
          className="flex items-center gap-2 border-t border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] px-3 py-2.5 dark:border-[#5CE1B8]/18 dark:bg-[#0E1915]"
        >
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            maxLength={300}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              wizardField
                ? `Enter ${wizardField === 'coTravelers' ? 'co-travelers (1–8)' : wizardField} or type cancel...`
                : 'Ask J.A.R.V.I.S. to summarize, guide, deploy, or check...'
            }
            aria-label="Message J.A.R.V.I.S."
            className="min-w-0 flex-1 rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-3 py-2 text-xs sm:text-sm text-[#2D3430] placeholder:text-[#5E6B63]/70 focus:border-[#46604E] focus:outline-none dark:border-[#5CE1B8]/25 dark:bg-[#101915] dark:text-[#E8EFEA] dark:placeholder:text-[#8EA195] dark:focus:border-[#5CE1B8]"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || thinking}
            aria-label="Transmit message"
            className="h-9.5 w-9.5 shrink-0 inline-flex items-center justify-center rounded-xl bg-[#0F241C] border border-[#5CE1B8]/40 text-[#A7F3D0] shadow-xs transition hover:border-[#5CE1B8]/75 hover:bg-[#16362A] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </section>
    </>
  );
}
