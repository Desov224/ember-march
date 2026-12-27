import * as THREE from 'three';

const SEG = 1800;
export interface TrailPoint { x: number; y: number; z: number; t: number }

/** Светящиеся ленты за снарядами. Все ленты кадра рисуются одним вызовом. */
export class Ribbons {
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array(SEG * 12);
  private readonly col = new Float32Array(SEG * 16);
  private readonly geo = new THREE.BufferGeometry();
  private n = 0;

  constructor() {
    const idx = new Uint16Array(SEG * 6);
    for (let i = 0; i < SEG; i++) idx.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('tint', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 tint; varying vec4 c; void main(){ c = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'varying vec4 c; void main(){ gl_FragColor = c; }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }

  begin() { this.n = 0; }

  /** Точки от хвоста к голове. Лента сужается и гаснет к хвосту. */
  add(p: TrailPoint[], now: number, life: number, width: number, c: THREE.Color, power: number) {
    for (let i = 1; i < p.length && this.n < SEG; i++) {
      const a = p[i - 1], b = p[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      if (l < 1e-4) continue;
      const ka = Math.max(0, 1 - (now - a.t) / life), kb = Math.max(0, 1 - (now - b.t) / life), nx = -dz / l, nz = dx / l, v = this.n * 12, w = this.n * 16;
      const wa = width * ka, wb = width * kb;
      this.pos.set([a.x + nx * wa, a.y, a.z + nz * wa, a.x - nx * wa, a.y, a.z - nz * wa, b.x + nx * wb, b.y, b.z + nz * wb, b.x - nx * wb, b.y, b.z - nz * wb], v);
      for (let j = 0; j < 4; j++) { const k = (j < 2 ? ka : kb) ** 1.5; this.col.set([c.r * power, c.g * power, c.b * power, k], w + j * 4); }
      this.n++;
    }
  }

  end() {
    this.geo.setDrawRange(0, this.n * 6);
    for (const a of ['position', 'tint']) this.geo.attributes[a].needsUpdate = true;
  }
}
