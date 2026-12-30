/** What a frame may take of its interval to reach the screen: one refresh at 120 Hz. */
const SLACK_MS = 8;

/**
 * Passes requests for frames on, but no more often than `fps`. The first one after a
 * pause waits like the others, which nobody can see.
 */
export function paced(draw: () => void, fps: number | null) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    request: () => {
      if (fps === null) return draw();
      timer ??= setTimeout(() => {
        timer = undefined;
        draw();
      }, 1000 / fps - SLACK_MS);
    },
    stop: () => clearTimeout(timer),
  };
}
