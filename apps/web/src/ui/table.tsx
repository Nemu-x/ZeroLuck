import type { Side } from '@zeroluck/engine';
import type { GameTranslate } from '@zeroluck/localization';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { type GameContextValue, useGame } from '../app/game';
import { useT } from '../app/i18n';
import { sideName } from '../app/labels';
import { updateSettings, useSettings } from '../app/settings';
import type { TableInput, TableState } from '../play/controller';
import { buttonsOf, choicesOf } from '../play/hand';
import { lastTurn, type Position, turnsOf } from '../play/timeline';
import { PlayerClock } from './clock';
import { Dialog, IconButton, Switch } from './controls';
import { LookPicker } from './LookPicker';

export interface Prompt {
  readonly title: string;
  readonly text: string;
}

/** What the player to move can do. */
export function movePrompt({ game, t }: GameContextValue, { record, positions, hand }: TableState): Prompt {
  const position = positions.at(-1) as Position;
  if (hand.aimed) {
    const point = game.grid(position.view).names[hand.aimed.point] ?? '';
    return { title: t('turn.aim', { point }), text: t('turn.aim.text') };
  }
  const step = game.prompt(position, hand.picked, record.variant);
  return { title: t(`turn.${step}`), text: t(hand.notice ? `notice.${hand.notice}` : `turn.${step}.text`) };
}

/** Buttons for a choice that has no place on the board. */
export function ChoiceButtons({ choices, onPress }: { choices: ReturnType<typeof choicesOf>; onPress: (point: number) => void }) {
  const { t } = useGame();
  return (
    <div className="row choices">
      {choices.map(({ point, label }, i) => (
        // The board has just been pressed, and there is nothing else to do now.
        <button key={point} type="button" className={i === 0 ? 'button primary' : 'button'} autoFocus={i === 0} onClick={() => onPress(point)}>
          {t(label)}
        </button>
      ))}
    </div>
  );
}

/** Moves that are played with a button: confirming an aimed one, or ending the turn. */
export function MoveButtons({ state, input }: { state: TableState; input: TableInput }) {
  const { game, t } = useGame();
  const { aimed } = state.hand;
  if (!state.canAct) return null;
  const position = state.positions.at(-1) as Position;
  const choices = choicesOf(game, position, state.hand);
  if (choices.length > 0) return <ChoiceButtons choices={choices} onPress={(point) => input.press(point)} />;
  const all = buttonsOf(game, position);
  const confirm = all.find(({ code }) => code === aimed?.code)?.label ?? 'turn.aim.action';
  const buttons = all.filter(({ code }) => code !== aimed?.code);
  if (!aimed && buttons.length === 0) return null;
  return (
    <div className="row">
      {aimed && (
        <button type="button" className="button primary" onClick={() => input.act(aimed.code)}>
          {t(confirm)}
        </button>
      )}
      {buttons.map(({ code, label }) => (
        <button key={code} type="button" className="button" onClick={() => input.act(code)}>
          {t(label)}
        </button>
      ))}
    </div>
  );
}

/** The last turn in words, for screen readers. */
export function sayLastTurn({ game, t }: GameContextValue, { plies, positions }: TableState): string[] {
  const turn = lastTurn(plies);
  // One position more than moves, so these are the ones after each action.
  const after = positions.slice(positions.length - turn.length);
  return turn.map(({ player, move }, i) => game.say(t, sideName(t, player), move, after[i]?.view));
}

/** Who is to move, for a board two people share. */
export const sayMover = (t: GameTranslate, player: Side): string =>
  t(player === 0 ? 'game.first.moves' : 'game.second.moves');

const SEAT_NAMES = {
  human: 'player.you',
  computer: 'player.computer',
  remote: 'player.opponent',
} as const;

export function Seat({ state, side, shown }: { state: TableState; side: Side; shown: number }) {
  const { game, t } = useGame();
  const { record, positions } = state;
  const position = positions[shown] ?? positions[0];
  if (!position) return null;
  const seat = record.seats[side];
  // Two people at one device, or two computers: the sides are all there is to tell them apart.
  const shared = record.seats[0].kind === record.seats[1].kind;
  const active = !record.result && position.player === side;
  const name = shared ? sideName(t, side) : t(SEAT_NAMES[seat.kind]);
  const detail =
    seat.kind === 'computer' ? t(`level.${seat.level}`) : shared ? '' : sideName(t, side);
  const timed = state.clock !== null;
  return (
    <section className={active ? 'seat active' : 'seat'} aria-label={name}>
      <game.Piece side={side} />
      <div className="seat-name">
        <strong>{name}</strong>
        {detail && <small>{detail}</small>}
      </div>
      {active && <span className={timed ? 'sr-only' : 'to-move'}>{t('player.toMove')}</span>}
      {game.Tray && <game.Tray view={position.view} side={side} />}
      <PlayerClock state={state} side={side} shown={shown} />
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
  const { game, t } = useGame();
  const turns = useMemo(() => turnsOf(game, state.plies), [game, state.plies]);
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

export function Replay({
  state,
  shown,
  onShow,
  note = '',
}: {
  state: TableState;
  shown: number;
  onShow: (ply: number) => void;
  /** Said with the position, such as who stands better. */
  note?: string;
}) {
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
        aria-valuetext={[where, ply?.notation, note].filter(Boolean).join(', ')}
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
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="look" label={t('look.title')} onClick={() => setOpen(true)} />
      <Dialog open={open} title={t('look.title')} className="drawer look" onClose={() => setOpen(false)}>
        <LookPicker />
        <Switch label={t('settings.hints')} checked={hints} onChange={(on) => updateSettings({ hints: on })} />
        <button type="button" className="button primary" onClick={() => setOpen(false)}>
          {t('look.done')}
        </button>
      </Dialog>
      <IconButton
        icon={sound ? 'sound' : 'mute'}
        label={t('game.sound')}
        aria-pressed={sound}
        onClick={() => updateSettings({ sound: !sound })}
      />
    </>
  );
}
