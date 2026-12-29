import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef } from 'react';
import { useT } from '../app/i18n';
import { Icon, type IconName } from './icons';

export function IconButton({
  icon,
  label,
  showLabel = false,
  ...rest
}: { icon: IconName; label: string; showLabel?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="icon-button" title={label} aria-label={label} {...rest}>
      <Icon name={icon} />
      {showLabel && <span className="wide-only">{label}</span>}
    </button>
  );
}

interface Choice<T> {
  readonly value: T;
  readonly label: ReactNode;
  readonly hint?: string;
}

/** A radio group drawn as one row of segments. */
export function Choices<T extends string | number>({
  legend,
  value,
  choices,
  onChange,
}: {
  legend: string;
  value: T;
  choices: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      <div className="segments">
        {choices.map((choice) => (
          <label key={choice.value}>
            <input
              type="radio"
              name={name}
              checked={choice.value === value}
              onChange={() => onChange(choice.value)}
            />
            <span className="segment">
              <span>{choice.label}</span>
              {choice.hint && <small>{choice.hint}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="switch">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** A native modal: focus stays inside and Escape closes it. */
export function Dialog({
  open,
  title,
  className = '',
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={heading}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {open && (
        <div className="dialog-body">
          <h2 id={heading}>{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

export interface Question {
  readonly title: string;
  readonly text: string;
  readonly action: string;
  readonly run: () => void;
  /** Nothing is lost by saying yes. */
  readonly harmless?: boolean;
}

export function Confirm({ question, onClose }: { question: Question | null; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog open={question !== null} title={question?.title ?? ''} onClose={onClose}>
      <p>{question?.text}</p>
      <div className="row end">
        <button type="button" className="button" onClick={onClose}>
          {t('game.cancel')}
        </button>
        <button
          type="button"
          className={question?.harmless ? 'button primary' : 'button danger'}
          onClick={() => {
            onClose();
            question?.run();
          }}
        >
          {question?.action}
        </button>
      </div>
    </Dialog>
  );
}
