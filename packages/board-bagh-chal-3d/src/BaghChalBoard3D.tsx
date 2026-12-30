import { Board3D, type BoardSpec } from '@zeroluck/board-kit-3d';
import type { BaghChalBoardProps, Quality } from '@zeroluck/engine';
import { BACKGROUND } from './kit';
import { Stage, type StageProps } from './stage';

export interface BaghChalBoard3DProps extends BaghChalBoardProps {
  readonly quality: Quality;
}

const SPEC: BoardSpec<StageProps> = {
  create: (host) => new Stage(host),
  background: BACKGROUND,
};

/** Three-dimensional Bagh-Chal board. Fills its parent, which must have a size. */
export default function BaghChalBoard3D({ quality, onPoint, ...board }: BaghChalBoard3DProps) {
  return <Board3D spec={SPEC} board={board} quality={quality} onPoint={onPoint} />;
}
