import { useState } from 'react';
import { Car, Clock, Lock, MessageSquareLock, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { BotanicalMarginSprigs } from './BotanicalDecor';
import { Footer } from './Footer';
import { InstallAppButton } from './InstallAppButton';
import { ThemeToggleButton } from './ThemeToggleButton';

interface AuthGateProps {
  accessDeniedMessage: string | null;
  onDismissError: () => void;
  onOpenPrivacy: () => void;
}

export function AuthGate({
  accessDeniedMessage,
  onDismissError,
  onOpenPrivacy,
}: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    onDismissError();

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + import.meta.env.BASE_URL,
        queryParams: {
          hd: 'hyderabad.bits-pilani.ac.in',
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      setAuthError(error.message || 'Unable to start Google sign-in. Please try again.');
      setSigningIn(false);
    }
  }

  const displayError = accessDeniedMessage || authError;

  return (
    <div className="relative min-h-dvh flex flex-col justify-between px-4 py-8 sm:py-12">
      <BotanicalMarginSprigs />
      <main className="relative z-10 mx-auto w-full max-w-md my-auto">
        <div className="rounded-3xl bg-[#F8F7F4]/95 backdrop-blur-sm border border-[rgba(71,95,78,0.14)] shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)] dark:bg-[#181D20] dark:border-[rgba(169,201,179,0.16)] dark:shadow-[0_18px_46px_-12px_rgba(0,0,0,0.65)] p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#46604E] to-[#6D8B74] dark:from-[#4C8261] dark:to-[#6BA380] text-white shadow-sm">
                <Car className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#2D3430] dark:text-[#EEF3EF]">
                  BPHC Cab Pool
                </h1>
                <p className="text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
                  BITS Pilani Hyderabad Campus
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <InstallAppButton compactOnMobile />
              <ThemeToggleButton compact />
            </div>
          </div>

          <p className="text-sm text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed mb-6">
            Find trusted batchmates to split cabs between campus, RGIA Airport, and Hyderabad railway stations.
          </p>

          {displayError && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-4 py-3 text-sm text-[#B8544E] dark:text-[#E08983]"
            >
              <p className="font-semibold">Campus access required</p>
              <p className="mt-1 leading-snug">{displayError}</p>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={signingIn}
            className="botanical-btn w-full min-h-12 flex items-center justify-center gap-2.5 rounded-2xl bg-[#46604E] px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.2-1.4 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            {signingIn ? 'Redirecting to Google...' : 'Sign in with Campus Google'}
          </button>

          <p className="mt-3 text-center text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
            Restricted strictly to{' '}
            <span className="font-medium text-[#2D3430] dark:text-[#EEF3EF]">
              @hyderabad.bits-pilani.ac.in
            </span>{' '}
            accounts.
          </p>

          <div className="mt-7 border-t border-[rgba(71,95,78,0.14)] dark:border-[rgba(169,201,179,0.14)] pt-5 space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#5E6B63] dark:text-[#9BA8A0]">
              Built-in Student Privacy
            </h2>
            <ul className="space-y-2.5 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              <li className="flex items-start gap-2.5">
                <Lock className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  Zero stored phone numbers—we never ask for your number on signup or ride posting.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <MessageSquareLock className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  Approval-only private 1-on-1 chat: review a student&apos;s verified BITS ID before accepting.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  All rides, requests, and chat messages auto-delete 2 hours after departure.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  Gender-specific rides are strictly isolated and protected by a 5-requests/day limit.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </main>

      <Footer onOpenPrivacy={onOpenPrivacy} />
    </div>
  );
}
