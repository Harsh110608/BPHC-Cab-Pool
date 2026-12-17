interface FooterProps {
  onOpenPrivacy: () => void;
}

export function Footer({ onOpenPrivacy }: FooterProps) {
  return (
    <footer className="mt-10 border-t border-slate-200/80 dark:border-slate-800 pt-5 pb-4 text-center text-xs text-slate-500 dark:text-slate-400">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4">
        <span className="font-medium text-slate-700 dark:text-slate-200">Built by Harshvardhan (BPHC)</span>
        <span aria-hidden="true">•</span>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="font-medium text-teal-700 underline decoration-teal-700/40 underline-offset-2 hover:text-teal-800 dark:text-teal-400 dark:decoration-teal-400/40 dark:hover:text-teal-300 cursor-pointer"
        >
          How Your Privacy Works
        </button>
      </div>
    </footer>
  );
}
