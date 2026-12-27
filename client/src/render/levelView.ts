import * as THREE from 'three';
import type { LevelGeo } from '../../../shared/level';
import { makeRng, type Rng } from '../../../shared/util';
import { propGeo } from './assets';
import { floorMaterial } from './floor';
import { sharedMaterial } from './materials';
import { THEMES, type Theme } from './themes';

const noise = (x: number, z: number) => (Math.sin(x * 0.37 + z * 0.21) + Math.sin(x * 0.13 - z * 0.31 + 2) + Math.sin(x * 0.71 + z * 0.67 + 5) * 0.5) / 2.5;

const STONE = new Set(['curb', 'post', 'wall', 'wall2']);

/** Визуальная часть уровня: рельеф, стены, растительность, огни, портал. */
export class LevelView {
  readonly group = new THREE.Group();
  readonly theme: Theme;
  /** Точки огня: из них летят искры и берётся свет */
  readonly fires: THREE.Vector3[] = [];
  private readonly portal: THREE.Group;
  private readonly swirl: THREE.ShaderMaterial;
  private readonly lava?: THREE.ShaderMaterial;
  private readonly batches = new Map<string, THREE.Matrix4[]>();
  /** Стоянка у старта: деревья вокруг неё не растут */
  private rest: [number, number] | null = null;
  private readonly own: { dispose(): void }[] = [];

