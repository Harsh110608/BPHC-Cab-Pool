import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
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
import { usePushAlerts } from '../context/PushAlertsContext';
import { computeAcademicYearInfo } from '../lib/academicYear';
import {
  CO_TRAVELER_PILLS,
  CUSTOM_LOCATION_OPTION,
  formatCoTravelersLabel,
  formatFlexibilityBadge,
  getAllowedGenderPrefs,
  type CoTravelerCount,
  type FlexibilityMins,
  type GenderPref,
} from '../lib/constants';
import { supabase } from '../lib/supabase';
import {
  format24hTo12h,
  formatIstDateTime,
  formatYmdToDmy,
  getMaxIstDateString,
  getTodayIstDateString,
  istDateTimeToIso,
} from '../lib/time';
import type { Database } from '../types/database';
import { BotanicalDatePicker } from './BotanicalDatePicker';
import { BotanicalTimePicker } from './BotanicalTimePicker';
import { BotanicalWindowPicker } from './BotanicalWindowPicker';
import type { ActiveChatTarget } from './ChatModal';
import { LocationSelect, resolveLocationValue } from './LocationSelect';
import type { ProfileRow } from './ProfileSetupModal';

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
  const { emptySearchDraft, clearEmptySearchDraft, clearFilters } = useRideFilters();
  const { triggerContextualAlertPrompt } = usePushAlerts();
  const todayIst = getTodayIstDateString();
  const maxIstDate = getMaxIstDateString(3);
  const myYearInfo = computeAcademicYearInfo(profile.program_code, profile.admission_year);
  const allowedGenderPrefs = getAllowedGenderPrefs(
    profile.gender === 'female' ? 'female' : 'male'
  );

  // Copy ONLY from an empty Find-a-Ride search draft; otherwise start completely clean
  const [originSelect, setOriginSelect] = useState<string>(
    () => emptySearchDraft?.originSelect || ''
  );
  const [originCustom, setOriginCustom] = useState<string>(() =>
    emptySearchDraft?.originSelect === CUSTOM_LOCATION_OPTION
      ? emptySearchDraft.originCustom
      : ''
  );
  const [destinationSelect, setDestinationSelect] = useState<string>(
    () => emptySearchDraft?.destinationSelect || ''
  );
  const [destinationCustom, setDestinationCustom] = useState<string>(() =>
    emptySearchDraft?.destinationSelect === CUSTOM_LOCATION_OPTION
      ? emptySearchDraft.destinationCustom
      : ''
  );
  const [date, setDate] = useState<string>(() => emptySearchDraft?.date || '');
  const [time, setTime] = useState<string>(() => emptySearchDraft?.targetTime || '');

  const [flexibilityMins, setFlexibilityMins] = useState<FlexibilityMins>(() =>
    emptySearchDraft?.windowMins
      ? Math.min(360, Math.max(15, emptySearchDraft.windowMins))
      : 60
  );
  const [hasSearchDraft, setHasSearchDraft] = useState<boolean>(() => Boolean(emptySearchDraft));
  const [editingTripDetails, setEditingTripDetails] = useState(false);
  const [coTravelers, setCoTravelers] = useState<CoTravelerCount>(2);
  const [isCustomCoTravelers, setIsCustomCoTravelers] = useState(false);
  const [customCoTravelersInput, setCustomCoTravelersInput] = useState('5');
  const [customCoLimitHint, setCustomCoLimitHint] = useState(false);
  const [genderPref, setGenderPref] = useState<GenderPref>('Any');

  const displayName = profile.display_name;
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
    if (submitting) return;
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
      setFlexibilityMins(60);
      setCoTravelers(2);
      setIsCustomCoTravelers(false);
      setCustomCoTravelersInput('5');
      setCustomCoLimitHint(false);
      setHasSearchDraft(false);
      setEditingTripDetails(false);
      setSubmitAttempted(false);
      clearEmptySearchDraft();
      clearFilters();

      const okMsg = 'Ride posted! Students can now send you a join request.';
      setSuccessMessage(okMsg);
      onRideCreated(okMsg);
      triggerContextualAlertPrompt();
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

    if (date > maxIstDate) {
      setFormError('Departure date can be at most 3 months from today.');
      setEditingTripDetails(true);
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

    const parsedCustomCo = Number.parseInt(customCoTravelersInput, 10);
    if (
      isCustomCoTravelers &&
      (!customCoTravelersInput || Number.isNaN(parsedCustomCo) || parsedCustomCo < 1 || parsedCustomCo > 8)
    ) {
      setFormError('Please enter a valid number of co-travelers between 1 and 8.');
      document.getElementById('post-custom-cotravelers')?.focus();
      return;
    }
    const finalSeats = isCustomCoTravelers ? parsedCustomCo : coTravelers;

    const payload = {
      displayName: trimmedName,
      origin: resolvedOrigin,
      destination: resolvedDestination,
      departureIso,
      flexibilityMins,
      seatsAvailable: finalSeats,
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
    triggerContextualAlertPrompt();
  }

  async function handlePostAnyway() {
    if (!pendingPayload) return;
    const payload = pendingPayload;
    closeMatchModal();
    await executeCreateRide(payload);
  }

  function handleResetForm() {
    setOriginSelect('');
    setOriginCustom('');
    setDestinationSelect('');
    setDestinationCustom('');
    setDate('');
    setTime('');
    setFlexibilityMins(60);
    setCoTravelers(2);
    setIsCustomCoTravelers(false);
    setCustomCoTravelersInput('5');
    setCustomCoLimitHint(false);
    setGenderPref('Any');
    setNotes('');
    setFormError(null);
    setSubmitAttempted(false);
    setHasSearchDraft(false);
    setEditingTripDetails(false);
    clearEmptySearchDraft();
  }

  const showTripSummary =
    hasSearchDraft &&
    !editingTripDetails &&
    Boolean(resolvedOrigin && resolvedDestination && date && time && !isSameRoute);

  const prefilledSummaryDateTime = showTripSummary
    ? `${formatYmdToDmy(date)} • ${format24hTo12h(time)} IST`
    : '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#2D3430] dark:text-[#EEF3EF]">Post a Ride</h1>
          <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
            Share your cab plan with verified BPHC students • Max 3 active upcoming rides
          </p>
        </div>

        {(hasSearchDraft || resolvedOrigin || resolvedDestination || date || time) && (
          <button
            type="button"
            onClick={handleResetForm}
            className="min-h-9 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-3 py-1.5 text-xs font-medium text-[#5E6B63] hover:bg-[#E1ECE4]/70 hover:text-[#2D3430] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#A5B3AA] dark:hover:text-[#EEF3EF] cursor-pointer"
          >
            Reset form
          </button>
        )}
      </div>

      {successMessage && (
        <div
          role="status"
          className="rounded-2xl border border-[#C6DBC9] bg-[#E1ECE4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#232D29] p-4 text-sm text-[#3A5442] dark:text-[#A8CEB4] space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
            <p className="font-medium">{successMessage}</p>
          </div>
          <div className="flex flex-wrap gap-2 pl-7">
            <button
              type="button"
              onClick={onGoToMyRides}
              className="min-h-10 rounded-xl bg-[#46604E] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
            >
              View in My Rides
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] p-4 text-sm text-[#B8544E] dark:text-[#E08983] space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 text-[#B8544E] dark:text-[#E08983] mt-0.5" aria-hidden="true" />
            <p>{formError}</p>
          </div>
          {showManageLink && (
            <div className="pl-7">
              <button
                type="button"
                onClick={onGoToMyRides}
                className="min-h-10 rounded-xl border border-[#E6B8B4] bg-[#F4DFDC] px-3.5 py-1.5 text-xs font-semibold text-[#B8544E] hover:bg-[#EED2CE] dark:border-[#5C312E] dark:bg-[#432321] dark:text-[#E08983] dark:hover:bg-[#522B28] cursor-pointer"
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
        className="rounded-3xl border border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20] p-5 sm:p-7 shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)] space-y-6"
      >
        {showTripSummary ? (
          <section
            aria-label="Pre-filled trip summary"
            className="rounded-2xl border border-[#C6DBC9] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#1F2629] p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E1ECE4] dark:bg-[#232D29] px-2.5 py-0.5 text-[11px] font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Pre-filled Trip Summary
              </span>
              <button
                type="button"
                onClick={() => setEditingTripDetails(true)}
                className="text-xs font-semibold text-[#46604E] underline decoration-[#46604E]/40 underline-offset-2 hover:text-[#3A5141] dark:text-[#88B899] dark:hover:text-[#A8CEB4] cursor-pointer"
              >
                Edit trip details
              </button>
            </div>

            <p className="text-sm sm:text-base font-bold text-[#2D3430] dark:text-[#EEF3EF] leading-snug break-words">
              {resolvedOrigin}{' '}
              <span className="text-[#46604E] dark:text-[#88B899]" aria-hidden="true">
                →
              </span>{' '}
              {resolvedDestination}
            </p>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F8F7F4] dark:bg-[#181D20] px-2.5 py-1 font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                <Calendar className="h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                {prefilledSummaryDateTime}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F8F7F4] dark:bg-[#181D20] px-2.5 py-1 font-medium">
                <Clock className="h-3.5 w-3.5 text-[#6D8B74] dark:text-[#88B899]" aria-hidden="true" />
                {formatFlexibilityBadge(flexibilityMins)}
              </span>
            </div>
          </section>
        ) : (
          <>
            {/* Section 1: Route with Growing Vine Path */}
            <section aria-labelledby="section-route" className="space-y-4">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                <h2 id="section-route" className="text-xs font-bold uppercase tracking-wider text-[#5E6B63] dark:text-[#A5B3AA]">
                  1. Route
                </h2>
              </div>

              <div className="space-y-2">
                <div className="space-y-1.5">
                  <label htmlFor="post-origin" className="block pl-8 text-xs font-semibold text-[#333A42] dark:text-[#C8D6CD]">
                    Origin <span className="text-[#B8544E] dark:text-[#E08983]" aria-hidden="true">*</span>
                  </label>
                  <div className="flex items-stretch gap-3 min-w-0">
                    <div className="relative w-5 shrink-0 flex flex-col items-center" aria-hidden="true">
                      <div className="h-12 flex items-center justify-center relative z-10">
                        <span
                          className={`h-4 w-4 rounded-full border-2 flex items-center justify-center transition-colors duration-300 ${
                            resolvedOrigin
                              ? 'border-[#46604E] bg-[#F8F7F4] dark:border-[#7EA88B] dark:bg-[#181D20]'
                              : 'border-[#6D8B74]/60 bg-[#F8F7F4] dark:border-[#4E745B] dark:bg-[#181D20]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                              resolvedOrigin ? 'bg-[#46604E] dark:bg-[#7EA88B]' : 'bg-[#6D8B74]/55 dark:bg-[#4C8261]'
                            }`}
                          />
                        </span>
                      </div>
                      <div
                        className={`w-0.5 flex-1 -mt-4 -mb-2 border-l-2 border-dotted transition-colors duration-500 ${
                          resolvedOrigin && resolvedDestination
                            ? 'border-[#46604E] dark:border-[#7EA88B]'
                            : resolvedOrigin || resolvedDestination
                              ? 'border-[#6D8B74]/75 dark:border-[#5D886B]'
                              : 'border-[#6D8B74]/40 dark:border-[rgba(169,201,179,0.18)]'
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <LocationSelect
                        id="post-origin"
                        label="Origin"
                        hideLabel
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
                        <p className="text-xs text-[#B8544E] dark:text-[#E08983]">Select a pickup point.</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="relative flex items-center justify-center min-h-9">
                  <div className="absolute left-0 inset-y-0 w-5 flex justify-center pointer-events-none" aria-hidden="true">
                    <div
                      className={`w-0.5 h-full border-l-2 border-dotted transition-colors duration-500 ${
                        resolvedOrigin && resolvedDestination
                          ? 'border-[#46604E] dark:border-[#7EA88B]'
                          : resolvedOrigin || resolvedDestination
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
                  <label htmlFor="post-destination" className="block pl-8 text-xs font-semibold text-[#333A42] dark:text-[#C8D6CD]">
                    Destination <span className="text-[#B8544E] dark:text-[#E08983]" aria-hidden="true">*</span>
                  </label>
                  <div className="flex items-stretch gap-3 min-w-0">
                    <div className="relative w-5 shrink-0 flex flex-col items-center" aria-hidden="true">
                      <div
                        className={`w-0.5 h-6 -mt-2 -mb-4 border-l-2 border-dotted transition-colors duration-500 ${
                          resolvedOrigin && resolvedDestination
                            ? 'border-[#46604E] dark:border-[#7EA88B]'
                            : resolvedOrigin || resolvedDestination
                              ? 'border-[#6D8B74]/75 dark:border-[#5D886B]'
                              : 'border-[#6D8B74]/40 dark:border-[rgba(169,201,179,0.18)]'
                        }`}
                      />
                      <div className="h-12 flex items-center justify-center relative z-10">
                        <span
                          className={`h-4 w-4 rounded-full border-2 flex items-center justify-center transition-colors duration-300 ${
                            resolvedDestination
                              ? 'border-[#46604E] bg-[#F8F7F4] dark:border-[#7EA88B] dark:bg-[#181D20]'
                              : 'border-[#6D8B74]/60 bg-[#F8F7F4] dark:border-[#4E745B] dark:bg-[#181D20]'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full transition-colors duration-300 ${
                              resolvedDestination ? 'bg-[#46604E] dark:bg-[#7EA88B]' : 'bg-[#6D8B74]/55 dark:bg-[#4C8261]'
                            }`}
                          />
                        </span>
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <LocationSelect
                        id="post-destination"
                        label="Destination"
                        hideLabel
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
                        <p className="text-xs text-[#B8544E] dark:text-[#E08983]">Select a drop point.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {isSameRoute && (
                <p className="text-xs font-medium text-[#B8544E] dark:text-[#E08983]" role="alert">
                  Origin and Destination must be different locations.
                </p>
              )}
            </section>

            <hr className="border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.16)]" />

            {/* Section 2: Schedule */}
            <section aria-labelledby="section-schedule" className="space-y-4">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                <h2 id="section-schedule" className="text-xs font-bold uppercase tracking-wider text-[#5E6B63] dark:text-[#A5B3AA]">
                  2. Schedule (IST)
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5 min-w-0">
                  <label htmlFor="post-date" className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
                    Departure Date <span className="text-[#B8544E] dark:text-[#E08983]" aria-hidden="true">*</span>
                  </label>
                  <BotanicalDatePicker
                    id="post-date"
                    value={date}
                    minDate={todayIst}
                    maxDate={maxIstDate}
                    invalid={submitAttempted && !date}
                    align="left"
                    onChange={(val) => setDate(val && val > maxIstDate ? maxIstDate : val)}
                  />
                  {submitAttempted && !date && (
                    <p className="text-xs text-[#B8544E] dark:text-[#E08983]">Departure date is required.</p>
                  )}
                </div>

                <div className="space-y-1.5 min-w-0">
                  <label htmlFor="post-time" className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
                    Departure Time <span className="text-[#B8544E] dark:text-[#E08983]" aria-hidden="true">*</span>
                  </label>
                  <BotanicalTimePicker
                    id="post-time"
                    value={time}
                    invalid={submitAttempted && !time}
                    align="right"
                    onChange={setTime}
                  />
                  {submitAttempted && !time && (
                    <p className="text-xs text-[#B8544E] dark:text-[#E08983]">Departure time is required.</p>
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        <hr className="border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.16)]" />

        {/* Flexibility + Preferences (Always shown, focused when pre-filled) */}
        <section aria-labelledby="section-prefs" className="space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
            <h2 id="section-prefs" className="text-xs font-bold uppercase tracking-wider text-[#5E6B63] dark:text-[#A5B3AA]">
              {showTripSummary ? 'Complete Your Ride Preferences' : '3. Ride Preferences'}
            </h2>
          </div>

          <div className="space-y-2">
            <label htmlFor="post-flexibility" className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
              Time Flexibility
            </label>
            <BotanicalWindowPicker
              id="post-flexibility"
              value={flexibilityMins}
              align="left"
              onChange={setFlexibilityMins}
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
              Co-travelers Needed
            </legend>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              How many people do you want to split the cab with?
            </p>
            <div className="grid grid-cols-2 min-[420px]:grid-cols-3 sm:grid-cols-5 gap-2">
              {CO_TRAVELER_PILLS.map((opt) => {
                const active = !isCustomCoTravelers && coTravelers === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setIsCustomCoTravelers(false);
                      setCoTravelers(opt.value);
                    }}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition duration-200 active:scale-[0.98] cursor-pointer ${
                      active
                        ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] ring-2 ring-[#46604E]/20 dark:border-[#7EA88B] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                        : 'border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] text-[#333A42] hover:bg-[#E1ECE4]/50 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#C8D6CD] dark:hover:bg-[#1C2A24]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={isCustomCoTravelers}
                onClick={() => {
                  setIsCustomCoTravelers(true);
                  setCustomCoLimitHint(false);
                  const parsed = Number.parseInt(customCoTravelersInput, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 8) {
                    setCoTravelers(parsed);
                  } else {
                    setCustomCoTravelersInput('5');
                    setCoTravelers(5);
                  }
                }}
                className={`min-h-11 col-span-2 min-[420px]:col-span-1 rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition duration-200 active:scale-[0.98] cursor-pointer ${
                  isCustomCoTravelers
                    ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] ring-2 ring-[#46604E]/20 dark:border-[#7EA88B] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                    : 'border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] text-[#333A42] hover:bg-[#E1ECE4]/50 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#C8D6CD] dark:hover:bg-[#1C2A24]'
                }`}
              >
                Custom
              </button>
            </div>

            {isCustomCoTravelers && (
              <div className="pt-1.5 flex flex-wrap items-center gap-3 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#EFF4F0]/75 px-3 py-2.5 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#1F2629]">
                <input
                  id="post-custom-cotravelers"
                  type="text"
                  inputMode="numeric"
                  pattern="[1-8]"
                  maxLength={1}
                  placeholder="1–8"
                  value={customCoTravelersInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setCustomCoTravelersInput('');
                      setCustomCoLimitHint(false);
                      return;
                    }
                    if (!/^\d+$/.test(raw)) {
                      return;
                    }
                    const parsed = Number.parseInt(raw, 10);
                    if (parsed < 1 || parsed > 8) {
                      setCustomCoLimitHint(true);
                      return;
                    }
                    setCustomCoLimitHint(false);
                    setCustomCoTravelersInput(String(parsed));
                    setCoTravelers(parsed);
                  }}
                  aria-label="Exact number of co-travelers (1 to 8)"
                  className="w-20 rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-3 py-2 text-center text-sm font-semibold tabular-nums text-[#2D3430] focus:border-[#46604E] focus:outline-none dark:border-[rgba(169,201,179,0.22)] dark:bg-[#101915] dark:text-[#EEF3EF] dark:focus:border-[#6BA380]"
                />
                <span
                  className={`text-xs ${
                    customCoLimitHint
                      ? 'font-semibold text-[#B8544E] dark:text-[#E08983]'
                      : 'text-[#5E6B63] dark:text-[#A5B3AA]'
                  }`}
                >
                  {customCoLimitHint ? 'Max 8 co-travelers' : 'Max 8 co-travelers (1–8)'}
                </span>
              </div>
            )}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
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
                    className={`min-h-11 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold transition duration-200 active:scale-[0.98] cursor-pointer ${
                      active
                        ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] ring-2 ring-[#46604E]/20 dark:border-[#7EA88B] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                        : 'border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] text-[#333A42] hover:bg-[#E1ECE4]/50 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#C8D6CD] dark:hover:bg-[#1C2A24]'
                    }`}
                  >
                    {pref}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </section>

        <hr className="border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.16)]" />

        {/* Section 4: Ride Details & Privacy */}
        <section aria-labelledby="section-details" className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
            <h2 id="section-details" className="text-xs font-bold uppercase tracking-wider text-[#5E6B63] dark:text-[#A5B3AA]">
              4. Ride Details &amp; Privacy
            </h2>
          </div>

          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="post-name" className="flex items-center gap-1.5 text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
                  <span>Display Name</span>
                  <Lock className="h-3.5 w-3.5 text-[#5E6B63] dark:text-[#88B899]" aria-hidden="true" />
                </label>
                <input
                  id="post-name"
                  name="displayName"
                  type="text"
                  readOnly
                  aria-readonly="true"
                  value={displayName}
                  className="field-input w-full min-h-12 rounded-xl border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] px-3.5 py-2.5 text-[#5E6B63] shadow-none cursor-not-allowed dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] dark:text-[#A5B3AA]"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="post-email" className="flex items-center gap-1.5 text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
                  <span>Verified Email</span>
                  <Lock className="h-3.5 w-3.5 text-[#5E6B63] dark:text-[#88B899]" aria-hidden="true" />
                </label>
                <input
                  id="post-email"
                  name="verifiedEmail"
                  type="email"
                  readOnly
                  aria-readonly="true"
                  value={profile.email}
                  className="field-input w-full min-h-12 rounded-xl border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] px-3.5 py-2.5 text-[#5E6B63] shadow-none cursor-not-allowed dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] dark:text-[#A5B3AA]"
                />
              </div>
            </div>
            <p className="text-[11px] text-[#5E6B63] dark:text-[#9BA8A0]">
              Locked to your signed-in account to prevent ride spam or impersonation.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="post-notes" className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
                Notes (optional)
              </label>
              <span className="text-xs text-[#5E6B63] dark:text-[#9BA8A0]">{notes.length}/200</span>
            </div>
            <textarea
              id="post-notes"
              name="notes"
              rows={2}
              maxLength={200}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Flight AI 542 lands at 5:30 PM, 2 trolley bags"
              className="w-full rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-3.5 py-2.5 text-[#2D3430] placeholder:text-[#5E6B63]/65 shadow-2xs focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:placeholder:text-[#8EA195]"
            />
          </div>

          <div className="rounded-2xl border border-[#C6DBC9] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#1F2629] p-4 text-xs text-[#3A5442] dark:text-[#A8CEB4] space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              <MessageSquareLock className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
              <span>Zero phone numbers stored</span>
            </div>
            <p className="text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed">
              Interested students send a join request with their verified BITS email. You choose whether to accept and open a private 1-on-1 chat (permanently deleted 2 hours after the ride expires).
            </p>
          </div>
        </section>

        <div className="space-y-1.5">
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#46604E] px-5 py-3 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Checking matching rides...' : 'Post Ride'}
          </button>
          <p className="text-center text-[11px] text-[#5E6B63] dark:text-[#A5B3AA]">
            No phone numbers needed — private 1-on-1 chat unlocks in My Rides once accepted.
          </p>
        </div>
      </form>

      {/* Smart Pre-Post Matching Rides Modal */}
      <dialog
        ref={matchDialogRef}
        aria-labelledby="match-modal-title"
        onClose={closeMatchModal}
        className="m-auto w-[calc(100%-1.5rem)] max-w-xl max-h-[86dvh] rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] dark:text-[#EEF3EF] p-5 sm:p-6 text-[#2D3430] shadow-2xl overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#46604E] to-[#6D8B74] dark:from-[#4E745B] dark:to-[#7EA88B] text-white shadow-xs">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 id="match-modal-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                Matching Ride(s) Already Available!
              </h1>
              <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                Save time and split an existing cab within ±2 hours of your route.
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close matching rides dialog"
            onClick={closeMatchModal}
            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#A5B3AA] dark:hover:bg-[#2A332F] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {matchModalError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-3.5 py-2.5 text-xs text-[#B8544E] dark:text-[#E08983] flex items-start gap-2"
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
                className="rounded-2xl border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#1F2629] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#2D3430] dark:text-[#EEF3EF]">{ride.display_name}</span>
                    <span className="rounded-full bg-[#E1ECE4] border border-[#C6DBC9] dark:bg-[#232D29] dark:border-[rgba(169,201,179,0.2)] px-2.5 py-0.5 text-xs font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
                      {posterYear.yearLabel}
                    </span>
                    {isSameYear && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E1ECE4] px-2.5 py-0.5 text-xs font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                        <Sparkles className="h-3 w-3 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                        Same Year
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F8F7F4] border border-[rgba(71,95,78,0.14)] dark:bg-[#181D20] dark:border-[rgba(169,201,179,0.16)] px-3 py-1 font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                    <Calendar className="h-3.5 w-3.5 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                    {formatIstDateTime(ride.departure_time)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F8F7F4] border border-[rgba(71,95,78,0.14)] dark:bg-[#181D20] dark:border-[rgba(169,201,179,0.16)] px-2.5 py-1 text-[#5E6B63] dark:text-[#A5B3AA]">
                    <Clock className="h-3 w-3 text-[#6D8B74] dark:text-[#88B899]" aria-hidden="true" />
                    {formatFlexibilityBadge(ride.flexibility_mins)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E1ECE4] px-2.5 py-1 font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                    <Users className="h-3 w-3 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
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
                  <p className="rounded-xl bg-[#F8F7F4] border border-[rgba(71,95,78,0.12)] dark:bg-[#181D20] dark:border-[rgba(169,201,179,0.16)] px-3 py-2 text-xs text-[#333A42] dark:text-[#C8D6CD]">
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
                      className="w-full min-h-10 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-3 py-1.5 text-xs text-[#2D3430] placeholder:text-[#5E6B63]/65 focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:placeholder:text-[#8EA195]"
                    />
                    <button
                      type="button"
                      disabled={requestingMatchId === ride.id}
                      onClick={() => void handleRequestMatchingRide(ride)}
                      className="min-h-11 w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#46604E] px-4 py-2 text-xs font-semibold text-white shadow-xs transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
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
                    className="min-h-10 inline-flex items-center gap-1.5 rounded-xl bg-[#6D8B74] px-4 py-2 text-xs font-semibold text-white shadow-xs transition duration-200 hover:bg-[#5B7862] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Accepted — Open Chat
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5EFE4] border border-[#E4D5B8] dark:bg-[#2A2419] dark:border-[#493D28] dark:text-[#DFC592] px-3 py-1.5 text-xs font-semibold text-[#7A6136]">
                    <Send className="h-3 w-3" aria-hidden="true" />
                    {existingReq.status === 'pending' ? 'Request Pending' : 'Declined'}
                  </span>
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-6 flex flex-wrap justify-end gap-2.5 border-t border-[rgba(71,95,78,0.14)] dark:border-[rgba(169,201,179,0.16)] pt-4">
          <button
            type="button"
            autoFocus
            onClick={closeMatchModal}
            className="min-h-11 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-4 py-2 text-sm font-medium text-[#333A42] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
          >
            Go Back &amp; Edit
          </button>
          <button
            type="button"
            onClick={() => void handlePostAnyway()}
            className="min-h-11 rounded-xl bg-[#46604E] px-5 py-2 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3A5141] active:scale-[0.98] dark:bg-[#4C8261] dark:hover:bg-[#599470] cursor-pointer"
          >
            Post My Ride Anyway
          </button>
        </div>
      </dialog>
    </div>
  );
}
