import { createTranslate, type MessageKey } from '@zeroluck/localization';
import { Component, lazy, type ReactNode, Suspense, use, useEffect, useMemo, useRef } from 'react';
import { GameScreen } from '../screens/GameScreen';
import { GamesScreen } from '../screens/GamesScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LearnScreen } from '../screens/LearnScreen';
import { RulesScreen } from '../screens/RulesScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { SetupScreen } from '../screens/SetupScreen';
import { Message, Page } from '../ui/Page';
import { I18nContext, useT } from './i18n';
import { href, parseRoute, type Route, useHash } from './router';
import { engineReady } from './services';
import { localeOf, useReducedMotion, useSettings } from './settings';

// Everything about online play loads only when a room is opened.
const RoomScreen = lazy(() => import('../screens/RoomScreen'));

const TITLES: Readonly<Record<Route['name'], MessageKey>> = {
  home: 'app.slogan',
  setup: 'morris.name',
  game: 'morris.name',
  room: 'morris.name',
  rules: 'rules.title',
  learn: 'learn.title',
  games: 'games.title',
  settings: 'settings.title',
  missing: 'app.notFound',
};

function WithEngine({ children }: { children: ReactNode }) {
  use(engineReady());
  return children;
}

function Screen({ route }: { route: Route }) {
  const t = useT();
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'setup':
      return <SetupScreen />;
    case 'rules':
      return <RulesScreen />;
    case 'games':
      return <GamesScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'game':
      return (
        <WithEngine>
          <GameScreen key={route.id} id={route.id} />
        </WithEngine>
      );
    case 'room':
      if (!route.invite) {
        return (
          <Page back={href.home}>
            <Message title={t('room.badLink')} text={t('room.badLink.text')} />
          </Page>
        );
      }
      return (
        <WithEngine>
          <RoomScreen key={route.invite.roomId} invite={route.invite} />
        </WithEngine>
      );
    case 'learn':
      return (
        <WithEngine>
          <LearnScreen key={route.lesson} number={route.lesson} />
        </WithEngine>
      );
    case 'missing':
      return (
        <Page back={href.home}>
          <Message title={t('app.notFound')} />
        </Page>
      );
  }
}

function EngineFailed() {
  const t = useT();
  return (
    <Page back={href.home}>
      <Message title={t('app.failed')} text={t('app.failed.text')}>
        <button type="button" className="button primary" onClick={() => location.reload()}>
          {t('app.reload')}
        </button>
      </Message>
    </Page>
  );
}

class Guard extends Component<{ children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <EngineFailed /> : this.props.children;
  }
}

export function App() {
  const settings = useSettings();
  const locale = localeOf(settings);
  const reduced = useReducedMotion();
  const hash = useHash();
  const route = useMemo(() => parseRoute(hash), [hash]);
  const i18n = useMemo(() => ({ locale, t: createTranslate(locale) }), [locale]);
  const { t } = i18n;
  const title = t(TITLES[route.name]);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = locale;
    html.dataset['theme'] = settings.theme;
    html.dataset['motion'] = reduced ? 'reduced' : 'full';
    const background = getComputedStyle(document.body).backgroundColor;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  }, [locale, settings.theme, reduced]);

  useEffect(() => {
    document.title = route.name === 'home' ? `ZeroLuck — ${title}` : `${title} · ZeroLuck`;
  }, [route.name, title]);

  // A new page starts at its top, with the keyboard and screen reader there too.
  const shown = useRef(hash);
  useEffect(() => {
    if (shown.current === hash) return;
    shown.current = hash;
    scrollTo(0, 0);
    document.getElementById('content')?.focus({ preventScroll: true });
  }, [hash]);

  return (
    <I18nContext value={i18n}>
      <a
        className="skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('content')?.focus();
        }}
      >
        {t('app.skip')}
      </a>
      <Guard key={hash}>
        <Suspense fallback={<p className="loading">{t('app.loading')}</p>}>
          <Screen route={route} />
        </Suspense>
      </Guard>
    </I18nContext>
  );
}
