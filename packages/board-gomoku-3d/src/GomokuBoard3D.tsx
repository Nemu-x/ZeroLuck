import { Board3D, type BoardSpec } from '@zeroluck/board-kit-3d';
import type { GomokuBoardProps, Look, Quality } from '@zeroluck/engine';
import { BACKGROUND } from './kit';
import { Stage, type StageProps } from './stage';

export interface GomokuBoard3DProps extends GomokuBoardProps {
  readonly quality: Quality;
  readonly look?: Look;
}

const SPEC: BoardSpec<StageProps> = {
  create: (host) => new Stage(host),
  background: BACKGROUND,
  preview: true,
};

/**
 * Three-dimensional Gomoku board. Fills its parent, which must have a size.
 *
 * A press shows the stone it would place and commits on release; sliding away
 * cancels. `selected` pins such a preview, for apps that ask to confirm a move.
 */
export default function GomokuBoard3D({ quality, look, onPoint, ...board }: GomokuBoard3DProps) {
  return <Board3D spec={SPEC} board={board} quality={quality} look={look} onPoint={onPoint} />;
}
