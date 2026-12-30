import { useState } from 'react';
import { useT } from '../app/i18n';
import { applyUpdate, postponeUpdate, useAppFiles } from '../pwa/app';

/** The button that starts the new version, and why it may not. */
export function UpdateButton() {
  const t = useT();
  const { busy } = useAppFiles();
  const [working, setWorking] = useState(false);
  return (
    <>
      {busy && <p>{t('offline.update.busy')}</p>}
      <button
        type="button"
        className="button primary"
        // Not `disabled`, which would drop the focus.
        aria-disabled={working}
        onClick={() => {
          if (working) return;
          setWorking(true);
          void applyUpdate().finally(() => setWorking(false));
        }}
      >
        {t('offline.update.action')}
      </button>
    </>
  );
}

/** Never covers anything and never shows during a game, see `App`. */
export function UpdateNotice({ quiet }: { quiet: boolean }) {
  const t = useT();
  const { update, later } = useAppFiles();
  if (quiet) return null;
  const show = update && !later;
  return (
    <div role="status" className={show ? 'update' : undefined}>
      {show && (
        <>
          <p>{t('offline.update')}</p>
          <UpdateButton />
          <button type="button" className="button quiet" onClick={postponeUpdate}>
            {t('offline.update.later')}
          </button>
        </>
      )}
    </div>
  );
}
