import { Download } from 'lucide-react';
import { usePwaInstall } from '../context/PwaInstallContext';

interface InstallAppButtonProps {
  compactOnMobile?: boolean;
}

export function InstallAppButton({ compactOnMobile = false }: InstallAppButtonProps) {
  const { canInstall, triggerInstall } = usePwaInstall();

  if (!canInstall) return null;

  return (
    <button
      type="button"
      onClick={() => void triggerInstall()}
      aria-label="Install BPHC Cab Pool App"
      title="Install App"
      className="min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-200/90 bg-teal-50 px-2.5 sm:px-3 py-2 text-xs font-semibold text-teal-800 shadow-2xs transition hover:bg-teal-100 dark:border-teal-700/70 dark:bg-teal-950/80 dark:text-teal-300 dark:hover:bg-teal-900/80 whitespace-nowrap cursor-pointer shrink-0"
    >
      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className={compactOnMobile ? 'hidden sm:inline' : ''}>Install App</span>
    </button>
  );
}
