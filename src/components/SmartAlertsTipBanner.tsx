import { AlertTriangle, BellRing, Download, Smartphone } from 'lucide-react';
import { usePushAlerts } from '../context/PushAlertsContext';
import { usePwaInstall } from '../context/PwaInstallContext';

/**
 * High-visibility bold + highlighted reminder compelling students to enable
 * home-screen push alerts and install the app so peak-hour email quotas don't
 * cause missed rides. Dynamically removes whichever step is already completed
 * and hides itself once both are active.
 */
export function SmartAlertsTipBanner() {
  const {
    status: pushStatus,
    isIos,
    isStandalone,
    busy,
    enableAlertsDirectly,
  } = usePushAlerts();
  const { canInstall, isInstalled, triggerInstall } = usePwaInstall();

  const needsAlerts = pushStatus !== 'enabled' && pushStatus !== 'unsupported';
  const needsInstall = !isInstalled && !isStandalone;

  if (!needsAlerts && !needsInstall) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Urgent instant alerts and app installation notice"
      className="mb-5 rounded-2xl border-2 border-[#D97706]/55 bg-[#FEF3C7] dark:border-[#F59E0B]/45 dark:bg-[#2A2212] px-4 py-3.5 shadow-[0_6px_20px_-8px_rgba(217,119,6,0.28)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 text-xs sm:text-[13px] leading-relaxed text-[#451A03] dark:text-[#FEF3C7]">
        <AlertTriangle
          className="h-4.5 w-4.5 shrink-0 text-[#B45309] dark:text-[#FBBF24] mt-0.5"
          aria-hidden="true"
        />
        <p className="font-bold">
          {needsAlerts && needsInstall ? (
            <>
              <mark className="rounded bg-[#FDE047] px-1.5 py-0.5 font-extrabold text-[#111827]">
                IMPORTANT: Campus emails hit daily caps fast during peak travel!
              </mark>{' '}
              <span className="font-extrabold">
                Turn on instant notifications AND install our app via Google Chrome
                {isIos ? ' (or Safari Add to Home Screen on iPhone)' : ''} right now
              </span>{' '}
              so ride requests, approvals &amp; chats pop up directly on your home screen.
            </>
          ) : needsAlerts ? (
            <>
              <mark className="rounded bg-[#FDE047] px-1.5 py-0.5 font-extrabold text-[#111827]">
                IMPORTANT: Campus emails hit daily caps fast during peak travel!
              </mark>{' '}
              <span className="font-extrabold">
                Turn on instant notifications right now
              </span>{' '}
              so ride requests, approvals &amp; chats pop up directly on your screen without waiting on emails.
            </>
          ) : (
            <>
              <mark className="rounded bg-[#FDE047] px-1.5 py-0.5 font-extrabold text-[#111827]">
                TIP: Install our app on your home screen right now!
              </mark>{' '}
              <span className="font-extrabold">
                Add BPHC Cab Pool via Google Chrome
                {isIos ? ' (or Safari Add to Home Screen on iPhone)' : ''}
              </span>{' '}
              for 1-tap access and reliable home-screen alerts during peak hours.
            </>
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 sm:pl-0">
        {needsAlerts && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void enableAlertsDirectly({ showIosGuideModal: true })}
            className="botanical-btn min-h-9 inline-flex items-center gap-1.5 rounded-xl bg-[#92400E] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#78350F] dark:bg-[#D97706] dark:text-[#111827] dark:hover:bg-[#F59E0B] disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{busy ? 'Enabling...' : 'Turn On Alerts Now'}</span>
          </button>
        )}

        {needsInstall && canInstall && (
          <button
            type="button"
            onClick={() => void triggerInstall()}
            className="botanical-btn min-h-9 inline-flex items-center gap-1.5 rounded-xl border border-[#92400E]/35 bg-white px-3.5 py-1.5 text-xs font-bold text-[#78350F] hover:bg-[#FFFBEB] dark:border-[#F59E0B]/40 dark:bg-[#1C170D] dark:text-[#FDE68A] dark:hover:bg-[#2E2514] whitespace-nowrap cursor-pointer"
          >
            {isIos ? (
              <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{isIos ? '3-Step iPhone Setup' : 'Install App'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
