import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Lightbulb,
  Loader2,
  RefreshCw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatIstNotificationTime, formatRelativeTime } from '../lib/time';
import type { Database } from '../types/database';

type SuggestionRow = Database['public']['Tables']['feature_suggestions']['Row'];

interface SuggestionInboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCountChange: (openCount: number) => void;
  onStatusToast: (msg: string) => void;
}

export function SuggestionInboxModal({
  isOpen,
  onClose,
  onCountChange,
  onStatusToast,
}: SuggestionInboxModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [suggestions, setSuggestions] = useState<SuggestionRow[]>([]);
  const [filter, setFilter] = useState<'open' | 'reviewed'>('open');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleCopyEmail(itemId: string, email: string) {
    void navigator.clipboard
      ?.writeText(email)
      .then(() => {
        setCopiedId(itemId);
        window.setTimeout(() => {
          setCopiedId((prev) => (prev === itemId ? null : prev));
        }, 2000);
      })
      .catch(() => {});
  }

  const loadSuggestions = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await supabase
      .from('feature_suggestions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (fetchError) {
      setError(fetchError.message || 'Unable to load suggestions.');
      setLoading(false);
      return;
    }

    const rows = data ?? [];
    setSuggestions(rows);
    onCountChange(rows.filter((r) => r.status === 'open').length);
    setLoading(false);
  }, [onCountChange]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      void loadSuggestions();
    } else if (!isOpen && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [isOpen, loadSuggestions]);

  function handleClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
  }

  async function handleMarkReviewed(item: SuggestionRow) {
    setBusyId(item.id);
    const { error: updateError } = await supabase
      .from('feature_suggestions')
      .update({ status: 'reviewed' })
      .eq('id', item.id);

    if (updateError) {
      onStatusToast(updateError.message || 'Could not update suggestion status.');
      setBusyId(null);
      return;
    }

    setSuggestions((prev) => {
      const next = prev.map((r) => (r.id === item.id ? { ...r, status: 'reviewed' } : r));
      onCountChange(next.filter((r) => r.status === 'open').length);
      return next;
    });
    setBusyId(null);
    onStatusToast('Suggestion marked reviewed.');
  }

  async function handleDelete(item: SuggestionRow) {
    setBusyId(item.id);
    const { error: deleteError } = await supabase
      .from('feature_suggestions')
      .delete()
      .eq('id', item.id);

    if (deleteError) {
      onStatusToast(deleteError.message || 'Could not delete suggestion.');
      setBusyId(null);
      return;
    }

    setSuggestions((prev) => {
      const next = prev.filter((r) => r.id !== item.id);
      onCountChange(next.filter((r) => r.status === 'open').length);
      return next;
    });
    setBusyId(null);
    onStatusToast('Suggestion deleted.');
  }

  const openCount = suggestions.filter((r) => r.status === 'open').length;
  const reviewedCount = suggestions.filter((r) => r.status === 'reviewed').length;
  const visibleSuggestions = suggestions.filter((r) => r.status === filter);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="suggestion-inbox-title"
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
              <Lightbulb className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id="suggestion-inbox-title" className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                Student Suggestions
              </h1>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                {openCount} new • {reviewedCount} reviewed
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadSuggestions()}
              disabled={loading}
              aria-label="Refresh suggestions"
              className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F1F5F2] text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A5B3AA] dark:hover:text-[#EEF3EF] cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>

            <button
              type="button"
              autoFocus
              aria-label="Close suggestions inbox"
              onClick={handleClose}
              className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="shrink-0 border-b border-[rgba(71,95,78,0.1)] dark:border-[rgba(169,201,179,0.1)] px-5 py-2.5 flex items-center gap-2 bg-[#F1F5F2]/70 dark:bg-[#13171A]/70">
          {(['open', 'reviewed'] as const).map((tab) => {
            const active = filter === tab;
            const count = tab === 'open' ? openCount : reviewedCount;
            const label = tab === 'open' ? 'New' : 'Reviewed';
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`botanical-btn min-h-9 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-[#46604E] text-white dark:bg-[#4C8261]'
                    : 'text-[#5E6B63] hover:bg-[#E1ECE4]/70 hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926]'
                }`}
              >
                <span>{label}</span>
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
          ) : visibleSuggestions.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                No {filter === 'open' ? 'new' : 'reviewed'} suggestions yet
              </p>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                {filter === 'open'
                  ? 'Ideas shared by BPHC students will appear here.'
                  : 'Reviewed suggestions will show up here.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {visibleSuggestions.map((item) => {
                const busy = busyId === item.id;
                return (
                  <li
                    key={item.id}
                    className="rounded-2xl border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2]/80 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] p-4 space-y-2.5"
                  >
                    {(item.reporter_name || item.reporter_email) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[rgba(71,95,78,0.1)] dark:border-[rgba(169,201,179,0.1)]">
                        <div className="flex items-center gap-2 min-w-0">
                          <User className="h-3.5 w-3.5 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                          <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                            {item.reporter_name && (
                              <span className="font-semibold text-[#2D3430] dark:text-[#EEF3EF] truncate">
                                {item.reporter_name}
                              </span>
                            )}
                            {item.reporter_email && (
                              <span className="text-[#5E6B63] dark:text-[#A5B3AA] break-all">
                                {item.reporter_email}
                              </span>
                            )}
                          </div>
                        </div>
                        {item.reporter_email && (
                          <button
                            type="button"
                            onClick={() => handleCopyEmail(item.id, item.reporter_email!)}
                            aria-label={`Copy reporter email ${item.reporter_email}`}
                            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-2 py-1 text-[11px] font-medium text-[#3A5442] hover:bg-[#E1ECE4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A8CEB4] dark:hover:bg-[#2A332F] cursor-pointer"
                          >
                            {copiedId === item.id ? (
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
                      {item.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5E6B63] dark:text-[#A5B3AA]">
                      {item.current_screen && (
                        <span className="inline-flex items-center rounded-full bg-[#E1ECE4] px-2 py-0.5 font-medium text-[#3A5442] dark:bg-[#232D29] dark:text-[#A8CEB4]">
                          {item.current_screen}
                        </span>
                      )}
                      <span title={formatIstNotificationTime(item.created_at)}>
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {item.status === 'open' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleMarkReviewed(item)}
                          className="botanical-btn min-h-9 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-3 py-1.5 text-xs font-semibold text-[#F8F7F4] hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>Mark Reviewed</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(item)}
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
