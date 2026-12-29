import {
  decodeMorrisMove,
  Engine,
  MORRIS_MILLS,
  type MorrisMove,
  type MorrisView,
  parseMorrisView,
  type Side,
} from '@zeroluck/engine';
import type { GameRecord, GameResult } from '@zeroluck/storage';

export interface Option {
  readonly code: number;
  readonly move: MorrisMove;
}

export interface Position {
  readonly view: MorrisView;
  readonly player: Side;
  readonly options: readonly Option[];
  /** Set when the rules ended the game here. */
  readonly result: GameResult | null;
  readonly lastMove: MorrisMove | null;
  readonly closedMill: readonly number[];
}

export interface Ply {
  readonly code: number;
  readonly player: Side;
  readonly move: MorrisMove;
  readonly notation: string;
}

export function parseOutcome(text: string): GameResult | null {
  const [kind, a = '', b = ''] = text.split(':');
  if (kind === 'win') return { winner: a === '0' ? 0 : 1, reason: b };
  if (kind === 'draw') return { winner: null, reason: a };
  return null;
}

function millsThrough(point: number, view: MorrisView): number[] {
  const owner = view.points[point];
  const closed = MORRIS_MILLS.filter(
    (mill) => mill.includes(point) && mill.every((p) => view.points[p] === owner),
  );
  return [...new Set(closed.flat())];
}

function read(engine: Engine, lastMove: MorrisMove | null): Position {
  const view = parseMorrisView(engine.view());
  const landed = lastMove && lastMove.type !== 'capture' ? lastMove.to : null;
  return {
    view,
    player: engine.player as Side,
    options: Array.from(engine.legalMoves(), (code) => ({ code, move: decodeMorrisMove(code) })),
    result: parseOutcome(engine.outcome),
    lastMove,
    closedMill: view.capturing && landed !== null ? millsThrough(landed, view) : [],
  };
}

/** A line of play with every position along it. `positions[n]` is after n moves. */
export class Timeline {
  readonly #engine: Engine;
  plies: readonly Ply[] = [];
  positions: readonly Position[];

  constructor(engine: Engine) {
    this.#engine = engine;
    this.positions = [read(engine, null)];
  }

  /** Null if any move is illegal: a damaged save is never shown as a game. */
  static replay(variant: GameRecord['variant'], moves: readonly number[]): Timeline | null {
    const timeline = new Timeline(new Engine('morris', variant));
    return moves.every((code) => timeline.play(code)) ? timeline : null;
  }

  get current(): Position {
    return this.positions.at(-1) as Position;
  }

  play(code: number): boolean {
    const player = this.current.player;
    if (!this.#engine.apply(code)) return false;
    const move = decodeMorrisMove(code);
    const notation = this.#engine.notation(code) ?? '';
    this.plies = [...this.plies, { code, player, move, notation }];
    this.positions = [...this.positions, read(this.#engine, move)];
    return true;
  }

  serialize(): Uint8Array {
    return this.#engine.serialize();
  }
}

/** Rebuilds a saved game and checks that its result is what the rules say. */
export function rebuild(record: GameRecord): Timeline | null {
  const timeline = Timeline.replay(record.variant, record.moves);
  if (!timeline) return null;
  const byRules = timeline.current.result;
  const { result, seats } = record;
  if (byRules) {
    return result?.winner === byRules.winner && result.reason === byRules.reason ? timeline : null;
  }
  const online = seats.some((s) => s.kind === 'remote');
  // Online games are kept once they are over: nobody could continue them from here.
  if (!result) return online ? null : timeline;
  const agreed = online && ['agreement', 'mutual-resignation'].includes(result.reason);
  return (result.winner === null ? agreed : result.reason === 'resign') ? timeline : null;
}

export interface Turn {
  readonly player: Side;
  /** Move and capture of one turn read together, such as `d6-d5xf4`. */
  readonly text: string;
  /** Number of moves played once this turn is over. */
  readonly end: number;
}

export function turnsOf(plies: readonly Ply[]): Turn[] {
  const turns: Turn[] = [];
  plies.forEach((ply, i) => {
    const last = turns.at(-1);
    if (last?.player === ply.player && ply.move.type === 'capture') {
      turns[turns.length - 1] = { ...last, text: last.text + ply.notation, end: i + 1 };
    } else {
      turns.push({ player: ply.player, text: ply.notation, end: i + 1 });
    }
  });
  return turns;
}
