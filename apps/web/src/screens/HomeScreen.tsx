import { useI18n } from '../app/i18n';
import { gameName, opponentLabel } from '../app/labels';
import { href } from '../app/router';
import { isWatched, useLibrary, useRooms } from '../app/services';
import { GAMES } from '../games';
import { GameArt } from '../ui/GameArt';
import { GameThumb } from '../ui/GameThumb';
import { Icon } from '../ui/icons';
import { JoinByLink } from '../ui/JoinByLink';
import { Page } from '../ui/Page';

/** The game played last, on this device or online, if it is not over. Not one that was only watched. */
function Resume() {
  const { t, locale } = useI18n();
  const saved = useLibrary()?.games.find((g) => !g.result && !isWatched(g.seats));
  const room = useRooms().find((r) => r.game && !r.game.result);
  const online = room?.game && room.updatedAt > (saved?.updatedAt ?? 0) ? room.game : null;
  const last = online ?? saved;
  if (!last) return null;
  return (
    <a className="resume" href={online && room ? href.room(last.game, room) : href.game(last.game, last.id)}>
      <GameThumb record={last} />
      <span>
        <strong>{t('home.continue')}</strong>
        <small>
          {gameName(last.game, locale)} · {opponentLabel(t, last)}
        </small>
      </span>
      <Icon name="arrow" />
    </a>
  );
}

export function HomeScreen() {
  const { t, locale } = useI18n();
  return (
    <Page className="home">
      <h1 className="slogan">
        {t('app.slogan')
          .split(/(?<=\.) /)
          .map((line) => (
            <span key={line}>{line} </span>
          ))}
      </h1>
      <div className="home-ways">
        <Resume />
        <JoinByLink />
      </div>
      <ul className="library" aria-label={t('home.games')}>
        {GAMES.map(({ id, name, tagline }) => (
          <li key={id}>
            <GameArt id={id} />
            <h2>{name[locale]}</h2>
            <p>{tagline[locale]}</p>
            <div className="row">
              {/* Its hit area covers the whole tile. */}
              <a
                className="button"
                href={href.setup(id)}
                aria-label={t('home.play.name', { game: name[locale] })}
              >
                {t('home.play')}
              </a>
              <a className="text-link" href={href.learn(id, 1)} aria-label={t('home.learn.name', { game: name[locale] })}>
                {t('home.learn.short')}
              </a>
            </div>
          </li>
        ))}
      </ul>
      <footer className="home-foot">
        <p>{t('home.about')}</p>
      </footer>
    </Page>
  );
}
