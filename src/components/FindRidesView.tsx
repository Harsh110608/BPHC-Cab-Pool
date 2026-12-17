import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calendar,
  Clock,
  Flag,
  Loader2,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useRideFilters, type RideFiltersState } from '../context/FiltersContext';
import { computeAcademicYearInfo } from '../lib/academicYear';
import {
  CUSTOM_LOCATION_OPTION,
  PAGE_SIZE,
  TIME_WINDOW_OPTIONS,
  formatCoTravelersLabel,
  formatFlexibilityBadge,
  type SortModeOption,
  type TimeWindowOption,
} from '../lib/constants';
import { supabase } from '../lib/supabase';
import {
  formatIstDateTime,
  getIstDayBoundsIso,
  getTodayIstDateString,
  istDateTimeToIso,
} from '../lib/time';
import type { Database } from '../types/database';
import type { ActiveChatTarget } from './ChatModal';
import { LocationSelect, resolveLocationValue } from './LocationSelect';
import type { ProfileRow } from './ProfileSetupModal';
import { PushAlertsBanner } from './PushAlertsBanner';

type SearchRideRow = Database['public']['Functions']['search_rides']['Returns'][number];
type RideRequestRow = Database['public']['Tables']['ride_requests']['Row'];

interface FindRidesViewProps {
  profile: ProfileRow;
  onPostRideClick: () => void;
  onManageMyRidesClick: () => void;
  onOpenChat: (target: ActiveChatTarget) => void;
  onStatusToast: (msg: string) => void;
}

