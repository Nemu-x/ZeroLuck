import { BufferGeometry, Float32BufferAttribute } from 'three';

/** Signed distance to a body: negative inside. */
export type Field = (x: number, y: number, z: number) => number;
type P3 = readonly [number, number, number];

export const ellipsoid =
  ([cx, cy, cz]: P3, [rx, ry, rz]: P3): Field =>
  (x, y, z) => {
    // Plain numbers: this runs a million times.
    const a = (x - cx) / rx;
    const b = (y - cy) / ry;
    const c = (z - cz) / rz;
    const k0 = Math.sqrt(a * a + b * b + c * c);
    const k1 = Math.sqrt((a * a) / (rx * rx) + (b * b) / (ry * ry) + (c * c) / (rz * rz));
    return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };

/** A limb from `a` to `b` whose radius runs from `ra` to `rb`. */
export const limb = ([ax, ay, az]: P3, [bx, by, bz]: P3, ra: number, rb = ra): Field => {
  const [ux, uy, uz] = [bx - ax, by - ay, bz - az];
  const square = ux * ux + uy * uy + uz * uz;
  return (x, y, z) => {
    const px = x - ax;
    const py = y - ay;
    const pz = z - az;
    const h = Math.min(1, Math.max(0, (px * ux + py * uy + pz * uz) / square));
    const dx = px - ux * h;
    const dy = py - uy * h;
    const dz = pz - uz * h;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h);
  };
};

/** A tube along a smooth curve through the given points, thinning from `ra` to `rb`. */
export const tube = (points: readonly P3[], ra: number, rb: number, steps = 4): Field => {
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))] as P3;
  const spline = (t: number): P3 => {
    const i = Math.min(points.length - 2, Math.floor(t));
    const f = t - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return [0, 1, 2].map((k) => {
      const [p, q, r, s] = [a[k], b[k], c[k], d[k]] as [number, number, number, number];
      return 0.5 * (2 * q + (r - p) * f + (2 * p - 5 * q + 4 * r - s) * f * f + (3 * q - p - 3 * r + s) * f ** 3);
    }) as unknown as P3;
  };
  const count = (points.length - 1) * steps;
  const limbs = Array.from({ length: count }, (_, i) => {
    const thick = (k: number) => ra + ((rb - ra) * k) / count;
    return limb(spline(i / steps), spline((i + 1) / steps), thick(i), thick(i + 1));
  });
  return union(limbs, 0);
};

/** Joins bodies; `soft` is the width of the fillet between them. */
export const union =
  (fields: readonly Field[], soft: number): Field =>
  (x, y, z) => {
    let d = Infinity;
    for (const field of fields) {
      const e = field(x, y, z);
      const h = soft > 0 ? Math.max(soft - Math.abs(d - e), 0) / soft : 0;
      d = Math.min(d, e) - (h * h * soft) / 4;
    }
    return d;
  };

/** Cuts `tool` out of `body` with a softened edge. */
export const carve =
  (body: Field, tool: Field, soft: number): Field =>
  (x, y, z) => {
    const a = body(x, y, z);
    const b = -tool(x, y, z);
    const h = Math.max(soft - Math.abs(a - b), 0) / soft;
    return Math.max(a, b) + (h * h * soft) / 4;
  };

/** The same body on the left and on the right. */
export const mirrored =
  (field: Field): Field =>
  (x, y, z) =>
    field(Math.abs(x), y, z);

/**
 * Turns a field into a smooth mesh with surface nets: one vertex in every grid
 * cell that the surface crosses, pulled onto the surface along the gradient.
 */
