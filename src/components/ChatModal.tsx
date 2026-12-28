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
  const sendingMsgRef = useRef(false);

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

    let disposed = false;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;
    let lastStatus = 'INITIAL';

    const mountChannel = () => {
      if (disposed) return;
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
        activeChannel = null;
      }

      activeChannel = supabase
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
        .subscribe((status) => {
          lastStatus = status;
        });
    };

    mountChannel();

    const recoverChat = () => {
      if (
        lastStatus === 'TIMED_OUT' ||
        lastStatus === 'CHANNEL_ERROR' ||
        lastStatus === 'CLOSED'
      ) {
        mountChannel();
      }
      void fetchMessages(requestId, false);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        recoverChat();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', recoverChat);

    const pollInterval = window.setInterval(() => {
      void fetchMessages(requestId, false);
    }, 5000);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', recoverChat);
      window.clearInterval(pollInterval);
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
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
    if (!chatTarget || sendingMsgRef.current) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    sendingMsgRef.current = true;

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

    sendingMsgRef.current = false;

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
      className="m-auto w-[calc(100%-1rem)] max-w-lg h-[86vh] supports-[height:100dvh]:h-[86dvh] sm:h-[640px] rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#EFF4F0] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] p-0 shadow-2xl overflow-hidden"
    >
      {chatTarget && (
        <div className="flex h-full flex-col">
          {/* Sticky Botanical Glassmorphic Chat Header */}
          <header className="shrink-0 border-b border-[rgba(71,95,78,0.14)] bg-[#F8F7F4]/95 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#14191C]/95 backdrop-blur-md px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#46604E] to-[#6D8B74] dark:from-[#4C8261] dark:to-[#6BA380] text-xs font-bold text-white shadow-xs">
                  {getInitials(chatTarget.partnerName)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1
                      id="chat-modal-title"
                      className="truncate text-sm font-bold text-[#2D3430] dark:text-[#EEF3EF]"
                    >
                      {chatTarget.partnerName}
                    </h1>
                    {chatTarget.partnerYearLabel && (
                      <span className="shrink-0 rounded-full bg-[#E1ECE4] px-2 py-0.5 text-[11px] font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                        {chatTarget.partnerYearLabel}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5">
                    {chatTarget.origin} → {chatTarget.destination}
                  </p>
                  <p className="flex items-center gap-1 text-[11px] text-[#5E6B63]/80 dark:text-[#9BA8A0]">
                    <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{formatIstDateTime(chatTarget.departureTimeIso)}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close chat"
                onClick={handleDialogClose}
                className="min-h-10 min-w-10 shrink-0 inline-flex items-center justify-center rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A5B3AA] dark:hover:bg-[#2A332F] dark:hover:text-[#EEF3EF] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Subtle Privacy Banner */}
          <div className="shrink-0 border-b border-[#C6DBC9] bg-[#E1ECE4]/80 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] px-4 py-2 text-[11px] text-[#3A5442] dark:text-[#A8CEB4] flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
            <span>
              Private chat between you and {chatTarget.partnerName}. Messages auto-delete 2 hours after this ride expires.
            </span>
          </div>

          {/* Message Feed */}
          <div
            ref={scrollContainerRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5 bg-gradient-to-b from-[#EFF4F0] to-[#EBF2EC] dark:from-[#181D20] dark:to-[#13171A]"
          >
            {loading ? (
              <div className="space-y-2.5" aria-busy="true" aria-label="Loading chat messages">
                <div className="h-10 w-2/3 rounded-2xl bg-[#F8F7F4]/90 dark:bg-[#222926] animate-pulse" />
                <div className="ml-auto h-10 w-1/2 rounded-2xl bg-[#D5E6DA]/80 dark:bg-[#2A3830] animate-pulse" />
              </div>
            ) : messages.length === 0 ? (
              <div className="my-auto py-10 flex justify-center">
                <div className="max-w-xs rounded-2xl border border-[#C6DBC9] bg-[#E1ECE4]/75 px-4 py-3 text-center text-xs leading-relaxed text-[#3A5442] shadow-2xs dark:border-[rgba(169,201,179,0.18)] dark:bg-[#232D29]/85 dark:text-[#A8CEB4]">
                  You&apos;re matched! Coordinate your pickup gate and fare split here — this chat auto-deletes 2 hours after departure.
                </div>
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
                          ? `bg-gradient-to-br from-[#46604E] to-[#5D7A66] dark:from-[#4C8261] dark:to-[#5C9672] text-white rounded-br-xs shadow-xs ${
                              msg.pending ? 'opacity-75' : ''
                            }`
                          : 'bg-[#F8F7F4] border border-[rgba(71,95,78,0.14)] text-[#2D3430] dark:bg-[#222926] dark:border-[rgba(169,201,179,0.16)] dark:text-[#EEF3EF] rounded-bl-xs shadow-2xs'
                      }`}
                    >
                      {msg.message}
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-[#5E6B63]/80 dark:text-[#9BA8A0]">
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
              className="shrink-0 border-t border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-4 py-2 text-xs text-[#B8544E] dark:text-[#E08983] flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{sendError}</span>
            </div>
          )}

          {/* Message Composer (Crisp #222926 dark input & #EEF3EF text) */}
          <form
            onSubmit={handleFormSubmit}
            className="shrink-0 border-t border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#14191C] px-3 py-3"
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
                  className="w-full max-h-28 min-h-11 resize-none rounded-2xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-3.5 py-2.5 text-sm text-[#2D3430] placeholder:text-[#5E6B63]/75 focus:border-[#46604E] focus:bg-[#F8F7F4] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:placeholder:text-[#9BA8A0] dark:focus:bg-[#222926] dark:focus:border-[#6BA380] dark:focus:ring-[#6BA380]/20"
                />
                {draft.length >= 380 && (
                  <span className="absolute right-2.5 bottom-1.5 text-[10px] text-[#5E6B63] dark:text-[#9BA8A0]">
                    {draft.length}/500
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="botanical-btn min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-2xl bg-[#46604E] px-4 text-white shadow-xs hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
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