export function FindRidesView({
  profile,
  onPostRideClick,
  onManageMyRidesClick,
  onOpenChat,
  onStatusToast,
}: FindRidesViewProps) {
  const { filters, setFilters, clearFilters, hasAnyActiveFilter } = useRideFilters();
  const [appliedFilters, setAppliedFilters] = useState<RideFiltersState>(filters);
  const [page, setPage] = useState(0);
  const [rides, setRides] = useState<SearchRideRow[]>([]);
  const [requestsByRide, setRequestsByRide] = useState<Record<string, RideRequestRow>>({});
  const [reportedRideIds, setReportedRideIds] = useState<Set<string>>(new Set());
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [swapRotated, setSwapRotated] = useState(false);

  // Request-to-Join modal state
  const [requestTargetRide, setRequestTargetRide] = useState<SearchRideRow | null>(null);
  const [introNote, setIntroNote] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [justSentRequest, setJustSentRequest] = useState(false);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const requestDialogRef = useRef<HTMLDialogElement>(null);

  // Red-flag Report modal state
  const [reportTargetRide, setReportTargetRide] = useState<SearchRideRow | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const reportDialogRef = useRef<HTMLDialogElement>(null);

  const todayIst = getTodayIstDateString();
  const myYearInfo = computeAcademicYearInfo(profile.program_code, profile.admission_year);
  const exclusiveGenderOption = profile.gender === 'female' ? 'Female Only' : 'Male Only';

  const fetchRides = useCallback(
    async (active: RideFiltersState, pageIndex: number) => {
      setLoading(true);
      setFetchError(null);

      try {
        const origin = resolveLocationValue(active.originSelect, active.originCustom);
        const destination = resolveLocationValue(
          active.destinationSelect,
          active.destinationCustom
        );

        let minTimeIso: string | undefined;
        let maxTimeIso: string | undefined;
        let targetMs: number | null = null;

        const effectiveDate = active.date || (active.targetTime ? getTodayIstDateString() : '');

        if (active.targetTime && active.timeWindow !== 'day') {
          const hours = active.timeWindow === '1' ? 1 : 2;
          const targetIso = istDateTimeToIso(effectiveDate, active.targetTime);
          targetMs = Date.parse(targetIso);
          const windowMs = hours * 60 * 60 * 1000;
          minTimeIso = new Date(targetMs - windowMs).toISOString();
          maxTimeIso = new Date(targetMs + windowMs).toISOString();
        } else if (effectiveDate) {
          const { startIso, endIso } = getIstDayBoundsIso(effectiveDate);
          minTimeIso = startIso;
          maxTimeIso = endIso;
          if (active.targetTime) {
            targetMs = Date.parse(istDateTimeToIso(effectiveDate, active.targetTime));
          }
        }

        const [searchRes, myRequestsRes, myReportsRes] = await Promise.all([
          supabase.rpc('search_rides', {
            p_origin: origin || undefined,
            p_destination: destination || undefined,
            p_min_time: minTimeIso,
            p_max_time: maxTimeIso,
            p_gender_pref: active.genderPref,
            p_year_filter: 'all',
            p_sort_mode: active.sortMode,
            p_limit: PAGE_SIZE,
            p_offset: pageIndex * PAGE_SIZE,
          }),
          supabase
            .from('ride_requests')
            .select('*')
            .eq('requester_id', profile.user_id),
          supabase
            .from('ride_reports')
            .select('ride_id')
            .eq('reporter_id', profile.user_id),
        ]);

        if (searchRes.error) {
          throw searchRes.error;
        }

        let rows = searchRes.data ?? [];
        if (targetMs !== null && active.sortMode === 'soonest') {
          rows = [...rows].sort(
            (a, b) =>
              Math.abs(Date.parse(a.departure_time) - targetMs) -
              Math.abs(Date.parse(b.departure_time) - targetMs)
          );
        }

        const reqMap: Record<string, RideRequestRow> = {};
        for (const req of myRequestsRes.data ?? []) {
          reqMap[req.ride_id] = req;
        }

        setRides(rows);
        setRequestsByRide(reqMap);
        setReportedRideIds(new Set((myReportsRes.data ?? []).map((r) => r.ride_id)));
        setTotalCount(rows.length > 0 ? Number(rows[0].total_count) : 0);
      } catch (err) {
        setFetchError(err instanceof Error ? err.message : 'Unable to load rides right now.');
      } finally {
        setLoading(false);
      }
    },
    [profile.user_id]
  );

  useEffect(() => {
    void fetchRides(appliedFilters, page);
  }, [appliedFilters, page, fetchRides]);

  function handleSwapLocations() {
    setSwapRotated((r) => !r);
    setFilters((prev) => ({
      ...prev,
      originSelect: prev.destinationSelect,
      originCustom: prev.destinationCustom,
      destinationSelect: prev.originSelect,
      destinationCustom: prev.originCustom,
    }));
  }

  function handleApplyFilters(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const nextFilters =
      filters.targetTime && !filters.date
        ? { ...filters, date: todayIst }
        : { ...filters };
    setFilters(nextFilters);
    setPage(0);
    setAppliedFilters(nextFilters);
  }

  function handleClearFilters() {
    clearFilters();
    setPage(0);
    setAppliedFilters({
      originSelect: '',
      originCustom: '',
      destinationSelect: '',
      destinationCustom: '',
      date: '',
      targetTime: '',
      timeWindow: '1',
      genderPref: 'All',
      sortMode: filters.sortMode,
    });
  }

  function handleSortChange(nextSort: SortModeOption) {
    const updated = { ...filters, sortMode: nextSort };
    setFilters(updated);
    setPage(0);
    setAppliedFilters({ ...appliedFilters, sortMode: nextSort });
  }

  // Request-to-Join handlers
  function openRequestModal(ride: SearchRideRow) {
    setRequestTargetRide(ride);
    setIntroNote('');
    setRequestError(null);
    requestDialogRef.current?.showModal();
  }

  function closeRequestModal() {
    if (requestDialogRef.current) {
      requestDialogRef.current.close();
      requestDialogRef.current.returnValue = '';
    }
    setRequestTargetRide(null);
    setRequestError(null);
  }

  async function handleSendRequest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!requestTargetRide) return;

    setSendingRequest(true);
    setRequestError(null);

    const { data, error } = await supabase
      .from('ride_requests')
      .insert({
        ride_id: requestTargetRide.id,
        requester_id: profile.user_id,
        intro_note: introNote.trim() || null,
      })
      .select()
      .single();

    if (error || !data) {
      const msg = error?.message || 'Unable to send request.';
      setRequestError(
        error?.code === '23505'
          ? 'You have already sent a request for this ride.'
          : msg
      );
      setSendingRequest(false);
      return;
    }

    setRequestsByRide((prev) => ({ ...prev, [data.ride_id]: data }));
    setJustSentRequest(true);
    setSendingRequest(false);
    closeRequestModal();
    onStatusToast('Join request sent! You will get an email once accepted.');
  }

  async function handleWithdrawRequest(req: RideRequestRow) {
    setWithdrawingId(req.id);
    const { error } = await supabase
      .from('ride_requests')
      .delete()
      .eq('id', req.id)
      .eq('status', 'pending');

    if (error) {
      setFetchError(error.message || 'Could not withdraw request.');
    } else {
      setRequestsByRide((prev) => {
        const next = { ...prev };
        delete next[req.ride_id];
        return next;
      });
      onStatusToast('Pending request withdrawn.');
    }
    setWithdrawingId(null);
  }

  // Report handlers
  function openReportModal(ride: SearchRideRow) {
    setReportTargetRide(ride);
    setReportReason('');
    setReportError(null);
    reportDialogRef.current?.showModal();
  }

  function closeReportModal() {
    if (reportDialogRef.current) {
      reportDialogRef.current.close();
      reportDialogRef.current.returnValue = '';
    }
    setReportTargetRide(null);
    setReportError(null);
  }

  async function handleSubmitReport(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reportTargetRide) return;

    setSubmittingReport(true);
    setReportError(null);

    const { error } = await supabase.from('ride_reports').insert({
      ride_id: reportTargetRide.id,
      reporter_id: profile.user_id,
      reason: reportReason.trim() || null,
    });

    if (error) {
      setReportError(
        error.code === '23505'
          ? 'You have already reported this ride.'
          : error.message || 'Unable to submit report.'
      );
      setSubmittingReport(false);
      return;
    }

    const reportedId = reportTargetRide.id;
    setReportedRideIds((prev) => new Set(prev).add(reportedId));
    setSubmittingReport(false);
    closeReportModal();
    onStatusToast('Report submitted. Rides with 2 reports are hidden automatically.');
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Find a Ride</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing verified open rides • IST (Asia/Kolkata)
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchRides(appliedFilters, page)}
          disabled={loading}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <search>
        <form
          onSubmit={handleApplyFilters}
          aria-labelledby="filter-heading"
          className="rounded-3xl border border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-900/90 backdrop-blur-xs p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="filter-heading" className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Search &amp; Filters
            </h2>
            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear Filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
            <LocationSelect
              id="filter-origin"
              label="Origin"
              value={filters.originSelect}
              customValue={filters.originCustom}
              allowAny
              placeholder="Any pickup point"
              onSelectChange={(val) =>
                setFilters((prev) => ({
                  ...prev,
                  originSelect: val,
                  originCustom: val === CUSTOM_LOCATION_OPTION ? prev.originCustom : '',
                }))
              }
              onCustomChange={(val) => setFilters((prev) => ({ ...prev, originCustom: val }))}
            />

            <button
              type="button"
              onClick={handleSwapLocations}
              aria-label="Swap origin and destination"
              className="min-h-12 w-full sm:w-12 inline-flex items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-teal-700 shadow-2xs transition hover:bg-teal-50 hover:border-teal-200 dark:border-slate-700 dark:bg-slate-800 dark:text-teal-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeftRight
                className={`h-4 w-4 transition-transform duration-300 ${
                  swapRotated ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
              <span className="sm:hidden ml-1.5 text-xs font-semibold">Swap</span>
            </button>

            <LocationSelect
              id="filter-destination"
              label="Destination"
              value={filters.destinationSelect}
              customValue={filters.destinationCustom}
              allowAny
              placeholder="Any drop point"
              onSelectChange={(val) =>
                setFilters((prev) => ({
                  ...prev,
                  destinationSelect: val,
                  destinationCustom: val === CUSTOM_LOCATION_OPTION ? prev.destinationCustom : '',
                }))
              }
              onCustomChange={(val) =>
                setFilters((prev) => ({ ...prev, destinationCustom: val }))
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="filter-date" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Date (IST)
              </label>
              <input
                id="filter-date"
                name="date"
                type="date"
                min={todayIst}
                value={filters.date}
                onChange={(e) => setFilters((prev) => ({ ...prev, date: e.target.value }))}
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-time" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Target Time
              </label>
              <input
                id="filter-time"
                name="targetTime"
                type="time"
                value={filters.targetTime}
                onChange={(e) => setFilters((prev) => ({ ...prev, targetTime: e.target.value }))}
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-window" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Window
              </label>
              <select
                id="filter-window"
                name="timeWindow"
                value={filters.timeWindow}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    timeWindow: e.target.value as TimeWindowOption,
                  }))
                }
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {TIME_WINDOW_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="dark:bg-slate-900">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-gender" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Preference
              </label>
              <select
                id="filter-gender"
                name="genderPref"
                value={filters.genderPref}
                onChange={(e) => setFilters((prev) => ({ ...prev, genderPref: e.target.value }))}
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="All" className="dark:bg-slate-900">All Eligible</option>
                <option value={exclusiveGenderOption} className="dark:bg-slate-900">{exclusiveGenderOption}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              className="min-h-12 flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] cursor-pointer"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              Search Rides
            </button>

            <button
              type="button"
              onClick={handleClearFilters}
              className="min-h-12 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        </form>
      </search>

      {/* Sort & Result Summary Bar */}
      {justSentRequest && (
        <PushAlertsBanner contextText="Turn on push alerts so your phone or laptop notifies you the moment your join request is accepted!" />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {loading
            ? 'Searching rides...'
            : `Showing ${rides.length} of ${totalCount} open ${totalCount === 1 ? 'ride' : 'rides'}`}
        </span>

        <div
          role="group"
          aria-label="Sort rides"
          className="inline-flex items-center rounded-xl bg-white p-1 border border-slate-200/90 shadow-2xs dark:bg-slate-900 dark:border-slate-800"
        >
          {(
            [
              { value: 'same_year', label: 'Same Year First' },
              { value: 'soonest', label: 'Soonest Departure' },
            ] as const
          ).map((opt) => {
            const active = filters.sortMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => handleSortChange(opt.value)}
                className={`min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-teal-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {fetchError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 dark:border-rose-800/60 dark:bg-rose-950/50 px-4 py-3 text-sm text-red-800 dark:text-rose-200 flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{fetchError}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading rides">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 rounded-3xl border border-slate-200/80 bg-white/80 dark:border-slate-800 dark:bg-slate-900/60 p-5 animate-pulse"
            />
          ))}
        </div>
      ) : rides.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/90 dark:border-slate-700 dark:bg-slate-900/70 p-8 text-center">
          <p className="text-base font-semibold text-slate-800 dark:text-slate-100">
            No matching open rides right now
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Post your own ride so batchmates heading the same way can send you a join request.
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
        <section aria-label="Available rides" className="space-y-3.5">
          <ul className="space-y-3.5">
            {rides.map((ride) => {
              const isOwner = ride.user_id === profile.user_id;
              const existingReq = requestsByRide[ride.id];
              const isReported = reportedRideIds.has(ride.id);

              const posterYear = computeAcademicYearInfo(
                ride.poster_program_code,
                ride.poster_admission_year
              );
              const isSameYear = posterYear.yearRank === myYearInfo.yearRank;

              return (
                <li
                  key={ride.id}
                  className="rounded-3xl border border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-900/90 p-5 shadow-sm transition hover:shadow-md space-y-4"
                >
                  {/* Header: Poster + Year Badges + Report Flag */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {ride.display_name}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {posterYear.yearLabel}
                      </span>
                      {isSameYear && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/60">
                          <Sparkles className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          Same Year
                        </span>
                      )}
                    </div>

                    {isOwner ? (
                      <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 border border-teal-200/70 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800">
                        Your ride
                      </span>
                    ) : isReported ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 border border-red-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/60">
                        <Flag className="h-3 w-3" aria-hidden="true" />
                        Reported
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openReportModal(ride)}
                        aria-label={`Report ride by ${ride.display_name}`}
                        className="min-h-9 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-300 cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5 text-red-500 dark:text-rose-400" aria-hidden="true" />
                        <span>Report</span>
                      </button>
                    )}
                  </div>

                  {/* Route Timeline */}
                  <div className="rounded-2xl bg-slate-50/90 border border-slate-200/60 dark:bg-slate-950/70 dark:border-slate-800 p-3.5 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <div className="flex flex-col items-center pt-1.5" aria-hidden="true">
                        <span className="h-2.5 w-2.5 rounded-full bg-teal-600 ring-4 ring-teal-100 dark:ring-teal-900/60" />
                        <span className="w-0.5 h-4 bg-slate-300 dark:bg-slate-700 my-0.5" />
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 ring-4 ring-emerald-100 dark:ring-emerald-900/60" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                          {ride.origin}
                        </p>
                        <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                          {ride.destination}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 font-semibold text-slate-800 dark:text-slate-100">
                      <Calendar className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                      {formatIstDateTime(ride.departure_time)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-300">
                      <Clock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                      {formatFlexibilityBadge(ride.flexibility_mins)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 border border-teal-200/70 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800">
                      <Users className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                      {formatCoTravelersLabel(ride.seats_available)}
                    </span>

                    {ride.gender_pref !== 'Any' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/60">
                        <Shield className="h-3 w-3 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                        {ride.gender_pref}
                      </span>
                    )}
                  </div>

                  {ride.notes && (
                    <p className="rounded-xl bg-slate-50 px-3.5 py-2 text-xs text-slate-700 break-words border border-slate-100 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700/70">
                      {ride.notes}
                    </p>
                  )}

                  {/* Action Footer */}
                  {isOwner ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={onManageMyRidesClick}
                        className="min-h-11 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        Manage in My Rides
                      </button>
                    </div>
                  ) : !existingReq ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => openRequestModal(ride)}
                        className="min-h-12 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] cursor-pointer"
                      >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        Request to Join
                      </button>
                    </div>
                  ) : existingReq.status === 'pending' ? (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <span className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-4 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-950/60 dark:border-amber-800/60 dark:text-amber-200">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Request Pending
                      </span>
                      <button
                        type="button"
                        disabled={withdrawingId === existingReq.id}
                        onClick={() => void handleWithdrawRequest(existingReq)}
                        className="min-h-11 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 disabled:opacity-60 cursor-pointer"
                      >
                        {withdrawingId === existingReq.id ? 'Withdrawing...' : 'Withdraw'}
                      </button>
                    </div>
                  ) : existingReq.status === 'accepted' ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenChat({
                            requestId: existingReq.id,
                            rideId: ride.id,
                            partnerName: ride.display_name,
                            partnerYearLabel: posterYear.yearLabel,
                            origin: ride.origin,
                            destination: ride.destination,
                            departureTimeIso: ride.departure_time,
                          })
                        }
                        className="min-h-12 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] cursor-pointer"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        Accepted — Open Chat
                      </button>
                    </div>
                  ) : (
                    <div className="pt-1">
                      <span className="min-h-10 inline-flex items-center rounded-xl bg-slate-100 border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-500 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400">
                        Declined
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Page {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}

      {/* Request to Join Modal */}
      <dialog
        ref={requestDialogRef}
        aria-labelledby="request-modal-title"
        onClose={closeRequestModal}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 id="request-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Request to Join Ride
            </h1>
            {requestTargetRide && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {requestTargetRide.origin} → {requestTargetRide.destination} •{' '}
                {formatIstDateTime(requestTargetRide.departure_time)}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={closeRequestModal}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {requestError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 dark:border-rose-800/60 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{requestError}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSendRequest(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="req-intro-note" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Intro Note (optional)
              </label>
              <span className="text-xs text-slate-400">{introNote.length}/250</span>
            </div>
            <textarea
              id="req-intro-note"
              rows={3}
              maxLength={250}
              autoFocus
              value={introNote}
              onChange={(e) => setIntroNote(e.target.value)}
              placeholder="1 person, 1 suitcase, ready by 4:45 AM"
              className="w-full rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Your name, year, and BITS email will be shown to the ride poster so they can review and accept.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={closeRequestModal}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendingRequest}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer"
            >
              {sendingRequest ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              {sendingRequest ? 'Sending...' : 'Send Request'}
            </button>
          </div>
        </form>
      </dialog>

      {/* Red Flag Report Modal */}
      <dialog
        ref={reportDialogRef}
        aria-labelledby="report-modal-title"
        onClose={closeReportModal}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 p-6 shadow-2xl"
      >
        <h1 id="report-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
          Report this ride?
        </h1>
        <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Flag suspicious, spam, or inappropriate rides. Rides reported by 2 different students are hidden automatically.
        </p>

        {reportError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-red-200 bg-red-50 dark:border-rose-800/60 dark:bg-rose-950/50 px-3.5 py-2 text-xs text-red-800 dark:text-rose-200"
          >
            {reportError}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmitReport(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="report-reason" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Reason (optional)
            </label>
            <input
              id="report-reason"
              type="text"
              maxLength={200}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="e.g., Duplicate spam or wrong route"
              className="w-full min-h-11 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              autoFocus
              onClick={closeReportModal}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingReport}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
            >
              <Flag className="h-4 w-4" aria-hidden="true" />
              {submittingReport ? 'Reporting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
