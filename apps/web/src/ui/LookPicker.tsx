import { FIELD_STYLES, type FieldStyle, MEN_STYLES, type MenStyle, WORLD_STYLES } from '@zeroluck/engine';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { useT } from '../app/i18n';
import { updateSettings, useSettings } from '../app/settings';
import { PieceShape } from '../games/morris/Board';

/** A corner of a board with one man of each side, coloured by the attributes around it. */
function Sample() {
  const id = useId();
  return (
    <svg viewBox="0 0 200 124" aria-hidden="true">
      <linearGradient id={id} x1="0" y1="0" x2="0.6" y2="1">
        <stop offset="0" className="slab-light" />
        <stop offset="1" className="slab-dark" />
      </linearGradient>
      <rect width="200" height="124" fill={`url(#${id})`} />
      <path className="inlay" d="M0 62H200M56 0V124M144 0V124" />
      <g transform="translate(56 60)">
        <PieceShape side={0} />
      </g>
      <g transform="translate(144 60)">
        <PieceShape side={1} />
      </g>
    </svg>
  );
}

function Samples<T extends string>(props: {
  readonly legend: string;
  readonly styles: readonly T[];
  /** Null if none of them is in use. */
  readonly value: T | null;
  readonly nameOf: (style: T) => string;
  readonly sampleOf: (style: T) => ReactNode;
  readonly onChange: (style: T) => void;
}) {
  const name = useId();
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In the narrow row at the table the current choice may lie outside. A dialog has no size before it opens.
    const frame = requestAnimationFrame(() => {
      const chosen = row.current?.querySelector('input:checked')?.parentElement;
      if (row.current && chosen) row.current.scrollLeft = chosen.offsetLeft - (row.current.clientWidth - chosen.offsetWidth) / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <fieldset className="choices">
      <legend>{props.legend}</legend>
      <div className="samples" ref={row}>
        {props.styles.map((style) => (
          <label key={style}>
            <input
              type="radio"
              name={name}
              checked={style === props.value}
              onChange={() => props.onChange(style)}
              // A dialog starts at the first current choice, not at one that is not chosen. React drops the attribute.
              ref={(input) => {
                input?.toggleAttribute('autofocus', style === props.value);
              }}
            />
            <span className="sample">
              {props.sampleOf(style)}
              {props.nameOf(style)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Fields and men that belong together. */
const SETS = ['classic', ...WORLD_STYLES] as const;

/** What fields and men are made of. Boards on the page change at once. */
export function LookPicker() {
  const t = useT();
  const { field, men } = useSettings();
  return (
    <div className="look-picker">
      <Samples
        legend={t('look.set')}
        styles={SETS}
        value={SETS.find((set) => set === field && set === men) ?? null}
        nameOf={(set) => t(`look.field.${set}`)}
        sampleOf={(set) => (
          <span data-field={set} data-men={set}>
            <Sample />
          </span>
        )}
        onChange={(set) => updateSettings({ field: set, men: set })}
      />
      <Samples<FieldStyle>
        legend={t('look.field')}
        styles={FIELD_STYLES}
        value={field}
        nameOf={(style) => t(`look.field.${style}`)}
        sampleOf={(style) => (
          <span data-field={style} data-men={men}>
            <Sample />
          </span>
        )}
        onChange={(style) => updateSettings({ field: style })}
      />
      <Samples<MenStyle>
        legend={t('look.men')}
        styles={MEN_STYLES}
        value={men}
        nameOf={(style) => t(`look.men.${style}`)}
        sampleOf={(style) => (
          <span data-field={field} data-men={style}>
            <Sample />
          </span>
        )}
        onChange={(style) => updateSettings({ men: style })}
      />
    </div>
  );
}
