import { TWELVE } from '../morris/Board';
import { morrisGame, picture } from '../morris/family';
import { LESSONS } from './lessons';
import { en, ru } from './texts';

export default morrisGame({
  id: 'twelve-mens-morris',
  ruleset: '1.0',
  texts: { en, ru },
  lines: TWELVE,
  pieces: 12,
  // The 3D board goes here once board-morris-3d draws the diagonals, through `lazy` as in ../morris/index.tsx.
  Board3D: null,

  rules: [
    { key: 'goal' },
    { key: 'nine' },
    { key: 'mill', picture: picture(TWELVE, [0, 8, 16, 11], [9, 12, 19], [0, 8, 16]) },
    { key: 'several', picture: picture(TWELVE, [0, 1, 2, 6, 7, 8, 16], [3, 10, 12, 13, 19, 21], [0, 1, 2, 6, 7, 8, 16]) },
    { key: 'capture', picture: picture(TWELVE, [6, 14, 1], [4, 9, 12, 20], [4, 12, 20]) },
    { key: 'phases', picture: picture(TWELVE, [1, 2, 8, 12], [3, 10, 14, 20, 23]) },
    { key: 'fly', picture: picture(TWELVE, [2, 10, 13], [1, 4, 7, 11, 21, 22]) },
    {
      key: 'full',
      picture: picture(TWELVE, [0, 1, 3, 4, 5, 7, 8, 9, 11, 13, 18, 22], [2, 6, 10, 12, 14, 15, 16, 17, 19, 20, 21, 23]),
    },
    { key: 'draw' },
  ],
  lessons: LESSONS,
});