export function mesh(field: Field, low: P3, high: P3, cell: number): BufferGeometry {
  const [nx, ny, nz] = [0, 1, 2].map((k) =>
    Math.ceil(((high[k] as number) - (low[k] as number)) / cell),
  ) as [number, number, number];
  const corner = (i: number, j: number, k: number) => i + (nx + 1) * (j + (ny + 1) * k);
  const values = new Float32Array((nx + 1) * (ny + 1) * (nz + 1));
  // Far from the surface one sample stands for a whole block. The margin covers
  // fields that are only roughly distances.
  const block = 4;
  const far = (block / 2) * Math.sqrt(3) * cell * 1.7;
  for (let bk = 0; bk <= nz; bk += block) {
    for (let bj = 0; bj <= ny; bj += block) {
      for (let bi = 0; bi <= nx; bi += block) {
        const half = (block / 2) * cell;
        const middle = field(
          low[0] + bi * cell + half,
          low[1] + bj * cell + half,
          low[2] + bk * cell + half,
        );
        const flat = Math.abs(middle) > far;
        for (let k = bk; k < Math.min(bk + block, nz + 1); k++) {
          for (let j = bj; j < Math.min(bj + block, ny + 1); j++) {
            for (let i = bi; i < Math.min(bi + block, nx + 1); i++) {
              values[corner(i, j, k)] = flat
                ? middle
                : field(low[0] + i * cell, low[1] + j * cell, low[2] + k * cell);
            }
          }
        }
      }
    }
  }
  const value = (i: number, j: number, k: number) => values[corner(i, j, k)] as number;

  const e = cell * 0.2;
  const position: number[] = [];
  const normal: number[] = [];
  const vertexOf = new Int32Array(nx * ny * nz).fill(-1);
  const cellAt = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const first = value(i, j, k) < 0;
        let crossed = false;
        for (let c = 1; c < 8 && !crossed; c++) {
          crossed = value(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2)) < 0 !== first;
        }
        if (!crossed) continue;
        const sum = [0, 0, 0];
        let crossings = 0;
        for (let axis = 0; axis < 3; axis++) {
          for (let side = 0; side < 4; side++) {
            const from = [0, 0, 0];
            from[(axis + 1) % 3] = side & 1;
            from[(axis + 2) % 3] = side >> 1;
            const to = [...from];
            to[axis] = 1;
            const a = value(i + (from[0] as number), j + (from[1] as number), k + (from[2] as number));
            const b = value(i + (to[0] as number), j + (to[1] as number), k + (to[2] as number));
            if (a < 0 === b < 0) continue;
            crossings++;
            from[axis] = a / (a - b);
            for (let c = 0; c < 3; c++) sum[c] = (sum[c] as number) + (from[c] as number);
          }
        }
        let [x, y, z] = [i, j, k].map(
          (n, c) => (low[c] as number) + (n + (sum[c] as number) / crossings) * cell,
        ) as [number, number, number];
        let g: [number, number, number] = [0, 1, 0];
        for (let pass = 0; pass < 2; pass++) {
          g = [
            field(x + e, y, z) - field(x - e, y, z),
            field(x, y + e, z) - field(x, y - e, z),
            field(x, y, z + e) - field(x, y, z - e),
          ];
          const length = Math.hypot(...g) || 1;
          g = [g[0] / length, g[1] / length, g[2] / length];
          if (pass) break;
          const d = Math.max(-cell / 2, Math.min(cell / 2, field(x, y, z)));
          [x, y, z] = [x - g[0] * d, y - g[1] * d, z - g[2] * d];
        }
        vertexOf[cellAt(i, j, k)] = position.length / 3;
        position.push(x, y, z);
        normal.push(...g);
      }
    }
  }

  const index: number[] = [];
  for (let k = 1; k < nz; k++) {
    for (let j = 1; j < ny; j++) {
      for (let i = 1; i < nx; i++) {
        const inside = value(i, j, k) < 0;
        const v = (di: number, dj: number, dk: number) =>
          vertexOf[cellAt(i - di, j - dj, k - dk)] as number;
        const quads = [
          [value(i + 1, j, k), v(0, 1, 1), v(0, 0, 1), v(0, 0, 0), v(0, 1, 0)],
          [value(i, j + 1, k), v(1, 0, 1), v(1, 0, 0), v(0, 0, 0), v(0, 0, 1)],
          [value(i, j, k + 1), v(1, 1, 0), v(0, 1, 0), v(0, 0, 0), v(1, 0, 0)],
        ] as const;
        for (const [other, a, b, c, d] of quads) {
          if (other < 0 === inside) continue;
          if (inside) index.push(a, b, c, a, c, d);
          else index.push(a, c, b, a, d, c);
        }
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}
