import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calendar,
  Clock,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Users,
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
import { buildWhatsAppUrl } from '../lib/whatsapp';
import type { Database } from '../types/database';
import { LocationSelect, resolveLocationValue } from './LocationSelect';
import type { ProfileRow } from './ProfileSetupModal';

type SearchRideRow = Database['public']['Functions']['search_rides']['Returns'][number];

interface ContactRpcPayload {
  whatsapp_number: string;
  poster_name: string;
  origin: string;
  destination: string;
  departure_time: string;
  requester_name: string;
  requester_year_label: string;
}

interface FindRidesViewProps {
  profile: ProfileRow;
  onPostRideClick: () => void;
  onManageMyRidesClick: () => void;
}

export function FindRidesView({
  profile,
  onPostRideClick,
  onManageMyRidesClick,
}: FindRidesViewProps) {
  const { filters, setFilters, clearFilters, hasAnyActiveFilter } = useRideFilters();
  const [appliedFilters, setAppliedFilters] = useState<RideFiltersState>(filters);
  const [page, setPage] = useState(0);
  const [rides, setRides] = useState<SearchRideRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [swapRotated, setSwapRotated] = useState(false);

  const [contactingId, setContactingId] = useState<string | null>(null);
  const [contactErrors, setContactErrors] = useState<Record<string, string>>({});
  const [fallbackWaUrl, setFallbackWaUrl] = useState<string | null>(null);
  const fallbackDialogRef = useRef<HTMLDialogElement>(null);

  const todayIst = getTodayIstDateString();
  const myYearInfo = computeAcademicYearInfo(profile.program_code, profile.admission_year);
  const exclusiveGenderOption =
    profile.gender === 'female' ? 'Female Only' : 'Male Only';

  const fetchRides = useCallback(async (active: RideFiltersState, pageIndex: number) => {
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

      const { data, error } = await supabase.rpc('search_rides', {
        p_origin: origin || undefined,
        p_destination: destination || undefined,
        p_min_time: minTimeIso,
        p_max_time: maxTimeIso,
        p_gender_pref: active.genderPref,
        p_year_filter: 'all',
        p_sort_mode: active.sortMode,
        p_limit: PAGE_SIZE,
        p_offset: pageIndex * PAGE_SIZE,
      });

      if (error) {
        throw error;
      }

      let rows = data ?? [];
      if (targetMs !== null && active.sortMode === 'soonest') {
        rows = [...rows].sort(
          (a, b) =>
            Math.abs(Date.parse(a.departure_time) - targetMs) -
            Math.abs(Date.parse(b.departure_time) - targetMs)
        );
      }

      setRides(rows);
      setTotalCount(rows.length > 0 ? Number(rows[0].total_count) : 0);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unable to load rides right now.');
    } finally {
      setLoading(false);
    }
  }, []);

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

  async function handleChatOnWhatsApp(ride: SearchRideRow) {
    setContactingId(ride.id);
    setContactErrors((prev) => {
      const next = { ...prev };
      delete next[ride.id];
      return next;
    });

    // Open blank tab synchronously on user click to prevent mobile popup blocking
    const popup = window.open('', '_blank');

    try {
      const { data, error } = await supabase.rpc('request_ride_contact', {
        p_ride_id: ride.id,
      });

      if (error) {
        if (popup && !popup.closed) popup.close();
        setContactErrors((prev) => ({
          ...prev,
          [ride.id]: error.message || 'Unable to start WhatsApp chat right now.',
        }));
        return;
      }

      const payload = data as unknown as ContactRpcPayload | null;
      if (!payload?.whatsapp_number) {
        if (popup && !popup.closed) popup.close();
        setContactErrors((prev) => ({
          ...prev,
          [ride.id]: 'Contact details could not be loaded for this ride.',
        }));
        return;
      }

      const waUrl = buildWhatsAppUrl({
        whatsappNumber: payload.whatsapp_number,
        posterName: payload.poster_name,
        myName: payload.requester_name,
        myYearLabel: payload.requester_year_label,
        origin: payload.origin,
        destination: payload.destination,
        departureTimeIso: payload.departure_time,
      });

      if (popup && !popup.closed) {
        try {
          popup.opener = null;
          popup.location.href = waUrl;
        } catch {
          popup.close();
          setFallbackWaUrl(waUrl);
          fallbackDialogRef.current?.showModal();
        }
      } else {
        setFallbackWaUrl(waUrl);
        fallbackDialogRef.current?.showModal();
      }
    } catch (err) {
      if (popup && !popup.closed) popup.close();
      setContactErrors((prev) => ({
        ...prev,
        [ride.id]: err instanceof Error ? err.message : 'Unable to start WhatsApp chat.',
      }));
    } finally {
      setContactingId(null);
    }
  }

  function closeFallbackDialog() {
    if (fallbackDialogRef.current) {
      fallbackDialogRef.current.close();
      fallbackDialogRef.current.returnValue = '';
    }
    setFallbackWaUrl(null);
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Find a Ride</h1>
          <p className="text-xs text-slate-500">
            Showing verified open rides • IST (Asia/Kolkata)
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchRides(appliedFilters, page)}
          disabled={loading}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <search>
        <form
          onSubmit={handleApplyFilters}
          aria-labelledby="filter-heading"
          className="rounded-3xl border border-slate-200/80 bg-white/95 backdrop-blur-xs p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="filter-heading" className="text-sm font-semibold text-slate-800">
              Search &amp; Filters
            </h2>
            {hasAnyActiveFilter && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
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
              className="min-h-12 w-full sm:w-12 inline-flex items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-teal-700 shadow-2xs transition hover:bg-teal-50 hover:border-teal-200 cursor-pointer"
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
              <label htmlFor="filter-date" className="block text-sm font-medium text-slate-700">
                Date (IST)
              </label>
              <input
                id="filter-date"
                name="date"
                type="date"
                min={todayIst}
                value={filters.date}
                onChange={(e) => setFilters((prev) => ({ ...prev, date: e.target.value }))}
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-time" className="block text-sm font-medium text-slate-700">
                Target Time
              </label>
              <input
                id="filter-time"
                name="targetTime"
                type="time"
                value={filters.targetTime}
                onChange={(e) => setFilters((prev) => ({ ...prev, targetTime: e.target.value }))}
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-window" className="block text-sm font-medium text-slate-700">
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
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
              >
                {TIME_WINDOW_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-gender" className="block text-sm font-medium text-slate-700">
                Preference
              </label>
              <select
                id="filter-gender"
                name="genderPref"
                value={filters.genderPref}
                onChange={(e) => setFilters((prev) => ({ ...prev, genderPref: e.target.value }))}
                className="w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3 py-2 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="All">All Eligible</option>
                <option value={exclusiveGenderOption}>{exclusiveGenderOption}</option>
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
              className="min-h-12 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        </form>
      </search>

      {/* Sort & Result Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <span className="text-xs font-medium text-slate-500">
          {loading
            ? 'Searching rides...'
            : `Showing ${rides.length} of ${totalCount} open ${totalCount === 1 ? 'ride' : 'rides'}`}
        </span>

        <div
          role="group"
          aria-label="Sort rides"
          className="inline-flex items-center rounded-xl bg-white p-1 border border-slate-200/90 shadow-2xs"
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
                    : 'text-slate-600 hover:text-slate-900'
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
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-start gap-2.5"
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
              className="h-44 rounded-3xl border border-slate-200/80 bg-white/80 p-5 animate-pulse"
            />
          ))}
        </div>
      ) : rides.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/90 p-8 text-center">
          <p className="text-base font-semibold text-slate-800">
            No matching open rides right now
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Post your own ride so batchmates heading the same way can reach out to you.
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
              const contactError = contactErrors[ride.id];
              const isContacting = contactingId === ride.id;
              const isOwner = ride.user_id === profile.user_id;

              const posterYear = computeAcademicYearInfo(
                ride.poster_program_code,
                ride.poster_admission_year
              );
              const isSameYear = posterYear.yearRank === myYearInfo.yearRank;

              return (
                <li
                  key={ride.id}
                  className="rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-sm transition hover:shadow-md space-y-4"
                >
                  {/* Header: Poster + Year Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {ride.display_name}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {posterYear.yearLabel}
                      </span>
                      {isSameYear && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-200">
                          <Sparkles className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          Same Year
                        </span>
                      )}
                    </div>

                    {isOwner && (
                      <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 border border-teal-200/70">
                        Your ride
                      </span>
                    )}
                  </div>

                  {/* Route Timeline */}
                  <div className="rounded-2xl bg-slate-50/90 border border-slate-200/60 p-3.5 space-y-2">
                    <div className="flex items-start gap-2.5">
                      <div className="flex flex-col items-center pt-1.5" aria-hidden="true">
                        <span className="h-2.5 w-2.5 rounded-full bg-teal-600 ring-4 ring-teal-100" />
                        <span className="w-0.5 h-4 bg-slate-300 my-0.5" />
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 ring-4 ring-emerald-100" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                          {ride.origin}
                        </p>
                        <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                          {ride.destination}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Badges */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-800">
                      <Calendar className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      {formatIstDateTime(ride.departure_time)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                      <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      {formatFlexibilityBadge(ride.flexibility_mins)}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 border border-teal-200/70">
                      <Users className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                      {formatCoTravelersLabel(ride.seats_available)}
                    </span>

                    {ride.gender_pref !== 'Any' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-900 border border-amber-200">
                        <Shield className="h-3 w-3 text-amber-700" aria-hidden="true" />
                        {ride.gender_pref}
                      </span>
                    )}
                  </div>

                  {ride.notes && (
                    <p className="rounded-xl bg-slate-50 px-3.5 py-2 text-xs text-slate-700 break-words border border-slate-100">
                      {ride.notes}
                    </p>
                  )}

                  {contactError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{contactError}</span>
                    </div>
                  )}

                  {isOwner ? (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={onManageMyRidesClick}
                        className="min-h-11 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                      >
                        Manage in My Rides
                      </button>
                    </div>
                  ) : (
                    <div className="pt-1 space-y-2">
                      <button
                        type="button"
                        onClick={() => void handleChatOnWhatsApp(ride)}
                        disabled={isContacting}
                        className="min-h-12 w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        {isContacting ? 'Opening WhatsApp...' : 'Chat on WhatsApp'}
                      </button>
                      <p className="text-[11px] text-slate-500 leading-snug">
                        Opens WhatsApp directly. Your name, year &amp; college email are logged for the ride owner&apos;s safety.
                      </p>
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
                className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <span className="text-xs font-medium text-slate-600">
                Page {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}

      {/* Popup-Blocked Fallback Modal (Never renders raw phone digits) */}
      <dialog
        ref={fallbackDialogRef}
        aria-labelledby="wa-fallback-title"
        onClose={closeFallbackDialog}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <h1 id="wa-fallback-title" className="text-lg font-bold text-slate-900">
          Open WhatsApp Chat
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Your browser blocked automatic tab opening. Tap below to open WhatsApp directly with your pre-filled message.
        </p>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            autoFocus
            onClick={closeFallbackDialog}
            className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          {fallbackWaUrl && (
            <a
              href={fallbackWaUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setTimeout(closeFallbackDialog, 150)}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:brightness-105"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Open WhatsApp
            </a>
          )}
        </div>
      </dialog>
    </div>
  );
}
