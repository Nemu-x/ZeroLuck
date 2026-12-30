import type { Side } from '@zeroluck/engine';
import type { MatchState } from '@zeroluck/network';
import { useCallback, useEffect, useState } from 'react';
import { type GameContextValue, useGame } from '../app/game';
import { resultReason, resultTitle } from '../app/labels';
import { href } from '../app/router';
import { useReducedMotion, useSettings } from '../app/settings';
import type { OnlineGame } from '../online/game';
import { problemOf } from '../online/problems';
import type { TableState } from '../play/controller';
import { selectedOf, targetsOf } from '../play/hand';
import { markOf } from '../play/analysis';
import { AnalysisPanel, sayPosition } from '../ui/Analysis';
import { BoardStage } from '../ui/BoardStage';
import { ClockVoice } from '../ui/clock';
import { Confirm, IconButton, type Question } from '../ui/controls';
import { Mark } from '../ui/icons';
import {
  History,
  HistoryButton,
  MoveButtons,
  movePrompt,
  type Prompt,
  Replay,
  sayLastTurn,
  Seat,
  ViewButtons,
} from '../ui/table';
import { useAnalysis } from '../ui/useAnalysis';

const NOTHING: ReadonlySet<number> = new Set();
/** Short interruptions heal by themselves, so the button waits a little. */
const PATIENCE_MS = 6_000;

function promptOf(context: GameContextValue, match: MatchState, table: TableState): Prompt {
  const { t } = context;
  const { result } = table.record;
  const { offer, declined } = match;
  const live = match.status === 'playing';
  const problem = problemOf(t, match);
  if (result) {
    const title = resultTitle(t, table.record, result);
    if (!live) return { title, text: problem?.title ?? t('online.reconnecting') };
    if (offer) return { title, text: t(offer.from === 'peer' ? 'online.rematch.offered' : 'online.rematch.sent') };
    if (declined === 'rematch') return { title, text: t('online.rematch.declined') };
    return { title, text: resultReason(t, table.record, result) };
  }
  if (!live) {
    if (!navigator.onLine) return { title: t('online.offline'), text: t('online.offline.text') };
    const { title, text } = problem ?? { title: t('online.reconnecting'), text: t('online.reconnecting.text') };
    return { title, text: match.clock && !problem?.final ? `${text} ${t('clock.stopped')}` : text };
  }
  if (match.resigning || offer?.accepted) return { title: t('online.wait'), text: '' };
  if (offer?.from === 'peer') {
    return { title: t(offer.kind === 'undo' ? 'online.undo.offered' : 'online.draw.offered'), text: '' };
  }
  const news = offer
    ? t(offer.kind === 'undo' ? 'online.undo.sent' : 'online.draw.sent')
    : declined
      ? t(declined === 'undo' ? 'online.undo.declined' : 'online.draw.declined')
      : '';
  if (!match.myTurn) return { title: t('online.turn'), text: match.clock?.overdue ? t('clock.overdue') : news };
  const move = movePrompt(context, table);
  const note = news || (match.clock?.doubtful ? t('clock.doubtful') : '');
  return table.hand.notice || table.hand.aimed || !note ? move : { title: move.title, text: note };
}

/** True once `wrong` has lasted for a while. */
function useLasting(wrong: boolean): boolean {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!wrong) return;
    const timer = setTimeout(() => setLasting(true), PATIENCE_MS);
    return () => {
      clearTimeout(timer);
      setLasting(false);
    };
  }, [wrong]);
  return lasting;
}

