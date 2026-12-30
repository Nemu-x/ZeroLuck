import type { SurfaceSource } from '@zeroluck/board-kit-3d';
import { MORRIS_DIAGONALS, MORRIS_MILLS } from '@zeroluck/engine';
import { Color } from 'three';
import { edgesOf } from './layout';
import { net } from './surfaces';
import type { Variant } from './variant';

/** Verdite, the green stone of southern Africa, where the closest relative of this game is played. */
const VERDITE: SurfaceSource = /* glsl */ `
  vec4 surface(vec2 uv, out float rough) {
    vec2 p = uv * 5.5;
    vec2 warp = vec2(fbm(p * 0.8 + 19.0), fbm(p * 0.8 + 63.0)) - 0.5;
    float cloud = fbm(p * 0.9 + warp * 3.0);
    float blotch = fbm(p * 2.1 - warp * 2.0 + 27.0);
    float ridge = 1.0 - abs(2.0 * fbm(p * 0.8 + warp * 2.6 + 88.0) - 1.0);
    float vein = pow(smoothstep(0.88, 1.0, ridge), 2.0) * smoothstep(0.4, 0.65, blotch);
    float fleck = smoothstep(0.62, 0.8, fbm(p * 5.0 + 40.0)) * smoothstep(0.45, 0.6, cloud);
    float grain = noise(uv * 460.0);
    vec3 col = mix(vec3(0.0050, 0.0190, 0.0110), vec3(0.020, 0.066, 0.034), smoothstep(0.28, 0.72, cloud));
    col = mix(col, vec3(0.040, 0.082, 0.030), smoothstep(0.52, 0.75, blotch) * 0.6);
    col = mix(col, vec3(0.15, 0.13, 0.045), fleck * 0.45);
    col = mix(col, vec3(0.20, 0.30, 0.20), vein * 0.35);
    col *= 0.9 + 0.2 * grain;
    rough = 0.44 + 0.18 * (cloud - 0.5) + 0.06 * grain - 0.1 * vein;
    return vec4(col, cloud * 0.35 + 0.05 * grain + 0.1 * blotch);
  }`;

/** Brushed, because a bright flash along a diagonal would look like a closed mill. */
const SILVER = { color: '#c4ccd2', roughness: 0.56, shine: 1.25 };

const MILLS = [...MORRIS_MILLS, ...MORRIS_DIAGONALS];

/** Green stone and silver, with the corners joined. Pieces in hand lie in pairs. */
export const TWELVE: Variant = {
  mills: MILLS,
  edges: edgesOf(MILLS),
  tray: { pieces: 12, high: 2, pitch: 1.16 },
  dress: { stone: VERDITE, wood: new Color(2.6, 1.7, 1.25), metal: SILVER, inlay: '#c3ccd2' },
  net: net(' if (sq > 1.0 && sq < 3.0) d = min(d, abs(m.x - m.y) * 0.7071);'),
  corners: true,
};
