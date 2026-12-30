import { useGame } from '../app/game';
import { href } from '../app/router';
import { Page } from '../ui/Page';

export function RulesScreen() {
  const { game, name, t } = useGame();
  return (
    <Page back={href.setup(game.id)} className="rules">
      <h1>{t('rules.title')}</h1>
      <p className="lead">{name}</p>
      {game.rules.map(({ key, picture }) => (
        <section key={key} className={picture ? 'with-diagram' : ''}>
          <div>
            <h2>{t(`rules.${key}`)}</h2>
            <p>{t(`rules.${key}.text`)}</p>
          </div>
          {picture}
        </section>
      ))}
      <div className="row">
        <a className="button primary" href={href.learn(game.id, 1)}>
          {t('home.learn')}
        </a>
        <a className="button" href={href.setup(game.id)}>
          {t('home.play')}
        </a>
      </div>
      <p className="fine">{t('rules.version')}</p>
    </Page>
  );
}
