import initEngine from '../pkg/wasm_engine.js';

/** Pauses before the second and the third attempt. */
const PAUSES_MS = [400, 1500];

/** Downloads the engine. Mobile connections drop now and then, so it does not give up at once. */
export async function loadEngine(load: () => Promise<unknown> = initEngine): Promise<void> {
  for (const pause of PAUSES_MS) {
    try {
      await load();
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
  await load();
}
