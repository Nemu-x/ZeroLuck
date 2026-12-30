import { Engine, loadEngine } from '@zeroluck/engine';
import type { JudgeRequest, JudgeResponse, ThinkRequest, ThinkResponse } from './protocol';

const ready = loadEngine();
const reply = (message: ThinkResponse | JudgeResponse) => self.postMessage(message);

async function judge({ game, variant, moves }: JudgeRequest): Promise<void> {
  try {
    await ready;
    const engine = new Engine(game, variant);
    const codes = Uint32Array.from(moves);
    for (let ply = codes.length; ply >= 0; ply--) {
      const { best = null, share } = engine.judge(codes.subarray(0, ply));
      reply({ ply, best, share });
    }
    engine.free();
  } catch (error) {
    reply({ error: String(error) });
  }
}

self.onmessage = async ({ data }: MessageEvent<ThinkRequest | JudgeRequest>) => {
  if ('moves' in data) return judge(data);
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
