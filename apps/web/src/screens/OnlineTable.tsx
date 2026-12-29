import type { Side } from '@zeroluck/engine';
import type { Translate } from '@zeroluck/localization';
import type { MatchState } from '@zeroluck/network';
import { useCallback, useEffect, useState } from 'react';
import { useT } from '../app/i18n';
import { resultReason, resultTitle } from '../app/labels';
import { href } from '../app/router';
import { useReducedMotion, useSettings } from '../app/settings';
import { targetsOf } from '../morris/input';
import type { OnlineGame } from '../online/game';
import { problemOf } from '../online/problems';
import { BoardStage } from '../ui/BoardStage';
import { Confirm, IconButton, type Question } from '../ui/controls';
import { Mark } from '../ui/icons';
import {
  History,
  HistoryButton,
  movePrompt,
  type Prompt,
  Replay,
  sayLastTurn,
  Seat,
  type TableState,
  ViewButtons,
} from '../ui/table';

const NOTHING: ReadonlySet<number> = new Set();
/** Short interruptions heal by themselves, so the button waits a little. */
const PATIENCE_MS = 6_000;

function promptOf(t: Translate, match: MatchState, table: TableState): Prompt {
  const { result } = table.record;
  const { offer, declined } = match;
  const live = match.status === 'playing';
  const problem = problemOf(t, match);
  if (result) {
    const title = resultTitle(t, table.record, result);
    if (!live) return { title, text: problem?.title ?? t('online.reconnecting') };
    if (offer) return { title, text: t(offer.from === 'peer' ? 'online.rematch.offered' : 'online.rematch.sent') };
    if (declined === 'rematch') return { title, text: t('online.rematch.declined') };
    return { title, text: resultReason(t, result) };
  }
  if (!live) {
    if (!navigator.onLine) return { title: t('online.offline'), text: t('online.offline.text') };
    return problem ?? { title: t('online.reconnecting'), text: t('online.reconnecting.text') };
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
  if (!match.myTurn) return { title: t('online.turn'), text: news };
  const move = movePrompt(t, table);
  return table.notice || !news ? move : { title: move.title, text: news };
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
  game,
  match,
  table,
}: {
  game: OnlineGame;
  match: MatchState;
  table: TableState;
}) {
  const t = useT();
  const settings = useSettings();
  const reducedMotion = useReducedMotion();
  const [question, setQuestion] = useState<Question | null>(null);
  const [cursor, setCursor] = useState<{ round: number; ply: number } | null>(null);

  const { record, plies, positions, selected, notice } = table;
  const { result } = record;
  const { round, offer } = match;
  const live = match.status === 'playing';
  const problem = problemOf(t, match);
  const final = problem?.final ?? false;
  // Someone who left on purpose comes back on their own.
  const stuck = useLasting(!live && !final && problem?.name !== 'left');

  const showPly = useCallback((ply: number) => setCursor({ round, ply }), [round]);
  const shown = result && cursor?.round === round ? Math.min(cursor.ply, plies.length) : plies.length;
  const position = positions[shown] as (typeof positions)[number];
  const atEnd = shown === plies.length;
  const prompt = promptOf(t, match, table);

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
        <h1>{t('morris.name')}</h1>
        <p>
          <a className="text-link" href={href.home}>
            {t('room.leave')}
          </a>
        </p>
      </header>
      <main id="content" tabIndex={-1} className="table-stage" aria-label={t('morris.name')}>
        <BoardStage
          view={position.view}
          player={position.player}
          selected={atEnd ? selected : null}
          targets={table.canAct ? targetsOf(position, selected) : NOTHING}
          showHints={settings.hints}
          lastMove={position.lastMove}
          closedMill={position.closedMill}
          winner={result && atEnd ? result.winner : null}
          flipped={bottom === 1}
          reducedMotion={reducedMotion}
          onPoint={game.press}
        />
      </main>
      <div className="seat-top">
        <Seat state={table} side={top} shown={shown} />
      </div>
      <section className="prompt" aria-label={prompt.title}>
        <h2>{prompt.title}</h2>
        <p className={notice ? 'notice' : ''}>{prompt.text}</p>
        {stuck && (
          <div className="row">
            <button type="button" className="button" onClick={() => void game.retry()}>
              {t('turn.retry')}
            </button>
          </div>
        )}
        {asked && !result && (
          <div className="row">
            <button type="button" className="button primary" onClick={() => game.answer(true)}>
              {t('online.accept')}
            </button>
            <button type="button" className="button" onClick={() => game.answer(false)}>
              {t('online.decline')}
            </button>
          </div>
        )}
        {result && (
          <>
            <Replay state={table} shown={shown} onShow={showPly} />
            <div className="row">
              <button type="button" className="button primary" disabled={!free && !asked} onClick={game.rematch}>
                {t('result.rematch')}
              </button>
              {asked ? (
                <button type="button" className="button" onClick={() => game.answer(false)}>
                  {t('online.decline')}
                </button>
              ) : (
                <a className="button" href={href.setup}>
                  {t('game.new')}
                </a>
              )}
            </div>
          </>
        )}
        {final && !result && (
          <div className="row">
            <a className="button primary" href={href.setup}>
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
                  run: game.requestUndo,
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
                  run: game.offerDraw,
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
                  run: game.resign,
                })
              }
            />
          </>
        )}
      </div>
      <p className="sr-only" role="status">
        {[...sayLastTurn(t, plies), prompt.title, prompt.text].filter(Boolean).join(' ')}
      </p>
      <Confirm question={question} onClose={() => setQuestion(null)} />
    </div>
  );
}
