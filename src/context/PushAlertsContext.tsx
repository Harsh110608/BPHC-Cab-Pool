import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Bell, BellOff, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import {
  getSafeNotificationPermission,
  isEmbeddedWebView,
  isIosDevice,
  isStandaloneMode,
  supportsBrowserPush,
} from '../lib/device';
import { supabase } from '../lib/supabase';

export type PushAlertStatus = 'enabled' | 'prompt' | 'blocked' | 'unsupported';
export type PushActivationOutcome =
  | 'enabled'
  | 'ios_blocked_outside_pwa'
  | 'blocked'
  | 'unsupported'
  | 'cancelled'
  | 'error';

export type PushDiagnosticCode =
  | 'webview'
  | 'ios_not_installed'
  | 'unsupported'
  | 'denied'
  | 'default'
  | 'granted_active'
  | 'granted_needs_resync';

export interface PushDiagnosticResult {
  code: PushDiagnosticCode;
  permission: NotificationPermission | 'unsupported';
  hasSubscription: boolean;
  hasDbRecord: boolean;
}

interface PushAlertsContextValue {
  status: PushAlertStatus;
  isIos: boolean;
  isStandalone: boolean;
  busy: boolean;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  handleAlertAction: () => Promise<void>;
  enableAlertsDirectly: (opts?: { showIosGuideModal?: boolean }) => Promise<PushActivationOutcome>;
  resyncAlertsDirectly: () => Promise<PushActivationOutcome>;
  getPushDiagnostics: () => Promise<PushDiagnosticResult>;
  triggerContextualAlertPrompt: () => void;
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
  const [isIos] = useState<boolean>(() => isIosDevice());
  const [isStandalone, setIsStandalone] = useState<boolean>(() => isStandaloneMode());

  const [status, setStatus] = useState<PushAlertStatus>(() => {
    if (typeof window === 'undefined') return 'unsupported';
    if (isIosDevice() && !isStandaloneMode()) return 'prompt';
    if (!supportsBrowserPush()) return 'unsupported';
    if (getSafeNotificationPermission() === 'denied') return 'blocked';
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
  const [onboardingPromptOpen, setOnboardingPromptOpen] = useState(false);
  const [promptView, setPromptView] = useState<'offer' | 'ios_guide'>('offer');
  const [helpMode, setHelpMode] = useState<'ios_install' | 'blocked' | 'config_error' | null>(null);
  const [helpErrorText, setHelpErrorText] = useState<string | null>(null);

  const onboardingDialogRef = useRef<HTMLDialogElement>(null);
  const helpDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleChange = () => setIsStandalone(isStandaloneMode());
    standaloneQuery.addEventListener('change', handleChange);
    return () => standaloneQuery.removeEventListener('change', handleChange);
  }, []);

