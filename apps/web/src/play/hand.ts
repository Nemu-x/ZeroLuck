import type { Game, Press } from './definition';
import type { Option, Position } from './timeline';

/** What the player has pressed on the way to a move. */
export interface Hand {
  /** Points pressed so far, the piece first. */
  readonly picked: readonly number[];
  /** A move that waits to be confirmed, because a finger may have missed. */
  readonly aimed: { readonly point: number; readonly code: number } | null;
  /** Why the last press did nothing. */
  readonly notice: string | null;
}

export const EMPTY_HAND: Hand = { picked: [], aimed: null, notice: null };

export type Tap =
  | { readonly type: 'play'; readonly code: number }
  | { readonly type: 'hold' | 'refuse'; readonly hand: Hand };

interface Path {
  readonly code: number;
  readonly points: readonly number[];
}

/** Every way to press a move whose presses may leave a choice of points. */
export const waysOf = (presses: readonly Press[]): readonly (readonly number[])[] =>
  presses.reduce<readonly (readonly number[])[]>(
    (ways, press) => ways.flatMap((way) => (typeof press === 'number' ? [press] : press).map((point) => [...way, point])),
    [[]],
  );

const cache = new WeakMap<Position, readonly Path[]>();
function pathsOf(game: Game, position: Position): readonly Path[] {
  let paths = cache.get(position);
  if (!paths) {
    paths = position.options.flatMap(({ code, move }) => waysOf(game.presses(move, position)).map((points) => ({ code, points })));
    cache.set(position, paths);
  }
  return paths;
}

const starts = (path: Path, points: readonly number[]) => points.every((p, i) => path.points[i] === p);

/**
 * What is in the hand without any press: nothing, or, in the middle of a turn, the
 * one piece that can go on.
 */
export function freshHand(game: Game, position: Position): Hand {
  if (!position.midTurn) return EMPTY_HAND;
  const paths = pathsOf(game, position).filter((p) => p.points.length > 0);
  const first = paths[0]?.points[0];
  const forced = first !== undefined && paths.every((p) => p.points.length > 1 && p.points[0] === first);
  return forced ? { ...EMPTY_HAND, picked: [first] } : EMPTY_HAND;
}

/** The hand after everything that can be put back is back on the board. */
export function putBack(game: Game, position: Position, hand: Hand): Hand {
  const fresh = freshHand(game, position);
  const same = !hand.aimed && !hand.notice && hand.picked.length === fresh.picked.length;
  return same ? hand : fresh;
}

/** Points worth pressing now: pieces that can move, or where the picked one can go. */
export function targetsOf(game: Game, position: Position, hand: Hand): ReadonlySet<number> {
  const { picked } = hand;
  const next = pathsOf(game, position)
    .filter((path) => path.points.length > picked.length && starts(path, picked))
    .map((path) => path.points[picked.length] as number);
  return new Set(next);
}

/** Legal moves that get a button: those without a place on the board, and those a game points out. */
export function buttonsOf(game: Game, position: Position): readonly (Option & { readonly label: string })[] {
  const placeless = new Set(pathsOf(game, position).filter((p) => p.points.length === 0).map((p) => p.code));
  return position.options.flatMap((option) => {
    const label = game.button?.(option.move) ?? (placeless.has(option.code) ? 'turn.end' : undefined);
    return label ? [{ ...option, label }] : [];
  });
}

/** What the player has to choose by name now, in the order of the moves. */
export function choicesOf(game: Game, position: Position, hand: Hand): readonly { readonly point: number; readonly label: string }[] {
  const { choices } = game;
  if (!choices) return [];
  return [...targetsOf(game, position, hand)].flatMap((point) => {
    const label = choices[point];
    return label ? [{ point, label }] : [];
  });
}

/** The point a board shows as picked up. */
export const selectedOf = ({ picked, aimed }: Hand): number | null => aimed?.point ?? picked[0] ?? null;

/**
 * Turns a press on a point into a move, a step towards one, or a reason why not.
 * With `aim`, a move made by a single press has to be confirmed by a second one.
 */
export function tap(game: Game, position: Position, hand: Hand, point: number, aim = false): Tap {
  const { picked, aimed } = hand;
  const hold = (next: readonly number[]): Tap => ({ type: 'hold', hand: { ...EMPTY_HAND, picked: next } });
  const paths = pathsOf(game, position);
  const next = [...picked, point];
  const open = paths.filter((path) => path.points.length > 0 && starts(path, next));
  const complete = open.find((path) => path.points.length === next.length);
  if (complete) {
    if (!aim || picked.length > 0 || aimed?.point === point) return { type: 'play', code: complete.code };
    return { type: 'hold', hand: { ...EMPTY_HAND, aimed: { point, code: complete.code } } };
  }
  if (open.length > 0) return hold(next);
  const fresh = freshHand(game, position).picked;
  if (picked.length > fresh.length && point === picked.at(-1)) return hold(picked.slice(0, -1));
  if (picked.length > 0 && paths.some((path) => path.points.length > 1 && path.points[0] === point)) {
    return hold([point]);
  }
  return { type: 'refuse', hand: { ...hand, notice: game.refusal(position, picked, point) } };
}
