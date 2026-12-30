import {
  MAX_INCREMENT,
  MAX_INITIAL,
  MIN_INITIAL,
  parseControl,
  PRESETS,
  type TimeControl,
} from '@zeroluck/clock';
import { useId } from 'react';
import { useT } from '../app/i18n';
import { controlLabel } from '../app/labels';

const indexOf = (control: TimeControl | null) =>
  PRESETS.findIndex((p) => p.initial === control?.initial && p.increment === control.increment);

/** A whole number. Out of its limits, the browser refuses to send the form and says why. */
export function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number | null;
  min: number;
  max: number;
  onChange: (value: number | null) => void;
}) {
  return (
    <label className="number-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        required
        step={1}
        min={min}
        max={max}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    </label>
  );
}

/** What is chosen in a form. Numbers can be missing while somebody is typing. */
export interface TimeChoice {
  /** An index in `PRESETS`, or what else there is. */
  readonly kind: number | 'none' | 'custom';
  readonly minutes: number | null;
  readonly seconds: number | null;
}

export function choiceOf(control: TimeControl | null): TimeChoice {
  const preset = indexOf(control);
  const { initial, increment } = control ?? { initial: 1200, increment: 5 };
  return {
    kind: control === null ? 'none' : preset < 0 ? 'custom' : preset,
    minutes: Math.floor(initial / 60),
    seconds: increment,
  };
}

export function controlOf({ kind, minutes, seconds }: TimeChoice): TimeControl | null {
  if (kind === 'none') return null;
  if (kind === 'custom') return parseControl({ initial: (minutes ?? 0) * 60, increment: seconds });
  return PRESETS[kind] ?? null;
}

/** One line for everybody who does not want a clock. */
export function TimePicker({ value, onChange }: { value: TimeChoice; onChange: (value: TimeChoice) => void }) {
  const t = useT();
  const id = useId();
  const { kind, minutes, seconds } = value;
  return (
    <div className="field">
      <label htmlFor={id}>{t('setup.time')}</label>
      <select
        id={id}
        value={kind}
        onChange={({ target }) => {
          const chosen = target.value;
          onChange({ ...value, kind: chosen === 'none' || chosen === 'custom' ? chosen : Number(chosen) });
        }}
      >
        <option value="none">{t('setup.time.none')}</option>
        {PRESETS.map((control, i) => (
          <option key={controlLabel(control)} value={i}>
            {t(control.increment ? 'setup.time.both' : 'setup.time.minutes', {
              minutes: control.initial / 60,
              seconds: control.increment,
            })}
          </option>
        ))}
        <option value="custom">{t('setup.time.custom')}</option>
      </select>
      {kind === 'custom' && (
        <div className="numbers">
          <NumberField
            label={t('setup.time.initial')}
            value={minutes}
            min={MIN_INITIAL / 60}
            max={MAX_INITIAL / 60}
            onChange={(next) => onChange({ ...value, minutes: next })}
          />
          <NumberField
            label={t('setup.time.increment')}
            value={seconds}
            min={0}
            max={MAX_INCREMENT}
            onChange={(next) => onChange({ ...value, seconds: next })}
          />
        </div>
      )}
      {kind !== 'none' && <p className="fine">{t('setup.time.hint')}</p>}
    </div>
  );
}
