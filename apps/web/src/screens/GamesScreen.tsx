import { computeStats, type GameRecord } from '@zeroluck/storage';
import { useState } from 'react';
import { useI18n } from '../app/i18n';
import { opponentLabel, resultTitle } from '../app/labels';
import { href } from '../app/router';
import { store, useLibrary } from '../app/services';
import { Confirm, IconButton, type Question } from '../ui/controls';
import { GameThumb } from '../ui/GameThumb';
import { Page } from '../ui/Page';

function GameList({
  title,
  games,
  onDelete,
}: {
  title: string;
  games: readonly GameRecord[];
  onDelete: (game: GameRecord) => void;
}) {
  const { t, locale } = useI18n();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  if (games.length === 0) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="game-list">
        {games.map((game) => (
          <li key={game.id}>
            <a href={href.game(game.id)}>
              <GameThumb record={game} />
              <span>
                <strong>{game.result ? resultTitle(t, game, game.result) : t('games.resume')}</strong>
                <small>{opponentLabel(t, game)}</small>
                <small>
                  {date.format(game.updatedAt)} · {t('result.moves', { count: game.moves.length })}
                </small>
              </span>
            </a>
            <IconButton icon="trash" label={t('game.delete')} onClick={() => onDelete(game)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GamesScreen() {
  const { t } = useI18n();
  const library = useLibrary();
  const [question, setQuestion] = useState<Question | null>(null);
  if (!library) return <Page back={href.home}>{null}</Page>;

  const { games, damaged, persistent } = library;
  const { levels } = computeStats(games);
  const played = levels.some((l) => l.won + l.lost + l.drawn > 0);
  const ask = (game: GameRecord) =>
    setQuestion({
      title: t('games.delete.ask'),
      text: game.result ? t('games.delete.text') : t('game.restart.text'),
      action: t('game.delete'),
      run: () => void store.remove(game.id),
    });

  return (
    <Page back={href.home} className="games">
      <h1>{t('games.title')}</h1>
      {!persistent && <p className="warning">{t('games.memoryOnly')}</p>}
      {damaged > 0 && (
        <p className="warning">
          {t('games.damaged', { count: damaged })}{' '}
          <button type="button" className="text-link" onClick={() => void store.removeDamaged()}>
            {t('game.delete')}
          </button>
        </p>
      )}
      {games.length === 0 && (
        <>
          <p className="lead">{t('games.empty')}</p>
          <a className="button primary" href={href.setup}>
            {t('home.play')}
          </a>
        </>
      )}
      {played && (
        <table className="stats">
          <caption>{t('games.stats')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('games.stats.level')}</th>
              <th scope="col">{t('games.won')}</th>
              <th scope="col">{t('games.lost')}</th>
              <th scope="col">{t('games.drawn')}</th>
            </tr>
          </thead>
          <tbody>
            {levels.map(({ won, lost, drawn }, i) => (
              <tr key={i}>
                <th scope="row">{t(`level.${(i + 1) as 1}`)}</th>
                <td>{won}</td>
                <td>{lost}</td>
                <td>{drawn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <GameList title={t('games.unfinished')} games={games.filter((g) => !g.result)} onDelete={ask} />
      <GameList title={t('games.finished')} games={games.filter((g) => g.result)} onDelete={ask} />
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </Page>
  );
}
