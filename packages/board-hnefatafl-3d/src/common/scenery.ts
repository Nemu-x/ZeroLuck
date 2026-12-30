import { DARK_ROOM, type Studio } from '@zeroluck/board-kit-3d';
import { Color } from 'three';

/** The room around the board. The board itself looks the same in all of them. */
export type Theme = 'light' | 'dark' | 'oled';

export interface Scenery {
  /** What the table fades into; also the page colour behind the canvas. */
  readonly background: string;
  /** Linear colour of the leather table. */
  readonly table: readonly [number, number, number];
  readonly room: Studio;
}

export const SCENERY: Record<Theme, Scenery> = {
  dark: { background: '#070a11', table: [0.0043, 0.0086, 0.0195], room: DARK_ROOM },
  oled: { background: '#000000', table: [0.0022, 0.004, 0.0085], room: DARK_ROOM },
  light: {
    background: '#dde3ea',
    table: [0.6, 0.65, 0.71],
    room: { ...DARK_ROOM, room: [0.16, 0.175, 0.2] },
  },
};

/** three's ACES filmic curve for greys, exposure included. */
const filmic = (value: number, exposure: number) => {
  const v = (value * exposure) / 0.6;
  return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
};

/**
 * The colour that looks like `css` after tone mapping. With bloom the whole
 * frame is tone mapped, background included, and a pale one would turn grey.
 */
export function beforeToneMapping(css: string, exposure: number): Color {
  const colour = new Color(css);
  const undo = (wanted: number) => {
    let [low, high] = [0, 4];
    for (let i = 0; i < 30; i++) {
      const middle = (low + high) / 2;
      if (filmic(middle, exposure) < wanted) low = middle;
      else high = middle;
    }
    return low;
  };
  return colour.setRGB(undo(colour.r), undo(colour.g), undo(colour.b));
}
