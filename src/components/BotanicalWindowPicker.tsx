import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { FLEXIBILITY_PILLS, formatFlexibilityBadge } from '../lib/constants';

interface BotanicalWindowPickerProps {
  id: string;
  label?: string;
  value: number;
  align?: 'left' | 'right';
  onChange: (nextMins: number) => void;
}

const PRESET_VALUES = new Set<number>(FLEXIBILITY_PILLS.map((p) => p.value));
const MINUTE_CHIPS = [0, 15, 30, 45] as const;

export function BotanicalWindowPicker({
  id,
  label,
  value,
  align = 'right',
  onChange,
}: BotanicalWindowPickerProps) {
  const safeValue = Math.min(360, Math.max(15, Math.round(value || 60)));
  const isCustomValue = !PRESET_VALUES.has(safeValue);

  const [isOpen, setIsOpen] = useState(false);
  const [showCustomPanel, setShowCustomPanel] = useState(isCustomValue);
  const [customHours, setCustomHours] = useState(() => Math.floor(safeValue / 60));
  const [customMinutes, setCustomMinutes] = useState(() => safeValue % 60);

  const containerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  function openPopover() {
    const hrs = Math.floor(safeValue / 60);
    const mins = hrs >= 6 ? 0 : safeValue % 60;
    setCustomHours(hrs);
    setCustomMinutes(mins);
    setShowCustomPanel(!PRESET_VALUES.has(safeValue));
    setIsOpen(true);
  }

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  function handleHoursChange(raw: number) {
    const clampedHrs = Number.isNaN(raw) ? 0 : Math.min(6, Math.max(0, raw));
    setCustomHours(clampedHrs);
    if (clampedHrs === 6) {
      setCustomMinutes(0);
    }
  }

  function handleMinutesChange(raw: number) {
    if (customHours >= 6) {
      setCustomMinutes(0);
      return;
    }
    const clampedMins = Number.isNaN(raw) ? 0 : Math.min(59, Math.max(0, raw));
    setCustomMinutes(clampedMins);
  }

  const totalCustomMins = customHours * 60 + (customHours >= 6 ? 0 : customMinutes);
  const isCustomValid = totalCustomMins >= 15 && totalCustomMins <= 360;

  function handleApplyCustom() {
    const clamped = Math.min(360, Math.max(15, totalCustomMins));
    onChange(clamped);
    setIsOpen(false);
  }

  return (
    <div ref={containerRef} className={`relative w-full max-w-full min-w-0 ${isOpen ? 'z-40' : 'z-10'}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA] mb-1">
          {label}
        </label>
      )}

      <button
        id={id}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => (isOpen ? setIsOpen(false) : openPopover())}
        className="w-full max-w-full min-w-0 overflow-hidden min-h-11.5 flex items-center justify-between gap-2 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] px-3 py-2 text-left text-sm font-medium text-[#2D3430] shadow-2xs transition hover:border-[rgba(71,95,78,0.3)] focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:focus:border-[#6BA380] cursor-pointer"
      >
        <span className="min-w-0 flex-1 flex items-center gap-2">
          <SlidersHorizontal
            className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]"
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate tabular-nums">
            {formatFlexibilityBadge(safeValue)}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#5E6B63] dark:text-[#A5B3AA] transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-[#2D3430]/25 dark:bg-black/55 backdrop-blur-[2px] sm:hidden"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />
          <div
            id={panelId}
            role="dialog"
            aria-label="Choose time window"
            className={`fixed inset-x-4 top-1/2 -translate-y-1/2 mx-auto max-w-[320px] sm:max-w-none sm:w-[290px] sm:mx-0 sm:absolute sm:inset-x-auto sm:top-full sm:translate-y-0 sm:mt-1.5 ${
              align === 'right' ? 'sm:right-0' : 'sm:left-0'
            } z-50 rounded-2xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] p-2.5 shadow-[0_18px_40px_-12px_rgba(45,52,48,0.24)] dark:border-[rgba(169,201,179,0.22)] dark:bg-[#181D20] dark:shadow-[0_18px_40px_-12px_rgba(0,0,0,0.7)] transition-all duration-200 ease-out`}
          >
            <div className="space-y-1">
              {FLEXIBILITY_PILLS.map((opt) => {
                const selected = !showCustomPanel && safeValue === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setShowCustomPanel(false);
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition cursor-pointer ${
                      selected
                        ? 'bg-[#46604E] text-white dark:bg-[#4C8261] dark:text-[#EEF3EF]'
                        : 'text-[#2D3430] hover:bg-[#E1ECE4]/70 dark:text-[#DCE5DF] dark:hover:bg-[#222926]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {selected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setShowCustomPanel((prev) => !prev)}
                className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition cursor-pointer ${
                  showCustomPanel || isCustomValue
                    ? 'bg-[#E1ECE4] text-[#3A5442] dark:bg-[#26362C] dark:text-[#A9C9B3]'
                    : 'text-[#2D3430] hover:bg-[#E1ECE4]/70 dark:text-[#DCE5DF] dark:hover:bg-[#222926]'
                }`}
              >
                <span>Custom</span>
                <span className="text-xs opacity-80">Max 6 hrs</span>
              </button>
            </div>

            {showCustomPanel && (
              <div className="mt-2.5 pt-2.5 border-t border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.12)] space-y-2.5 px-1">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor={`${id}-custom-hrs`}
                      className="block text-[11px] font-medium text-[#5E6B63] dark:text-[#A5B3AA] mb-1"
                    >
                      Hours (0–6)
                    </label>
                    <input
                      id={`${id}-custom-hrs`}
                      type="number"
                      min={0}
                      max={6}
                      step={1}
                      value={customHours}
                      onChange={(e) => handleHoursChange(Number.parseInt(e.target.value, 10))}
                      className="w-full rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#EFF4F0] px-2.5 py-2 text-sm font-medium tabular-nums text-[#2D3430] focus:border-[#46604E] focus:outline-none dark:border-[rgba(169,201,179,0.22)] dark:bg-[#101915] dark:text-[#EEF3EF] dark:focus:border-[#6BA380]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`${id}-custom-mins`}
                      className="block text-[11px] font-medium text-[#5E6B63] dark:text-[#A5B3AA] mb-1"
                    >
                      Minutes (0–59)
                    </label>
                    <input
                      id={`${id}-custom-mins`}
                      type="number"
                      min={0}
                      max={59}
                      step={1}
                      disabled={customHours >= 6}
                      value={customHours >= 6 ? 0 : customMinutes}
                      onChange={(e) => handleMinutesChange(Number.parseInt(e.target.value, 10))}
                      className="w-full rounded-xl border border-[rgba(71,95,78,0.2)] bg-[#EFF4F0] px-2.5 py-2 text-sm font-medium tabular-nums text-[#2D3430] focus:border-[#46604E] focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed dark:border-[rgba(169,201,179,0.22)] dark:bg-[#101915] dark:text-[#EEF3EF] dark:focus:border-[#6BA380]"
                    />
                  </div>
                </div>

                {/* Quick minute chips */}
                <div className="flex items-center gap-1.5">
                  {MINUTE_CHIPS.map((mChip) => {
                    const active = (customHours >= 6 ? 0 : customMinutes) === mChip;
                    return (
                      <button
                        key={mChip}
                        type="button"
                        disabled={customHours >= 6 && mChip > 0}
                        onClick={() => handleMinutesChange(mChip)}
                        className={`flex-1 rounded-lg py-1 text-[11px] font-medium tabular-nums transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                          active
                            ? 'bg-[#46604E] text-white dark:bg-[#4C8261] dark:text-[#EEF3EF]'
                            : 'bg-[#EFF4F0] text-[#5E6B63] hover:bg-[#E1ECE4] dark:bg-[#222926] dark:text-[#A5B3AA] dark:hover:bg-[#2A332F]'
                        }`}
                      >
                        {String(mChip).padStart(2, '0')}m
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span
                    className={`text-[11px] ${
                      !isCustomValid
                        ? 'text-[#B8544E] dark:text-[#E08983] font-medium'
                        : 'text-[#5E6B63] dark:text-[#8E9C93]'
                    }`}
                  >
                    {customHours >= 6
                      ? 'Max 6 hr reached'
                      : !isCustomValid
                        ? 'Min 15 min total'
                        : formatFlexibilityBadge(totalCustomMins)}
                  </span>

                  <button
                    type="button"
                    disabled={!isCustomValid}
                    onClick={handleApplyCustom}
                    className="rounded-lg bg-[#46604E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3A5141] disabled:opacity-45 disabled:cursor-not-allowed dark:bg-[#4C8261] dark:text-[#EEF3EF] dark:hover:bg-[#3F6E51] cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