  constructor(readonly geo: LevelGeo, seed: number) {
    this.theme = THEMES[geo.def.theme];
    const rng = makeRng(seed ^ 0x51ab);
    this.terrain();
    for (const o of geo.obstacles) {
      const v = this.theme.props[o.kind];
      this.put(v ? v[Math.floor(rng() * v.length)] : o.kind, o.x, o.z, o.scale, o.rot);
      if (o.kind === 'brazier') this.fires.push(new THREE.Vector3(o.x, 1.2, o.z));
      if (o.kind === 'furnace') this.fires.push(new THREE.Vector3(o.x, 1, o.z + 1.5));
    }
    if (this.theme.wall) this.walls(this.theme.wall, rng);
    if (geo.def.id !== 'camp') { this.curbs(makeRng(seed ^ 0x77)); this.startCamp(); }
    this.border(rng);
    this.details(rng);
    this.flush();
    if (this.theme.lava) {
      this.lava = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position,1.); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: /* glsl */ `uniform float t; varying vec2 p;
          float h(vec2 q){ return fract(sin(dot(q, vec2(127.1,311.7))) * 43758.5); }
          void main(){ vec2 g = floor(p * .3), f = fract(p * .3); float a = 9., b = 9.;
            for (int i=-1;i<2;i++) for (int j=-1;j<2;j++){ vec2 o = vec2(i,j); vec2 c = o + .5 + .4 * sin(t*.35 + 6.28*vec2(h(g+o), h(g+o+7.))) - f; float d = dot(c,c); if (d<a){ b=a; a=d; } else if (d<b) b=d; }
            float e = smoothstep(.02,.26, sqrt(b)-sqrt(a));
            gl_FragColor = vec4(mix(vec3(1.75,.5,.06), vec3(.16,.035,.03), e), 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` });
      const b = geo.bounds, m = new THREE.Mesh(new THREE.PlaneGeometry(b.x1 - b.x0 + 90, b.z1 - b.z0 + 90).rotateX(-Math.PI / 2), this.lava);
      m.position.set((b.x0 + b.x1) / 2, -1.1, (b.z0 + b.z1) / 2);
      this.group.add(m); this.own.push(m.geometry, this.lava);
    }
    this.portal = new THREE.Group();
    this.swirl = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: { value: 0 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: /* glsl */ `uniform float t; varying vec2 v; void main(){ float r = length(v), a = atan(v.y, v.x); if (r > 1.) discard;
        float s = .5 + .5 * sin(a * 3. + r * 9. - t * 4.); s = floor(s * 4.) / 4.;
        gl_FragColor = vec4(mix(vec3(.1,.5,1.1), vec3(1.2,2.6,3.), s * (1. - r * .5)) * (1.4 - r), .92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    const pg = propGeo('portal');
    if (pg.body) this.portal.add(new THREE.Mesh(pg.body, sharedMaterial('solid')));
    if (pg.glow) this.portal.add(new THREE.Mesh(pg.glow, sharedMaterial('glow')));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), this.swirl);
    disc.position.y = 2.05; this.portal.add(disc); this.own.push(disc.geometry, this.swirl);
    this.portal.position.set(geo.def.portal[0], 0, geo.def.portal[1]);
    this.portal.rotation.y = Math.PI / 4;
    this.portal.visible = false;
    this.group.add(this.portal);
  }

  setPortal(open: boolean) { this.portal.visible = open; }
  update(t: number) { this.swirl.uniforms.t.value = t; if (this.lava) this.lava.uniforms.t.value = t; }
  dispose() { this.group.removeFromParent(); for (const o of this.own) o.dispose(); }

  private put(name: string, x: number, z: number, scale = 1, rot = 0, y = 0, sy = scale) {
    let l = this.batches.get(name);
    if (!l) this.batches.set(name, (l = []));
    l.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot), new THREE.Vector3(scale, sy, scale)));
  }

  /** Одинаковые предметы рисуются одним вызовом. Партии делятся на участки, чтобы невидимые отсекались. */
  private flush() {
    const small = new Set(['grass', 'grass2', 'flower', 'flower2', 'mushroom']);
    for (const [name, all] of this.batches) {
      const g = propGeo(name), cells = new Map<string, THREE.Matrix4[]>();
      for (const m of all) { const k = `${Math.floor(m.elements[12] / 28)},${Math.floor(m.elements[14] / 28)}`; const l = cells.get(k); if (l) l.push(m); else cells.set(k, [m]); }
      for (const ms of cells.values()) for (const [geo, mat, shadow] of [[g.body, sharedMaterial('prop'), !small.has(name)], [g.glow, sharedMaterial('glow'), false]] as const) {
        if (!geo) continue;
        const im = new THREE.InstancedMesh(geo, mat, ms.length);
        ms.forEach((m, i) => im.setMatrixAt(i, m));
        // Камень красится в цвет уровня, соседние блоки чуть отличаются
        if (STONE.has(name) && geo === g.body) { const c = new THREE.Color(this.theme.stone), q = new THREE.Color(); ms.forEach((m, i) => im.setColorAt(i, q.copy(c).multiplyScalar(0.92 + 0.16 * Math.abs(Math.sin(m.elements[12] * 3.1 + m.elements[14] * 1.7))))); }
        im.castShadow = shadow; im.receiveShadow = shadow;
        im.computeBoundingSphere();
        this.group.add(im); this.own.push(im);
      }
    }
  }

  private heightAt(d: number, x: number, z: number) {
    const s = this.theme.slope;
    if (d < 0.6) return 0;
    if (s > 0) return Math.min((d - 0.6) * s, 3.2) * (1 + noise(x, z) * 0.45);
    return -Math.min((d - 0.6) * 3, 7);
  }

  private terrain() {
    const { geo, theme } = this, b = geo.bounds, pad = 26, step = theme.tiles ? 1 : 1.3;
    const x0 = Math.floor(b.x0 - pad), z0 = Math.floor(b.z0 - pad), nx = Math.ceil((b.x1 + pad - x0) / step), nz = Math.ceil((b.z1 + pad - z0) / step);
    const pos: number[] = [], col: number[] = [], far: number[] = [], H = new Float32Array((nx + 1) * (nz + 1)), D = new Float32Array(H.length);
    const P = (i: number, j: number): [number, number] => {
      const x = x0 + i * step, z = z0 + j * step;
      return theme.tiles ? [x, z] : [x + noise(z * 3, x * 3) * step * 0.3, z + noise(x * 3, z * 3) * step * 0.3];
    };
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const [x, z] = P(i, j), k = j * (nx + 1) + i; D[k] = geo.dist(x, z); H[k] = this.heightAt(D[k], x, z); }
    const [e0, e1] = theme.edge.map((c) => new THREE.Color(c)), c = new THREE.Color();
    const rng = makeRng(7);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i, ks = [k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2], d = (D[k] + D[k + nx + 2]) / 2;
      if (d > pad || (theme.slope < 0 && d > 4)) continue;
      const pts = [P(i, j), P(i, j + 1), P(i + 1, j), P(i + 1, j), P(i, j + 1), P(i + 1, j + 1)];
      for (let q = 0; q < 6; q++) {
        if (q % 3 === 0) {
          const [x, z] = pts[q], n = noise(x * 1.6, z * 1.6) * 0.5 + 0.5;
          c.copy(e0).lerp(e1, n * 0.6 + rng() * 0.4);
        }
        pos.push(pts[q][0], H[ks[q]], pts[q][1]); col.push(c.r, c.g, c.b); far.push(D[ks[q]]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(far, 1));
    g.computeVertexNormals();
    const m = floorMaterial(theme.tiles ? 'tile' : 'slab', ...theme.ground);
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.group.add(mesh); this.own.push(g, m);
  }

  private walls(name: string, rng: Rng) {
    for (const a of this.geo.def.areas) {
      if (a.t !== 'rect') continue;
      const [cx, cz] = a.c, [hx, hz] = a.h;
      // Ближние к камере стены ниже, чтобы не закрывать бой
      const side = (horizontal: boolean, sign: number) => {
        const len = (horizontal ? hx : hz) * 2 + 4, n = Math.round(len / 2);
        for (let i = 0; i < n; i++) {
          const t = -len / 2 + (i + 0.5) * (len / n), x = horizontal ? cx + t : cx + sign * (hx + 1), z = horizontal ? cz + sign * (hz + 1) : cz + t;
          if (this.geo.dist(x, z) < 0.7) continue;
          const h = sign > 0 ? 0.36 : 1 + rng() * 0.12;
          this.put(name, x, z, len / n / 2, Math.floor(rng() * 4) * (Math.PI / 2) * (sign > 0 ? 1 : 0) + (horizontal ? 0 : Math.PI / 2), sign > 0 ? -0.1 : 0, h);
        }
      };
      side(true, -1); side(true, 1); side(false, -1); side(false, 1);
    }
  }

  /** Каменный бортик по краю тропы. Ближние к камере блоки ниже, чтобы не закрывать бой. */
  private curbs(rng: Rng) {
    const out = 0.62, size = 1.9;
    const block = (x: number, z: number, nx: number, nz: number, len: number) => {
      if (this.geo.dist(x, z) < out - 0.2) return;
      const near = nx + nz > 0.15, post = !near && rng() < 0.16, h = near ? 0.5 : 0.92 + rng() * 0.22;
      let l = this.batches.get(post ? 'post' : 'curb');
      if (!l) this.batches.set(post ? 'post' : 'curb', (l = []));
      l.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(nx, nz)), new THREE.Vector3(len / size, post ? 1 : h, 1)));
    };
    const line = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / size));
      if (len > 0.5) for (let i = 0; i < n; i++) { const k = (i + 0.5) / n; block(x0 + (x1 - x0) * k, z0 + (z1 - z0) * k, nx, nz, len / n); }
    };
    for (const a of this.geo.def.areas) {
      if (a.t === 'rect') {
        if (this.theme.wall) continue;
        const [cx, cz] = a.c, hx = a.h[0] + out, hz = a.h[1] + out;
        line(cx - hx, cz - hz, cx + hx, cz - hz, 0, -1); line(cx - hx, cz + hz, cx + hx, cz + hz, 0, 1); line(cx - hx, cz - hz, cx - hx, cz + hz, -1, 0); line(cx + hx, cz - hz, cx + hx, cz + hz, 1, 0);
        continue;
      }
      const [ax, az] = a.a, [bx, bz] = a.b, l = Math.hypot(bx - ax, bz - az), ux = l ? (bx - ax) / l : 1, uz = l ? (bz - az) / l : 0, r = a.r + out;
      for (const s of [1, -1]) line(ax - uz * r * s, az + ux * r * s, bx - uz * r * s, bz + ux * r * s, -uz * s, ux * s);
      for (const [x, z, s] of [[bx, bz, 1], [ax, az, -1]]) {
        const n = Math.max(3, Math.round((Math.PI * r) / size)), base = Math.atan2(uz * s, ux * s);
        for (let i = 0; i < n; i++) { const t = base - Math.PI / 2 + ((i + 0.5) / n) * Math.PI, nx = Math.cos(t), nz = Math.sin(t); block(x + nx * r, z + nz * r, nx, nz, (Math.PI * r) / n + 0.06); }
      }
    }
  }

  /** Стоянка отряда за бортиком у старта: палатка, рюкзак, фонарь */
  private startCamp() {
    if (this.theme.slope <= 0) return;
    const [sx, sz] = this.geo.def.spawn;
    for (let r = 5; r < 16 && !this.rest; r += 0.5) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + Math.PI * 0.75, x = sx + Math.sin(a) * r, z = sz + Math.cos(a) * r;
      if (this.geo.dist(x, z) > 3) { this.rest = [x, z]; break; }
    }
    if (!this.rest) return;
    const [x, z] = this.rest, a = Math.atan2(sx - x, sz - z), y = (px: number, pz: number) => this.heightAt(this.geo.dist(px, pz), px, pz) - 0.1;
    const item = (name: string, side: number, front: number, scale: number, rot: number) => { const px = x + Math.cos(a) * side + Math.sin(a) * front, pz = z - Math.sin(a) * side + Math.cos(a) * front; this.put(name, px, pz, scale, a + rot, y(px, pz)); };
    item('tent', 0, 0, 1, 0.2); item('backpack', 1.9, 1, 1, -0.4); item('lantern', -1.7, 1.1, 1, 0); item('crate', -2.3, -0.2, 0.8, 0.5);
  }

  private border(rng: Rng) {
    const { border, borderStep: st, slope, wall } = this.theme, b = this.geo.bounds, total = border.reduce((s, x) => s + x[1], 0);
    if (!total) return;
    const reach = 16;
    for (let z = b.z0 - reach; z < b.z1 + reach; z += st) for (let x = b.x0 - reach; x < b.x1 + reach; x += st) {
      const px = x + (rng() - 0.5) * st * 0.8, pz = z + (rng() - 0.5) * st * 0.8, d = this.geo.dist(px, pz);
      let k = rng() * total;
      const [name, , sc] = border.find((q) => (k -= q[1]) <= 0) ?? border[0];
      if (this.rest && Math.hypot(px - this.rest[0], pz - this.rest[1]) < 4.2) continue;
      if (d > reach || d < (wall ? 3.6 : name === 'house' ? 4.4 : 1.7)) continue;
      // В лагере камера стоит низко, поэтому перед ней ничего не растёт
      if (this.geo.def.id === 'camp' && pz > 1.5 && Math.abs(px) < 7 + pz * 0.8) continue;
      const s = sc * (0.8 + rng() * 0.5);
      this.put(name, px, pz, s, name === 'house' ? 0 : rng() * 6.28, slope > 0 ? this.heightAt(d, px, pz) - 0.15 : wall ? -3 : -1.6);
    }
  }

  private details(rng: Rng) {
    const b = this.geo.bounds, area = ((b.x1 - b.x0 + 12) * (b.z1 - b.z0 + 12)) / 100;
    for (const [name, per] of this.theme.detail) for (let i = 0; i < area * per; i++) {
      const x = b.x0 - 6 + rng() * (b.x1 - b.x0 + 12), z = b.z0 - 6 + rng() * (b.z1 - b.z0 + 12), d = this.geo.dist(x, z);
      const lush = name.startsWith('grass') || name.startsWith('flower');
      // Трава растёт по краям тропы, середина остаётся чистой для боя
      if (d > (this.theme.slope > 0 ? 6 : -0.6) || (lush && d < -3 && rng() < 0.82)) continue;
      if (this.geo.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.3)) continue;
      this.put(name, x, z, (name === 'rubble' ? 0.6 : 0.9) + rng() * 0.7, rng() * 6.28, Math.max(0, this.heightAt(d, x, z)));
    }
  }
}
