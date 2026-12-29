import type { ReactNode } from 'react';
import { useI18n } from '../app/i18n';
import { href } from '../app/router';
import { updateSettings } from '../app/settings';
import { Icon, Mark } from './icons';

export function Header({ back }: { back?: string | undefined }) {
  const { t, locale } = useI18n();
  return (
    <header className="header">
      {back && (
        <a className="icon-button" href={back} aria-label={t('nav.back')} title={t('nav.back')}>
          <Icon name="back" />
        </a>
      )}
      <a className="brand" href={href.home} aria-label={t('nav.home')}>
        <Mark />
        <span>ZeroLuck</span>
      </a>
      <nav aria-label={t('nav.main')}>
        <a className="nav-link" href={href.games} aria-label={t('nav.games')}>
          <Icon name="games" />
          <span>{t('nav.games')}</span>
        </a>
        <a className="nav-link" href={href.settings} aria-label={t('nav.settings')}>
          <Icon name="settings" />
          <span>{t('nav.settings')}</span>
        </a>
        <button
          type="button"
          className="nav-link"
          lang={locale === 'en' ? 'ru' : 'en'}
          aria-label={t('nav.language')}
          onClick={() => updateSettings({ locale: locale === 'en' ? 'ru' : 'en' })}
        >
          <b>{locale === 'en' ? 'RU' : 'EN'}</b>
        </button>
        <a
          className="nav-link"
          href="https://github.com/Nemu-x/ZeroLuck"
          aria-label={t('nav.source')}
          title={t('nav.source')}
        >
          <Icon name="github" />
        </a>
      </nav>
    </header>
  );
}

export function Page({
  back,
  className = '',
  children,
}: {
  back?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="page">
      <Header back={back} />
      <main id="content" tabIndex={-1} className={className}>
        {children}
      </main>
    </div>
  );
}

export function Message({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="message">
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      <div className="row">{children}</div>
    </div>
  );
}
