import { computeStats, type GameRecord, type Room, type Tally } from '@zeroluck/storage';
import { useState } from 'react';
import { useI18n } from '../app/i18n';
import { opponentLabel, resultTitle } from '../app/labels';
import { href } from '../app/router';
import { rooms, store, useLibrary, useRooms } from '../app/services';
import { Confirm, IconButton, type Question } from '../ui/controls';
import { GameThumb } from '../ui/GameThumb';
import { Page } from '../ui/Page';

interface Entry {
  readonly game: GameRecord;
  readonly title: string;
  readonly href: string;
  readonly remove: () => void;
}

/** An invitation nobody has answered yet has no game, so it shows an empty board. */
const invitation = ({ roomId, hosting, updatedAt }: Room): GameRecord => ({
  v: 1,
  id: roomId,
  game: 'morris',
  rules: '1.0',
  variant: hosting?.variant ?? 'standard',
  seats: [{ kind: 'human' }, { kind: 'remote' }],
  moves: [],
  result: null,
  startedAt: updatedAt,
  updatedAt,
});

function GameList({
  title,
  entries,
  onDelete,
}: {
  title: string;
  entries: readonly Entry[];
  onDelete: (entry: Entry) => void;
}) {
  const { t, locale } = useI18n();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  if (entries.length === 0) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul className="game-list">
        {entries.map((entry) => (
          <li key={entry.game.id}>
            <a href={entry.href}>
              <GameThumb record={entry.game} />
              <span>
                <strong>{entry.title}</strong>
                <small>{opponentLabel(t, entry.game)}</small>
                <small>
                  {date.format(entry.game.updatedAt)} · {t('result.moves', { count: entry.game.moves.length })}
                </small>
              </span>
            </a>
            <IconButton icon="trash" label={t('game.delete')} onClick={() => onDelete(entry)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function StatsTable({
  title,
  label,
  rows,
}: {
  title: string;
  label: string;
  rows: readonly { readonly name: string; readonly tally: Tally }[];
}) {
  const { t } = useI18n();
  if (rows.every(({ tally }) => tally.won + tally.lost + tally.drawn === 0)) return null;
  return (
    <table className="stats">
      <caption>{title}</caption>
      <thead>
        <tr>
          {label ? <th scope="col">{label}</th> : <td />}
          <th scope="col">{t('games.won')}</th>
          <th scope="col">{t('games.lost')}</th>
          <th scope="col">{t('games.drawn')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ name, tally }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{tally.won}</td>
            <td>{tally.lost}</td>
            <td>{tally.drawn}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function GamesScreen() {
  const { t } = useI18n();
  const library = useLibrary();
  const open = useRooms().filter((room) => !room.game?.result);
  const [question, setQuestion] = useState<Question | null>(null);
  if (!library) return <Page back={href.home}>{null}</Page>;

  const { games, damaged, persistent } = library;
  const { levels, online } = computeStats(games);
  const local = games.map((game) => ({
    game,
    title: game.result ? resultTitle(t, game, game.result) : t('games.resume'),
    href: href.game(game.id),
    remove: () => void store.remove(game.id),
  }));
  const remote = open.map((room) => ({
    game: room.game ?? invitation(room),
    title: t(room.game ? 'games.resume' : 'games.waiting'),
    href: href.room(room),
    remove: () => rooms.remove(room.roomId),
  }));
  const unfinished = [...local.filter((e) => !e.game.result), ...remote];
  unfinished.sort((a, b) => b.game.updatedAt - a.game.updatedAt);
  const ask = ({ game, remove }: Entry) =>
    setQuestion({
      title: t('games.delete.ask'),
      text: game.result ? t('games.delete.text') : t('game.restart.text'),
      action: t('game.delete'),
      run: remove,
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
      {games.length + open.length === 0 && (
        <>
          <p className="lead">{t('games.empty')}</p>
          <a className="button primary" href={href.setup}>
            {t('home.play')}
          </a>
        </>
      )}
      <StatsTable
        title={t('games.stats')}
        label={t('games.stats.level')}
        rows={levels.map((tally, i) => ({ name: t(`level.${(i + 1) as 1}`), tally }))}
      />
      <StatsTable title={t('games.stats.online')} label="" rows={[{ name: t('games.online'), tally: online }]} />
      <GameList title={t('games.unfinished')} entries={unfinished} onDelete={ask} />
      <GameList title={t('games.finished')} entries={local.filter((e) => e.game.result)} onDelete={ask} />
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </Page>
  );
}
