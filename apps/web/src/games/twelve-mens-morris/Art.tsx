import { Scene, type SceneProps } from '../morris/Scene';

/** Fuller than the picture of Nine Men's Morris, with a mill on a diagonal and two diagonals left bare. */
const PIECES: SceneProps['pieces'] = [
  [6, 0],
  [14, 0],
  [22, 0],
  [1, 0],
  [11, 0],
  [13, 0],
  [21, 0],
  [2, 1],
  [10, 1],
  [3, 1],
  [7, 1],
  [9, 1],
  [19, 1],
  [5, 1],
];

export default function Art() {
  return <Scene id="twelve-mens-morris" diagonals pieces={PIECES} mill={[6, 22]} />;
}
