import type { MorrisBoardProps, Quality } from '@zeroluck/engine';
import { Component, type ComponentType, lazy, type ReactNode, Suspense } from 'react';
import { Board2D } from './Board2D';

type Board3D = ComponentType<MorrisBoardProps & { quality: Quality }>;

/**
 * The one place to plug in the 3D board:
 *   const load3D = () => import('@zeroluck/board-morris-3d');
 * It is fetched on first use. The 2D board stands in while it loads and takes
 * over if it fails.
 */
const load3D: (() => Promise<{ default: Board3D }>) | null = null;

const Lazy3D = load3D ? lazy(load3D) : null;

class Fallback extends Component<{ to: ReactNode; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.to : this.props.children;
  }
}

/** Fills the space it is given; the board decides how to sit in it. */
export function BoardStage(props: MorrisBoardProps) {
  const flat = <Board2D {...props} />;
  return (
    <div className="stage">
      {Lazy3D ? (
        <Fallback to={flat}>
          <Suspense fallback={flat}>
            <Lazy3D {...props} quality="medium" />
          </Suspense>
        </Fallback>
      ) : (
        flat
      )}
    </div>
  );
}
