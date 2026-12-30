import { useRef, useState } from 'react';
import { useT } from '../app/i18n';
import { openInvite } from '../app/join';
import { Dialog } from './controls';
import { Icon } from './icons';

/** The way from a link in a chat into the installed app, which most phones do not offer themselves. */
export function JoinByLink() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="resume join" onClick={() => setOpen(true)}>
        <span className="badge">
          <Icon name="link" />
        </span>
        <span>
          <strong>{t('join.title')}</strong>
          <small>{t('join.hint')}</small>
        </span>
        <Icon name="arrow" />
      </button>
      <Dialog open={open} title={t('join.title')} onClose={() => setOpen(false)}>
        <PasteLink />
      </Dialog>
    </>
  );
}

function PasteLink() {
  const t = useT();
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const enter = (from: string) => {
    if (openInvite(from)) return;
    setProblem(t(/#\/[a-z-]+\/room/.test(from) ? 'room.badLink.text' : 'join.none'));
  };
  const paste = async () => {
    setProblem(null);
    let copied: string;
    try {
      copied = await navigator.clipboard.readText();
    } catch {
      // Refused or not possible here: the field takes it by hand.
      field.current?.focus();
      return;
    }
    enter(copied);
  };

  return (
    <form
      className="paste"
      onSubmit={(e) => {
        e.preventDefault();
        enter(text);
      }}
    >
      <p>{t('join.text')}</p>
      {typeof navigator.clipboard?.readText === 'function' && (
        <button type="button" className="button primary large" onClick={() => void paste()}>
          {t('join.paste')}
        </button>
      )}
      <label>
        <span>{t('join.field')}</span>
        <input
          ref={field}
          className="link-field"
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="https://"
          value={text}
          onChange={({ target }) => {
            setText(target.value);
            setProblem(null);
            // Pasted whole: nothing is left to press.
            openInvite(target.value);
          }}
        />
      </label>
      <p role="alert" className="notice">
        {problem}
      </p>
      {text !== '' && (
        <button type="submit" className="button">
          {t('room.join.action')}
        </button>
      )}
    </form>
  );
}
