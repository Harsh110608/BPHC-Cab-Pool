import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatYmdToDmy, getTodayIstDateString, getTomorrowIstDateString } from '../lib/time';

interface BotanicalDatePickerProps {
  id: string;
  label?: string;
  value: string;
  minDate?: string;
  maxDate?: string;
  allowClear?: boolean;
  required?: boolean;
  invalid?: boolean;
  align?: 'left' | 'right';
  modalOnly?: boolean;
  onDismiss?: () => void;
  onChange: (nextYmd: string) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function toYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function BotanicalDatePicker({
  id,
  label,
  value,
  minDate,
  maxDate,
  allowClear = false,
  required = false,
  invalid = false,
  align = 'left',
  modalOnly = false,
  onDismiss,
  onChange,
}: BotanicalDatePickerProps) {
  const todayIst = getTodayIstDateString();
  const tomorrowIst = getTomorrowIstDateString();

  const initialAnchor = parseYmd(value) ?? parseYmd(todayIst) ?? { year: 2026, month: 12, day: 1 };
  const [isOpen, setIsOpen] = useState(modalOnly);
  const [viewYear, setViewYear] = useState(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState(initialAnchor.month);

  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  function openPopover() {
    const anchor = parseYmd(value) ?? parseYmd(todayIst) ?? { year: 2026, month: 12, day: 1 };
    setViewYear(anchor.year);
    setViewMonth(anchor.month);
    setIsOpen(true);
  }

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (modalOnly) return; // Backdrop click handles dismissal cleanly in modalOnly mode
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !(panelRef.current && panelRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (modalOnly) {
          onDismiss?.();
        } else {
          setIsOpen(false);
        }
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, modalOnly, onDismiss]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const cells: Array<{ day: number | null; ymd: string | null }> = [];
    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ day: null, ymd: null });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push({ day, ymd: toYmd(viewYear, viewMonth, day) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const canGoPrevMonth = useMemo(() => {
    if (!minDate) return true;
    const minParts = parseYmd(minDate);
    if (!minParts) return true;
    return viewYear > minParts.year || (viewYear === minParts.year && viewMonth > minParts.month);
  }, [minDate, viewYear, viewMonth]);

  const canGoNextMonth = useMemo(() => {
    if (!maxDate) return true;
    const maxParts = parseYmd(maxDate);
    if (!maxParts) return true;
    return viewYear < maxParts.year || (viewYear === maxParts.year && viewMonth < maxParts.month);
  }, [maxDate, viewYear, viewMonth]);

  function handlePrevMonth() {
    if (!canGoPrevMonth) return;
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (!canGoNextMonth) return;
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function isDateDisabled(ymd: string): boolean {
    if (minDate && ymd < minDate) return true;
    if (maxDate && ymd > maxDate) return true;
    return false;
  }

  function closePicker() {
    setIsOpen(false);
    onDismiss?.();
  }

  function handleSelectDate(ymd: string) {
    if (isDateDisabled(ymd)) return;
    onChange(ymd);
    closePicker();
  }

  const hasValue = Boolean(value);
  const displayValue = hasValue ? formatYmdToDmy(value) : 'DD/MM/YYYY';

  const panelContent = isOpen ? (
    <>
      <div
        className={`fixed inset-0 bg-[#2D3430]/35 dark:bg-black/65 backdrop-blur-[2px] ${
          modalOnly ? 'z-[120]' : 'z-40 sm:hidden'
        }`}
        onClick={closePicker}
        aria-hidden="true"
      />
      <div
        className={
          modalOnly
            ? 'fixed inset-0 z-[121] flex items-center justify-center p-4 pointer-events-none'
            : 'contents'
        }
      >
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-modal={modalOnly || undefined}
          aria-label="Choose date"
          className={
            modalOnly
              ? 'pointer-events-auto w-full max-w-[320px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] p-3.5 shadow-[0_24px_56px_-12px_rgba(0,0,0,0.45)] dark:border-[#5CE1B8]/30 dark:bg-[#181D20] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.8)] transition-all duration-200 ease-out'
              : `fixed inset-x-4 top-1/2 -translate-y-1/2 mx-auto max-w-[320px] sm:max-w-none sm:w-[304px] sm:mx-0 sm:absolute sm:inset-x-auto sm:top-full sm:translate-y-0 sm:mt-1.5 ${
                  align === 'right' ? 'sm:right-0' : 'sm:left-0'
                } z-50 rounded-2xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] p-3.5 shadow-[0_18px_40px_-12px_rgba(45,52,48,0.24)] dark:border-[rgba(169,201,179,0.22)] dark:bg-[#181D20] dark:shadow-[0_18px_40px_-12px_rgba(0,0,0,0.7)] transition-all duration-200 ease-out`
          }
        >
            {/* Quick IST Shortcuts */}
            <div className="flex items-center gap-2 mb-3">
              <button
                type="button"
                disabled={isDateDisabled(todayIst)}
                onClick={() => handleSelectDate(todayIst)}
                className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  value === todayIst
                    ? 'bg-[#46604E] text-white dark:bg-[#4C8261] dark:text-[#EEF3EF]'
                    : 'bg-[#E1ECE4]/75 text-[#3A5442] hover:bg-[#D5E6DA] dark:bg-[#222926] dark:text-[#A9C9B3] dark:hover:bg-[#2A332F]'
                }`}
              >
                Today (IST)
              </button>
              <button
                type="button"
                disabled={isDateDisabled(tomorrowIst)}
                onClick={() => handleSelectDate(tomorrowIst)}
                className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  value === tomorrowIst
                    ? 'bg-[#46604E] text-white dark:bg-[#4C8261] dark:text-[#EEF3EF]'
                    : 'bg-[#E1ECE4]/75 text-[#3A5442] hover:bg-[#D5E6DA] dark:bg-[#222926] dark:text-[#A9C9B3] dark:hover:bg-[#2A332F]'
                }`}
              >
                Tomorrow
              </button>
            </div>

            {/* Month Header */}
            <div className="flex items-center justify-between mb-2.5 px-0.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={!canGoPrevMonth}
                aria-label="Previous month"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[rgba(71,95,78,0.14)] bg-[#EFF4F0] text-[#2D3430] hover:bg-[#E1ECE4] disabled:opacity-35 disabled:cursor-not-allowed dark:border-[rgba(169,201,179,0.16)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-sm font-semibold text-[#2D3430] dark:text-[#EEF3EF]">
                {MONTH_NAMES[viewMonth - 1]} {viewYear}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                disabled={!canGoNextMonth}
                aria-label="Next month"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[rgba(71,95,78,0.14)] bg-[#EFF4F0] text-[#2D3430] hover:bg-[#E1ECE4] disabled:opacity-35 disabled:cursor-not-allowed dark:border-[rgba(169,201,179,0.16)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Weekday labels */}
            <div className="grid grid-cols-7 gap-1 mb-1">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="text-center text-[11px] font-medium text-[#5E6B63] dark:text-[#8E9C93] py-1"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Calendar Days */}
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell.day || !cell.ymd) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }
                const disabled = isDateDisabled(cell.ymd);
                const selected = value === cell.ymd;
                const isToday = cell.ymd === todayIst;

                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelectDate(cell.ymd!)}
                    className={`h-9 w-full rounded-lg text-xs font-medium tabular-nums transition flex items-center justify-center ${
                      selected
                        ? 'bg-[#46604E] text-white shadow-xs dark:bg-[#4C8261] dark:text-[#EEF3EF] cursor-pointer'
                        : disabled
                          ? 'text-[#5E6B63]/35 dark:text-[#9BA8A0]/30 cursor-not-allowed'
                          : isToday
                            ? 'ring-1 ring-[#46604E]/55 bg-[#E1ECE4]/60 text-[#2D3430] hover:bg-[#D5E6DA] dark:ring-[#7EA88B]/60 dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] cursor-pointer'
                            : 'text-[#2D3430] hover:bg-[#E1ECE4]/70 dark:text-[#DCE5DF] dark:hover:bg-[#222926] cursor-pointer'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className="mt-3 pt-2.5 border-t border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.12)] flex items-center justify-between text-xs">
              {allowClear && hasValue ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setIsOpen(false);
                  }}
                  className="font-medium text-[#B8544E] hover:text-[#9B423D] dark:text-[#E08983] dark:hover:text-[#F0A8A3] cursor-pointer"
                >
                  Clear date
                </button>
              ) : (
                <span className="text-[11px] text-[#5E6B63] dark:text-[#8E9C93]">IST (DD/MM/YYYY)</span>
              )}
              <button
                type="button"
                onClick={closePicker}
                className="font-semibold text-[#46604E] hover:text-[#3A5141] dark:text-[#A9C9B3] dark:hover:text-[#EEF3EF] cursor-pointer"
              >
                Close
              </button>
            </div>
        </div>
      </div>
    </>
  ) : null;

  if (modalOnly) {
    return typeof document !== 'undefined' ? createPortal(panelContent, document.body) : null;
  }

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
            <CalendarIcon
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
            aria-label="Clear date"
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

      {panelContent}
    </div>
  );
}
