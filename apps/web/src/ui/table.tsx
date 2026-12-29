import type { Side } from '@zeroluck/engine';
import type { Translate } from '@zeroluck/localization';
import type { GameRecord } from '@zeroluck/storage';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { useT } from '../app/i18n';
import { sideName } from '../app/labels';
import { updateSettings, useSettings } from '../app/settings';
import { POINT_NAMES } from '../morris/geometry';
import { type Notice, phaseOf } from '../morris/input';
import { type Ply, type Timeline, turnsOf } from '../morris/timeline';
import { PieceIcon } from './Board2D';
import { Dialog, IconButton } from './controls';

/** What every game screen shows, whoever the players are. */
export interface TableState {
  readonly record: GameRecord;
  readonly plies: Timeline['plies'];
  readonly positions: Timeline['positions'];
  readonly selected: number | null;
  readonly notice: Notice | null;
  /** The person at this device may act now. */
  readonly canAct: boolean;
}

export interface Prompt {
  readonly title: string;
  readonly text: string;
}

/** What the player to move can do. */
export function movePrompt(t: Translate, { record, positions, selected, notice }: TableState): Prompt {
  const current = positions.at(-1) as (typeof positions)[number];
  const phase = phaseOf(current, record.variant === 'standard');
  const step = phase === 'move' && selected !== null ? 'moveTo' : phase;
  return {
    title: t(`turn.${step}`),
    text: notice ? t(`notice.${notice}`) : t(`turn.${step}.text`),
  };
}

/** The last turn in words, for screen readers. */
export function sayLastTurn(t: Translate, plies: readonly Ply[]): string[] {
  return plies.slice(plies.at(-1)?.move.type === 'capture' ? -2 : -1).map((ply) => sayPly(t, ply));
}

function sayPly(t: Translate, { player, move }: Ply): string {
  const side = sideName(t, player);
  const name = (point: number) => POINT_NAMES[point] ?? '';
  if (move.type === 'place') return t('say.place', { side, to: name(move.to) });
  if (move.type === 'slide') return t('say.slide', { side, from: name(move.from), to: name(move.to) });
  return t('say.capture', { side, at: name(move.at) });
}

const SEAT_NAMES = {
  human: 'player.you',
  computer: 'player.computer',
  remote: 'player.opponent',
} as const;

export function Seat({ state, side, shown }: { state: TableState; side: Side; shown: number }) {
  const t = useT();
  const { record, positions } = state;
  const position = positions[shown] ?? positions[0];
  if (!position) return null;
  const other: Side = side === 0 ? 1 : 0;
  const seat = record.seats[side];
  const shared = record.seats.every((s) => s.kind === 'human');
  const inHand = position.view.reserve[side];
  const onBoard = position.view.points.filter((p) => p === other + 1).length;
  const captured = 9 - position.view.reserve[other] - onBoard;
  const active = !record.result && position.player === side;
  const name = shared ? sideName(t, side) : t(SEAT_NAMES[seat.kind]);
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

export function History({
  state,
  shown,
  onShow,
}: {
  state: TableState;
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

export function Replay({ state, shown, onShow }: { state: TableState; shown: number; onShow: (ply: number) => void }) {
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

/** Opens the list of moves where there is no room for it beside the board. */
export function HistoryButton(props: Parameters<typeof History>[0]) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <span className="narrow-only">
      <IconButton icon="moves" label={t('game.history')} onClick={() => setOpen(true)} />
      <Dialog open={open} title={t('game.history')} className="drawer" onClose={() => setOpen(false)}>
        <div className="drawer-list">
          <History {...props} />
        </div>
        <button type="button" className="button" onClick={() => setOpen(false)}>
          {t('game.close')}
        </button>
      </Dialog>
    </span>
  );
}

export function ViewButtons() {
  const t = useT();
  const { hints, sound } = useSettings();
  return (
    <>
      <IconButton
        icon="hints"
        label={t('game.hints')}
        aria-pressed={hints}
        onClick={() => updateSettings({ hints: !hints })}
      />
      <IconButton
        icon={sound ? 'sound' : 'mute'}
        label={t('game.sound')}
        aria-pressed={sound}
        onClick={() => updateSettings({ sound: !sound })}
      />
    </>
  );
}
