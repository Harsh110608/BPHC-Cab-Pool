import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  FILTERS_STORAGE_KEY,
  type SortModeOption,
  type TimeWindowOption,
} from '../lib/constants';

export interface RideFiltersState {
  originSelect: string;
  originCustom: string;
  destinationSelect: string;
  destinationCustom: string;
  date: string;
  targetTime: string;
  timeWindow: TimeWindowOption;
  genderPref: string;
  sortMode: SortModeOption;
}

export const EMPTY_RIDE_FILTERS: RideFiltersState = {
  originSelect: '',
  originCustom: '',
  destinationSelect: '',
  destinationCustom: '',
  date: '',
  targetTime: '',
  timeWindow: '1',
  genderPref: 'All',
  sortMode: 'same_year',
};

function loadStoredFilters(): RideFiltersState {
  try {
    const raw = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return EMPTY_RIDE_FILTERS;
    const parsed = JSON.parse(raw) as Partial<RideFiltersState>;
    return {
      originSelect: typeof parsed.originSelect === 'string' ? parsed.originSelect : '',
      originCustom: typeof parsed.originCustom === 'string' ? parsed.originCustom : '',
      destinationSelect: typeof parsed.destinationSelect === 'string' ? parsed.destinationSelect : '',
      destinationCustom: typeof parsed.destinationCustom === 'string' ? parsed.destinationCustom : '',
      date: typeof parsed.date === 'string' ? parsed.date : '',
      targetTime: typeof parsed.targetTime === 'string' ? parsed.targetTime : '',
      timeWindow:
        parsed.timeWindow === '1' || parsed.timeWindow === '2' || parsed.timeWindow === 'day'
          ? parsed.timeWindow
          : '1',
      genderPref:
        parsed.genderPref === 'Female Only' || parsed.genderPref === 'Male Only'
          ? parsed.genderPref
          : 'All',
      sortMode: parsed.sortMode === 'soonest' ? 'soonest' : 'same_year',
    };
  } catch {
    return EMPTY_RIDE_FILTERS;
  }
}

export function clearStoredFilters(): void {
  try {
    localStorage.removeItem(FILTERS_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

interface FiltersContextValue {
  filters: RideFiltersState;
  setFilters: React.Dispatch<React.SetStateAction<RideFiltersState>>;
  clearFilters: () => void;
  hasAnyActiveFilter: boolean;
}

const FiltersContext = createContext<FiltersContextValue | null>(null);

export function FiltersProvider({ children }: { children: ReactNode }) {
  const [filters, setFilters] = useState<RideFiltersState>(() => loadStoredFilters());

  useEffect(() => {
    try {
      localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
    } catch {
      // Ignore storage quota errors
    }
  }, [filters]);

  const clearFilters = useCallback(() => {
    clearStoredFilters();
    setFilters(EMPTY_RIDE_FILTERS);
  }, []);

  const hasAnyActiveFilter =
    Boolean(filters.originSelect) ||
    Boolean(filters.destinationSelect) ||
    Boolean(filters.date) ||
    Boolean(filters.targetTime) ||
    filters.genderPref !== 'All';

  return (
    <FiltersContext.Provider
      value={{
        filters,
        setFilters,
        clearFilters,
        hasAnyActiveFilter,
      }}
    >
      {children}
    </FiltersContext.Provider>
  );
}

export function useRideFilters(): FiltersContextValue {
  const ctx = useContext(FiltersContext);
  if (!ctx) {
    throw new Error('useRideFilters must be used inside FiltersProvider.');
  }
  return ctx;
}
