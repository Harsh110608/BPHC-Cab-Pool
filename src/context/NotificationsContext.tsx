import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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

interface NotificationsContextValue {
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

function isRideStillActive(ride: RideSnippet | null): boolean {
  if (!ride) return false;
  const depMs = Date.parse(ride.departure_time);
  if (Number.isNaN(depMs)) return false;
  const windowMs = Math.max(120, ride.flexibility_mins ?? 60) * 60 * 1000;
  return depMs + windowMs > Date.now();
}

export function NotificationsProvider({
  userId,
  children,
}: {
  userId: string;
  children: ReactNode;
}) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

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
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void refreshNotifications();

    const channel = supabase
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
      .subscribe();

    const handleFocus = () => {
      void refreshNotifications();
    };
    window.addEventListener('focus', handleFocus);

    // Periodic expiry prune every 60s on client while app stays open
    const expiryTimer = window.setInterval(() => {
      setNotifications((prev) => prev.filter((item) => isRideStillActive(item.rides)));
    }, 60_000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(expiryTimer);
      void supabase.removeChannel(channel);
    };
  }, [userId, refreshNotifications]);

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

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  return (
    <NotificationsContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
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
