interface FooterProps {
  onOpenPrivacy: () => void;
}

export function Footer({ onOpenPrivacy }: FooterProps) {
  return (
    <footer className="relative z-10 mt-12 border-t border-white/10 pt-5 pb-4 text-center text-xs text-slate-400">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4">
        <span className="font-medium text-slate-300">Built by Harshvardhan (BPHC)</span>
        <span aria-hidden="true" className="text-slate-600">
          •
        </span>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="font-medium text-cyan-300 underline decoration-cyan-400/35 underline-offset-4 transition hover:text-cyan-200 cursor-pointer"
        >
          How Your Privacy Works
        </button>
      </div>
    </footer>
  );
}
