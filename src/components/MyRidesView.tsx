import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  RefreshCw,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import { computeAcademicYearInfo } from '../lib/academicYear';
import { formatCoTravelersLabel, formatFlexibilityBadge } from '../lib/constants';
import { supabase } from '../lib/supabase';
import { formatIstDateTime } from '../lib/time';
import type { Database } from '../types/database';

type RideRow = Database['public']['Tables']['rides']['Row'];
type ContactLogRow = Database['public']['Tables']['contact_reveal_logs']['Row'];

interface MyRidesViewProps {
  currentUserId: string;
  onPostRideClick: () => void;
  onStatusToast: (msg: string) => void;
}

export function MyRidesView({
  currentUserId,
  onPostRideClick,
  onStatusToast,
}: MyRidesViewProps) {
  const [rides, setRides] = useState<RideRow[]>([]);
  const [logsByRide, setLogsByRide] = useState<Record<string, ContactLogRow[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pendingDeleteRide, setPendingDeleteRide] = useState<RideRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const dialogRef = useRef<HTMLDialogElement>(null);

  const loadMyRides = useCallback(async () => {
    setLoading(true);
    setError(null);

    const { data: ridesData, error: ridesError } = await supabase
      .from('rides')
      .select('*')
      .eq('user_id', currentUserId)
      .order('departure_time', { ascending: false });

    if (ridesError) {
      setError(ridesError.message || 'Unable to load your rides.');
      setLoading(false);
      return;
    }

    const ownedRides = ridesData ?? [];
    setRides(ownedRides);

    if (ownedRides.length > 0) {
      const rideIds = ownedRides.map((r) => r.id);
      const { data: logsData } = await supabase
        .from('contact_reveal_logs')
        .select('*')
        .in('ride_id', rideIds)
        .order('created_at', { ascending: false });

      const grouped: Record<string, ContactLogRow[]> = {};
      for (const log of logsData ?? []) {
        if (!grouped[log.ride_id]) grouped[log.ride_id] = [];
        grouped[log.ride_id].push(log);
      }
      setLogsByRide(grouped);
    } else {
      setLogsByRide({});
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

  function openDeleteDialog(ride: RideRow) {
    setPendingDeleteRide(ride);
    dialogRef.current?.showModal();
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
      onStatusToast('Ride and WhatsApp contact permanently deleted.');
    }

    setDeleting(false);
    setPendingDeleteRide(null);
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.close();
      dialog.returnValue = '';
    }
  }

  function handleDialogClose() {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    setPendingDeleteRide(null);
  }

  const expiryCutoffMs = Date.now() - 2 * 60 * 60 * 1000;
  const activeRides = rides.filter((r) => Date.parse(r.departure_time) > expiryCutoffMs);
  const pastRides = rides.filter((r) => Date.parse(r.departure_time) <= expiryCutoffMs);

  function renderRideCard(ride: RideRow, isPast = false) {
    const isOpen = ride.status === 'open';
    const logs = logsByRide[ride.id] ?? [];
    const yearInfo = computeAcademicYearInfo(
      ride.poster_program_code,
      ride.poster_admission_year
    );

    return (
      <li
        key={ride.id}
        className={`rounded-3xl border p-5 shadow-sm space-y-4 ${
          isPast ? 'border-slate-200 bg-slate-50/90' : 'border-slate-200/80 bg-white/95'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-base font-bold text-slate-900 break-words">
              {ride.origin} <span className="text-teal-700" aria-hidden="true">→</span>{' '}
              {ride.destination}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <Calendar className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                {formatIstDateTime(ride.departure_time)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-medium">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {formatFlexibilityBadge(ride.flexibility_mins)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-800">
                <Users className="h-3 w-3" aria-hidden="true" />
                {formatCoTravelersLabel(ride.seats_available)}
              </span>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                {yearInfo.yearLabel}
              </span>
            </div>
          </div>

          {!isPast && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                isOpen
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-slate-100 text-slate-700 border border-slate-200'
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

        {/* Accountability Log: Students who reached out */}
        <div className="rounded-2xl border border-slate-200/70 bg-slate-50/80 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              Students who reached out ({logs.length})
            </p>
          </div>

          {logs.length === 0 ? (
            <p className="text-xs text-slate-500">
              No one has clicked Chat on WhatsApp for this ride yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200/70">
              {logs.map((log) => (
                <li key={log.id} className="py-2 first:pt-0 last:pb-0 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-900">
                      {log.requester_name}{' '}
                      <span className="font-medium text-teal-800">
                        ({log.requester_year_label})
                      </span>
                    </p>
                    <p className="text-slate-600 inline-flex items-center gap-1">
                      <Mail className="h-3 w-3 text-slate-400" aria-hidden="true" />
                      <span>{log.requester_email}</span>
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatIstDateTime(log.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!isPast && (
            <button
              type="button"
              disabled={updatingId === ride.id}
              onClick={() => void handleToggleStatus(ride)}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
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
            className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">My Rides</h1>
          <p className="text-xs text-slate-500">
            Track students who reached out, mark rides full, or delete anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadMyRides()}
          disabled={loading}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading your rides">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-36 rounded-3xl border border-slate-200 bg-white/80 p-5 animate-pulse"
            />
          ))}
        </div>
      ) : rides.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/90 p-8 text-center">
          <p className="text-base font-semibold text-slate-800">
            You haven&apos;t posted any rides yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Post up to 3 active upcoming rides at a time.
          </p>
          <button
            type="button"
            onClick={onPostRideClick}
            className="mt-4 min-h-11 inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer"
          >
            Post a Ride
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="active-rides-heading" className="space-y-3">
            <h2 id="active-rides-heading" className="text-sm font-semibold text-slate-800">
              Active &amp; Upcoming ({activeRides.length})
            </h2>

            {activeRides.length === 0 ? (
              <p className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
                No active upcoming rides posted.
              </p>
            ) : (
              <ul className="space-y-3.5">{activeRides.map((r) => renderRideCard(r, false))}</ul>
            )}
          </section>

          {pastRides.length > 0 && (
            <section aria-labelledby="past-rides-heading" className="space-y-3">
              <h2 id="past-rides-heading" className="text-sm font-semibold text-slate-600">
                Expired Rides ({pastRides.length})
              </h2>
              <p className="text-xs text-slate-500">
                Rides past departure + 2 hours are automatically purged hourly.
              </p>
              <ul className="space-y-3">{pastRides.map((r) => renderRideCard(r, true))}</ul>
            </section>
          )}
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby="delete-dialog-title"
        onClose={handleDialogClose}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <h1 id="delete-dialog-title" className="text-lg font-bold text-slate-900">
          Delete this ride?
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Deleting{' '}
          <span className="font-semibold text-slate-800">
            {pendingDeleteRide
              ? `${pendingDeleteRide.origin} → ${pendingDeleteRide.destination}`
              : 'this ride'}
          </span>{' '}
          will immediately and permanently erase the ride post and your WhatsApp number from our database.
        </p>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={() => {
              dialogRef.current?.close('cancel');
            }}
            className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void confirmDeleteRide()}
            className="min-h-11 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
          >
            {deleting ? 'Deleting...' : 'Delete Ride'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
