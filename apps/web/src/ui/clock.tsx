import { type ClockView, leftAfter, type Side } from '@zeroluck/clock';
import { useEffect, useState } from 'react';
import { useGame } from '../app/game';
import { sideName } from '../app/labels';
import { playSound } from '../app/sound';
import type { TableState } from '../play/controller';
import { Icon } from './icons';

/** From here on the clock warns. */
export const LOW_MS = 20_000;
/** What screen readers hear. Everything between would only be noise. */
const MILESTONES_MS = [60_000, LOW_MS, 10_000] as const;

/** Shows 0:00 only once nothing at all is left. */
export function formatTime(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const two = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}

const leftNow = ({ left, at, running }: ClockView, side: Side, now: number): number =>
  Math.max(0, left[side] - (running === side ? Math.max(0, now - at) : 0));

/** Looks at the time whenever the second it shows is over. A late look is still right. */
function useLeft(clock: ClockView, side: Side): number {
  const [now, setNow] = useState(clock.at);
  useEffect(() => {
    if (clock.running !== side) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      const left = leftNow(clock, side, performance.now());
      if (left > 0) timer = setTimeout(look, (left % 1000 || 1000) + 1);
    };
    const look = () => {
      setNow(performance.now());
      wait();
    };
    wait();
    return () => clearTimeout(timer);
  }, [clock, side]);
  return leftNow(clock, side, now);
}

function Face({ clock, side, over }: { clock: ClockView; side: Side; over: boolean }) {
  const { t } = useGame();
  const left = useLeft(clock, side);
  const low = left < LOW_MS && !over;
  const time = formatTime(left);
  const names = ['clock', clock.running === side && 'running', low && 'low'];
  return (
    <span className={names.filter(Boolean).join(' ')} role="timer" aria-label={t('clock.left', { time })}>
      {low && <Icon name="hourglass" />}
      <span>{time}</span>
    </span>
  );
}

/** What a player has left, or had left at an earlier position of a finished game. */
export function PlayerClock({ state, side, shown }: { state: TableState; side: Side; shown: number }) {
  const { clock, plies, record } = state;
  if (!clock) return null;
  const { control, lefts } = clock;
  const then = shown < plies.length;
  const left = then ? leftAfter(control, plies.map((ply) => ply.player), lefts, shown) : clock.left;
  return <Face clock={{ ...clock, left }} side={side} over={record.result !== null} />;
}

/** Tells the players at this device when their time gets short: in words, and with a quiet sound. */
export function ClockVoice({ state: { clock, record, plies } }: { state: TableState }) {
  const { t } = useGame();
  const [said, setSaid] = useState<{ readonly ply: number; readonly seconds: number } | null>(null);
  const side = clock?.running ?? null;
  const mine = side !== null && record.seats[side].kind === 'human';
  const ply = plies.length;
  useEffect(() => {
    if (!clock || side === null || !mine) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      const left = leftNow(clock, side, performance.now());
      const next = MILESTONES_MS.find((ms) => ms < left);
      if (next === undefined) return;
      timer = setTimeout(() => {
        setSaid({ ply, seconds: next / 1000 });
        if (next <= LOW_MS) playSound('low');
        wait();
      }, left - next);
    };
    wait();
    return () => clearTimeout(timer);
  }, [clock, side, mine, ply]);
  if (!clock) return null;
  const shared = record.seats.every((s) => s.kind === 'human');
  const words = said && side !== null && said.ply === ply ? t('clock.say', { count: said.seconds }) : '';
  return (
    <p className="sr-only" role="status">
      {words && shared && side !== null ? `${sideName(t, side)}: ${words}` : words}
    </p>
  );
}
