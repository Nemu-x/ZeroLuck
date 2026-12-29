import {
  BufferGeometry,
  CircleGeometry,
  Color,
  Float32BufferAttribute,
  LatheGeometry,
  Vector2,
} from 'three';

/** Quarter-round between two profile directions, for edges that catch the light. */
function round(cx: number, cy: number, r: number, from: number, to: number, steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return new Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  });
}

/** First player: a turned ivory draughtsman, round, with a raised lip and a domed centre. */
export function ivoryPiece(segments: number): BufferGeometry {
  const steps = segments > 40 ? 6 : 3;
  const dome = Array.from({ length: steps + 1 }, (_, i) => {
    const x = 0.17 * (i / steps);
    return new Vector2(x, 0.158 + 0.035 * Math.sqrt(Math.max(0, 1 - (x / 0.19) ** 2)));
  });
  const profile = [
    ...dome,
    new Vector2(0.185, 0.146),
    new Vector2(0.2, 0.146),
    new Vector2(0.212, 0.166),
    new Vector2(0.238, 0.17),
    new Vector2(0.25, 0.156),
    new Vector2(0.262, 0.156),
    new Vector2(0.276, 0.19),
    ...round(0.325, 0.165, 0.045, Math.PI / 2, 0, steps),
    new Vector2(0.352, 0.112),
    ...round(0.335, 0.05, 0.045, 0.6, -Math.PI / 2, steps),
    new Vector2(0, 0.005),
  ];
  profile.reverse();
  const piece = new LatheGeometry(profile, segments);
  // Old ivory darkens where fingers do not polish it.
  const worn = new Color(1, 1, 1);
  const patina = new Color(0.5, 0.31, 0.16);
  const colour: number[] = [];
  for (let s = 0; s <= segments; s++) {
    for (const { x, y } of profile) {
      const groove = Math.max(0, 1 - Math.abs(y - 0.146) / 0.018) * (x > 0.18 && x < 0.27 ? 1 : 0);
      const foot = Math.max(0, 1 - y / 0.1) * 0.7;
      const waist = Math.max(0, 1 - Math.abs(y - 0.108) / 0.02) * 0.6;
      const c = worn.clone().lerp(patina, Math.min(1, Math.max(groove, foot, waist)));
      colour.push(c.r, c.g, c.b);
    }
  }
  piece.setAttribute('color', new Float32BufferAttribute(colour, 3));
  return piece;
}

/** Second player: a hexagonal onyx block with cut facets, told apart by outline alone. */
export function onyxPiece(): BufferGeometry {
  const profile = [
    new Vector2(0, 0.005),
    new Vector2(0.37, 0.005),
    new Vector2(0.405, 0.04),
    new Vector2(0.405, 0.13),
    new Vector2(0.392, 0.152),
    new Vector2(0.315, 0.205),
    new Vector2(0.298, 0.21),
    new Vector2(0.22, 0.21),
    new Vector2(0.195, 0.182),
    new Vector2(0, 0.17),
  ];
  const faceted = new LatheGeometry(profile, 6).toNonIndexed();
  faceted.computeVertexNormals();
  return faceted;
}

/** Brass ring let into the onyx block. */
export function onyxInlay(segments: number): BufferGeometry {
  const profile = [
    new Vector2(0.088, 0.172),
    new Vector2(0.094, 0.189),
    new Vector2(0.13, 0.189),
    new Vector2(0.136, 0.172),
  ];
  return new LatheGeometry(profile.reverse(), segments);
}

/** Brass eyelet where lines meet. */
export function eyelet(segments: number): BufferGeometry {
  const profile = [
    new Vector2(0.128, 0.001),
    new Vector2(0.134, 0.013),
    new Vector2(0.145, 0.017),
    new Vector2(0.166, 0.017),
    new Vector2(0.177, 0.012),
    new Vector2(0.182, 0.001),
  ];
  return new LatheGeometry(profile.reverse(), segments);
}

