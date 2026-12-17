import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Calendar, Lock, Send, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatIstDateTime, formatIstTimeOnly } from '../lib/time';
import type { Database } from '../types/database';

type MessageRow = Database['public']['Tables']['ride_messages']['Row'];

export interface ActiveChatTarget {
  requestId: string;
  rideId: string;
  partnerName: string;
  partnerYearLabel?: string;
  origin: string;
  destination: string;
  departureTimeIso: string;
}

interface ChatModalProps {
  chatTarget: ActiveChatTarget | null;
  currentUserId: string;
  onClose: () => void;
}

interface UiMessage extends MessageRow {
  pending?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return 'BP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function ChatModal({ chatTarget, currentUserId, onClose }: ChatModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);

  const mergeServerMessages = useCallback((incoming: MessageRow[]) => {
    setMessages((prev) => {
      const pendingMessages = prev.filter((m) => m.pending);
      const byId = new Map<string, UiMessage>();
      for (const msg of incoming) {
        byId.set(msg.id, msg);
      }
      const merged = Array.from(byId.values()).sort(
        (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
      );
      return [...merged, ...pendingMessages];
    });
  }, []);

  const fetchMessages = useCallback(
    async (requestId: string, showSpinner: boolean) => {
      if (showSpinner) setLoading(true);
      const { data, error } = await supabase
        .from('ride_messages')
        .select('*')
        .eq('request_id', requestId)
        .order('created_at', { ascending: true })
        .limit(200);

      if (!error && data) {
        mergeServerMessages(data);
      }
      if (showSpinner) setLoading(false);
    },
    [mergeServerMessages]
  );

  // Manage native modal lifecycle, Realtime subscription, and 5s fallback polling
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!chatTarget) {
      if (dialog.open) {
        dialog.close();
        dialog.returnValue = '';
      }
      setMessages([]);
      setDraft('');
      setSendError(null);
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    const requestId = chatTarget.requestId;
    setMessages([]);
    setSendError(null);
    void fetchMessages(requestId, true);

    const channel = supabase
      .channel(`ride-chat-${requestId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ride_messages',
          filter: `request_id=eq.${requestId}`,
        },
        (payload) => {
          const inserted = payload.new as MessageRow;
          setMessages((prev) => {
            if (prev.some((m) => m.id === inserted.id)) return prev;
            // Remove matching optimistic message from same sender if just confirmed
            const withoutMatchedOptimistic = prev.filter(
              (m) =>
                !(
                  m.pending &&
                  m.sender_id === inserted.sender_id &&
                  m.message === inserted.message
                )
            );
            return [...withoutMatchedOptimistic, inserted];
          });
        }
      )
      .subscribe();

    const pollInterval = window.setInterval(() => {
      void fetchMessages(requestId, false);
    }, 5000);

    return () => {
      window.clearInterval(pollInterval);
      void supabase.removeChannel(channel);
    };
  }, [chatTarget, fetchMessages]);

  // Smooth auto-scroll on new messages
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  function handleDialogClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
  }

  async function submitMessage() {
    if (!chatTarget) return;
    const trimmed = draft.trim();
    if (!trimmed) return;

    const textToSend = trimmed.slice(0, 500);
    const tempId = `opt-${crypto.randomUUID()}`;
    const optimisticRow: UiMessage = {
      id: tempId,
      request_id: chatTarget.requestId,
      sender_id: currentUserId,
      message: textToSend,
      created_at: new Date().toISOString(),
      pending: true,
    };

    // Instant optimistic UI update
    setSendError(null);
    setDraft('');
    setMessages((prev) => [...prev, optimisticRow]);
    inputRef.current?.focus();

    const { data, error } = await supabase
      .from('ride_messages')
      .insert({
        request_id: chatTarget.requestId,
        sender_id: currentUserId,
        message: textToSend,
      })
      .select()
      .single();

    if (error || !data) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(textToSend);
      setSendError(error?.message || 'Message could not be sent.');
      return;
    }

    setMessages((prev) => {
      const withoutTemp = prev.filter((m) => m.id !== tempId);
      if (withoutTemp.some((m) => m.id === data.id)) return withoutTemp;
      return [...withoutTemp, data];
    });
  }

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitMessage();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submitMessage();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="chat-modal-title"
      onClose={handleDialogClose}
      className="m-auto w-[calc(100%-1rem)] max-w-lg h-[86dvh] sm:h-[640px] rounded-3xl border border-slate-200/90 bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 p-0 shadow-2xl overflow-hidden"
    >
      {chatTarget && (
        <div className="flex h-full flex-col">
          {/* Sticky Glassmorphic Chat Header */}
          <header className="shrink-0 border-b border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-950/90 backdrop-blur-md px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 text-xs font-bold text-white shadow-xs">
                  {getInitials(chatTarget.partnerName)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1
                      id="chat-modal-title"
                      className="truncate text-sm font-bold text-slate-900 dark:text-white"
                    >
                      {chatTarget.partnerName}
                    </h1>
                    {chatTarget.partnerYearLabel && (
                      <span className="shrink-0 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 border border-teal-200/70 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800">
                        {chatTarget.partnerYearLabel}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                    {chatTarget.origin} → {chatTarget.destination}
                  </p>
                  <p className="flex items-center gap-1 text-[11px] text-slate-400">
                    <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{formatIstDateTime(chatTarget.departureTimeIso)}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close chat"
                onClick={handleDialogClose}
                className="min-h-10 min-w-10 shrink-0 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Subtle Privacy Banner */}
          <div className="shrink-0 border-b border-emerald-200/70 bg-emerald-50/80 dark:border-emerald-800/50 dark:bg-emerald-950/40 px-4 py-2 text-[11px] text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <span>
              Private chat between you and {chatTarget.partnerName}. Messages auto-delete automatically when this ride expires.
            </span>
          </div>

          {/* Message Feed */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5 bg-gradient-to-b from-slate-50 to-slate-100/60 dark:from-slate-900 dark:to-slate-950"
          >
            {loading ? (
              <div className="space-y-2.5" aria-busy="true" aria-label="Loading chat messages">
                <div className="h-10 w-2/3 rounded-2xl bg-white/80 dark:bg-slate-800 animate-pulse" />
                <div className="ml-auto h-10 w-1/2 rounded-2xl bg-teal-100/70 dark:bg-teal-900/40 animate-pulse" />
              </div>
            ) : messages.length === 0 ? (
              <div className="my-auto py-12 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Private chat is ready
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Say hi, share your pickup spot, or drop your WhatsApp number to coordinate the cab.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.sender_id === currentUserId;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap transition-opacity ${
                        isMine
                          ? `bg-gradient-to-br from-teal-700 to-emerald-600 text-white rounded-br-xs shadow-xs ${
                              msg.pending ? 'opacity-75' : ''
                            }`
                          : 'bg-white border border-slate-200/80 text-slate-900 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 rounded-bl-xs shadow-2xs'
                      }`}
                    >
                      {msg.message}
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-slate-400 dark:text-slate-500">
                      {msg.pending ? 'Sending...' : formatIstTimeOnly(msg.created_at)}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {sendError && (
            <div
              role="alert"
              className="shrink-0 border-t border-red-200 bg-red-50 dark:border-rose-800/60 dark:bg-rose-950/60 px-4 py-2 text-xs text-red-800 dark:text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{sendError}</span>
            </div>
          )}

          {/* Message Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="shrink-0 border-t border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950 px-3 py-3"
          >
            <div className="flex items-end gap-2">
              <div className="relative flex-1">
                <label htmlFor="chat-message-input" className="visually-hidden">
                  Type a message
                </label>
                <textarea
                  ref={inputRef}
                  id="chat-message-input"
                  rows={1}
                  maxLength={500}
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Write a message or share your phone number..."
                  className="w-full max-h-28 min-h-11 resize-none rounded-2xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:border-teal-700 focus:bg-white focus:ring-2 focus:ring-teal-500/20 dark:border-white/15 dark:bg-[#0F172A] dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:bg-[#0F172A] dark:focus:border-emerald-400 dark:focus:ring-emerald-400/20"
                />
                {draft.length >= 380 && (
                  <span className="absolute right-2.5 bottom-1.5 text-[10px] text-slate-400">
                    {draft.length}/500
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-2xl bg-gradient-to-r from-teal-700 to-emerald-600 px-4 text-white shadow-xs transition hover:brightness-105 active:scale-95 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      )}
    </dialog>
  );
}
