import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { CheckCircle2, X } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { BotanicalMarginSprigs } from './components/BotanicalDecor';
import { BugInboxModal } from './components/BugInboxModal';
import { BugReportModal } from './components/BugReportModal';
import { CabAssistantLauncher } from './components/CabAssistantLauncher';
import { ChatModal, type ActiveChatTarget } from './components/ChatModal';
import { FindRidesView } from './components/FindRidesView';
import { Footer } from './components/Footer';
import { MyRidesView } from './components/MyRidesView';
import { NavBar, type AppTab } from './components/NavBar';
import { PostRideView } from './components/PostRideView';
import { PrivacyModal } from './components/PrivacyModal';
import { ProfileSetupModal, type ProfileRow } from './components/ProfileSetupModal';
import { SettingsModal } from './components/SettingsModal';
import { SuggestionInboxModal } from './components/SuggestionInboxModal';
import { SuggestionModal } from './components/SuggestionModal';
import { FiltersProvider, clearStoredFilters, useRideFilters } from './context/FiltersContext';
import { NotificationsProvider } from './context/NotificationsContext';
import {
  NOTIF_PROMPT_SNOOZE_KEY,
  PushAlertsProvider,
  usePushAlerts,
} from './context/PushAlertsContext';
import { PwaInstallProvider } from './context/PwaInstallContext';
import { ThemeProvider } from './context/ThemeContext';
import { computeAcademicYearInfo } from './lib/academicYear';
import { isCampusEmail } from './lib/constants';
import { supabase } from './lib/supabase';
import { isRideExpired } from './lib/time';

function extractDefaultName(session: Session): string {
  const meta = session.user.user_metadata as Record<string, unknown> | undefined;
  const rawName =
    (typeof meta?.full_name === 'string' && meta.full_name) ||
    (typeof meta?.given_name === 'string' && meta.given_name) ||
    (typeof meta?.name === 'string' && meta.name) ||
    '';

  const trimmed = rawName.trim();
  if (trimmed.length >= 2) {
    return trimmed.slice(0, 50);
  }

  const emailLocal = (session.user.email ?? '').split('@')[0] || 'Student';
  return emailLocal.slice(0, 50);
}

function readOAuthErrorFromUrl(): string | null {
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const rawError =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');

  if (!rawError) return null;

  const cleanUrl = window.location.pathname;
  window.history.replaceState({}, document.title, cleanUrl);
  return rawError.replace(/\+/g, ' ');
}

function SignedInNavBar(props: Parameters<typeof NavBar>[0]) {
  const { cleanupOnSignOut } = usePushAlerts();
  return (
    <NavBar
      {...props}
      onSignOut={() => {
        void (async () => {
          await cleanupOnSignOut();
          props.onSignOut();
        })();
      }}
    />
  );
}

