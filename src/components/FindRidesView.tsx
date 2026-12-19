import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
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
import { usePushAlerts } from '../context/PushAlertsContext';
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
  getMaxIstDateString,
  getTodayIstDateString,
  istDateTimeToIso,
} from '../lib/time';
import type { Database } from '../types/database';
import type { ActiveChatTarget } from './ChatModal';
import { LocationSelect, resolveLocationValue } from './LocationSelect';
import type { ProfileRow } from './ProfileSetupModal';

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
  const {
    filters,
    setFilters,
    clearFilters,
    hasAnyActiveFilter,
    setEmptySearchDraft,
    clearEmptySearchDraft,
  } = useRideFilters();
  const { triggerContextualAlertPrompt } = usePushAlerts();
  const [appliedFilters, setAppliedFilters] = useState<RideFiltersState>(filters);
  const [page, setPage] = useState(0);
  const [rides, setRides] = useState<SearchRideRow[]>([]);
  const [requestsByRide, setRequestsByRide] = useState<Record<string, RideRequestRow>>({});
  const [reportedRideIds, setReportedRideIds] = useState<Set<string>>(new Set());
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [blooming, setBlooming] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [swapRotated, setSwapRotated] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const bloomTimerRef = useRef<number | null>(null);

  // Request-to-Join modal state
  const [requestTargetRide, setRequestTargetRide] = useState<SearchRideRow | null>(null);
  const [introNote, setIntroNote] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const requestDialogRef = useRef<HTMLDialogElement>(null);

  // Red-flag Report modal state
  const [reportTargetRide, setReportTargetRide] = useState<SearchRideRow | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const reportDialogRef = useRef<HTMLDialogElement>(null);

  const todayIst = getTodayIstDateString();
  const maxIstDate = getMaxIstDateString(3);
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

        const hasSearchCriteria = Boolean(
          active.originSelect || active.destinationSelect || active.date || active.targetTime
        );
        if (rows.length === 0 && hasSearchCriteria) {
          setEmptySearchDraft({
            originSelect: active.originSelect,
            originCustom: active.originCustom,
            destinationSelect: active.destinationSelect,
            destinationCustom: active.destinationCustom,
            date: active.date,
            targetTime: active.targetTime,
            timeWindow: active.timeWindow,
          });
        } else if (rows.length > 0) {
          clearEmptySearchDraft();
        }
      } catch (err) {
        setFetchError(err instanceof Error ? err.message : 'Unable to load rides right now.');
      } finally {
        setLoading(false);
      }
    },
    [profile.user_id, setEmptySearchDraft, clearEmptySearchDraft]
  );

  useEffect(() => {
    void fetchRides(appliedFilters, page);
  }, [appliedFilters, page, fetchRides]);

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
    void fetchRides(appliedFilters, page);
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
    let clampedDate = filters.date;
    if (clampedDate && clampedDate > maxIstDate) {
      clampedDate = maxIstDate;
      onStatusToast('Search date adjusted to maximum 3 months ahead.');
    }
    const nextFilters =
      filters.targetTime && !clampedDate
        ? { ...filters, date: todayIst }
        : { ...filters, date: clampedDate };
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

  function handlePostThisRide() {
    const source =
      appliedFilters.originSelect ||
      appliedFilters.destinationSelect ||
      appliedFilters.date ||
      appliedFilters.targetTime
        ? appliedFilters
        : filters;

    if (
      source.originSelect ||
      source.destinationSelect ||
      source.date ||
      source.targetTime
    ) {
      setEmptySearchDraft({
        originSelect: source.originSelect,
        originCustom: source.originCustom,
        destinationSelect: source.destinationSelect,
        destinationCustom: source.destinationCustom,
        date: source.date,
        targetTime: source.targetTime,
        timeWindow: source.timeWindow,
      });
    } else {
      clearEmptySearchDraft();
    }
    onPostRideClick();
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
    setSendingRequest(false);
    closeRequestModal();
    onStatusToast('Join request sent! You will get notified once accepted.');
    triggerContextualAlertPrompt();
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
  const originFilled = resolveLocationValue(filters.originSelect, filters.originCustom).length > 0;
  const destinationFilled =
    resolveLocationValue(filters.destinationSelect, filters.destinationCustom).length > 0;
  const bothLocationsFilled = originFilled && destinationFilled;

  return (
    <div
      className="space-y-5"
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
            {pullDistance >= 52 ? 'Release to refresh rides' : 'Pull down to refresh'}
          </span>
        </div>
      )}

      {/* Page Header + Refresh Pill with Unfurling Leaf Bud (Matches Mockup) */}
      <div className="space-y-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#2D3430] dark:text-[#EEF3EF]">
            Find a Ride
          </h1>
          <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA] mt-0.5">
            Showing verified open rides • IST (Asia/Kolkata)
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

      {/* Streamlined Search & Filters Card matching Mockup */}
      <search>
        <form
          onSubmit={handleApplyFilters}
          aria-labelledby="filter-heading"
          className="rounded-3xl border border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20] p-5 sm:p-6 shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)] space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="filter-heading" className="text-sm font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              Search &amp; Filters
            </h2>
            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#5E6B63] transition hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#1E2E26] dark:hover:text-[#E8EFEA] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            )}
          </div>

          {/* Aligned Growing Vine Route Path + Centered Swap Pill */}
          <div className="space-y-2">
            <div className="space-y-1.5">
              <label htmlFor="filter-origin" className="block pl-8 text-xs font-semibold text-[#333A42] dark:text-[#C8D6CD]">
                Origin
              </label>
              <div className="flex items-stretch gap-3 min-w-0">
                <div className="relative w-5 shrink-0 flex flex-col items-center" aria-hidden="true">
                  <div className="h-12 flex items-center justify-center relative z-10">
                    <span
                      className={`h-4 w-4 rounded-full border-2 flex items-center justify-center transition-colors duration-300 ${
                        originFilled
                          ? 'border-[#46604E] bg-[#F8F7F4] dark:border-[#7EA88B] dark:bg-[#181D20]'
                          : 'border-[#6D8B74]/60 bg-[#F8F7F4] dark:border-[#4E745B] dark:bg-[#181D20]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                          originFilled ? 'bg-[#46604E] dark:bg-[#7EA88B]' : 'bg-[#6D8B74]/55 dark:bg-[#4C8261]'
                        }`}
                      />
                    </span>
                  </div>
                  <div
                    className={`w-0.5 flex-1 -mt-4 -mb-2 border-l-2 border-dotted transition-colors duration-500 ${
                      bothLocationsFilled
                        ? 'border-[#46604E] dark:border-[#7EA88B]'
                        : originFilled || destinationFilled
                          ? 'border-[#6D8B74]/75 dark:border-[#5D886B]'
                          : 'border-[#6D8B74]/40 dark:border-[rgba(169,201,179,0.18)]'
                    }`}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <LocationSelect
                    id="filter-origin"
                    label="Origin"
                    hideLabel
                    value={filters.originSelect}
                    customValue={filters.originCustom}
                    allowAny
                    placeholder="Select pickup point"
                    onSelectChange={(val) =>
                      setFilters((prev) => ({
                        ...prev,
                        originSelect: val,
                        originCustom: val === CUSTOM_LOCATION_OPTION ? prev.originCustom : '',
                      }))
                    }
                    onCustomChange={(val) => setFilters((prev) => ({ ...prev, originCustom: val }))}
                  />
                </div>
              </div>
            </div>

            <div className="relative flex items-center justify-center min-h-9">
              <div className="absolute left-0 inset-y-0 w-5 flex justify-center pointer-events-none" aria-hidden="true">
                <div
                  className={`w-0.5 h-full border-l-2 border-dotted transition-colors duration-500 ${
                    bothLocationsFilled
                      ? 'border-[#46604E] dark:border-[#7EA88B]'
                      : originFilled || destinationFilled
                        ? 'border-[#6D8B74]/75 dark:border-[#5D886B]'
                        : 'border-[#6D8B74]/40 dark:border-[rgba(169,201,179,0.18)]'
                  }`}
                />
              </div>
              <button
                type="button"
                onClick={handleSwapLocations}
                aria-label="Swap origin and destination"
                className="botanical-btn min-h-9 inline-flex items-center gap-1.5 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-1.5 text-xs font-semibold text-[#333A42] shadow-2xs hover:bg-[#E1ECE4]/70 dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
              >
                <ArrowUpDown
                  className={`h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899] transition-transform duration-300 ease-out ${
                    swapRotated ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>Swap</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-destination" className="block pl-8 text-xs font-semibold text-[#333A42] dark:text-[#C8D6CD]">
                Destination
              </label>
              <div className="flex items-stretch gap-3 min-w-0">
                <div className="relative w-5 shrink-0 flex flex-col items-center" aria-hidden="true">
                  <div
                    className={`w-0.5 h-6 -mt-2 -mb-4 border-l-2 border-dotted transition-colors duration-500 ${
                      bothLocationsFilled
                        ? 'border-[#46604E] dark:border-[#7EA88B]'
                        : originFilled || destinationFilled
                          ? 'border-[#6D8B74]/75 dark:border-[#5D886B]'
                          : 'border-[#6D8B74]/40 dark:border-[rgba(169,201,179,0.18)]'
                    }`}
                  />
                  <div className="h-12 flex items-center justify-center relative z-10">
                    <span
                      className={`h-4 w-4 rounded-full border-2 flex items-center justify-center transition-colors duration-300 ${
                        destinationFilled
                          ? 'border-[#46604E] bg-[#F8F7F4] dark:border-[#7EA88B] dark:bg-[#181D20]'
                          : 'border-[#6D8B74]/60 bg-[#F8F7F4] dark:border-[#4E745B] dark:bg-[#181D20]'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                          destinationFilled ? 'bg-[#46604E] dark:bg-[#7EA88B]' : 'bg-[#6D8B74]/55 dark:bg-[#4C8261]'
                        }`}
                      />
                    </span>
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <LocationSelect
                    id="filter-destination"
                    label="Destination"
                    hideLabel
                    value={filters.destinationSelect}
                    customValue={filters.destinationCustom}
                    allowAny
                    placeholder="Select drop point"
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
              </div>
            </div>
          </div>

          {/* Horizontal 3-Column Date, Target Time, Window */}
          <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2.5 sm:gap-3 pt-1">
            <div className="space-y-1.5 min-w-0">
              <label htmlFor="filter-date" className="block text-xs font-semibold text-[#333A42] dark:text-[#C8D6CD] truncate">
                Date (IST)
              </label>
              <input
                id="filter-date"
                name="date"
                type="date"
                min={todayIst}
                max={maxIstDate}
                value={filters.date}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilters((prev) => ({
                    ...prev,
                    date: val && val > maxIstDate ? maxIstDate : val,
                  }));
                }}
                className="w-full min-h-11 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-2.5 py-2 text-xs sm:text-sm text-[#2D3430] shadow-2xs focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF]"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <label htmlFor="filter-time" className="block text-xs font-semibold text-[#333A42] dark:text-[#C8D6CD] truncate">
                Target Time
              </label>
              <input
                id="filter-time"
                name="targetTime"
                type="time"
                value={filters.targetTime}
                onChange={(e) => setFilters((prev) => ({ ...prev, targetTime: e.target.value }))}
                className="w-full min-h-11 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-2.5 py-2 text-xs sm:text-sm text-[#2D3430] shadow-2xs focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF]"
              />
            </div>

            <div className="space-y-1.5 min-w-0">
              <label htmlFor="filter-window" className="block text-xs font-semibold text-[#333A42] dark:text-[#C8D6CD] truncate">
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
                className="w-full min-h-11 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-2.5 py-2 text-xs sm:text-sm text-[#2D3430] shadow-2xs focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF]"
              >
                {TIME_WINDOW_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="dark:bg-[#181D20]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="botanical-btn w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#46604E] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Find Available Rides
          </button>
        </form>
      </search>

      {/* Compact Preference + Sort Controls Outside Card (Keeps Search Card Clean & Airy) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <span className="text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
            {loading
              ? 'Searching rides...'
              : `${totalCount} open ${totalCount === 1 ? 'ride' : 'rides'}`}
          </span>

          <div
            role="group"
            aria-label="Gender preference filter"
            className="inline-flex flex-wrap max-w-full items-center rounded-xl bg-[#F8F7F4] p-0.5 border border-[rgba(71,95,78,0.14)] shadow-2xs dark:bg-[#181D20] dark:border-[rgba(169,201,179,0.16)]"
          >
            {(
              [
                { value: 'All', label: 'All Eligible' },
                { value: exclusiveGenderOption, label: exclusiveGenderOption },
              ] as const
            ).map((opt) => {
              const active = filters.genderPref === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const updated = { ...filters, genderPref: opt.value };
                    setFilters(updated);
                    setPage(0);
                    setAppliedFilters(updated);
                  }}
                  className={`botanical-btn min-h-8 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    active
                      ? 'bg-[#E1ECE4] text-[#3A5442] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                      : 'text-[#5E6B63] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:text-[#E8EFEA]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="group"
          aria-label="Sort rides"
          className="inline-flex flex-wrap max-w-full items-center rounded-xl bg-[#F8F7F4] p-0.5 border border-[rgba(71,95,78,0.14)] shadow-2xs dark:bg-[#181D20] dark:border-[rgba(169,201,179,0.16)]"
        >
          {(
            [
              { value: 'same_year', label: 'Same Year First' },
              { value: 'soonest', label: 'Soonest' },
            ] as const
          ).map((opt) => {
            const active = filters.sortMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => handleSortChange(opt.value)}
                className={`botanical-btn min-h-8 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-[#46604E] text-white shadow-2xs dark:bg-[#4C8261]'
                    : 'text-[#5E6B63] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:text-[#E8EFEA]'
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
          className="rounded-2xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-4 py-3 text-sm text-[#B8544E] dark:text-[#E08983] flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{fetchError}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3.5" aria-busy="true" aria-label="Loading rides">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-3xl border border-[rgba(71,95,78,0.12)] bg-[#F8F7F4]/90 dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20]/90 p-5 space-y-3 animate-pulse"
            >
              <div className="flex items-center gap-2">
                <div className="h-4 w-32 rounded-full bg-[#E1ECE4] dark:bg-[#232D29]" />
                <div className="h-5 w-16 rounded-full bg-[#E1ECE4]/70 dark:bg-[#222926]" />
              </div>
              <div className="h-14 rounded-2xl bg-[#F1F5F2] dark:bg-[#1F2629]" />
              <div className="flex gap-2">
                <div className="h-7 w-28 rounded-full bg-[#E1ECE4]/80 dark:bg-[#232D29]" />
                <div className="h-7 w-24 rounded-full bg-[#E1ECE4]/60 dark:bg-[#222926]" />
              </div>
            </div>
          ))}
        </div>
      ) : rides.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[rgba(71,95,78,0.28)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] p-8 text-center">
          <p className="text-base font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
            No matching open rides right now
          </p>
          <p className="mt-1 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
            Post your own ride so batchmates heading the same way can send you a join request.
          </p>
          <button
            type="button"
            onClick={handlePostThisRide}
            className="mt-4 min-h-11 inline-flex items-center justify-center rounded-xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
          >
            Post This Ride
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
                  className="rounded-3xl border border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20] p-5 shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)] transition duration-200 hover:shadow-[0_12px_28px_-8px_rgba(45,52,48,0.12)] space-y-4"
                >
                  {/* Header: Poster + Year Badges + Report Flag */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                        {ride.display_name}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-[#E1ECE4] dark:bg-[#232D29] px-2.5 py-0.5 text-xs font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
                        {posterYear.yearLabel}
                      </span>
                      {isSameYear && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#E1ECE4] px-2.5 py-0.5 text-xs font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                          <Sparkles className="h-3 w-3 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                          Same Year
                        </span>
                      )}
                    </div>

                    {isOwner ? (
                      <span className="inline-flex items-center rounded-full bg-[#E1ECE4] px-2.5 py-0.5 text-xs font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                        Your ride
                      </span>
                    ) : isReported ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F9EBE9] px-2.5 py-0.5 text-[11px] font-semibold text-[#B8544E] border border-[#E6B8B4] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] dark:border-[#5C312E]">
                        <Flag className="h-3 w-3" aria-hidden="true" />
                        Reported
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openReportModal(ride)}
                        aria-label={`Report ride by ${ride.display_name}`}
                        className="min-h-9 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[#5E6B63] transition hover:bg-[#F9EBE9] hover:text-[#B8544E] dark:text-[#9BA8A0] dark:hover:bg-[rgba(200,90,83,0.14)] dark:hover:text-[#E08983] cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5 text-[#B8544E] dark:text-[#E08983]" aria-hidden="true" />
                        <span>Report</span>
                      </button>
                    )}
                  </div>

                  {/* Clean Inline Route Typography (No Extra Nested Box) */}
                  <p className="text-base font-bold text-[#2D3430] dark:text-[#EEF3EF] leading-snug break-words">
                    {ride.origin}{' '}
                    <span className="text-[#46604E] dark:text-[#88B899]" aria-hidden="true">
                      →
                    </span>{' '}
                    {ride.destination}
                  </p>

                  {/* Badges */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1F5F2] dark:bg-[#222926] px-3 py-1 font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                      <Calendar className="h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                      {formatIstDateTime(ride.departure_time)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F2] dark:bg-[#222926] px-2.5 py-1 font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
                      <Clock className="h-3.5 w-3.5 text-[#6D8B74] dark:text-[#88B899]" aria-hidden="true" />
                      {formatFlexibilityBadge(ride.flexibility_mins)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E1ECE4] px-2.5 py-1 font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                      <Users className="h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                      {formatCoTravelersLabel(ride.seats_available)}
                    </span>

                    {ride.gender_pref !== 'Any' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#F5EFE4] px-2.5 py-1 font-semibold text-[#7A6136] border border-[#E4D5B8] dark:bg-[#2A2419] dark:text-[#DFC592] dark:border-[#493D28]">
                        <Shield className="h-3 w-3 text-[#7A6136] dark:text-[#DFC592]" aria-hidden="true" />
                        {ride.gender_pref}
                      </span>
                    )}
                  </div>

                  {ride.notes && (
                    <p className="border-l-2 border-[#6D8B74] dark:border-[#7EA88B] pl-3 py-0.5 text-xs text-[#333A42] dark:text-[#C8D6CD] break-words">
                      {ride.notes}
                    </p>
                  )}

                  {/* Action Footer */}
                  {isOwner ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={onManageMyRidesClick}
                        className="min-h-11 inline-flex items-center justify-center rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-xs font-semibold text-[#333A42] transition duration-200 hover:bg-[#E1ECE4]/70 active:scale-[0.98] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
                      >
                        Manage in My Rides
                      </button>
                    </div>
                  ) : !existingReq ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => openRequestModal(ride)}
                        className="min-h-12 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#46604E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
                      >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        Request to Join
                      </button>
                    </div>
                  ) : existingReq.status === 'pending' ? (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <span className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[#F5EFE4] border border-[#E4D5B8] px-4 py-2 text-xs font-semibold text-[#7A6136] dark:bg-[#2A2419] dark:border-[#493D28] dark:text-[#DFC592]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Request Pending
                      </span>
                      <button
                        type="button"
                        disabled={withdrawingId === existingReq.id}
                        onClick={() => void handleWithdrawRequest(existingReq)}
                        className="min-h-11 inline-flex items-center justify-center rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-3.5 py-2 text-xs font-medium text-[#5E6B63] transition duration-200 hover:bg-[#E1ECE4]/60 active:scale-[0.98] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A5B3AA] dark:hover:bg-[#2A332F] disabled:opacity-60 cursor-pointer"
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
                        className="min-h-12 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#6D8B74] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#5B7862] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        Accepted — Open Chat
                      </button>
                    </div>
                  ) : (
                    <div className="pt-1">
                      <span className="min-h-10 inline-flex items-center rounded-xl bg-[#F9EBE9] border border-[#E6B8B4] px-3.5 py-2 text-xs font-semibold text-[#B8544E] dark:bg-[rgba(200,90,83,0.14)] dark:border-[#5C312E] dark:text-[#E08983]">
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
                className="min-h-11 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#2D3430] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
                Page {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-11 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#2D3430] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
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
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 id="request-modal-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              Request to Join Ride
            </h1>
            {requestTargetRide && (
              <p className="mt-1 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                {requestTargetRide.origin} → {requestTargetRide.destination} •{' '}
                {formatIstDateTime(requestTargetRide.departure_time)}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={closeRequestModal}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#1C2A24] dark:hover:text-[#E8EFEA] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {requestError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-3.5 py-2.5 text-xs text-[#B8544E] dark:text-[#E08983] flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{requestError}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSendRequest(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="req-intro-note" className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
                Intro Note (optional)
              </label>
              <span className="text-xs text-[#5E6B63] dark:text-[#9BA8A0]">{introNote.length}/250</span>
            </div>
            <textarea
              id="req-intro-note"
              rows={3}
              maxLength={250}
              autoFocus
              value={introNote}
              onChange={(e) => setIntroNote(e.target.value)}
              placeholder="1 person, 1 suitcase, ready by 4:45 AM"
              className="w-full rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-3.5 py-2.5 text-sm text-[#2D3430] placeholder:text-[#5E6B63]/65 shadow-2xs focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:placeholder:text-[#8EA195]"
            />
            <p className="text-[11px] text-[#5E6B63] dark:text-[#A5B3AA]">
              Your name, year, and BITS email will be shown to the ride poster so they can review and accept.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={closeRequestModal}
              className="min-h-11 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#333A42] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendingRequest}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl bg-[#46604E] px-5 py-2 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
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
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] p-6 shadow-2xl"
      >
        <h1 id="report-modal-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
          Report this ride?
        </h1>
        <p className="mt-1.5 text-xs text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
          Flag suspicious, spam, or inappropriate rides. Rides reported by 2 different students are hidden automatically.
        </p>

        {reportError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-3.5 py-2 text-xs text-[#B8544E] dark:text-[#E08983]"
          >
            {reportError}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmitReport(e)} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="report-reason" className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
              Reason (optional)
            </label>
            <input
              id="report-reason"
              type="text"
              maxLength={200}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="e.g., Duplicate spam or wrong route"
              className="w-full min-h-11 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-3.5 py-2 text-sm text-[#2D3430] placeholder:text-[#5E6B63]/65 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:placeholder:text-[#8EA195]"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              autoFocus
              onClick={closeReportModal}
              className="min-h-11 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#333A42] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingReport}
              className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] px-4 py-2 text-sm font-semibold text-[#B8544E] hover:bg-[#F4DFDC] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] dark:text-[#E08983] dark:hover:bg-[rgba(200,90,83,0.22)] disabled:opacity-60 cursor-pointer"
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
