import { Car, ListChecks, LogOut, PlusCircle, Search } from 'lucide-react';
import { EnableAlertsButton } from './EnableAlertsButton';
import { InstallAppButton } from './InstallAppButton';
import { ThemeToggleButton } from './ThemeToggleButton';

export type AppTab = 'find' | 'post' | 'my-rides';

interface NavBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  studentName: string;
  yearLabel: string;
  pendingInboxCount: number;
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
  onSignOut,
}: NavBarProps) {
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/80 dark:border-slate-800 dark:bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-3">
          {/* Top-Left Brand + User Identity Block with Hover Zoom & Full Name Popover */}
          <div className="relative group/brand min-w-0">
            <div
              tabIndex={0}
              aria-describedby="header-identity-popover"
              className="flex items-center gap-2.5 min-w-0 rounded-xl py-0.5 pr-1 origin-left transition-transform duration-200 group-hover/brand:scale-[1.03] focus-visible:scale-[1.03] cursor-default"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-sm">
                <Car className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                  BPHC Cab Pool
                </p>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                  <span className="truncate font-medium text-slate-700 dark:text-slate-300 max-w-[120px] sm:max-w-[150px] lg:max-w-[220px]">
                    {studentName}
                  </span>
                  <span aria-hidden="true">•</span>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 border border-teal-200/70 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800">
                    {yearLabel}
                  </span>
                </div>
              </div>
            </div>

            {/* Full Name & Academic Year Glassmorphic Hover/Focus Popover */}
            <div
              id="header-identity-popover"
              role="tooltip"
              className="pointer-events-none invisible opacity-0 translate-y-1 group-hover/brand:visible group-hover/brand:opacity-100 group-hover/brand:translate-y-0 group-focus-within/brand:visible group-focus-within/brand:opacity-100 group-focus-within/brand:translate-y-0 transition-all duration-200 absolute left-0 top-full mt-2.5 z-40 w-max max-w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 shadow-xl shadow-slate-900/10 backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95 dark:shadow-black/60"
            >
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Signed in student
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white break-words leading-snug">
                {studentName}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 border border-teal-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/60">
                  {yearLabel}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Verified BPHC Account
                </span>
              </div>
            </div>
          </div>

          {/* Center Single-Line Navigation Tabs (Desktop / Tablet) */}
          <nav
            aria-label="Primary"
            className="hidden sm:flex items-center gap-1 rounded-2xl bg-slate-100/90 p-1 border border-slate-200/70 dark:bg-slate-900 dark:border-slate-800 shrink-0"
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
                  className={`min-h-10 inline-flex items-center gap-1.5 rounded-xl px-2.5 md:px-3.5 lg:px-4 py-2 text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-all duration-200 cursor-pointer ${
                    active
                      ? 'bg-white text-teal-800 font-semibold shadow-xs ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-teal-300 dark:ring-slate-700'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-teal-700 dark:text-teal-300' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                  {showBadge && (
                    <span
                      aria-label={`${pendingInboxCount} pending requests`}
                      className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white"
                    >
                      {pendingInboxCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <EnableAlertsButton compactOnMobile />
            <InstallAppButton compactOnMobile />
            <ThemeToggleButton />
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-2.5 sm:px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile Navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-20 border-t border-slate-200/80 bg-white/90 dark:border-slate-800 dark:bg-slate-950/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3 gap-1 px-2 py-1.5">
          {NAV_ITEMS.map(({ id, shortLabel, icon: Icon }) => {
            const active = activeTab === id;
            const showBadge = id === 'my-rides' && pendingInboxCount > 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative min-h-12 flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-200 cursor-pointer ${
                  active
                    ? 'bg-teal-50 text-teal-800 font-semibold dark:bg-teal-950/80 dark:text-teal-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`h-5 w-5 ${active ? 'text-teal-700 dark:text-teal-300' : ''}`}
                    aria-hidden="true"
                  />
                  {showBadge && (
                    <span
                      aria-label={`${pendingInboxCount} pending requests`}
                      className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white"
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
