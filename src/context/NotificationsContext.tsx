import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from '../lib/supabase';
import type { Database } from '../types/database';

type NotificationRow = Database['public']['Tables']['notifications']['Row'];
type RideSnippet = Pick<
  Database['public']['Tables']['rides']['Row'],
  'id' | 'departure_time' | 'flexibility_mins'
>;

export interface NotificationItem extends NotificationRow {
  rides: RideSnippet | null;
}

export interface UnreadChatAlert {
  id: string;
  requestId: string;
  rideId: string;
  senderName: string;
  partnerYearLabel?: string;
  origin: string;
  destination: string;
  departureTimeIso: string;
  message: string;
  createdAt: string;
}

interface NotificationsContextValue {
  notifications: NotificationItem[];
  unreadCount: number;
  unreadChatAlerts: UnreadChatAlert[];
  unreadTotal: number;
  loading: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  markChatAsRead: (requestId: string) => void;
  markAllJarvisBriefed: () => Promise<void>;
  setActiveChatRequestId: (requestId: string | null) => void;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

function isRideStillActive(ride: RideSnippet | null): boolean {
  if (!ride) return false;
  const depMs = Date.parse(ride.departure_time);
  if (Number.isNaN(depMs)) return false;
  const windowMs = Math.max(0, ride.flexibility_mins ?? 60) * 60 * 1000;
  return depMs + windowMs > Date.now();
}

function getChatSeenStorageKey(userId: string): string {
  return `bphc_cab_jarvis_chat_seen_${userId}`;
}

function readChatSeenMap(userId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(getChatSeenStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function writeChatSeenMap(userId: string, map: Record<string, string>): void {
  try {
    localStorage.setItem(getChatSeenStorageKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
}

export function NotificationsProvider({
  userId,
  activeChatRequestId = null,
  children,
}: {
  userId: string;
  activeChatRequestId?: string | null;
  children: ReactNode;
}) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadChatAlerts, setUnreadChatAlerts] = useState<UnreadChatAlert[]>([]);
  const [loading, setLoading] = useState(true);

  const activeChatReqIdRef = useRef<string | null>(null);
  const initialCutoffIsoRef = useRef<string>(
    new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString()
  );

  const refreshUnreadChats = useCallback(async () => {
    const { data: acceptedReqs, error: reqErr } = await supabase
      .from('ride_requests')
      .select(
        'id, ride_id, requester_id, requester_name, requester_year_label, rides(id, user_id, display_name, origin, destination, departure_time, flexibility_mins)'
      )
      .eq('status', 'accepted');

    if (reqErr || !acceptedReqs) {
      return;
    }

    interface AcceptedReqJoined {
      id: string;
      ride_id: string;
      requester_id: string;
      requester_name: string;
      requester_year_label: string;
      rides: {
        id: string;
        user_id: string;
        display_name: string;
        origin: string;
        destination: string;
        departure_time: string;
        flexibility_mins: number;
      } | null;
    }

    const activeByReqId = new Map<string, AcceptedReqJoined>();
    for (const row of acceptedReqs as unknown as AcceptedReqJoined[]) {
      if (row.rides && isRideStillActive(row.rides)) {
        activeByReqId.set(row.id, row);
      }
    }

    const activeReqIds = Array.from(activeByReqId.keys());
    if (activeReqIds.length === 0) {
      setUnreadChatAlerts([]);
      return;
    }

    const { data: msgRows, error: msgErr } = await supabase
      .from('ride_messages')
      .select('id, request_id, sender_id, message, created_at')
      .in('request_id', activeReqIds)
      .neq('sender_id', userId)
      .order('created_at', { ascending: false })
      .limit(40);

    if (msgErr || !msgRows) {
      return;
    }

    const seenMap = readChatSeenMap(userId);
    const defaultCutoffMs = Date.parse(initialCutoffIsoRef.current);

    const nextUnread: UnreadChatAlert[] = [];
    for (const m of msgRows) {
      if (activeChatReqIdRef.current === m.request_id) continue;
      const seenIso = seenMap[m.request_id];
      const cutoffMs = seenIso ? Date.parse(seenIso) : defaultCutoffMs;
      if (Date.parse(m.created_at) <= cutoffMs) continue;

      const reqMeta = activeByReqId.get(m.request_id);
      if (!reqMeta?.rides) continue;
      const isPosterSender = m.sender_id === reqMeta.rides.user_id;
      const senderName = isPosterSender ? reqMeta.rides.display_name : reqMeta.requester_name;

      nextUnread.push({
        id: m.id,
        requestId: m.request_id,
        rideId: reqMeta.ride_id,
        senderName,
        partnerYearLabel: isPosterSender ? undefined : reqMeta.requester_year_label,
        origin: reqMeta.rides.origin,
        destination: reqMeta.rides.destination,
        departureTimeIso: reqMeta.rides.departure_time,
        message: m.message,
        createdAt: m.created_at,
      });
    }

    setUnreadChatAlerts(nextUnread);
  }, [userId]);

  const refreshNotifications = useCallback(async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select(
        'id, user_id, ride_id, request_id, type, title, body, is_read, created_at, rides(id, departure_time, flexibility_mins)'
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!error && data) {
      const typed = data as unknown as NotificationItem[];
      // Filter out any notification whose linked ride has expired
      setNotifications(typed.filter((item) => isRideStillActive(item.rides)));
    }
    void refreshUnreadChats();
    setLoading(false);
  }, [userId, refreshUnreadChats]);

  useEffect(() => {
    void refreshNotifications();

    let disposed = false;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;
    let lastStatus = 'INITIAL';
    let hiddenAtMs: number | null = null;

    const mountChannel = () => {
      if (disposed) return;
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
        activeChannel = null;
      }

      activeChannel = supabase
        .channel(`user-notifications-${userId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${userId}`,
          },
          () => {
            void refreshNotifications();
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'ride_messages',
          },
          (payload) => {
            const inserted = payload.new as { sender_id?: string; request_id?: string };
            if (
              inserted.sender_id !== userId &&
              inserted.request_id !== activeChatReqIdRef.current
            ) {
              void refreshUnreadChats();
            }
          }
        )
        .subscribe((status) => {
          lastStatus = status;
        });
    };

    mountChannel();

    const recoverAndRefetch = () => {
      if (
        lastStatus === 'TIMED_OUT' ||
        lastStatus === 'CHANNEL_ERROR' ||
        lastStatus === 'CLOSED'
      ) {
        mountChannel();
      }
      void refreshNotifications();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtMs = Date.now();
        return;
      }
      const awayMs = hiddenAtMs ? Date.now() - hiddenAtMs : 0;
      hiddenAtMs = null;
      if (awayMs > 60_000 || lastStatus !== 'SUBSCRIBED') {
        recoverAndRefetch();
      }
    };

    const handleOnline = () => {
      recoverAndRefetch();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    // Periodic expiry prune every 60s on client while app stays open
    const expiryTimer = window.setInterval(() => {
      setNotifications((prev) => prev.filter((item) => isRideStillActive(item.rides)));
    }, 60_000);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.clearInterval(expiryTimer);
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [userId, refreshNotifications, refreshUnreadChats]);

  const markAsRead = useCallback(
    async (id: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
      await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', id)
        .eq('user_id', userId);
    },
    [userId]
  );

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
  }, [userId]);

  const markChatAsRead = useCallback(
    (requestId: string) => {
      const seenMap = readChatSeenMap(userId);
      seenMap[requestId] = new Date().toISOString();
      writeChatSeenMap(userId, seenMap);
      setUnreadChatAlerts((prev) => prev.filter((item) => item.requestId !== requestId));
    },
    [userId]
  );

  const setActiveChatRequestId = useCallback(
    (requestId: string | null) => {
      activeChatReqIdRef.current = requestId;
      if (requestId) {
        markChatAsRead(requestId);
      }
    },
    [markChatAsRead]
  );

  useEffect(() => {
    setActiveChatRequestId(activeChatRequestId ?? null);
  }, [activeChatRequestId, setActiveChatRequestId]);

  const markAllJarvisBriefed = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const seenMap = readChatSeenMap(userId);
    for (const item of unreadChatAlerts) {
      seenMap[item.requestId] = nowIso;
    }
    writeChatSeenMap(userId, seenMap);
    setUnreadChatAlerts([]);
    await markAllAsRead();
  }, [userId, unreadChatAlerts, markAllAsRead]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const unreadTotal = unreadCount + unreadChatAlerts.length;

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        unreadChatAlerts,
        unreadTotal,
        loading,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        markChatAsRead,
        markAllJarvisBriefed,
        setActiveChatRequestId,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationsProvider.');
  }
  return ctx;
}
