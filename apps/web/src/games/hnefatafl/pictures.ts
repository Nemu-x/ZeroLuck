/** The positions on the rules page: attackers, defenders, king, and the move about to happen. */
export const PICTURES = {
  capture: ['c5 e9 h3', 'd5 g7', 'f6', 'e9 e5'],
  hostile: ['c4 h3', 'b1 g7', 'f6', 'c4 c1'],
  wall: ['d2 e2 f2 c1 g6', 'd1 e1 f1 h8', 'f7', 'g6 g1'],
  king: ['c7 d8 e7 d2', 'g9 h5', 'd7', 'd2 d6'],
  ring: ['e8 f9 g8 h7 i6 h5 g4 f3 e4 d5 c6 d7', 'f7 g6 e5', 'f6', ''],
  fort: ['d4 g4 c3 h2 b2', 'd1 d2 e3 f3 g2 g1', 'e1', ''],
} as const;
