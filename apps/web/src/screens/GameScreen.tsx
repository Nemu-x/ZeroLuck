import { AiClient } from '@zeroluck/ai-worker';
import type { Side } from '@zeroluck/engine';
import type { GameRecord } from '@zeroluck/storage';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { type GameContextValue, useGame } from '../app/game';
import { opponentLabel, resultReason, resultTitle, sideName } from '../app/labels';
import { href, navigate } from '../app/router';
import { computerIn, createGame, isWatched, store } from '../app/services';
import { isSaving, updateSettings, useReducedMotion, useSettings } from '../app/settings';
import { playSound } from '../app/sound';
import { cardOf } from '../games';
import { GameController, type GameState } from '../play/controller';
import { selectedOf, targetsOf } from '../play/hand';
import { MAX_SEED } from '../play/opening';
import type { Position } from '../play/timeline';
import { markOf } from '../play/analysis';
import { AnalysisPanel, sayPosition } from '../ui/Analysis';
import { BoardStage } from '../ui/BoardStage';
import { ClockVoice } from '../ui/clock';
import { Confirm, IconButton, type Question } from '../ui/controls';
import { Icon } from '../ui/icons';
import { TableBar } from '../ui/TableBar';
import { Message, Page } from '../ui/Page';
import {
  History,
  HistoryButton,
  MoveButtons,
  movePrompt,
  type Prompt,
  Replay,
  sayLastTurn,
  sayMover,
  Seat,
  ViewButtons,
} from '../ui/table';
import { useAnalysis } from '../ui/useAnalysis';
import { WATCH_PACE_MS, WatchControls } from '../ui/WatchControls';

const NOTHING: ReadonlySet<number> = new Set();
const COMPUTER_PACE_MS = 650;
/** Share of its thinking time the computer keeps while the battery is spared. */
const THRIFT = 0.4;
/** Up to this level the person can get help. */
const HELPED_LEVEL = 2;

export function GameScreen({ id }: { id: string }) {
  const { game, t } = useGame();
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
  // The address may name another game than the one that was played.
  const elsewhere = record && record.game !== game.id && cardOf(record.game) ? record.game : null;
  useEffect(() => {
    if (elsewhere) navigate(href.game(elsewhere, id), true);
  }, [elsewhere, id]);

  if (record === undefined || elsewhere) return <p className="loading">{t('app.loading')}</p>;
  if (record === null) {
    return (
      <Page back={href.home}>
        <Message title={t('game.missing')}>
          <a className="button primary" href={href.setup(game.id)}>
            {t('game.new')}
          </a>
        </Message>
      </Page>
    );
  }
  return <SavedGame record={record} />;
}

