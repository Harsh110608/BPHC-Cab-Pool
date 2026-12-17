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
import { formatIstDateTime } from '../lib/time';
import type { Database } from '../types/database';
import type { ActiveChatTarget } from './ChatModal';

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
    | 'poster_program_code'
    | 'poster_admission_year'
    | 'status'
  > | null;
}

interface MyRidesViewProps {
  currentUserId: string;
  onPostRideClick: () => void;
  onOpenChat: (target: ActiveChatTarget) => void;
  onRequestsUpdated: () => void;
  onStatusToast: (msg: string) => void;
}

export function MyRidesView({
  currentUserId,
  onPostRideClick,
  onOpenChat,
  onRequestsUpdated,
  onStatusToast,
}: MyRidesViewProps) {
  const [rides, setRides] = useState<RideRow[]>([]);
  const [incomingByRide, setIncomingByRide] = useState<Record<string, RideRequestRow[]>>({});
  const [outgoingRequests, setOutgoingRequests] = useState<OutgoingRequestWithRide[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);

  const [acceptTarget, setAcceptTarget] = useState<{
    request: RideRequestRow;
    ride: RideRow;
  } | null>(null);
  const [firstMessage, setFirstMessage] = useState('');
  const [confirmingAccept, setConfirmingAccept] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const acceptDialogRef = useRef<HTMLDialogElement>(null);

  const [pendingDeleteRide, setPendingDeleteRide] = useState<RideRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const loadMyRides = useCallback(async () => {
    setLoading(true);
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
          '*, rides(id, display_name, origin, destination, departure_time, poster_program_code, poster_admission_year, status)'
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
    if (!acceptTarget) return;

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
    onStatusToast(`Accepted ${request.requester_name}'s request!`);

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

  function openDeleteDialog(ride: RideRow) {
    setPendingDeleteRide(ride);
    deleteDialogRef.current?.showModal();
  }

  async function confirmDeleteRide() {
    if (!pendingDeleteRide) return;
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

  const expiryCutoffMs = Date.now() - 2 * 60 * 60 * 1000;
  const activeRides = rides.filter((r) => Date.parse(r.departure_time) > expiryCutoffMs);
  const pastRides = rides.filter((r) => Date.parse(r.departure_time) <= expiryCutoffMs);

  const pendingIncomingTotal = activeRides.reduce(
    (sum, ride) =>
      sum + (incomingByRide[ride.id] ?? []).filter((req) => req.status === 'pending').length,
    0
  );

  const activeOutgoing = outgoingRequests.filter(
    (req) => req.rides && Date.parse(req.rides.departure_time) > expiryCutoffMs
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
        className={`rounded-3xl border p-5 shadow-[0_16px_40px_rgba(0,0,0,0.4)] space-y-4 backdrop-blur-xl ${
          isPast
            ? 'border-white/10 bg-slate-900/35 opacity-80'
            : 'border-white/10 bg-slate-900/55'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-base font-bold text-white break-words">
              {ride.origin} <span className="text-cyan-400" aria-hidden="true">→</span>{' '}
              {ride.destination}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1 font-medium text-slate-100">
                <Calendar className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                {formatIstDateTime(ride.departure_time)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 font-medium">
                <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                {formatFlexibilityBadge(ride.flexibility_mins)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 border border-cyan-400/25 px-2.5 py-0.5 font-semibold text-cyan-200">
                <Users className="h-3 w-3" aria-hidden="true" />
                {formatCoTravelersLabel(ride.seats_available)}
              </span>
              <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200">
                {yearInfo.yearLabel}
              </span>
            </div>
          </div>

          {!isPast && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                isOpen
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                  : 'bg-white/10 text-slate-300 border border-white/15'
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

        {/* Incoming Requests & Private Chats */}
        {!isPast && (
          <div className="rounded-2xl border border-white/10 bg-slate-950/55 p-4 space-y-3">
            <p className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
              <Inbox className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Incoming Requests &amp; Chats ({requests.length})
            </p>

            {requests.length === 0 ? (
              <p className="text-xs text-slate-400">
                No join requests yet. You will receive an email when someone requests.
              </p>
            ) : (
              <ul className="space-y-3">
                {requests.map((req) => (
                  <li
                    key={req.id}
                    className="rounded-2xl border border-white/10 bg-slate-900/80 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-white">
                            {req.requester_name}
                          </span>
                          <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-300 border border-cyan-400/25">
                            {req.requester_year_label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 inline-flex items-center gap-1">
                          <Mail className="h-3 w-3 text-slate-500" aria-hidden="true" />
                          <span>{req.requester_email}</span>
                        </p>
                      </div>

                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          req.status === 'accepted'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                            : 'bg-amber-500/15 text-amber-200 border border-amber-400/30'
                        }`}
                      >
                        {req.status === 'accepted' ? 'Accepted' : 'Pending'}
                      </span>
                    </div>

                    {req.intro_note && (
                      <p className="rounded-xl bg-white/5 px-3 py-2 text-xs text-slate-300 border border-white/10">
                        &ldquo;{req.intro_note}&rdquo;
                      </p>
                    )}

                    {req.status === 'pending' ? (
                      <div className="space-y-2.5 pt-1">
                        <p className="rounded-xl bg-cyan-500/10 border border-cyan-400/25 px-3 py-2 text-[11px] text-cyan-100 leading-relaxed">
                          If you are interested in sharing this cab, accept the request and send your phone number (or coordinate) in the private chat. If you aren&apos;t interested, decline the request.
                        </p>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={processingReqId === req.id}
                            onClick={() => openAcceptModal(req, ride)}
                            className="min-h-10 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4285F4] to-[#24C1E0] px-3.5 py-2 text-xs font-semibold text-white shadow-md hover:brightness-110 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Accept &amp; Message
                          </button>

                          <button
                            type="button"
                            disabled={processingReqId === req.id}
                            onClick={() => void handleDeclineRequest(req)}
                            className="min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-60 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                            {processingReqId === req.id ? 'Declining...' : 'Decline'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-1">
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
                          className="min-h-10 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2 text-xs font-semibold text-slate-950 shadow-md hover:brightness-110 cursor-pointer"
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

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!isPast && (
            <button
              type="button"
              disabled={updatingId === ride.id}
              onClick={() => void handleToggleStatus(ride)}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-60 cursor-pointer"
            >
              {isOpen ? (
                <>
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark as Full
                </>
              ) : (
                <>
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  Reopen
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => openDeleteDialog(ride)}
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              My Rides &amp; Inbox
            </h1>
            {pendingIncomingTotal > 0 && (
              <span className="inline-flex items-center rounded-full bg-gradient-to-r from-[#24C1E0] to-[#4285F4] px-2.5 py-0.5 text-xs font-bold text-slate-950">
                {pendingIncomingTotal} pending
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Review incoming requests, open private chats, and manage your posted rides.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadMyRides()}
          disabled={loading}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 hover:text-white disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-950/55 px-4 py-3 text-sm text-rose-100 flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-300 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading your rides and requests">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-36 rounded-3xl border border-white/10 bg-slate-900/50 p-5 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {activeOutgoing.length > 0 && (
            <section aria-labelledby="outgoing-chats-heading" className="space-y-3">
              <h2 id="outgoing-chats-heading" className="text-sm font-semibold text-slate-200">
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
                      className="rounded-3xl border border-white/10 bg-slate-900/55 backdrop-blur-xl p-4 sm:p-5 shadow-md flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {ride.display_name}
                          </span>
                          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
                            {posterYear.yearLabel}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-100 break-words">
                          {ride.origin} → {ride.destination}
                        </p>
                        <p className="text-xs text-slate-400">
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
                          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2 text-xs font-semibold text-slate-950 shadow-md hover:brightness-110 cursor-pointer"
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" />
                          Open Chat
                        </button>
                      ) : req.status === 'pending' ? (
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-3 py-1 text-xs font-semibold text-amber-200">
                            Pending
                          </span>
                          <button
                            type="button"
                            disabled={processingReqId === req.id}
                            onClick={() => void handleWithdrawOutgoing(req)}
                            className="min-h-10 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
                          >
                            Withdraw
                          </button>
                        </div>
                      ) : (
                        <span className="rounded-full bg-white/5 border border-white/10 px-3 py-1 text-xs font-semibold text-slate-400">
                          Declined
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {rides.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-slate-900/50 backdrop-blur-xl p-8 text-center">
              <p className="text-base font-semibold text-white">
                You haven&apos;t posted any rides yet
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Post up to 3 active upcoming rides at a time.
              </p>
              <button
                type="button"
                onClick={onPostRideClick}
                className="mt-4 min-h-11 inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#4285F4] via-[#24C1E0] to-[#7C4DFF] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:brightness-110 cursor-pointer"
              >
                Post a Ride
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <section aria-labelledby="active-rides-heading" className="space-y-3">
                <h2 id="active-rides-heading" className="text-sm font-semibold text-slate-200">
                  Your Posted Rides ({activeRides.length})
                </h2>

                {activeRides.length === 0 ? (
                  <p className="rounded-2xl border border-white/10 bg-slate-900/50 p-4 text-xs text-slate-400">
                    No active upcoming rides posted.
                  </p>
                ) : (
                  <ul className="space-y-3.5">{activeRides.map((r) => renderRideCard(r, false))}</ul>
                )}
              </section>

              {pastRides.length > 0 && (
                <section aria-labelledby="past-rides-heading" className="space-y-3">
                  <h2 id="past-rides-heading" className="text-sm font-semibold text-slate-400">
                    Expired Rides ({pastRides.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Rides, requests, and chats past departure + 2 hours are purged hourly.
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
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-white/15 bg-slate-900/95 backdrop-blur-2xl p-6 text-slate-100 shadow-[0_25px_80px_rgba(0,0,0,0.75)]"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 id="accept-dialog-title" className="text-lg font-bold text-white">
              Accept &amp; Message
            </h1>
            {acceptTarget && (
              <p className="mt-1 text-xs text-slate-400">
                Accepting {acceptTarget.request.requester_name} ({acceptTarget.request.requester_year_label})
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={closeAcceptModal}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {acceptError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-500/35 bg-rose-950/60 px-3.5 py-2 text-xs text-rose-200"
          >
            {acceptError}
          </div>
        )}

        <form onSubmit={(e) => void handleConfirmAccept(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="accept-first-msg" className="block text-sm font-medium text-slate-200">
                First Message (optional)
              </label>
              <span className="text-xs text-slate-400">{firstMessage.length}/500</span>
            </div>
            <textarea
              id="accept-first-msg"
              rows={3}
              maxLength={500}
              autoFocus
              value={firstMessage}
              onChange={(e) => setFirstMessage(e.target.value)}
              placeholder="Share your WhatsApp number or say hi..."
              className="w-full rounded-xl border border-white/15 bg-slate-950/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 shadow-inner focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25"
            />
            <p className="text-[11px] text-slate-400">
              Only visible inside your private 1-on-1 chat. Auto-deletes 2 hours after departure.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={closeAcceptModal}
              className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={confirmingAccept}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#4285F4] to-[#24C1E0] px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:brightness-110 disabled:opacity-60 cursor-pointer"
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
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-white/15 bg-slate-900/95 backdrop-blur-2xl p-6 text-slate-100 shadow-[0_25px_80px_rgba(0,0,0,0.75)]"
      >
        <h1 id="delete-dialog-title" className="text-lg font-bold text-white">
          Delete this ride?
        </h1>
        <p className="mt-2 text-sm text-slate-300 leading-relaxed">
          Deleting{' '}
          <span className="font-semibold text-white">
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
            className="min-h-11 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void confirmDeleteRide()}
            className="min-h-11 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
          >
            {deleting ? 'Deleting...' : 'Delete Ride'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
