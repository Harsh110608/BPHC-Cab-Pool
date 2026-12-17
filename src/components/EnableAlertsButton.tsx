import { Bell, BellOff, BellRing, Loader2 } from 'lucide-react';
import { usePushAlerts } from '../context/PushAlertsContext';

interface EnableAlertsButtonProps {
  compactOnMobile?: boolean;
}

export function EnableAlertsButton({ compactOnMobile = false }: EnableAlertsButtonProps) {
  const { status, busy, handleAlertAction } = usePushAlerts();

  if (status === 'unsupported') return null;

  const label =
    status === 'enabled'
      ? 'Alerts On'
      : status === 'blocked'
        ? 'Blocked in Browser Settings'
        : 'Enable Alerts';

  const shortMobileLabel =
    status === 'enabled' ? 'Alerts On' : status === 'blocked' ? 'Blocked' : 'Alerts';

  const buttonClasses =
    status === 'enabled'
      ? 'border-emerald-200/90 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700/70 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/70'
      : status === 'blocked'
        ? 'border-amber-200/90 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60'
        : 'border-slate-200/90 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-800';

  return (
    <button
      type="button"
      disabled={busy}
      aria-pressed={status === 'enabled'}
      aria-label={label}
      title={label}
      onClick={() => void handleAlertAction()}
      className={`min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-2 text-xs font-semibold shadow-2xs transition whitespace-nowrap cursor-pointer disabled:opacity-60 shrink-0 ${buttonClasses}`}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
      ) : status === 'enabled' ? (
        <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : status === 'blocked' ? (
        <BellOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Bell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      {compactOnMobile ? (
        <>
          <span className="hidden md:inline">{label}</span>
          <span className="hidden sm:inline md:hidden">{shortMobileLabel}</span>
        </>
      ) : (
        <span>{label}</span>
      )}
    </button>
  );
}
