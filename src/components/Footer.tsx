import { Bug, Lightbulb } from 'lucide-react';

interface FooterProps {
  onOpenPrivacy: () => void;
  onOpenBugReport?: () => void;
  onOpenSuggestion?: () => void;
  isBugAdmin?: boolean;
  openBugCount?: number;
  openSuggestionCount?: number;
  onOpenBugInbox?: () => void;
  onOpenSuggestionInbox?: () => void;
}

export function Footer({
  onOpenPrivacy,
  onOpenBugReport,
  onOpenSuggestion,
  isBugAdmin = false,
  openBugCount = 0,
  openSuggestionCount = 0,
  onOpenBugInbox,
  onOpenSuggestionInbox,
}: FooterProps) {
  return (
    <footer className="relative z-10 mt-10 border-t border-[rgba(71,95,78,0.14)] dark:border-[rgba(169,201,179,0.14)] pt-5 pb-4 text-center text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4">
        <span className="font-medium text-[#2D3430] dark:text-[#EEF3EF]">
          Built by Harshvardhan (BPHC)
        </span>
        <span aria-hidden="true">•</span>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="font-medium text-[#46604E] underline decoration-[#46604E]/40 underline-offset-2 hover:text-[#3A5141] dark:text-[#88B899] dark:decoration-[#88B899]/40 dark:hover:text-[#A8CEB4] cursor-pointer"
        >
          How Your Privacy Works
        </button>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 px-4 text-[11px] text-[#5E6B63]/90 dark:text-[#9BA8A0]">
        <span>Built for BPHC</span>
        {onOpenBugReport && (
          <>
            <span aria-hidden="true">•</span>
            <span>
              Found a glitch?{' '}
              <button
                type="button"
                onClick={onOpenBugReport}
                className="font-medium text-[#46604E] underline decoration-[#46604E]/35 underline-offset-2 transition-colors hover:text-[#3A5141] dark:text-[#88B899] dark:decoration-[#88B899]/35 dark:hover:text-[#A8CEB4] cursor-pointer"
              >
                Report a bug
              </button>
            </span>
          </>
        )}

        {onOpenSuggestion && (
          <>
            <span aria-hidden="true">•</span>
            <button
              type="button"
              onClick={onOpenSuggestion}
              className="font-medium text-[#46604E] underline decoration-[#46604E]/35 underline-offset-2 transition-colors hover:text-[#3A5141] dark:text-[#88B899] dark:decoration-[#88B899]/35 dark:hover:text-[#A8CEB4] cursor-pointer"
            >
              Suggest an improvement
            </button>
          </>
        )}

        {isBugAdmin && onOpenBugInbox && (
          <>
            <span aria-hidden="true">•</span>
            <button
              type="button"
              onClick={onOpenBugInbox}
              className="botanical-btn inline-flex items-center gap-1 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#E1ECE4]/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#3A5442] hover:bg-[#D5E6DA] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#A8CEB4] dark:hover:bg-[#2A332F] cursor-pointer"
            >
              <Bug className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Bug Inbox</span>
              {openBugCount > 0 && (
                <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#46604E] dark:bg-[#4C8261] px-1 text-[10px] font-bold text-white">
                  {openBugCount}
                </span>
              )}
            </button>
          </>
        )}

        {isBugAdmin && onOpenSuggestionInbox && (
          <>
            <span aria-hidden="true">•</span>
            <button
              type="button"
              onClick={onOpenSuggestionInbox}
              className="botanical-btn inline-flex items-center gap-1 rounded-full border border-[rgba(71,95,78,0.2)] bg-[#E1ECE4]/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#3A5442] hover:bg-[#D5E6DA] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#A8CEB4] dark:hover:bg-[#2A332F] cursor-pointer"
            >
              <Lightbulb className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Suggestions</span>
              {openSuggestionCount > 0 && (
                <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#46604E] dark:bg-[#4C8261] px-1 text-[10px] font-bold text-white">
                  {openSuggestionCount}
                </span>
              )}
            </button>
          </>
        )}
      </div>
    </footer>
  );
}
