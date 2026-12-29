const SIZE = 124;
const ZOOM = 1.9;
/** Distance from the finger to the edge of the lens, in CSS pixels. */
const GAP = 34;

/** Where the lens goes: above the finger, or beside it when there is no room above. */
export function lensPosition(x: number, y: number, width: number): readonly [number, number] {
  const left = Math.min(Math.max(x - SIZE / 2, 4), Math.max(4, width - SIZE - 4));
  const top = y - GAP - SIZE;
  if (top >= 4) return [left, top];
  const side = x > width / 2 ? x - GAP - SIZE : x + GAP;
  return [Math.min(Math.max(side, 4), Math.max(4, width - SIZE - 4)), 4];
}

/**
 * A magnifier over the finger. It copies pixels the board has just drawn, so it
 * must be painted right after a render, in the same task.
 */
export class Loupe {
  private at: readonly [number, number] | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    canvas.width = canvas.height = SIZE * 2;
  }

  /** Aims at a place in the viewport, or hides. */
  show(at: readonly [number, number] | null, finger?: readonly [number, number]) {
    this.at = at;
    const { style } = this.canvas;
    style.opacity = at ? '1' : '0';
    style.transform = at ? 'scale(1)' : 'scale(0.8)';
    if (!at) return;
    const [left, top] = lensPosition(...(finger ?? at), this.canvas.parentElement?.clientWidth ?? 0);
    style.left = `${left}px`;
    style.top = `${top}px`;
  }

  paint(source: HTMLCanvasElement) {
    if (!this.at || !source.clientWidth) return;
    const context = this.canvas.getContext('2d');
    if (!context) return;
    const density = source.width / source.clientWidth;
    const span = (SIZE / ZOOM) * density;
    const [x, y] = this.at;
    const side = this.canvas.width;
    context.clearRect(0, 0, side, side);
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      source,
      x * density - span / 2,
      y * density - span / 2,
      span,
      span,
      0,
      0,
      side,
      side,
    );
  }
}

export const LOUPE_STYLE = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: SIZE,
  height: SIZE,
  boxSizing: 'border-box',
  borderRadius: '50%',
  border: '2px solid #d6a75e',
  boxShadow: '0 0 0 3px #0b0806, 0 10px 28px #000c',
  background: '#0b0806',
  opacity: 0,
  pointerEvents: 'none',
  transition: 'opacity 90ms, transform 90ms',
} as const;
