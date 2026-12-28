import { useEffect, useRef } from 'react';
import { Bell, BellOff, Loader2, PlusSquare, Share, Smartphone, X } from 'lucide-react';

export type NotificationPromptMode = 'offer' | 'ios_guide' | 'blocked';

interface NotificationPromptModalProps {
  isOpen: boolean;
  mode: NotificationPromptMode;
  busy: boolean;
  onTurnOnAlerts: () => void;
  onDismissSnooze: () => void;
}

export function NotificationPromptModal({
  isOpen,
  mode,
  busy,
  onTurnOnAlerts,
  onDismissSnooze,
}: NotificationPromptModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="jit-notif-prompt-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onDismissSnooze();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current && !busy) {
          onDismissSnooze();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] p-6 text-[#2D3430] shadow-[0_18px_44px_-12px_rgba(45,52,48,0.2)] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#3A5442] dark:bg-[#222926] dark:text-[#88B899]">
            {mode === 'ios_guide' ? (
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            ) : mode === 'blocked' ? (
              <BellOff className="h-5 w-5 text-[#B8544E] dark:text-[#E08983]" aria-hidden="true" />
            ) : (
              <Bell className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h1
              id="jit-notif-prompt-title"
              className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF]"
            >
              {mode === 'ios_guide'
                ? 'Get instant alerts on iPhone'
                : mode === 'blocked'
                  ? 'Alerts are blocked on this device'
                  : "Don't miss your cab match"}
            </h1>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              {mode === 'ios_guide'
                ? 'Quick 3-step Safari setup'
                : mode === 'blocked'
                  ? 'Browser notification permission'
                  : 'Real-time ride updates'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          aria-label="Close notification prompt"
          onClick={onDismissSnooze}
          className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4]/60 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] disabled:opacity-50 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {mode === 'ios_guide' ? (
        <>
          <ol className="mt-4 space-y-2.5 text-xs text-[#2D3430] dark:text-[#EEF3EF]">
            <li className="flex items-start gap-2.5 rounded-2xl border border-[#475F4E]/15 bg-[#F1F5F2] p-3 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]">
              <Share className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
              <span>
                1. Tap the <strong>Share</strong> icon (square with upward arrow) at the bottom of Safari.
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
                3. Open <strong>BPHC Cab Pool</strong> from your Home Screen icon and enable alerts in Settings.
              </span>
            </li>
          </ol>

          <p className="mt-3 text-xs text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
            Your BITS email alerts will notify you in the meantime.
          </p>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              autoFocus
              onClick={onDismissSnooze}
              className="botanical-btn min-h-11 rounded-2xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </>
      ) : mode === 'blocked' ? (
        <>
          <p className="mt-4 text-xs sm:text-sm text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
            Browser alerts are currently blocked in your phone or site settings, so BITS email alerts will notify you instead.
          </p>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              autoFocus
              onClick={onDismissSnooze}
              className="botanical-btn min-h-11 rounded-2xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-3.5 text-sm text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
            Turn on instant phone alerts so you&apos;re pinged the second someone requests, accepts, or messages about this ride.
          </p>

          <div className="mt-5 flex flex-col sm:flex-row-reverse items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              disabled={busy}
              autoFocus
              onClick={onTurnOnAlerts}
              className="botanical-btn min-h-11 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-[#F8F7F4] shadow-sm hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{busy ? 'Turning On...' : 'Turn On Instant Alerts'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDismissSnooze}
              className="min-h-11 rounded-2xl px-4 py-2.5 text-sm font-medium text-[#5E6B63] transition hover:bg-[#E1ECE4]/60 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] disabled:opacity-50 cursor-pointer"
            >
              Not now
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
