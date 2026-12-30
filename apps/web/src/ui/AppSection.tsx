import { type ReactNode, useState } from 'react';
import { useI18n } from '../app/i18n';
import { downloadAll, repair, useAppFiles } from '../pwa/app';
import { install, useInstall } from '../pwa/install';
import { UpdateButton } from './UpdateNotice';

/** Commit and date, written into the page by the build. */
const version = () => document.querySelector<HTMLMetaElement>('meta[name="version"]')?.content.split(' ') ?? [];

function Offline() {
  const { t, locale } = useI18n();
  const { missing, downloading, failed, update } = useAppFiles();
  const [stranded, setStranded] = useState(false);
  if (missing === null && !downloading) return <p>{t('offline.none')}</p>;
  const size = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
    Math.max((missing ?? 0) / 1_000_000, 0.1),
  );
  let text: ReactNode = t('offline.complete');
  if (downloading) text = t('offline.downloading');
  else if (failed) text = t('offline.failed');
  else if (missing) text = t('offline.partly', { size });
  return (
    <>
      <p role="status">{text}</p>
      {update && <p>{t('offline.update')}</p>}
      {stranded && <p role="alert">{t('offline.repair.failed')}</p>}
      <div className="row">
        {update && <UpdateButton />}
        {missing !== 0 && !downloading && (
          <button type="button" className="button" onClick={() => void downloadAll()}>
            {t('offline.download')}
          </button>
        )}
        <button
          type="button"
          className="button"
          onClick={() => {
            setStranded(false);
            void repair().then((done) => setStranded(!done));
          }}
        >
          {t('offline.repair')}
        </button>
      </div>
    </>
  );
}

function Install() {
  const { t } = useI18n();
  const way = useInstall();
  if (!way) return null;
  return (
    <section aria-labelledby="settings-install">
      <h2 id="settings-install">{t('install.title')}</h2>
      <p>{t(way === 'ios' ? 'install.ios' : 'install.text')}</p>
      {way === 'button' && (
        <div className="row">
          <button type="button" className="button" onClick={install}>
            {t('install.action')}
          </button>
        </div>
      )}
    </section>
  );
}

/** The site as an app: offline use, installation, version and licences. */
export function AppSection() {
  const { t, locale } = useI18n();
  const [commit, date] = version();
  return (
    <>
      <section aria-labelledby="settings-offline">
        <h2 id="settings-offline">{t('offline.title')}</h2>
        <Offline />
      </section>
      <Install />
      <section aria-labelledby="settings-about">
        <h2 id="settings-about">{t('about.title')}</h2>
        {commit && date && (
          <p>
            {t('about.version')}{' '}
            <a href={`https://github.com/Nemu-x/ZeroLuck/commit/${commit}`}>{commit}</a>,{' '}
            <time dateTime={date}>
              {new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))}
            </time>
          </p>
        )}
        <p>
          <a className="text-link" href="./licences.html" hrefLang="en">
            {t('about.licences')}
          </a>
        </p>
      </section>
    </>
  );
}
