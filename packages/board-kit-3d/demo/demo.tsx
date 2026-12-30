import type { BoardProps, Quality } from '@zeroluck/engine';
import { type ComponentType, StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PerspectiveCamera, type Vector3 } from 'three';
import { frameCamera, type Framing } from '../src/camera';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyProps = BoardProps<any, any>;
type Fixed = 'targets' | 'showHints' | 'flipped' | 'reducedMotion' | 'onPoint';

/** A hand-made position. The demo shows the board, it does not play the game. */
export type Shot<P extends AnyProps> = Pick<P, 'view' | 'player'> &
  Partial<Omit<P, Fixed | 'view' | 'player'>> & { readonly targets?: readonly number[] };

interface Demo<P extends AnyProps> {
  readonly Board: ComponentType<P & { readonly quality: Quality }>;
  readonly shots: Readonly<Record<string, Shot<P>>>;
  /** World positions of all points and the framing, so scripts know where to tap. */
  readonly spots: (
    aspect: number,
    flipped: boolean,
  ) => { readonly at: readonly Vector3[]; readonly framing: Framing };
}

const CSS = `
  html, body, #root { height: 100%; margin: 0; background: #070a11; }
  nav { position: fixed; inset: auto 0 0; display: flex; flex-wrap: wrap; gap: 6px; padding: 8px; justify-content: center; }
  nav button, nav select { font: 13px system-ui; color: #cfe; background: #111a24cc; border: 1px solid #2a3a48; border-radius: 6px; padding: 6px 10px; }
  nav [aria-pressed='true'] { border-color: #63e6b3; }
`;

declare global {
  interface Window {
    /** Viewport positions of all points at rest. */
    spots?: () => (readonly [number, number])[];
  }
}

/** Mounts the demo page of a board, steered by buttons and by the query string. */
export function startDemo<P extends AnyProps>({ Board, shots, spots }: Demo<P>) {
  const query = new URLSearchParams(location.search);
  const bare = query.has('bare');
  const names = Object.keys(shots);

  function Page() {
    const [name, setName] = useState(query.get('shot') ?? names[0] ?? '');
    const [quality, setQuality] = useState((query.get('quality') ?? 'high') as Quality);
    const [flipped, setFlipped] = useState(query.has('flipped'));
    const [showHints, setHints] = useState(!query.has('nohints'));
    const [reducedMotion, setReduced] = useState(query.has('reduced'));
    const [mounted, setMounted] = useState(true);
    const [clicked, setClicked] = useState<number | null>(null);
    const shot = shots[name];
    if (!shot) return null;
    const toggles = [
      ['hints', showHints, setHints],
      ['flip', flipped, setFlipped],
      ['reduced motion', reducedMotion, setReduced],
      ['mounted', mounted, setMounted],
    ] as const;
    const props = {
      selected: null,
      lastMove: null,
      winner: null,
      ...shot,
      targets: new Set(shot.targets),
      showHints,
      flipped,
      reducedMotion,
      quality,
      onPoint: setClicked,
    } as unknown as P & { quality: Quality };

    return (
      <>
        <style>{CSS}</style>
        <div style={{ height: '100%' }} data-clicked={clicked ?? ''}>
          <Suspense>{mounted && <Board {...props} />}</Suspense>
        </div>
        <nav style={bare ? { opacity: 0, pointerEvents: 'none' } : undefined}>
          {names.map((n) => (
            <button key={n} type="button" aria-pressed={n === name} onClick={() => setName(n)}>
              {n}
            </button>
          ))}
          <select value={quality} onChange={(e) => setQuality(e.target.value as Quality)}>
            <option>low</option>
            <option>medium</option>
            <option>high</option>
          </select>
          {toggles.map(([label, on, set]) => (
            <button key={label} type="button" aria-pressed={on} onClick={() => set(!on)}>
              {label}
            </button>
          ))}
        </nav>
      </>
    );
  }

  window.spots = () => {
    const { clientWidth: w, clientHeight: h } = document.documentElement;
    const { at, framing } = spots(w / h, query.has('flipped'));
    const camera = new PerspectiveCamera(26);
    frameCamera(camera, w / h, framing, { azimuth: 0, tilt: 0 });
    return at.map((p) => {
      const v = p.clone().project(camera);
      return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] as const;
    });
  };

  const root = document.getElementById('root');
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <Page />
    </StrictMode>,
  );
}
