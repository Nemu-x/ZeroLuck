import type { Side } from '@zeroluck/engine';
import type { Analysis } from '@zeroluck/storage';
import type { Game } from './definition';
import { EMPTY_HAND, freshHand, type Hand, waysOf } from './hand';
import { type Ply, type Position, turnsOf } from './timeline';

/** How much better a side stands. Only `forced` is certain. */
export type Edge = 'even' | 'slight' | 'clear' | 'much' | 'forced';
export interface Standing {
  readonly edge: Edge;
  /** Who stands better. Null if nobody does. */
  readonly side: Side | null;
}

/** From how many thousandths beside the middle each word is used. */
const EDGES = [
  [500, 'forced'],
  [350, 'much'],
  [200, 'clear'],
  [100, 'slight'],
] as const;

export function standingOf(share: number): Standing {
  const lead = share - 500;
  const edge = EDGES.find(([from]) => Math.abs(lead) >= from)?.[1];
  return edge ? { edge, side: lead > 0 ? 0 : 1 } : { edge: 'even', side: null };
}

export interface TurningPoint {
  /** Number of moves played before the one that changed the game. */
  readonly ply: number;
  readonly player: Side;
  readonly text: string;
  readonly before: Standing;
  readonly after: Standing;
}

/** Smaller losses may be the engine's own uncertainty. */
const LOSS = 100;
const MOST = 4;

/**
 * The turns that cost their player most, in the order of the game. A turn the engine
 * would have played too is none, even if it then sees further and likes it less.
 */
export function turningPoints(game: Game, plies: readonly Ply[], { shares, best }: Analysis): TurningPoint[] {
  let start = 0;
  const costly = turnsOf(game, plies).flatMap(({ player, text, end }) => {
    const from = start;
    start = end;
    const [before = 500, after = 500] = [shares[from], shares[end]];
    const loss = player === 0 ? before - after : after - before;
    const wrong = plies.findIndex(({ code }, ply) => ply >= from && ply < end && code !== best[ply]);
    const point = { ply: wrong, player, text, before: standingOf(before), after: standingOf(after) };
    // What the words cannot tell apart is not worth a line.
    const same = point.before.edge === point.after.edge && point.before.side === point.after.side;
    return loss < LOSS || wrong < 0 || same ? [] : [{ loss, point }];
  });
  return costly
    .sort((a, b) => b.loss - a.loss)
    .slice(0, MOST)
    .map(({ point }) => point)
    .sort((a, b) => a.ply - b.ply);
}

export interface Stretch extends Standing {
  readonly from: number;
  readonly to: number;
}

/** The whole line in words: how long each standing lasted. */
export function stretchesOf({ shares }: Analysis): Stretch[] {
  const list: Stretch[] = [];
  shares.forEach((share, ply) => {
    const { edge, side } = standingOf(share);
    const last = list.at(-1);
    if (last?.edge === edge && last.side === side) list[list.length - 1] = { ...last, to: ply };
    else list.push({ edge, side, from: ply, to: ply });
  });
  return list;
}

/** A move marked on the board the way a player would press it. */
export interface Marked {
  readonly selected: number | null;
  readonly picked: readonly number[];
  readonly targets: ReadonlySet<number>;
  readonly showHints: true;
}

/** Boards with more points across than this let a finger aim first, and can show an aim. */
const COARSE = 8;

/** Null for a move without a place on the board, or one that is not possible here. */
export function markOf(game: Game, position: Position, code: number | null): Marked | null {
  const option = position.options.find((o) => o.code === code);
  const presses = option ? game.presses(option.move, position) : [];
  // A choice by name has no place on the board.
  const ways = waysOf(presses.filter((press) => typeof press !== 'number' || !game.choices?.[press]));
  const picked = ways[0]?.slice(0, -1) ?? [];
  // The last press may leave a choice of points, and all of them are marked.
  const targets = new Set(ways.flatMap((way) => way.slice(picked.length, picked.length + 1)));
  const [target] = targets;
  if (target === undefined) return null;
  // Such boards are too full of points to mark one as free, so the move is aimed at.
  const aimed = picked.length === 0 && game.grid(position.view).across > COARSE ? target : null;
  return { selected: picked[0] ?? aimed, picked, targets, showHints: true };
}

/** The hand of somebody about to make this move, with only the last press missing. */
export function handFor(game: Game, position: Position, code: number): Hand {
  const mark = markOf(game, position, code);
  if (!mark) return freshHand(game, position);
  const { picked, selected } = mark;
  const aimed = picked.length === 0 && selected !== null ? { point: selected, code } : null;
  return { ...EMPTY_HAND, picked, aimed };
}
