import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { computeAcademicYearInfo } from '../lib/academicYear';
import { formatCoTravelersLabel, formatFlexibilityBadge } from '../lib/constants';
import { supabase } from '../lib/supabase';
import { formatIstDateTime, isRideExpired } from '../lib/time';
import type { Database } from '../types/database';
import { ActiveChatTarget } from './ChatModal';

type RideRow = Database['public']['Tables']['rides']['Row'];
type RideRequestRow = Database['public']['Tables']['ride_requests']['Row'];

interface OutgoingRequestWithRide extends RideRequestRow {
  rides: Pick<
    RideRow,
    | 'id'
    | 'display_name'
    | 'origin'
    | 'destination'
    | 'departure_time'
    | 'flexibility_mins'
    | 'poster_program_code'
    | 'poster_admission_year'
    | 'status'
  > | null;
}

interface MyRidesViewProps {
  currentUserId: string;
  wakeRefreshTick?: number;
  onPostRideClick: () => void;
  onOpenChat: (target: ActiveChatTarget) => void;
  onRequestsUpdated: () => void;
  onStatusToast: (msg: string) => void;
}

export function MyRidesView({
  currentUserId,
  wakeRefreshTick = 0,
  onPostRideClick,
  onOpenChat,
  onRequestsUpdated,
  onStatusToast,
}: MyRidesViewProps) {
  const [rides, setRides] = useState<RideRow[]>([]);
  const [incomingByRide, setIncomingByRide] = useState<Record<string, RideRequestRow[]>>({});
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingRequestWithRide[]>([]);
  const [loading, setLoading] = useState(true);
  const [blooming, setBlooming] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const bloomTimerRef = useRef<number | null>(null);

  // Accept & Message Modal state
  const [acceptTarget, setAcceptTarget] = useState<{
    request: RideRequestRow;
    ride: RideRow;
  } | null>(null);
  const [firstMessage, setFirstMessage] = useState('');
  const [confirmingAccept, setConfirmingAccept] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const acceptDialogRef = useRef<HTMLDialogElement>(null);

  // Delete Ride Modal state
  const [pendingDeleteRide, setPendingDeleteRide] = useState<RideRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const loadMyRides = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);

    const [ridesRes, outgoingRes] = await Promise.all([
      supabase
        .from('rides')
        .select('*')
        .eq('user_id', currentUserId)
        .order('departure_time', { ascending: false }),
      supabase
        .from('ride_requests')
        .select(
          '*, rides(id, display_name, origin, destination, departure_time, flexibility_mins, poster_program_code, poster_admission_year, status)'
        )
        .eq('requester_id', currentUserId)
        .order('created_at', { ascending: false }),
    ]);

    if (ridesRes.error) {
      setError(ridesRes.error.message || 'Unable to load your rides.');
      setLoading(false);
      return;
    }

    const ownedRides = ridesRes.data ?? [];
    setRides(ownedRides);
    setOutgoingRequests((outgoingRes.data ?? []) as unknown as OutgoingRequestWithRide[]);

    if (ownedRides.length > 0) {
      const rideIds = ownedRides.map((r) => r.id);
      const { data: incomingData } = await supabase
        .from('ride_requests')
        .select('*')
        .in('ride_id', rideIds)
        .order('created_at', { ascending: false });

      const grouped: Record<string, RideRequestRow[]> = {};
      for (const req of incomingData ?? []) {
        if (!grouped[req.ride_id]) grouped[req.ride_id] = [];
        grouped[req.ride_id].push(req);
      }
      setIncomingByRide(grouped);
    } else {
      setIncomingByRide({});
    }

    setLoading(false);
  }, [currentUserId]);

  useEffect(() => {
    void loadMyRides();
  }, [loadMyRides]);

  useEffect(() => {
    if (wakeRefreshTick > 0) {
      void loadMyRides(true);
    }
  }, [wakeRefreshTick, loadMyRides]);

  useEffect(() => {
    return () => {
      if (bloomTimerRef.current !== null) {
        window.clearTimeout(bloomTimerRef.current);
      }
    };
  }, []);

  function triggerRefreshWithBloom() {
    if (bloomTimerRef.current !== null) {
      window.clearTimeout(bloomTimerRef.current);
    }
    setBlooming(true);
    bloomTimerRef.current = window.setTimeout(() => setBlooming(false), 550);
    void loadMyRides();
  }

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (window.scrollY <= 0 && !loading && e.touches.length === 1) {
      touchStartYRef.current = e.touches[0].clientY;
    } else {
      touchStartYRef.current = null;
    }
  }

  function handleTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (touchStartYRef.current === null || e.touches.length !== 1) return;
    if (window.scrollY > 0) {
      touchStartYRef.current = null;
      setPullDistance(0);
      return;
    }
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 8) {
      setPullDistance(Math.min(delta * 0.45, 76));
    } else {
      setPullDistance(0);
    }
  }

  function handleTouchEnd() {
    if (pullDistance >= 52 && !loading) {
      triggerRefreshWithBloom();
    }
    touchStartYRef.current = null;
    setPullDistance(0);
  }

  async function handleToggleStatus(ride: RideRow) {
    const nextStatus = ride.status === 'open' ? 'full' : 'open';
    setUpdatingId(ride.id);
    setError(null);

    const { error: updateError } = await supabase
      .from('rides')
      .update({ status: nextStatus })
      .eq('id', ride.id);

    if (updateError) {
      setError(updateError.message || 'Unable to update ride status.');
    } else {
      setRides((prev) =>
        prev.map((item) => (item.id === ride.id ? { ...item, status: nextStatus } : item))
      );
      onStatusToast(
        nextStatus === 'full'
          ? 'Ride marked as Full and hidden from search.'
          : 'Ride reopened and visible in Find a Ride.'
      );
    }
    setUpdatingId(null);
  }

  // Accept & Message flow
  function openAcceptModal(request: RideRequestRow, ride: RideRow) {
    setAcceptTarget({ request, ride });
    setFirstMessage('');
    setAcceptError(null);
    acceptDialogRef.current?.showModal();
  }

  function closeAcceptModal() {
    if (acceptDialogRef.current) {
      acceptDialogRef.current.close();
      acceptDialogRef.current.returnValue = '';
    }
    setAcceptTarget(null);
    setAcceptError(null);
  }

  async function handleConfirmAccept(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!acceptTarget || confirmingAccept) return;

    const { request, ride } = acceptTarget;
    setConfirmingAccept(true);
    setAcceptError(null);

    const { error: updateError } = await supabase
      .from('ride_requests')
      .update({ status: 'accepted' })
      .eq('id', request.id);

    if (updateError) {
      setAcceptError(updateError.message || 'Could not accept request.');
      setConfirmingAccept(false);
      return;
    }

    const trimmedMsg = firstMessage.trim();
    if (trimmedMsg) {
      await supabase.from('ride_messages').insert({
        request_id: request.id,
        sender_id: currentUserId,
        message: trimmedMsg.slice(0, 500),
      });
    }

    setIncomingByRide((prev) => ({
      ...prev,
      [ride.id]: (prev[ride.id] ?? []).map((item) =>
        item.id === request.id ? { ...item, status: 'accepted' } : item
      ),
    }));

    setConfirmingAccept(false);
    closeAcceptModal();
    onRequestsUpdated();
    onStatusToast('Matched! Private 1-on-1 chat is now open.');

    onOpenChat({
      requestId: request.id,
      rideId: ride.id,
      partnerName: request.requester_name,
      partnerYearLabel: request.requester_year_label,
      origin: ride.origin,
      destination: ride.destination,
      departureTimeIso: ride.departure_time,
    });
  }

  async function handleDeclineRequest(request: RideRequestRow) {
    if (processingReqId) return;
    setProcessingReqId(request.id);
    setError(null);

    const { error: updateError } = await supabase
      .from('ride_requests')
      .update({ status: 'declined' })
      .eq('id', request.id);

    if (updateError) {
      setError(updateError.message || 'Could not decline request.');
    } else {
      setIncomingByRide((prev) => ({
        ...prev,
        [request.ride_id]: (prev[request.ride_id] ?? []).map((item) =>
          item.id === request.id ? { ...item, status: 'declined' } : item
        ),
      }));
      onRequestsUpdated();
      onStatusToast(`Declined ${request.requester_name}'s request.`);
    }

    setProcessingReqId(null);
  }

  async function handleWithdrawOutgoing(req: OutgoingRequestWithRide) {
    if (processingReqId) return;
    setProcessingReqId(req.id);
    const { error: delError } = await supabase
      .from('ride_requests')
      .delete()
      .eq('id', req.id)
      .eq('status', 'pending');

    if (delError) {
      setError(delError.message || 'Could not withdraw request.');
    } else {
      setOutgoingRequests((prev) => prev.filter((item) => item.id !== req.id));
      onStatusToast('Pending request withdrawn.');
    }
    setProcessingReqId(null);
  }

  // Delete Ride flow
  function openDeleteDialog(ride: RideRow) {
    setPendingDeleteRide(ride);
    deleteDialogRef.current?.showModal();
  }

  async function confirmDeleteRide() {
    if (!pendingDeleteRide || deleting) return;
    setDeleting(true);
    setError(null);

    const { error: deleteError } = await supabase
      .from('rides')
      .delete()
      .eq('id', pendingDeleteRide.id);

    if (deleteError) {
      setError(deleteError.message || 'Unable to delete ride.');
    } else {
      setRides((prev) => prev.filter((item) => item.id !== pendingDeleteRide.id));
      onRequestsUpdated();
      onStatusToast('Ride, requests, and chat messages permanently deleted.');
    }

    setDeleting(false);
    setPendingDeleteRide(null);
    const dialog = deleteDialogRef.current;
    if (dialog) {
      dialog.close();
      dialog.returnValue = '';
    }
  }

  function handleDeleteDialogClose() {
    if (deleteDialogRef.current) {
      deleteDialogRef.current.returnValue = '';
    }
    setPendingDeleteRide(null);
  }

  const activeRides = rides.filter((r) => !isRideExpired(r.departure_time, r.flexibility_mins));
  const pastRides = rides.filter((r) => isRideExpired(r.departure_time, r.flexibility_mins));

  const pendingIncomingTotal = activeRides.reduce(
    (sum, ride) =>
      sum + (incomingByRide[ride.id] ?? []).filter((req) => req.status === 'pending').length,
    0
  );

  const activeOutgoing = outgoingRequests.filter(
    (req) => req.rides && !isRideExpired(req.rides.departure_time, req.rides.flexibility_mins)
  );

  function renderRideCard(ride: RideRow, isPast = false) {
    const isOpen = ride.status === 'open';
    const requests = (incomingByRide[ride.id] ?? []).filter((r) => r.status !== 'declined');
    const yearInfo = computeAcademicYearInfo(
      ride.poster_program_code,
      ride.poster_admission_year
    );

    return (
      <li
        key={ride.id}
        className={`rounded-3xl border p-5 shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)] space-y-4 ${
          isPast
            ? 'border-[rgba(71,95,78,0.10)] bg-[#F1F5F2]/80 dark:border-[rgba(169,201,179,0.16)]/70 dark:bg-[#181D20]/60'
            : 'border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF] break-words">
              {ride.origin} <span className="text-[#46604E] dark:text-[#88B899]" aria-hidden="true">→</span>{' '}
              {ride.destination}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              <span className="inline-flex items-center gap-1 font-medium text-[#333A42] dark:text-[#EEF3EF]">
                <Calendar className="h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                {formatIstDateTime(ride.departure_time)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F2] dark:bg-[#222926] px-2.5 py-0.5 font-medium">
                <Clock className="h-3 w-3 text-[#6D8B74] dark:text-[#88B899]" aria-hidden="true" />
                {formatFlexibilityBadge(ride.flexibility_mins)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E1ECE4] px-2.5 py-0.5 font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                <Users className="h-3 w-3 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                {formatCoTravelersLabel(ride.seats_available)}
              </span>
              <span className="inline-flex items-center rounded-full bg-[#F1F5F2] dark:bg-[#222926] px-2.5 py-0.5 font-medium text-[#333A42] dark:text-[#C8D6CD]">
                {yearInfo.yearLabel}
              </span>
            </div>
          </div>

          {!isPast && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                isOpen
                  ? 'bg-[#E1ECE4] text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]'
                  : 'bg-[#F1F5F2] text-[#5E6B63] border border-[rgba(71,95,78,0.14)] dark:bg-[#222926] dark:text-[#A5B3AA] dark:border-[rgba(169,201,179,0.18)]'
              }`}
            >
              {isOpen ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isOpen ? 'Open' : 'Full'}
            </span>
          )}
        </div>

        {/* Incoming Requests & Private Chats Band matching Mockup */}
        {!isPast && (
          <div className="rounded-2xl bg-[#EEF3EF] dark:bg-[#1F2629] p-3.5 sm:p-4 space-y-3">
            <p className="text-xs font-bold text-[#2D3430] dark:text-[#EEF3EF] inline-flex items-center gap-1.5">
              <Inbox className="h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
              Incoming Requests &amp; Chats ({requests.length})
            </p>

            {requests.length === 0 ? (
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                No join requests yet. You will get an email notification when someone requests.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {requests.map((req) => (
                  <li
                    key={req.id}
                    className="rounded-2xl bg-[#F8F7F4] dark:bg-[#181D20] p-3.5 shadow-[0_4px_14px_-6px_rgba(45,52,48,0.08)] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                            {req.requester_name}
                          </span>
                          <span className="rounded-full bg-[#E1ECE4] px-2 py-0.5 text-[11px] font-semibold text-[#3A5442] dark:bg-[#232D29] dark:text-[#A8CEB4]">
                            {req.requester_year_label}
                          </span>
                        </div>
                        <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] inline-flex items-center gap-1 break-all">
                          <Mail className="h-3 w-3 shrink-0 text-[#6D8B74] dark:text-[#88B899]" aria-hidden="true" />
                          <span>{req.requester_email}</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {req.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] px-2.5 py-0.5 text-[11px] font-medium text-[#5E6B63] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#222926] dark:text-[#A5B3AA]">
                            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Chat unlocks on acceptance
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold shrink-0 ${
                            req.status === 'accepted'
                              ? 'bg-[#E1ECE4] text-[#3A5442] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                              : 'bg-[#F5EFE4] text-[#7A6136] dark:bg-[#2A2419] dark:text-[#DFC592]'
                          }`}
                        >
                          {req.status === 'accepted' ? 'Accepted' : 'Pending'}
                        </span>
                      </div>
                    </div>

                    {req.intro_note && (
                      <p className="rounded-xl bg-[#F1F5F2] dark:bg-[#1F2629] px-3 py-2 text-xs text-[#333A42] dark:text-[#C8D6CD]">
                        &ldquo;{req.intro_note}&rdquo;
                      </p>
                    )}

                    {req.status === 'pending' ? (
                      <div className="space-y-2.5 pt-0.5">
                        <p className="text-[11px] text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
                          If you are interested in sharing this cab, accept the request and send your phone number (or coordinate) in the private chat. If you aren&apos;t interested, decline the request.
                        </p>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={processingReqId === req.id}
                            onClick={() => openAcceptModal(req, ride)}
                            className="botanical-btn min-h-10 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Accept &amp; Message
                          </button>

                          <button
                            type="button"
                            disabled={processingReqId === req.id}
                            onClick={() => void handleDeclineRequest(req)}
                            className="botanical-btn min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-3.5 py-2 text-xs font-semibold text-[#B8544E] hover:bg-[#F4DFDC] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] dark:hover:bg-[rgba(200,90,83,0.22)] disabled:opacity-60 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            {processingReqId === req.id ? 'Declining...' : 'Decline'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenChat({
                              requestId: req.id,
                              rideId: ride.id,
                              partnerName: req.requester_name,
                              partnerYearLabel: req.requester_year_label,
                              origin: ride.origin,
                              destination: ride.destination,
                              departureTimeIso: ride.departure_time,
                            })
                          }
                          className="botanical-btn min-h-10 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
                        >
                          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Open Chat
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className={`grid gap-2.5 pt-1 ${!isPast ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {!isPast && (
            <button
              type="button"
              disabled={updatingId === ride.id}
              onClick={() => void handleToggleStatus(ride)}
              className="botanical-btn min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-3 py-2 text-xs font-semibold text-[#2D3430] shadow-2xs hover:bg-[#E1ECE4]/70 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] disabled:opacity-60 cursor-pointer"
            >
              {isOpen ? (
                <>
                  <Users className="h-3.5 w-3.5 text-[#5E6B63] dark:text-[#A5B3AA]" aria-hidden="true" />
                  Mark as Full
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                  Reopen
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => openDeleteDialog(ride)}
            className="botanical-btn min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-3 py-2 text-xs font-semibold text-[#B8544E] hover:bg-[#F4DFDC] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] dark:hover:bg-[rgba(200,90,83,0.22)] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      </li>
    );
  }

  return (
    <div
      className="space-y-6"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {pullDistance > 16 && (
        <div
          aria-hidden="true"
          className="flex items-center justify-center overflow-hidden transition-all duration-150"
          style={{ height: `${Math.round(pullDistance * 0.55)}px` }}
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C6DBC9] bg-[#E1ECE4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] px-3 py-1 text-[11px] font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
            <RefreshCw className={`h-3 w-3 ${pullDistance >= 52 ? 'animate-spin' : ''}`} aria-hidden="true" />
            {pullDistance >= 52 ? 'Release to refresh inbox' : 'Pull down to refresh'}
          </span>
        </div>
      )}

      {/* Page Header + Refresh Pill with Unfurling Leaf Bud */}
      <div className="space-y-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#2D3430] dark:text-[#EEF3EF]">
              My Rides &amp; Inbox
            </h1>
            {pendingIncomingTotal > 0 && (
              <span className="inline-flex items-center rounded-full bg-[#46604E] dark:bg-[#4C8261] px-2.5 py-0.5 text-xs font-bold text-white">
                {pendingIncomingTotal} pending
              </span>
            )}
          </div>
          <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5">
            Review incoming requests, open private chats, and manage your posted rides.
          </p>
        </div>

        <button
          type="button"
          onClick={triggerRefreshWithBloom}
          disabled={loading}
          className="botanical-btn inline-flex items-center gap-1.5 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-3.5 py-2 text-xs font-semibold text-[#2D3430] shadow-2xs hover:bg-[#E1ECE4]/70 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] dark:hover:bg-[#222926] disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-[#5E6B63] dark:text-[#88B899] transition-transform duration-500 ${
              loading ? 'animate-spin' : blooming ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-4 py-3 text-sm text-[#B8544E] dark:text-[#E08983] flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3.5" aria-busy="true" aria-label="Loading your rides and requests">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="rounded-3xl border border-[rgba(71,95,78,0.12)] bg-[#F8F7F4]/90 dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20]/90 p-5 space-y-3 animate-pulse"
            >
              <div className="h-5 w-2/3 rounded-full bg-[#E1ECE4] dark:bg-[#232D29]" />
              <div className="h-20 rounded-2xl bg-[#F1F5F2] dark:bg-[#1F2629]" />
              <div className="flex gap-2">
                <div className="h-9 w-28 rounded-xl bg-[#E1ECE4]/70 dark:bg-[#232D29]" />
                <div className="h-9 w-20 rounded-xl bg-[#F9EBE9] dark:bg-[#2F1E1D]" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Outgoing Requests & Accepted Chats */}
          {activeOutgoing.length > 0 && (
            <section aria-labelledby="outgoing-chats-heading" className="space-y-3">
              <h2 id="outgoing-chats-heading" className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                Rides You Requested to Join ({activeOutgoing.length})
              </h2>
              <ul className="space-y-3">
                {activeOutgoing.map((req) => {
                  const ride = req.rides;
                  if (!ride) return null;
                  const posterYear = computeAcademicYearInfo(
                    ride.poster_program_code,
                    ride.poster_admission_year
                  );
                  return (
                    <li
                      key={req.id}
                      className="rounded-3xl border border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20] p-4 sm:p-5 shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                            {ride.display_name}
                          </span>
                          <span className="rounded-full bg-[#E1ECE4] dark:bg-[#232D29] px-2.5 py-0.5 text-[11px] font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
                            {posterYear.yearLabel}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[#333A42] dark:text-[#EEF3EF] break-words">
                          {ride.origin} → {ride.destination}
                        </p>
                        <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                          {formatIstDateTime(ride.departure_time)}
                        </p>
                      </div>

                      {req.status === 'accepted' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenChat({
                              requestId: req.id,
                              rideId: ride.id,
                              partnerName: ride.display_name,
                              partnerYearLabel: posterYear.yearLabel,
                              origin: ride.origin,
                              destination: ride.destination,
                              departureTimeIso: ride.departure_time,
                            })
                          }
                          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" />
                          Open Chat
                        </button>
                      ) : req.status === 'pending' ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] px-2.5 py-1 text-[11px] font-medium text-[#5E6B63] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#222926] dark:text-[#A5B3AA]">
                            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Chat unlocks on acceptance
                          </span>
                          <span className="rounded-full bg-[#F5EFE4] border border-[#E4D5B8] px-3 py-1 text-xs font-semibold text-[#7A6136] dark:bg-[#2A2419] dark:border-[#493D28] dark:text-[#DFC592]">
                            Pending
                          </span>
                          <button
                            type="button"
                            disabled={processingReqId === req.id}
                            onClick={() => void handleWithdrawOutgoing(req)}
                            className="min-h-10 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-3 py-1.5 text-xs font-medium text-[#5E6B63] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A5B3AA] dark:hover:bg-[#2A332F] cursor-pointer"
                          >
                            Withdraw
                          </button>
                        </div>
                      ) : (
                        <span className="rounded-full bg-[#F9EBE9] border border-[#E6B8B4] px-3 py-1 text-xs font-semibold text-[#B8544E] dark:bg-[rgba(200,90,83,0.14)] dark:border-[#5C312E] dark:text-[#E08983]">
                          Declined
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Posted Rides */}
          {rides.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[rgba(71,95,78,0.28)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] p-8 text-center">
              <p className="text-base font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                You haven&apos;t posted any rides yet
              </p>
              <p className="mt-1 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                Post up to 3 active upcoming rides at a time.
              </p>
              <button
                type="button"
                onClick={onPostRideClick}
                className="mt-4 min-h-11 inline-flex items-center justify-center rounded-xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
              >
                Post a Ride
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <section aria-labelledby="active-rides-heading" className="space-y-3">
                <h2 id="active-rides-heading" className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                  Your Posted Rides ({activeRides.length})
                </h2>

                {activeRides.length === 0 ? (
                  <p className="rounded-2xl border border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20] p-4 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                    No active upcoming rides posted.
                  </p>
                ) : (
                  <ul className="space-y-3.5">{activeRides.map((r) => renderRideCard(r, false))}</ul>
                )}
              </section>

              {pastRides.length > 0 && (
                <section aria-labelledby="past-rides-heading" className="space-y-3">
                  <h2 id="past-rides-heading" className="text-sm font-semibold text-[#5E6B63] dark:text-[#A5B3AA]">
                    Expired Rides ({pastRides.length})
                  </h2>
                  <p className="text-xs text-[#5E6B63] dark:text-[#9BA8A0]">
                    Expired rides (past target time + window) are permanently purged 2 hours after expiry.
                  </p>
                  <ul className="space-y-3">{pastRides.map((r) => renderRideCard(r, true))}</ul>
                </section>
              )}
            </div>
          )}
        </>
      )}

      {/* Accept & Message Modal */}
      <dialog
        ref={acceptDialogRef}
        aria-labelledby="accept-dialog-title"
        onClose={closeAcceptModal}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 id="accept-dialog-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              Accept &amp; Message
            </h1>
            {acceptTarget && (
              <p className="mt-1 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                Accepting {acceptTarget.request.requester_name} ({acceptTarget.request.requester_year_label})
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={closeAcceptModal}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#1C2A24] dark:hover:text-[#E8EFEA] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {acceptError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-3.5 py-2 text-xs text-[#B8544E] dark:text-[#E08983]"
          >
            {acceptError}
          </div>
        )}

        <form onSubmit={(e) => void handleConfirmAccept(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="accept-first-msg" className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
                First Message (optional)
              </label>
              <span className="text-xs text-[#5E6B63] dark:text-[#9BA8A0]">{firstMessage.length}/500</span>
            </div>
            <textarea
              id="accept-first-msg"
              rows={3}
              maxLength={500}
              autoFocus
              value={firstMessage}
              onChange={(e) => setFirstMessage(e.target.value)}
              placeholder="Share your WhatsApp number or say hi..."
              className="w-full rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-3.5 py-2.5 text-sm text-[#2D3430] placeholder:text-[#5E6B63]/65 shadow-2xs focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:placeholder:text-[#8EA195]"
            />
            <p className="text-[11px] text-[#5E6B63] dark:text-[#A5B3AA]">
              Only visible inside your private 1-on-1 chat. Permanently deleted 2 hours after the ride expires.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={closeAcceptModal}
              className="min-h-11 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#333A42] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={confirmingAccept}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-5 py-2 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
            >
              {confirmingAccept && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {confirmingAccept ? 'Accepting...' : 'Confirm Accept'}
            </button>
          </div>
        </form>
      </dialog>

      {/* Delete Ride Confirmation Modal */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-dialog-title"
        onClose={handleDeleteDialogClose}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] p-6 shadow-2xl"
      >
        <h1 id="delete-dialog-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
          Delete this ride?
        </h1>
        <p className="mt-2 text-sm text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
          Deleting{' '}
          <span className="font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
            {pendingDeleteRide
              ? `${pendingDeleteRide.origin} → ${pendingDeleteRide.destination}`
              : 'this ride'}
          </span>{' '}
          will immediately and permanently erase the ride post, all join requests, and all private chat messages.
        </p>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={() => {
              deleteDialogRef.current?.close('cancel');
            }}
            className="min-h-11 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#333A42] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void confirmDeleteRide()}
            className="min-h-11 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-4 py-2 text-sm font-semibold text-[#B8544E] hover:bg-[#F4DFDC] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] dark:hover:bg-[rgba(200,90,83,0.22)] disabled:opacity-60 cursor-pointer"
          >
            {deleting ? 'Deleting...' : 'Delete Ride'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
