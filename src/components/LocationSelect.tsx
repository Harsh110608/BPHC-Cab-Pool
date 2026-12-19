import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Bus,
  Check,
  ChevronDown,
  ChevronRight,
  Landmark,
  MapPin,
  PenLine,
  Plane,
  Search,
  ShoppingBag,
  TrainFront,
  X,
} from 'lucide-react';
import {
  CUSTOM_LOCATION_OPTION,
  LOCATION_CATEGORIES,
  QUICK_LOCATIONS,
  type LocationCategory,
} from '../lib/constants';

interface LocationSelectProps {
  id: string;
  label: string;
  value: string;
  customValue: string;
  allowAny?: boolean;
  hideLabel?: boolean;
  placeholder?: string;
  required?: boolean;
  onSelectChange: (nextValue: string) => void;
  onCustomChange: (nextCustom: string) => void;
}

export function sanitizeLocationText(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, ' ').slice(0, 60);
}

export function resolveLocationValue(selectValue: string, customValue: string): string {
  if (selectValue === CUSTOM_LOCATION_OPTION) {
    return sanitizeLocationText(customValue).trim();
  }
  return selectValue.trim();
}

function getCategoryIcon(categoryId: LocationCategory['id']) {
  switch (categoryId) {
    case 'railway':
      return TrainFront;
    case 'malls':
      return ShoppingBag;
    case 'transit':
      return Bus;
    case 'landmarks':
      return Landmark;
  }
}

function getLocationLeadingIcon(value: string) {
  if (!value) return MapPin;
  if (value === CUSTOM_LOCATION_OPTION) return PenLine;
  if (value === QUICK_LOCATIONS[0].value) return Building2;
  if (value === QUICK_LOCATIONS[1].value) return Plane;
  const matchedCat = LOCATION_CATEGORIES.find((cat) => cat.items.includes(value));
  return matchedCat ? getCategoryIcon(matchedCat.id) : MapPin;
}

