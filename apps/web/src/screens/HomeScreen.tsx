import { useT } from '../app/i18n';
import { opponentLabel } from '../app/labels';
import { href } from '../app/router';
import { useLibrary, useRooms } from '../app/services';
import { GameThumb } from '../ui/GameThumb';
import { HeroBoard } from '../ui/HeroBoard';
import { Icon } from '../ui/icons';
import { Page } from '../ui/Page';

export function HomeScreen() {
  const t = useT();
  const saved = useLibrary()?.games.find((g) => !g.result);
  const room = useRooms().find((r) => r.game && !r.game.result);
  const online = room?.game && room.updatedAt > (saved?.updatedAt ?? 0) ? room.game : null;
  const last = online ?? saved;
  return (
    <Page className="home">
      <h1 className="slogan">
        {t('app.slogan')
          .split(/(?<=\.) /)
          .map((line) => (
            <span key={line}>{line} </span>
          ))}
      </h1>
      <HeroBoard />
      <section className="feature" aria-labelledby="morris">
        <h2 id="morris">{t('morris.name')}</h2>
        <p>{t('morris.tagline')}</p>
        <div className="row">
          <a className="button primary large" href={href.setup}>
            {t('home.play')}
          </a>
          <a className="button large" href={href.learn(1)}>
            {t('home.learn')}
          </a>
        </div>
        {last && (
          <a className="resume" href={online && room ? href.room(room) : href.game(last.id)}>
            <GameThumb record={last} />
            <span>
              <strong>{t('home.continue')}</strong>
              <small>{opponentLabel(t, last)}</small>
            </span>
            <Icon name="arrow" />
          </a>
        )}
      </section>
      <footer className="home-foot">
        <p>
          {t('home.coming')}: {t('hnefatafl.name')}, {t('hex.name')}
        </p>
        <p>{t('home.about')}</p>
      </footer>
    </Page>
  );
}
