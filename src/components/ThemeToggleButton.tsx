import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleButtonProps {
  compact?: boolean;
}

export function ThemeToggleButton({ compact = false }: ThemeToggleButtonProps) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] px-2.5 py-2 text-xs font-semibold text-[#2D3430] shadow-2xs transition duration-200 hover:bg-[#E1ECE4]/70 active:scale-[0.98] dark:border-[#2B3D34] dark:bg-[#1C2A24] dark:text-[#E8EFEA] dark:hover:bg-[#24362E] cursor-pointer shrink-0 ${
        compact ? 'min-w-10' : ''
      }`}
    >
      {isDark ? (
        <Sun className="h-3.5 w-3.5 text-[#D4B475]" aria-hidden="true" />
      ) : (
        <Moon className="h-3.5 w-3.5 text-[#46604E]" aria-hidden="true" />
      )}
      {!compact && <span className="hidden lg:inline">{isDark ? 'Light' : 'Dark'}</span>}
    </button>
  );
}
