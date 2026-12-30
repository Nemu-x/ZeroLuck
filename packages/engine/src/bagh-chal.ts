import type { BaghChalMove, BaghChalView } from './board';

export function parseBaghChalView(bytes: Uint8Array): BaghChalView {
  if (bytes.length < 27) throw new Error('unexpected Bagh-Chal view');
  return {
    points: Array.from(bytes.subarray(0, 25)),
    reserve: bytes[25] as number,
    captured: bytes[26] as number,
    trapped: Array.from(bytes.subarray(27)),
  };
}

export function decodeBaghChalMove(code: number): BaghChalMove {
  const from = (code >> 5) & 31;
  const to = code & 31;
  switch (code >> 10) {
    case 0:
      return { type: 'place', to };
    case 1:
      return { type: 'step', from, to };
    case 2:
      return { type: 'jump', from, to, over: (from + to) / 2 };
    default:
      throw new Error('unknown Bagh-Chal move');
  }
}
