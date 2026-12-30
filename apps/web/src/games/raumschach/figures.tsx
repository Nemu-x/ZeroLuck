import { BISHOP, BLACK, KING, KNIGHT, kindOf, PAWN, QUEEN, ROOK, UNICORN } from './points';

const HORSE = 'M-17 22C-17 8 -4 4 -5 -5C-11 -1 -17 4 -22 1C-25 -3 -21 -8 -17 -13C-13 -20 -7 -25 1 -26L5 -33L9 -25C20 -19 22 -2 18 22Z';

/** The outline of each kind above its foot. */
const BODIES: Readonly<Record<number, string>> = {
  [PAWN]: 'M-11 22C-9 12 -5 8 -5 3A12 12 0 1 1 5 3C5 8 9 12 11 22Z',
  [KNIGHT]: HORSE,
  [UNICORN]: HORSE,
  [BISHOP]: 'M-14 22C-13 13 -8 11 -8 8C-18 0 -15 -13 0 -29C15 -13 18 0 8 8C8 11 13 13 14 22Z',
  [ROOK]: 'M-16 22L-12 -10H-18V-28H-9V-21H-4V-28H4V-21H9V-28H18V-10H12L16 22Z',
  [QUEEN]: 'M-15 22L-23 -17L-11 -4L-9 -25L0 -7L9 -25L11 -4L23 -17L15 22Z',
  [KING]: 'M-15 22C-28 4 -20 -13 -4 -8V-17H-11V-24H-4V-32H4V-24H11V-17H4V-8C20 -13 28 4 15 22Z',
};

/** What tells the kinds apart besides the outline. */
const DETAILS: Readonly<Record<number, string>> = {
  [KNIGHT]: 'M2 -16H4',
  [UNICORN]: 'M2 -16H4',
  [BISHOP]: 'M1 -20L-4 -8',
  [ROOK]: 'M-11 -10H11',
  [KING]: 'M0 -4V14',
};

/** White stands on a round foot, Black on a cut one with a band of brass. */
export function Figure({ piece }: { piece: number }) {
  const kind = kindOf(piece);
  const black = piece >= BLACK;
  return (
    <g className={black ? 'raum-piece black' : 'raum-piece'}>
      {black ? (
        <path className="body" d="M-26 36L-20 23H20L26 36Z" />
      ) : (
        <rect className="body" x="-26" y="22" width="52" height="14" rx="7" />
      )}
      {black && <path className="band" d="M-22 29.5H22" />}
      {kind === UNICORN && <path className="horn" d="M-6 -21L-27 -38L-1 -28Z" />}
      <path className="body" d={BODIES[kind] ?? ''} />
      {kind === QUEEN && [[-23, -19], [-9, -28], [9, -28], [23, -19]].map(([x, y]) => <circle key={x} className="body" cx={x} cy={y} r="4.5" />)}
      {DETAILS[kind] && <path className="detail" d={DETAILS[kind]} />}
    </g>
  );
}

export function FigureIcon({ piece }: { piece: number }) {
  return (
    <svg className="piece-icon" viewBox="-42 -42 84 84" aria-hidden="true">
      <Figure piece={piece} />
    </svg>
  );
}
