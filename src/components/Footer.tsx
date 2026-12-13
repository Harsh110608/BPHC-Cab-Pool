import { GITHUB_REPO_URL } from '../lib/constants';

interface FooterProps {
  onOpenPrivacy: () => void;
}

export function Footer({ onOpenPrivacy }: FooterProps) {
  return (
    <footer className="mt-10 border-t border-slate-200/70 pt-5 pb-4 text-center text-xs text-slate-500">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4">
        <span className="font-medium text-slate-600">Built by Harshvardhan (BPHC)</span>
        <span aria-hidden="true">•</span>
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="font-medium text-teal-700 underline decoration-teal-700/30 underline-offset-2 hover:text-teal-900 cursor-pointer"
        >
          How Your Privacy Works
        </button>
        <span aria-hidden="true">•</span>
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
        >
          View Source on GitHub
        </a>
      </div>
    </footer>
  );
}
