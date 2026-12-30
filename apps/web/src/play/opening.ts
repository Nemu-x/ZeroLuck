import { Engine } from '@zeroluck/engine';
import type { Opening } from '@zeroluck/storage';
import type { Game } from './definition';

export const MAX_SEED = 9_999;
const PLIES = 4;

/** Mixes a number well enough that neighbours have nothing in common. The same everywhere, for ever. */
function mix(x: number): number {
  let h = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * The first moves of a game the computer plays against itself. It always answers a
 * position in the same way, so without them there would be one game for two levels.
 * No chance is involved: the number alone decides.
 */
export function openingOf(game: Game, variant: string, seed: number): { opening: Opening; moves: number[] } {
  const engine = new Engine(game.id, variant);
  const moves: number[] = [];
  for (let ply = 0; ply < PLIES; ply++) {
    const legal = engine.legalMoves();
    const code = legal[mix(seed * 31 + ply + 1) % legal.length];
    if (code === undefined || !engine.apply(code)) break;
    if (engine.outcome !== 'ongoing') break;
    moves.push(code);
  }
  engine.free();
  return { opening: { seed, plies: moves.length }, moves };
}
