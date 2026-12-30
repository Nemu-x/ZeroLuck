import { Engine, loadEngine } from '@zeroluck/engine';
import type { ThinkRequest, ThinkResponse } from './protocol';

const ready = loadEngine();
const reply = (message: ThinkResponse) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<ThinkRequest>) => {
  const { id, game, state, level } = data;
  try {
    await ready;
    const engine = Engine.fromBytes(game, state);
    const result = engine.searchLevel(level);
    const move = result.best;
    result.free();
    engine.free();
    reply(move === undefined ? { id, error: 'no move' } : { id, move });
  } catch (error) {
    reply({ id, error: String(error) });
  }
};
