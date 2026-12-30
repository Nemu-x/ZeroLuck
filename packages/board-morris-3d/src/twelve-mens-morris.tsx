import { Revive } from '@zeroluck/board-kit-3d';
import { morrisBoard, type MorrisBoard3DProps } from './MorrisBoard3D';
import { TWELVE } from './twelve';

export type { MorrisBoard3DProps };

const Board = morrisBoard(TWELVE);

/** Three-dimensional Twelve Men's Morris board. Fills its parent, which must have a size. */
export default function TwelveMorrisBoard3D(props: MorrisBoard3DProps) {
  return <Revive>{(life) => <Board key={life} {...props} />}</Revive>;
}
