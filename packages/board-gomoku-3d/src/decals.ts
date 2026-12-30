import { type GlowMode, Glow } from '@zeroluck/board-kit-3d';
import {
  AdditiveBlending,
  type Color,
  InstancedMesh,
  Matrix4,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';

/** Many equal flat marks in one draw call. */
export class Decals extends InstancedMesh<PlaneGeometry, ShaderMaterial> {
  constructor(body: string, colour: Color, size: number, capacity: number, mode: GlowMode) {
    const alike = new Glow(body, colour, 1, [size, size], mode);
    const { fragmentShader, uniforms } = alike.material;
    alike.material.dispose();
    super(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        vertexShader: /* glsl */ `
          uniform vec2 uSize;
          varying vec2 vP;
          void main() {
            vP = (uv - 0.5) * uSize;
            vec4 at = instanceMatrix * vec4(position.x * uSize.x, 0.0, -position.y * uSize.y, 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * at;
          }`,
        fragmentShader,
        uniforms,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: mode === 'light' ? AdditiveBlending : NormalBlending,
      }),
      capacity,
    );
    this.count = 0;
    this.frustumCulled = false;
    this.renderOrder = mode === 'shadow' ? 1 : 2;
  }

  set alpha(value: number) {
    (this.material.uniforms.uAlpha as { value: number }).value = value;
    this.visible = value > 0.002;
  }

  get alpha() {
    return (this.material.uniforms.uAlpha as { value: number }).value;
  }

  place(index: number, x: number, y: number, z: number, scale = 1) {
    this.setMatrixAt(index, new Matrix4().makeScale(scale, 1, scale).setPosition(x, y, z));
    this.instanceMatrix.needsUpdate = true;
  }

  free() {
    this.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
