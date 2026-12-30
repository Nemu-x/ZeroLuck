import { Board3D, type BoardSpec, Revive, SCENERY, type Theme } from '@zeroluck/board-kit-3d';
import type { HexBoardProps, Look, Quality } from '@zeroluck/engine';
import { EXPOSURE, Stage, type StageProps } from './stage';

export interface HexBoard3DProps extends HexBoardProps {
  readonly quality: Quality;
  readonly look?: Look;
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
export default function HexBoard3D({ quality, look, theme = 'dark', onPoint, ...board }: HexBoard3DProps) {
  return (
    <Revive>
      {(life) => (
        <Board3D
          key={life}
          spec={specFor(board.view.size, theme)}
          board={board}
          quality={quality}
          look={look}
          onPoint={onPoint}
        />
      )}
    </Revive>
  );
}
