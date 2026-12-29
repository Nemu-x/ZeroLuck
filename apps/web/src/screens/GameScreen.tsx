import { AiClient } from '@zeroluck/ai-worker';
import type { Side } from '@zeroluck/engine';
import type { Translate } from '@zeroluck/localization';
import type { GameRecord } from '@zeroluck/storage';
import { type CSSProperties, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useT } from '../app/i18n';
import { opponentLabel, resultReason, resultTitle, sideName } from '../app/labels';
import { href, navigate } from '../app/router';
import { computerIn, createGame, store } from '../app/services';
import { updateSettings, useReducedMotion, useSettings } from '../app/settings';
import { playSound } from '../app/sound';
import { GameController, type GameState } from '../morris/controller';
import { POINT_NAMES } from '../morris/geometry';
import { phaseOf, targetsOf } from '../morris/input';
import { type Ply, turnsOf } from '../morris/timeline';
import { PieceIcon } from '../ui/Board2D';
import { BoardStage } from '../ui/BoardStage';
import { Confirm, Dialog, IconButton, type Question } from '../ui/controls';
import { Mark } from '../ui/icons';
import { Message, Page } from '../ui/Page';

const NOTHING: ReadonlySet<number> = new Set();
const COMPUTER_PACE_MS = 650;

export function GameScreen({ id }: { id: string }) {
  const t = useT();
  const [record, setRecord] = useState<GameRecord | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void store.load(id).then((found) => {
      if (active) setRecord(found);
    });
    return () => {
      active = false;
    };
  }, [id]);

  if (record === undefined) return <p className="loading">{t('app.loading')}</p>;
  if (record === null) {
    return (
      <Page back={href.home}>
        <Message title={t('game.missing')}>
          <a className="button primary" href={href.setup}>
            {t('game.new')}
          </a>
        </Message>
      </Page>
    );
  }
  return <Game record={record} />;
}

function Game({ record }: { record: GameRecord }) {
  const t = useT();
  const [controller] = useState(() =>
    GameController.open(record, {
      thinker: new AiClient(),
      save: (next) => void store.save(next),
      onEvent: playSound,
      pace: COMPUTER_PACE_MS,
    }),
  );
  if (controller) return <Table controller={controller} />;
  return (
    <Page back={href.home}>
      <Message title={t('game.damaged')} text={t('game.damaged.text')}>
        <button
          type="button"
          className="button danger"
          onClick={() => void store.remove(record.id).then(() => navigate(href.games, true))}
        >
          {t('game.delete')}
        </button>
      </Message>
    </Page>
  );
}

function sayPly(t: Translate, { player, move }: Ply): string {
  const side = sideName(t, player);
  const name = (point: number) => POINT_NAMES[point] ?? '';
  if (move.type === 'place') return t('say.place', { side, to: name(move.to) });
  if (move.type === 'slide') return t('say.slide', { side, from: name(move.from), to: name(move.to) });
  return t('say.capture', { side, at: name(move.at) });
}

/** What the person should know now, in a headline and a line below it. */
function promptOf(t: Translate, state: GameState): { title: string; text: string } {
  const { record, positions, selected, notice, thinking, computerFailed } = state;
  const { result } = record;
  if (result) return { title: resultTitle(t, record, result), text: resultReason(t, result) };
  if (computerFailed) return { title: t('turn.failed'), text: '' };
  if (thinking) return { title: t('turn.thinking'), text: '' };
  const current = positions.at(-1) as (typeof positions)[number];
  const phase = phaseOf(current, record.variant === 'standard');
  const step = phase === 'move' && selected !== null ? 'moveTo' : phase;
  return {
    title: t(`turn.${step}`),
    text: notice ? t(`notice.${notice}`) : t(`turn.${step}.text`),
  };
}

function Seat({ state, side, shown }: { state: GameState; side: Side; shown: number }) {
  const t = useT();
  const { record, positions } = state;
  const position = positions[shown] ?? positions[0];
  if (!position) return null;
  const other: Side = side === 0 ? 1 : 0;
  const seat = record.seats[side];
  const shared = !computerIn(record.seats);
  const inHand = position.view.reserve[side];
  const onBoard = position.view.points.filter((p) => p === other + 1).length;
  const captured = 9 - position.view.reserve[other] - onBoard;
  const active = !record.result && position.player === side;
  const name = shared ? sideName(t, side) : t(seat.kind === 'human' ? 'player.you' : 'player.computer');
  const detail =
    seat.kind === 'computer' ? t(`level.${seat.level}`) : shared ? '' : sideName(t, side);
  return (
    <section className={active ? 'seat active' : 'seat'} aria-label={name}>
      <PieceIcon side={side} />
      <div className="seat-name">
        <strong>{name}</strong>
        {detail && <small>{detail}</small>}
      </div>
      {active && <span className="to-move">{t('player.toMove')}</span>}
      <div className="seat-counts">
        {inHand > 0 && (
          <span className="pips" role="img" aria-label={t('player.inHand', { count: inHand })}>
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} className={i < inHand ? `pip side-${side}` : 'pip'} />
            ))}
          </span>
        )}
        {captured > 0 && (
          <span className="captured" role="img" aria-label={t('player.captured', { count: captured })}>
            {Array.from({ length: captured }, (_, i) => (
              <PieceIcon key={i} side={other} />
            ))}
          </span>
        )}
      </div>
    </section>
  );
}

