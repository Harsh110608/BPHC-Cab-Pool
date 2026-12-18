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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2D3430]/50 dark:bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <section
        aria-labelledby="onboarding-title"
        className="w-full max-w-md rounded-3xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20] p-6 sm:p-7 shadow-[0_18px_40px_-10px_rgba(45,52,48,0.16)] my-auto"
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#46604E] to-[#6D8B74] dark:from-[#4C8261] dark:to-[#6BA380] text-white shadow-sm">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="onboarding-title" className="text-lg font-bold text-[#2D3430] dark:text-[#EEF3EF]">
              Complete Your Profile
            </h1>
            <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              One-time setup for safe campus cab matching
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-3.5 py-2.5 text-xs text-[#B8544E] dark:text-[#E08983] flex items-start gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="onboard-name" className="block text-sm font-medium text-[#333A42] dark:text-[#D5DFD8]">
              Display Name <span className="text-[#B8544E] dark:text-[#E08983]" aria-hidden="true">*</span>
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
              className="w-full min-h-12 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] px-3.5 py-2.5 text-[#2D3430] dark:text-[#EEF3EF] shadow-2xs transition focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:focus:border-[#6BA380]"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-[#333A42] dark:text-[#D5DFD8]">
              Gender <span className="text-[#B8544E] dark:text-[#E08983]" aria-hidden="true">*</span>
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
                    className={`botanical-btn min-h-12 rounded-xl border px-4 py-2.5 text-sm font-semibold cursor-pointer ${
                      selected
                        ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] ring-2 ring-[#46604E]/20 dark:border-[#6BA380] dark:bg-[#26322C] dark:text-[#A8CEB4]'
                        : 'border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] text-[#333A42] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#D5DFD8] dark:hover:bg-[#2A332F]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
              <span>Locked after saving to keep gender-specific rides safe.</span>
            </p>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="onboard-year" className="block text-sm font-medium text-[#333A42] dark:text-[#D5DFD8]">
              Academic Year <span className="text-[#B8544E] dark:text-[#E08983]" aria-hidden="true">*</span>
            </label>

            {detectedBatch && detectedYearInfo ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#C6DBC9] bg-[#E1ECE4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#232D29] px-3.5 py-3 text-sm text-[#3A5442] dark:text-[#A8CEB4]">
                <div className="flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                  <span className="font-semibold">
                    Detected from {detectedBatch.sourcePrefix} • {detectedYearInfo.yearLabel}
                  </span>
                </div>
                <span className="text-xs font-medium text-[#46604E] dark:text-[#88B899]">Auto-updates Aug 1</span>
              </div>
            ) : (
              <>
                <select
                  id="onboard-year"
                  name="academicYear"
                  required
                  value={manualYear}
                  onChange={(e) => setManualYear(e.target.value as ManualYearChoice)}
                  className="w-full min-h-12 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] px-3.5 py-2.5 text-[#2D3430] dark:text-[#EEF3EF] shadow-2xs transition focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20"
                >
                  <option value="" disabled className="dark:bg-[#181D20]">
                    Select your current academic year
                  </option>
                  {MANUAL_YEAR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="dark:bg-[#181D20]">
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                  Stored as batch admission year so it rolls up automatically every August 1st.
                </p>
              </>
            )}
          </div>

          <div className="rounded-xl border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
            <span>
              Your batch year prioritizes rides with fellow batchmates. We never store your phone number.
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="botanical-btn w-full min-h-12 rounded-xl bg-[#46604E] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving profile...' : 'Save & Enter BPHC Cab Pool'}
          </button>
        </form>
      </section>
    </div>
  );
}
