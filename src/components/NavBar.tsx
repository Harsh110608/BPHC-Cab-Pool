import { Car, ListChecks, LogOut, PlusCircle, Search } from 'lucide-react';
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
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-700 to-emerald-600 text-white shadow-sm">
              <Car className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                BPHC Cab Pool
              </p>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                  {studentName}
                </span>
                <span aria-hidden="true">•</span>
                <span className="inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 border border-teal-200/70 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800">
                  {yearLabel}
                </span>
              </div>
            </div>
          </div>

          <nav
            aria-label="Primary"
            className="hidden sm:flex items-center gap-1 rounded-2xl bg-slate-100/90 p-1 border border-slate-200/70 dark:bg-slate-900 dark:border-slate-800"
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
                  className={`min-h-10 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition-all duration-200 cursor-pointer ${
                    active
                      ? 'bg-white text-teal-800 font-semibold shadow-xs ring-1 ring-slate-200/70 dark:bg-slate-800 dark:text-teal-300 dark:ring-slate-700'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-teal-700 dark:text-teal-300' : ''}`}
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

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggleButton />
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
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
                className={`relative min-h-12 flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-xs font-medium transition-all duration-200 cursor-pointer ${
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
