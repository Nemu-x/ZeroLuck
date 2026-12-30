import { Board3D, type BoardSpec } from '@zeroluck/board-kit-3d';
import type { MorrisBoardProps, Look, Quality } from '@zeroluck/engine';
import { BACKGROUND } from './kit';
import { Stage, type StageProps } from './stage';
import type { Variant } from './variant';

export interface MorrisBoard3DProps extends MorrisBoardProps {
  readonly quality: Quality;
  readonly look?: Look;
}

/** The board component of one game. */
export function morrisBoard(variant: Variant) {
  const spec: BoardSpec<StageProps> = {
    create: (host) => new Stage(host, variant),
    background: BACKGROUND,
  };
  return function MorrisBoard3D({ quality, look, onPoint, ...board }: MorrisBoard3DProps) {
    return <Board3D spec={spec} board={board} quality={quality} look={look} onPoint={onPoint} />;
  };
}
