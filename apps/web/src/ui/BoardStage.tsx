import { Suspense, useEffect, useRef, useState } from 'react';
import { useGame } from '../app/game';
import { boardOf, useRoom, useSaving, useSettings } from '../app/settings';
import type { TableBoardProps } from '../play/definition';
import { Fallback } from './Fallback';

let webgl: boolean | undefined;
function hasWebGL(): boolean {
  webgl ??= document.createElement('canvas').getContext('webgl2') !== null;
  return webgl;
}

/** Points closer together than this, in CSS pixels, are too easy to miss with a finger. */
const FINGER = 36;

interface StageProps extends Omit<TableBoardProps<unknown, unknown>, 'onPoint'> {
  /** `aim` asks to confirm the move first, because a finger may have missed. */
  readonly onPress: (point: number, aim: boolean) => void;
  /** Puts back what is in the hand: a press beside all points, or Escape. */
  readonly onDrop: () => void;
  /** Leaves the 3D board out. */
  readonly flat?: boolean;
}

/**
 * Fills the space it is given. The 3D board is fetched on first use; the flat
 * one takes over if there is none, it loads slowly, fails, or loses the graphics context.
 */
export function BoardStage({ flat = false, onPress, onDrop, ...given }: StageProps) {
  const { game } = useGame();
  // Choices by name are not points of the board.
  const targets = game.choices ? new Set([...given.targets].filter((point) => !game.choices?.[point])) : given.targets;
  const props = { ...given, targets };
  const settings = useSettings();
  const chosen = boardOf(settings);
  const style = useSaving() && chosen !== 'flat' ? 'low' : chosen;
  const theme = useRoom();
  const [lost, setLost] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const finger = useRef(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Escape closes an open dialog first.
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onDrop();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onDrop]);

  const onPoint = (point: number | null) => {
    if (point === null) return onDrop();
    const { clientWidth = 0, clientHeight = 0 } = stage.current ?? {};
    onPress(point, finger.current && Math.min(clientWidth, clientHeight) / game.grid(props.view).across < FINGER);
  };
  const { Board, Board3D } = game;
  const board = <Board {...props} onPoint={onPoint} />;
  const solid = Board3D && !flat && !lost && style !== 'flat' && hasWebGL();
  return (
    <div
      ref={stage}
      className="stage"
      onPointerDownCapture={(e) => (finger.current = e.pointerType === 'touch')}
      onKeyDownCapture={() => (finger.current = false)}
      onContextMenu={(e) => solid && e.preventDefault()}
    >
      {solid ? (
        <Fallback to={board}>
          <Suspense fallback={<div className="stage-wait">{board}</div>}>
            <div
              className="stage-3d"
              aria-hidden="true"
              ref={(box) => {
                const onLost = () => setLost(true);
                box?.addEventListener('webglcontextlost', onLost, true);
                return () => box?.removeEventListener('webglcontextlost', onLost, true);
              }}
            >
              <Board3D {...props} onPoint={onPoint} quality={style} theme={theme} look={settings} />
            </div>
            {/* For keyboards and screen readers. It shows itself once a key moves focus into it. */}
            <div className="stage-keys">{board}</div>
          </Suspense>
        </Fallback>
      ) : (
        board
      )}
    </div>
  );
}
