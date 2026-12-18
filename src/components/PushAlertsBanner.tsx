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
      className="rounded-2xl border border-[rgba(71,95,78,0.16)] bg-[#F1F5F2] px-4 py-3 text-xs text-[#2D3430] shadow-2xs dark:border-[#2B3D34] dark:bg-[#1A2620] dark:text-[#E8EFEA] flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {status === 'blocked' ? (
          <BellOff className="h-4 w-4 shrink-0 text-[#B8544E] dark:text-[#E08983] mt-0.5" aria-hidden="true" />
        ) : (
          <Bell className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#7EA88B] mt-0.5" aria-hidden="true" />
        )}
        <p className="leading-relaxed text-[#5E6B63] dark:text-[#9EB0A4]">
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
          className="min-h-9 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4E745B] dark:hover:bg-[#5E886D] disabled:opacity-60 cursor-pointer"
        >
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {status === 'blocked' ? 'Blocked in Browser Settings' : 'Enable Alerts'}
        </button>

        <button
          type="button"
          aria-label="Dismiss alert prompt"
          onClick={dismissBanner}
          className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#8EA195] dark:hover:bg-[#24362E] dark:hover:text-[#E8EFEA] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
