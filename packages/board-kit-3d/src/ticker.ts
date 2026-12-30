export type Ease = (t: number) => number;

export const linear: Ease = (t) => t;
export const outCubic: Ease = (t) => 1 - (1 - t) ** 3;
export const inOut: Ease = (t) => t * t * t * (t * (6 * t - 15) + 10);

interface Tween {
  delay: number;
  elapsed: number;
  readonly duration: number;
  readonly ease: Ease;
  readonly apply: (t: number) => void;
  readonly done: (() => void) | undefined;
}

export interface TweenOptions {
  readonly duration: number;
  readonly delay?: number;
  readonly ease?: Ease;
  readonly apply: (t: number) => void;
  readonly done?: () => void;
}

/** Runs keyed tweens and asks for frames only while there are any. */
export class Ticker {
  private readonly tweens = new Map<string, Tween>();
  private fresh = true;

  constructor(private readonly requestFrame: () => void) {}

  /** Replaces whatever was running under the same key. Zero duration applies at once. */
  run(key: string, { duration, delay = 0, ease = linear, apply, done }: TweenOptions) {
    this.tweens.delete(key);
    if (duration + delay <= 0) {
      apply(1);
      done?.();
    } else {
      if (this.tweens.size === 0) this.fresh = true;
      this.tweens.set(key, { delay, elapsed: 0, duration, ease, apply, done });
    }
    this.requestFrame();
  }

  stop(key: string) {
    this.tweens.delete(key);
  }

  clear() {
    this.tweens.clear();
  }

  get busy() {
    return this.tweens.size > 0;
  }

  tick(delta: number) {
    // After an idle spell the first delta is the whole pause, not a frame.
    const dt = this.fresh ? 1 / 60 : Math.min(delta, 0.1);
    this.fresh = false;
    for (const [key, tween] of [...this.tweens]) {
      if (this.tweens.get(key) !== tween) continue;
      tween.elapsed += dt;
      const t = tween.elapsed - tween.delay;
      if (t < 0) continue;
      const k = tween.duration > 0 ? Math.min(1, t / tween.duration) : 1;
      tween.apply(tween.ease(k));
      if (k === 1 && this.tweens.get(key) === tween) {
        this.tweens.delete(key);
        tween.done?.();
      }
    }
    if (this.busy) this.requestFrame();
  }
}
