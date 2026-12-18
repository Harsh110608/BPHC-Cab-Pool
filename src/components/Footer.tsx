interface FooterProps {
  onOpenPrivacy: () => void;
}

export function Footer({ onOpenPrivacy }: FooterProps) {
  return (
    <footer className="mt-10 border-t border-[rgba(71,95,78,0.14)] dark:border-[#25362E] pt-5 pb-4 text-center text-xs text-[#5E6B63] dark:text-[#9EB0A4]">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4">
        <span className="font-medium text-[#2D3430] dark:text-[#E8EFEA]">Built by Harshvardhan (BPHC)</span>
        <span aria-hidden="true">•</span>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="font-medium text-[#46604E] underline decoration-[#46604E]/40 underline-offset-2 hover:text-[#3A5141] dark:text-[#7EA88B] dark:decoration-[#7EA88B]/40 dark:hover:text-[#98BE9F] cursor-pointer"
        >
          How Your Privacy Works
        </button>
      </div>
    </footer>
  );
}
