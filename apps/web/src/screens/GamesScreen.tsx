import { computeStats, type GameRecord, gamesIn, type Room, sum, type Tally } from '@zeroluck/storage';
import { type ReactNode, Suspense, useState } from 'react';
import { useGame } from '../app/game';
import { useI18n } from '../app/i18n';
import { controlLabel, gameName, opponentLabel, resultTitle, sideName } from '../app/labels';
import { href } from '../app/router';
import { isWatched, rooms, store, useLibrary, useRooms } from '../app/services';
import { cardOf, GAMES } from '../games';
import { Confirm, IconButton, type Question } from '../ui/controls';
import { Fallback } from '../ui/Fallback';
import { GameThumb } from '../ui/GameThumb';
import { Page } from '../ui/Page';
import { WithGame } from '../ui/WithGame';

interface Entry {
  readonly game: GameRecord;
  readonly title: ReactNode;
  readonly href: string;
  readonly remove: () => void;
}

/** An invitation nobody has answered yet has no game, so it shows an empty board. */
const invitation = ({ roomId, gameId, hosting, updatedAt }: Room): GameRecord => ({
  v: 1,
  id: roomId,
  game: gameId,
  rules: '',
  variant: hosting?.variant ?? '',
  seats: [{ kind: 'human' }, { kind: 'remote' }],
  moves: [],
  result: null,
  startedAt: updatedAt,
  updatedAt,
});

/** Who won, in the words of the game. Until they are loaded, and for a game this version does not know, its name. */
function Result({ record }: { record: GameRecord }) {
  const { locale } = useI18n();
  const name = gameName(record.game, locale);
  if (!cardOf(record.game)) return name;
  return (
    <Fallback to={name}>
      <Suspense fallback={name}>
        <WithGame id={record.game}>
          <Winner record={record} />
        </WithGame>
      </Suspense>
    </Fallback>
  );
}
function Winner({ record }: { record: GameRecord }) {
  const { t } = useGame();
  return record.result && resultTitle(t, record, record.result);
}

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
                <small>
                  {gameName(entry.game.game, locale)} · {opponentLabel(t, entry.game)}
                  {entry.game.clock && ` · ${controlLabel(entry.game.clock.control)}`}
                </small>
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
  if (rows.every(({ tally }) => gamesIn(tally) === 0)) return null;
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

type Rows = Parameters<typeof StatsTable>[0]['rows'];

/** Without a game to go by, or if its sides are alike, the sides are counted together. */
function Statistics({ games, sides }: { games: readonly GameRecord[]; sides?: readonly [string, string] }) {
  const { t } = useI18n();
  const { levels, online } = computeStats(games);
  const against = (title: string, tallies: readonly Tally[]) => (
    <StatsTable
      key={title}
      title={title}
      label={t('games.stats.level')}
      rows={tallies.map((tally, i) => ({ name: t(`level.${(i + 1) as 1}`), tally }))}
    />
  );
  const people: Rows = sides
    ? sides.map((name, side) => ({ name, tally: online[side as 0 | 1] }))
    : [{ name: t('games.online'), tally: sum(online) }];
  return (
    <>
      {sides
        ? sides.map((name, side) =>
            against(`${t('games.stats')}: ${name}`, levels.map((level) => level[side as 0 | 1])),
          )
        : against(t('games.stats'), levels.map(sum))}
      <StatsTable title={t('games.stats.online')} label={sides ? t('games.stats.side') : ''} rows={people} />
    </>
  );
}
function GameStatistics({ games }: { games: readonly GameRecord[] }) {
  const { game, t } = useGame();
  return game.asymmetric ? (
    <Statistics games={games} sides={[sideName(t, 0), sideName(t, 1)]} />
  ) : (
    <Statistics games={games} />
  );
}

export function GamesScreen() {
  const { t, locale } = useI18n();
  const library = useLibrary();
  const open = useRooms().filter((room) => !room.game?.result);
  const [question, setQuestion] = useState<Question | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  if (!library) return <Page back={href.home}>{null}</Page>;

  const { games, damaged, persistent } = library;
  const local = games.map((game) => ({
    game,
    title: game.result ? <Result record={game} /> : t('games.resume'),
    href: href.game(game.game, game.id),
    remove: () => void store.remove(game.id),
  }));
  const remote = open.map((room) => ({
    game: room.game ?? invitation(room),
    title: t(room.game ? 'games.resume' : 'games.waiting'),
    href: href.room(room.gameId, room),
    remove: () => rooms.remove(room.roomId),
  }));

  const all = [...local, ...remote];
  const played = GAMES.filter(({ id }) => all.some((entry) => entry.game.game === id));
  // With a single game there is nothing to choose, so it counts as chosen.
  const chosen = played.length === 1 ? played[0] : played.find(({ id }) => id === filter);
  const listed = chosen && played.length > 1 ? all.filter(({ game }) => game.game === chosen.id) : all;
  const unfinished = listed.filter(({ game }) => !game.result);
  unfinished.sort((a, b) => b.game.updatedAt - a.game.updatedAt);
  const finished = listed.filter(({ game }) => game.result);
  const records = finished.map(({ game }) => game);

  const ask = ({ game, remove }: Entry) =>
    setQuestion({
      title: t('games.delete.ask'),
      text: game.result && !isWatched(game.seats) ? t('games.delete.text') : t('game.restart.text'),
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
      {all.length === 0 && (
        <>
          <p className="lead">{t('games.empty')}</p>
          <a className="button primary" href={href.home}>
            {t('home.play')}
          </a>
        </>
      )}
      {played.length > 1 && (
        <div className="chips" role="group" aria-label={t('games.filter')}>
          {[null, ...played].map((card) => (
            <button
              key={card?.id ?? ''}
              type="button"
              aria-pressed={card?.id === chosen?.id}
              onClick={() => setFilter(card?.id ?? null)}
            >
              {card ? card.name[locale] : t('games.all')}
            </button>
          ))}
        </div>
      )}
      {chosen ? (
        <Suspense fallback={null}>
          <WithGame id={chosen.id}>
            <GameStatistics games={records} />
          </WithGame>
        </Suspense>
      ) : (
        <Statistics games={records} />
      )}
      <GameList title={t('games.unfinished')} entries={unfinished} onDelete={ask} />
      <GameList title={t('games.finished')} entries={finished} onDelete={ask} />
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </Page>
  );
}
