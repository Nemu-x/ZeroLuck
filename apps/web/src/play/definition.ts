import type { BoardProps, Look, Quality, Side } from '@zeroluck/engine';
import type { GameTranslate, Locale, Messages } from '@zeroluck/localization';
import type { ComponentType, ReactNode } from 'react';
import type { Lesson } from './lesson';
import type { Position } from './timeline';

export type Sound = 'place' | 'slide' | 'capture' | 'chime';

/** The surroundings of a 3D board. */
export type Room = 'dark' | 'light' | 'oled';

export type Press = number | readonly number[];

export interface Grid {
  /** Names of the points, as the engine's notation has them. */
  readonly names: readonly string[];
  /** Points along the longer side. If a finger covers more than one, it aims first. */
  readonly across: number;
}

export interface TableBoardProps<V, M> extends BoardProps<V, M> {
  /** All points pressed so far on the way to a move. `selected` is only the first. */
  readonly picked: readonly number[];
}

/**
 * Everything the app needs to know about a game. The screens, saving, statistics
 * and online play work from this alone and never ask which game it is.
 *
 * `V` is what a board draws and `M` a decoded move. docs/contributing-games.md
 * explains how to add a game and lists the texts each one has to bring.
 */
export interface Definition<V, M> {
  /** As the engine calls it. Also the first part of its addresses. */
  readonly id: string;
  /** Saved games and online matches under another version are refused. */
  readonly ruleset: string;
  /** Names of the rule variants, in the order the setup page offers them. */
  readonly variants: readonly [string, ...string[]];
  /** The variant chosen beforehand, which may depend on the room there is. The first one if omitted. */
  readonly suggested?: (narrow: boolean) => string;
  readonly texts: Readonly<Record<Locale, Messages>>;
  /** The sides play different roles, so statistics count them apart. */
  readonly asymmetric: boolean;

  readonly parseView: (bytes: Uint8Array) => V;
  /**
   * `before` is what the board showed when the move was made. `after` is what it
   * showed then, and is missing for moves that are only possible.
   */
  readonly decodeMove: (code: number, before: V, after?: V) => M;

  /**
   * The points to press, in order, to make a move: `[to]`, `[from, to]`, or more
   * if two moves would otherwise look the same. A list among them stands for one
   * press on any of its points. Empty for a move that has no place on the board, such
   * as ending the turn: it gets a button, see `button`.
   */
  readonly presses: (move: M, position: Position<V, M>) => readonly Press[];
  /**
   * Presses that are not points of the board but a choice with a name, such as what a
   * pawn turns into: text keys by number, beyond the numbers of all points. When one of
   * them comes next, the player gets buttons.
   */
  readonly choices?: Readonly<Record<number, string>>;
  /** Text key of the button for a move without presses, or for one that is easy to miss on the board. */
  readonly button?: (move: M) => string | undefined;
  /** What the player on move is asked to do: `turn.<this>` and `turn.<this>.text`. */
  readonly prompt: (position: Position<V, M>, picked: readonly number[], variant: string) => string;
  /** Why a press on `point` does nothing: `notice.<this>`. */
  readonly refusal: (position: Position<V, M>, picked: readonly number[], point: number) => string;

  /** What a beginner might overlook in this position: `warning.<this>`. */
  readonly warning?: (position: Position<V, M>, variant: string) => string | undefined;

  readonly sound: (after: Position<V, M>) => Sound;
  /** One action in words, for screen readers. `side` is the name of the mover, `view` the position after it. */
  readonly say: (t: GameTranslate, side: string, move: M, view: V) => string;
  /** Joins the notations of all actions of one turn. Without it they are simply joined. */
  readonly turnText?: (notations: readonly string[]) => string;

  /** The board under a view. Always the same object if all boards of the game are alike. */
  readonly grid: (view: V) => Grid;
  readonly Board: ComponentType<TableBoardProps<V, M>>;
  /** Null until there is one. Pass it through `lazy`, so that it loads on first use. */
  readonly Board3D: ComponentType<TableBoardProps<V, M> & { readonly quality: Quality; readonly theme: Room; readonly look: Look }> | null;
  /** A small still picture of a position. */
  readonly Diagram: ComponentType<{ readonly view: V }>;
  /** The piece that stands for a side. The two must differ in more than colour. */
  readonly Piece: ComponentType<{ readonly side: Side }>;
  /** What a side has in hand or has captured, shown beside its name. */
  readonly Tray: ComponentType<{ readonly view: V; readonly side: Side }> | null;

  /** Sections of the rules page: `rules.<key>` and `rules.<key>.text`. */
  readonly rules: readonly { readonly key: string; readonly picture?: ReactNode }[];
  readonly lessons: readonly Lesson<V, M>[];
}

/** A game whose view and moves only its own code understands. */
export type Game = Definition<unknown, unknown>;

/** Checks a definition against its own types and then hides them from the app. */
export const defineGame = <V, M>(definition: Definition<V, M>): Game => definition as unknown as Game;
