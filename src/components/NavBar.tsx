import { BellRing, Car, ListChecks, LogOut, PlusCircle, Search, Settings } from 'lucide-react';
import { usePushAlerts } from '../context/PushAlertsContext';
import { NotificationBell } from './NotificationBell';

export type AppTab = 'find' | 'post' | 'my-rides';

interface NavBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  studentName: string;
  yearLabel: string;
  pendingInboxCount: number;
  onOpenSettings: () => void;
  onNavigateToMyRides: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; shortLabel: string; icon: typeof Search }> = [
  { id: 'find', label: 'Find a Ride', shortLabel: 'Find', icon: Search },
  { id: 'post', label: 'Post a Ride', shortLabel: 'Post', icon: PlusCircle },
  { id: 'my-rides', label: 'My Rides', shortLabel: 'My Rides', icon: ListChecks },
];

export function NavBar({
  activeTab,
  onTabChange,
  studentName,
  yearLabel,
  pendingInboxCount,
  onOpenSettings,
  onNavigateToMyRides,
  onSignOut,
}: NavBarProps) {
  const { status: pushStatus, busy: pushBusy, enableAlertsDirectly } = usePushAlerts();
  const showHeaderEnableAlerts = pushStatus !== 'enabled' && pushStatus !== 'unsupported';

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-[rgba(71,95,78,0.12)] bg-[#F8F7F4]/88 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#0D1210]/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-2.5">
          {/* Top-Left Brand + User Identity Block with Hover Zoom & Full Name Popover */}
          <div className="relative group/brand min-w-0">
            <div
              tabIndex={0}
              aria-describedby="header-identity-popover"
              className="flex items-center gap-2.5 min-w-0 rounded-xl py-0.5 pr-1 origin-left transition-transform duration-200 group-hover/brand:scale-[1.03] focus-visible:scale-[1.03] cursor-default"
            >
              <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-[#46604E] dark:bg-[#4C8261] text-[#F8F7F4] shadow-xs">
                <Car className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-[#2D3430] dark:text-[#EEF3EF]">
                  BPHC Cab Pool
                </p>
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-[#5E6B63] dark:text-[#A5B3AA] truncate">
                  <span className="truncate font-medium text-[#333A42] dark:text-[#D5DFD8] max-w-[95px] sm:max-w-[155px] lg:max-w-[210px]">
                    {studentName}
                  </span>
                  <span aria-hidden="true">•</span>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-[#E1ECE4] px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                    {yearLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* Full Name & Academic Year Glassmorphic Hover/Focus Popover */}
            <div
              id="header-identity-popover"
              role="tooltip"
              className="pointer-events-none invisible opacity-0 translate-y-1 group-hover/brand:visible group-hover/brand:opacity-100 group-hover/brand:translate-y-0 group-focus-within/brand:visible group-focus-within/brand:opacity-100 group-focus-within/brand:translate-y-0 transition-all duration-200 absolute left-0 top-full mt-2.5 z-40 w-max max-w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4]/95 p-3.5 shadow-[0_14px_34px_-10px_rgba(45,52,48,0.18)] backdrop-blur-xl dark:border-[rgba(169,201,179,0.18)] dark:bg-[#181D20]/96 dark:shadow-black/70"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5E6B63] dark:text-[#9BA8A0]">
                Signed in student
              </p>
              <p className="mt-0.5 text-sm font-bold text-[#2D3430] dark:text-[#EEF3EF] break-words leading-snug">
                {studentName}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-[#E1ECE4] px-2.5 py-0.5 text-xs font-semibold text-[#3A5442] border border-[#C6DBC9] dark:bg-[#232D29] dark:text-[#A8CEB4] dark:border-[rgba(169,201,179,0.2)]">
                  {yearLabel}
                </span>
                <span className="text-[11px] text-[#5E6B63] dark:text-[#A5B3AA]">
                  Verified BPHC Account
                </span>
              </div>
            </div>
          </div>

          {/* Center Single-Line Navigation Tabs (Desktop md+) */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-1 rounded-2xl bg-[#EBF2EC]/90 p-1 border border-[rgba(71,95,78,0.14)] dark:bg-[#181D20] dark:border-[rgba(169,201,179,0.16)] shrink-0"
          >
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              const showBadge = id === 'my-rides' && pendingInboxCount > 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTabChange(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`botanical-btn relative min-h-10 inline-flex items-center gap-1.5 rounded-xl px-3.5 lg:px-4 py-2 text-xs lg:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#DCE8DF] text-[#2D3430] font-semibold shadow-2xs ring-1 ring-[rgba(71,95,78,0.16)] dark:bg-[#26322C] dark:text-[#EEF3EF] dark:ring-[rgba(169,201,179,0.22)]'
                      : 'text-[#5E6B63] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:text-[#EEF3EF]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#46604E] dark:text-[#88B899]' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                  {showBadge && (
                    <span
                      aria-label={`${pendingInboxCount} pending requests`}
                      className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#46604E] dark:bg-[#4C8261] px-1.5 text-[11px] font-bold text-white"
                    >
                      {pendingInboxCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Control Cluster: Turn On Alerts (only while OFF) + Bell + Settings + Sign out */}
          <div className="flex items-center gap-1.5 shrink-0">
            {showHeaderEnableAlerts && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={() => void enableAlertsDirectly()}
                aria-label="Turn on instant alerts"
                title="Turn on instant alerts"
                className="botanical-btn min-h-9 sm:min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#46604E] px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#F8F7F4] shadow-2xs hover:bg-[#3A5141] dark:bg-[#4C8261] dark:hover:bg-[#599470] disabled:opacity-60 whitespace-nowrap cursor-pointer shrink-0"
              >
                <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{pushBusy ? 'Enabling...' : 'Turn On Alerts'}</span>
                <span className="sm:hidden">Alerts</span>
              </button>
            )}

            <NotificationBell onNavigateToMyRides={onNavigateToMyRides} />

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings and theme"
              title="Settings & appearance"
              className="botanical-btn min-h-9 min-w-9 sm:min-h-10 sm:min-w-10 inline-flex items-center justify-center rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-2 sm:px-2.5 py-2 text-xs font-semibold text-[#2D3430] shadow-2xs hover:bg-[#E1ECE4]/70 dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20] dark:text-[#EEF3EF] dark:hover:bg-[#222926] cursor-pointer shrink-0"
            >
              <Settings className="h-4 w-4 text-[#46604E] dark:text-[#88B899]" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="botanical-btn min-h-9 sm:min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#2D3430] shadow-2xs hover:bg-[#E1ECE4]/70 dark:border-[rgba(169,201,179,0.16)] dark:bg-[#181D20] dark:text-[#EEF3EF] dark:hover:bg-[#222926] whitespace-nowrap cursor-pointer shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0 text-[#5E6B63] dark:text-[#A5B3AA]" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (<md) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 border-t border-[rgba(71,95,78,0.14)] bg-[#F8F7F4]/95 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#0D1210]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3">
          {NAV_ITEMS.map(({ id, shortLabel, icon: Icon }) => {
            const active = activeTab === id;
            const showBadge = id === 'my-rides' && pendingInboxCount > 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                aria-current={active ? 'page' : undefined}
                className={`botanical-btn relative min-h-14 flex flex-col items-center justify-center gap-0.5 px-2 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#DCE8DF] text-[#2D3430] font-semibold dark:bg-[#222C27] dark:text-[#EEF3EF]'
                    : 'text-[#5E6B63] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:text-[#EEF3EF]'
                }`}
              >
                <div className="relative inline-flex items-center justify-center">
                  <Icon
                    className={`h-5 w-5 ${active ? 'text-[#46604E] dark:text-[#88B899]' : ''}`}
                    aria-hidden="true"
                  />
                  {showBadge && (
                    <span
                      aria-label={`${pendingInboxCount} pending requests`}
                      className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#46604E] dark:bg-[#4C8261] px-1 text-[10px] font-bold text-white"
                    >
                      {pendingInboxCount}
                    </span>
                  )}
                </div>
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
