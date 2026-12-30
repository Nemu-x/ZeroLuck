import { Scene, type SceneProps } from '../morris/Scene';

/** Fuller than the picture of Nine Men's Morris, with a mill on a diagonal and two diagonals left bare. */
const PIECES: SceneProps['pieces'] = [
  [4, 0],
  [12, 0],
  [20, 0],
  [1, 0],
  [15, 0],
  [23, 0],
  [13, 0],
  [2, 1],
  [10, 1],
  [3, 1],
  [9, 1],
  [7, 1],
  [5, 1],
  [19, 1],
];

export default function Art() {
  return <Scene id="twelve-mens-morris" diagonals stone="green-stone" pieces={PIECES} mill={[4, 20]} />;
}
