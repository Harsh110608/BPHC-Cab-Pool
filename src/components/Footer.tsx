interface FooterProps {
  onOpenPrivacy: () => void;
}

export function Footer({ onOpenPrivacy }: FooterProps) {
  return (
    <footer className="mt-10 border-t border-[rgba(71,95,78,0.14)] dark:border-[rgba(169,201,179,0.14)] pt-5 pb-4 text-center text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4">
        <span className="font-medium text-[#2D3430] dark:text-[#EEF3EF]">Built by Harshvardhan (BPHC)</span>
        <span aria-hidden="true">•</span>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="font-medium text-[#46604E] underline decoration-[#46604E]/40 underline-offset-2 hover:text-[#3A5141] dark:text-[#88B899] dark:decoration-[#88B899]/40 dark:hover:text-[#A8CEB4] cursor-pointer"
        >
          How Your Privacy Works
        </button>
      </div>
    </footer>
  );
}