export function LocationSelect({
  id,
  label,
  value,
  customValue,
  allowAny = false,
  hideLabel = false,
  placeholder,
  required = false,
  onSelectChange,
  onCustomChange,
}: LocationSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [subView, setSubView] = useState<'main' | 'railway'>('main');
  const [searchQuery, setSearchQuery] = useState('');
  const [openInlineCatId, setOpenInlineCatId] = useState<Exclude<LocationCategory['id'], 'railway'> | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const customInputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  const isCustom = value === CUSTOM_LOCATION_OPTION;
  const customInputId = `${id}-custom`;
  const defaultPlaceholder = `Select ${label.toLowerCase()}`;

  const LeadingIcon = getLocationLeadingIcon(value);
  const railwayCategory = LOCATION_CATEGORIES.find((c) => c.id === 'railway')!;
  const otherCategories = LOCATION_CATEGORIES.filter(
    (c): c is LocationCategory & { id: Exclude<LocationCategory['id'], 'railway'> } =>
      c.id !== 'railway'
  );

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (subView === 'railway') {
          setSubView('main');
        } else {
          setIsOpen(false);
        }
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, subView]);

  useEffect(() => {
    if (isOpen) {
      // Always start reopening on the clean Main Menu View
      setSubView('main');
      setOpenInlineCatId(null);
    } else {
      setSearchQuery('');
      setSubView('main');
    }
  }, [isOpen]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const matches: Array<{ value: string; badge: string }> = [];
    for (const quick of QUICK_LOCATIONS) {
      if (
        quick.value.toLowerCase().includes(q) ||
        quick.label.toLowerCase().includes(q) ||
        quick.subtitle.toLowerCase().includes(q)
      ) {
        matches.push({ value: quick.value, badge: 'Quick Pick' });
      }
    }
    for (const cat of LOCATION_CATEGORIES) {
      for (const item of cat.items) {
        if (item.toLowerCase().includes(q) || cat.title.toLowerCase().includes(q)) {
          matches.push({ value: item, badge: cat.title });
        }
      }
    }
    return matches;
  }, [searchQuery]);

  function selectOption(nextVal: string) {
    onSelectChange(nextVal);
    setIsOpen(false);
    if (nextVal === CUSTOM_LOCATION_OPTION) {
      window.setTimeout(() => customInputRef.current?.focus(), 30);
    }
  }

  function handleUseSearchAsCustom() {
    const clean = sanitizeLocationText(searchQuery).trim();
    onSelectChange(CUSTOM_LOCATION_OPTION);
    onCustomChange(clean);
    setIsOpen(false);
    window.setTimeout(() => customInputRef.current?.focus(), 30);
  }

  const displayLabel = isCustom
    ? customValue.trim()
      ? `Custom: ${customValue.trim()}`
      : 'Custom Location...'
    : value || (placeholder ?? defaultPlaceholder);

  const hasSelection = value !== '';

  return (
    <div
      ref={containerRef}
      className={`relative w-full max-w-full min-w-0 space-y-1.5 ${isOpen ? 'z-30' : 'z-10'}`}
    >
      {!hideLabel && (
        <label htmlFor={id} className="block text-sm font-medium text-[#333A42] dark:text-[#C8D6CD]">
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
          onClick={() => setIsOpen((prev) => !prev)}
          className={`w-full max-w-full min-w-0 overflow-hidden min-h-12 flex items-center justify-between gap-2 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] px-3.5 py-2.5 text-left shadow-2xs transition focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:focus:border-[#6BA380] cursor-pointer ${
            allowAny && hasSelection ? 'pr-15' : ''
          }`}
        >
          <span className="min-w-0 flex-1 flex items-center gap-2.5">
            <LeadingIcon
              className={`h-4 w-4 shrink-0 ${
                hasSelection
                  ? 'text-[#46604E] dark:text-[#88B899]'
                  : 'text-[#5E6B63]/75 dark:text-[#9BA8A0]'
              }`}
              aria-hidden="true"
            />
            <span
              className={`min-w-0 flex-1 truncate text-left text-sm ${
                hasSelection
                  ? 'font-medium text-[#2D3430] dark:text-[#EEF3EF]'
                  : 'text-[#5E6B63]/75 dark:text-[#9BA8A0]'
              }`}
            >
              {displayLabel}
            </span>
          </span>

          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#5E6B63] dark:text-[#A5B3AA] transition-transform duration-200 ease-out ${
              isOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {allowAny && hasSelection && (
          <button
            type="button"
            aria-label={`Clear ${label.toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelectChange('');
              setIsOpen(false);
            }}
            className="shrink-0 absolute right-9 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-lg text-[#5E6B63] hover:bg-[#E1ECE4] hover:text-[#2D3430] dark:text-[#A5B3AA] dark:hover:bg-[#2A332F] dark:hover:text-[#EEF3EF] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Hierarchical Location Picker Panel */}
      {isOpen && (
        <div
          id={panelId}
          role="region"
          aria-label={`Choose ${label.toLowerCase()}`}
          className="absolute left-0 right-0 top-full mt-1.5 w-full max-w-full rounded-2xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#181D20] shadow-[0_18px_40px_-10px_rgba(45,52,48,0.24)] dark:shadow-black/75 overflow-hidden transition-all duration-200 ease-out"
        >
          {subView === 'railway' ? (
            /* Dedicated Railway Stations Sub-View */
            <div className="transition-all duration-200 ease-out">
              <div className="flex items-center gap-2 border-b border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.14)] bg-[#F1F5F2]/90 dark:bg-[#13171A]/90 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => setSubView('main')}
                  aria-label="Back to main locations"
                  className="min-h-8 min-w-8 shrink-0 inline-flex items-center justify-center rounded-lg border border-[rgba(71,95,78,0.14)] bg-[#F8F7F4] text-[#2D3430] hover:bg-[#E1ECE4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] dark:text-[#EEF3EF] dark:hover:bg-[#2A332F] transition cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="min-w-0 flex-1 flex items-center gap-2">
                  <TrainFront
                    className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]"
                    aria-hidden="true"
                  />
                  <span className="truncate text-xs font-bold text-[#2D3430] dark:text-[#EEF3EF]">
                    {railwayCategory.title}
                  </span>
                </div>
                <span className="shrink-0 rounded-full bg-[#E1ECE4] dark:bg-[#232D29] px-2 py-0.5 text-[10px] font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
                  {railwayCategory.items.length}
                </span>
              </div>

              <ul className="max-h-72 overflow-y-auto p-2 space-y-0.5">
                {railwayCategory.items.map((station) => {
                  const active = value === station;
                  return (
                    <li key={station}>
                      <button
                        type="button"
                        onClick={() => selectOption(station)}
                        className={`w-full min-w-0 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition duration-150 cursor-pointer ${
                          active
                            ? 'bg-[#46604E] font-semibold text-white dark:bg-[#4C8261]'
                            : 'text-[#2D3430] hover:bg-[#E1ECE4]/70 dark:text-[#D5DFD8] dark:hover:bg-[#222926]'
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">{station}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            /* Main Menu View */
            <div className="transition-all duration-200 ease-out">
              {/* Optional Quick Search Bar (never auto-focused on open) */}
              <div className="border-b border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.14)] p-2.5 bg-[#F1F5F2]/80 dark:bg-[#13171A]/80">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#5E6B63] dark:text-[#9BA8A0]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search stations, malls, JBS, area..."
                    className="w-full min-h-9 rounded-xl border border-[rgba(71,95,78,0.16)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.18)] dark:bg-[#222926] pl-8 pr-8 py-1.5 text-xs text-[#2D3430] dark:text-[#EEF3EF] placeholder:text-[#5E6B63]/65 dark:placeholder:text-[#8EA195] focus:border-[#46604E] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Clear location search"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#5E6B63] hover:text-[#2D3430] dark:text-[#A5B3AA] cursor-pointer"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto p-2 space-y-1.5">
                {searchQuery.trim() ? (
                  <>
                    {searchResults.length > 0 ? (
                      <ul className="space-y-1">
                        {searchResults.map((item) => {
                          const active = value === item.value;
                          return (
                            <li key={item.value}>
                              <button
                                type="button"
                                onClick={() => selectOption(item.value)}
                                className={`w-full min-w-0 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition cursor-pointer ${
                                  active
                                    ? 'bg-[#E1ECE4] font-semibold text-[#3A5442] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                                    : 'text-[#2D3430] hover:bg-[#F1F5F2] dark:text-[#EEF3EF] dark:hover:bg-[#222926]'
                                }`}
                              >
                                <span className="min-w-0 flex-1 truncate">{item.value}</span>
                                <span className="shrink-0 rounded-full bg-[#E1ECE4]/80 dark:bg-[#222926] px-2 py-0.5 text-[10px] font-medium text-[#5E6B63] dark:text-[#A5B3AA]">
                                  {item.badge}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="px-3 py-2 text-xs text-[#5E6B63] dark:text-[#A5B3AA]">
                        No preset match found.
                      </p>
                    )}

                    {searchQuery.trim().length >= 2 && (
                      <button
                        type="button"
                        onClick={handleUseSearchAsCustom}
                        className="w-full min-w-0 flex items-center gap-2 rounded-xl border border-dashed border-[#46604E]/35 bg-[#E1ECE4]/50 dark:border-[#88B899]/35 dark:bg-[#222926] px-3 py-2 text-left text-xs font-semibold text-[#3A5442] dark:text-[#A8CEB4] hover:bg-[#E1ECE4] dark:hover:bg-[#2A332F] cursor-pointer"
                      >
                        <PenLine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">
                          Use custom location: &ldquo;{sanitizeLocationText(searchQuery).trim()}&rdquo;
                        </span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {/* Direct Top-Level Options: BPHC Main Gate & RGIA Airport */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {QUICK_LOCATIONS.map((quick, idx) => {
                        const active = value === quick.value;
                        const QuickIcon = idx === 0 ? Building2 : Plane;
                        return (
                          <button
                            key={quick.value}
                            type="button"
                            onClick={() => selectOption(quick.value)}
                            className={`min-w-0 flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                              active
                                ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] dark:border-[#7EA88B] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                                : 'border-[rgba(71,95,78,0.12)] bg-[#F1F5F2]/80 text-[#2D3430] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.14)] dark:bg-[#1F2629] dark:text-[#EEF3EF] dark:hover:bg-[#222926]'
                            }`}
                          >
                            <QuickIcon
                              className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]"
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold">{quick.label}</p>
                              <p className="truncate text-[10px] text-[#5E6B63] dark:text-[#A5B3AA]">
                                {quick.subtitle}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Railway Stations Drill-Down Row */}
                    <button
                      type="button"
                      onClick={() => setSubView('railway')}
                      className={`w-full min-w-0 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition duration-200 ease-out cursor-pointer ${
                        railwayCategory.items.includes(value)
                          ? 'border-[#46604E]/40 bg-[#E1ECE4]/75 text-[#2D3430] dark:border-[#7EA88B]/40 dark:bg-[#222C27] dark:text-[#EEF3EF]'
                          : 'border-[rgba(71,95,78,0.12)] bg-[#F8F7F4] text-[#2D3430] hover:bg-[#F1F5F2] dark:border-[rgba(169,201,179,0.14)] dark:bg-[#181D20] dark:text-[#EEF3EF] dark:hover:bg-[#1F2629]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <TrainFront
                          className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold truncate">{railwayCategory.title}</p>
                          <p className="text-[10px] text-[#5E6B63] dark:text-[#A5B3AA] truncate">
                            {railwayCategory.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="rounded-full bg-[#E1ECE4] dark:bg-[#232D29] px-1.5 py-0.5 text-[10px] font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
                          {railwayCategory.items.length}
                        </span>
                        <ChevronRight
                          className="h-3.5 w-3.5 text-[#5E6B63] dark:text-[#A5B3AA]"
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {/* Other Location Categories (Malls, Transit Hubs, Famous Places) */}
                    <div className="space-y-1">
                      {otherCategories.map((category) => {
                        const CatIcon = getCategoryIcon(category.id);
                        const expanded = openInlineCatId === category.id;
                        const containsSelected = category.items.includes(value);

                        return (
                          <div
                            key={category.id}
                            className="rounded-xl border border-[rgba(71,95,78,0.12)] dark:border-[rgba(169,201,179,0.14)] overflow-hidden"
                          >
                            <button
                              type="button"
                              aria-expanded={expanded}
                              onClick={() =>
                                setOpenInlineCatId((prev) =>
                                  prev === category.id ? null : category.id
                                )
                              }
                              className={`w-full min-w-0 flex items-center justify-between gap-2 px-3 py-2 text-left transition cursor-pointer ${
                                expanded || containsSelected
                                  ? 'bg-[#E1ECE4]/75 text-[#2D3430] dark:bg-[#222C27] dark:text-[#EEF3EF]'
                                  : 'bg-[#F8F7F4] text-[#2D3430] hover:bg-[#F1F5F2] dark:bg-[#181D20] dark:text-[#EEF3EF] dark:hover:bg-[#1F2629]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <CatIcon
                                  className="h-4 w-4 shrink-0 text-[#46604E] dark:text-[#88B899]"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-semibold truncate">{category.title}</p>
                                  <p className="text-[10px] text-[#5E6B63] dark:text-[#A5B3AA] truncate">
                                    {category.subtitle}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="rounded-full bg-[#E1ECE4] dark:bg-[#232D29] px-1.5 py-0.5 text-[10px] font-semibold text-[#3A5442] dark:text-[#A8CEB4]">
                                  {category.items.length}
                                </span>
                                <ChevronRight
                                  className={`h-3.5 w-3.5 text-[#5E6B63] dark:text-[#A5B3AA] transition-transform duration-200 ${
                                    expanded ? 'rotate-90' : ''
                                  }`}
                                  aria-hidden="true"
                                />
                              </div>
                            </button>

                            {expanded && (
                              <ul className="max-h-44 overflow-y-auto border-t border-[rgba(71,95,78,0.1)] dark:border-[rgba(169,201,179,0.12)] bg-[#F1F5F2]/60 dark:bg-[#13171A]/75 p-1.5 space-y-0.5">
                                {category.items.map((item) => {
                                  const active = value === item;
                                  return (
                                    <li key={item}>
                                      <button
                                        type="button"
                                        onClick={() => selectOption(item)}
                                        className={`w-full min-w-0 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                                          active
                                            ? 'bg-[#46604E] font-semibold text-white dark:bg-[#4C8261]'
                                            : 'text-[#2D3430] hover:bg-[#E1ECE4]/70 dark:text-[#D5DFD8] dark:hover:bg-[#222926]'
                                        }`}
                                      >
                                        <span className="min-w-0 flex-1 truncate">{item}</span>
                                        {active && (
                                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                        )}
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Custom Location Option */}
                    <button
                      type="button"
                      onClick={() => selectOption(CUSTOM_LOCATION_OPTION)}
                      className={`w-full min-w-0 flex items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                        isCustom
                          ? 'border-[#46604E] bg-[#E1ECE4] text-[#3A5442] dark:border-[#7EA88B] dark:bg-[#232D29] dark:text-[#A8CEB4]'
                          : 'border-[rgba(71,95,78,0.25)] bg-[#F1F5F2]/50 text-[#3A5442] hover:bg-[#E1ECE4]/60 dark:border-[rgba(169,201,179,0.22)] dark:bg-[#1F2629]/70 dark:text-[#88B899] dark:hover:bg-[#222926]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <PenLine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">Custom Location...</span>
                      </span>
                      {isCustom && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {isCustom && (
        <div className="pt-1 space-y-1">
          <label
            htmlFor={customInputId}
            className="block text-xs font-medium text-[#5E6B63] dark:text-[#A5B3AA]"
          >
            Custom {label.toLowerCase()} (2–60 chars)
          </label>
          <input
            ref={customInputRef}
            id={customInputId}
            name={customInputId}
            type="text"
            required={required}
            minLength={2}
            maxLength={60}
            value={customValue}
            onChange={(e) => onCustomChange(sanitizeLocationText(e.target.value))}
            placeholder="e.g., Tarnaka Metro Station"
            className="field-input w-full min-h-12 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[rgba(169,201,179,0.2)] dark:bg-[#222926] px-3.5 py-2.5 text-[#2D3430] dark:text-[#EEF3EF] placeholder:text-[#5E6B63]/65 dark:placeholder:text-[#9BA8A0] shadow-2xs transition focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:focus:border-[#6BA380]"
          />
          <p className="field-error items-center gap-1 text-xs text-[#B8544E] dark:text-[#E08983]">
            Enter 2 to 60 characters for the custom location.
          </p>
        </div>
      )}
    </div>
  );
}
