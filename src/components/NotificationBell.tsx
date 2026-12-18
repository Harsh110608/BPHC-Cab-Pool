import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2, UserPlus, X } from 'lucide-react';
import { useNotifications } from '../context/NotificationsContext';
import { formatIstNotificationTime, formatRelativeTime } from '../lib/time';

interface NotificationBellProps {
  onNavigateToMyRides: () => void;
}

export function NotificationBell({ onNavigateToMyRides }: NotificationBellProps) {
  const {
    notifications,
    unreadCount,
    loading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void refreshNotifications();
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        title="Notifications"
        className="botanical-btn relative min-h-9 min-w-9 sm:min-h-10 sm:min-w-10 inline-flex items-center justify-center rounded-xl border border-[#475F4E]/15 bg-[#F8F7F4] text-[#2D3430] shadow-2xs hover:bg-[#E1ECE4]/70 dark:border-[#2B3D34] dark:bg-[#151F1B] dark:text-[#E8EFEA] dark:hover:bg-[#1C2A24] cursor-pointer"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#46604E] px-1 text-[10px] font-bold text-[#F8F7F4] ring-2 ring-[#F8F7F4] dark:bg-[#7EA88B] dark:text-[#0E1512] dark:ring-[#151F1B]"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          role="dialog"
          aria-label="Notification History"
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-full sm:mt-2.5 z-40 sm:w-96 max-h-[75dvh] flex flex-col rounded-3xl border border-[#475F4E]/16 bg-[#F8F7F4]/98 backdrop-blur-xl shadow-[0_16px_44px_-10px_rgba(45,52,48,0.18)] dark:border-[#2B3D34] dark:bg-[#151F1B]/98 dark:shadow-black/60 overflow-hidden"
        >
          <header className="flex items-center justify-between gap-2 border-b border-[#475F4E]/12 px-4 py-3 dark:border-[#2B3D34]">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#2D3430] dark:text-[#E8EFEA]">
                Notifications
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#E1ECE4] px-2 py-0.5 text-[11px] font-semibold text-[#3A5442] dark:bg-[#1C2A24] dark:text-[#A9C9B3]">
                  {unreadCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markAllAsRead()}
                  className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-[#46604E] transition hover:bg-[#E1ECE4]/70 dark:text-[#7EA88B] dark:hover:bg-[#1C2A24] cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setOpen(false)}
                className="min-h-8 min-w-8 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4]/60 dark:text-[#9EB0A4] dark:hover:bg-[#1C2A24] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto divide-y divide-[#475F4E]/10 dark:divide-[#2B3D34]">
            {loading ? (
              <div className="p-4 space-y-3" aria-busy="true">
                <div className="h-14 rounded-2xl bg-[#E1ECE4]/50 dark:bg-[#1C2A24] animate-pulse" />
                <div className="h-14 rounded-2xl bg-[#E1ECE4]/50 dark:bg-[#1C2A24] animate-pulse" />
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-1.5">
                <p className="text-sm font-semibold text-[#2D3430] dark:text-[#E8EFEA]">
                  All caught up
                </p>
                <p className="text-xs text-[#5E6B63] dark:text-[#9EB0A4]">
                  Active ride requests and acceptances appear here and auto-clear after rides expire.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const isAccepted = item.type === 'request_accepted';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      void markAsRead(item.id);
                      setOpen(false);
                      onNavigateToMyRides();
                    }}
                    className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors duration-150 cursor-pointer ${
                      item.is_read
                        ? 'hover:bg-[#F1F5F2] dark:hover:bg-[#1A2620]'
                        : 'bg-[#E1ECE4]/45 hover:bg-[#E1ECE4]/75 dark:bg-[#1C2A24]/80 dark:hover:bg-[#22332C]'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        isAccepted
                          ? 'bg-[#E1ECE4] text-[#3A5442] dark:bg-[#22362B] dark:text-[#7EA88B]'
                          : 'bg-[#EFF4F0] text-[#46604E] dark:bg-[#1A2620] dark:text-[#A9C9B3]'
                      }`}
                    >
                      {isAccepted ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[#2D3430] dark:text-[#E8EFEA] truncate">
                          {item.title}
                        </p>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-medium text-[#5E6B63] dark:text-[#9EB0A4]">
                            {formatRelativeTime(item.created_at)}
                          </span>
                          {!item.is_read && (
                            <span
                              aria-label="Unread"
                              className="h-2 w-2 rounded-full bg-[#46604E] dark:bg-[#7EA88B]"
                            />
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-[#333A42] dark:text-[#C5D3CA] leading-snug break-words">
                        {item.body}
                      </p>
                      <p className="text-[10px] text-[#5E6B63] dark:text-[#8EA195]">
                        {formatIstNotificationTime(item.created_at)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      )}
    </div>
  );
}
