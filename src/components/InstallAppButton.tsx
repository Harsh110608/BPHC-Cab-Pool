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
      className="min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#E1ECE4] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#3A5442] shadow-2xs transition duration-200 hover:bg-[#D5E6DA] active:scale-[0.98] dark:border-[#2B3D34] dark:bg-[#1C2A24] dark:text-[#98BE9F] dark:hover:bg-[#24362E] whitespace-nowrap cursor-pointer shrink-0"
    >
      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className={compactOnMobile ? 'hidden sm:inline' : ''}>Install App</span>
    </button>
  );
}
