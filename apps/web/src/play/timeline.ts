import { Engine, type Side } from '@zeroluck/engine';
import type { GameRecord, GameResult } from '@zeroluck/storage';
import type { Game } from './definition';

export interface Option<M = unknown> {
  readonly code: number;
  readonly move: M;
}

export interface Position<V = unknown, M = unknown> {
  readonly view: V;
  readonly player: Side;
  readonly options: readonly Option<M>[];
  /** Set when the rules ended the game here. */
  readonly result: GameResult | null;
  readonly lastMove: M | null;
  /** The player on move has already acted in this turn. */
  readonly midTurn: boolean;
}

export interface Ply<M = unknown> {
  readonly code: number;
  readonly player: Side;
  readonly move: M;
  readonly notation: string;
}

export function parseOutcome(text: string): GameResult | null {
  const [kind, a = '', b = ''] = text.split(':');
  if (kind === 'win') return { winner: a === '0' ? 0 : 1, reason: b };
  if (kind === 'draw') return { winner: null, reason: a };
  return null;
}

function read(game: Game, engine: Engine, view: unknown, last: Ply | null): Position {
  const player = engine.player as Side;
  const codes = engine.legalMoves();
  let options: readonly Option[] | undefined;
  return {
    view,
    player,
    // Decoded on demand: a long game has many positions nobody will ask about.
    get options() {
      return (options ??= Array.from(codes, (code) => ({ code, move: game.decodeMove(code, view) })));
    },
    result: parseOutcome(engine.outcome),
    lastMove: last?.move ?? null,
    midTurn: last?.player === player,
  };
}

/** A line of play with every position along it. `positions[n]` is after n moves. */
export class Timeline<V = unknown, M = unknown> {
  readonly #game: Game;
  #engine: Engine;
  readonly #start: Uint8Array;
  plies: readonly Ply<M>[] = [];
  positions: readonly Position<V, M>[];

  constructor(game: Game, engine: Engine) {
    this.#game = game;
    this.#start = engine.serialize();
    this.#engine = engine;
    this.positions = [this.#read(this.#view(), null)];
  }

  /** Null if any move is illegal: a damaged save is never shown as a game. */
  static replay(game: Game, variant: string, moves: readonly number[]): Timeline | null {
    if (!game.variants.includes(variant)) return null;
    const timeline = new Timeline(game, new Engine(game.id, variant));
    return moves.every((code) => timeline.play(code)) ? timeline : null;
  }

  get current(): Position<V, M> {
    return this.positions.at(-1) as Position<V, M>;
  }

  play(code: number): boolean {
    const { player, view } = this.current;
    if (!this.#engine.apply(code)) return false;
    const after = this.#view();
    const move = this.#game.decodeMove(code, view, after) as M;
    const ply = { code, player, move, notation: this.#engine.notation(code) ?? '' };
    this.plies = [...this.plies, ply];
    this.positions = [...this.positions, this.#read(after, ply)];
    return true;
  }

  /** Goes back to the position after the first `ply` moves. */
  takeBack(ply: number): void {
    this.plies = this.plies.slice(0, ply);
    this.positions = this.positions.slice(0, ply + 1);
    this.#engine.free();
    this.#engine = Engine.fromBytes(this.#game.id, this.#start);
    for (const { code } of this.plies) this.#engine.apply(code);
  }

  /** A sensible move for the side on move, found quickly. */
  suggest(): number | undefined {
    return this.#engine.search(4, 5_000, 500).best;
  }

  serialize(): Uint8Array {
    return this.#engine.serialize();
  }

  #view(): unknown {
    return this.#game.parseView(this.#engine.view());
  }

  #read(view: unknown, last: Ply | null): Position<V, M> {
    return read(this.#game, this.#engine, view, last) as Position<V, M>;
  }
}

/** How a move is written. It need not be possible anywhere in particular. */
export function notationOf(game: Game, code: number): string {
  const engine = new Engine(game.id, game.variants[0]);
  const text = engine.notation(code) ?? '';
  engine.free();
  return text;
}

/** Rebuilds a saved game and checks that its result is what the rules say. */
export function rebuild(game: Game, record: GameRecord): Timeline | null {
  if (record.game !== game.id || record.rules !== game.ruleset) return null;
  const timeline = Timeline.replay(game, record.variant, record.moves);
  if (!timeline) return null;
  const byRules = timeline.current.result;
  const { result, seats } = record;
  if (byRules) {
    return result?.winner === byRules.winner && result.reason === byRules.reason ? timeline : null;
  }
  const online = seats.some((s) => s.kind === 'remote');
  // Online games are kept once they are over: nobody could continue them from here.
  if (!result) return online ? null : timeline;
  if (result.reason === 'time') return timeRanOut(record, timeline.current.player) ? timeline : null;
  const agreed = online && ['agreement', 'mutual-resignation'].includes(result.reason);
  return (result.winner === null ? agreed : result.reason === 'resign') ? timeline : null;
}

/** Only the player on move can run out of time, and the saved clock has to say so. */
const timeRanOut = ({ clock, result }: GameRecord, player: Side): boolean =>
  clock?.left[player] === 0 && result?.winner === 1 - player;

/** Only the last position of a game, for pictures of it. The start if a move is illegal. */
export function latestView(game: Game, variant: string, moves: readonly number[]): unknown {
  const name = game.variants.includes(variant) ? variant : game.variants[0];
  let engine = new Engine(game.id, name);
  if (!moves.every((code) => engine.apply(code))) {
    engine.free();
    engine = new Engine(game.id, name);
  }
  const view = game.parseView(engine.view());
  engine.free();
  return view;
}

export interface Turn {
  readonly player: Side;
  /** All actions of one turn read together, such as `d6-d5xf4`. */
  readonly text: string;
  /** Number of moves played once this turn is over. */
  readonly end: number;
}

export function turnsOf(game: Game, plies: readonly Ply[]): Turn[] {
  const turns: Turn[] = [];
  let parts: string[] = [];
  plies.forEach(({ player, notation }, i) => {
    if (turns.at(-1)?.player === player) turns.pop();
    else parts = [];
    parts.push(notation);
    turns.push({ player, text: game.turnText?.(parts) ?? parts.join(''), end: i + 1 });
  });
  return turns;
}

/**
 * How many moves remain if the latest turn by one of `players` is taken back. An
 * unfinished turn counts. Null if there is none.
 */
export function beforeTurn(plies: readonly Ply[], players: readonly Side[]): number | null {
  const last = plies.findLastIndex((ply) => players.includes(ply.player));
  if (last < 0) return null;
  const { player } = plies[last] as Ply;
  return plies.slice(0, last).findLastIndex((ply) => ply.player !== player) + 1;
}

/** The actions of the latest turn. */
export function lastTurn(plies: readonly Ply[]): readonly Ply[] {
  const player = plies.at(-1)?.player;
  return plies.slice(plies.findLastIndex((ply) => ply.player !== player) + 1);
}
