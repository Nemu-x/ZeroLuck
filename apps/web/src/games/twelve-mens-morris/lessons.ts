import { captures, closesMill, type MorrisLesson, place, slide, stateOf } from '../morris/lessons';

type State = Parameters<typeof stateOf>;
const state = (pieces: State[0], reserve: State[1]) => () => stateOf(pieces, reserve, 12);

/** What differs from Nine Men's Morris comes first, but nobody has to know that game. */
export const LESSONS: readonly MorrisLesson[] = [
  {
    id: 'placing',
    side: 0,
    state: state([[], []], [12, 12]),
    accepts: () => true,
    done: ({ plies }) => plies.filter((p) => p.player === 0).length >= 2,
    replies: [9, 13, 11].map(place),
  },
  {
    id: 'mill',
    side: 0,
    state: state([[0, 8], [11, 13]], [10, 10]),
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    id: 'several',
    side: 0,
    state: state([[1, 2, 6, 7, 8, 16], [3, 10, 12, 13, 19, 21]], [6, 6]),
    accepts: closesMill,
    done: (timeline) => captures(timeline) === 1,
  },
  {
    id: 'capture',
    side: 0,
    state: state([[1, 6, 14], [4, 9, 12, 20]], [8, 8]),
    intro: [place(22)],
    accepts: () => true,
    done: (timeline) => captures(timeline) === 1,
  },
  {
    id: 'moving',
    side: 0,
    state: state([[1, 2, 8, 12], [3, 10, 14, 20, 23]], [0, 0]),
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    // The piece swings along the diagonal from a7 to b6 and back.
    id: 'double',
    side: 0,
    state: state([[0, 1, 2, 9, 10], [4, 13, 19, 20, 22]], [0, 0]),
    accepts: closesMill,
    done: (timeline) => captures(timeline) === 2,
    replies: [slide(22, 23), slide(4, 5)],
  },
  {
    id: 'flying',
    side: 0,
    state: state([[2, 10, 13], [1, 4, 7, 11, 21, 22]], [0, 0]),
    accepts: closesMill,
    done: ({ current }) => current.view.capturing,
  },
  {
    // On g1 Graphite would close g1, f2, e3 with the very last piece.
    id: 'full',
    side: 0,
    state: state([[0, 1, 3, 5, 7, 8, 9, 11, 13, 18, 22], [2, 6, 10, 12, 15, 16, 17, 19, 20, 21, 23]], [1, 1]),
    accepts: ({ view }) => view.points[4] === 1,
    done: ({ current }) => current.result?.reason === 'full',
  },
  {
    id: 'winning',
    side: 0,
    state: state([[1, 6, 10, 14, 23], [3, 13, 16]], [0, 0]),
    accepts: closesMill,
    done: ({ current }) => current.result?.winner === 0,
  },
];
