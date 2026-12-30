import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Workshop } from './materials';
import { extend } from './skins';
import { gearOutline, plate } from './tokens';
import type { WorldName } from './worlds';

/**
 * What lies around a board. The trays and bowls of the games stand on the same table and
 * move with the viewport, so near the board nothing here rises above their floor.
 */
export interface Surroundings {
  readonly group: Group;
  /** Shows the place at a time in seconds. Null if nothing there moves. */
  readonly pose: ((time: number) => void) | null;
}

interface Site {
  readonly kit: Workshop;
  /** Height of the table. */
  readonly floor: number;
  /** What the distance fades into, before tone mapping. */
  readonly horizon: Color;
}

/** The same numbers every time, so that a place looks the same on every visit. */
function dice(seed: number) {
  let n = seed;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}

/** Lets a material vanish in the distance, and optionally paints it by its place on the table. */
function distant(site: Site, material: MeshStandardMaterial, key: string, paint = '') {
  return extend(material, `distant:${key}`, (shader) => {
    shader.uniforms.uHorizon = { value: site.horizon };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSite;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vSite = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        #else
          vSite = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vSite;
        uniform vec3 uHorizon;
        float siteCell(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float siteNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(siteCell(i), siteCell(i + vec2(1, 0)), f.x), mix(siteCell(i + vec2(0, 1)), siteCell(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 siteLight = vec3(0.0);\n{ vec3 p = vSite; ${paint} }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += siteLight;')
      .replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uHorizon, smoothstep(6.0, 11.5, length(vSite.xz)));',
      );
  });
}

const still = (mesh: Mesh) => {
  mesh.receiveShadow = true;
  return mesh;
};

function steamworks(site: Site): Surroundings {
  const { kit, floor } = site;
  const group = new Group();
  const { reflective } = kit;
  const deck = distant(
    site,
    kit.solid({ color: '#ffffff', roughness: 0.78 }),
    'planks',
    /* glsl */ `float board = floor(p.z / 0.95); float bend = siteNoise(vec2(p.x * 0.5 + board * 7.0, p.z * 2.2));
    float grain = 0.5 + 0.5 * sin((p.z * 1.4 + bend * 1.5 + board) * 27.0);
    diffuseColor.rgb = mix(vec3(0.020, 0.011, 0.006), vec3(0.062, 0.034, 0.017), bend) * (0.68 + 0.36 * grain) * (0.8 + 0.4 * siteNoise(p.xz * vec2(4.0, 60.0)));
    diffuseColor.rgb *= smoothstep(0.0, 0.025, 0.5 - abs(fract(p.z / 0.95) - 0.5));`,
  );
  const ground = still(new Mesh(kit.own(new CircleGeometry(13, 48).rotateX(-Math.PI / 2)), deck));
  ground.position.y = floor;
  group.add(ground);

  const worn = /* glsl */ `float worn = siteNoise(p.xz * 5.0) * 0.6 + siteNoise(p.xz * 17.0) * 0.4; diffuseColor.rgb *= 0.4 + 0.85 * worn;`;
  const metals = [
    ['#a87430', 0.36],
    ['#a85a30', 0.34],
    ['#55524e', 0.45],
  ] as const;
  const looks = metals.map(([color, roughness]) =>
    distant(site, kit.solid({ ...reflective, envMapIntensity: 1.2, color, metalness: 1, roughness }), 'worn', worn),
  );
  const wheels: { mesh: Mesh; speed: number; phase: number }[] = [];
  const MODULE = 0.046;
  const shapes = new Map<number, BufferGeometry>();
  const gear = (teeth: number) => {
    let shape = shapes.get(teeth);
    if (!shape) {
      const r = teeth * MODULE;
      const arms = teeth > 20 ? 6 : 5;
      const circle = (radius: number) => Array.from({ length: 24 }, (_, i) => new Vector2(Math.cos((i / 24) * Math.PI * 2) * radius, Math.sin((i / 24) * Math.PI * 2) * radius));
      const holes = Array.from({ length: arms }, (_, i) => {
        const [a0, a1] = [((i + 0.12) / arms) * Math.PI * 2, ((i + 0.88) / arms) * Math.PI * 2];
        const arc = (radius: number, from: number, to: number) =>
          Array.from({ length: 7 }, (_, k) => new Vector2(Math.cos(from + ((to - from) * k) / 6) * radius, Math.sin(from + ((to - from) * k) / 6) * radius));
        return [...arc(r * 0.72, a0, a1), ...arc(r * 0.34, a1 - 0.16, a0 + 0.16)];
      });
      shape = kit.own(plate(gearOutline(r + 0.045, teeth, 0.1), 0, 0.1, 0.014, false, [...holes, circle(r * 0.12)]));
      shapes.set(teeth, shape);
    }
    return shape;
  };
  // Trains of gears around the board. Each is turned so that its gap meets the last one's tooth.
  const roll = dice(4242);
  for (const [orbit, start] of [[5.35, 0.3], [7.75, 1.1]] as const) {
    let angle = start;
    let last: { teeth: number; phase: number; speed: number; at: Vector2 } | null = null;
    const end = start + Math.PI * 2;
    for (;;) {
      const teeth: number = 13 + Math.floor(roll() * 5) * 3;
      const reach: number = last ? (last.teeth + teeth) * MODULE : 0;
      if (last) angle += 2 * Math.asin(reach / (2 * orbit));
      if (angle + (teeth * MODULE + 0.75) / orbit > end) break;
      const at: Vector2 = new Vector2(Math.cos(angle) * orbit, Math.sin(angle) * orbit);
      const speed: number = last ? (-last.speed * last.teeth) / teeth : 0.16;
      let phase = 0;
      if (last) {
        const way = Math.atan2(at.y - last.at.y, at.x - last.at.x);
        const tooth = ((way - last.phase) * last.teeth) / (Math.PI * 2);
        phase = way + Math.PI + ((tooth - 0.5) * Math.PI * 2) / teeth;
      }
      const mesh = still(new Mesh(gear(teeth), looks[Math.floor(roll() * looks.length)]));
      mesh.position.set(at.x, floor + 0.012, -at.y);
      wheels.push({ mesh, speed, phase });
      group.add(mesh);
      last = { teeth, phase, speed, at };
    }
  }

  const steam: { sprite: Sprite; x: number; offset: number }[] = [];
  if (kit.tier.sparks) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const pen = canvas.getContext('2d');
    if (pen) {
      const cloud = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
      cloud.addColorStop(0, 'rgb(255 244 228 / 1)');
      cloud.addColorStop(0.45, 'rgb(255 244 228 / 0.35)');
      cloud.addColorStop(1, 'rgb(255 244 228 / 0)');
      pen.fillStyle = cloud;
      pen.fillRect(0, 0, 64, 64);
    }
    const map = kit.own(new CanvasTexture(canvas));
    for (const x of [-6.3, 6.3]) {
      for (let i = 0; i < 6; i++) {
        const sprite = new Sprite(kit.own(new SpriteMaterial({ map, transparent: true, depthWrite: false })));
        steam.push({ sprite, x, offset: i / 6 + (x > 0 ? 0.4 : 0) });
        group.add(sprite);
      }
    }
  }
  return {
    group,
    pose: (time) => {
      for (const { mesh, speed, phase } of wheels) mesh.rotation.y = phase + time * speed;
      steam.forEach(({ sprite, x, offset }, i) => {
        const t = (time * 0.13 + offset) % 1;
        sprite.position.set(x + Math.sin(i * 4 + t * 3) * 0.4 * t, floor + t * 2.2, -5.4 + Math.cos(i * 7) * 0.3 * t);
        sprite.scale.setScalar(0.3 + t * 1.5);
        sprite.material.opacity = 0.2 * Math.sin(t * Math.PI) * (1 - t * 0.4);
      });
    },
  };
}

