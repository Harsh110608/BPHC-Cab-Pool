import { CUSTOM_LOCATION_OPTION, PRESET_LOCATIONS } from '../lib/constants';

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
  const isCustom = value === CUSTOM_LOCATION_OPTION;
  const customInputId = `${id}-custom`;
  const defaultPlaceholder = allowAny ? `Any ${label.toLowerCase()}` : `Select ${label.toLowerCase()}`;

  return (
    <div className="space-y-1.5">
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

      <select
        id={id}
        name={id}
        value={value}
        required={required}
        onChange={(e) => onSelectChange(e.target.value)}
        className={`w-full min-h-12 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[#2B3D34] dark:bg-[#101915] px-3.5 py-2.5 shadow-2xs transition focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:focus:border-[#7EA88B] ${
          value === '' ? 'text-[#5E6B63]/75 dark:text-[#8EA195]' : 'text-[#2D3430] dark:text-[#E8EFEA] font-medium'
        }`}
      >
        <option value="" disabled={!allowAny} className="text-[#5E6B63] dark:bg-[#151F1B]">
          {placeholder ?? defaultPlaceholder}
        </option>
        {PRESET_LOCATIONS.map((loc) => (
          <option key={loc} value={loc} className="text-[#2D3430] dark:bg-[#151F1B] dark:text-[#E8EFEA]">
            {loc}
          </option>
        ))}
        <option value={CUSTOM_LOCATION_OPTION} className="text-[#3A5442] dark:bg-[#151F1B] dark:text-[#7EA88B]">
          Custom Location...
        </option>
      </select>

      {isCustom && (
        <div className="pt-1 space-y-1">
          <label htmlFor={customInputId} className="block text-xs font-medium text-[#5E6B63] dark:text-[#9EB0A4]">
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
            className="field-input w-full min-h-12 rounded-xl border border-[rgba(71,95,78,0.18)] bg-[#F8F7F4] dark:border-[#2B3D34] dark:bg-[#101915] px-3.5 py-2.5 text-[#2D3430] dark:text-[#E8EFEA] placeholder:text-[#5E6B63]/65 dark:placeholder:text-[#8EA195] shadow-2xs transition focus:border-[#46604E] focus:ring-2 focus:ring-[#46604E]/20 dark:focus:border-[#7EA88B]"
          />
          <p className="field-error items-center gap-1 text-xs text-[#B8544E] dark:text-[#E08983]">
            Enter 2 to 60 characters for the custom location.
          </p>
        </div>
      )}
    </div>
  );
}
