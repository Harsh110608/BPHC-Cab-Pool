import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Lock,
  MapPin,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useRideFilters } from '../context/FiltersContext';
import {
  CO_TRAVELER_PILLS,
  CUSTOM_LOCATION_OPTION,
  FLEXIBILITY_PILLS,
  WHATSAPP_REGEX,
  WHATSAPP_STORAGE_KEY,
  getAllowedGenderPrefs,
  type CoTravelerCount,
  type FlexibilityMins,
  type GenderPref,
} from '../lib/constants';
import { supabase } from '../lib/supabase';
import { getTodayIstDateString, istDateTimeToIso } from '../lib/time';
import { LocationSelect, resolveLocationValue } from './LocationSelect';
import type { ProfileRow } from './ProfileSetupModal';

interface PostRideViewProps {
  profile: ProfileRow;
  onRideCreated: (message: string) => void;
  onGoToMyRides: () => void;
}

function getStoredWhatsApp(): string {
  try {
    return localStorage.getItem(WHATSAPP_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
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
}: PostRideViewProps) {
  const { filters } = useRideFilters();
  const todayIst = getTodayIstDateString();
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
  // Departure time ALWAYS starts empty by default
  const [time, setTime] = useState<string>('');

  const [flexibilityMins, setFlexibilityMins] = useState<FlexibilityMins>(60);
  const [coTravelers, setCoTravelers] = useState<CoTravelerCount>(2);
  const [genderPref, setGenderPref] = useState<GenderPref>('Any');

  const [displayName, setDisplayName] = useState(profile.display_name);
  const [whatsappNumber, setWhatsappNumber] = useState(getStoredWhatsApp);
  // Strictly opt-in: unchecked by default
  const [rememberNumber, setRememberNumber] = useState(false);
  const [notes, setNotes] = useState('');

  const [swapRotated, setSwapRotated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showManageLink, setShowManageLink] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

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
  const cleanPhone = whatsappNumber.replace(/\D/g, '');
  const isPhoneValid = WHATSAPP_REGEX.test(cleanPhone);
  const isSameRoute =
    resolvedOrigin.length > 0 &&
    resolvedDestination.length > 0 &&
    resolvedOrigin.toLowerCase() === resolvedDestination.toLowerCase();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitAttempted(true);
    setPhoneTouched(true);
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

    if (!isPhoneValid) {
      setFormError('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      document.getElementById('post-whatsapp')?.focus();
      return;
    }

    let departureIso: string;
    try {
      departureIso = istDateTimeToIso(date, time);
    } catch {
      setFormError('Please select a valid IST date and time.');
      return;
    }

    if (Date.parse(departureIso) <= Date.now() - 5 * 60 * 1000) {
      setFormError('Departure time must be in the future (IST).');
      document.getElementById('post-time')?.focus();
      return;
    }

    setSubmitting(true);

    try {
      // Frontend duplicate pre-check before RPC
      const { data: existingRides } = await supabase
        .from('rides')
        .select('id, origin, destination, departure_time, status')
        .eq('user_id', profile.user_id)
        .eq('status', 'open');

      const hasDuplicate = (existingRides ?? []).some(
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

      if (rememberNumber) {
        try {
          localStorage.setItem(WHATSAPP_STORAGE_KEY, cleanPhone);
        } catch {
          // Ignore storage quota errors
        }
      } else {
        try {
          localStorage.removeItem(WHATSAPP_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      }

      const { error } = await supabase.rpc('create_ride_with_contact', {
        p_display_name: trimmedName,
        p_origin: resolvedOrigin,
        p_destination: resolvedDestination,
        p_departure_time: departureIso,
        p_flexibility_mins: flexibilityMins,
        p_seats_available: coTravelers,
        p_gender_pref: genderPref,
        p_notes: notes.trim(),
        p_whatsapp_number: cleanPhone,
      });

      if (error) {
        const msg = error.message || 'Could not post ride.';
        if (error.code === '23505') {
          setShowManageLink(true);
          setFormError(
            'You already posted an active ride for this route on this date. Manage it in My Rides.'
          );
          setSubmitting(false);
          return;
        }
        if (msg.toLowerCase().includes('maximum 3 active')) {
          setShowManageLink(true);
        }
        setFormError(msg);
        setSubmitting(false);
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

      const okMsg = 'Ride posted! Eligible BPHC students can now reach out via WhatsApp.';
      setSuccessMessage(okMsg);
      onRideCreated(okMsg);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unexpected error while posting ride.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Post a Ride</h1>
        <p className="text-xs text-slate-500">
          Share your cab plan with verified campus students • Max 3 active upcoming rides
        </p>
      </div>

      {successMessage && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
            <p className="font-medium">{successMessage}</p>
          </div>
          <div className="flex flex-wrap gap-2 pl-7">
            <button
              type="button"
              onClick={onGoToMyRides}
              className="min-h-10 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              View in My Rides
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p>{formError}</p>
          </div>
          {showManageLink && (
            <div className="pl-7">
              <button
                type="button"
                onClick={onGoToMyRides}
                className="min-h-10 rounded-xl bg-red-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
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
        className="rounded-3xl border border-slate-200/80 bg-white/95 backdrop-blur-xs p-5 sm:p-7 shadow-sm space-y-6"
      >
        {/* Section 1: Route */}
        <section aria-labelledby="section-route" className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <MapPin className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 id="section-route" className="text-sm font-bold uppercase tracking-wider text-slate-700">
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
                <p className="text-xs text-red-700">Select a pickup point.</p>
              )}
            </div>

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
                <p className="text-xs text-red-700">Select a drop point.</p>
              )}
            </div>
          </div>

          {isSameRoute && (
            <p className="text-xs font-medium text-red-700" role="alert">
              Origin and Destination must be different locations.
            </p>
          )}
        </section>

        <hr className="border-slate-100" />

        {/* Section 2: Schedule */}
        <section aria-labelledby="section-schedule" className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <CalendarClock className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 id="section-schedule" className="text-sm font-bold uppercase tracking-wider text-slate-700">
              2. Schedule (IST)
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="post-date" className="block text-sm font-medium text-slate-700">
                Departure Date <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                id="post-date"
                name="date"
                type="date"
                required
                min={todayIst}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="field-input w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
              />
              {submitAttempted && !date && (
                <p className="text-xs text-red-700">Departure date is required.</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="post-time" className="block text-sm font-medium text-slate-700">
                Departure Time <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                id="post-time"
                name="time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="field-input w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
              />
              {submitAttempted && !time && (
                <p className="text-xs text-red-700">Departure time is required.</p>
              )}
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">Time Flexibility</legend>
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
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </section>

        <hr className="border-slate-100" />

        {/* Section 3: Ride Preferences */}
        <section aria-labelledby="section-prefs" className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <Users className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 id="section-prefs" className="text-sm font-bold uppercase tracking-wider text-slate-700">
              3. Ride Preferences
            </h2>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">
              Co-travelers Needed
            </legend>
            <p className="text-xs text-slate-500">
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
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">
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
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pref}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </section>

        <hr className="border-slate-100" />

        {/* Section 4: Contact & Privacy */}
        <section aria-labelledby="section-contact" className="space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <ShieldCheck className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <h2 id="section-contact" className="text-sm font-bold uppercase tracking-wider text-slate-700">
              4. Contact &amp; Privacy
            </h2>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="post-name" className="block text-sm font-medium text-slate-700">
              Display Name <span className="text-red-600" aria-hidden="true">*</span>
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
              className="field-input w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="post-whatsapp" className="block text-sm font-medium text-slate-700">
              WhatsApp Number (10-digit Indian mobile){' '}
              <span className="text-red-600" aria-hidden="true">*</span>
            </label>
            <div className="flex items-stretch">
              <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-300/90 bg-slate-50 px-3.5 text-sm font-semibold text-slate-600">
                +91
              </span>
              <input
                id="post-whatsapp"
                name="whatsapp"
                type="text"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                required
                pattern="[6-9][0-9]{9}"
                aria-describedby="post-privacy-shield"
                aria-invalid={phoneTouched && !isPhoneValid ? 'true' : 'false'}
                value={whatsappNumber}
                onChange={(e) => {
                  setWhatsappNumber(e.target.value.replace(/\D/g, '').slice(0, 10));
                  if (formError) setFormError(null);
                }}
                onBlur={() => setPhoneTouched(true)}
                placeholder="9876543210"
                className={`field-input w-full min-h-12 rounded-r-xl border px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 ${
                  phoneTouched && !isPhoneValid
                    ? 'border-red-500 bg-red-50'
                    : 'border-slate-300/90 bg-white'
                }`}
              />
            </div>
            {phoneTouched && !isPhoneValid && (
              <p className="text-xs text-red-700">
                Enter a 10-digit mobile number starting with 6, 7, 8, or 9.
              </p>
            )}

            {/* High-Trust Privacy Shield Callout */}
            <div
              id="post-privacy-shield"
              className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 to-teal-50/70 p-4 text-xs text-emerald-950 space-y-2"
            >
              <div className="flex items-center gap-2 font-bold text-emerald-900">
                <Lock className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>Your number stays protected &amp; never publicly listed.</span>
              </div>
              <ul className="space-y-1 text-emerald-900/90 pl-1">
                <li>• Hidden from ride cards and page code — never displayed or searchable.</li>
                <li>• Only opens via direct WhatsApp handoff for eligible verified campus accounts (capped at 5 contacts/day).</li>
                <li>• Every student who clicks to chat has their name, year &amp; email logged for you in <strong>My Rides</strong>.</li>
                <li>• Locks immediately when you tap <strong>Mark as Full</strong> and auto-deletes after your ride ends.</li>
              </ul>
            </div>

            <label className="inline-flex items-start gap-2 pt-1 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberNumber}
                onChange={(e) => setRememberNumber(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-teal-700"
              />
              <span>
                Remember my WhatsApp number on this device{' '}
                <span className="text-slate-400">(Optional — saved locally in this browser only)</span>
              </span>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="post-notes" className="block text-sm font-medium text-slate-700">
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
              className="w-full rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>
        </section>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Posting ride...' : 'Post Ride'}
        </button>
      </form>
    </div>
  );
}
