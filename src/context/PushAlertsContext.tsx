import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { BellOff, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

export type PushAlertStatus = 'enabled' | 'prompt' | 'blocked' | 'unsupported';

interface PushAlertsContextValue {
  status: PushAlertStatus;
  busy: boolean;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  handleAlertAction: () => Promise<void>;
  cleanupOnSignOut: () => Promise<void>;
}

const PushAlertsContext = createContext<PushAlertsContextValue | null>(null);

const BANNER_DISMISSED_KEY = 'bphc_cab_pool_push_banner_dismissed';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isIosDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const appleMobile = /iPad|iPhone|iPod/i.test(ua);
  const ipadDesktopMode =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return appleMobile || ipadDesktopMode;
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const safariStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return mediaStandalone || safariStandalone;
}

function supportsBrowserPush(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'Notification' in window &&
    'PushManager' in window
  );
}

interface PushAlertsProviderProps {
  userId: string | null;
  onStatusToast: (msg: string) => void;
  children: ReactNode;
}

export function PushAlertsProvider({
  userId,
  onStatusToast,
  children,
}: PushAlertsProviderProps) {
  const [status, setStatus] = useState<PushAlertStatus>(() => {
    if (typeof window === 'undefined') return 'unsupported';
    if (isIosDevice() && !isStandaloneMode()) return 'prompt';
    if (!supportsBrowserPush()) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    return 'prompt';
  });
  const [busy, setBusy] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(BANNER_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [helpMode, setHelpMode] = useState<'ios_install' | 'blocked' | 'config_error' | null>(null);
  const [helpErrorText, setHelpErrorText] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Silently inspect existing permission + subscription on mount (NEVER requests permission on load)
  const syncExistingSubscription = useCallback(async () => {
    if (!userId) return;

    if (isIosDevice() && !isStandaloneMode()) {
      setStatus('prompt');
      return;
    }

    if (!supportsBrowserPush()) {
      setStatus('unsupported');
      return;
    }

    if (Notification.permission === 'denied') {
      setStatus('blocked');
      return;
    }

    if (Notification.permission !== 'granted') {
      setStatus('prompt');
      return;
    }

    try {
      const registration = await navigator.serviceWorker.getRegistration('/BPHC-Cab-Pool/');
      const sub = await registration?.pushManager.getSubscription();
      if (!sub) {
        setStatus('prompt');
        return;
      }

      const subJson = sub.toJSON();
      const p256dh = subJson.keys?.p256dh;
      const auth = subJson.keys?.auth;
      if (sub.endpoint && p256dh && auth) {
        await supabase.from('push_subscriptions').upsert(
          {
            user_id: userId,
            endpoint: sub.endpoint,
            p256dh,
            auth,
            user_agent: navigator.userAgent.slice(0, 255),
          },
          { onConflict: 'user_id,endpoint' }
        );
        setStatus('enabled');
      } else {
        setStatus('prompt');
      }
    } catch {
      setStatus('prompt');
    }
  }, [userId]);

  useEffect(() => {
    void syncExistingSubscription();
  }, [syncExistingSubscription]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (helpMode && !dialog.open) {
      dialog.showModal();
    } else if (!helpMode && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [helpMode]);

  const closeHelpModal = useCallback(() => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    setHelpMode(null);
    setHelpErrorText(null);
  }, []);

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      sessionStorage.setItem(BANNER_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage failures
    }
  }, []);

  const cleanupOnSignOut = useCallback(async () => {
    if (!userId || !supportsBrowserPush()) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration('/BPHC-Cab-Pool/');
      const sub = await registration?.pushManager.getSubscription();
      if (sub?.endpoint) {
        await supabase
          .from('push_subscriptions')
          .delete()
          .eq('user_id', userId)
          .eq('endpoint', sub.endpoint);
      }
    } catch {
      // Ignore cleanup errors during sign-out
    }
  }, [userId]);

  const handleAlertAction = useCallback(async () => {
    if (!userId) return;

    if (isIosDevice() && !isStandaloneMode()) {
      setHelpMode('ios_install');
      return;
    }

    if (!supportsBrowserPush()) {
      setStatus('unsupported');
      return;
    }

    if (Notification.permission === 'denied') {
      setStatus('blocked');
      setHelpMode('blocked');
      return;
    }

    // If already enabled, let the user disable push alerts cleanly
    if (status === 'enabled') {
      setBusy(true);
      try {
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.getSubscription();
        if (sub) {
          await supabase
            .from('push_subscriptions')
            .delete()
            .eq('user_id', userId)
            .eq('endpoint', sub.endpoint);
          await sub.unsubscribe();
        }
        setStatus('prompt');
        onStatusToast('Push alerts turned off for this device.');
      } catch {
        onStatusToast('Could not turn off push alerts cleanly.');
      } finally {
        setBusy(false);
      }
      return;
    }

    const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();
    if (!vapidPublicKey) {
      setHelpErrorText(
        'Push alerts are not configured yet (missing VITE_VAPID_PUBLIC_KEY in deployment secrets).'
      );
      setHelpMode('config_error');
      return;
    }

    setBusy(true);
    try {
      // Explicit user-click permission request (iOS Safari compliant)
      const permission = await Notification.requestPermission();
      if (permission === 'denied') {
        setStatus('blocked');
        setHelpMode('blocked');
        return;
      }
      if (permission !== 'granted') {
        setStatus('prompt');
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const subJson = subscription.toJSON();
      const p256dh = subJson.keys?.p256dh;
      const auth = subJson.keys?.auth;

      if (!subscription.endpoint || !p256dh || !auth) {
        throw new Error('Browser returned an incomplete push subscription.');
      }

      const { error } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: userId,
          endpoint: subscription.endpoint,
          p256dh,
          auth,
          user_agent: navigator.userAgent.slice(0, 255),
        },
        { onConflict: 'user_id,endpoint' }
      );

      if (error) {
        throw error;
      }

      setStatus('enabled');
      setBannerDismissed(true);
      onStatusToast('Push alerts enabled! You will be notified for ride requests & chats.');
    } catch (err) {
      setHelpErrorText(
        err instanceof Error ? err.message : 'Unable to enable push alerts on this browser.'
      );
      setHelpMode('config_error');
    } finally {
      setBusy(false);
    }
  }, [userId, status, onStatusToast]);

  return (
    <PushAlertsContext.Provider
      value={{
        status,
        busy,
        bannerDismissed,
        dismissBanner,
        handleAlertAction,
        cleanupOnSignOut,
      }}
    >
      {children}

      <dialog
        ref={dialogRef}
        aria-labelledby="push-help-title"
        onClose={closeHelpModal}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-xs">
              {helpMode === 'ios_install' ? (
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              ) : (
                <BellOff className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1 id="push-help-title" className="text-base font-bold text-slate-900 dark:text-white">
                {helpMode === 'ios_install'
                  ? 'Add to Home Screen for Alerts'
                  : helpMode === 'blocked'
                    ? 'Blocked in Browser Settings'
                    : 'Push Alerts Unavailable'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {helpMode === 'ios_install'
                  ? 'Required on iPhone / iPad (iOS 16.4+)'
                  : 'Notification permissions'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close notification help"
            onClick={closeHelpModal}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {helpMode === 'ios_install' ? (
          <div className="mt-4 space-y-3 text-xs text-slate-700 dark:text-slate-300">
            <p className="leading-relaxed">
              On iPhone, tap <strong className="text-slate-900 dark:text-white">Share</strong> →{' '}
              <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong> first, open the{' '}
              <strong className="text-slate-900 dark:text-white">BPHC Cabs</strong> app icon, then tap{' '}
              <strong className="text-slate-900 dark:text-white">Enable Alerts</strong>.
            </p>
            <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
              <Share className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <span>1. Tap Share at the bottom of Safari</span>
            </div>
            <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
              <PlusSquare className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" aria-hidden="true" />
              <span>2. Tap &apos;Add to Home Screen&apos;, then open BPHC Cabs</span>
            </div>
          </div>
        ) : helpMode === 'blocked' ? (
          <p className="mt-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Notifications are currently <strong className="text-slate-900 dark:text-white">Blocked in Browser Settings</strong>. To turn them on, open your browser&apos;s Site Settings / Permissions for this page, set Notifications to <strong className="text-slate-900 dark:text-white">Allow</strong>, then tap <strong className="text-slate-900 dark:text-white">Enable Alerts</strong> again.
          </p>
        ) : (
          <p className="mt-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {helpErrorText || 'Push notifications could not be activated right now.'}
          </p>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={closeHelpModal}
            className="min-h-11 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 cursor-pointer"
          >
            Got it
          </button>
        </div>
      </dialog>
    </PushAlertsContext.Provider>
  );
}

export function usePushAlerts(): PushAlertsContextValue {
  const ctx = useContext(PushAlertsContext);
  if (!ctx) {
    throw new Error('usePushAlerts must be used inside PushAlertsProvider.');
  }
  return ctx;
}
