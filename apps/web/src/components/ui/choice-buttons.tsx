import '../../styles/choice-buttons.css';
import { useId } from 'react';

export function ChoiceButtons({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: Record<string, string> | [string, string][];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <div className="choice-buttons" role="radiogroup" aria-label={label}>
      <span>{label}</span>
      <div>
        {(Array.isArray(options) ? options : Object.entries(options)).map(([key, title]) => (
          <label key={key}>
            <input
              type="radio"
              name={name}
              value={key}
              checked={value === key}
              disabled={disabled}
              onChange={() => onChange(key)}
            />
            <span>{title}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function PlaybackRateButtons({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  onChange: (rate: string) => void;
}) {
  return (
    <ChoiceButtons
      label="Tốc độ phát"
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={['0.8', '1', '1.2'].map((rate): [string, string] => [rate, rate + '×'])}
    />
  );
}