function space({ kit, floor }: Site): Surroundings {
  const group = new Group();
  const { reflective, tier } = kit;
  const roll = dice(77);
  const count = tier.sparks ? 1100 : 500;
  const sky = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [a, y] = [roll() * Math.PI * 2, -roll() * 0.97 - 0.02];
    const r = Math.sqrt(1 - y * y) * 42;
    sky.set([Math.cos(a) * r, y * 42, Math.sin(a) * r], i * 3);
  }
  const stars = kit.own(new BufferGeometry());
  stars.setAttribute('position', new Float32BufferAttribute(sky, 3));
  const dots = new Points(stars, kit.own(new PointsMaterial({ color: '#dbe4ff', size: 1.6, sizeAttenuation: false })));
  dots.frustumCulled = false;
  group.add(dots);

  const giant = extend(kit.solid({ color: '#ffffff', roughness: 0.9 }), 'giant', (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBall;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBall = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBall;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float flow = vBall.y * 2.1 + 0.35 * sin(vBall.x * 1.3 + vBall.y * 2.0) + 0.2 * sin(vBall.z * 2.3);
        float band = 0.5 + 0.28 * sin(flow * 1.7) + 0.16 * sin(flow * 4.1 + 1.0) + 0.06 * sin(flow * 11.0);
        diffuseColor.rgb = mix(vec3(0.085, 0.045, 0.032), vec3(0.420, 0.235, 0.120), clamp(band, 0.0, 1.0));`,
      );
  });
  const planet = new Mesh(kit.own(new SphereGeometry(4.6, 48, 32)), giant);
  planet.position.set(9.5, floor - 9, -6.5);
  planet.rotation.z = 0.35;
  group.add(planet);

  const gold = kit.solid({ ...reflective, envMapIntensity: 1.7, color: '#d9a94e', metalness: 1, roughness: 0.25 });
  const hoops = [6.1, 7.2].map((radius, i) => {
    const hoop = new Mesh(kit.own(new TorusGeometry(radius, 0.035, 8, 120)), gold);
    hoop.position.y = floor - 0.75 - i * 0.3;
    group.add(hoop);
    return hoop;
  });

  const rocks = tier.sparks ? 170 : 90;
  const rock = kit.own(new IcosahedronGeometry(1, 1));
  const shape = rock.getAttribute('position');
  for (let i = 0; i < shape.count; i++) {
    const v = new Vector3().fromBufferAttribute(shape, i);
    v.multiplyScalar(0.82 + 0.3 * Math.abs(Math.sin(v.x * 5.1 + v.y * 7.3 + v.z * 3.7)));
    shape.setXYZ(i, v.x, v.y, v.z);
  }
  rock.computeVertexNormals();
  const belt = kit.own(new InstancedMesh(rock, kit.solid({ color: '#5d544c', roughness: 0.95 }), rocks));
  belt.frustumCulled = false;
  group.add(belt);
  const drift = Array.from({ length: rocks }, () => ({
    angle: roll() * Math.PI * 2,
    radius: 5.6 + roll() * 4.4,
    height: floor - 0.9 - roll() * 1.3,
    size: 0.04 + roll() ** 3 * 0.26,
    axis: new Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).normalize(),
    spin: roll() * 6,
  }));
  const [matrix, turn, place, scale] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3()];
  return {
    group,
    pose: (time) => {
      hoops.forEach((hoop, i) => hoop.rotation.set(Math.PI / 2 + (i ? -0.05 : 0.06), 0.05 * Math.sin(time * 0.15 + i), 0));
      drift.forEach(({ angle, radius, height, size, axis, spin }, i) => {
        const a = angle + (time * 0.13) / radius;
        place.set(Math.cos(a) * radius, height, Math.sin(a) * radius);
        turn.setFromAxisAngle(axis, spin + time * 0.2);
        belt.setMatrixAt(i, matrix.compose(place, turn, scale.set(size, size * 0.78, size * 0.9)));
      });
      belt.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Distance between streets. */
const BLOCK = 1.2;

function town(site: Site): Surroundings {
  const { kit, floor } = site;
  const group = new Group();
  const roll = dice(911);
  const streets = distant(
    site,
    kit.solid({ color: '#ffffff', roughness: 0.55 }),
    'streets',
    /* glsl */ `vec2 q = abs(fract(p.xz / ${BLOCK.toFixed(2)}) - 0.5) * ${BLOCK.toFixed(2)};
    float along = max(q.x, q.y); float street = smoothstep(0.43, 0.445, along);
    diffuseColor.rgb = mix(vec3(0.050, 0.056, 0.066), vec3(0.016, 0.018, 0.022), street) * (0.8 + 0.4 * siteNoise(p.xz * 40.0));
    vec3 glowing = mix(vec3(0.95, 0.42, 0.10), vec3(0.16, 0.42, 0.85), smoothstep(0.42, 0.60, siteNoise(p.xz * 0.33 + 3.0)));
    siteLight = glowing * (0.10 * street + 0.55 * smoothstep(0.585, 0.598, along));`,
  );
  const ground = still(new Mesh(kit.own(new CircleGeometry(13, 48).rotateX(-Math.PI / 2)), streets));
  ground.position.y = floor;
  group.add(ground);

  const walls = distant(
    site,
    kit.solid({ ...kit.reflective, envMapIntensity: 0.5, color: '#ffffff', roughness: 0.5 }),
    'windows',
    /* glsl */ `vec3 face = abs(normalize(cross(dFdx(p), dFdy(p)))); float wall = step(face.y, 0.5);
    vec2 q = vec2((face.x > 0.5 ? p.z : p.x) * 13.0, p.y * 11.0); vec2 f = abs(fract(q) - 0.5);
    vec2 home = floor(p.xz / ${(BLOCK / 2).toFixed(2)});
    float pane = step(f.x, 0.3) * step(f.y, 0.28) * wall;
    float on = step(0.52, siteCell(floor(q) + home * 13.0 + (face.x > 0.5 ? 50.0 : 0.0)));
    diffuseColor.rgb = mix(vec3(0.030, 0.035, 0.044) * (0.7 + 0.8 * siteCell(home)), vec3(0.012, 0.016, 0.022), pane);
    siteLight = mix(vec3(1.0, 0.62, 0.26), vec3(0.45, 0.72, 1.0), step(0.6, siteCell(home + 7.0))) * pane * on * (0.35 + 0.65 * siteCell(floor(q) + 3.0));`,
  );
  const homes: Matrix4[] = [];
  const beacons: Vector3[] = [];
  const span = 9;
  for (let ix = -span; ix < span; ix++) {
    for (let iz = -span; iz < span; iz++) {
      for (const [dx, dz] of [[0.31, 0.31], [0.69, 0.31], [0.31, 0.69], [0.69, 0.69]] as const) {
        const [x, z] = [(ix + dx) * BLOCK, (iz + dz) * BLOCK];
        const far = Math.hypot(x, z);
        const chance = roll();
        const wide = 0.3 + roll() * 0.12;
        // Under the board nobody sees them, and beside it the trays stand on them.
        if (far > 11 || Math.max(Math.abs(x), Math.abs(z)) < 2.6) continue;
        const low = 0.08 + chance * 0.24;
        const tall = far > 7.2 && z < 3 ? (far - 7.2) * 0.9 * chance ** 1.5 : 0;
        const high = low + tall;
        homes.push(new Matrix4().makeScale(wide, high, wide).setPosition(x, floor + high / 2, z));
        if (tall > 0.7) beacons.push(new Vector3(x, floor + high + 0.05, z));
      }
    }
  }
  const houses = kit.own(new InstancedMesh(kit.box(1, 1, 1), walls, homes.length));
  homes.forEach((home, i) => houses.setMatrixAt(i, home));
  houses.receiveShadow = true;
  houses.frustumCulled = false;
  group.add(houses);
  const red = kit.own(new InstancedMesh(kit.own(new SphereGeometry(0.03, 8, 6)), kit.own(new MeshBasicMaterial({ color: '#ff3b30' })), Math.max(1, beacons.length)));
  beacons.forEach((at, i) => red.setMatrixAt(i, new Matrix4().setPosition(at)));
  red.count = beacons.length;
  red.frustumCulled = false;
  group.add(red);

  const cars = kit.tier.sparks ? 90 : 40;
  const lamp = (colour: string, length: number) => {
    const mesh = kit.own(
      new InstancedMesh(
        kit.own(new PlaneGeometry(length, 0.045).rotateX(-Math.PI / 2)),
        kit.own(new MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false })),
        cars,
      ),
    );
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  const [front, back] = [lamp('#fff0c8', 0.13), lamp('#ff2f1f', 0.07)];
  const traffic = Array.from({ length: cars }, (_, i) => ({
    lane: Math.floor(roll() * 15) - 7,
    start: roll() * 18,
    across: i % 2 === 0,
    way: roll() > 0.5 ? 1 : -1,
    speed: 0.35 + roll() * 0.4,
  }));
  const place = new Object3D();
  return {
    group,
    pose: (time) => {
      traffic.forEach(({ lane, start, across, way, speed }, i) => {
        const along = (((start + way * speed * time) % 18) + 18) % 18 - 9;
        const side = lane * BLOCK + way * (across ? 0.07 : -0.07);
        place.rotation.y = across ? 0 : Math.PI / 2;
        for (const [mesh, shift] of [[front, 0.1], [back, -0.1]] as const) {
          const at = along + shift * way;
          place.position.set(across ? at : side, floor + 0.012, across ? side : at);
          place.updateMatrix();
          mesh.setMatrixAt(i, place.matrix);
        }
      });
      front.instanceMatrix.needsUpdate = back.instanceMatrix.needsUpdate = true;
    },
  };
}

const PLACES: Record<WorldName, (site: Site) => Surroundings> = { steampunk: steamworks, orbit: space, city: town };

export const surroundingsOf = (world: WorldName, site: Site) => PLACES[world](site);

/** What stands on the corners of a frame: gauges, globes or lamps. */
export function cornerPiece(world: WorldName, kit: Workshop, radius: number): Object3D {
  const group = new Group();
  const { segments } = kit.tier;
  const add = (geometry: BufferGeometry, material: Material, y: number) => {
    const mesh = still(new Mesh(kit.own(geometry), material));
    mesh.position.y = y;
    group.add(mesh);
    return mesh;
  };
  const metal = kit.solid({ ...kit.reflective, envMapIntensity: 1.7, color: '#c9924a', metalness: 1, roughness: 0.27 });
  if (world === 'steampunk') {
    add(new CylinderGeometry(radius, radius, 0.24, segments, 1, true), metal, -0.12);
    add(new TorusGeometry(radius, radius * 0.17, 10, segments).rotateX(-Math.PI / 2), metal, 0);
    const face = extend(kit.solid({ color: '#b9a682', roughness: 0.5 }), 'dial', (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vDial;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDial = uv * 2.0 - 1.0;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDial;').replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float r = length(vDial), a = atan(vDial.x, vDial.y);
        float step10 = abs(fract(a * 3.8197 + 0.5) - 0.5) / 3.8197 * r;
        float tick = (1.0 - smoothstep(0.012, 0.026, step10)) * step(0.66, r) * step(r, 0.86) * step(abs(a), 2.4);
        float red = step(0.76, r) * step(r, 0.88) * step(1.5, a) * step(a, 2.4);
        vec2 d = vec2(0.5299, 0.8480);
        float needle = (1.0 - smoothstep(0.012, 0.03, abs(dot(vDial, vec2(d.y, -d.x))))) * step(-0.2, dot(vDial, d)) * step(dot(vDial, d), 0.72);
        float hub = 1.0 - smoothstep(0.09, 0.12, r);
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.03, 0.018, 0.01), tick), vec3(0.45, 0.02, 0.01), max(red, needle));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.03, 0.015), hub);`,
      );
    });
    add(new CircleGeometry(radius * 0.92, segments).rotateX(-Math.PI / 2), face, radius * 0.06);
  } else if (world === 'orbit') {
    add(new SphereGeometry(radius * 0.72, segments, Math.ceil(segments / 2)), metal, radius * 0.15);
  } else {
    const dark = kit.solid({ color: '#171b21', roughness: 0.5 });
    add(new BoxGeometry(radius * 1.1, radius * 0.5, radius * 1.1), dark, 0);
    add(new BoxGeometry(radius * 0.62, 0.02, radius * 0.62), kit.own(new MeshBasicMaterial({ color: '#59d3ff' })), radius * 0.26);
  }
  return group;
}
