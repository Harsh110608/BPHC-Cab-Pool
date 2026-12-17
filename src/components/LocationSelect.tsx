import { CUSTOM_LOCATION_OPTION, PRESET_LOCATIONS } from '../lib/constants';

interface LocationSelectProps {
  id: string;
  label: string;
  value: string;
  customValue: string;
  allowAny?: boolean;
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

export function LocationSelect({
  id,
  label,
  value,
  customValue,
  allowAny = false,
  placeholder,
  required = false,
  onSelectChange,
  onCustomChange,
}: LocationSelectProps) {
  const isCustom = value === CUSTOM_LOCATION_OPTION;
  const customInputId = `${id}-custom`;
  const defaultPlaceholder = allowAny ? `Any ${label.toLowerCase()}` : `Select ${label.toLowerCase()}`;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
        {required && (
          <span className="text-red-600 dark:text-rose-400 ml-0.5" aria-hidden="true">
            *
          </span>
        )}
      </label>

      <select
        id={id}
        name={id}
        value={value}
        required={required}
        onChange={(e) => onSelectChange(e.target.value)}
        className={`w-full min-h-12 rounded-xl border border-slate-300/90 bg-white dark:border-slate-700 dark:bg-slate-950 px-3.5 py-2.5 shadow-2xs transition focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:focus:border-teal-400 ${
          value === '' ? 'text-slate-400 dark:text-slate-500' : 'text-slate-900 dark:text-slate-100 font-medium'
        }`}
      >
        <option value="" disabled={!allowAny} className="text-slate-400 dark:bg-slate-900">
          {placeholder ?? defaultPlaceholder}
        </option>
        {PRESET_LOCATIONS.map((loc) => (
          <option key={loc} value={loc} className="text-slate-900 dark:bg-slate-900 dark:text-slate-100">
            {loc}
          </option>
        ))}
        <option value={CUSTOM_LOCATION_OPTION} className="text-slate-900 dark:bg-slate-900 dark:text-teal-300">
          Custom Location...
        </option>
      </select>

      {isCustom && (
        <div className="pt-1 space-y-1">
          <label htmlFor={customInputId} className="block text-xs font-medium text-slate-600 dark:text-slate-400">
            Custom {label.toLowerCase()} (2–60 chars)
          </label>
          <input
            id={customInputId}
            name={customInputId}
            type="text"
            required={required}
            minLength={2}
            maxLength={60}
            value={customValue}
            onChange={(e) => onCustomChange(sanitizeLocationText(e.target.value))}
            placeholder="e.g., Miyapur Metro Station"
            className="field-input w-full min-h-12 rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950 px-3.5 py-2.5 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 shadow-2xs transition focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 dark:focus:border-teal-400"
          />
          <p className="field-error items-center gap-1 text-xs text-red-700 dark:text-rose-300">
            Enter 2 to 60 characters for the custom location.
          </p>
        </div>
      )}
    </div>
  );
}
