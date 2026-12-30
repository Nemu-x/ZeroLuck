import { IsoBoard, IsoMen, pathOf, place, type Shape } from '../../ui/iso';
import { FILES, LAYOUT, LINES, POINT_NAMES, RANKS } from './points';

const SHAPE: Shape = { width: FILES - 1, depth: RANKS - 1, unit: 50, turn: -0.32 };
const project = place(SHAPE);
const GRID = LINES.map(([a, b, c, d]) => pathOf([project(a, b), project(c, d)], false)).join('');

const WHITE = ['a1', 'c1', 'd1', 'f1', 'h1', 'b2', 'c2', 'e2', 'g2', 'i2', 'd3'];
const BLACK = ['f3', 'g3', 'h3', 'a4', 'c4', 'g4', 'i4', 'b5', 'd5', 'e5', 'f5', 'h5'];

export default function Art() {
  const at = (name: string) => {
    const { x, y } = LAYOUT.spot(POINT_NAMES.indexOf(name));
    return project(x, y);
  };
  return (
    <IsoBoard id="fanorona" shape={SHAPE}>
      <path className="inlay" d={GRID} />
      <path className="mill" fill="none" d={pathOf([at('d3'), at('h3')], false)} />
      <IsoMen id="fanorona" r={17} men={[...WHITE, ...BLACK].map((name) => ({ spot: at(name), white: WHITE.includes(name) }))} />
    </IsoBoard>
  );
}
