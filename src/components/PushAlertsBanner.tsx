import { Bell, BellOff, Loader2, X } from 'lucide-react';
import { usePushAlerts } from '../context/PushAlertsContext';

interface PushAlertsBannerProps {
  contextText?: string;
}

export function PushAlertsBanner({
  contextText = 'Get instant push notifications when someone requests your ride or accepts your join request.',
}: PushAlertsBannerProps) {
  const { status, busy, bannerDismissed, dismissBanner, handleAlertAction } = usePushAlerts();

  if (status === 'enabled' || status === 'unsupported' || bannerDismissed) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Push notification alerts"
      className="rounded-2xl border border-teal-200/80 bg-teal-50/85 px-4 py-3 text-xs text-teal-950 shadow-2xs dark:border-teal-800/70 dark:bg-teal-950/50 dark:text-teal-100 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {status === 'blocked' ? (
          <BellOff className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300 mt-0.5" aria-hidden="true" />
        ) : (
          <Bell className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
        )}
        <p className="leading-relaxed">
          {status === 'blocked'
            ? 'Push alerts are currently Blocked in Browser Settings. Allow notifications in site settings to get instant cab updates.'
            : contextText}
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleAlertAction()}
          className="min-h-9 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {status === 'blocked' ? 'Blocked in Browser Settings' : 'Enable Alerts'}
        </button>

        <button
          type="button"
          aria-label="Dismiss alert prompt"
          onClick={dismissBanner}
          className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-teal-800/70 hover:bg-teal-100 hover:text-teal-950 dark:text-teal-300/70 dark:hover:bg-teal-900/60 dark:hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
