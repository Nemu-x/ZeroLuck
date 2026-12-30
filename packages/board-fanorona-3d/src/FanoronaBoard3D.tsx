import { Board3D, type BoardSpec, Revive, SCENERY, type Theme } from '@zeroluck/board-kit-3d';
import type { Quality, FanoronaBoardProps } from '@zeroluck/engine';
import { EXPOSURE, Stage, type StageProps } from './stage';

export interface FanoronaBoard3DProps extends FanoronaBoardProps {
  readonly quality: Quality;
  /** The room around the board. Dark unless told otherwise. */
  readonly theme?: Theme;
}

const spec = (theme: Theme): BoardSpec<StageProps> => ({
  create: (host) => new Stage(host, theme),
  background: SCENERY[theme].background,
  exposure: EXPOSURE,
  preview: true,
});

/** The kit wants constant specs. */
const SPECS = { dark: spec('dark'), light: spec('light'), oled: spec('oled') };

/** Three-dimensional Fanorona board. Fills its parent, which must have a size. */
export default function FanoronaBoard3D({
  quality,
  theme = 'dark',
  onPoint,
  ...board
}: FanoronaBoard3DProps) {
  return (
    <Revive>
      {(life) => (
        <Board3D key={life} spec={SPECS[theme]} board={board} quality={quality} onPoint={onPoint} />
      )}
    </Revive>
  );
}
