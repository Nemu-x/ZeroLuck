import { isLeft, parseControl, type TimeControl } from '@zeroluck/clock';
import { flag, integer, list, nullable, object, oneOf, text } from './schema';
import type { Check, Infer } from './schema';

/** Version 2 added clocks. */
export const PROTOCOL_VERSION = 2;
export const MAX_MOVES = 8192;
/** Only `sync` carries lists of moves and times, so everything else stays small. */
export const MAX_SYNC_LENGTH = 192 * 1024;
export const MAX_MESSAGE_LENGTH = 2048;

const token = text(/^[\w-]{1,64}$/);
const name = text(/^[\w.-]{1,32}$/);
const outcome = text(/^[\w:. -]{1,64}$/);
const count = integer(0xffff_ffff);
const ply = integer(MAX_MOVES);
const code = integer(0xffff_ffff);
const side = oneOf(0, 1);
/** Milliseconds a player has left. */
const left: Check<number> = isLeft;
const control: Check<TimeControl> = (v): v is TimeControl =>
  parseControl(v) !== null && Object.keys(v as object).length === 2;

const head = <const T extends string>(t: T) => ({ v: oneOf(PROTOCOL_VERSION), t: oneOf(t) });
/** `seq` numbers the reliable messages of one sender on one link. */
const reliable = <const T extends string>(t: T) => ({ ...head(t), link: token, seq: count });

export const sidePreference = oneOf(0, 1, 'random');
export const offerKind = oneOf('draw', 'undo', 'rematch');
export const fields = { token, name, count, ply, code, side, left, control };

const schemas = {
  hello: object({
    ...head('hello'),
    role: oneOf('host', 'guest'),
    nonce: token,
    /** Grows with every new nonce, so that a late hello can be told from a new one. */
    attempt: count,
    gameId: name,
    rulesetVersion: name,
    matchId: nullable(token),
    paired: flag,
  }),
  'hello-ack': object({ ...head('hello-ack'), nonce: token, echo: token, proof: nullable(token) }),
  config: object({
    ...reliable('config'),
    matchId: token,
    variant: name,
    hostSide: sidePreference,
    /** Null without clocks. */
    clock: nullable(control),
    commitment: token,
    playerSecret: token,
  }),
  ready: object({
    ...reliable('ready'),
    matchId: token,
    seed: token,
    playerSecret: token,
    stateHash: token,
  }),
  start: object({
    ...reliable('start'),
    matchId: token,
    seed: token,
    hostSide: side,
    stateHash: token,
    resume: flag,
  }),
  sync: object({
    ...reliable('sync'),
    matchId: token,
    round: count,
    undos: count,
    moves: list(code, MAX_MOVES),
    /** What was left after each move. Empty without clocks. */
    lefts: list(left, MAX_MOVES),
    /** What the sender has left now. */
    left: nullable(left),
    resigned: flag,
    timedOut: flag,
    drawn: flag,
    stateHash: token,
  }),
  synced: object({
    ...reliable('synced'),
    round: count,
    undos: count,
    ply,
    stateHash: token,
    outcome,
  }),
  move: object({
    ...reliable('move'),
    matchId: token,
    round: count,
    ply,
    code,
    prevHash: token,
    stateHash: token,
    /** What the sender has left after this move. */
    left: nullable(left),
  }),
  offer: object({
    ...reliable('offer'),
    round: count,
    id: token,
    kind: offerKind,
    ply,
    toPly: nullable(ply),
  }),
  answer: object({ ...reliable('answer'), round: count, id: token, accept: flag }),
  commit: object({
    ...reliable('commit'),
    round: count,
    id: token,
    applied: flag,
    ply,
    stateHash: token,
  }),
  resign: object({ ...reliable('resign'), round: count, ply }),
  /** My own time has run out. */
  flag: object({ ...reliable('flag'), round: count, ply }),
  result: object({
    ...reliable('result'),
    matchId: token,
    round: count,
    outcome,
    ply,
    stateHash: token,
  }),
  ack: object({ ...head('ack'), link: token, seq: count, ply, stateHash: token }),
  ping: object({ ...head('ping'), link: token, id: count }),
  pong: object({ ...head('pong'), link: token, id: count }),
  error: object({
    ...head('error'),
    link: nullable(token),
    code: oneOf('seat-taken', 'illegal-move', 'desync', 'left', 'peer-misbehaving'),
  }),
};

type Schemas = typeof schemas;
export type MessageOf<T extends keyof Schemas> = Infer<Schemas[T]>;
export type Message = { [T in keyof Schemas]: MessageOf<T> }[keyof Schemas];
export type ReliableMessage = Extract<Message, { seq: number; link: string }> extends infer M
  ? Exclude<M, { t: 'ack' }>
  : never;
export type ReliableType = ReliableMessage['t'];
export type Body<T extends keyof Schemas> = Omit<MessageOf<T>, 'v' | 't' | 'link' | 'seq'>;
export type ErrorCode = MessageOf<'error'>['code'];

export type Parsed =
  | { readonly ok: true; readonly message: Message }
  | { readonly ok: false; readonly error: 'malformed' | 'oversized' | 'protocol-version' };

export function parseMessage(data: unknown): Parsed {
  if (typeof data !== 'string') return { ok: false, error: 'malformed' };
  if (data.length > MAX_SYNC_LENGTH) return { ok: false, error: 'oversized' };
  let raw: { v?: unknown; t?: unknown } | null;
  try {
    raw = JSON.parse(data) as typeof raw;
  } catch {
    return { ok: false, error: 'malformed' };
  }
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'malformed' };
  if (raw.t !== 'sync' && data.length > MAX_MESSAGE_LENGTH) return { ok: false, error: 'oversized' };
  // Every version must keep `v` and `t: 'hello'`, so that a mismatch can be told from junk.
  if (raw.t === 'hello' && Number.isInteger(raw.v) && raw.v !== PROTOCOL_VERSION) {
    return { ok: false, error: 'protocol-version' };
  }
  const known = typeof raw.t === 'string' && Object.hasOwn(schemas, raw.t);
  if (!known || !schemas[raw.t as keyof Schemas](raw)) return { ok: false, error: 'malformed' };
  return { ok: true, message: raw as Message };
}