function History({
  state,
  shown,
  onShow,
}: {
  state: GameState;
  shown: number;
  onShow: ((ply: number) => void) | null;
}) {
  const t = useT();
  const turns = useMemo(() => turnsOf(state.plies), [state.plies]);
  const current = turns.findIndex((turn) => shown <= turn.end);
  if (turns.length === 0) return <p className="fine">{t('game.history.empty')}</p>;
  return (
    <ol
      className="moves"
      ref={(list) => {
        const item = list?.querySelector<HTMLElement>('[aria-current]');
        const box = list?.parentElement;
        if (item && box) box.scrollTop = item.offsetTop - box.clientHeight / 2;
      }}
    >
      {turns.map((turn, i) => (
        <li key={turn.end} data-round={i % 2 === 0 ? i / 2 + 1 : undefined}>
          {onShow ? (
            <button
              type="button"
              aria-current={i === current && shown > 0 ? 'step' : undefined}
              aria-label={t('game.history.go', { move: turn.text })}
              onClick={() => onShow(turn.end)}
            >
              {turn.text}
            </button>
          ) : (
            <span aria-current={i === turns.length - 1 ? 'step' : undefined}>{turn.text}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

const REPLAY_STEP_MS = 850;

function Replay({ state, shown, onShow }: { state: GameState; shown: number; onShow: (ply: number) => void }) {
  const t = useT();
  const total = state.plies.length;
  const [playing, setPlaying] = useState(false);
  const running = playing && shown < total;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => onShow(shown + 1), REPLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [running, shown, onShow]);
  const go = (ply: number) => {
    setPlaying(false);
    onShow(Math.min(total, Math.max(0, ply)));
  };
  const ply = state.plies[shown - 1];
  const where = shown === 0 ? t('replay.start') : t('replay.position', { move: shown, total });
  return (
    <div className="replay" role="group" aria-label={t('replay.label')}>
      <p className="replay-where">
        <span>{where}</span>
        <b>{ply?.notation}</b>
      </p>
      <input
        type="range"
        min={0}
        max={total}
        value={shown}
        style={{ '--fill': `${total ? (shown / total) * 100 : 0}%` } as CSSProperties}
        aria-label={t('replay.label')}
        aria-valuetext={ply ? `${where}, ${ply.notation}` : where}
        onChange={(e) => go(Number(e.target.value))}
      />
      <div className="replay-buttons">
        <IconButton icon="first" label={t('replay.first')} disabled={shown === 0} onClick={() => go(0)} />
        <IconButton icon="previous" label={t('replay.previous')} disabled={shown === 0} onClick={() => go(shown - 1)} />
        <IconButton
          icon={running ? 'pause' : 'play'}
          label={t(running ? 'replay.pause' : 'replay.play')}
          disabled={total === 0}
          onClick={() => {
            if (!running && shown === total) onShow(0);
            setPlaying(!running);
          }}
        />
        <IconButton icon="next" label={t('replay.next')} disabled={shown === total} onClick={() => go(shown + 1)} />
        <IconButton icon="last" label={t('replay.last')} disabled={shown === total} onClick={() => go(total)} />
      </div>
    </div>
  );
}

function Table({ controller }: { controller: GameController }) {
  const t = useT();
  const settings = useSettings();
  const reducedMotion = useReducedMotion();
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [flipped, setFlipped] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  /** Null shows the end of the game. */
  const [cursor, setCursor] = useState<number | null>(null);

  useEffect(() => {
    controller.start();
    return controller.stop;
  }, [controller]);

  const { record, plies, positions, selected } = state;
  const { result } = record;
  const shown = result ? (cursor ?? plies.length) : plies.length;
  const position = positions[shown] as (typeof positions)[number];
  const atEnd = shown === plies.length;
  const prompt = promptOf(t, state);
  const computer = computerIn(record.seats);

  // The person sits at the bottom; at a shared board it is Ivory, unless turned.
  const person: Side = computer && record.seats[1].kind === 'human' ? 1 : 0;
  const bottom: Side = !computer && flipped ? 1 : person;
  const top: Side = bottom === 0 ? 1 : 0;

  const restart = async () => {
    const { variant, seats } = record;
    if (!result) await store.remove(record.id);
    navigate(href.game(await createGame({ variant, seats })), !result);
  };

  const recent = plies.slice(plies.at(-1)?.move.type === 'capture' ? -2 : -1);
  const spoken = [
    ...recent.map((ply) => sayPly(t, ply)),
    computer || result ? '' : t(position.player === 0 ? 'game.first.moves' : 'game.second.moves'),
    prompt.title,
    state.notice || result ? prompt.text : '',
  ];

  return (
    <div className={result ? 'table finished' : 'table'}>
      <header className="table-bar">
        <a className="brand" href={href.home} aria-label={t('nav.home')} title={t('nav.home')}>
          <Mark />
        </a>
        <h1>{t('morris.name')}</h1>
        <p>{opponentLabel(t, record)}</p>
      </header>
      <main id="content" tabIndex={-1} className="table-stage" aria-label={t('morris.name')}>
        <BoardStage
          view={position.view}
          player={position.player}
          selected={atEnd ? selected : null}
          targets={state.canAct ? targetsOf(position, selected) : NOTHING}
          showHints={settings.hints}
          lastMove={position.lastMove}
          closedMill={position.closedMill}
          winner={result && atEnd ? result.winner : null}
          flipped={flipped}
          reducedMotion={reducedMotion}
          onPoint={controller.press}
        />
      </main>
      <div className="seat-top">
        <Seat state={state} side={top} shown={shown} />
      </div>
      <section className="prompt" aria-label={prompt.title}>
        <h2 className={state.thinking ? 'thinking' : ''}>{prompt.title}</h2>
        <p className={state.notice ? 'notice' : ''}>{prompt.text}</p>
        {state.computerFailed && (
          <button type="button" className="button primary" onClick={controller.start}>
            {t('turn.retry')}
          </button>
        )}
        {result && (
          <>
            <Replay state={state} shown={shown} onShow={setCursor} />
            <div className="row">
              <button type="button" className="button primary" onClick={() => void restart()}>
                {t('result.rematch')}
              </button>
              <a className="button" href={href.setup}>
                {t('game.new')}
              </a>
            </div>
          </>
        )}
      </section>
      <section className="history" aria-label={t('game.history')}>
        <History state={state} shown={shown} onShow={result ? setCursor : null} />
      </section>
      <div className="seat-bottom">
        <Seat state={state} side={bottom} shown={shown} />
      </div>
      <div className="actions" role="toolbar" aria-label={t('game.more')}>
        <span className="narrow-only">
          <IconButton icon="moves" label={t('game.history')} onClick={() => setDrawer(true)} />
        </span>
        <IconButton
          icon="hints"
          label={t('game.hints')}
          aria-pressed={settings.hints}
          onClick={() => updateSettings({ hints: !settings.hints })}
        />
        <IconButton
          icon={settings.sound ? 'sound' : 'mute'}
          label={t('game.sound')}
          aria-pressed={settings.sound}
          onClick={() => updateSettings({ sound: !settings.sound })}
        />
        <IconButton
          icon="flip"
          label={t('game.flip')}
          aria-pressed={flipped}
          onClick={() => setFlipped(!flipped)}
        />
        {!result && (
          <>
            <IconButton
              icon="restart"
              showLabel
              label={t('game.restart')}
              onClick={() =>
                plies.length === 0
                  ? void restart()
                  : setQuestion({
                      title: t('game.restart.ask'),
                      text: t('game.restart.text'),
                      action: t('game.restart'),
                      run: () => void restart(),
                    })
              }
            />
            <IconButton
              icon="resign"
              showLabel
              label={t('game.resign')}
              onClick={() =>
                setQuestion({
                  title: t('game.resign.ask'),
                  text: computer
                    ? t('game.resign.text')
                    : t('game.resign.shared', { side: sideName(t, position.player) }),
                  action: t('game.resign'),
                  run: controller.resign,
                })
              }
            />
          </>
        )}
      </div>
      <p className="sr-only" role="status">
        {spoken.filter(Boolean).join(' ')}
      </p>
      <Dialog open={drawer} title={t('game.history')} className="drawer" onClose={() => setDrawer(false)}>
        <div className="drawer-list">
          <History state={state} shown={shown} onShow={result ? setCursor : null} />
        </div>
        <button type="button" className="button" onClick={() => setDrawer(false)}>
          {t('game.close')}
        </button>
      </Dialog>
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </div>
  );
}
