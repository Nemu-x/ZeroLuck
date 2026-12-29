import type { MorrisBoardProps } from '@zeroluck/engine';
import { Component, lazy, type ReactNode, Suspense, useState } from 'react';
import { boardOf, useSettings } from '../app/settings';
import { Board2D } from './Board2D';

const Board3D = lazy(() => import('@zeroluck/board-morris-3d'));

let webgl: boolean | undefined;
function hasWebGL(): boolean {
  webgl ??= document.createElement('canvas').getContext('webgl2') !== null;
  return webgl;
}

class Fallback extends Component<{ to: ReactNode; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.to : this.props.children;
  }
}

/**
 * Fills the space it is given. The 3D board is fetched on first use; the flat
 * one takes over if it loads slowly, fails, or loses the graphics context.
 */
export function BoardStage({ flat, ...props }: MorrisBoardProps & { flat?: boolean }) {
  const style = boardOf(useSettings());
  const [lost, setLost] = useState(false);
  const board2D = <Board2D {...props} />;
  if (flat || lost || style === 'flat' || !hasWebGL()) return <div className="stage">{board2D}</div>;
  return (
    <div className="stage" onContextMenu={(e) => e.preventDefault()}>
      <Fallback to={board2D}>
        <Suspense fallback={<div className="stage-wait">{board2D}</div>}>
          <div
            className="stage-3d"
            aria-hidden="true"
            ref={(box) => {
              const onLost = () => setLost(true);
              box?.addEventListener('webglcontextlost', onLost, true);
              return () => box?.removeEventListener('webglcontextlost', onLost, true);
            }}
          >
            <Board3D {...props} quality={style} />
          </div>
          {/* For keyboards and screen readers. It shows itself once a key moves focus into it. */}
          <div className="stage-keys">{board2D}</div>
        </Suspense>
      </Fallback>
    </div>
  );
}
