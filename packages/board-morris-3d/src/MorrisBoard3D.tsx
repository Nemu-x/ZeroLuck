import { Board3D, type BoardSpec } from '@zeroluck/board-kit-3d';
import type { MorrisBoardProps, Quality } from '@zeroluck/engine';
import { BACKGROUND } from './kit';
import { Stage, type StageProps } from './stage';
import type { Variant } from './variant';

export interface MorrisBoard3DProps extends MorrisBoardProps {
  readonly quality: Quality;
}

/** The board component of one game. */
export function morrisBoard(variant: Variant) {
  const spec: BoardSpec<StageProps> = {
    create: (host) => new Stage(host, variant),
    background: BACKGROUND,
  };
  return function MorrisBoard3D({ quality, onPoint, ...board }: MorrisBoard3DProps) {
    return <Board3D spec={spec} board={board} quality={quality} onPoint={onPoint} />;
  };
}
