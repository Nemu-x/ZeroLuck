import { Engine, initEngine } from '@zeroluck/engine';
import type { ThinkRequest, ThinkResponse } from './protocol';

const ready = initEngine();
const reply = (message: ThinkResponse) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<ThinkRequest>) => {
  const { id, game, state, level, timeScale } = data;
  try {
    await ready;
    const engine = Engine.fromBytes(game, state);
    const result = engine.searchLevel(level, timeScale);
    const move = result.best;
    result.free();
    engine.free();
    reply(move === undefined ? { id, error: 'no move' } : { id, move });
  } catch (error) {
    reply({ id, error: String(error) });
  }
};
