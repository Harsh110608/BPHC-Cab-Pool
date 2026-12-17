import { useMemo, useState } from 'react';
import { AlertCircle, BadgeCheck, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import {
  computeAcademicYearInfo,
  manualYearChoiceToBatch,
  parseEmailAcademicInfo,
  type ManualYearChoice,
} from '../lib/academicYear';
import type { ProfileGender } from '../lib/constants';
import { supabase } from '../lib/supabase';
import type { Database } from '../types/database';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];

interface ProfileSetupModalProps {
  userId: string;
  email: string;
  defaultDisplayName: string;
  onProfileSaved: (profile: ProfileRow) => void;
}

const MANUAL_YEAR_OPTIONS: Array<{ value: ManualYearChoice; label: string }> = [
  { value: '1', label: '1st Year (UG)' },
  { value: '2', label: '2nd Year (UG)' },
  { value: '3', label: '3rd Year (UG)' },
  { value: '4', label: '4th Year (UG)' },
  { value: '5', label: '5th Year (Dual / Integrated)' },
  { value: 'pg', label: 'PG / M.E.' },
  { value: 'phd', label: 'PhD' },
];

export function ProfileSetupModal({
  userId,
  email,
  defaultDisplayName,
  onProfileSaved,
}: ProfileSetupModalProps) {
  const detectedBatch = useMemo(() => parseEmailAcademicInfo(email), [email]);
  const detectedYearInfo = useMemo(
    () =>
      detectedBatch
        ? computeAcademicYearInfo(detectedBatch.programCode, detectedBatch.admissionYear)
        : null,
    [detectedBatch]
  );

  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [gender, setGender] = useState<ProfileGender | null>(null);
  const [manualYear, setManualYear] = useState<ManualYearChoice | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 50) {
      setError('Display name must be between 2 and 50 characters.');
      return;
    }

    if (!gender) {
      setError('Please select your gender to continue.');
      return;
    }

    let programCode: 'f' | 'h' | 'p';
    let admissionYear: number;

    if (detectedBatch) {
      programCode = detectedBatch.programCode;
      admissionYear = detectedBatch.admissionYear;
    } else {
      if (!manualYear) {
        setError('Please select your current academic year.');
        return;
      }
      const mapped = manualYearChoiceToBatch(manualYear);
      programCode = mapped.programCode;
      admissionYear = mapped.admissionYear;
    }

    setSaving(true);

    const { data, error: insertError } = await supabase
      .from('profiles')
      .insert({
        user_id: userId,
        display_name: trimmedName,
        email,
        gender,
        program_code: programCode,
        admission_year: admissionYear,
      })
      .select()
      .single();

    if (insertError || !data) {
      setError(insertError?.message || 'Unable to save profile. Please try again.');
      setSaving(false);
      return;
    }

    onProfileSaved(data);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/75 backdrop-blur-sm p-4 overflow-y-auto">
      <section
        aria-labelledby="onboarding-title"
        className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white dark:border-slate-700 dark:bg-slate-900 p-6 sm:p-7 shadow-2xl my-auto"
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="onboarding-title" className="text-lg font-bold text-slate-900 dark:text-white">
              Complete Your Profile
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              One-time setup for safe campus cab matching
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 dark:border-rose-800/60 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-red-800 dark:text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="onboard-name" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Display Name <span className="text-red-600 dark:text-rose-400" aria-hidden="true">*</span>
            </label>
            <input
              id="onboard-name"
              name="displayName"
              type="text"
              required
              minLength={2}
              maxLength={50}
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-12 rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950 px-3.5 py-2.5 text-slate-900 dark:text-slate-100 shadow-2xs transition focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Gender <span className="text-red-600 dark:text-rose-400" aria-hidden="true">*</span>
            </legend>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { value: 'male', label: 'Male' },
                  { value: 'female', label: 'Female' },
                ] as const
              ).map((option) => {
                const selected = gender === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setGender(option.value)}
                    className={`min-h-12 rounded-xl border px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
                      selected
                        ? 'border-teal-700 bg-teal-50 text-teal-900 ring-2 ring-teal-500/20 dark:border-teal-400 dark:bg-teal-950/70 dark:text-teal-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>Locked after saving to keep gender-specific rides safe.</span>
            </p>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="onboard-year" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
              Academic Year <span className="text-red-600 dark:text-rose-400" aria-hidden="true">*</span>
            </label>

            {detectedBatch && detectedYearInfo ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 dark:border-emerald-700/50 dark:bg-emerald-950/50 px-3.5 py-3 text-sm text-emerald-900 dark:text-emerald-200">
                <div className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  <span className="font-semibold">
                    Detected from {detectedBatch.sourcePrefix} • {detectedYearInfo.yearLabel}
                  </span>
                </div>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Auto-updates Aug 1</span>
              </div>
            ) : (
              <>
                <select
                  id="onboard-year"
                  name="academicYear"
                  required
                  value={manualYear}
                  onChange={(e) => setManualYear(e.target.value as ManualYearChoice)}
                  className="w-full min-h-12 rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950 px-3.5 py-2.5 text-slate-900 dark:text-slate-100 shadow-2xs transition focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
                >
                  <option value="" disabled className="dark:bg-slate-900">
                    Select your current academic year
                  </option>
                  {MANUAL_YEAR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="dark:bg-slate-900">
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Stored as batch admission year so it rolls up automatically every August 1st.
                </p>
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 px-3.5 py-2.5 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400 mt-0.5" aria-hidden="true" />
            <span>
              Your batch year prioritizes rides with fellow batchmates. We never store your phone number.
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-12 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving profile...' : 'Save & Enter BPHC Cab Pool'}
          </button>
        </form>
      </section>
    </div>
  );
}
