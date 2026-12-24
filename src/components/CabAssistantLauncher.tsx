import { Suspense, lazy, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useNotifications } from '../context/NotificationsContext';
import type { ProfileGender } from '../lib/constants';
import type { ActiveChatTarget } from './ChatModal';

const CabAssistantDrawer = lazy(() => import('./CabAssistantDrawer'));

interface CabAssistantLauncherProps {
  userId: string;
  firstName: string;
  displayName: string;
  userGender: ProfileGender;
  currentScreen: string;
  onNavigateToMyRides: () => void;
  onNavigateToFindRides: () => void;
  onOpenChat: (target: ActiveChatTarget) => void;
  onRequestsUpdated: () => void;
  onRideDeployed: (toastMessage: string) => void;
  onReportSubmitted: (toastMessage: string) => void;
}

export function ArcReactorOrb({ size = 48 }: { size?: number }) {
  const coreSrc = `${import.meta.env.BASE_URL}jarvis-core.png`;

  return (
    <span
      style={{ width: size, height: size }}
      className="relative inline-flex items-center justify-center rounded-full overflow-hidden bg-[#0B1713]"
    >
      {/* Radiant GPU-composited energy aura */}
      <span
        aria-hidden="true"
        className="arc-halo-pulse pointer-events-none absolute inset-1 rounded-full bg-[radial-gradient(circle,rgba(167,243,208,0.42)_0%,rgba(92,225,184,0.14)_50%,transparent_75%)]"
      />

      {/* Slowly rotating Google Flow Arc-Reactor Core */}
      <img
        src={coreSrc}
        alt=""
        aria-hidden="true"
        className="arc-core-turbine h-full w-full object-cover scale-[1.07] pointer-events-none select-none"
      />

      {/* Counter-rotating SVG HUD Telemetry Rings Overlay */}
      <svg
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <circle
          cx="24"
          cy="24"
          r="21.5"
          stroke="#5CE1B8"
          strokeOpacity="0.68"
          strokeWidth="1.35"
          strokeDasharray="7 4"
          className="arc-ring-cw"
        />
        <circle
          cx="24"
          cy="24"
          r="15.2"
          stroke="#A7F3D0"
          strokeOpacity="0.58"
          strokeWidth="1"
          strokeDasharray="3 4"
          className="arc-ring-ccw"
        />
        <circle
          cx="24"
          cy="24"
          r="6.2"
          fill="#A7F3D0"
          fillOpacity="0.22"
          className="arc-core-pulse"
        />
      </svg>
    </span>
  );
}

export function CabAssistantLauncher({
  userId,
  firstName,
  displayName,
  userGender,
  currentScreen,
  onNavigateToMyRides,
  onNavigateToFindRides,
  onOpenChat,
  onRequestsUpdated,
  onRideDeployed,
  onReportSubmitted,
}: CabAssistantLauncherProps) {
  const { unreadTotal } = useNotifications();
  const [hasOpened, setHasOpened] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  function handleOpen() {
    setHasOpened(true);
    setIsOpen(true);
  }

  const badgeLabel = unreadTotal > 9 ? '9+' : String(unreadTotal);

  return (
    <>
      <div className="fixed bottom-20 right-3.5 md:bottom-6 md:right-6 z-30">
        {unreadTotal > 0 && !isOpen && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full bg-[#5CE1B8]/35 animate-ping"
          />
        )}

        <button
          type="button"
          onClick={handleOpen}
          aria-label={
            unreadTotal > 0
              ? `Open J.A.R.V.I.S. Concierge (${unreadTotal} unread updates)`
              : 'Open J.A.R.V.I.S. Concierge'
          }
          aria-expanded={isOpen}
          title={
            unreadTotal > 0
              ? `J.A.R.V.I.S. • ${unreadTotal} unread update${unreadTotal === 1 ? '' : 's'}`
              : 'J.A.R.V.I.S. • BPHC Transit Concierge'
          }
          className="group/jarvis relative flex h-12 w-12 items-center justify-center rounded-full border border-[#5CE1B8]/55 bg-[#0B1713] shadow-[0_0_22px_rgba(74,210,165,0.42),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.06] hover:border-[#5CE1B8]/85 hover:shadow-[0_0_30px_rgba(92,225,184,0.62)] active:scale-[0.96] cursor-pointer"
        >
          {/* Specular diagonal shimmer sweep inside circular mask */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-full z-10"
          >
            <span className="jarvis-shimmer block h-full w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          </span>

          <ArcReactorOrb size={48} />

          {/* Live unread count badge OR steady status dot */}
          {unreadTotal > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 z-20 inline-flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#0B1713] bg-[#5CE1B8] px-1 text-[10px] font-extrabold text-[#06130E] shadow-[0_0_10px_rgba(92,225,184,0.85)]"
            >
              {badgeLabel}
            </span>
          ) : (
            <span
              aria-hidden="true"
              className="absolute bottom-0.5 right-0.5 z-20 h-2.5 w-2.5 rounded-full border border-[#0B1713] bg-[#5CE1B8] shadow-[0_0_6px_#5CE1B8]"
            />
          )}
        </button>
      </div>

      {hasOpened && (
        <Suspense
          fallback={
            isOpen ? (
              <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 inline-flex items-center gap-2.5 rounded-2xl border border-[#5CE1B8]/35 bg-[#0B1713] px-4 py-2.5 text-xs font-semibold tracking-wide text-[#ECFDF5] shadow-[0_0_24px_rgba(74,210,165,0.3)]">
                <Loader2 className="h-4 w-4 animate-spin text-[#5CE1B8]" />
                <span>Initializing J.A.R.V.I.S....</span>
              </div>
            ) : null
          }
        >
          <CabAssistantDrawer
            isOpen={isOpen}
            userId={userId}
            firstName={firstName}
            displayName={displayName}
            userGender={userGender}
            currentScreen={currentScreen}
            onClose={() => setIsOpen(false)}
            onNavigateToMyRides={onNavigateToMyRides}
            onNavigateToFindRides={onNavigateToFindRides}
            onOpenChat={onOpenChat}
            onRequestsUpdated={onRequestsUpdated}
            onRideDeployed={onRideDeployed}
            onReportSubmitted={onReportSubmitted}
          />
        </Suspense>
      )}
    </>
  );
}
