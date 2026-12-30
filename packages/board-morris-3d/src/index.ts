import { morrisBoard } from './MorrisBoard3D';
import { NINE } from './nine';

export type { MorrisBoard3DProps } from './MorrisBoard3D';

/** Three-dimensional Nine Men's Morris board. Fills its parent, which must have a size. */
export default morrisBoard(NINE);
