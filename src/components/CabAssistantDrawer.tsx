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
  MapPin,
  MessageCircle,
  Moon,
  RefreshCw,
  Rocket,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { computeQueryNeed, isGarbledOrSpam } from '../assistant/adaptiveRouter';
import { classifyMessage } from '../assistant/classifier';
import {
  matchSingleLocation,
  parseCoTravelersFromText,
  parseFlexibilityDetails,
  parseFlexibilityFromText,
  parseIstDateFromText,
  parseRideUtterance,
  parseTimeFromText,
} from '../assistant/rideParser';
import { useNotifications, type UnreadChatAlert } from '../context/NotificationsContext';
import { usePushAlerts } from '../context/PushAlertsContext';
import { useTheme } from '../context/ThemeContext';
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
  getMaxIstDateString,
  getTodayIstDateString,
  getTomorrowIstDateString,
  istDateTimeToIso,
  isRideExpired,
} from '../lib/time';
import type { Database } from '../types/database';
import { BotanicalDatePicker } from './BotanicalDatePicker';
import { BotanicalTimePicker } from './BotanicalTimePicker';
import { LocationSelect } from './LocationSelect';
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
  limitNotices?: string[];
  openRidesData?: {
    rides: SearchRideRow[];
    postDraftText?: string;
    hasCriteria: boolean;
  };
  themeAction?: {
    target: 'dark' | 'light';
    applied?: boolean;
  };
  notificationAction?: {
    mode: 'enable' | 'resync';
    busy?: boolean;
    done?: 'enabled' | 'blocked' | 'ios' | 'error';
    statusNote?: string;
  };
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

function formatFirstName(raw: string): string {
  const firstToken = raw.trim().split(/\s+/).find(Boolean) ?? '';
  if (!firstToken) return 'there';
  return firstToken.charAt(0).toUpperCase() + firstToken.slice(1).toLowerCase();
}

function formatPersonName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'A BPHC student';
  return trimmed
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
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

interface JarvisEdgeResponse {
  fallback?: boolean;
  reason?: string;
  reply?: string;
  action?:
    | 'none'
    | 'show_rides'
    | 'browse_open_rides'
    | 'set_theme'
    | 'manage_notifications'
    | 'draft_ride'
    | 'draft_report';
  theme?: 'dark' | 'light' | null;
  ride_draft?: {
    origin?: string | null;
    destination?: string | null;
    date_iso?: string | null;
    time_24h?: string | null;
    window_minutes?: number | null;
    seats?: number | null;
    gender_pref?: string | null;
  } | null;
  report_draft?: {
    category?: 'bug' | 'suggestion';
    title?: string;
    description?: string;
  } | null;
}

