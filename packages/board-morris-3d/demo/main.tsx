import type { MorrisBoardProps, MorrisMove, MorrisView, Quality } from '@zeroluck/engine';
import { lazy, StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';

const MorrisBoard3D = lazy(() => import('../src/index'));

type Shot = Pick<MorrisBoardProps, 'view' | 'player'> &
  Partial<Pick<MorrisBoardProps, 'selected' | 'lastMove' | 'closedMill' | 'winner'>> & {
    readonly targets?: readonly number[];
  };

const view = (
  first: readonly number[],
  second: readonly number[],
  reserve: [number, number],
  capturing = false,
): MorrisView => ({
  points: Array.from({ length: 24 }, (_, p) => (first.includes(p) ? 1 : second.includes(p) ? 2 : 0)),
  reserve,
  capturing,
});

const free = (v: MorrisView) => v.points.flatMap((x, p) => (x ? [] : [p]));

const opening = view([], [], [9, 9]);
const early = view([9, 4, 18], [13, 1, 20], [6, 6]);
const beforeMill = view([9, 8, 4, 18, 23, 21], [13, 1, 20, 15, 6], [3, 4]);
const mill = view([9, 8, 10, 4, 18, 23, 21], [13, 1, 20, 15, 6], [2, 4], true);
const taken = view([9, 8, 10, 4, 18, 23, 21], [13, 1, 20, 6], [2, 4]);
const slides = view([9, 8, 11, 4, 18, 23, 21, 2], [13, 1, 20, 6, 14, 5, 16], [0, 0]);
const slid = view([9, 8, 10, 4, 18, 23, 21, 2], [13, 1, 20, 6, 14, 5, 16], [0, 0], true);
const last = view([9, 8, 10, 4, 18, 23, 2], [13, 1, 20], [0, 0], true);
const won = view([9, 8, 10, 4, 18, 23, 2], [13, 1], [0, 0]);
const slide: MorrisMove = { type: 'slide', from: 11, to: 10 };

/** Hand-made positions. The demo shows the board, it does not play the game. */
const SHOTS: Record<string, Shot> = {
  opening: { view: opening, player: 0, targets: free(opening) },
  early: { view: early, player: 0, targets: free(early), lastMove: { type: 'place', to: 20 } },
  before: { view: beforeMill, player: 0, targets: free(beforeMill), lastMove: { type: 'place', to: 6 } },
  mill: {
    view: mill,
    player: 0,
    targets: [1, 6, 13, 15, 20],
    lastMove: { type: 'place', to: 10 },
    closedMill: [8, 9, 10],
  },
  taken: { view: taken, player: 1, targets: free(taken), lastMove: { type: 'capture', at: 15 } },
  choose: { view: slides, player: 0, targets: [2, 4, 8, 9, 11, 18, 21, 23], lastMove: { type: 'slide', from: 7, to: 6 } },
  selected: {
    view: slides,
    player: 0,
    selected: 11,
    targets: [2, 3, 4, 8, 9, 10, 12, 18, 19, 21, 23],
    lastMove: { type: 'slide', from: 7, to: 6 },
  },
  slid: { view: slid, player: 0, targets: [1, 5, 6, 13, 14, 16, 20], lastMove: slide, closedMill: [8, 9, 10] },
  last: { view: last, player: 0, targets: [1, 13, 20], lastMove: slide, closedMill: [8, 9, 10] },
  won: { view: won, player: 1, winner: 0, lastMove: { type: 'capture', at: 20 } },
};

const query = new URLSearchParams(location.search);
const names = Object.keys(SHOTS);

function Demo() {
  const [name, setName] = useState(query.get('shot') ?? 'opening');
  const [quality, setQuality] = useState((query.get('quality') ?? 'high') as Quality);
  const [flipped, setFlipped] = useState(query.has('flipped'));
  const [showHints, setHints] = useState(!query.has('nohints'));
  const [reducedMotion, setReduced] = useState(query.has('reduced'));
  const [mounted, setMounted] = useState(true);
  const [clicked, setClicked] = useState<number | null>(null);
  const shot = SHOTS[name] ?? SHOTS.opening;
  if (!shot) return null;
  const toggles = [
    ['hints', showHints, setHints],
    ['flip', flipped, setFlipped],
    ['reduced motion', reducedMotion, setReduced],
    ['mounted', mounted, setMounted],
  ] as const;

  return (
    <>
      <div style={{ height: '100%' }} data-clicked={clicked ?? ''}>
        <Suspense>
          {mounted && (
            <MorrisBoard3D
              view={shot.view}
              player={shot.player}
              selected={shot.selected ?? null}
              targets={new Set(shot.targets)}
              showHints={showHints}
              lastMove={shot.lastMove ?? null}
              closedMill={shot.closedMill ?? []}
              winner={shot.winner ?? null}
              flipped={flipped}
              reducedMotion={reducedMotion}
              quality={quality}
              onPoint={setClicked}
            />
          )}
        </Suspense>
      </div>
      <nav hidden={query.has('bare')} style={query.has('bare') ? { opacity: 0 } : undefined}>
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

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Demo />
    </StrictMode>,
  );
}
