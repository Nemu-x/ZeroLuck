import type { Side } from '@zeroluck/engine';

/** A round stone within a radius of 43. White is plain, Black carries a brass ring. */
export function Man({ side }: { side: Side }) {
  return (
    <g className={side === 0 ? 'man white' : 'man black'}>
      <circle className="piece-shadow" cy="7" r="43" />
      <circle className="face" r="43" />
      {side === 0 ? <circle className="rise" r="33" /> : <circle className="brass" r="24" />}
    </g>
  );
}

export function ManIcon({ side }: { side: Side }) {
  return (
    <svg className="piece-icon" viewBox="-47 -47 94 98" aria-hidden="true">
      <Man side={side} />
    </svg>
  );
}
