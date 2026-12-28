import { useCallback, useEffect, useRef, useState } from 'react';
import { Car, Check, CheckCircle2, Clock, Copy, ExternalLink, Loader2, Lock, MessageCircle, MessageSquareLock, Search, ShieldCheck } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { GOOGLE_CLIENT_ID, isCampusEmail } from '../lib/constants';
import { isEmbeddedWebView } from '../lib/device';
import { supabase } from '../lib/supabase';
import type { GoogleCredentialResponse } from '../types/google-gsi';
import { BotanicalMarginSprigs } from './BotanicalDecor';
import { Footer } from './Footer';
import { ThemeToggleButton } from './ThemeToggleButton';

interface AuthGateProps {
  accessDeniedMessage: string | null;
  onDismissError: () => void;
  onOpenPrivacy: () => void;
}

async function generateNoncePair(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const rawNonce = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');

  const encoded = new TextEncoder().encode(rawNonce);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const hashedNonce = Array.from(new Uint8Array(hashBuffer), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');

  return { rawNonce, hashedNonce };
}

function decodeJwtEmail(credential: string): string | null {
  try {
    const parts = credential.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = window.atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const payload = JSON.parse(json) as { email?: unknown };
    return typeof payload.email === 'string' ? payload.email : null;
  } catch {
    return null;
  }
}

export function AuthGate({
  accessDeniedMessage,
  onDismissError,
  onOpenPrivacy,
}: AuthGateProps) {
  const { isDark } = useTheme();
  const [gsiReady, setGsiReady] = useState(
    () => typeof window !== 'undefined' && Boolean(window.google?.accounts?.id)
  );
  const [gsiLoadError, setGsiLoadError] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [inAppBrowser] = useState<boolean>(() => isEmbeddedWebView());
  const [linkCopied, setLinkCopied] = useState(false);

  const buttonContainerRef = useRef<HTMLDivElement>(null);
  const rawNonceRef = useRef<string>('');
  const isDarkRef = useRef<boolean>(isDark);
  isDarkRef.current = isDark;

  const callbackRef = useRef<(response: GoogleCredentialResponse) => Promise<void>>(
    async () => {}
  );

  const renderGsiButton = useCallback(async () => {
    const googleId = window.google?.accounts?.id;
    const container = buttonContainerRef.current;
    if (!googleId || !container) return;

    const { rawNonce, hashedNonce } = await generateNoncePair();
    rawNonceRef.current = rawNonce;

    googleId.initialize({
      client_id: GOOGLE_CLIENT_ID,
      nonce: hashedNonce,
      hd: 'hyderabad.bits-pilani.ac.in',
      auto_select: false,
      ux_mode: 'popup',
      callback: (response) => {
        void callbackRef.current(response);
      },
    });

    container.innerHTML = '';
    googleId.renderButton(container, {
      type: 'standard',
      theme: isDarkRef.current ? 'filled_black' : 'outline',
      size: 'large',
      text: 'signin_with',
      shape: 'pill',
      width: 280,
    });
  }, []);

  callbackRef.current = async (response: GoogleCredentialResponse) => {
    const activeRawNonce = rawNonceRef.current;
    setSigningIn(true);
    setAuthError(null);
    onDismissError();

    try {
      if (!response?.credential || !activeRawNonce) {
        setAuthError('Google sign-in did not return a valid credential. Please try again.');
        await renderGsiButton();
        return;
      }

      const tokenEmail = decodeJwtEmail(response.credential);
      if (tokenEmail && !isCampusEmail(tokenEmail)) {
        setAuthError('Please sign in with your @hyderabad.bits-pilani.ac.in account');
        await renderGsiButton();
        return;
      }

      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: 'google',
        token: response.credential,
        nonce: activeRawNonce,
      });

      if (error || !data.session) {
        setAuthError(error?.message || 'Unable to sign in with Google. Please try again.');
        await renderGsiButton();
        return;
      }

      if (!isCampusEmail(data.session.user.email)) {
        await supabase.auth.signOut();
        setAuthError('Please sign in with your @hyderabad.bits-pilani.ac.in account');
        await renderGsiButton();
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unexpected sign-in error. Please try again.'
      );
      await renderGsiButton();
    } finally {
      setSigningIn(false);
    }
  };

  // Wait cleanly for https://accounts.google.com/gsi/client to load
  useEffect(() => {
    if (window.google?.accounts?.id) {
      setGsiReady(true);
      return;
    }

    let attempts = 0;
    const maxAttempts = 80;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (window.google?.accounts?.id) {
        window.clearInterval(timer);
        setGsiReady(true);
      } else if (attempts >= maxAttempts) {
        window.clearInterval(timer);
        setGsiLoadError(true);
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, []);

  // Re-initialize with a fresh Web Crypto nonce on mount and theme changes
  useEffect(() => {
    if (!gsiReady) return;
    let canceled = false;

    void (async () => {
      const googleId = window.google?.accounts?.id;
      const container = buttonContainerRef.current;
      if (!googleId || !container) return;

      const { rawNonce, hashedNonce } = await generateNoncePair();
      if (canceled) return;
      rawNonceRef.current = rawNonce;

      googleId.initialize({
        client_id: GOOGLE_CLIENT_ID,
        nonce: hashedNonce,
        hd: 'hyderabad.bits-pilani.ac.in',
        auto_select: false,
        ux_mode: 'popup',
        callback: (response) => {
          void callbackRef.current(response);
        },
      });

      container.innerHTML = '';
      googleId.renderButton(container, {
        type: 'standard',
        theme: isDark ? 'filled_black' : 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
        width: 280,
      });
    })();

    return () => {
      canceled = true;
    };
  }, [gsiReady, isDark]);

  const displayError = accessDeniedMessage || authError;

  return (
    <div className="relative min-h-dvh flex flex-col justify-between px-4 py-8 sm:py-12 overflow-x-hidden">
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
              <ThemeToggleButton compact />
            </div>
          </div>

          <p className="text-sm text-[#5E6B63] dark:text-[#A5B3AA] leading-relaxed mb-5">
            Find trusted batchmates to split cabs between campus, RGIA Airport, and Hyderabad railway stations.
          </p>

          {inAppBrowser && (
            <div
              role="note"
              className="mb-5 rounded-2xl border border-[#EAB308]/45 bg-[#FEF9C3]/80 dark:border-[#EAB308]/35 dark:bg-[#2B2412]/75 px-3.5 py-3 text-xs text-[#713F12] dark:text-[#FDE68A] space-y-2"
            >
              <div className="flex items-start gap-2">
                <ExternalLink className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  Opened inside an in-app browser? Tap the menu (<strong>⋮ / ⋯</strong>) and choose{' '}
                  <strong>Open in Chrome / Safari</strong> to sign in with BITS Google and enable alerts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const targetUrl = `${window.location.origin}${import.meta.env.BASE_URL}`;
                  void navigator.clipboard?.writeText(targetUrl).then(() => {
                    setLinkCopied(true);
                    window.setTimeout(() => setLinkCopied(false), 2000);
                  }).catch(() => {});
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CA8A04]/40 bg-white/80 dark:bg-[#1B170C] px-3 py-1.5 text-[11px] font-semibold text-[#713F12] dark:text-[#FDE68A] hover:bg-white dark:hover:bg-[#262010] cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              className="mb-5 rounded-2xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-4 py-3 text-sm text-[#B8544E] dark:text-[#E08983]"
            >
              <p className="font-semibold">Campus access required</p>
              <p className="mt-1 leading-snug">{displayError}</p>
            </div>
          )}

          {/* Official Google Identity Services Button */}
          <div className="flex flex-col items-center justify-center min-h-12">
            {gsiLoadError ? (
              <div className="w-full rounded-2xl border border-[#E6B8B4] bg-[#F9EBE9] dark:border-[#5C312E] dark:bg-[rgba(200,90,83,0.14)] px-4 py-3 text-xs text-[#B8544E] dark:text-[#E08983] text-center">
                Google Sign-In could not load. Please check your connection or disable script blockers, then refresh the page.
              </div>
            ) : (
              <>
                {(!gsiReady || signingIn) && (
                  <div className="mb-2 inline-flex items-center gap-2 text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>{signingIn ? 'Verifying campus sign-in...' : 'Loading Google Sign-In...'}</span>
                  </div>
                )}
                <div
                  ref={buttonContainerRef}
                  className={`flex justify-center transition-opacity ${
                    signingIn ? 'opacity-50 pointer-events-none' : 'opacity-100'
                  }`}
                />
              </>
            )}
          </div>

          <p className="mt-3 text-center text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
            Restricted strictly to{' '}
            <span className="font-medium text-[#2D3430] dark:text-[#EEF3EF]">
              @hyderabad.bits-pilani.ac.in
            </span>{' '}
            accounts.
          </p>

          {/* Compact 3-Step Flow */}
          <div
            aria-label="How it works"
            className="mt-3 flex flex-col gap-1.5 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2]/85 px-3.5 py-2.5 text-[11px] font-medium text-[#3A5442] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629]/80 dark:text-[#A8CEB4]"
          >
            <div className="flex items-center gap-2 whitespace-nowrap">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
              <span>1. Find/post a ride</span>
            </div>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
              <span>2. Accept or request to join</span>
            </div>
            <div className="flex items-center gap-2 whitespace-nowrap">
              <MessageCircle className="h-3.5 w-3.5 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
              <span>3. Chat 1 on 1 privately in chatbox</span>
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-[rgba(71,95,78,0.12)] bg-[#F1F5F2]/80 dark:border-[rgba(169,201,179,0.12)] dark:bg-[#1F2629]/75 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#5E6B63] dark:text-[#98A69E] space-y-1.5">
            <p>
              • Google Sign-In only verifies your <strong className="font-medium text-[#2D3430] dark:text-[#D5DFD8]">name and BITS email</strong> to confirm campus membership and detect your batch — never your Gmail, Drive, contacts, or password.
            </p>
            <p>
              • Your details stay <strong className="font-medium text-[#2D3430] dark:text-[#D5DFD8]">strictly inside BPHC Cab Pool</strong>. A ride poster only sees your name and BITS email if you send them a request.
            </p>
            <p>
              • All rides, requests, and chats are <strong className="font-medium text-[#2D3430] dark:text-[#D5DFD8]">permanently deleted 2 hours after the ride expires</strong>.
            </p>
          </div>

          <div className="mt-7 border-t border-[rgba(71,95,78,0.14)] dark:border-[rgba(169,201,179,0.14)] pt-5 space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#5E6B63] dark:text-[#9BA8A0]">
              Built-in Student Privacy
            </h2>
            <ul className="space-y-2.5 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
              <li className="flex items-start gap-2.5">
                <Lock className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  Zero stored phone numbers — we never ask for your number when you sign up or post a ride.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <MessageSquareLock className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  Approval-only 1-on-1 chat — nobody can message you until you review their verified BITS email and tap Accept.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  Temporary by design — rides, requests, and chat messages are automatically wiped 2 hours after the ride window ends.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899] mt-0.5" aria-hidden="true" />
                <span>
                  Female-only &amp; male-only rides stay strictly separate, backed by a 5-requests/day anti-spam limit.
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
