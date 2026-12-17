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
      <label htmlFor={id} className="block text-sm font-medium text-slate-200">
        {label}
        {required && (
          <span className="text-rose-400 ml-0.5" aria-hidden="true">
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
        className={`w-full min-h-12 rounded-xl border border-white/15 bg-slate-950/75 px-3.5 py-2.5 shadow-inner transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25 ${
          value === '' ? 'text-slate-400' : 'text-white font-medium'
        }`}
      >
        <option value="" disabled={!allowAny} className="bg-slate-900 text-slate-400">
          {placeholder ?? defaultPlaceholder}
        </option>
        {PRESET_LOCATIONS.map((loc) => (
          <option key={loc} value={loc} className="bg-slate-900 text-white">
            {loc}
          </option>
        ))}
        <option value={CUSTOM_LOCATION_OPTION} className="bg-slate-900 text-cyan-300">
          Custom Location...
        </option>
      </select>

      {isCustom && (
        <div className="pt-1 space-y-1">
          <label htmlFor={customInputId} className="block text-xs font-medium text-slate-400">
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
            className="field-input w-full min-h-12 rounded-xl border border-white/15 bg-slate-950/75 px-3.5 py-2.5 text-white placeholder:text-slate-500 shadow-inner transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25"
          />
          <p className="field-error items-center gap-1 text-xs text-rose-300">
            Enter 2 to 60 characters for the custom location.
          </p>
        </div>
      )}
    </div>
  );
}
