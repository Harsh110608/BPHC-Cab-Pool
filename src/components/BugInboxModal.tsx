import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatIstNotificationTime, formatRelativeTime } from '../lib/time';
import type { Database } from '../types/database';

type BugReportRow = Database['public']['Tables']['bug_reports']['Row'];

interface BugInboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCountChange: (openCount: number) => void;
  onStatusToast: (msg: string) => void;
}

export function BugInboxModal({
  isOpen,
  onClose,
  onCountChange,
  onStatusToast,
}: BugInboxModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [reports, setReports] = useState<BugReportRow[]>([]);
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleCopyEmail(bugId: string, email: string) {
    void navigator.clipboard
      ?.writeText(email)
      .then(() => {
        setCopiedId(bugId);
        window.setTimeout(() => {
          setCopiedId((prev) => (prev === bugId ? null : prev));
        }, 2000);
      })
      .catch(() => {});
  }

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await supabase
      .from('bug_reports')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (fetchError) {
      setError(fetchError.message || 'Unable to load bug reports.');
      setLoading(false);
      return;
    }

    const rows = data ?? [];
    setReports(rows);
    onCountChange(rows.filter((r) => r.status === 'open').length);
    setLoading(false);
  }, [onCountChange]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      void loadReports();
    } else if (!isOpen && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [isOpen, loadReports]);

  function handleClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
  }

  async function handleMarkResolved(bug: BugReportRow) {
    setBusyId(bug.id);
    const { error: updateError } = await supabase
      .from('bug_reports')
      .update({ status: 'resolved' })
      .eq('id', bug.id);

    if (updateError) {
      onStatusToast(updateError.message || 'Could not update bug status.');
      setBusyId(null);
      return;
    }

    setReports((prev) => {
      const next = prev.map((r) => (r.id === bug.id ? { ...r, status: 'resolved' } : r));
      onCountChange(next.filter((r) => r.status === 'open').length);
      return next;
    });
    setBusyId(null);
    onStatusToast('Bug marked resolved.');
  }

  async function handleDelete(bug: BugReportRow) {
    setBusyId(bug.id);
    const { error: deleteError } = await supabase
      .from('bug_reports')
      .delete()
      .eq('id', bug.id);

    if (deleteError) {
      onStatusToast(deleteError.message || 'Could not delete bug report.');
      setBusyId(null);
      return;
    }

    setReports((prev) => {
      const next = prev.filter((r) => r.id !== bug.id);
      onCountChange(next.filter((r) => r.status === 'open').length);
      return next;
    });
    setBusyId(null);
    onStatusToast('Bug report deleted.');
  }

  const openCount = reports.filter((r) => r.status === 'open').length;
  const resolvedCount = reports.filter((r) => r.status === 'resolved').length;
  const visibleReports = reports.filter((r) => r.status === filter);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="bug-inbox-title"
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-xl max-h-[86dvh] rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] p-0 text-[#2D3430] shadow-2xl dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] overflow-hidden"
    >
      <div className="flex max-h-[86dvh] flex-col">
        <header className="shrink-0 border-b border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.14)] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E1ECE4] text-[#3A5442] dark:bg-[#222926] dark:text-[#88B899]">
              <Bug className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id="bug-inbox-title" className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                Admin Bug Inbox
              </h1>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                {openCount} open • {resolvedCount} resolved
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadReports()}
              disabled={loading}
              aria-label="Refresh bug reports"
              className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F1F5F2] text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A5B3AA] dark:hover:text-[#EEF3EF] cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>

            <button
              type="button"
              autoFocus
              aria-label="Close bug inbox"
              onClick={handleClose}
              className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="shrink-0 border-b border-[rgba(71,95,78,0.1)] dark:border-[rgba(169,201,179,0.1)] px-5 py-2.5 flex items-center gap-2 bg-[#F1F5F2]/70 dark:bg-[#13171A]/70">
          {(['open', 'resolved'] as const).map((tab) => {
            const active = filter === tab;
            const count = tab === 'open' ? openCount : resolvedCount;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`botanical-btn min-h-9 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                  active
                    ? 'bg-[#46604E] text-white dark:bg-[#4C8261]'
                    : 'text-[#5E6B63] hover:bg-[#E1ECE4]/70 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926]'
                }`}
              >
                <span>{tab}</span>
                <span
                  className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-[#E1ECE4] text-[#3A5442] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-3.5 py-2.5 text-xs text-[#B8544E] dark:text-[#E08983] flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-24 rounded-2xl bg-[#F1F5F2] dark:bg-[#222926] animate-pulse"
                />
              ))}
            </div>
          ) : visibleReports.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                No {filter} bug reports
              </p>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                {filter === 'open'
                  ? 'All student-reported glitches have been handled.'
                  : 'Resolved reports will show up here.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {visibleReports.map((bug) => {
                const busy = busyId === bug.id;
                return (
                  <li
                    key={bug.id}
                    className="rounded-2xl border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2]/80 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] p-4 space-y-2.5"
                  >
                    {(bug.reporter_name || bug.reporter_email) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[rgba(71,95,78,0.1)] dark:border-[rgba(169,201,179,0.1)]">
                        <div className="flex items-center gap-2 min-w-0">
                          <User className="h-3.5 w-3.5 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                            {bug.reporter_name && (
                              <span className="font-semibold text-[#2D3430] dark:text-[#EEF3EF] truncate">
                                {bug.reporter_name}
                              </span>
                            )}
                            {bug.reporter_email && (
                              <span className="text-[#5E6B63] dark:text-[#A5B3AA] break-all">
                                {bug.reporter_email}
                              </span>
                            )}
                          </div>
                        </div>
                        {bug.reporter_email && (
                          <button
                            type="button"
                            onClick={() => handleCopyEmail(bug.id, bug.reporter_email!)}
                            aria-label={`Copy reporter email ${bug.reporter_email}`}
                            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-2 py-1 text-[11px] font-medium text-[#3A5442] hover:bg-[#E1ECE4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A8CEB4] dark:hover:bg-[#2A332F] cursor-pointer"
                          >
                            {copiedId === bug.id ? (
                              <>
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" aria-hidden="true" />
                                <span>Copy email</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}

                    <p className="text-sm text-[#2D3430] dark:text-[#EEF3EF] whitespace-pre-wrap break-words leading-snug">
                      {bug.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5E6B63] dark:text-[#A5B3AA]">
                      {bug.current_screen && (
                        <span className="inline-flex items-center rounded-full bg-[#E1ECE4] px-2 py-0.5 font-medium text-[#3A5442] dark:bg-[#232D29] dark:text-[#A8CEB4]">
                          {bug.current_screen}
                        </span>
                      )}
                      {bug.device_info && <span>{bug.device_info}</span>}
                      <span title={formatIstNotificationTime(bug.created_at)}>
                        {formatRelativeTime(bug.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {bug.status === 'open' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleMarkResolved(bug)}
                          className="botanical-btn min-h-9 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-3 py-1.5 text-xs font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>Mark Resolved</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(bug)}
                        className="botanical-btn min-h-9 inline-flex items-center gap-1 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-3 py-1.5 text-xs font-semibold text-[#B8544E] hover:bg-[#F4DFDC] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] dark:hover:bg-[rgba(200,90,83,0.22)] disabled:opacity-60 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  );
}