const PREWARM_COOLDOWN_MS = 4 * 60 * 1000;
let lastJarvisPrewarmMs = 0;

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
  const safeName = formatFirstName(firstName);
  const {
    notifications,
    unreadChatAlerts,
    unreadTotal,
    markChatAsRead,
    markAllJarvisBriefed,
  } = useNotifications();
  const {
    enableAlertsDirectly,
    resyncAlertsDirectly,
    getPushDiagnostics,
    triggerContextualAlertPrompt,
  } = usePushAlerts();
  const { isDark, setThemeMode } = useTheme();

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
  const [calendarPickerOpen, setCalendarPickerOpen] = useState(false);
  const [clockPickerOpen, setClockPickerOpen] = useState(false);
  const [locationPickerField, setLocationPickerField] = useState<'origin' | 'destination' | null>(null);
  const [customSeatsOpen, setCustomSeatsOpen] = useState(false);
  const [customSeatsInput, setCustomSeatsInput] = useState('');

  const briefedKeysRef = useRef<Set<string>>(new Set());
  const isSendingRef = useRef(false);
  const pendingLimitNoticesRef = useRef<string[]>([]);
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
        if (calendarPickerOpen || clockPickerOpen || locationPickerField) {
          setCalendarPickerOpen(false);
          setClockPickerOpen(false);
          setLocationPickerField(null);
          return;
        }
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, calendarPickerOpen, clockPickerOpen, locationPickerField]);

  useEffect(() => {
    if (!isOpen) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  // Silent Edge Function pre-warm on drawer open (max once per 4 minutes)
  useEffect(() => {
    if (!isOpen) return;
    const now = Date.now();
    if (now - lastJarvisPrewarmMs < PREWARM_COOLDOWN_MS) return;
    lastJarvisPrewarmMs = now;
    void supabase.functions.invoke('jarvis-chat', { body: { warmup: true } }).catch(() => {});
  }, [isOpen]);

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
    turnIdx: number,
    rawText = ''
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
              `Alert telemetry and controls sit in the top-right bar, ${safeName}:`,
              `You have full control over push alerts, appearance, and notification history, ${safeName}:`,
              `Here's the rundown on notifications & settings, ${safeName}:`,
            ],
            turnIdx
          ),
          bullets: [
            'Settings gear (top-right): holds Push Notifications toggle, Appearance (Light Sage Mist / Dark Smoked Charcoal), and Install App (when not installed).',
            'Bell icon: review your recent ride & request updates anytime.',
            'When push alerts are active, backup @hyderabad.bits-pilani.ac.in emails are suppressed (unread chat emails also have a 3-hour cooldown).',
          ],
        };
      case 'gender_isolation_help':
        return {
          text: `Female-Only rides are restricted exclusively to verified female student accounts for passenger safety and privacy, ${safeName} (and Male-Only rides are restricted exclusively to verified male accounts).`,
          bullets: [
            'Because your verified profile is ' +
              (userGender === 'female' ? 'Female, you can view and post All Eligible (Any) and Female Only rides.' : 'Male, you can view and post All Eligible (Any) and Male Only rides.'),
            'Gender is locked after profile creation and enforced directly on the server so opposite-gender accounts can never see or request restricted rides.',
          ],
        };
      case 'report_ride_help':
        return {
          text: `To report a suspicious or fake ride, ${safeName}, use the red-flag button directly on the ride card in Find a Ride:`,
          bullets: [
            '1. Open Find a Ride and locate the ride card you want to flag.',
            '2. Tap the red-flag Report button in the top-right corner of the card and optionally add a brief reason.',
            '3. Rides reported by 2 unique verified students are automatically hidden from campus listings (you can also use Log Incident / Idea above for app bugs).',
          ],
          coachActions: ['find'],
        };
      case 'app_features_overview':
        return {
          text: `Here is the complete feature brief for BPHC Cab Pool, ${safeName}:`,
          bullets: [
            'Ride Discovery & Posting: Search or post campus/Hyderabad cab splits (BPHC Main Gate, RGIA Airport, Railway Stations, Malls, Metro/Bus Hubs, or Custom Location) up to 3 months ahead with DD/MM/YYYY dates, a circular 12-hr AM/PM clock, ±15m to ±6h windows, 1–8 co-travelers, Same Year First sorting (auto August batch roll-up), Find -> Post carry-over, Withdraw, Mark as Full, and pull-to-refresh.',
            'Female-Only Isolation: Female students can post and filter strictly for Female Only rides (and male students for Male Only). Gender locks after profile setup and is enforced by database security rules so opposite-gender accounts can never see or join restricted rides.',
            'Privacy & Auto-Expiry: Strict @hyderabad.bits-pilani.ac.in Google Sign-In, zero stored phone numbers, requester email visible only to the poster when requesting, 5 requests/day anti-spam cap, 2-report auto-hide, private approval-only 1-on-1 chat (unreadable even by J.A.R.V.I.S.), and automatic deletion 2 hours after ride expiry.',
            'Instant Push Notifications & Installable App: Real-time push notifications directly on Android, Desktop, and iPhone Home Screen (3-step Safari -> Add to Home Screen setup), plus a Bell notification history center and automatic BITS email fallback.',
            'Dark & Light Mode Themes: Switch anytime between Light (Sage Mist) and Dark (Smoked Charcoal) mode in Settings or using the quick theme button inside J.A.R.V.I.S.',
            'J.A.R.V.I.S. AI Engine: Powered by a 16,420-parameter campus neural intent model (5,647 active weights across 20 intents) — checks your live ride status, deploys rides via chat with interactive calendar/clock/location pickers, toggles themes, guides iPhone/Android alert setup, and logs bug reports or feature ideas straight to the admin inbox.',
          ],
          coachActions: ['find', 'deploy', 'my_rides'],
        };
      case 'find_and_post_help':
        return {
          text: getRotatedLine(
            [
              `Planning a trip is built for speed, ${safeName}—you can even ask me to check open rides or deploy a cab right here:`,
              `Here's how our search and scheduling controls operate, ${safeName}:`,
              `Quick briefing on Find & Post, ${safeName}:`,
            ],
            turnIdx
          ),
          bullets: [
            'Find a Ride: filter by All Eligible / Male Only (or Female Only), sort Same Year First or Soonest, pick DD/MM/YYYY dates and 12-hr AM/PM clock times, and use Find -> Post Carry-Over when 0 rides match.',
            'Post a Ride: ±15m to ±6 hr flexibility, 1–8 co-travelers, max 3 months ahead, and max 3 active open rides.',
            'Locations: BPHC Main Gate, RGIA Airport, Railway Stations, Famous Malls, Bus Stands & Metro, City Spots, or Custom Location.',
            'Pull down from the top (mobile pull-to-refresh) or tap Refresh on Find a Ride and My Rides anytime to sync live listings.',
            'Changed plans? Tap Withdraw on any pending join request (in Find a Ride or My Rides) before the poster accepts or declines.',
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
      case 'privacy_and_expiry_help': {
        const asksContactInfo = /\b(phone|number|whatsapp|contact|mobile|email|mail|gmail)\b/i.test(
          rawText
        );
        return {
          text: asksContactInfo
            ? `I can't share anyone's phone number or email address, ${safeName}. Both stay strictly private—once a ride request is accepted, coordinate directly inside the 1-on-1 in-app chat on My Rides.`
            : getRotatedLine(
                [
                  `Privacy protocols are locked down by default, ${safeName}:`,
                  `Your contact details stay off the public board completely, ${safeName}:`,
                  `Here's how we safeguard student data across campus, ${safeName}:`,
                ],
                turnIdx
              ),
          bullets: [
            'No phone numbers or shared emails: Phone numbers are never collected, and verified @hyderabad.bits-pilani.ac.in emails are used only for login/alerts—never shared with other students.',
            'Private 1-on-1 chats: Ride chats stay strictly between approved co-travelers—even J.A.R.V.I.S. cannot read your private chat messages—and all rides, requests, and chats auto-delete 2 hours after expiry.',
            'Gender-isolated rides: Male Only and Female Only rides are strictly locked to matching verified profiles.',
            'Safety flag: Tap the red-flag Report button on any suspicious ride card — rides reported by 2 unique students auto-hide automatically.',
          ],
        };
      }
      case 'garbled_spam':
        return {
          text: `That transmission came through garbled, ${safeName}. Send a clear request about your rides, alerts, or tap a command above.`,
        };
      case 'small_talk': {
        const lowerRaw = rawText.toLowerCase();
        if (/\b(who are you|what are you|what can you do)\b/.test(lowerRaw)) {
          return {
            text: `I'm J.A.R.V.I.S., your BPHC Cab Pool concierge, ${safeName}. I can check your ride approvals, deploy a cab for you, explain alerts, or log a bug or idea.`,
          };
        }
        return {
          text: getRotatedLine(
            [
              `All systems running at peak efficiency, ${safeName}. Need me to check your rides, deploy a cab, or sort out alerts?`,
              `Running smoothly as ever, ${safeName}. Tell me where you're heading or ask for a quick ride briefing.`,
              `At 100% readiness, ${safeName}. Want to check pending requests, post a cab, or configure notifications?`,
            ],
            turnIdx
          ),
        };
      }
      case 'out_of_scope':
        return {
          text: getRotatedLine(
            [
              `I'm calibrated exclusively for BPHC Cab Pool and Hyderabad campus transit, ${safeName}—I can help you find rides, post a cab, or check your requests.`,
              `Afraid that's outside my campus transit remit, ${safeName}. Say the word if you'd like to deploy a ride, check approvals, or manage alerts.`,
              `My protocols are dedicated strictly to BITS Hyderabad cab sharing, ${safeName}. Want me to check your upcoming rides or post a trip?`,
              `That falls outside BPHC Cab Pool operations, ${safeName}—let me know if you need a ride to RGIA, a station, or campus.`,
            ],
            turnIdx
          ),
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
                    text: `You're matched with ${formatPersonName(targetChat.partnerName)}, ${safeName}! Next step: open the private chat box to coordinate.`,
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

  const fetchLiveRideStatus = useCallback(async (): Promise<{
    posted: PostedRideSummary[];
    outgoing: OutgoingRequestSummary[];
  }> => {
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
        posterName: formatPersonName(req.rides!.display_name),
        status: req.status,
      }));

    return { posted, outgoing };
  }, [userId]);

  const buildStatusHeadline = useCallback(
    (
      posted: PostedRideSummary[],
      outgoing: OutgoingRequestSummary[],
      userQuery = '',
      turnIdx = 0
    ): string => {
      if (posted.length === 0 && outgoing.length === 0) {
        return getRotatedLine(
          [
            `All clear on your board, ${safeName}—no active rides or pending requests right now. Want me to deploy one for you?`,
            `Nothing active at the moment, ${safeName}. Whenever you're ready to travel, just tell me the route.`,
            `Your ride schedule is wide open, ${safeName}—no posted trips or outgoing requests yet.`,
          ],
          turnIdx
        );
      }

      const lower = userQuery.toLowerCase();
      const totalIncomingPending = posted.reduce((acc, r) => acc + r.pendingCount, 0);
      const totalIncomingAccepted = posted.reduce((acc, r) => acc + r.acceptedCount, 0);
      const acceptedOutgoing = outgoing.filter((o) => o.status === 'accepted');
      const pendingOutgoing = outgoing.filter((o) => o.status === 'pending');

      if (/\b(accepted|accept|confirm(?:ed)?|approved|joined|anyone)\b/i.test(lower)) {
        const matchedPosted = posted.find((r) => r.acceptedCount > 0);
        if (matchedPosted) {
          const pendingNote =
            matchedPosted.pendingCount > 0
              ? `and ${matchedPosted.pendingCount} more request${matchedPosted.pendingCount === 1 ? '' : 's'} waiting for review`
              : 'with no pending requests waiting';
          return `Yes, ${safeName} — you have ${matchedPosted.acceptedCount} confirmed co-traveler${matchedPosted.acceptedCount === 1 ? '' : 's'} on your ${matchedPosted.origin} → ${matchedPosted.destination} ride (${formatIstDateTime(matchedPosted.departureTime)}), ${pendingNote}.`;
        }
        if (acceptedOutgoing.length > 0) {
          const first = acceptedOutgoing[0];
          return `Yes, ${safeName} — ${formatFirstName(first.posterName)} accepted your request for ${first.origin} → ${first.destination} (${formatIstDateTime(first.departureTime)}). Open My Rides to chat.`;
        }
        if (totalIncomingPending > 0) {
          return `Not just yet, ${safeName} — nobody is confirmed yet, though you have ${totalIncomingPending} incoming request${totalIncomingPending === 1 ? '' : 's'} waiting for your approval.`;
        }
        if (pendingOutgoing.length > 0) {
          return `Not just yet, ${safeName} — ${pendingOutgoing.length} outgoing request${pendingOutgoing.length === 1 ? ' is' : 's are'} still awaiting the poster's reply.`;
        }
        return `Not just yet, ${safeName} — no one has joined your active ride so far. I'll ping you the moment a request arrives.`;
      }

      if (/\b(pending|waiting|requests?)\b/i.test(lower)) {
        if (totalIncomingPending === 0 && pendingOutgoing.length === 0) {
          return `No pending requests waiting on either side, ${safeName}${totalIncomingAccepted + acceptedOutgoing.length > 0 ? ' — your confirmed matches are ready below.' : '.'}`;
        }
        const parts: string[] = [];
        if (totalIncomingPending > 0) {
          parts.push(
            `${totalIncomingPending} incoming request${totalIncomingPending === 1 ? '' : 's'} needing your decision`
          );
        }
        if (pendingOutgoing.length > 0) {
          parts.push(
            `${pendingOutgoing.length} outgoing request${pendingOutgoing.length === 1 ? '' : 's'} awaiting a reply`
          );
        }
        return `Right now, ${safeName}, you have ${parts.join(' and ')}.`;
      }

      return getRotatedLine(
        [
          `Here's where things stand, ${safeName}: ${posted.length} active ride${posted.length === 1 ? '' : 's'} (${totalIncomingAccepted} confirmed, ${totalIncomingPending} pending) and ${outgoing.length} outgoing request${outgoing.length === 1 ? '' : 's'}.`,
          `Quick check complete, ${safeName} — ${posted.length} posted trip${posted.length === 1 ? '' : 's'} and ${outgoing.length} request${outgoing.length === 1 ? '' : 's'} active right now.`,
          `All caught up, ${safeName}. You currently have ${posted.length} live cab${posted.length === 1 ? '' : 's'} and ${outgoing.length} outgoing request${outgoing.length === 1 ? '' : 's'}.`,
        ],
        turnIdx
      );
    },
    [safeName]
  );

  const runLiveRideStatusCheck = useCallback(
    async (userQuery = '', targetMsgId?: string, overrideHeadline?: string) => {
      const msgId = targetMsgId ?? makeId();
      const turnIdx = replyTurnRef.current;
      replyTurnRef.current += 1;

      if (!targetMsgId) {
        const sweepLine = getRotatedLine(
          [
            `Checking your active rides, ${safeName}...`,
            `Scanning your current bookings and requests, ${safeName}...`,
            `Pulling your latest cab updates, ${safeName}...`,
          ],
          turnIdx
        );
        setMessages((prev) => [
          ...prev,
          { id: msgId, role: 'assistant', text: sweepLine, statusLoading: true },
        ]);
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: overrideHeadline ?? `Checking your active rides, ${safeName}...`,
                  isThinking: false,
                  statusLoading: true,
                }
              : m
          )
        );
      }

      try {
        const { posted, outgoing } = await fetchLiveRideStatus();
        const summaryText =
          overrideHeadline ?? buildStatusHeadline(posted, outgoing, userQuery, turnIdx);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: summaryText,
                  isThinking: false,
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
                  text: `Couldn't pull your live rides just now, ${safeName}.`,
                  isThinking: false,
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
    [safeName, fetchLiveRideStatus, buildStatusHeadline]
  );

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
        text: `${prefix}Which date (IST) are you departing? Choose from calendar, or pick Today / Tomorrow below:`,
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

  function showDispatchCard(draft: RideDraft, prefix = '', explicitNotices?: string[]) {
    const notices =
      explicitNotices && explicitNotices.length > 0
        ? explicitNotices
        : pendingLimitNoticesRef.current;
    pendingLimitNoticesRef.current = [];
    scheduleAssistantReply(() => ({
      text: `${prefix}Tactical brief compiled, ${safeName}. Confirm launch when ready:`.trim(),
      limitNotices: notices.length > 0 ? notices : undefined,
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
      triggerContextualAlertPrompt();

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

  function collectRideLimitNotices(
    rawMessage: string,
    draftPayload?: JarvisEdgeResponse['ride_draft']
  ): string[] {
    const notices: string[] = [];
    const seen = new Set<string>();
    const addNotice = (msg: string) => {
      if (!seen.has(msg)) {
        seen.add(msg);
        notices.push(msg);
      }
    };

    const seatParse = parseCoTravelersFromText(rawMessage);
    if (seatParse.requestedCount && seatParse.requestedCount > 8) {
      addNotice(`Co-travelers capped from ${seatParse.requestedCount} → 8 (maximum allowed)`);
    } else if (
      typeof draftPayload?.seats === 'number' &&
      Number.isFinite(draftPayload.seats) &&
      draftPayload.seats > 8
    ) {
      addNotice(`Co-travelers capped from ${Math.round(draftPayload.seats)} → 8 (maximum allowed)`);
    } else if (
      typeof draftPayload?.seats === 'number' &&
      Number.isFinite(draftPayload.seats) &&
      draftPayload.seats < 1
    ) {
      addNotice('Co-travelers adjusted to 1 (minimum allowed)');
    }

    const flexParse = parseFlexibilityDetails(rawMessage);
    if (flexParse.cappedFromLabel) {
      addNotice(`Time flexibility capped from ${flexParse.cappedFromLabel} → ±6 hr (maximum allowed)`);
    } else if (
      typeof draftPayload?.window_minutes === 'number' &&
      Number.isFinite(draftPayload.window_minutes) &&
      draftPayload.window_minutes > 360
    ) {
      const hrs = Number((draftPayload.window_minutes / 60).toFixed(1));
      addNotice(`Time flexibility capped from ±${hrs} hr → ±6 hr (maximum allowed)`);
    }

    const lower = rawMessage.toLowerCase();
    const askedFemaleOnly =
      /\b(female\s*only|girls?\s*only|women\s*only|ladies\s*only)\b/i.test(lower) ||
      draftPayload?.gender_pref === 'Female Only';
    const askedMaleOnly =
      /\b(male\s*only|boys?\s*only|men\s*only|guys?\s*only)\b/i.test(lower) ||
      draftPayload?.gender_pref === 'Male Only';

    if (askedFemaleOnly && userGender === 'male') {
      addNotice(
        'Female-only rides are restricted to verified female accounts — switched to Any (you can select Male Only below).'
      );
    } else if (askedMaleOnly && userGender === 'female') {
      addNotice(
        'Male-only rides are restricted to verified male accounts — switched to Any (you can select Female Only below).'
      );
    }

    return notices;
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

    const collectedNotices = initialUtterance
      ? collectRideLimitNotices(initialUtterance)
      : [];
    pendingLimitNoticesRef.current = collectedNotices;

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

  function applyStructuredRideDraft(
    replyText: string,
    draftPayload: NonNullable<JarvisEdgeResponse['ride_draft']>,
    targetMsgId: string,
    rawUserMessage: string
  ) {
    const allowedPrefs = getAllowedGenderPrefs(userGender);
    const today = getTodayIstDateString();
    const maxDate = getMaxIstDateString(3);
    const localParsed = parseRideUtterance(rawUserMessage, userGender);

    let originClean = draftPayload.origin
      ? matchSingleLocation(draftPayload.origin) ?? draftPayload.origin.trim().slice(0, 60)
      : localParsed.origin ?? '';
    const destClean = draftPayload.destination
      ? matchSingleLocation(draftPayload.destination) ?? draftPayload.destination.trim().slice(0, 60)
      : localParsed.destination ?? '';

    if (!originClean && destClean && destClean !== 'BPHC Campus (Main Gate)') {
      originClean = 'BPHC Campus (Main Gate)';
    }

    let dateClean = '';
    if (draftPayload.date_iso && /^\d{4}-\d{2}-\d{2}$/.test(draftPayload.date_iso)) {
      if (draftPayload.date_iso >= today && draftPayload.date_iso <= maxDate) {
        dateClean = draftPayload.date_iso;
      } else if (draftPayload.date_iso < today && !/\b202\d\b/.test(rawUserMessage)) {
        const [yStr, mStr, dStr] = draftPayload.date_iso.split('-');
        const rolled = `${Number(yStr) + 1}-${mStr}-${dStr}`;
        if (rolled >= today && rolled <= maxDate) {
          dateClean = rolled;
        }
      }
    }
    if (!dateClean && localParsed.date) {
      dateClean = localParsed.date;
    }

    const timeClean =
      draftPayload.time_24h && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(draftPayload.time_24h)
        ? draftPayload.time_24h
        : localParsed.time ?? '';
    const flexClean =
      typeof draftPayload.window_minutes === 'number' && Number.isFinite(draftPayload.window_minutes)
        ? Math.min(360, Math.max(15, Math.round(draftPayload.window_minutes)))
        : localParsed.flexibilityMins ?? 60;
    const seatsClean =
      typeof draftPayload.seats === 'number' && Number.isFinite(draftPayload.seats)
        ? Math.min(8, Math.max(1, Math.round(draftPayload.seats)))
        : localParsed.coTravelers ?? null;
    const rawPref = draftPayload.gender_pref ?? localParsed.genderPref ?? 'Any';
    const genderClean: GenderPref = allowedPrefs.includes(rawPref as GenderPref)
      ? (rawPref as GenderPref)
      : 'Any';

    const limitNotices = collectRideLimitNotices(rawUserMessage, draftPayload);

    const merged: RideDraft = {
      origin: originClean,
      destination: destClean && destClean.toLowerCase() !== originClean.toLowerCase() ? destClean : '',
      date: dateClean,
      time: timeClean,
      flexibilityMins: flexClean,
      coTravelers: seatsClean,
      genderPref: genderClean,
      notes: localParsed.notes ?? '',
    };

    setRideDraft(merged);

    const allReady = Boolean(
      merged.origin &&
        merged.destination &&
        merged.date &&
        merged.time &&
        merged.coTravelers
    );

    if (allReady) {
      setWizardField(null);
      pendingLimitNoticesRef.current = [];
      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetMsgId
            ? {
                ...m,
                text: replyText,
                isThinking: false,
                limitNotices: limitNotices.length > 0 ? limitNotices : undefined,
                dispatchCard: { draft: merged, state: 'ready' },
              }
            : m
        )
      );
      return;
    }

    pendingLimitNoticesRef.current = limitNotices;
    setMessages((prev) =>
      prev.map((m) => (m.id === targetMsgId ? { ...m, text: replyText, isThinking: false } : m))
    );
    promptNextWizardField(merged);
  }

  const runBrowseOpenRides = useCallback(
    async (rawText = '', existingMsgId?: string, overrideHeadline?: string) => {
      const msgId = existingMsgId ?? makeId();
      if (!existingMsgId) {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            text: `Scanning campus-wide open rides for you, ${safeName}...`,
            statusLoading: true,
          },
        ]);
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: overrideHeadline ?? `Scanning campus-wide open rides, ${safeName}...`,
                  isThinking: false,
                  statusLoading: true,
                }
              : m
          )
        );
      }

      try {
        const parsed = parseRideUtterance(rawText, userGender);
        const hasCriteria = Boolean(
          parsed.destination ||
            (parsed.origin && !parsed.originAutoSuggested) ||
            parsed.date ||
            parsed.time
        );

        let minTimeIso: string | undefined;
        let maxTimeIso: string | undefined;
        if (parsed.date && parsed.time) {
          const targetMs = Date.parse(istDateTimeToIso(parsed.date, parsed.time));
          const winMs = (parsed.flexibilityMins ?? 120) * 60 * 1000;
          minTimeIso = new Date(targetMs - winMs).toISOString();
          maxTimeIso = new Date(targetMs + winMs).toISOString();
        } else if (parsed.date) {
          minTimeIso = new Date(`${parsed.date}T00:00:00.000+05:30`).toISOString();
          maxTimeIso = new Date(`${parsed.date}T23:59:59.999+05:30`).toISOString();
        }

        const { data, error } = await supabase.rpc('search_rides', {
          p_origin: parsed.origin && !parsed.originAutoSuggested ? parsed.origin : undefined,
          p_destination: parsed.destination || undefined,
          p_min_time: minTimeIso,
          p_max_time: maxTimeIso,
          p_gender_pref: 'All',
          p_year_filter: 'all',
          p_sort_mode: 'soonest',
          p_limit: 10,
          p_offset: 0,
        });

        if (error) throw error;

        const eligibleOpen = (data ?? []).filter(
          (r) => !isRideExpired(r.departure_time, r.flexibility_mins)
        );

        const headline =
          overrideHeadline ??
          (hasCriteria
            ? eligibleOpen.length > 0
              ? `I found ${eligibleOpen.length} open campus ${eligibleOpen.length === 1 ? 'ride' : 'rides'} matching your trip, ${safeName}. View them in Find a Ride, or post your own instead.`
              : `No open campus rides match that route/time right now, ${safeName}. You can post yours in one tap so batchmates can join you.`
            : `BPHC Cab Pool matches verified students to share cabs, ${safeName}. There ${eligibleOpen.length === 1 ? 'is' : 'are'} currently ${eligibleOpen.length} eligible open campus ${eligibleOpen.length === 1 ? 'ride' : 'rides'} live right now.`);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: headline,
                  isThinking: false,
                  statusLoading: false,
                  openRidesData: {
                    rides: eligibleOpen.slice(0, 5),
                    postDraftText: hasCriteria ? rawText : '',
                    hasCriteria,
                  },
                }
              : m
          )
        );
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  text: `Couldn't scan open campus rides just now, ${safeName}. Head to Find a Ride to browse directly.`,
                  isThinking: false,
                  statusLoading: false,
                  coachActions: ['find', 'deploy'],
                }
              : m
          )
        );
      }
    },
    [safeName, userGender]
  );

  const runNotificationDiagnostics = useCallback(
    async (existingMsgId?: string) => {
      const msgId = existingMsgId ?? makeId();
      if (!existingMsgId) {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            text: `Checking alert permissions on this device, ${safeName}...`,
            statusLoading: true,
          },
        ]);
      }

      const diag = await getPushDiagnostics();
      let payload: Omit<AssistantMessage, 'id' | 'role'>;

      switch (diag.code) {
        case 'webview':
          payload = {
            text: `You're inside an in-app browser (like WhatsApp or Instagram), ${safeName}. Embedded browsers block push notifications and app install.`,
            bullets: [
              '1. Tap the menu icon (⋮ or ⋯) at the top or bottom corner.',
              '2. Choose Open in Chrome (Android) or Open in Safari (iPhone).',
              '3. Sign in with your @hyderabad.bits-pilani.ac.in account and enable alerts from Settings.',
            ],
          };
          break;
        case 'ios_not_installed':
          payload = {
            text: `Apple only allows push alerts inside an installed Home Screen app—never inside a Safari or Chrome browser tab, ${safeName}. Your @hyderabad.bits-pilani.ac.in email alerts still work meanwhile.`,
            bullets: [
              '1. Tap Share (square with upward arrow) in Safari.',
              '2. Scroll down and tap Add to Home Screen.',
              '3. Open BPHC Cab Pool from your Home Screen icon, then tap Enable Notifications here or in Settings.',
            ],
          };
          break;
        case 'unsupported':
          payload = {
            text: `This browser doesn't support live Web Push notifications, ${safeName}. No worries—automatic @hyderabad.bits-pilani.ac.in email alerts (with a 3-hour unread chat cooldown) are active as your backup.`,
          };
          break;
        case 'denied':
          payload = {
            text: `Notifications are currently blocked by your browser, ${safeName}, so I can't pop up the permission prompt automatically. Re-allow them once and reload:`,
            bullets: [
              'iPhone: Settings → Notifications → BPHC Cab Pool → Allow Notifications.',
              'Android Chrome: Address bar site-settings icon → Permissions → Notifications → Allow.',
              'Desktop: Click the site-info icon left of the URL → Allow Notifications, then reload.',
            ],
          };
          break;
        case 'default':
          payload = {
            text: `Alerts aren't enabled on this device yet, ${safeName}. Tap the button below to turn them on in one step:`,
            notificationAction: { mode: 'enable' },
          };
          break;
        case 'granted_active':
          payload = {
            text: `Push alerts are active and synced on this device, ${safeName}. Your @hyderabad.bits-pilani.ac.in email fallback (3-hour unread chat cooldown) also stands by if a device goes offline.`,
          };
          break;
        case 'granted_needs_resync':
          payload = {
            text: `Notification permission is granted, ${safeName}, but this device's push subscription needs a quick refresh so alerts arrive reliably.`,
            notificationAction: { mode: 'resync' },
          };
          break;
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { id: msgId, role: 'assistant', ...payload } : m))
      );
    },
    [getPushDiagnostics, safeName]
  );

  function handleThemeRequest(rawText: string, existingMsgId?: string) {
    const lower = rawText.toLowerCase();
    const wantsLight = /\b(?:light|day)\s*mode\b|\bdisable\s+dark\b|\bturn\s+off\s+dark\b/i.test(
      lower
    );
    const wantsDark = /\b(?:dark|night)\s*mode\b/i.test(lower);
    const isQuestion =
      /\b(?:how\s+(?:do|to|can)|where\s+is|what\s+is\s+in|settings|appearance)\b/i.test(lower);

    const targetMode: 'dark' | 'light' = wantsLight
      ? 'light'
      : wantsDark
        ? 'dark'
        : isDark
          ? 'light'
          : 'dark';

    const isDirectCommand =
      !isQuestion &&
      /\b(?:apply|turn\s+on|turn\s+off|enable|disable|switch\s+to|use|set|change|chalu|lagao)\b/i.test(
        lower
      );

    let payload: Omit<AssistantMessage, 'id' | 'role'>;
    if (isDirectCommand) {
      setThemeMode(targetMode);
      payload = {
        text: `Switched to ${targetMode === 'dark' ? 'Dark (Smoked Charcoal)' : 'Light (Sage Mist)'} mode, ${safeName}. You can also toggle it anytime inside the Settings gear icon in the top-right bar.`,
        themeAction: { target: targetMode, applied: true },
      };
    } else {
      payload = {
        text: `To switch between Light (Sage Mist) and Dark (Smoked Charcoal) mode, ${safeName}, tap the Settings gear icon in the top-right corner → Appearance → ${targetMode === 'dark' ? 'Use Dark' : 'Use Light'} (or use the quick switch right below).`,
        bullets: [
          'The Settings gear menu also holds Push Notifications and Install App.',
        ],
        themeAction: { target: targetMode, applied: false },
      };
    }

    if (existingMsgId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === existingMsgId ? { id: existingMsgId, role: 'assistant', ...payload } : m))
      );
    } else {
      scheduleAssistantReply(() => payload);
    }
  }

  async function handleNotificationActionClick(msgId: string, mode: 'enable' | 'resync') {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.notificationAction
          ? { ...m, notificationAction: { ...m.notificationAction, busy: true } }
          : m
      )
    );

    const outcome =
      mode === 'resync'
        ? await resyncAlertsDirectly()
        : await enableAlertsDirectly({ showIosGuideModal: false });

    const note =
      outcome === 'enabled'
        ? 'Push alerts are now enabled and synced on this device.'
        : outcome === 'ios_blocked_outside_pwa'
          ? 'Add BPHC Cab Pool to your Home Screen from Safari first, then open it from the icon.'
          : outcome === 'blocked'
            ? 'Permission was blocked in browser settings—re-enable it there and reload.'
            : outcome === 'cancelled'
              ? 'Permission prompt was dismissed. Tap again whenever you are ready.'
              : 'Could not enable alerts on this browser right now. Email alerts still work.';

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.notificationAction
          ? {
              ...m,
              notificationAction: {
                ...m.notificationAction,
                busy: false,
                done:
                  outcome === 'enabled'
                    ? 'enabled'
                    : outcome === 'blocked'
                      ? 'blocked'
                      : outcome === 'ios_blocked_outside_pwa'
                        ? 'ios'
                        : 'error',
                statusNote: note,
              },
            }
          : m
      )
    );
  }

  function resolveFastPathIntent(rawText: string, predictedIntent: string): string {
    const cleaned = rawText
      .toLowerCase()
      .replace(/[!.,?]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (/^(hi+|hey+|hello+|yo|sup)$/.test(cleaned)) return 'greeting';
    if (/^(thanks|thank you|thx|ty|ok|okay|cool|bye)$/.test(cleaned)) return 'thanks';
    if (cleaned === 'status' || cleaned === 'my rides') return 'check_ride_status';
    if (cleaned === 'post ride' || cleaned === 'deploy ride') return 'post_ride';
    if (cleaned === 'help') return 'help_menu';
    if (cleaned === 'cancel' || cleaned === 'abort' || cleaned === 'stop') return 'cancel_idle';
    return predictedIntent;
  }

  function executeLocalIntent(intent: string, rawText: string, existingMsgId?: string) {
    const resolvedIntent = resolveFastPathIntent(rawText, intent);

    if (resolvedIntent === 'help_menu') {
      if (existingMsgId) {
        setMessages((prev) => prev.filter((m) => m.id !== existingMsgId));
      }
      handleQuickHelpMenu();
      return;
    }

    if (resolvedIntent === 'cancel_idle') {
      const payload: Omit<AssistantMessage, 'id' | 'role'> = {
        text: `Standing down, ${safeName}. Let me know whenever you need a hand.`,
      };
      if (existingMsgId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === existingMsgId ? { id: existingMsgId, role: 'assistant', ...payload } : m))
        );
      } else {
        scheduleAssistantReply(() => payload);
      }
      return;
    }

    if (resolvedIntent === 'app_features_overview') {
      if (existingMsgId) {
        const turnIdx = replyTurnRef.current;
        replyTurnRef.current += 1;
        const payload = buildIntentResponse('app_features_overview', turnIdx, rawText);
        setMessages((prev) =>
          prev.map((m) => (m.id === existingMsgId ? { id: existingMsgId, role: 'assistant', ...payload } : m))
        );
      } else {
        scheduleAssistantReply((turnIdx) =>
          buildIntentResponse('app_features_overview', turnIdx, rawText)
        );
      }
      return;
    }

    if (resolvedIntent === 'manage_notifications') {
      void runNotificationDiagnostics(existingMsgId);
      return;
    }

    if (resolvedIntent === 'theme_settings_help') {
      handleThemeRequest(rawText, existingMsgId);
      return;
    }

    if (resolvedIntent === 'browse_open_rides') {
      void runBrowseOpenRides(rawText, existingMsgId);
      return;
    }

    if (resolvedIntent === 'post_ride') {
      if (existingMsgId) {
        setMessages((prev) => prev.filter((m) => m.id !== existingMsgId));
      }
      startPostRideFlow(rawText);
      return;
    }

    if (resolvedIntent === 'summarize_activity') {
      if (existingMsgId) {
        setMessages((prev) => prev.filter((m) => m.id !== existingMsgId));
      }
      void runLiveSummaryOrCoach('summary');
      return;
    }

    if (resolvedIntent === 'navigation_help') {
      if (existingMsgId) {
        setMessages((prev) => prev.filter((m) => m.id !== existingMsgId));
      }
      void runLiveSummaryOrCoach('coach');
      return;
    }

    if (resolvedIntent === 'check_ride_status') {
      void runLiveRideStatusCheck(rawText, existingMsgId);
      return;
    }

    if (resolvedIntent === 'report_bug') {
      if (existingMsgId) {
        setMessages((prev) => prev.filter((m) => m.id !== existingMsgId));
      }
      openReportCard('bug', rawText);
      return;
    }

    if (resolvedIntent === 'submit_suggestion') {
      if (existingMsgId) {
        setMessages((prev) => prev.filter((m) => m.id !== existingMsgId));
      }
      openReportCard('suggestion', rawText);
      return;
    }

    if (resolvedIntent === 'fallback') {
      const payload: Omit<AssistantMessage, 'id' | 'role'> = {
        text: `I didn't quite catch that, ${safeName}. Ask me about your rides, have me deploy one, or pick a command from the bar above.`,
      };
      if (existingMsgId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === existingMsgId ? { id: existingMsgId, role: 'assistant', ...payload } : m))
        );
      } else {
        scheduleAssistantReply(() => payload);
      }
      return;
    }

    if (existingMsgId) {
      const turnIdx = replyTurnRef.current;
      replyTurnRef.current += 1;
      const payload = buildIntentResponse(resolvedIntent, turnIdx, rawText);
      setMessages((prev) =>
        prev.map((m) => (m.id === existingMsgId ? { id: existingMsgId, role: 'assistant', ...payload } : m))
      );
      return;
    }

    scheduleAssistantReply((turnIdx) => buildIntentResponse(resolvedIntent, turnIdx, rawText));
  }

  function handleSendMessage(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || thinking || isSendingRef.current) return;

    setInputText('');

    if (isGarbledOrSpam(trimmed)) {
      setMessages((prev) => [...prev, { id: makeId(), role: 'user', text: trimmed }]);
      executeLocalIntent('garbled_spam', trimmed);
      return;
    }

    if (wizardField) {
      applyWizardAnswer(wizardField, trimmed);
      return;
    }

    const recentHistory = messages
      .filter((m) => !m.isThinking && !m.statusLoading && m.text.trim().length > 0)
      .slice(-4)
      .map((m) => ({
        role: m.role,
        text: m.text.slice(0, 400),
      }));

    setMessages((prev) => [...prev, { id: makeId(), role: 'user', text: trimmed }]);

    const {
      intent,
      rawIntent,
      confidence,
      runnerUpConfidence,
      maxCabIntentConfidence,
    } = classifyMessage(trimmed);
    const { needScore, bypassRemote, localOverrideIntent } = computeQueryNeed(
      trimmed,
      confidence,
      runnerUpConfidence,
      false,
      rawIntent,
      maxCabIntentConfidence
    );

    if (bypassRemote) {
      executeLocalIntent(localOverrideIntent ?? intent, trimmed);
      return;
    }

    const thinkingId = makeId();
    const turnIdx = replyTurnRef.current;
    replyTurnRef.current += 1;
    const telemetryText = TELEMETRY_LINES[turnIdx % TELEMETRY_LINES.length];

    isSendingRef.current = true;
    setThinking(true);
    setMessages((prev) => [
      ...prev,
      { id: thinkingId, role: 'assistant', text: telemetryText, isThinking: true },
    ]);

    void (async () => {
      try {
        const { data, error } = await supabase.functions.invoke<JarvisEdgeResponse>('jarvis-chat', {
          body: {
            message: trimmed,
            history: recentHistory,
            clientNeedScore: needScore,
          },
        });

        if (error || !data || data.fallback || !data.reply?.trim()) {
          executeLocalIntent(intent, trimmed, thinkingId);
          return;
        }

        const cleanReply = data.reply.trim();
        const action = data.action ?? 'none';

        if (action === 'show_rides') {
          await runLiveRideStatusCheck(trimmed, thinkingId, cleanReply);
          return;
        }

        if (action === 'browse_open_rides') {
          await runBrowseOpenRides(trimmed, thinkingId, cleanReply);
          return;
        }

        if (action === 'manage_notifications') {
          await runNotificationDiagnostics(thinkingId);
          return;
        }

        if (action === 'set_theme' && (data.theme === 'dark' || data.theme === 'light')) {
          setThemeMode(data.theme);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === thinkingId
                ? {
                    id: thinkingId,
                    role: 'assistant',
                    text: cleanReply,
                    themeAction: { target: data.theme!, applied: true },
                  }
                : m
            )
          );
          return;
        }

        if (action === 'draft_ride' && data.ride_draft) {
          applyStructuredRideDraft(cleanReply, data.ride_draft, thinkingId, trimmed);
          return;
        }

        if (action === 'draft_report' && data.report_draft) {
          const category: ReportCategory =
            data.report_draft.category === 'suggestion' ? 'suggestion' : 'bug';
          const title = (data.report_draft.title ?? '').trim() || buildAutoTitle(trimmed);
          const description = (data.report_draft.description ?? '').trim() || trimmed;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === thinkingId
                ? {
                    id: thinkingId,
                    role: 'assistant',
                    text: cleanReply,
                    reportCard: {
                      category,
                      title,
                      description,
                      state: 'editing',
                    },
                  }
                : m
            )
          );
          return;
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === thinkingId ? { id: thinkingId, role: 'assistant', text: cleanReply } : m
          )
        );
      } catch {
        executeLocalIntent(intent, trimmed, thinkingId);
      } finally {
        isSendingRef.current = false;
        setThinking(false);
      }
    })();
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
        className="fixed bottom-3 right-3 left-3 sm:left-auto sm:bottom-6 sm:right-6 z-50 mx-auto sm:mx-0 w-auto max-w-[430px] sm:w-[412px] h-[min(80vh,630px)] supports-[height:100dvh]:h-[min(80dvh,630px)] flex flex-col overflow-hidden rounded-3xl border border-[#5CE1B8]/30 bg-[#F8F7F4] text-[#2D3430] shadow-[0_24px_64px_-14px_rgba(11,23,19,0.45)] dark:border-[#5CE1B8]/35 dark:bg-[#0B120F] dark:text-[#E8EFEA] dark:shadow-[0_24px_70px_-14px_rgba(0,0,0,0.85)] transition-all duration-200 ease-out"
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
                <span className="truncate">SYSTEMS NOMINAL • BPHC TRANSIT</span>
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
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 border-b border-[rgba(71,95,78,0.12)] bg-[#F1F5F2]/90 px-2.5 sm:px-3 py-1.5 sm:py-2 dark:border-[#5CE1B8]/15 dark:bg-[#0E1915]">
          <button
            type="button"
            disabled={thinking}
            onClick={() => startPostRideFlow('')}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-[#5CE1B8]/40 bg-[#0F241C] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold text-[#A7F3D0] shadow-2xs transition hover:border-[#5CE1B8]/70 hover:bg-[#153126] disabled:opacity-50 cursor-pointer"
          >
            <Rocket className="h-3 w-3 text-[#5CE1B8]" aria-hidden="true" />
            Deploy a Ride
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={() => void runLiveSummaryOrCoach('summary')}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <FileText className="h-3 w-3 text-[#46604E] dark:text-[#5CE1B8]" aria-hidden="true" />
            Summarize Brief
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={() => void runLiveSummaryOrCoach('coach')}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <Compass className="h-3 w-3 text-[#46604E] dark:text-[#5CE1B8]" aria-hidden="true" />
            Next Step Guide
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={handleQuickHelpMenu}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <HelpCircle className="h-3 w-3 text-[#46604E] dark:text-[#5CE1B8]" aria-hidden="true" />
            System Help
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={() => openReportCard('bug', '')}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <Bug className="h-3 w-3 text-[#B8544E] dark:text-[#E08983]" aria-hidden="true" />
            Log Incident / Idea
          </button>
          <button
            type="button"
            onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] cursor-pointer"
          >
            {isDark ? (
              <>
                <Sun className="h-3 w-3 text-[#5CE1B8]" aria-hidden="true" />
                Switch to Light Mode
              </>
            ) : (
              <>
                <Moon className="h-3 w-3 text-[#46604E]" aria-hidden="true" />
                Switch to Dark Mode
              </>
            )}
          </button>
          <button
            type="button"
            disabled={thinking}
            onClick={() => {
              setMessages((prev) => [
                ...prev,
                { id: makeId(), role: 'user', text: 'Tell me all website features' },
              ]);
              executeLocalIntent('app_features_overview', 'Tell me all website features');
            }}
            className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold text-[#2D3430] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/25 dark:bg-[#14221C] dark:text-[#D5E6DC] dark:hover:bg-[#1B2D25] disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-3 w-3 text-[#46604E] dark:text-[#5CE1B8]" aria-hidden="true" />
            Know Features
          </button>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[92%] min-w-0 rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed break-words [overflow-wrap:anywhere] ${
                    isUser
                      ? 'bg-[#46604E] text-white shadow-2xs dark:bg-[#1E4434] dark:text-[#ECFDF5] dark:border dark:border-[#5CE1B8]/25'
                      : 'border border-emerald-900/10 bg-[#F1F5F2] text-[#2D3430] dark:border-[#5CE1B8]/20 dark:bg-[#16241E]/85 dark:text-[#E8EFEA]'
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
                                ? `${formatPersonName(item.partnerName)}${item.partnerYearLabel ? ` (${item.partnerYearLabel})` : ''} requested to join`
                                : item.kind === 'request_accepted'
                                  ? `${formatPersonName(item.partnerName)} accepted your request`
                                  : `Message from ${formatPersonName(item.partnerName)}`}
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
                            Action needed: {formatPersonName(req.partnerName)} wants to join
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
                            {formatPersonName(chat.senderName)}: &ldquo;{chat.message}&rdquo;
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

                  {/* Campus-Wide Open Rides Discovery Card */}
                  {msg.openRidesData && (
                    <div className="mt-2.5 space-y-2">
                      {msg.openRidesData.rides.length > 0 && (
                        <div className="space-y-1.5">
                          {msg.openRidesData.rides.map((r) => (
                            <div
                              key={r.id}
                              className="rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-2.5 py-2 text-[11px] dark:border-[#5CE1B8]/20 dark:bg-[#0E1915]"
                            >
                              <p className="font-semibold text-[#2D3430] dark:text-[#ECFDF5] truncate">
                                {r.origin} → {r.destination}
                              </p>
                              <p className="text-[#5E6B63] dark:text-[#9BB0A3] mt-0.5">
                                {formatIstDateTime(r.departure_time)} • {r.seats_available} seat
                                {r.seats_available === 1 ? '' : 's'} • {r.gender_pref}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToFindRides();
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#46604E] px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                        >
                          <Search className="h-3 w-3" aria-hidden="true" />
                          {msg.openRidesData.hasCriteria && msg.openRidesData.rides.length > 0
                            ? 'View in Find a Ride'
                            : 'Browse Open Rides'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startPostRideFlow(msg.openRidesData?.postDraftText ?? '')
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-[#5CE1B8]/40 bg-[#0F241C] px-3 py-1.5 text-[11px] font-semibold text-[#A7F3D0] cursor-pointer"
                        >
                          <Rocket className="h-3 w-3 text-[#5CE1B8]" aria-hidden="true" />
                          {msg.openRidesData.hasCriteria
                            ? 'Post This Ride Instead'
                            : 'Post a New Ride'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Quick Theme Action */}
                  {msg.themeAction && !msg.themeAction.applied && (
                    <div className="mt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          const target = msg.themeAction!.target;
                          setThemeMode(target);
                          setMessages((prev) =>
                            prev.map((item) =>
                              item.id === msg.id && item.themeAction
                                ? { ...item, themeAction: { ...item.themeAction, applied: true } }
                                : item
                            )
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-[#1E4434] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                      >
                        {msg.themeAction.target === 'dark' ? (
                          <>
                            <Moon className="h-3 w-3" aria-hidden="true" />
                            Switch to Dark Mode
                          </>
                        ) : (
                          <>
                            <Sun className="h-3 w-3" aria-hidden="true" />
                            Switch to Light Mode
                          </>
                        )}
                      </button>
                    </div>
                  )}
                  {msg.themeAction?.applied && (
                    <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#3A5442] dark:text-[#5CE1B8]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {msg.themeAction.target === 'dark' ? 'Dark Mode active' : 'Light Mode active'}
                    </p>
                  )}

                  {/* Live Push Diagnostics 1-Tap Action */}
                  {msg.notificationAction && (
                    <div className="mt-2.5 space-y-1.5">
                      {msg.notificationAction.done === 'enabled' ? (
                        <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3A5442] dark:text-[#5CE1B8]">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Enabled
                        </p>
                      ) : (
                        <button
                          type="button"
                          disabled={msg.notificationAction.busy}
                          onClick={() =>
                            void handleNotificationActionClick(
                              msg.id,
                              msg.notificationAction!.mode
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-60 dark:bg-[#1E4434] dark:border dark:border-[#5CE1B8]/35 dark:text-[#ECFDF5] cursor-pointer"
                        >
                          {msg.notificationAction.busy ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : msg.notificationAction.mode === 'resync' ? (
                            <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Bell className="h-3 w-3" aria-hidden="true" />
                          )}
                          {msg.notificationAction.mode === 'resync'
                            ? 'Re-Sync Push Alerts'
                            : 'Enable Notifications'}
                        </button>
                      )}
                      {msg.notificationAction.statusNote && (
                        <p className="text-[11px] text-[#5E6B63] dark:text-[#9BB0A3]">
                          {msg.notificationAction.statusNote}
                        </p>
                      )}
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
                    <div className="mt-2.5 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {msg.wizardPrompt.options.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setCustomSeatsOpen(false);
                              setCustomSeatsInput('');
                              applyWizardAnswer(msg.wizardPrompt!.field, opt.value, opt.label);
                            }}
                            className="rounded-xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] px-2.5 py-1 text-[11px] font-semibold text-[#3A5442] transition hover:bg-[#E1ECE4] dark:border-[#5CE1B8]/30 dark:bg-[#0E1915] dark:text-[#A7F3D0] dark:hover:bg-[#182B23] cursor-pointer"
                          >
                            {opt.label}
                          </button>
                        ))}
                        {(msg.wizardPrompt.field === 'origin' ||
                          msg.wizardPrompt.field === 'destination') && (
                          <button
                            type="button"
                            onClick={() => {
                              inputRef.current?.blur();
                              setLocationPickerField(
                                msg.wizardPrompt!.field as 'origin' | 'destination'
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#46604E]/35 bg-[#E1ECE4] px-2.5 py-1 text-[11px] font-semibold text-[#3A5442] transition hover:bg-[#D5E6DA] dark:border-[#5CE1B8]/40 dark:bg-[#153126] dark:text-[#A7F3D0] dark:hover:bg-[#1D4032] cursor-pointer"
                          >
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            Choose from list
                          </button>
                        )}
                        {msg.wizardPrompt.field === 'date' && (
                          <button
                            type="button"
                            onClick={() => {
                              inputRef.current?.blur();
                              setCalendarPickerOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#46604E]/35 bg-[#E1ECE4] px-2.5 py-1 text-[11px] font-semibold text-[#3A5442] transition hover:bg-[#D5E6DA] dark:border-[#5CE1B8]/40 dark:bg-[#153126] dark:text-[#A7F3D0] dark:hover:bg-[#1D4032] cursor-pointer"
                          >
                            <Calendar className="h-3 w-3" aria-hidden="true" />
                            Choose from calendar
                          </button>
                        )}
                        {msg.wizardPrompt.field === 'time' && (
                          <button
                            type="button"
                            onClick={() => {
                              inputRef.current?.blur();
                              setClockPickerOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#46604E]/35 bg-[#E1ECE4] px-2.5 py-1 text-[11px] font-semibold text-[#3A5442] transition hover:bg-[#D5E6DA] dark:border-[#5CE1B8]/40 dark:bg-[#153126] dark:text-[#A7F3D0] dark:hover:bg-[#1D4032] cursor-pointer"
                          >
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            Choose time
                          </button>
                        )}
                        {msg.wizardPrompt.field === 'coTravelers' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomSeatsOpen((open) => !open);
                              setCustomSeatsInput('');
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#46604E]/35 bg-[#E1ECE4] px-2.5 py-1 text-[11px] font-semibold text-[#3A5442] transition hover:bg-[#D5E6DA] dark:border-[#5CE1B8]/40 dark:bg-[#153126] dark:text-[#A7F3D0] dark:hover:bg-[#1D4032] cursor-pointer"
                          >
                            <Users className="h-3 w-3" aria-hidden="true" />
                            Custom
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setCustomSeatsOpen(false);
                            setCustomSeatsInput('');
                            applyWizardAnswer(msg.wizardPrompt!.field, 'cancel', 'Cancel');
                          }}
                          className="rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-2.5 py-1 text-[11px] font-semibold text-[#B8544E] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>

                      {msg.wizardPrompt.field === 'coTravelers' && customSeatsOpen && (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            value={customSeatsInput}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '');
                              if (digits === '') {
                                setCustomSeatsInput('');
                                return;
                              }
                              const num = Number(digits.slice(-1));
                              if (num >= 1 && num <= 8) {
                                setCustomSeatsInput(String(num));
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && customSeatsInput) {
                                e.preventDefault();
                                const count = Number(customSeatsInput);
                                setCustomSeatsOpen(false);
                                setCustomSeatsInput('');
                                applyWizardAnswer(
                                  'coTravelers',
                                  String(count),
                                  `${count} co-traveler${count === 1 ? '' : 's'}`
                                );
                              }
                            }}
                            placeholder="1–8"
                            aria-label="Custom co-travelers count (max 8)"
                            className="w-16 rounded-xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] px-2.5 py-1.5 text-center text-xs font-semibold tabular-nums text-[#2D3430] focus:border-[#46604E] focus:outline-none dark:border-[#5CE1B8]/30 dark:bg-[#101915] dark:text-[#E8EFEA]"
                          />
                          <button
                            type="button"
                            disabled={!customSeatsInput}
                            onClick={() => {
                              const count = Number(customSeatsInput);
                              if (!count || count < 1 || count > 8) return;
                              setCustomSeatsOpen(false);
                              setCustomSeatsInput('');
                              applyWizardAnswer(
                                'coTravelers',
                                String(count),
                                `${count} co-traveler${count === 1 ? '' : 's'}`
                              );
                            }}
                            className="rounded-xl bg-[#46604E] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-45 dark:bg-[#1E4434] dark:border dark:border-[#5CE1B8]/35 cursor-pointer"
                          >
                            Use
                          </button>
                          <span className="text-[10px] text-[#5E6B63] dark:text-[#9BB0A3]">
                            Max 8 co-travelers
                          </span>
                        </div>
                      )}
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
                            {formatPersonName(match.display_name)} ({match.poster_year_label})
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

                  {msg.limitNotices && msg.limitNotices.length > 0 && (
                    <div
                      role="note"
                      className="mt-2.5 rounded-xl border border-amber-400/65 bg-amber-50/95 px-3 py-2 text-xs text-amber-950 shadow-2xs dark:border-amber-400/35 dark:bg-amber-950/45 dark:text-amber-100"
                    >
                      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Limits &amp; Rules Applied</span>
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] leading-snug">
                        {msg.limitNotices.map((notice) => (
                          <li key={notice} className="font-semibold">
                            • {notice}
                          </li>
                        ))}
                      </ul>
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
        <div className="border-t border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] px-3 pt-2.5 pb-2 dark:border-[#5CE1B8]/18 dark:bg-[#0E1915]">
          <form onSubmit={handleSendMessage} className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={inputText}
              maxLength={300}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                wizardField
                  ? `Enter ${wizardField === 'coTravelers' ? 'co-travelers (1–8)' : wizardField} or cancel...`
                  : 'Try: open rides, dark mode...'
              }
              aria-label="Message J.A.R.V.I.S."
              className="min-w-0 flex-1 rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-3 py-2 text-xs sm:text-sm text-[#2D3430] placeholder:text-[#5E6B63]/85 focus:border-[#46604E] focus:outline-none dark:border-[#5CE1B8]/25 dark:bg-[#101915] dark:text-[#E8EFEA] dark:placeholder:text-[#9BB0A3]/85 dark:focus:border-[#5CE1B8]"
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
          <p className="mt-1.5 text-center text-[10px] text-[#5E6B63]/85 dark:text-[#8EA195]/85">
            Avoid typing phone numbers or personal emails in chat.
          </p>
        </div>
      </section>

      {locationPickerField && (
        <LocationSelect
          id={`jarvis-${locationPickerField}-picker`}
          label={locationPickerField === 'origin' ? 'Origin' : 'Destination'}
          value={locationPickerField === 'origin' ? rideDraft.origin : rideDraft.destination}
          customValue=""
          modalOnly
          onDismiss={() => setLocationPickerField(null)}
          onCustomChange={() => {
            // Custom location value is committed through onSelectChange in modalOnly mode
          }}
          onSelectChange={(selected) => {
            const targetField = locationPickerField;
            setLocationPickerField(null);
            if (selected) {
              applyWizardAnswer(targetField, selected, selected);
            }
          }}
        />
      )}

      {calendarPickerOpen && (
        <BotanicalDatePicker
          id="jarvis-calendar-picker"
          value={rideDraft.date}
          minDate={getTodayIstDateString()}
          maxDate={getMaxIstDateString(3)}
          modalOnly
          onDismiss={() => setCalendarPickerOpen(false)}
          onChange={(ymd) => {
            if (!ymd) return;
            setCalendarPickerOpen(false);
            applyWizardAnswer('date', ymd, formatYmdToDmy(ymd));
          }}
        />
      )}

      {clockPickerOpen && (
        <BotanicalTimePicker
          id="jarvis-clock-picker"
          value={rideDraft.time}
          modalOnly
          onDismiss={() => setClockPickerOpen(false)}
          onChange={() => {
            // Committed strictly when Done is clicked in modalOnly mode
          }}
          onDone={(hhmm) => {
            setClockPickerOpen(false);
            if (hhmm) {
              applyWizardAnswer('time', hhmm, format24hTo12h(hhmm));
            }
          }}
        />
      )}
    </>
  );
}
