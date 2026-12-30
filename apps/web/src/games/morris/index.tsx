import { lazy } from 'react';
import { NINE } from './Board';
import { morrisGame, picture } from './family';
import { LESSONS } from './lessons';
import { en, ru } from './texts';

export default morrisGame({
  id: 'morris',
  ruleset: '1.0',
  texts: { en, ru },
  lines: NINE,
  pieces: 9,
  Board3D: lazy(() => import('@zeroluck/board-morris-3d')),

  rules: [
    { key: 'goal' },
    { key: 'mill', picture: picture(NINE, [0, 1, 2, 15], [9, 12, 20], [0, 1, 2]) },
    { key: 'capture', picture: picture(NINE, [1, 9, 17], [10, 11, 12, 15], [10, 11, 12]) },
    { key: 'phases', picture: picture(NINE, [1, 9, 11], [8, 13, 3]) },
    { key: 'fly', picture: picture(NINE, [0, 1, 20], [3, 9, 11, 13, 15]) },
    { key: 'draw' },
  ],
  lessons: LESSONS,
});
