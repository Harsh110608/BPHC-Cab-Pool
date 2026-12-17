import { Car, ListChecks, LogOut, PlusCircle, Search } from 'lucide-react';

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
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#050814]/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#4285F4] via-[#24C1E0] to-[#7C4DFF] text-white shadow-lg shadow-blue-500/20">
              <Car className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                BPHC Cab Pool
              </p>
              <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
                <span className="truncate font-medium text-slate-200">{studentName}</span>
                <span aria-hidden="true">•</span>
                <span className="inline-flex items-center rounded-full bg-cyan-500/15 px-2 py-0.5 text-[11px] font-semibold text-cyan-300 border border-cyan-400/25">
                  {yearLabel}
                </span>
              </div>
            </div>
          </div>

          <nav
            aria-label="Primary"
            className="hidden sm:flex items-center gap-1 rounded-2xl bg-white/5 p-1 border border-white/10"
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
                      ? 'bg-gradient-to-r from-[#4285F4]/25 to-[#24C1E0]/25 text-white font-semibold border border-cyan-400/30 shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-cyan-300' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                  {showBadge && (
                    <span
                      aria-label={`${pendingInboxCount} pending requests`}
                      className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-[#24C1E0] to-[#4285F4] px-1.5 text-[11px] font-bold text-slate-950"
                    >
                      {pendingInboxCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-10 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <nav
        aria-label="Mobile Navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-20 border-t border-white/10 bg-[#050814]/85 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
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
                    ? 'bg-cyan-500/15 text-cyan-200 font-semibold border border-cyan-400/25'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`h-5 w-5 ${active ? 'text-cyan-300' : ''}`}
                    aria-hidden="true"
                  />
                  {showBadge && (
                    <span
                      aria-label={`${pendingInboxCount} pending requests`}
                      className="absolute -right-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-r from-[#24C1E0] to-[#4285F4] px-1 text-[10px] font-bold text-slate-950"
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
