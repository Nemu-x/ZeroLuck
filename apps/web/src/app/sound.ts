import type { GameEvent } from '../play/controller';
import { getSettings } from './settings';

let context: AudioContext | null = null;
let noise: AudioBuffer | null = null;

/** A fixed burst of noise: the grain of wood touching stone. */
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate / 5, ctx.sampleRate);
  const data = noise.getChannelData(0);
  let seed = 0x2f6e2b1;
  for (let i = 0; i < data.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = seed / 0x80000000;
  }
  return noise;
}

function fade(ctx: AudioContext, at: number, volume: number, length: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(ctx.destination);
  return gain;
}

function tone(ctx: AudioContext, delay: number, pitch: number, volume: number, length: number): void {
  const at = ctx.currentTime + delay;
  const wave = ctx.createOscillator();
  wave.type = 'triangle';
  wave.frequency.value = pitch;
  wave.connect(fade(ctx, at, volume, length));
  wave.start(at);
  wave.stop(at + length);
}

function knock(ctx: AudioContext, pitch: number, volume: number, length: number): void {
  const at = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = pitch * 6;
  filter.Q.value = 1.4;
  source.connect(filter).connect(fade(ctx, at, volume, length));
  source.start(at, 0, length);
  tone(ctx, 0, pitch, volume * 0.8, length * 1.4);
}

const chord = (ctx: AudioContext, pitches: number[], step: number, length: number) =>
  pitches.forEach((pitch, i) => tone(ctx, i * step, pitch, 0.12, length));

const VOICES: Record<GameEvent | 'low', (ctx: AudioContext) => void> = {
  place: (ctx) => knock(ctx, 210, 0.4, 0.09),
  slide: (ctx) => knock(ctx, 150, 0.3, 0.14),
  capture: (ctx) => knock(ctx, 95, 0.5, 0.18),
  refused: (ctx) => tone(ctx, 0, 130, 0.1, 0.12),
  chime: (ctx) => {
    knock(ctx, 210, 0.4, 0.09);
    chord(ctx, [523, 784], 0.08, 0.4);
  },
  /** Little time left. */
  low: (ctx) => chord(ctx, [880, 880], 0.16, 0.12),
  won: (ctx) => chord(ctx, [392, 523, 659, 784], 0.11, 0.7),
  lost: (ctx) => chord(ctx, [330, 277, 220], 0.16, 0.7),
  drawn: (ctx) => chord(ctx, [330, 330], 0.2, 0.5),
};

export function playSound(event: GameEvent | 'low'): void {
  if (!getSettings().sound) return;
  try {
    context ??= new AudioContext();
    void context.resume();
    VOICES[event](context);
  } catch {
    // No audio device: the game goes on in silence.
  }
}
