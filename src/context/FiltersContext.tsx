import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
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

export interface PostRideSearchDraft {
  originSelect: string;
  originCustom: string;
  destinationSelect: string;
  destinationCustom: string;
  date: string;
  targetTime: string;
  timeWindow: TimeWindowOption;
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
  emptySearchDraft: PostRideSearchDraft | null;
  setEmptySearchDraft: React.Dispatch<React.SetStateAction<PostRideSearchDraft | null>>;
  clearEmptySearchDraft: () => void;
}

const FiltersContext = createContext<FiltersContextValue | null>(null);

export function FiltersProvider({ children }: { children: ReactNode }) {
  // Always start fresh on every app load/reopen; keep only in-memory across tab switches
  const [filters, setFilters] = useState<RideFiltersState>(() => {
    clearStoredFilters();
    return EMPTY_RIDE_FILTERS;
  });
  const [emptySearchDraft, setEmptySearchDraft] = useState<PostRideSearchDraft | null>(null);

  const clearEmptySearchDraft = useCallback(() => {
    setEmptySearchDraft(null);
  }, []);

  const clearFilters = useCallback(() => {
    clearStoredFilters();
    setFilters(EMPTY_RIDE_FILTERS);
    setEmptySearchDraft(null);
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
        emptySearchDraft,
        setEmptySearchDraft,
        clearEmptySearchDraft,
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
