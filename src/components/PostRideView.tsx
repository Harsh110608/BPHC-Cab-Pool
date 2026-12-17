import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  MessageSquareLock,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useRideFilters } from '../context/FiltersContext';
import { computeAcademicYearInfo } from '../lib/academicYear';
import {
  CO_TRAVELER_PILLS,
  CUSTOM_LOCATION_OPTION,
  FLEXIBILITY_PILLS,
  formatCoTravelersLabel,
  formatFlexibilityBadge,
  getAllowedGenderPrefs,
  type CoTravelerCount,
  type FlexibilityMins,
  type GenderPref,
} from '../lib/constants';
import { supabase } from '../lib/supabase';
import { formatIstDateTime, getTodayIstDateString, istDateTimeToIso } from '../lib/time';
import type { Database } from '../types/database';
import type { ActiveChatTarget } from './ChatModal';
import { LocationSelect, resolveLocationValue } from './LocationSelect';
import type { ProfileRow } from './ProfileSetupModal';
import { PushAlertsBanner } from './PushAlertsBanner';

type SearchRideRow = Database['public']['Functions']['search_rides']['Returns'][number];
type RideRequestRow = Database['public']['Tables']['ride_requests']['Row'];

interface PostRideViewProps {
  profile: ProfileRow;
  onRideCreated: (message: string) => void;
  onGoToMyRides: () => void;
  onOpenChat: (target: ActiveChatTarget) => void;
  onStatusToast: (msg: string) => void;
}

