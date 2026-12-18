import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { CheckCircle2, X } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { BotanicalMarginSprigs } from './components/BotanicalDecor';
import { ChatModal, type ActiveChatTarget } from './components/ChatModal';
import { FindRidesView } from './components/FindRidesView';
import { Footer } from './components/Footer';
import { MyRidesView } from './components/MyRidesView';
import { NavBar, type AppTab } from './components/NavBar';
import { PostRideView } from './components/PostRideView';
import { PrivacyModal } from './components/PrivacyModal';
import { ProfileSetupModal, type ProfileRow } from './components/ProfileSetupModal';
import { SettingsModal } from './components/SettingsModal';
import { FiltersProvider, clearStoredFilters, useRideFilters } from './context/FiltersContext';
import { NotificationsProvider } from './context/NotificationsContext';
import { PushAlertsProvider, usePushAlerts } from './context/PushAlertsContext';
import { PwaInstallProvider } from './context/PwaInstallContext';
import { ThemeProvider } from './context/ThemeContext';
import { computeAcademicYearInfo } from './lib/academicYear';
import { isCampusEmail } from './lib/constants';
import { supabase } from './lib/supabase';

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
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(() =>
    readOAuthErrorFromUrl()
  );
  const [activeTab, setActiveTab] = useState<AppTab>('find');
  const [feedRefreshKey, setFeedRefreshKey] = useState(0);
  const [pendingInboxCount, setPendingInboxCount] = useState(0);

  const [activeChat, setActiveChat] = useState<ActiveChatTarget | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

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
    const expiryCutoff = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const { data: myRides } = await supabase
      .from('rides')
      .select('id')
      .eq('user_id', userId)
      .gt('departure_time', expiryCutoff);

    const rideIds = (myRides ?? []).map((r) => r.id);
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

  const loadProfile = useCallback(
    async (userId: string) => {
      setProfileLoading(true);
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (!error) {
        setProfile(data ?? null);
        if (data) {
          void refreshInboxCount(userId);
        }
      }
      setProfileLoading(false);
    },
    [refreshInboxCount]
  );

  useEffect(() => {
    let active = true;

    async function handleSession(nextSession: Session | null) {
      if (!active) return;

      if (nextSession && (nextSession.user.is_anonymous || !isCampusEmail(nextSession.user.email))) {
        await supabase.auth.signOut();
        if (!active) return;
        clearFilters();
        setSession(null);
        setProfile(null);
        setPendingInboxCount(0);
        setAccessDeniedMessage(
          'Only @hyderabad.bits-pilani.ac.in Google accounts are permitted. You have been signed out.'
        );
        return;
      }

      setSession(nextSession);
      if (nextSession) {
        await loadProfile(nextSession.user.id);
      } else {
        setProfile(null);
        setPendingInboxCount(0);
      }
    }

    supabase.auth
      .getSession()
      .then(({ data }) => handleSession(data.session))
      .finally(() => {
        if (active) setAuthReady(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') {
        clearStoredFilters();
        clearFilters();
        setProfile(null);
        setActiveChat(null);
        setPendingInboxCount(0);
        setActiveTab('find');
      }
      void handleSession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [clearFilters, loadProfile]);

  useEffect(() => {
    if (!session || !profile) return;
    void refreshInboxCount(session.user.id);
  }, [activeTab, session, profile, refreshInboxCount]);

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
    clearStoredFilters();
    clearFilters();
    setActiveChat(null);
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setPendingInboxCount(0);
    setActiveTab('find');
  }

  if (!authReady || (session && profileLoading && !profile)) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4">
        <div className="rounded-2xl bg-[#F8F7F4] dark:bg-[#181D20] border border-[rgba(71,95,78,0.14)] dark:border-[rgba(169,201,179,0.16)] px-5 py-3 shadow-[0_8px_24px_-8px_rgba(45,52,48,0.08)]">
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
      <NotificationsProvider userId={profile.user_id}>
        <div className="relative min-h-dvh flex flex-col pb-24 md:pb-8">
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
            className="fixed bottom-20 md:bottom-6 right-4 z-30 max-w-sm"
          >
            {toastMessage && !activeChat && !privacyOpen && !settingsOpen && (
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

          <main id="main-content" tabIndex={-1} className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-4 py-6">
            {activeTab === 'find' && (
              <FindRidesView
                key={feedRefreshKey}
                profile={profile}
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
                onPostRideClick={() => setActiveTab('post')}
                onOpenChat={setActiveChat}
                onRequestsUpdated={() => void refreshInboxCount(profile.user_id)}
                onStatusToast={showToast}
              />
            )}
          </main>

          <Footer onOpenPrivacy={() => setPrivacyOpen(true)} />

          <ChatModal
            chatTarget={activeChat}
            currentUserId={profile.user_id}
            onClose={() => setActiveChat(null)}
          />

          <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />

          <PrivacyModal isOpen={privacyOpen} onClose={() => setPrivacyOpen(false)} />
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
