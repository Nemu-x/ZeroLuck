import { createTranslate, type Locale, type Translate } from '@zeroluck/localization';
import { Component, lazy, type ReactNode, Suspense, useEffect, useMemo, useRef } from 'react';
import { GameScreen } from '../screens/GameScreen';
import { GamesScreen } from '../screens/GamesScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LearnScreen } from '../screens/LearnScreen';
import { RulesScreen } from '../screens/RulesScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { SetupScreen } from '../screens/SetupScreen';
import { reloadFresh } from '../pwa/app';
import { Message, Page } from '../ui/Page';
import { UpdateNotice } from '../ui/UpdateNotice';
import { WithGame } from '../ui/WithGame';
import { I18nContext, useT } from './i18n';
import { gameName } from './labels';
import { href, parseRoute, type Route, useHash } from './router';
import { rooms } from './services';
import { localeOf, useReducedMotion, useSettings } from './settings';

// Everything about online play loads only when a room is opened.
const RoomScreen = lazy(() => import('../screens/RoomScreen'));

function titleOf(route: Route, t: Translate, locale: Locale): string {
  switch (route.name) {
    case 'home':
      return `ZeroLuck — ${t('app.slogan')}`;
    case 'games':
    case 'settings':
      return `${t(`${route.name}.title`)} · ZeroLuck`;
    case 'missing':
      return `${t('app.notFound')} · ZeroLuck`;
    case 'rules':
    case 'learn':
      return `${t(`${route.name}.title`)}: ${gameName(route.game, locale)} · ZeroLuck`;
    default:
      return `${gameName(route.game, locale)} · ZeroLuck`;
  }
}

function Screen({ route }: { route: Route }) {
  const t = useT();
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'games':
      return <GamesScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'missing':
      return (
        <Page back={href.home}>
          <Message title={t('app.notFound')} />
        </Page>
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
        // A room this device knows is played by its own game, whatever the link says.
        <WithGame id={rooms.get(route.invite.roomId)?.gameId ?? route.game}>
          <RoomScreen key={route.invite.roomId} invite={route.invite} />
        </WithGame>
      );
    default:
      return <WithGame id={route.game}>{gameScreen(route)}</WithGame>;
  }
}

/** Nothing may disturb a game, a lesson or an online match. */
export const isPlaying = ({ name }: Route): boolean => name === 'game' || name === 'learn' || name === 'room';

function gameScreen(route: Extract<Route, { name: 'setup' | 'rules' | 'game' | 'learn' }>): ReactNode {
  switch (route.name) {
    case 'setup':
      return <SetupScreen key={route.game} />;
    case 'rules':
      return <RulesScreen />;
    case 'game':
      return <GameScreen key={route.id} id={route.id} />;
    case 'learn':
      return <LearnScreen key={`${route.game}${route.lesson}`} number={route.lesson} />;
  }
}

function EngineFailed() {
  const t = useT();
  return (
    <Page back={href.home}>
      <Message title={t('app.failed')} text={t(navigator.onLine ? 'app.failed.text' : 'app.failed.offline')}>
        <button type="button" className="button primary" onClick={() => void reloadFresh()}>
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
  const title = titleOf(route, t, locale);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = locale;
    html.dataset['theme'] = settings.theme;
    html.dataset['field'] = settings.field;
    html.dataset['men'] = settings.men;
    html.dataset['motion'] = reduced ? 'reduced' : 'full';
    const background = getComputedStyle(document.body).backgroundColor;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
    document.querySelector('link[rel="manifest"]')?.setAttribute('href', `./manifest.${locale}.webmanifest`);
  }, [locale, settings.theme, settings.field, settings.men, reduced]);

  useEffect(() => {
    document.title = title;
  }, [title]);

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
      <UpdateNotice quiet={isPlaying(route) || route.name === 'setup'} />
    </I18nContext>
  );
}
