import { Board3D, type BoardSpec } from '@zeroluck/board-kit-3d';
import type { MorrisBoardProps, Quality } from '@zeroluck/engine';
import { BACKGROUND } from './kit';
import { Stage, type StageProps } from './stage';

export interface MorrisBoard3DProps extends MorrisBoardProps {
  readonly quality: Quality;
}

const SPEC: BoardSpec<StageProps> = {
  create: (host) => new Stage(host),
  background: BACKGROUND,
};

/** Three-dimensional Nine Men's Morris board. Fills its parent, which must have a size. */
export default function MorrisBoard3D({ quality, onPoint, ...board }: MorrisBoard3DProps) {
  return <Board3D spec={SPEC} board={board} quality={quality} onPoint={onPoint} />;
}
