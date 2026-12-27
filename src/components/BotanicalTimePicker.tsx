import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  modalOnly?: boolean;
  onDone?: (time24: string) => void;
  onDismiss?: () => void;
  onChange: (nextTime24: string) => void;
}

const DIAL_SIZE = 224;
const DIAL_CENTER = DIAL_SIZE / 2;
const DIAL_RADIUS = 84;
const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const MINUTE_MARKS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

function parse24hTo12h(time24: string): { hour12: number; minute: number; period: 'AM' | 'PM' } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time24.trim());
  if (!match) {
    return { hour12: 12, minute: 0, period: 'AM' };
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

function getClockwiseAngleDeg(rect: DOMRect, clientX: number, clientY: number): number {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let deg = (Math.atan2(clientX - cx, -(clientY - cy)) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

export function BotanicalTimePicker({
  id,
  label,
  value,
  allowClear = false,
  required = false,
  invalid = false,
  align = 'left',
  modalOnly = false,
  onDone,
  onDismiss,
  onChange,
}: BotanicalTimePickerProps) {
  const [isOpen, setIsOpen] = useState(modalOnly);
  const [dialMode, setDialMode] = useState<'hour' | 'minute'>('hour');
  const [isDragging, setIsDragging] = useState(false);

  const initial = parse24hTo12h(value);
  const [draftHour, setDraftHour] = useState(initial.hour12);
  const [draftMinute, setDraftMinute] = useState(initial.minute);
  const [draftPeriod, setDraftPeriod] = useState<'AM' | 'PM'>(initial.period);

  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dialRef = useRef<HTMLDivElement>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const panelId = useId();

  function openPopover() {
    const parsed = parse24hTo12h(value);
    setDraftHour(parsed.hour12);
    setDraftMinute(parsed.minute);
    setDraftPeriod(parsed.period);
    setDialMode('hour');
    setIsDragging(false);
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

  function closePicker() {
    setIsOpen(false);
    onDismiss?.();
  }

  function commitDraft(nextH: number, nextM: number, nextP: 'AM' | 'PM') {
    setDraftHour(nextH);
    setDraftMinute(nextM);
    setDraftPeriod(nextP);
    if (!modalOnly) {
      onChange(to24hString(nextH, nextM, nextP));
    }
  }

  function updateDialFromPointer(clientX: number, clientY: number) {
    const dial = dialRef.current;
    if (!dial) return;
    const deg = getClockwiseAngleDeg(dial.getBoundingClientRect(), clientX, clientY);

    if (dialMode === 'hour') {
      const snapped = Math.round(deg / 30) % 12;
      const nextHour = snapped === 0 ? 12 : snapped;
      commitDraft(nextHour, draftMinute, draftPeriod);
    } else {
      const nextMinute = Math.round(deg / 6) % 60;
      commitDraft(draftHour, nextMinute, draftPeriod);
    }
  }

  function handleDialPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore on browsers that disallow capture on synthetic/canceled pointers
    }
    setIsDragging(true);
    updateDialFromPointer(e.clientX, e.clientY);
  }

  function handleDialPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!isDragging || activePointerIdRef.current !== e.pointerId) return;
    updateDialFromPointer(e.clientX, e.clientY);
  }

  function handleDialPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors on iOS WebKit
    }
    setIsDragging(false);
    updateDialFromPointer(e.clientX, e.clientY);
    if (dialMode === 'hour') {
      setDialMode('minute');
    }
  }

  function handleDialPointerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore pointer capture release errors on iOS WebKit
    }
    setIsDragging(false);
  }

  const hasValue = Boolean(value);
  const displayValue = hasValue ? format24hTo12h(value) : '--:-- AM/PM';

  const activeAngleDeg = dialMode === 'hour' ? (draftHour % 12) * 30 : draftMinute * 6;
  const activeRad = (activeAngleDeg * Math.PI) / 180;
  const handEndX = DIAL_CENTER + DIAL_RADIUS * Math.sin(activeRad);
  const handEndY = DIAL_CENTER - DIAL_RADIUS * Math.cos(activeRad);
  const isExactNonFiveMinute = dialMode === 'minute' && draftMinute % 5 !== 0;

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
          aria-label="Choose time (12-hour analog clock)"
          className={
            modalOnly
              ? 'pointer-events-auto w-full max-w-[300px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] p-4 shadow-[0_24px_56px_-12px_rgba(0,0,0,0.45)] dark:border-[#5CE1B8]/30 dark:bg-[#181D20] dark:shadow-[0_24px_56px_-12px_rgba(0,0,0,0.8)] transition-all duration-200 ease-out'
              : `fixed inset-x-4 top-1/2 -translate-y-1/2 mx-auto max-w-[300px] sm:max-w-none sm:w-[292px] sm:mx-0 sm:absolute sm:inset-x-auto sm:top-full sm:translate-y-0 sm:mt-1.5 ${
                  align === 'right' ? 'sm:right-0' : 'sm:left-0'
                } z-50 rounded-2xl border border-[rgba(71,95,78,0.22)] bg-[#F8F7F4] p-4 shadow-[0_18px_40px_-12px_rgba(45,52,48,0.24)] dark:border-[rgba(169,201,179,0.22)] dark:bg-[#181D20] dark:shadow-[0_18px_40px_-12px_rgba(0,0,0,0.7)] transition-all duration-200 ease-out`
          }
        >
            {/* Top Digital HH : MM Display */}
            <div className="flex flex-col items-center pb-3 mb-3 border-b border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.12)]">
              <div className="flex items-center justify-center gap-1.5 tabular-nums">
                <button
                  type="button"
                  onClick={() => setDialMode('hour')}
                  aria-pressed={dialMode === 'hour'}
                  aria-label="Select hour"
                  className={`min-w-14 rounded-xl px-2.5 py-1.5 text-2xl font-bold tracking-tight transition duration-200 cursor-pointer ${
                    dialMode === 'hour'
                      ? 'bg-[#E1ECE4] text-[#3A5442] ring-1 ring-[#46604E]/25 dark:bg-[#232D29] dark:text-[#A8CEB4] dark:ring-[#7EA88B]/30'
                      : 'text-[#5E6B63] hover:bg-[#EFF4F0] hover:text-[#2D3430] dark:text-[#8E9C93] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF]'
                  }`}
                >
                  {String(draftHour).padStart(2, '0')}
                </button>
                <span className="text-2xl font-bold text-[#5E6B63] dark:text-[#8E9C93]" aria-hidden="true">
                  :
                </span>
                <button
                  type="button"
                  onClick={() => setDialMode('minute')}
                  aria-pressed={dialMode === 'minute'}
                  aria-label="Select minute"
                  className={`min-w-14 rounded-xl px-2.5 py-1.5 text-2xl font-bold tracking-tight transition duration-200 cursor-pointer ${
                    dialMode === 'minute'
                      ? 'bg-[#E1ECE4] text-[#3A5442] ring-1 ring-[#46604E]/25 dark:bg-[#232D29] dark:text-[#A8CEB4] dark:ring-[#7EA88B]/30'
                      : 'text-[#5E6B63] hover:bg-[#EFF4F0] hover:text-[#2D3430] dark:text-[#8E9C93] dark:hover:bg-[#222926] dark:hover:text-[#EEF3EF]'
                  }`}
                >
                  {String(draftMinute).padStart(2, '0')}
                </button>
              </div>
              <p className="mt-1 text-[11px] font-medium text-[#5E6B63] dark:text-[#8E9C93]">
                {dialMode === 'hour' ? 'Tap or drag to choose hour' : 'Tap or drag to choose minute'}
              </p>
            </div>

            {/* Circular Analog Clock Dial */}
            <div className="flex justify-center py-1">
              <div
                ref={dialRef}
                role="slider"
                aria-label={dialMode === 'hour' ? 'Hour dial' : 'Minute dial'}
                aria-valuemin={dialMode === 'hour' ? 1 : 0}
                aria-valuemax={dialMode === 'hour' ? 12 : 59}
                aria-valuenow={dialMode === 'hour' ? draftHour : draftMinute}
                onPointerDown={handleDialPointerDown}
                onPointerMove={handleDialPointerMove}
                onPointerUp={handleDialPointerUp}
                onPointerCancel={handleDialPointerCancel}
                style={{ width: DIAL_SIZE, height: DIAL_SIZE }}
                className="relative rounded-full border border-[rgba(71,95,78,0.14)] bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.16)] dark:bg-[#1A2620] select-none touch-none cursor-pointer"
              >
                {/* Clock Hand + Pivot SVG */}
                <svg
                  viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <line
                    x1={DIAL_CENTER}
                    y1={DIAL_CENTER}
                    x2={handEndX}
                    y2={handEndY}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="text-[#46604E] dark:text-[#4E745B]"
                  />
                  <circle
                    cx={DIAL_CENTER}
                    cy={DIAL_CENTER}
                    r="4"
                    fill="currentColor"
                    className="text-[#46604E] dark:text-[#4E745B]"
                  />
                  <circle
                    cx={handEndX}
                    cy={handEndY}
                    r={isExactNonFiveMinute ? '13' : '17'}
                    fill="currentColor"
                    className="text-[#46604E] dark:text-[#4E745B]"
                  />
                  {isExactNonFiveMinute && (
                    <circle
                      cx={handEndX}
                      cy={handEndY}
                      r="3"
                      fill="#ffffff"
                    />
                  )}
                </svg>

                {/* Dial Numbers */}
                {(dialMode === 'hour' ? HOURS_12 : MINUTE_MARKS).map((val, idx) => {
                  const angleRad = ((idx * 30) * Math.PI) / 180;
                  const x = DIAL_CENTER + DIAL_RADIUS * Math.sin(angleRad);
                  const y = DIAL_CENTER - DIAL_RADIUS * Math.cos(angleRad);
                  const isSelected =
                    dialMode === 'hour' ? draftHour === val : draftMinute === val;

                  return (
                    <span
                      key={val}
                      style={{
                        left: `${x}px`,
                        top: `${y}px`,
                      }}
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition-colors duration-150 ${
                        isSelected
                          ? 'text-white dark:text-[#EEF3EF]'
                          : 'text-[#2D3430] dark:text-[#DCE5DF]'
                      }`}
                    >
                      {dialMode === 'minute' ? String(val).padStart(2, '0') : val}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* AM / PM Segmented Toggle Below Clock */}
            <div className="mt-3 flex justify-center">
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
                      aria-pressed={active}
                      onClick={() => commitDraft(draftHour, draftMinute, periodOpt)}
                      className={`min-w-14 px-4 py-1.5 rounded-lg text-xs font-semibold transition duration-150 cursor-pointer ${
                        active
                          ? 'bg-[#46604E] text-white shadow-2xs dark:bg-[#4E745B] dark:text-[#EEF3EF]'
                          : 'text-[#5E6B63] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:text-[#EEF3EF]'
                      }`}
                    >
                      {periodOpt}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Clear + Done Row */}
            <div className="mt-3 pt-2.5 border-t border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.12)] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (modalOnly) {
                    closePicker();
                  } else {
                    onChange('');
                    setIsOpen(false);
                  }
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#B8544E] hover:bg-[#F9EBE9] dark:text-[#E08983] dark:hover:bg-[#E08983]/15 cursor-pointer"
              >
                {modalOnly ? 'Cancel' : 'Clear'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const chosen = to24hString(draftHour, draftMinute, draftPeriod);
                  onChange(chosen);
                  if (modalOnly) {
                    onDone?.(chosen);
                  }
                  setIsOpen(false);
                }}
                className="rounded-lg bg-[#46604E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#3A5141] dark:bg-[#4E745B] dark:text-[#EEF3EF] dark:hover:bg-[#3F6E51] cursor-pointer"
              >
                Done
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

      {panelContent}
    </div>
  );
}
