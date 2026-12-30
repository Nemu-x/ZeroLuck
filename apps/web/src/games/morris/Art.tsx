import { Scene, type SceneProps } from './Scene';

const PIECES: SceneProps['pieces'] = [
  [6, 0],
  [5, 0],
  [4, 0],
  [15, 0],
  [18, 0],
  [1, 1],
  [9, 1],
  [3, 1],
  [22, 1],
  [8, 1],
];

export default function Art() {
  return <Scene id="morris" pieces={PIECES} mill={[6, 4]} />;
}