/** Hairline brass ring. */
export function slimRing(radius: number, segments: number): BufferGeometry {
  const w = 0.009;
  const profile = [
    new Vector2(radius + w, 0.001),
    new Vector2(radius + w * 0.5, 0.006),
    new Vector2(radius - w * 0.5, 0.006),
    new Vector2(radius - w, 0.001),
  ];
  return new LatheGeometry(profile, segments);
}

/** Unit-length inlay strip along x with bevelled edges. */
export function inlayStrip(): BufferGeometry {
  const w = 0.026;
  const outline = [
    [-w, 0.001],
    [-w * 0.6, 0.01],
    [w * 0.6, 0.01],
    [w, 0.001],
  ] as const;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < 3; i++) {
    const [z0, y0] = outline[i] as readonly [number, number];
    const [z1, y1] = outline[i + 1] as readonly [number, number];
    const at = position.length / 3;
    position.push(-0.5, y0, z0, 0.5, y0, z0, 0.5, y1, z1, -0.5, y1, z1);
    index.push(at, at + 2, at + 1, at, at + 3, at + 2);
  }
  return finish(position, index);
}

function finish(position: number[], index: number[], uv?: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  if (uv) geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Sweeps a profile of (outward distance, height) around a rectangle with mitred
 * corners. Texture u runs along each side, so wood grain turns at the mitre.
 */
export function mitredFrame(
  halfX: number,
  halfZ: number,
  profile: readonly (readonly [number, number])[],
): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let side = 0; side < 4; side++) {
    const [along, out] = side % 2 === 0 ? [halfX, halfZ] : [halfZ, halfX];
    const angle = (side * Math.PI) / 2;
    const [c, s] = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))];
    let travelled = side * 0.37;
    for (let i = 0; i + 1 < profile.length; i++) {
      const a = profile[i] as readonly [number, number];
      const b = profile[i + 1] as readonly [number, number];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const at = position.length / 3;
      for (const [d, y, v] of [
        [a[0], a[1], travelled],
        [b[0], b[1], travelled + length],
      ] as const) {
        for (const end of [-1, 1]) {
          const x = end * (along + d);
          const z = out + d;
          position.push(x * c + z * s, y, z * c - x * s);
          uv.push(x / 8 + side * 0.23, v);
        }
      }
      index.push(at, at + 3, at + 1, at, at + 2, at + 3);
      travelled += length;
    }
  }
  return finish(position, index, uv);
}

/** Moulding from the inner edge at `top`, over a soft crown, down to `bottom`. */
export function moulding(width: number, top: number, bottom: number, radius: number, steps: number) {
  const profile: [number, number][] = [[0, bottom < 0 ? -0.02 : 0]];
  for (const p of round(radius, top - radius, radius, Math.PI, Math.PI / 2, steps)) {
    profile.push([p.x, p.y]);
  }
  const outer = radius * 1.8;
  for (const p of round(width - outer, top - outer, outer, Math.PI / 2, 0, steps + 1)) {
    profile.push([p.x, p.y]);
  }
  profile.push([width, bottom]);
  return profile;
}

/** Table top that fades into the background through vertex alpha. */
export function tableDisc(radius: number): BufferGeometry {
  const rings = 12;
  const segments = 48;
  const position: number[] = [];
  const colour: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const fade = 1 - Math.min(1, Math.max(0, (t - 0.42) / 0.5));
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * radius * t, Math.sin(a) * radius * t];
      position.push(x, 0, z);
      uv.push(x / 9, z / 9);
      colour.push(1, 1, 1, fade * fade * (3 - 2 * fade));
      if (r < rings && s < segments) {
        const at = r * (segments + 1) + s;
        const next = at + segments + 1;
        index.push(at, at + 1, next, at + 1, next + 1, next);
      }
    }
  }
  const geometry = finish(position, index, uv);
  geometry.setAttribute('color', new Float32BufferAttribute(colour, 4));
  return geometry;
}

export const disc = (radius: number, segments: number) =>
  new CircleGeometry(radius, segments).rotateX(-Math.PI / 2);
