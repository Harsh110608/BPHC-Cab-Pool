import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bug, Loader2, Send, X } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface BugReportModalProps {
  isOpen: boolean;
  userId: string;
  currentScreen: string;
  onSubmitted: (toastMessage: string) => void;
  onClose: () => void;
}

function getDeviceSummary(): string {
  if (typeof window === 'undefined') return 'Unknown';
  const ua = window.navigator.userAgent;

  const isIpadOs =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  const os = /iPhone|iPod/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua) || isIpadOs
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Mac OS X/i.test(ua)
            ? 'macOS'
            : /Linux/i.test(ua)
              ? 'Linux'
              : 'Device';

  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /CriOS|Chrome/i.test(ua)
      ? 'Chrome'
      : /FxiOS|Firefox/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : 'Browser';

  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

  const mode = standalone ? ' (PWA)' : '';
  const width = Math.round(window.innerWidth || 0);
  return width > 0 ? `${os} • ${browser}${mode} • ${width}px` : `${os} • ${browser}${mode}`;
}

export function BugReportModal({
  isOpen,
  userId,
  currentScreen,
  onSubmitted,
  onClose,
}: BugReportModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setError(null);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [isOpen]);

  function handleClose() {
    if (submitting) return;
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    setError(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    const trimmed = message.trim();
    if (trimmed.length < 3) {
      setError('Please describe what went wrong (at least 3 characters).');
      return;
    }

    setSubmitting(true);
    setError(null);

    const { error: insertError } = await supabase.from('bug_reports').insert({
      user_id: userId,
      message: trimmed.slice(0, 1000),
      current_screen: currentScreen.slice(0, 120),
      device_info: getDeviceSummary().slice(0, 200),
    });

    if (insertError) {
      setError(insertError.message || 'Unable to submit bug report. Please try again.');
      setSubmitting(false);
      return;
    }

    setMessage('');
    setSubmitting(false);
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
    onSubmitted('Thanks! Glitch reported.');
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="bug-report-title"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] p-6 text-[#2D3430] shadow-2xl dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#3A5442] dark:bg-[#222926] dark:text-[#88B899]">
            <Bug className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="bug-report-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              Report a Glitch
            </h1>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              Spotted something broken? Describe it briefly below and I&apos;ll fix it ASAP.
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label="Close bug report dialog"
          onClick={handleClose}
          className="min-h-10 min-w-10 shrink-0 inline-flex items-center justify-center rounded-xl text-[#5E6B63] transition-colors hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="mt-4 space-y-3">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-3 py-2 text-xs text-[#B8544E] dark:text-[#E08983] flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="bug-report-textarea" className="sr-only">
              Describe the glitch
            </label>
            <span className="text-[11px] text-[#5E6B63] dark:text-[#9BA8A0]">
              Screen: {currentScreen}
            </span>
            <span className="text-[11px] text-[#5E6B63] dark:text-[#9BA8A0]">
              {message.length}/1000
            </span>
          </div>
          <textarea
            id="bug-report-textarea"
            rows={4}
            maxLength={1000}
            autoFocus
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What went wrong? (e.g., button not working, screen cut off...)"
            className="w-full rounded-2xl border border-[rgba(71,95,78,0.18)] bg-[#F1F5F2] px-3.5 py-2.5 text-sm text-[#2D3430] placeholder:text-[#5E6B63]/65 focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.2)] dark:bg-[#101915] dark:text-[#E8EFEA] dark:placeholder:text-[#8EA195]"
          />
        </div>

        <div className="pt-1 flex justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handleClose}
            className="botanical-btn min-h-11 rounded-2xl border border-[rgba(71,95,78,0.18)] bg-[#F1F5F2] px-4 py-2 text-xs font-semibold text-[#333A42] hover:bg-[#E1ECE4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="botanical-btn min-h-11 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#46604E] px-5 py-2 text-xs sm:text-sm font-semibold text-[#F8F7F4] shadow-sm hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{submitting ? 'Sending...' : 'Submit Report'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