  // Silently inspect existing permission + subscription on login (NEVER calls requestPermission or opens popup on load)
  const syncExistingSubscription = useCallback(async () => {
    if (!userId) return;

    if (isIos && !isStandalone) {
      setStatus('prompt');
      return;
    }

    if (!supportsBrowserPush()) {
      setStatus('unsupported');
      return;
    }

    const perm = getSafeNotificationPermission();
    if (perm === 'denied') {
      setStatus('blocked');
      return;
    }

    if (perm !== 'granted') {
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
        setOnboardingPromptOpen(false);
      } else {
        setStatus('prompt');
      }
    } catch {
      setStatus('prompt');
    }
  }, [userId, isIos, isStandalone]);

  useEffect(() => {
    void syncExistingSubscription();
  }, [syncExistingSubscription]);

  useEffect(() => {
    const dialog = onboardingDialogRef.current;
    if (!dialog) return;
    if (onboardingPromptOpen && !dialog.open) {
      dialog.showModal();
    } else if (!onboardingPromptOpen && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [onboardingPromptOpen]);

  useEffect(() => {
    const dialog = helpDialogRef.current;
    if (!dialog) return;
    if (helpMode && !dialog.open) {
      dialog.showModal();
    } else if (!helpMode && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [helpMode]);

  const closeContextualPrompt = useCallback(() => {
    setOnboardingPromptOpen(false);
    setPromptView('offer');
  }, []);

  const triggerContextualAlertPrompt = useCallback(() => {
    if (!userId) return;
    if (status === 'enabled' || status === 'unsupported') return;
    setPromptView('offer');
    setOnboardingPromptOpen(true);
  }, [userId, status]);

  const closeHelpModal = useCallback(() => {
    if (helpDialogRef.current) {
      helpDialogRef.current.returnValue = '';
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

  const subscribeThisDevice = useCallback(
    async (opts?: { showIosGuideModal?: boolean }): Promise<PushActivationOutcome> => {
      if (!userId) return 'error';

      const showIosGuide = opts?.showIosGuideModal ?? true;
      if (isIos && !isStandalone && !supportsBrowserPush()) {
        setOnboardingPromptOpen(false);
        if (showIosGuide) {
          setHelpMode('ios_install');
        }
        return 'ios_blocked_outside_pwa';
      }

      if (!supportsBrowserPush()) {
        setStatus('unsupported');
        return 'unsupported';
      }

      if (getSafeNotificationPermission() === 'denied') {
        setStatus('blocked');
        setOnboardingPromptOpen(false);
        setHelpMode('blocked');
        return 'blocked';
      }

      const vapidPublicKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();
      if (!vapidPublicKey) {
        setOnboardingPromptOpen(false);
        setHelpErrorText(
          'Push alerts require VITE_VAPID_PUBLIC_KEY to be configured in deployment secrets.'
        );
        setHelpMode('config_error');
        return 'error';
      }

      setBusy(true);
      try {
        // Request permission strictly inside explicit click handler (iOS Safari compliant)
        const permission =
          typeof Notification !== 'undefined'
            ? await Notification.requestPermission()
            : 'denied';
        if (permission === 'denied') {
          setStatus('blocked');
          setOnboardingPromptOpen(false);
          setHelpMode('blocked');
          return 'blocked';
        }
        if (permission !== 'granted') {
          setStatus('prompt');
          return 'cancelled';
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
        setOnboardingPromptOpen(false);
        onStatusToast('Push alerts enabled! You will be notified for ride requests & chats.');
        return 'enabled';
      } catch (err) {
        if (isIos && !isStandalone) {
          return 'ios_blocked_outside_pwa';
        }
        setOnboardingPromptOpen(false);
        setHelpErrorText(
          err instanceof Error ? err.message : 'Unable to enable push alerts on this browser.'
        );
        setHelpMode('config_error');
        return 'error';
      } finally {
        setBusy(false);
      }
    },
    [userId, isIos, isStandalone, onStatusToast]
  );

  const handleAlertAction = useCallback(async () => {
    if (!userId) return;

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

    const outcome = await subscribeThisDevice({ showIosGuideModal: true });
    if (outcome === 'ios_blocked_outside_pwa') {
      setHelpMode('ios_install');
    }
  }, [userId, status, subscribeThisDevice, onStatusToast]);

  const enableAlertsDirectly = useCallback(
    async (opts?: { showIosGuideModal?: boolean }): Promise<PushActivationOutcome> => {
      if (!userId) return 'error';
      if (status === 'enabled') return 'enabled';
      if (status === 'unsupported') return 'unsupported';
      return subscribeThisDevice({ showIosGuideModal: opts?.showIosGuideModal ?? true });
    },
    [userId, status, subscribeThisDevice]
  );

  const resyncAlertsDirectly = useCallback(async (): Promise<PushActivationOutcome> => {
    if (!userId) return 'error';
    if (!supportsBrowserPush()) {
      setStatus('unsupported');
      return 'unsupported';
    }
    return subscribeThisDevice({ showIosGuideModal: false });
  }, [userId, subscribeThisDevice]);

  const getPushDiagnostics = useCallback(async (): Promise<PushDiagnosticResult> => {
    if (isEmbeddedWebView()) {
      return {
        code: 'webview',
        permission: 'unsupported',
        hasSubscription: false,
        hasDbRecord: false,
      };
    }

    if (isIos && !isStandalone) {
      return {
        code: 'ios_not_installed',
        permission: getSafeNotificationPermission(),
        hasSubscription: false,
        hasDbRecord: false,
      };
    }

    if (!supportsBrowserPush()) {
      return {
        code: 'unsupported',
        permission: 'unsupported',
        hasSubscription: false,
        hasDbRecord: false,
      };
    }

    const permission = getSafeNotificationPermission();
    if (permission === 'denied') {
      return { code: 'denied', permission, hasSubscription: false, hasDbRecord: false };
    }
    if (permission !== 'granted') {
      return { code: 'default', permission, hasSubscription: false, hasDbRecord: false };
    }

    try {
      const registration = await navigator.serviceWorker.getRegistration('/BPHC-Cab-Pool/');
      const sub = await registration?.pushManager.getSubscription();
      const hasSubscription = Boolean(sub?.endpoint);
      let hasDbRecord = false;
      if (hasSubscription && userId && sub?.endpoint) {
        const { data } = await supabase
          .from('push_subscriptions')
          .select('id')
          .eq('user_id', userId)
          .eq('endpoint', sub.endpoint)
          .maybeSingle();
        hasDbRecord = Boolean(data?.id);
      }

      if (hasSubscription && hasDbRecord) {
        return { code: 'granted_active', permission, hasSubscription: true, hasDbRecord: true };
      }
      return { code: 'granted_needs_resync', permission, hasSubscription, hasDbRecord };
    } catch {
      return {
        code: 'granted_needs_resync',
        permission,
        hasSubscription: false,
        hasDbRecord: false,
      };
    }
  }, [isIos, isStandalone, userId]);

  return (
    <PushAlertsContext.Provider
      value={{
        status,
        isIos,
        isStandalone,
        busy,
        bannerDismissed,
        dismissBanner,
        handleAlertAction,
        enableAlertsDirectly,
        resyncAlertsDirectly,
        getPushDiagnostics,
        triggerContextualAlertPrompt,
        cleanupOnSignOut,
      }}
    >
      {children}

      {/* Context-Triggered Instant Alerts Prompt */}
      <dialog
        ref={onboardingDialogRef}
        aria-labelledby="enable-alerts-prompt-title"
        onClose={closeContextualPrompt}
        onClick={(e) => {
          if (e.target === onboardingDialogRef.current) closeContextualPrompt();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-[#475F4E]/15 bg-[#F8F7F4] p-6 text-[#2D3430] shadow-[0_16px_40px_-10px_rgba(45,52,48,0.16)] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#3A5442] dark:bg-[#222926] dark:text-[#88B899]">
              {promptView === 'ios_guide' ? (
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Bell className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1 id="enable-alerts-prompt-title" className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                {promptView === 'ios_guide'
                  ? 'Enable Alerts on iPhone'
                  : "Don't miss your cab match!"}
              </h1>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                {promptView === 'ios_guide'
                  ? 'Quick 3-step Safari setup'
                  : 'Instant push alerts'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Not now"
            onClick={closeContextualPrompt}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4]/60 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {promptView === 'ios_guide' ? (
          <>
            <ol className="mt-4 space-y-2.5 text-xs text-[#2D3430] dark:text-[#EEF3EF]">
              <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
                <Share className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  1. Tap the <strong>Share</strong> button (square with upward arrow) at the bottom of Safari.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
                <PlusSquare className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
                <Bell className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  3. Open <strong>BPHC Cab Pool</strong> from your Home Screen and tap <strong>Turn On Instant Alerts</strong>.
                </span>
              </li>
            </ol>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                autoFocus
                onClick={closeContextualPrompt}
                className="botanical-btn min-h-11 rounded-2xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 text-sm text-[#2D3430] dark:text-[#EEF3EF] leading-relaxed font-semibold">
              <mark className="rounded bg-[#FDE047] px-1.5 py-0.5 font-extrabold text-[#111827]">
                Don&apos;t rely on backup emails during peak travel!
              </mark>{' '}
              Turn on instant alerts right now so requests, approvals &amp; chats pop up live on your screen
              {!isStandalone ? (
                <>
                  {' '}— and install our app via{' '}
                  <strong>{isIos ? 'Safari Add to Home Screen' : 'Google Chrome'}</strong> for home-screen alerts.
                </>
              ) : (
                '.'
              )}
            </p>

            <div className="mt-5 flex flex-col sm:flex-row-reverse items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                autoFocus
                onClick={() => {
                  if (isIos && !isStandalone) {
                    setPromptView('ios_guide');
                    return;
                  }
                  void subscribeThisDevice();
                }}
                className="botanical-btn min-h-11 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-[#F8F7F4] shadow-sm hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Turning On...' : 'Turn On Instant Alerts'}
              </button>
              <button
                type="button"
                onClick={closeContextualPrompt}
                className="min-h-11 rounded-2xl px-4 py-2.5 text-sm font-medium text-[#5E6B63] transition hover:bg-[#E1ECE4]/60 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] cursor-pointer"
              >
                Not now
              </button>
            </div>
          </>
        )}
      </dialog>

      {/* Help / iOS Safari Guide Modal */}
      <dialog
        ref={helpDialogRef}
        aria-labelledby="push-help-title"
        onClose={closeHelpModal}
        onClick={(e) => {
          if (e.target === helpDialogRef.current) closeHelpModal();
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-[#475F4E]/15 bg-[#F8F7F4] p-6 text-[#2D3430] shadow-2xl dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#3A5442] dark:bg-[#222926] dark:text-[#88B899]">
              {helpMode === 'ios_install' ? (
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              ) : (
                <BellOff className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h1 id="push-help-title" className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                {helpMode === 'ios_install'
                  ? 'Add to Home Screen First'
                  : helpMode === 'blocked'
                    ? 'Blocked in Browser Settings'
                    : 'Push Alerts Unavailable'}
              </h1>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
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
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4]/60 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {helpMode === 'ios_install' ? (
          <ol className="mt-4 space-y-2.5 text-xs text-[#2D3430] dark:text-[#EEF3EF]">
            <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
              <Share className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
              <span>
                1. Tap the <strong>Share</strong> button (square with upward arrow) at the bottom of Safari.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
              <PlusSquare className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
              <span>
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
              <Bell className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
              <span>
                3. Open <strong>BPHC Cab Pool</strong> from your Home Screen and tap <strong>Turn On Instant Alerts</strong>.
              </span>
            </li>
          </ol>
        ) : helpMode === 'blocked' ? (
          <p className="mt-4 text-xs text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
            Notifications are currently{' '}
            <strong className="text-[#2D3430] dark:text-[#EEF3EF]">Blocked in Browser Settings</strong>. Open Site Settings / Permissions for this page, set Notifications to{' '}
            <strong className="text-[#2D3430] dark:text-[#EEF3EF]">Allow</strong>, then toggle alerts on again in Settings.
          </p>
        ) : (
          <p className="mt-4 text-xs text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
            {helpErrorText || 'Push notifications could not be activated right now.'}
          </p>
        )}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            autoFocus
            onClick={closeHelpModal}
            className="botanical-btn min-h-11 rounded-2xl bg-[#46604E] px-5 py-2 text-xs font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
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