export function OnlineTable({
  online,
  match,
  table,
}: {
  online: OnlineGame;
  match: MatchState;
  table: TableState;
}) {
  const context = useGame();
  const { game, name, t } = context;
  const settings = useSettings();
  const reducedMotion = useReducedMotion();
  const [question, setQuestion] = useState<Question | null>(null);
  const [cursor, setCursor] = useState<{ round: number; ply: number } | null>(null);

  const { record, plies, positions, hand } = table;
  const { result } = record;
  const { round, offer } = match;
  const live = match.status === 'playing';
  const problem = problemOf(t, match);
  const final = problem?.final ?? false;
  // Someone who left on purpose comes back on their own.
  const stuck = useLasting(!live && !final && problem?.name !== 'left');

  const showPly = useCallback((ply: number) => setCursor({ round, ply }), [round]);
  const shown = result && cursor?.round === round ? Math.min(cursor.ply, plies.length) : plies.length;
  const control = useAnalysis(record);
  const analysis = control.review.step === 'ready' ? control.review.analysis : null;
  const position = positions[shown] as (typeof positions)[number];
  const atEnd = shown === plies.length;
  const prompt = promptOf(context, match, table);

  const bottom: Side = record.seats[0].kind === 'human' ? 0 : 1;
  const top: Side = bottom === 0 ? 1 : 0;
  const asked = live && offer?.from === 'peer' && !offer.accepted ? offer : null;
  const free = live && !offer && !match.resigning;
  const history = { state: table, shown, onShow: result ? showPly : null };

  return (
    <div className={result ? 'table online finished' : 'table online'}>
      <header className="table-bar">
        <a className="brand" href={href.home} aria-label={t('nav.home')} title={t('nav.home')}>
          <Mark />
        </a>
        <h1>{name}</h1>
        <p>
          <a className="text-link" href={href.home}>
            {t('room.leave')}
          </a>
        </p>
      </header>
      <main id="content" tabIndex={-1} className="table-stage" aria-label={name}>
        <BoardStage
          view={position.view}
          player={position.player}
          selected={atEnd ? selectedOf(hand) : null}
          picked={atEnd ? hand.picked : []}
          targets={table.canAct ? targetsOf(game, position, hand) : NOTHING}
          showHints={settings.hints}
          lastMove={position.lastMove}
          winner={result && atEnd ? result.winner : null}
          {...(analysis && markOf(game, position, analysis.best[shown] ?? null))}
          flipped={bottom === 1}
          reducedMotion={reducedMotion}
          onPress={online.press}
        />
      </main>
      <div className="seat-top">
        <Seat state={table} side={top} shown={shown} />
      </div>
      <section className="prompt" aria-label={prompt.title}>
        <h2>{prompt.title}</h2>
        <p className={hand.notice ? 'notice' : ''}>{prompt.text}</p>
        <MoveButtons state={table} input={online} />
        {stuck && (
          <div className="row">
            <button type="button" className="button" onClick={() => void online.retry()}>
              {t('turn.retry')}
            </button>
          </div>
        )}
        {asked && !result && (
          <div className="row">
            <button type="button" className="button primary" onClick={() => online.answer(true)}>
              {t('online.accept')}
            </button>
            <button type="button" className="button" onClick={() => online.answer(false)}>
              {t('online.decline')}
            </button>
          </div>
        )}
        {result && (
          <>
            <Replay
              state={table}
              shown={shown}
              onShow={showPly}
              note={analysis ? sayPosition(context, analysis, shown) : ''}
            />
            <AnalysisPanel control={control} state={table} shown={shown} up={bottom} onShow={showPly} />
            <div className="row">
              <button type="button" className="button primary" disabled={!free && !asked} onClick={online.rematch}>
                {t('result.rematch')}
              </button>
              {asked ? (
                <button type="button" className="button" onClick={() => online.answer(false)}>
                  {t('online.decline')}
                </button>
              ) : (
                <a className="button" href={href.setup(game.id)}>
                  {t('game.new')}
                </a>
              )}
            </div>
          </>
        )}
        {final && !result && (
          <div className="row">
            <a className="button primary" href={href.setup(game.id)}>
              {t('game.new')}
            </a>
          </div>
        )}
      </section>
      <section className="history" aria-label={t('game.history')}>
        <History {...history} />
      </section>
      <div className="seat-bottom">
        <Seat state={table} side={bottom} shown={shown} />
      </div>
      <div className="actions" role="toolbar" aria-label={t('game.more')}>
        <HistoryButton {...history} />
        <ViewButtons />
        {!result && (
          <>
            <IconButton
              icon="undo"
              label={t('online.undo')}
              disabled={!free || !plies.some((ply) => ply.player === bottom)}
              onClick={() =>
                setQuestion({
                  title: t('online.undo.ask'),
                  text: t('online.undo.text'),
                  action: t('online.undo.action'),
                  run: online.requestUndo,
                  harmless: true,
                })
              }
            />
            <IconButton
              icon="draw"
              showLabel
              label={t('online.draw')}
              disabled={!free}
              onClick={() =>
                setQuestion({
                  title: t('online.draw.ask'),
                  text: t('online.undo.text'),
                  action: t('online.draw.action'),
                  run: online.offerDraw,
                  harmless: true,
                })
              }
            />
            <IconButton
              icon="resign"
              showLabel
              label={t('game.resign')}
              disabled={!live || match.resigning}
              onClick={() =>
                setQuestion({
                  title: t('game.resign.ask'),
                  text: t('game.resign.text'),
                  action: t('game.resign'),
                  run: online.resign,
                })
              }
            />
          </>
        )}
      </div>
      <p className="sr-only" role="status">
        {[...sayLastTurn(context, table), prompt.title, prompt.text].filter(Boolean).join(' ')}
      </p>
      <ClockVoice state={table} />
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </div>
  );
}
