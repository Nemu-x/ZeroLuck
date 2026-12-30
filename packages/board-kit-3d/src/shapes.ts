import { BufferGeometry, CircleGeometry, Float32BufferAttribute, LatheGeometry, Vector2 } from 'three';

/** Quarter-round between two profile directions, for edges that catch the light. */
export function round(cx: number, cy: number, r: number, from: number, to: number, steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return new Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  });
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

/** Geometry from flat arrays, with smooth normals. */
export function finish(position: number[], index: number[], uv?: number[]) {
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
 * `stagger` shifts the grain from side to side; 0 keeps carving aligned.
 */
export function mitredFrame(
  halfX: number,
  halfZ: number,
  profile: readonly (readonly [number, number])[],
  stagger = 0.37,
): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let side = 0; side < 4; side++) {
    const [along, out] = side % 2 === 0 ? [halfX, halfZ] : [halfZ, halfX];
    const angle = (side * Math.PI) / 2;
    const [c, s] = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))];
    let travelled = side * stagger;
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