function AppShell() {
  const { clearFilters } = useRideFilters();

  const [session, setSession] = useState<Session | null>(null);
  const [isAuthBootstrapping, setIsAuthBootstrapping] = useState(true);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [wakeRefreshTick, setWakeRefreshTick] = useState(0);
  const sessionUserIdRef = useRef<string | null>(null);
  const profileLoadedForRef = useRef<string | null>(null);

  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(() =>
    readOAuthErrorFromUrl()
  );
  const initialTabParamRef = useRef<string | null>(
    new URLSearchParams(window.location.search).get('tab')
  );
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    const tabParam = initialTabParamRef.current;
    if (tabParam === 'my-rides' || tabParam === 'post' || tabParam === 'find') {
      return tabParam;
    }
    return 'find';
  });

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('tab')) {
      url.searchParams.delete('tab');
      window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    }
  }, []);
  const [feedRefreshKey, setFeedRefreshKey] = useState(0);
  const [pendingInboxCount, setPendingInboxCount] = useState(0);

  const [activeChat, setActiveChat] = useState<ActiveChatTarget | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  const [bugInboxOpen, setBugInboxOpen] = useState(false);
  const [suggestionOpen, setSuggestionOpen] = useState(false);
  const [suggestionInboxOpen, setSuggestionInboxOpen] = useState(false);
  const [isBugAdmin, setIsBugAdmin] = useState(false);
  const [openBugCount, setOpenBugCount] = useState(0);
  const [openSuggestionCount, setOpenSuggestionCount] = useState(0);
  const pendingBugsParamRef = useRef<boolean>(
    new URLSearchParams(window.location.search).get('bugs') === 'open'
  );

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  }, []);

  const refreshInboxCount = useCallback(async (userId: string) => {
    const { data: myRides } = await supabase
      .from('rides')
      .select('id, departure_time, flexibility_mins')
      .eq('user_id', userId);

    const rideIds = (myRides ?? [])
      .filter((r) => !isRideExpired(r.departure_time, r.flexibility_mins))
      .map((r) => r.id);
    if (rideIds.length === 0) {
      setPendingInboxCount(0);
      return;
    }

    const { count } = await supabase
      .from('ride_requests')
      .select('id', { count: 'exact', head: true })
      .in('ride_id', rideIds)
      .eq('status', 'pending');

    setPendingInboxCount(count ?? 0);
  }, []);

  const refreshAdminBugState = useCallback(async () => {
    const { data: adminFlag, error: rpcError } = await supabase.rpc('is_bug_admin');
    if (rpcError || !adminFlag) {
      setIsBugAdmin(false);
      setOpenBugCount(0);
      setOpenSuggestionCount(0);
      return;
    }

    setIsBugAdmin(true);
    const [bugCountRes, suggestionCountRes] = await Promise.all([
      supabase
        .from('bug_reports')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
      supabase
        .from('feature_suggestions')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
    ]);
    setOpenBugCount(bugCountRes.count ?? 0);
    setOpenSuggestionCount(suggestionCountRes.count ?? 0);

    if (pendingBugsParamRef.current) {
      pendingBugsParamRef.current = false;
      setBugInboxOpen(true);
      const url = new URL(window.location.href);
      if (url.searchParams.has('bugs')) {
        url.searchParams.delete('bugs');
        window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
      }
    }
  }, []);

  const loadProfile = useCallback(
    async (userId: string, silent = false) => {
      if (!silent) setProfileLoading(true);
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle();

        if (!error) {
          profileLoadedForRef.current = userId;
          setProfile(data ?? null);
          if (data) {
            void refreshInboxCount(userId);
            void refreshAdminBugState();
          }
        }
      } finally {
        if (!silent) setProfileLoading(false);
      }
    },
    [refreshInboxCount, refreshAdminBugState]
  );

  useEffect(() => {
    let active = true;
    let bootSettled = false;

    const finishBoot = () => {
      if (!bootSettled && active) {
        bootSettled = true;
        setIsAuthBootstrapping(false);
      }
    };

    // 6000ms safety timeout so dead hostel Wi-Fi never traps users on splash loader
    const bootTimeoutId = window.setTimeout(finishBoot, 6000);

    function clearUserUiState() {
      const prevUid = sessionUserIdRef.current;
      if (prevUid) {
        try {
          localStorage.removeItem(`bphc_cab_jarvis_chat_seen_${prevUid}`);
        } catch {
          // Ignore storage failures
        }
      }
      try {
        localStorage.removeItem(NOTIF_PROMPT_SNOOZE_KEY);
      } catch {
        // Ignore storage failures
      }
      sessionUserIdRef.current = null;
      profileLoadedForRef.current = null;
      clearStoredFilters();
      clearFilters();
      setSession(null);
      setProfile(null);
      setActiveChat(null);
      setPendingInboxCount(0);
      setIsBugAdmin(false);
      setOpenBugCount(0);
      setOpenSuggestionCount(0);
      setActiveTab('find');
    }

    async function handleSession(nextSession: Session | null, event?: string) {
      if (!active) return;

      if (nextSession && (nextSession.user.is_anonymous || !isCampusEmail(nextSession.user.email))) {
        await supabase.auth.signOut();
        if (!active) return;
        clearUserUiState();
        setAccessDeniedMessage(
          'Only @hyderabad.bits-pilani.ac.in Google accounts are permitted. You have been signed out.'
        );
        finishBoot();
        return;
      }

      if (!nextSession) {
        if (event === 'SIGNED_OUT' || !sessionUserIdRef.current) {
          clearUserUiState();
        }
        finishBoot();
        return;
      }

      sessionUserIdRef.current = nextSession.user.id;
      setSession(nextSession);

      // Never unmount/blank UI or re-trigger loading spinner on TOKEN_REFRESHED
      if (event === 'TOKEN_REFRESHED' && profileLoadedForRef.current === nextSession.user.id) {
        finishBoot();
        return;
      }

      await loadProfile(
        nextSession.user.id,
        profileLoadedForRef.current === nextSession.user.id
      );
      finishBoot();
    }

    supabase.auth
      .getSession()
      .then(({ data }) => handleSession(data.session))
      .catch(() => {
        finishBoot();
      })
      .finally(() => {
        window.clearTimeout(bootTimeoutId);
        finishBoot();
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') {
        clearUserUiState();
        return;
      }
      if (event === 'SIGNED_IN') {
        const tabParam =
          initialTabParamRef.current ?? new URLSearchParams(window.location.search).get('tab');
        if (!tabParam) {
          setActiveTab('find');
        }
        initialTabParamRef.current = null;
      }
      void handleSession(nextSession, event);
    });

    return () => {
      active = false;
      window.clearTimeout(bootTimeoutId);
      subscription.unsubscribe();
    };
  }, [clearFilters, loadProfile]);

  // Silent session + data wake refresh when returning after >60s idle or coming back online
  useEffect(() => {
    let hiddenAtMs: number | null = null;
    let lastWakeMs = 0;

    const triggerWakeRefresh = () => {
      const now = Date.now();
      if (now - lastWakeMs < 5000) return;
      lastWakeMs = now;

      void (async () => {
        const { data } = await supabase.auth.getSession();
        const uid = data.session?.user?.id;
        if (uid && isCampusEmail(data.session?.user?.email)) {
          sessionUserIdRef.current = uid;
          setSession(data.session);
          void refreshInboxCount(uid);
          setWakeRefreshTick((t) => t + 1);
        }
      })();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtMs = Date.now();
        return;
      }
      const awayMs = hiddenAtMs ? Date.now() - hiddenAtMs : 0;
      hiddenAtMs = null;
      if (awayMs > 60_000) {
        triggerWakeRefresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', triggerWakeRefresh);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', triggerWakeRefresh);
    };
  }, [refreshInboxCount]);

  useEffect(() => {
    if (!session || !profile) return;
    void refreshInboxCount(session.user.id);
  }, [activeTab, session, profile, refreshInboxCount]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'OPEN_MY_RIDES') {
        setActiveTab('my-rides');
        if (session?.user.id) {
          void refreshInboxCount(session.user.id);
        }
      } else if (event.data?.type === 'OPEN_BUG_INBOX' && isBugAdmin) {
        setBugInboxOpen(true);
        void refreshAdminBugState();
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [session?.user.id, isBugAdmin, refreshInboxCount, refreshAdminBugState]);

  useEffect(() => {
    if (!session) {
      document.title = 'Sign In | BPHC Cab Pool';
      return;
    }
    if (!profile) {
      document.title = 'Complete Your Profile | BPHC Cab Pool';
      return;
    }
    const titles: Record<AppTab, string> = {
      find: 'Find a Ride | BPHC Cab Pool',
      post: 'Post a Ride | BPHC Cab Pool',
      'my-rides': 'My Rides & Inbox | BPHC Cab Pool',
    };
    document.title = titles[activeTab];
  }, [session, profile, activeTab]);

  async function handleSignOut() {
    const uid = sessionUserIdRef.current;
    if (uid) {
      try {
        localStorage.removeItem(`bphc_cab_jarvis_chat_seen_${uid}`);
      } catch {
        // Ignore storage errors
      }
    }
    try {
      localStorage.removeItem(NOTIF_PROMPT_SNOOZE_KEY);
    } catch {
      // Ignore storage errors
    }
    sessionUserIdRef.current = null;
    profileLoadedForRef.current = null;
    clearStoredFilters();
    clearFilters();
    setActiveChat(null);
    setBugReportOpen(false);
    setBugInboxOpen(false);
    setSuggestionOpen(false);
    setSuggestionInboxOpen(false);
    setIsBugAdmin(false);
    setOpenBugCount(0);
    setOpenSuggestionCount(0);
    window.google?.accounts?.id?.disableAutoSelect();
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setPendingInboxCount(0);
    setActiveTab('find');
  }

  if (isAuthBootstrapping || (session && profileLoading && !profile)) {
    return (
      <div className="min-h-screen supports-[height:100dvh]:min-h-dvh flex items-center justify-center p-4 bg-[#EBF2EC] dark:bg-[#0D1210]">
        <div className="rounded-2xl bg-[#F8F7F4] dark:bg-[#181D20] border border-[rgba(71,95,78,0.14)] dark:border-[rgba(169,201,179,0.16)] px-5 py-3.5 shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)] flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#46604E] dark:bg-[#88B899] animate-pulse" aria-hidden="true" />
          <p className="text-sm font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
            Loading your campus session...
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <>
        <AuthGate
          accessDeniedMessage={accessDeniedMessage}
          onDismissError={() => setAccessDeniedMessage(null)}
          onOpenPrivacy={() => setPrivacyOpen(true)}
        />
        <PrivacyModal isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      </>
    );
  }

  if (!profile) {
    return (
      <>
        <ProfileSetupModal
          userId={session.user.id}
          email={session.user.email ?? ''}
          defaultDisplayName={extractDefaultName(session)}
          onProfileSaved={(saved) => {
            setProfile(saved);
            showToast('Profile saved! Welcome to BPHC Cab Pool.');
          }}
        />
        <PrivacyModal isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      </>
    );
  }

  const myYearInfo = computeAcademicYearInfo(profile.program_code, profile.admission_year);

  return (
    <PushAlertsProvider userId={profile.user_id} onStatusToast={showToast}>
      <NotificationsProvider
        userId={profile.user_id}
        activeChatRequestId={activeChat?.requestId ?? null}
      >
        <div className="relative min-h-dvh flex flex-col pb-24 md:pb-8 overflow-x-hidden">
          <BotanicalMarginSprigs />

          <a
            href="#main-content"
            className="visually-hidden fixed left-3 top-3 z-50 rounded-lg bg-[#46604E] dark:bg-[#7EA88B] px-3 py-2 text-xs font-semibold text-white dark:text-[#0E1512]"
          >
            Skip to main content
          </a>

          <SignedInNavBar
            activeTab={activeTab}
            onTabChange={setActiveTab}
            studentName={profile.display_name}
            yearLabel={myYearInfo.yearLabel}
            pendingInboxCount={pendingInboxCount}
            onOpenSettings={() => setSettingsOpen(true)}
            onNavigateToMyRides={() => setActiveTab('my-rides')}
            onSignOut={() => void handleSignOut()}
          />

          {/* Accessible Non-Blocking Toast Region */}
          <div
            role="region"
            aria-label="Notifications"
            aria-live="polite"
            className="fixed bottom-36 md:bottom-22 right-4 z-30 max-w-sm"
          >
            {toastMessage &&
              !activeChat &&
              !privacyOpen &&
              !settingsOpen &&
              !bugReportOpen &&
              !bugInboxOpen &&
              !suggestionOpen &&
              !suggestionInboxOpen && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-[#C6DBC9] dark:border-[rgba(169,201,179,0.2)] bg-[#F8F7F4]/95 dark:bg-[#181D20]/96 backdrop-blur-md px-4 py-3 text-xs font-semibold text-[#2D3430] dark:text-[#EEF3EF] shadow-[0_10px_28px_-8px_rgba(45,52,48,0.16)]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
                <span>{toastMessage}</span>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => setToastMessage(null)}
                  className="ml-1 rounded-lg p-1 text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <main id="main-content" tabIndex={-1} className="relative z-10 mx-auto w-full max-w-4xl min-w-0 flex-1 px-4 py-6">
            {activeTab === 'find' && (
              <FindRidesView
                key={feedRefreshKey}
                profile={profile}
                wakeRefreshTick={wakeRefreshTick}
                onPostRideClick={() => setActiveTab('post')}
                onManageMyRidesClick={() => setActiveTab('my-rides')}
                onOpenChat={setActiveChat}
                onStatusToast={showToast}
              />
            )}

            {activeTab === 'post' && (
              <PostRideView
                profile={profile}
                onRideCreated={(msg) => {
                  clearFilters();
                  setFeedRefreshKey((k) => k + 1);
                  showToast(msg);
                }}
                onGoToMyRides={() => setActiveTab('my-rides')}
                onOpenChat={setActiveChat}
                onStatusToast={showToast}
              />
            )}

            {activeTab === 'my-rides' && (
              <MyRidesView
                currentUserId={profile.user_id}
                wakeRefreshTick={wakeRefreshTick}
                onPostRideClick={() => setActiveTab('post')}
                onOpenChat={setActiveChat}
                onRequestsUpdated={() => void refreshInboxCount(profile.user_id)}
                onStatusToast={showToast}
              />
            )}
          </main>

          <Footer
            onOpenPrivacy={() => setPrivacyOpen(true)}
            onOpenBugReport={() => setBugReportOpen(true)}
            onOpenSuggestion={() => setSuggestionOpen(true)}
            isBugAdmin={isBugAdmin}
            openBugCount={openBugCount}
            openSuggestionCount={openSuggestionCount}
            onOpenBugInbox={() => setBugInboxOpen(true)}
            onOpenSuggestionInbox={() => setSuggestionInboxOpen(true)}
          />

          <ChatModal
            chatTarget={activeChat}
            currentUserId={profile.user_id}
            onClose={() => setActiveChat(null)}
          />

          <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />

          <PrivacyModal isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} />

          <CabAssistantLauncher
            userId={profile.user_id}
            firstName={profile.display_name.trim().split(/\s+/)[0] || 'there'}
            displayName={profile.display_name}
            userGender={profile.gender === 'female' ? 'female' : 'male'}
            currentScreen={
              activeTab === 'find'
                ? 'Find a Ride'
                : activeTab === 'post'
                  ? 'Post a Ride'
                  : 'My Rides & Inbox'
            }
            onNavigateToMyRides={() => setActiveTab('my-rides')}
            onNavigateToFindRides={() => setActiveTab('find')}
            onOpenChat={setActiveChat}
            onRequestsUpdated={() => void refreshInboxCount(profile.user_id)}
            onRideDeployed={(msg) => {
              clearFilters();
              setFeedRefreshKey((k) => k + 1);
              showToast(msg);
            }}
            onReportSubmitted={(msg) => {
              showToast(msg);
              if (isBugAdmin) {
                void refreshAdminBugState();
              }
            }}
          />

          <BugReportModal
            isOpen={bugReportOpen}
            userId={profile.user_id}
            currentScreen={
              activeTab === 'find'
                ? 'Find a Ride'
                : activeTab === 'post'
                  ? 'Post a Ride'
                  : 'My Rides & Inbox'
            }
            onSubmitted={(msg) => {
              showToast(msg);
              if (isBugAdmin) {
                void refreshAdminBugState();
              }
            }}
            onClose={() => setBugReportOpen(false)}
          />

          <SuggestionModal
            isOpen={suggestionOpen}
            userId={profile.user_id}
            currentScreen={
              activeTab === 'find'
                ? 'Find a Ride'
                : activeTab === 'post'
                  ? 'Post a Ride'
                  : 'My Rides & Inbox'
            }
            onSubmitted={(msg) => {
              showToast(msg);
              if (isBugAdmin) {
                void refreshAdminBugState();
              }
            }}
            onClose={() => setSuggestionOpen(false)}
          />

          {isBugAdmin && (
            <>
              <BugInboxModal
                isOpen={bugInboxOpen}
                onClose={() => setBugInboxOpen(false)}
                onCountChange={setOpenBugCount}
                onStatusToast={showToast}
              />
              <SuggestionInboxModal
                isOpen={suggestionInboxOpen}
                onClose={() => setSuggestionInboxOpen(false)}
                onCountChange={setOpenSuggestionCount}
                onStatusToast={showToast}
              />
            </>
          )}
        </div>
      </NotificationsProvider>
    </PushAlertsProvider>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <PwaInstallProvider>
        <FiltersProvider>
          <AppShell />
        </FiltersProvider>
      </PwaInstallProvider>
    </ThemeProvider>
  );
}