function getIstDateKey(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export function PostRideView({
  profile,
  onRideCreated,
  onGoToMyRides,
  onOpenChat,
  onStatusToast,
}: PostRideViewProps) {
  const { filters } = useRideFilters();
  const todayIst = getTodayIstDateString();
  const myYearInfo = computeAcademicYearInfo(profile.program_code, profile.admission_year);
  const allowedGenderPrefs = getAllowedGenderPrefs(
    profile.gender === 'female' ? 'female' : 'male'
  );

  // Smart copy from Find a Ride ONLY if user actively selected them; otherwise completely empty
  const [originSelect, setOriginSelect] = useState<string>(() => filters.originSelect || '');
  const [originCustom, setOriginCustom] = useState<string>(() =>
    filters.originSelect === CUSTOM_LOCATION_OPTION ? filters.originCustom : ''
  );
  const [destinationSelect, setDestinationSelect] = useState<string>(
    () => filters.destinationSelect || ''
  );
  const [destinationCustom, setDestinationCustom] = useState<string>(() =>
    filters.destinationSelect === CUSTOM_LOCATION_OPTION ? filters.destinationCustom : ''
  );
  const [date, setDate] = useState<string>(() => filters.date || '');
  const [time, setTime] = useState<string>('');

  const [flexibilityMins, setFlexibilityMins] = useState<FlexibilityMins>(60);
  const [coTravelers, setCoTravelers] = useState<CoTravelerCount>(2);
  const [genderPref, setGenderPref] = useState<GenderPref>('Any');

  const [displayName, setDisplayName] = useState(profile.display_name);
  const [notes, setNotes] = useState('');

  const [swapRotated, setSwapRotated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showManageLink, setShowManageLink] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  // Smart Pre-Post Matching modal state
  const [matchingRides, setMatchingRides] = useState<SearchRideRow[]>([]);
  const [requestsByRide, setRequestsByRide] = useState<Record<string, RideRequestRow>>({});
  const [matchIntroNotes, setMatchIntroNotes] = useState<Record<string, string>>({});
  const [requestingMatchId, setRequestingMatchId] = useState<string | null>(null);
  const [matchModalError, setMatchModalError] = useState<string | null>(null);
  const [pendingPayload, setPendingPayload] = useState<{
    displayName: string;
    origin: string;
    destination: string;
    departureIso: string;
    flexibilityMins: FlexibilityMins;
    seatsAvailable: CoTravelerCount;
    genderPref: GenderPref;
    notes: string;
  } | null>(null);
  const matchDialogRef = useRef<HTMLDialogElement>(null);

  function handleSwapLocations() {
    setSwapRotated((r) => !r);
    setOriginSelect(destinationSelect);
    setOriginCustom(destinationCustom);
    setDestinationSelect(originSelect);
    setDestinationCustom(originCustom);
  }

  const trimmedName = displayName.trim();
  const resolvedOrigin = resolveLocationValue(originSelect, originCustom);
  const resolvedDestination = resolveLocationValue(destinationSelect, destinationCustom);
  const isSameRoute =
    resolvedOrigin.length > 0 &&
    resolvedDestination.length > 0 &&
    resolvedOrigin.toLowerCase() === resolvedDestination.toLowerCase();

  function closeMatchModal() {
    if (matchDialogRef.current) {
      matchDialogRef.current.close();
      matchDialogRef.current.returnValue = '';
    }
    setMatchingRides([]);
    setPendingPayload(null);
    setMatchModalError(null);
  }

  async function executeCreateRide(payload: NonNullable<typeof pendingPayload>) {
    setSubmitting(true);
    setFormError(null);
    setShowManageLink(false);

    try {
      const { error } = await supabase.rpc('create_ride', {
        p_display_name: payload.displayName,
        p_origin: payload.origin,
        p_destination: payload.destination,
        p_departure_time: payload.departureIso,
        p_flexibility_mins: payload.flexibilityMins,
        p_seats_available: payload.seatsAvailable,
        p_gender_pref: payload.genderPref,
        p_notes: payload.notes,
      });

      if (error) {
        const msg = error.message || 'Could not post ride.';
        if (error.code === '23505') {
          setShowManageLink(true);
          setFormError(
            'You already posted an active ride for this route on this date. Manage it in My Rides.'
          );
          return;
        }
        if (msg.toLowerCase().includes('maximum 3 active')) {
          setShowManageLink(true);
        }
        setFormError(msg);
        return;
      }

      setOriginSelect('');
      setOriginCustom('');
      setDestinationSelect('');
      setDestinationCustom('');
      setDate('');
      setTime('');
      setNotes('');
      setSubmitAttempted(false);

      const okMsg = 'Ride posted! Students can now send you a join request.';
      setSuccessMessage(okMsg);
      onRideCreated(okMsg);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unexpected error while posting ride.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitAttempted(true);
    setFormError(null);
    setShowManageLink(false);
    setSuccessMessage(null);

    if (!resolvedOrigin) {
      setFormError('Please select a pickup point (Origin).');
      document.getElementById('post-origin')?.focus();
      return;
    }

    if (!resolvedDestination) {
      setFormError('Please select a drop point (Destination).');
      document.getElementById('post-destination')?.focus();
      return;
    }

    if (isSameRoute) {
      setFormError('Origin and Destination cannot be the same location.');
      document.getElementById('post-destination')?.focus();
      return;
    }

    if (!date) {
      setFormError('Please select a departure date (IST).');
      document.getElementById('post-date')?.focus();
      return;
    }

    if (!time) {
      setFormError('Please select a departure time (IST).');
      document.getElementById('post-time')?.focus();
      return;
    }

    const formEl = formRef.current;
    if (formEl && !formEl.checkValidity()) {
      const firstInvalid = formEl.querySelector<HTMLElement>(':invalid');
      firstInvalid?.focus();
    }

    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setFormError('Display name must be between 2 and 50 characters.');
      document.getElementById('post-name')?.focus();
      return;
    }

    let departureIso: string;
    try {
      departureIso = istDateTimeToIso(date, time);
    } catch {
      setFormError('Please select a valid IST date and time.');
      return;
    }

    const targetMs = Date.parse(departureIso);
    if (targetMs <= Date.now() - 5 * 60 * 1000) {
      setFormError('Departure time must be in the future (IST).');
      document.getElementById('post-time')?.focus();
      return;
    }

    const payload = {
      displayName: trimmedName,
      origin: resolvedOrigin,
      destination: resolvedDestination,
      departureIso,
      flexibilityMins,
      seatsAvailable: coTravelers,
      genderPref,
      notes: notes.trim(),
    };

    setSubmitting(true);

    try {
      const windowMs = 2 * 60 * 60 * 1000;
      const minTimeIso = new Date(targetMs - windowMs).toISOString();
      const maxTimeIso = new Date(targetMs + windowMs).toISOString();

      const [existingOwnRes, matchSearchRes, myReqRes] = await Promise.all([
        supabase
          .from('rides')
          .select('id, origin, destination, departure_time, status')
          .eq('user_id', profile.user_id)
          .eq('status', 'open'),
        supabase.rpc('search_rides', {
          p_origin: resolvedOrigin,
          p_destination: resolvedDestination,
          p_min_time: minTimeIso,
          p_max_time: maxTimeIso,
          p_gender_pref: 'All',
          p_year_filter: 'all',
          p_sort_mode: 'same_year',
          p_limit: 25,
          p_offset: 0,
        }),
        supabase.from('ride_requests').select('*').eq('requester_id', profile.user_id),
      ]);

      const hasDuplicate = (existingOwnRes.data ?? []).some(
        (r) =>
          r.origin.trim().toLowerCase() === resolvedOrigin.toLowerCase() &&
          r.destination.trim().toLowerCase() === resolvedDestination.toLowerCase() &&
          getIstDateKey(r.departure_time) === date
      );

      if (hasDuplicate) {
        setShowManageLink(true);
        setFormError(
          'You already posted an active ride for this route on this date. Manage it in My Rides.'
        );
        setSubmitting(false);
        return;
      }

      const matches = (matchSearchRes.data ?? []).filter((r) => {
        if (r.user_id === profile.user_id) return false;
        if (r.origin.trim().toLowerCase() !== resolvedOrigin.toLowerCase()) return false;
        if (r.destination.trim().toLowerCase() !== resolvedDestination.toLowerCase()) return false;
        if (getIstDateKey(r.departure_time) !== date) return false;
        if (Math.abs(Date.parse(r.departure_time) - targetMs) > windowMs) return false;

        // Strictly respect existing ride gender restriction + posting user's gender
        const eligibleForMe =
          r.gender_pref === 'Any' ||
          (r.gender_pref === 'Female Only' && profile.gender === 'female') ||
          (r.gender_pref === 'Male Only' && profile.gender === 'male');
        if (!eligibleForMe) return false;

        // Respect posting user's selected gender preference
        if (genderPref !== 'Any' && r.gender_pref !== genderPref) return false;
        return true;
      });

      if (matches.length > 0) {
        const reqMap: Record<string, RideRequestRow> = {};
        for (const req of myReqRes.data ?? []) {
          reqMap[req.ride_id] = req;
        }
        setRequestsByRide(reqMap);
        setMatchingRides(matches);
        setPendingPayload(payload);
        setMatchModalError(null);
        setSubmitting(false);
        matchDialogRef.current?.showModal();
        return;
      }

      await executeCreateRide(payload);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unexpected error while checking rides.');
      setSubmitting(false);
    }
  }

  async function handleRequestMatchingRide(ride: SearchRideRow) {
    setRequestingMatchId(ride.id);
    setMatchModalError(null);

    const note = (matchIntroNotes[ride.id] ?? '').trim();
    const { data, error } = await supabase
      .from('ride_requests')
      .insert({
        ride_id: ride.id,
        requester_id: profile.user_id,
        intro_note: note || null,
      })
      .select()
      .single();

    if (error || !data) {
      setMatchModalError(
        error?.code === '23505'
          ? 'You already sent a request for this ride.'
          : error?.message || 'Unable to send request.'
      );
      setRequestingMatchId(null);
      return;
    }

    setRequestsByRide((prev) => ({ ...prev, [data.ride_id]: data }));
    setRequestingMatchId(null);
    onStatusToast(`Join request sent to ${ride.display_name}!`);
  }

  async function handlePostAnyway() {
    if (!pendingPayload) return;
    const payload = pendingPayload;
    closeMatchModal();
    await executeCreateRide(payload);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Post a Ride</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Share your cab plan with verified BPHC students • Max 3 active upcoming rides
        </p>
      </div>

      {successMessage && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50/95 dark:border-emerald-700/50 dark:bg-emerald-950/50 backdrop-blur-xs p-4 text-sm text-emerald-900 dark:text-emerald-100 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400 mt-0.5" aria-hidden="true" />
            <p className="font-medium">{successMessage}</p>
          </div>
          <div className="flex flex-wrap gap-2 pl-7">
            <button
              type="button"
              onClick={onGoToMyRides}
              className="min-h-10 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
            >
              View in My Rides
            </button>
          </div>
        </div>
      )}

      {successMessage && (
        <PushAlertsBanner contextText="Turn on push alerts for instant phone/desktop notifications when a batchmate requests to join your ride!" />
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50/95 dark:border-rose-800/60 dark:bg-rose-950/50 backdrop-blur-xs p-4 text-sm text-red-900 dark:text-rose-200 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600 dark:text-rose-400 mt-0.5" aria-hidden="true" />
            <p>{formError}</p>
          </div>
          {showManageLink && (
            <div className="pl-7">
              <button
                type="button"
                onClick={onGoToMyRides}
                className="min-h-10 rounded-xl bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 dark:bg-rose-600 dark:hover:bg-rose-500 cursor-pointer"
              >
                Go to My Rides
              </button>
            </div>
          )}
        </div>
      )}

      <form
        ref={formRef}
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="rounded-3xl border border-slate-200/80 bg-white/95 dark:border-slate-800 dark:bg-slate-900/90 backdrop-blur-xs p-5 sm:p-7 shadow-sm space-y-6"
      >
        {/* Section 1: Route */}
        <section aria-labelledby="section-route" className="space-y-4">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <h2 id="section-route" className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              1. Route
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
            <div className="space-y-1">
              <LocationSelect
                id="post-origin"
                label="Origin"
                required
                placeholder="Select pickup point"
                value={originSelect}
                customValue={originCustom}
                onSelectChange={(val) => {
                  setOriginSelect(val);
                  if (val !== CUSTOM_LOCATION_OPTION) setOriginCustom('');
                }}
                onCustomChange={setOriginCustom}
              />
              {submitAttempted && !resolvedOrigin && (
                <p className="text-xs text-red-700 dark:text-rose-300">Select a pickup point.</p>
              )}
            </div>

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

            <div className="space-y-1">
              <LocationSelect
                id="post-destination"
                label="Destination"
                required
                placeholder="Select drop point"
                value={destinationSelect}
                customValue={destinationCustom}
                onSelectChange={(val) => {
                  setDestinationSelect(val);
                  if (val !== CUSTOM_LOCATION_OPTION) setDestinationCustom('');
                }}
                onCustomChange={setDestinationCustom}
              />
              {submitAttempted && !resolvedDestination && (
                <p className="text-xs text-red-700 dark:text-rose-300">Select a drop point.</p>
              )}
            </div>
          </div>

          {isSameRoute && (
            <p className="text-xs font-medium text-red-700 dark:text-rose-300" role="alert">
              Origin and Destination must be different locations.
            </p>
          )}
        </section>

        <hr className="border-slate-100 dark:border-slate-800" />

        {/* Section 2: Schedule */}
        <section aria-labelledby="section-schedule" className="space-y-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <h2 id="section-schedule" className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              2. Schedule (IST)
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="post-date" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Departure Date <span className="text-red-600 dark:text-rose-400" aria-hidden="true">*</span>
              </label>
              <input
                id="post-date"
                name="date"
                type="date"
                required
                min={todayIst}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="field-input w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {submitAttempted && !date && (
                <p className="text-xs text-red-700 dark:text-rose-300">Departure date is required.</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="post-time" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Departure Time <span className="text-red-600 dark:text-rose-400" aria-hidden="true">*</span>
              </label>
              <input
                id="post-time"
                name="time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="field-input w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              {submitAttempted && !time && (
                <p className="text-xs text-red-700 dark:text-rose-300">Departure time is required.</p>
              )}
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">Time Flexibility</legend>
            <div className="grid grid-cols-4 gap-2">
              {FLEXIBILITY_PILLS.map((opt) => {
                const active = flexibilityMins === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFlexibilityMins(opt.value)}
                    className={`min-h-11 rounded-xl border px-2 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20 dark:border-teal-400 dark:bg-teal-950/70 dark:text-teal-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </section>

        <hr className="border-slate-100 dark:border-slate-800" />

        {/* Section 3: Ride Preferences */}
        <section aria-labelledby="section-prefs" className="space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <h2 id="section-prefs" className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              3. Ride Preferences
            </h2>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Co-travelers Needed
            </legend>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              How many people do you want to split the cab with?
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CO_TRAVELER_PILLS.map((opt) => {
                const active = coTravelers === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCoTravelers(opt.value)}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20 dark:border-teal-400 dark:bg-teal-950/70 dark:text-teal-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Gender Preference
            </legend>
            <div className="grid grid-cols-2 gap-2.5">
              {allowedGenderPrefs.map((pref) => {
                const active = genderPref === pref;
                return (
                  <button
                    key={pref}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setGenderPref(pref)}
                    className={`min-h-11 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                      active
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20 dark:border-teal-400 dark:bg-teal-950/70 dark:text-teal-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {pref}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </section>

        <hr className="border-slate-100 dark:border-slate-800" />

        {/* Section 4: Ride Details & Privacy */}
        <section aria-labelledby="section-details" className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <h2 id="section-details" className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              4. Ride Details &amp; Privacy
            </h2>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="post-name" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Display Name <span className="text-red-600 dark:text-rose-400" aria-hidden="true">*</span>
            </label>
            <input
              id="post-name"
              name="displayName"
              type="text"
              required
              minLength={2}
              maxLength={50}
              autoComplete="given-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="field-input w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="post-notes" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                Notes (optional)
              </label>
              <span className="text-xs text-slate-400">{notes.length}/200</span>
            </div>
            <textarea
              id="post-notes"
              name="notes"
              rows={2}
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Flight AI 542 lands at 5:30 PM, 2 trolley bags"
              className="w-full rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/75 dark:border-emerald-700/50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-950 dark:text-emerald-100 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-emerald-900 dark:text-emerald-200">
              <MessageSquareLock className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <span>Zero phone numbers stored</span>
            </div>
            <p className="text-emerald-900/90 dark:text-emerald-200/85 leading-relaxed">
              Interested students send a join request with their verified BITS ID. You choose whether to accept and open a private 1-on-1 chat (auto-deleted 2 hours after departure).
            </p>
          </div>
        </section>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Checking matching rides...' : 'Post Ride'}
        </button>
      </form>

      {/* Smart Pre-Post Matching Rides Modal */}
      <dialog
        ref={matchDialogRef}
        aria-labelledby="match-modal-title"
        onClose={closeMatchModal}
        className="m-auto w-[calc(100%-1.5rem)] max-w-xl max-h-[86dvh] rounded-3xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 p-5 sm:p-6 text-slate-900 shadow-2xl overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id="match-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">
                Matching Ride(s) Already Available!
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save time and split an existing cab within ±2 hours of your route.
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close matching rides dialog"
            onClick={closeMatchModal}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {matchModalError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 dark:border-rose-800/60 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{matchModalError}</span>
          </div>
        )}

        <ul className="mt-4 space-y-3">
          {matchingRides.map((ride) => {
            const posterYear = computeAcademicYearInfo(
              ride.poster_program_code,
              ride.poster_admission_year
            );
            const isSameYear = posterYear.yearRank === myYearInfo.yearRank;
            const existingReq = requestsByRide[ride.id];

            return (
              <li
                key={ride.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-800/70 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{ride.display_name}</span>
                    <span className="rounded-full bg-white border border-slate-200 dark:bg-slate-800 dark:border-slate-700 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {posterYear.yearLabel}
                    </span>
                    {isSameYear && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/60">
                        <Sparkles className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        Same Year
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 dark:bg-slate-900 dark:border-slate-700 px-3 py-1 font-semibold text-slate-800 dark:text-slate-100">
                    <Calendar className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                    {formatIstDateTime(ride.departure_time)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 dark:bg-slate-900 dark:border-slate-700 px-2.5 py-1 text-slate-700 dark:text-slate-300">
                    <Clock className="h-3 w-3 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    {formatFlexibilityBadge(ride.flexibility_mins)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 border border-teal-200/70 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800">
                    <Users className="h-3 w-3 text-teal-700 dark:text-teal-400" aria-hidden="true" />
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
                  <p className="rounded-xl bg-white border border-slate-200/80 dark:bg-slate-900 dark:border-slate-700 px-3 py-2 text-xs text-slate-700 dark:text-slate-300">
                    {ride.notes}
                  </p>
                )}

                {!existingReq ? (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      maxLength={250}
                      value={matchIntroNotes[ride.id] ?? ''}
                      onChange={(e) =>
                        setMatchIntroNotes((prev) => ({ ...prev, [ride.id]: e.target.value }))
                      }
                      placeholder="Optional note (e.g., 1 person, 1 bag, ready at gate)"
                      className="w-full min-h-10 rounded-xl border border-slate-300/90 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      disabled={requestingMatchId === ride.id}
                      onClick={() => void handleRequestMatchingRide(ride)}
                      className="min-h-11 w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-105 disabled:opacity-60 cursor-pointer"
                    >
                      {requestingMatchId === ride.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {requestingMatchId === ride.id ? 'Sending...' : 'Request to Join'}
                    </button>
                  </div>
                ) : existingReq.status === 'accepted' ? (
                  <button
                    type="button"
                    onClick={() => {
                      closeMatchModal();
                      onOpenChat({
                        requestId: existingReq.id,
                        rideId: ride.id,
                        partnerName: ride.display_name,
                        partnerYearLabel: posterYear.yearLabel,
                        origin: ride.origin,
                        destination: ride.destination,
                        departureTimeIso: ride.departure_time,
                      });
                    }}
                    className="min-h-10 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-105 cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Accepted — Open Chat
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 dark:bg-amber-950/60 dark:border-amber-800/60 dark:text-amber-200 px-3 py-1.5 text-xs font-semibold text-amber-900">
                    <Send className="h-3 w-3" aria-hidden="true" />
                    {existingReq.status === 'pending' ? 'Request Pending' : 'Declined'}
                  </span>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5 border-t border-slate-200 dark:border-slate-700 pt-4">
          <button
            type="button"
            autoFocus
            onClick={closeMatchModal}
            className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            Go Back &amp; Edit
          </button>
          <button
            type="button"
            onClick={() => void handlePostAnyway()}
            className="min-h-11 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:brightness-105 cursor-pointer"
          >
            Post My Ride Anyway
          </button>
        </div>
      </dialog>
    </div>
  );
}
