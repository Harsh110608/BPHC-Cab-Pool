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
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
        {required && (
          <span className="text-red-600 ml-0.5" aria-hidden="true">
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
        className={`w-full min-h-12 rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 shadow-2xs transition focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20 ${
          value === '' ? 'text-slate-400' : 'text-slate-900 font-medium'
        }`}
      >
        <option value="" disabled={!allowAny} className="text-slate-400">
          {placeholder ?? defaultPlaceholder}
        </option>
        {PRESET_LOCATIONS.map((loc) => (
          <option key={loc} value={loc} className="text-slate-900">
            {loc}
          </option>
        ))}
        <option value={CUSTOM_LOCATION_OPTION} className="text-slate-900">
          Custom Location...
        </option>
      </select>

      {isCustom && (
        <div className="pt-1 space-y-1">
          <label htmlFor={customInputId} className="block text-xs font-medium text-slate-600">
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
            className="field-input w-full min-h-12 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 shadow-2xs transition focus:border-teal-700 focus:ring-2 focus:ring-teal-500/20"
          />
          <p className="field-error items-center gap-1 text-xs text-red-700">
            Enter 2 to 60 characters for the custom location.
          </p>
        </div>
      )}
    </div>
  );
}