function SavedGame({ record }: { record: GameRecord }) {
  const { game, t } = useGame();
  const [controller] = useState(() =>
    GameController.open(game, record, {
      thinker: new AiClient(),
      save: (next) => void store.save(next),
      onEvent: playSound,
      thrift: () => (isSaving() ? THRIFT : 1),
      pace: isWatched(record.seats) ? WATCH_PACE_MS : COMPUTER_PACE_MS,
    }),
  );
  if (controller) return <Table controller={controller} />;
  const problem = record.game === game.id && record.rules !== game.ruleset ? 'game.otherRules' : 'game.damaged';
  return (
    <Page back={href.home}>
      <Message title={t(problem)} text={t(`${problem}.text`)}>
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

/** What the person should know now, in a headline and a line below it. */
function promptOf(context: GameContextValue, state: GameState, helped: boolean): Prompt {
  const { t } = context;
  const { record, thinking, computerFailed, paused } = state;
  const { result } = record;
  if (result) {
    const reason = resultReason(t, record, result);
    const why = record.takenBack ? 'game.takeBack.uncounted' : record.helped ? 'game.advice.uncounted' : null;
    return { title: resultTitle(t, record, result), text: why ? `${reason}. ${t(why)}` : reason };
  }
  if (computerFailed) return { title: t('turn.failed'), text: '' };
  const text = record.opening ? t('watch.number', { number: record.opening.seed }) : '';
  if (paused) return { title: t('clock.paused'), text };
  // Two computers think all the time, so that is not worth a headline.
  if (isWatched(record.seats)) return { title: sayMover(t, state.positions.at(-1)?.player ?? 0), text };
  if (thinking) return { title: t('turn.thinking'), text: '' };
  if (state.advising) return { title: t('game.advice.thinking'), text: '' };
  if (state.advice !== null) return { title: t('game.advice.title'), text: adviceText(context, state, state.advice) };
  const move = movePrompt(context, state);
  const { hand } = state;
  if (!helped || hand.notice || hand.aimed || hand.picked.length > 0) return move;
  const warning = context.game.warning?.(state.positions.at(-1) as Position, record.variant);
  return warning ? { title: move.title, text: t(`warning.${warning}`) } : move;
}

/** The suggested move in the names of its points, or of its button. */
function adviceText({ game, t }: GameContextValue, { positions }: GameState, code: number): string {
  const position = positions.at(-1) as Position;
  const move = position.options.find((o) => o.code === code)?.move;
  const { names } = game.grid(position.view);
  const steps = game.presses(move, position).flatMap((press) => {
    // A choice of groups is marked on the board.
    if (typeof press !== 'number') return [];
    const choice = game.choices?.[press];
    return [choice ? t(choice) : (names[press] ?? '')];
  });
  return steps.length > 0 ? steps.join(' → ') : t(game.button?.(move) ?? 'turn.end');
}

function Table({ controller }: { controller: GameController }) {
  const context = useGame();
  const { game, name, t } = context;
  const settings = useSettings();
  const reducedMotion = useReducedMotion();
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const online = state.record.seats.some((s) => s.kind === 'remote');
  // A finished online game keeps the view its player had.
  const [flipped, setFlipped] = useState(online && state.record.seats[1].kind === 'human');
  const [question, setQuestion] = useState<Question | null>(null);
  /** Null shows the end of the game. */
  const [cursor, setCursor] = useState<number | null>(null);

  useEffect(() => {
    const look = () => controller.setHidden(document.visibilityState === 'hidden');
    controller.start();
    look();
    document.addEventListener('visibilitychange', look);
    addEventListener('pagehide', controller.keep);
    return () => {
      document.removeEventListener('visibilitychange', look);
      removeEventListener('pagehide', controller.keep);
      controller.stop();
    };
  }, [controller]);

  const { record, plies, positions, hand } = state;
  const { result } = record;
  const shown = result ? (cursor ?? plies.length) : plies.length;
  const control = useAnalysis(record);
  const analysis = control.review.step === 'ready' ? control.review.analysis : null;
  const position = positions[shown] as (typeof positions)[number];
  const atEnd = shown === plies.length;
  const watched = isWatched(record.seats);
  const computer = watched ? null : computerIn(record.seats);
  const helped = settings.help && !result && computer !== null && computer.level <= HELPED_LEVEL;
  const prompt = promptOf(context, state, helped);
  const advised = state.advice === null ? null : markOf(game, position, state.advice);

  // The person sits at the bottom; at a shared board the first side does, unless turned.
  const person: Side = computer && record.seats[1].kind === 'human' ? 1 : 0;
  const bottom: Side = computer ? person : flipped ? 1 : 0;
  const top: Side = bottom === 0 ? 1 : 0;

  const takeBack = () => {
    // Asked once in every game, because it decides about that game.
    if (!computer || record.takenBack) return controller.takeBack();
    setQuestion({
      title: t('game.takeBack.ask'),
      text: t('game.takeBack.text'),
      action: t('game.takeBack'),
      run: controller.takeBack,
      harmless: true,
    });
  };

  const suggest = () => {
    if (record.helped || record.takenBack) return controller.suggest();
    setQuestion({
      title: t('game.advice.ask'),
      text: t('game.takeBack.text'),
      action: t('game.advice'),
      run: controller.suggest,
      harmless: true,
    });
  };

  const restart = async (seed = record.opening?.seed) => {
    const { variant, seats, clock } = record;
    if (!result) {
      controller.discard();
      await store.remove(record.id);
    }
    const setup = { variant, seats, control: clock?.control ?? null, ...(seed === undefined ? {} : { seed }) };
    navigate(href.game(game.id, await createGame(game, setup)), !result);
  };
  const next = () => {
    const seed = ((record.opening?.seed ?? 0) % MAX_SEED) + 1;
    updateSettings({ watched: seed });
    void restart(seed);
  };

  const spoken = [
    ...sayLastTurn(context, state),
    computer || watched || result ? '' : sayMover(t, position.player),
    prompt.title,
    hand.notice || result ? prompt.text : '',
  ];

  return (
    <div className={result ? 'table finished' : 'table'}>
      {/* The levels of two computers stand beside their names. */}
      <TableBar title={name} text={watched ? t('player.computer') : opponentLabel(t, record)} exit={t('nav.toHome')} />
      <main id="content" tabIndex={-1} className="table-stage" aria-label={name}>
        <BoardStage
          view={position.view}
          player={position.player}
          selected={atEnd ? selectedOf(hand) : null}
          picked={atEnd ? hand.picked : []}
          targets={advised?.targets ?? (state.canAct ? targetsOf(game, position, hand) : NOTHING)}
          showHints={settings.hints || advised !== null}
          lastMove={position.lastMove}
          winner={result && atEnd ? result.winner : null}
          {...(analysis && markOf(game, position, analysis.best[shown] ?? null))}
          flipped={flipped}
          reducedMotion={reducedMotion}
          onPress={controller.press}
          onDrop={controller.drop}
        />
      </main>
      <div className="seat-top">
        <Seat state={state} side={top} shown={shown} />
      </div>
      <section className={helped ? 'prompt helped' : 'prompt'} aria-label={prompt.title}>
        {helped && (
          <button
            type="button"
            className="button help"
            title={t('game.advice')}
            aria-label={t('game.advice')}
            disabled={!state.canAct || state.advising || state.advice !== null}
            onClick={suggest}
          >
            <Icon name="advice" />
            <span className="wide-only">{t('game.advice')}</span>
          </button>
        )}
        <h2 className={(state.thinking && !state.paused) || state.advising ? 'thinking' : ''}>{prompt.title}</h2>
        <p className={hand.notice ? 'notice' : ''}>{prompt.text}</p>
        <MoveButtons state={state} input={controller} />
        {watched && !result && <WatchControls controller={controller} paused={state.paused} />}
        {state.paused && !watched && (
          <div className="row">
            <button type="button" className="button primary" onClick={controller.resume}>
              {t('clock.resume')}
            </button>
          </div>
        )}
        {state.computerFailed && (
          <button type="button" className="button primary" onClick={controller.start}>
            {t('turn.retry')}
          </button>
        )}
        {result && (
          <>
            <Replay
              state={state}
              shown={shown}
              onShow={setCursor}
              note={analysis ? sayPosition(context, analysis, shown) : ''}
            />
            <AnalysisPanel control={control} state={state} shown={shown} up={bottom} onShow={setCursor} />
            <div className="row">
              {!online && (
                <button
                  type="button"
                  className="button primary"
                  onClick={() => (watched ? next() : void restart())}
                >
                  {t(watched ? 'watch.next' : 'result.rematch')}
                </button>
              )}
              <a className={online ? 'button primary' : 'button'} href={href.setup(game.id)}>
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
        <HistoryButton state={state} shown={shown} onShow={result ? setCursor : null} />
        <ViewButtons />
        <IconButton
          icon="flip"
          label={t('game.flip')}
          aria-pressed={flipped}
          onClick={() => setFlipped(!flipped)}
        />
        {!result && state.clock && (
          <IconButton
            icon={state.paused ? 'play' : 'pause'}
            label={t(state.paused ? 'clock.resume' : 'clock.pause')}
            onClick={state.paused ? controller.resume : controller.pause}
          />
        )}
        {!result && (
          <>
            {!watched && (
              <IconButton
                icon="undo"
                label={t('game.takeBack')}
                disabled={!state.canTakeBack}
                onClick={takeBack}
              />
            )}
            <IconButton
              icon="restart"
              label={t('game.restart')}
              onClick={() =>
                plies.length === 0 || watched
                  ? void restart()
                  : setQuestion({
                      title: t('game.restart.ask'),
                      text: t('game.restart.text'),
                      action: t('game.restart'),
                      run: () => void restart(),
                    })
              }
            />
            {!watched && (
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
            )}
          </>
        )}
      </div>
      <p className="sr-only" role="status">
        {spoken.filter(Boolean).join(' ')}
      </p>
      <ClockVoice state={state} />
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </div>
  );
}
