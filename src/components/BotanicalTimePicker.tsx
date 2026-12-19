import { useEffect, useId, useRef, useState } from 'react';
import { Clock, X } from 'lucide-react';
import { format24hTo12h } from '../lib/time';

interface BotanicalTimePickerProps {
  id: string;
  label?: string;
  value: string;
  allowClear?: boolean;
  required?: boolean;
  invalid?: boolean;
  align?: 'left' | 'right';
  onChange: (nextTime24: string) => void;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const MINUTE_PRESETS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

function parse24hTo12h(time24: string): { hour12: number; minute: number; period: 'AM' | 'PM' } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time24.trim());
  if (!match) {
    return { hour12: 9, minute: 0, period: 'AM' };
  }
  const h24 = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute: m, period };
}

function to24hString(hour12: number, minute: number, period: 'AM' | 'PM'): string {
  let h24 = hour12 % 12;
  if (period === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(Math.min(59, Math.max(0, minute))).padStart(2, '0')}`;
}

export function BotanicalTimePicker({
  id,
  label,
  value,
  allowClear = false,
  required = false,
  invalid = false,
  align = 'left',
  onChange,
}: BotanicalTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const initial = parse24hTo12h(value);
  const [draftHour, setDraftHour] = useState(initial.hour12);
  const [draftMinute, setDraftMinute] = useState(initial.minute);
  const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>(initial.period);

  const containerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  function openPopover() {
    const parsed = parse24hTo12h(value);
    setDraftHour(parsed.hour12);
    setDraftMinute(parsed.minute);
    setDraftPeriod(parsed.period);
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

  function applyDraft(nextH: number, nextM: number, nextP: 'AM' | 'PM') {
    setDraftHour(nextH);
    setDraftMinute(nextM);
    setDraftPeriod(nextP);
    onChange(to24hString(nextH, nextM, nextP));
  }

  const hasValue = Boolean(value);
  const displayValue = hasValue ? format24hTo12h(value) : '--:-- AM/PM';

  return (
    <div ref={containerRef} className={`relative w-full max-w-full min-w-0 ${isOpen ? 'z-40' : 'z-10'}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA] mb-1">
          {label}
          {required && (
            <span className="text-[#B8544E] dark:text-[#E08983] ml-0.5" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      <div className="relative flex w-full max-w-full min-w-0 items-center">
        <button
          id={id}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          aria-invalid={invalid || undefined}
          onClick={() => (isOpen ? setIsOpen(false) : openPopover())}
          className={`w-full max-w-full min-w-0 overflow-hidden min-h-11.5 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm shadow-2xs transition cursor-pointer ${
            invalid
              ? 'border-[#B8544E] dark:border-[#E08983] bg-[#F8F7F4] dark:bg-[#222926]'
              : 'border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:focus:border-[#6BA380]'
          } ${allowClear && hasValue ? 'pr-9' : ''}`}
        >
          <span className="min-w-0 flex-1 flex items-center gap-2">
            <Clock
              className={`h-4 w-4 shrink-0 ${
                hasValue ? 'text-[#46604E] dark:text-[#88B899]' : 'text-[#5E6B63]/75 dark:text-[#9BA8A0]'
              }`}
              aria-hidden="true"
            />
            <span
              className={`min-w-0 flex-1 truncate tabular-nums ${
                hasValue
                  ? 'font-medium text-[#2D3430] dark:text-[#EEF3EF]'
                  : 'text-[#5E6B63]/75 dark:text-[#9BA8A0]'
              }`}
            >
              {displayValue}
            </span>
          </span>
        </button>

        {allowClear && hasValue && (
          <button
            type="button"
            aria-label="Clear time"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
              setIsOpen(false);
            }}
            className="shrink-0 absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-lg text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#2A332F] dark:hover:text-[#EEF3EF] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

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
            aria-label="Choose time (12-hour)"
            className={`fixed inset-x-4 top-1/2 -translate-y-1/2 mx-auto max-w-[330px] sm:max-w-none sm:w-[310px] sm:mx-0 sm:absolute sm:inset-x-auto sm:top-full sm:translate-y-0 sm:mt-1.5 ${
              align === 'right' ? 'sm:right-0' : 'sm:left-0'
            } z-50 rounded-2xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] p-3.5 shadow-[0_18px_40px_-12px_rgba(45,52,48,0.24)] dark:border-[rgba(169,201,179,0.22)] dark:bg-[#181D20] dark:shadow-[0_18px_40px_-12px_rgba(0,0,0,0.7)] transition-all duration-200 ease-out`}
          >
            {/* Preview + AM/PM Segmented Toggle */}
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.12)]">
              <div className="text-base font-semibold tabular-nums text-[#2D3430] dark:text-[#EEF3EF]">
                {String(draftHour).padStart(2, '0')}:{String(draftMinute).padStart(2, '0')} {draftPeriod}
              </div>

              <div
                role="group"
                aria-label="AM or PM"
                className="inline-flex rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#EFF4F0] p-0.5 dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926]"
              >
                {(['AM', 'PM'] as const).map((periodOpt) => {
                  const active = draftPeriod === periodOpt;
                  return (
                    <button
                      key={periodOpt}
                      type="button"
                      onClick={() => applyDraft(draftHour, draftMinute, periodOpt)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-[#46604E] text-white shadow-2xs dark:bg-[#4C8261] dark:text-[#EEF3EF]'
                          : 'text-[#5E6B63] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:text-[#EEF3EF]'
                      }`}
                    >
                      {periodOpt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hours + Minutes Columns */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E6B63] dark:text-[#8E9C93] mb-1.5">
                  Hour
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {HOURS_12.map((hr) => {
                    const active = draftHour === hr;
                    return (
                      <button
                        key={hr}
                        type="button"
                        onClick={() => applyDraft(hr, draftMinute, draftPeriod)}
                        className={`h-8 rounded-lg text-xs font-medium tabular-nums transition cursor-pointer ${
                          active
                            ? 'bg-[#46604E] text-white shadow-2xs dark:bg-[#4C8261] dark:text-[#EEF3EF]'
                            : 'bg-[#EFF4F0]/80 text-[#2D3430] hover:bg-[#E1ECE4] dark:bg-[#222926] dark:text-[#DCE5DF] dark:hover:bg-[#2A332F]'
                        }`}
                      >
                        {String(hr).padStart(2, '0')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E6B63] dark:text-[#8E9C93] mb-1.5">
                  Minute
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {MINUTE_PRESETS.map((minOpt) => {
                    const active = draftMinute === minOpt;
                    return (
                      <button
                        key={minOpt}
                        type="button"
                        onClick={() => applyDraft(draftHour, minOpt, draftPeriod)}
                        className={`h-8 rounded-lg text-xs font-medium tabular-nums transition cursor-pointer ${
                          active
                            ? 'bg-[#46604E] text-white shadow-2xs dark:bg-[#4C8261] dark:text-[#EEF3EF]'
                            : 'bg-[#EFF4F0]/80 text-[#2D3430] hover:bg-[#E1ECE4] dark:bg-[#222926] dark:text-[#DCE5DF] dark:hover:bg-[#2A332F]'
                        }`}
                      >
                        {String(minOpt).padStart(2, '0')}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Exact minute adjustment */}
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[rgba(71,95,78,0.12)] bg-[#EFF4F0]/70 px-2.5 py-1.5 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#222926]/80">
              <label htmlFor={`${id}-exact-min`} className="text-[11px] font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
                Exact minute (00–59)
              </label>
              <input
                id={`${id}-exact-min`}
                type="number"
                min={0}
                max={59}
                value={draftMinute}
                onChange={(e) => {
                  const raw = Number.parseInt(e.target.value, 10);
                  const clamped = Number.isNaN(raw) ? 0 : Math.min(59, Math.max(0, raw));
                  applyDraft(draftHour, clamped, draftPeriod);
                }}
                className="w-16 rounded-lg border border-[rgba(71,95,78,0.2)] bg-[#F8F7F4] px-2 py-1 text-center text-xs font-medium tabular-nums text-[#2D3430] dark:border-[rgba(169,201,179,0.22)] dark:bg-[#101915] dark:text-[#EEF3EF]"
              />
            </div>

            {/* Footer actions */}
            <div className="mt-3 pt-2.5 border-t border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.12)] flex items-center justify-between gap-2">
              {allowClear ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setIsOpen(false);
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#B8544E] hover:bg-[#F9EBE9] dark:text-[#E08983] dark:hover:bg-[#E08983]/15 cursor-pointer"
                >
                  Clear
                </button>
              ) : (
                <span className="text-[11px] text-[#5E6B63] dark:text-[#8E9C93]">12-hour IST</span>
              )}

              <button
                type="button"
                onClick={() => {
                  onChange(to24hString(draftHour, draftMinute, draftPeriod));
                  setIsOpen(false);
                }}
                className="rounded-lg bg-[#46604E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#3A5141] dark:bg-[#4C8261] dark:text-[#EEF3EF] dark:hover:bg-[#3F6E51] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
