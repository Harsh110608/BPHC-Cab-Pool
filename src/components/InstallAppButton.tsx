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
      className="botanical-btn min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#E1ECE4] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#3A5442] shadow-2xs hover:bg-[#D5E6DA] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#A8CEB4] dark:hover:bg-[#2A332F] whitespace-nowrap cursor-pointer shrink-0"
    >
      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className={compactOnMobile ? 'hidden sm:inline' : ''}>Install App</span>
    </button>
  );
}
