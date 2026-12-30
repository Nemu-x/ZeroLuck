import { Board3D, type BoardSpec } from '@zeroluck/board-kit-3d';
import type { HexBoardProps, Quality } from '@zeroluck/engine';
import { Revive } from './common/Revive';
import { SCENERY, type Theme } from './common/scenery';
import { EXPOSURE, Stage, type StageProps } from './stage';

export interface HexBoard3DProps extends HexBoardProps {
  readonly quality: Quality;
  /** The room around the board. Dark unless told otherwise. */
  readonly theme?: Theme;
}

const specs = new Map<string, BoardSpec<StageProps>>();

/** The kit wants one constant spec per board; a board is a size in a room. */
function specFor(size: number, theme: Theme): BoardSpec<StageProps> {
  const key = `${size}:${theme}`;
  let spec = specs.get(key);
  if (!spec) {
    spec = {
      create: (host) => new Stage(host, size, theme),
      background: SCENERY[theme].background,
      exposure: EXPOSURE,
      preview: true,
    };
    specs.set(key, spec);
  }
  return spec;
}

/** Three-dimensional Hex board. Fills its parent, which must have a size. */
export default function HexBoard3D({ quality, theme = 'dark', onPoint, ...board }: HexBoard3DProps) {
  return (
    <Revive>
      {(life) => (
        <Board3D
          key={life}
          spec={specFor(board.view.size, theme)}
          board={board}
          quality={quality}
          onPoint={onPoint}
        />
      )}
    </Revive>
  );
}
