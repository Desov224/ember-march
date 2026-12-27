import * as THREE from 'three';
import type { ZoneRow } from '../../../shared/protocol';
import { GAME } from '../../../shared/config/game';
import { TAU } from '../../../shared/util';
import { Ribbons, type TrailPoint } from './ribbons';

const MAX = 3600;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Burst {
  x: number; y?: number; z: number; n: number; color: string | string[];
  speed?: [number, number]; up?: [number, number]; size?: [number, number]; life?: [number, number];
  gravity?: number; drag?: number; spread?: number; add?: number; shape?: 0 | 1; dir?: number; cone?: number; inward?: boolean;
}

/** Частицы: один вызов отрисовки на все эффекты. */
class Particles {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private readonly p = new Float32Array(MAX * 3);
  private readonly v = new Float32Array(MAX * 3);
  private readonly c = new Float32Array(MAX * 4);
  private readonly d = new Float32Array(MAX * 4);
  private readonly s = new Float32Array(MAX * 5); // жизнь, полная жизнь, гравитация, трение, размер
  private readonly geo = new THREE.InstancedBufferGeometry();
  budget = 1;
  reset() { this.n = 0; }

  constructor() {
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position);
    const at = (name: string, a: Float32Array, k: number) => this.geo.setAttribute(name, new THREE.InstancedBufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage));
    at('iPos', this.p, 3); at('iCol', this.c, 4); at('iDat', this.d, 4);
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `attribute vec3 iPos; attribute vec4 iCol, iDat; varying vec2 v; varying vec4 c; varying vec2 k;
        void main(){ v = position.xy * 2.; c = iCol; k = iDat.zw; float s = sin(iDat.y), o = cos(iDat.y); vec4 m = viewMatrix * vec4(iPos, 1.);
          m.xy += mat2(o, s, -s, o) * position.xy * iDat.x; gl_Position = projectionMatrix * m; }`,
      fragmentShader: /* glsl */ `varying vec2 v; varying vec4 c; varying vec2 k;
        void main(){ float a = k.x < .5 ? smoothstep(1., .1, length(v)) : step(abs(v.x) * 1.5 + abs(v.y), 1.); a *= c.a; if (a < .01) discard; gl_FragColor = vec4(c.rgb * a, a * (1. - k.y)); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }

  burst(b: Burst) {
    const cols = (Array.isArray(b.color) ? b.color : [b.color]).map((c) => new THREE.Color(c)), n = Math.ceil(b.n * this.budget);
    for (let i = 0; i < n && this.n < MAX; i++) {
      const k = this.n++, a = b.dir === undefined ? rnd(0, TAU) : b.dir + rnd(-1, 1) * (b.cone ?? 0.4), sp = rnd(...(b.speed ?? [2, 6])), r = (b.spread ?? 0) * Math.sqrt(Math.random());
      const ra = b.inward ? a : rnd(0, TAU), sg = b.inward ? -1 : 1;
      this.p.set([b.x + Math.sin(ra) * r, (b.y ?? 1) + rnd(-0.1, 0.1), b.z + Math.cos(ra) * r], k * 3);
      this.v.set([Math.sin(a) * sp * sg, rnd(...(b.up ?? [1, 4])), Math.cos(a) * sp * sg], k * 3);
      const c = cols[i % cols.length], life = rnd(...(b.life ?? [0.3, 0.7])), add = b.add ?? 0.85, g = 1 + add * 0.9;
      this.c.set([c.r * g, c.g * g, c.b * g, 1], k * 4);
      const size = rnd(...(b.size ?? [0.12, 0.3]));
      this.d.set([size, rnd(0, TAU), b.shape ?? 1, add], k * 4);
      this.s.set([life, life, b.gravity ?? 9, b.drag ?? 1.5, size], k * 5);
    }
  }

  update(dt: number) {
    for (let k = 0; k < this.n; k++) {
      const s = k * 5;
      if ((this.s[s] -= dt) <= 0) {
        const l = --this.n;
        for (const [a, w] of [[this.p, 3], [this.v, 3], [this.c, 4], [this.d, 4], [this.s, 5]] as const) a.copyWithin(k * w, l * w, l * w + w);
        k--; continue;
      }
      const i = k * 3, f = Math.exp(-this.s[s + 3] * dt);
      this.v[i] *= f; this.v[i + 2] *= f; this.v[i + 1] = this.v[i + 1] * f - this.s[s + 2] * dt;
      this.p[i] += this.v[i] * dt; this.p[i + 1] += this.v[i + 1] * dt; this.p[i + 2] += this.v[i + 2] * dt;
      if (this.p[i + 1] < 0.05) { this.p[i + 1] = 0.05; this.v[i + 1] *= -0.3; }
      const t = this.s[s] / this.s[s + 1];
      this.d[k * 4] = this.s[s + 4] * (0.35 + 0.65 * t); this.c[k * 4 + 3] = Math.min(1, t * 2.2);
    }
    this.geo.instanceCount = this.n;
    for (const n of ['iPos', 'iCol', 'iDat']) this.geo.attributes[n].needsUpdate = true;
  }
}

interface Timed { obj: THREE.Object3D; t: number; dur: number; step: (k: number) => void; free: () => void }
interface Shot { obj: THREE.Object3D; vx: number; vz: number; cx: number; cz: number; life: number; look: string; acc: number; style: number; trail: TrailPoint[] }

interface ShotLook {
  color: string; core: string; size: number; trail: string[]; kind: 'orb' | 'dart' | 'wave';
  /** Ширина и длительность ленты, размер сияния. Есть только у выстрелов героев: вражеские остаются простыми и узнаваемыми. */
  ribbon?: number; tail?: number; glow?: number;
}
const SHOT: Record<string, ShotLook> = {
  firebolt: { color: '#ffb81a', core: '#fff2a0', size: 0.44, trail: ['#ffc02a', '#ffe27a', '#ff9a20'], kind: 'orb', ribbon: 0.42, tail: 0.36, glow: 2.8 },
  arrow: { color: '#b8ff6a', core: '#f4ffe0', size: 1.6, trail: ['#c8f58a', '#f4ffd8'], kind: 'dart', ribbon: 0.2, tail: 0.24, glow: 1.5 },
  soulbolt: { color: '#b03cff', core: '#f6c8ff', size: 0.42, trail: ['#c25cff', '#8a5cff', '#f0a0ff'], kind: 'orb', ribbon: 0.4, tail: 0.4, glow: 2.6 },
  stormarrow: { color: '#b8ff6a', core: '#ffffff', size: 3.4, trail: ['#c8f58a', '#f4ffd8', '#9be564'], kind: 'dart', ribbon: 0.6, tail: 0.34, glow: 3.6 },
  spirit: { color: '#4fc8ff', core: '#ffffff', size: 0.27, trail: ['#8fd0ff', '#c8a8ff'], kind: 'orb', ribbon: 0.24, tail: 0.45, glow: 1.8 },
  shard: { color: '#ffe0a0', core: '#ffffff', size: 0.7, trail: ['#ffe0a0', '#ffffff'], kind: 'dart', ribbon: 0.08, tail: 0.12, glow: 0.8 },
  wave: { color: '#ff9a5c', core: '#fff0dc', size: 1.15, trail: ['#ffb27a', '#ffe0b8'], kind: 'wave', glow: 2.2 },
  thorn: { color: '#ff4a6a', core: '#ffd0e4', size: 0.7, trail: ['#ff5a7a'], kind: 'dart' },
  bolt: { color: '#ffb0a0', core: '#ffe0d0', size: 0.8, trail: ['#ff7a5a'], kind: 'dart' },
  shadow: { color: '#ff3a5c', core: '#ffe0e4', size: 0.3, trail: ['#ff4a6a', '#a02a5a'], kind: 'orb' },
  ember: { color: '#ff5a1f', core: '#ffd23c', size: 0.36, trail: ['#ff4a14', '#ffb52e'], kind: 'orb' },
};

/** Навыки героя видны в его выстрелах: огонь, искры, иней, яд. Порядок битов как в shotStyle на сервере. */
const STYLE = [['#ff8a14', '#ffc04a'], ['#8fd0ff', '#ffffff'], ['#bff2ff', '#6fc8ff'], ['#8be04a', '#c8ff7a']];
const styles = (bits: number) => STYLE.filter((_, i) => bits & (1 << i));

/** Рисунок на земле: 0 трещины с жаром, 1 магический круг, 2 изморозь */
const DECAL = /* glsl */ `uniform vec3 c; uniform float k, kind, seed; varying vec2 v;
  float h(float n){ return fract(sin(n * 91.7 + seed) * 4375.5); }
  float ns(float x){ float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.), f * f * (3. - 2. * f)); }
  void main(){
    float l = length(v), a = atan(v.x, v.y); if (l > 1.) discard;
    float grow = min(1., k * 7.), out_ = 1. - smoothstep(.55, 1., k);
    if (kind < .5 || kind > 1.5) {
      float q = a / 6.2832 * 9. + (ns(l * 7.) - .5) * 1.1 * l, id = floor(q), d = abs(fract(q) - .5) * l;
      float reach = (.55 + .45 * h(id)) * grow, crack = smoothstep(.05 * (1. - l) + .012, 0., d) * step(l, reach);
      float base = (1. - smoothstep(.25, .95, l + (ns(a * 4. + 9.) - .5) * .3)) * grow;
      if (kind < .5) { float heat = 1. - smoothstep(.0, .75, k); gl_FragColor = vec4(mix(vec3(.05, .035, .03), c * 1.7, crack * heat), max(base * .5, crack * .9) * out_); }
      else gl_FragColor = vec4(mix(c * .8, vec3(1.5), crack), max(base * .42, crack * .85) * out_);
    } else {
      float t = a + k * 2.2, e = fwidth(l) * 1.4 + .008;
      float ring = smoothstep(e, 0., abs(l - .95)) + smoothstep(e, 0., abs(l - .78)) * .8 + smoothstep(e, 0., abs(l - .34)) * .7;
      float tick = step(.62, fract(t / 6.2832 * 18.)) * step(.82, l) * step(l, .91);
      float star = 0.; for (int i = 0; i < 6; i++) { float b = float(i) * 1.0472 - k * 1.6; star += smoothstep(e, 0., abs(dot(v, vec2(sin(b), cos(b))) - .39)) * step(l, .78); }
      gl_FragColor = vec4(c * 1.25, clamp(ring + tick + star * .5 + (1. - l) * .05, 0., 1.) * min(1., k * 5.) * out_);
    }
  }`;

const UP = new THREE.Vector3(0, 1, 0);

/** Мягкое круглое пятно для сияния */
function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, d = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(0.25, 'rgba(255,255,255,.55)'); d.addColorStop(0.6, 'rgba(255,255,255,.14)'); d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Все временные эффекты: частицы, волны, снаряды, молнии, вспышки света. */
export class Fx {
  readonly group = new THREE.Group();
  readonly particles = new Particles();
  shake = 0;
  private timed: Timed[] = [];
  private readonly shots = new Map<number, Shot>();
  private readonly lights: { l: THREE.PointLight; t: number; dur: number; p: number }[] = [];
  private readonly zoneSeen = new Set<number>();
  private readonly orbGeo = new THREE.IcosahedronGeometry(1, 2);
  private readonly dartGeo = new THREE.ConeGeometry(0.075, 1, 4).rotateX(Math.PI / 2);
  private readonly ringGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly waveGeo = new THREE.RingGeometry(0.62, 1, 16, 1, 0.35, Math.PI - 0.7).rotateX(Math.PI / 2);
  private readonly spikeGeo = new THREE.ConeGeometry(0.3, 1, 5).translate(0, 0.5, 0);
  private readonly spikeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8fdcff').multiplyScalar(1.15), transparent: true, opacity: 0.85 });
  private readonly shotMats = new Map<string, THREE.MeshBasicMaterial>();
  private readonly glowMats = new Map<string, THREE.SpriteMaterial>();
  private readonly glowMap = softDot();
  private readonly ribbons = new Ribbons();
  /** Ленты снарядов, которых уже нет: догорают сами */
  private ghosts: { trail: TrailPoint[]; look: string }[] = [];
  private readonly orbits = new Map<number, { orbs: THREE.Object3D[]; trails: TrailPoint[][]; seen: number }>();
  private readonly tints = new Map<string, THREE.Color>();
  private time = 0;

  constructor(lights: number) {
    this.group.add(this.particles.mesh, this.ribbons.mesh);
    // Число источников света постоянно: иначе шейдеры пересобирались бы посреди боя
    for (let i = 0; i < lights; i++) { const l = new THREE.PointLight('#fff', 0, 14, 1.6); this.group.add(l); this.lights.push({ l, t: 0, dur: 1, p: 0 }); }
  }

  burst(b: Burst) { this.particles.burst(b); }

  light(x: number, z: number, color: string, power = 40, dur = 0.35, y = 1.8) {
    const s = this.lights.reduce<(typeof this.lights)[number] | null>((a, b) => (!a || b.t < a.t ? b : a), null);
    if (!s) return;
    s.l.color.set(color); s.l.position.set(x, y + 1.2, z); s.t = s.dur = dur; s.p = Math.min(power, 120) * 0.42;
  }

  /** Когда эффектов на экране много, каждый становится скромнее: враги и красные зоны должны читаться */
  private get calm() { return Math.max(0.4, Math.min(1, 1.3 - this.timed.length / 45)); }

  private tint(c: string) { let t = this.tints.get(c); if (!t) { t = new THREE.Color(c); this.tints.set(c, t); } return t; }

  /** Мягкая вспышка света в точке */
  flash(x: number, z: number, size: number, color: string, dur = 0.18, y = 1.05, power = 1) {
    const m = new THREE.SpriteMaterial({ map: this.glowMap, color: new THREE.Color(color).multiplyScalar(1.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const o = new THREE.Sprite(m), a = this.calm * power; o.position.set(x, y, z); o.renderOrder = 6;
    this.add(o, dur, (k) => { o.scale.setScalar(size * (0.55 + 0.6 * k)); m.opacity = a * (1 - k) ** 1.4; }, () => m.dispose());
  }

  /** Рисунок на земле. Лежит ниже предупреждений об атаках. */
  decal(kind: 'crack' | 'rune' | 'frost', x: number, z: number, r: number, color: string, dur: number) {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: kind === 'rune' ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { c: { value: new THREE.Color(color) }, k: { value: 0 }, kind: { value: { crack: 0, rune: 1, frost: 2 }[kind] }, seed: { value: Math.random() * 9 } },
      vertexShader: 'varying vec2 v; void main(){ v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: DECAL,
    });
    const o = new THREE.Mesh(this.ringGeo, m); o.position.set(x, 0.045, z); o.scale.setScalar(r); o.renderOrder = 1;
    this.add(o, dur, (k) => { m.uniforms.k.value = k; }, () => m.dispose());
  }

  /** Ледяные шипы вырастают из земли и тают */
  private spikes(x: number, z: number, r: number, n: number) {
    const o = new THREE.InstancedMesh(this.spikeGeo, this.spikeMat, n), d = new THREE.Object3D();
    const list = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU * 2.6 + rnd(-0.2, 0.2), l = r * (0.25 + 0.68 * Math.sqrt((i + 0.5) / n)); return { a, l, h: rnd(0.7, 1.7) * (1.15 - (0.4 * l) / r), w: rnd(0.7, 1.25), at: (l / r) * 0.16 }; });
    o.frustumCulled = false;
    this.add(o, 0.95, (k) => {
      list.forEach((q, i) => {
        const up = Math.min(1, Math.max(0, (k - q.at) / 0.1)), h = q.h * up * (1 - Math.max(0, (k - 0.68) / 0.32)) + 0.001;
        d.position.set(x + Math.sin(q.a) * q.l, 0, z + Math.cos(q.a) * q.l); d.rotation.set(Math.cos(q.a) * 0.4, 0, -Math.sin(q.a) * 0.4); d.scale.set(q.w * Math.min(1, up + 0.01), h, q.w * Math.min(1, up + 0.01)); d.updateMatrix(); o.setMatrixAt(i, d.matrix);
      });
      o.instanceMatrix.needsUpdate = true;
    }, () => o.dispose());
  }

  /** Столб света */
  private pillar(x: number, z: number, r: number, h: number, color: string, dur: number) {
    const g = new THREE.CylinderGeometry(r * 0.75, r, h, 14, 1, true).translate(0, h / 2, 0);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color).multiplyScalar(this.calm) }, k: { value: 0 } },
      vertexShader: 'varying float y; void main(){ y = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; uniform float k; varying float y; void main(){ gl_FragColor = vec4(c, pow(1. - y, 1.6) * (1. - k) * .55); }',
    });
    const o = new THREE.Mesh(g, m); o.position.set(x, 0, z); o.renderOrder = 5;
    this.add(o, dur, (k) => { o.scale.set(1 - k * 0.45, 0.4 + 0.6 * Math.min(1, k * 5), 1 - k * 0.45); m.uniforms.k.value = k; }, () => { g.dispose(); m.dispose(); });
  }

  /** Ломаная молния между двумя точками с ветками */
  private bolt(a: THREE.Vector3, b: THREE.Vector3, w: number, color: THREE.Color, dur: number, jag = 0.45) {
    const n = Math.max(5, Math.min(12, Math.round(a.distanceTo(b) * 1.4))), P: THREE.Vector3[] = [];
    for (let j = 0; j <= n; j++) { const q = j && j < n ? jag : 0; P.push(a.clone().lerp(b, j / n).add(new THREE.Vector3(rnd(-q, q), rnd(-q, q), rnd(-q, q)))); }
    const m = new THREE.MeshBasicMaterial({ color, transparent: true }), o = new THREE.Group();
    const tube = (p: THREE.Vector3[], r: number) => o.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, 'catmullrom', 0), p.length * 2, r, 3), m));
    tube(P, w);
    for (let i = 0; i < 2; i++) { const s = P[1 + Math.floor(Math.random() * (n - 1))], e = s.clone().add(new THREE.Vector3(rnd(-1.3, 1.3), rnd(-0.9, 0.3), rnd(-1.3, 1.3))); tube([s, s.clone().lerp(e, 0.5).add(new THREE.Vector3(rnd(-0.3, 0.3), 0, rnd(-0.3, 0.3))), e], w * 0.55); }
    this.add(o, dur, (k) => { m.opacity = 1 - k * k; o.visible = k < 0.35 || Math.random() > 0.25; }, () => { for (const c of o.children) (c as THREE.Mesh).geometry.dispose(); m.dispose(); });
  }

  private add(obj: THREE.Object3D, dur: number, step: (k: number) => void, free: () => void) {
    this.group.add(obj); this.timed.push({ obj, t: 0, dur, step, free }); step(0);
  }

  ring(x: number, z: number, r: number, color: string, dur = 0.4, thick = 0.3, inner = 0.2) {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color).multiplyScalar(1.7) }, k: { value: 0 }, w: { value: thick } },
      vertexShader: 'varying vec2 v; void main(){ v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: 'uniform vec3 c; uniform float k, w; varying vec2 v; void main(){ float l = length(v), a = smoothstep(1. - w, .97, l) * step(l, 1.); a += (1. - l) * .12 * step(l, 1.); gl_FragColor = vec4(c, a * (1. - k)); }',
    });
    const o = new THREE.Mesh(this.ringGeo, m); o.position.set(x, 0.12, z); o.renderOrder = 4;
    this.add(o, dur, (k) => { const e = 1 - (1 - k) ** 3; o.scale.setScalar(r * (inner + (1 - inner) * e)); m.uniforms.k.value = k; }, () => m.dispose());
  }

  /** Дуга клинка: полоса, пробегающая по сектору */
  slash(x: number, z: number, r: number, ang: number, arc: number, color: string, dur = 0.2, flip = false, power = 1) {
    const g = new THREE.RingGeometry(r * 0.38, r, 26, 1, Math.PI / 2 - arc / 2, arc).rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { c: { value: new THREE.Color(color).multiplyScalar(1.6 * power) }, w: { value: 2.6 * power }, k: { value: 0 }, arc: { value: arc }, r: { value: r }, f: { value: flip ? -1 : 1 } },
      vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform vec3 c; uniform float w, k, arc, r, f; varying vec3 v; void main(){ float a = f * atan(v.x, -v.z) / arc + .5, l = length(v.xz) / r;
        float head = k * 1.5, t = smoothstep(head - .75, head, a) * step(a, head); gl_FragColor = vec4(mix(c, vec3(w), smoothstep(.85, 1., l) * .7), t * smoothstep(.36, .95, l) * (1. - k * .5)); }`,
    });
    const o = new THREE.Mesh(g, m); o.position.set(x, 1.0, z); o.rotation.y = ang + Math.PI; o.renderOrder = 5;
    this.add(o, dur, (k) => { m.uniforms.k.value = k; }, () => { g.dispose(); m.dispose(); });
  }

  chain(pts: number[]) {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const [x1, z1, x2, z2] = pts.slice(i, i + 4);
      this.bolt(new THREE.Vector3(x1, 1.1, z1), new THREE.Vector3(x2, 1.1, z2), 0.085, new THREE.Color(1.6, 2.8, 5), 0.26);
      this.flash(x2, z2, 1.7, '#8fc8ff', 0.18);
      this.burst({ x: x2, z: z2, n: 9, color: ['#8fd0ff', '#ffffff'], speed: [2, 6], size: [0.09, 0.22], life: [0.15, 0.38] });
    }
    this.light(pts[2], pts[3], '#8fc8ff', 40, 0.2);
  }

  // ───────────── Снаряды ─────────────

  private glow(look: string, color: string, size: number) {
    let m = this.glowMats.get(look);
    if (!m) { m = new THREE.SpriteMaterial({ map: this.glowMap, color: new THREE.Color(color).multiplyScalar(0.95), transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }); this.glowMats.set(look, m); }
    const o = new THREE.Sprite(m); o.scale.setScalar(size); o.renderOrder = 4;
    return o;
  }

  private body(look: string): THREE.Group {
    const d = SHOT[look] ?? SHOT.shadow, o = new THREE.Group();
    // Выстрелы героев: полупрозрачное пламя вокруг яркого ядра. Вражеские остаются плотными.
    const mat = (key: string, c: string, k: number) => { let m = this.shotMats.get(key); if (!m) { const soft = !!d.ribbon && d.kind === 'orb' && key === look; m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(d.ribbon && d.kind === 'orb' ? k * 0.6 : k), side: d.kind === 'wave' ? THREE.DoubleSide : THREE.FrontSide, ...(soft && { transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }) }); this.shotMats.set(key, m); } return m; };
    if (d.kind === 'orb') {
      const a = new THREE.Mesh(this.orbGeo, mat(look, d.color, 2)), b = new THREE.Mesh(this.orbGeo, mat(`${look}c`, d.core, 2.4));
      a.scale.setScalar(d.size); a.scale.z *= 1.5; b.scale.setScalar(d.size * (d.ribbon ? 0.66 : 0.62)); b.position.z = d.size * (d.ribbon ? 0.25 : 0.6); o.add(a, b);
    } else if (d.kind === 'wave') {
      const a = new THREE.Mesh(this.waveGeo, mat(look, d.color, 1.7)), b = new THREE.Mesh(this.waveGeo, mat(`${look}c`, d.core, 1.8));
      a.scale.setScalar(d.size); b.scale.set(d.size * 0.96, 1, d.size * 1.12); b.position.y = 0.04; o.add(a, b);
    } else { const a = new THREE.Mesh(this.dartGeo, mat(look, d.color, 1.8)); a.scale.set(d.ribbon ? 1.5 : 1, d.ribbon ? 1.5 : 1, d.size); o.add(a); }
    if (d.glow) o.add(this.glow(look, d.color, d.glow));
    return o;
  }

  shot(id: number, look: string, x: number, z: number, vx: number, vz: number, life: number, style = 0) {
    const d = SHOT[look] ?? SHOT.shadow, o = this.body(look);
    o.position.set(x, 1.05, z); o.rotation.y = Math.atan2(vx, vz);
    this.group.add(o);
    this.shots.set(id, { obj: o, vx, vz, cx: 0, cz: 0, life, look, acc: 0, style, trail: [{ x, y: 1.05, z, t: this.time }] });
    // Вспышка у руки в момент выстрела
    if (d.glow && look !== 'shard') {
      this.flash(x, z, d.glow * 1.1, d.color, 0.14);
      this.burst({ x, z, n: 4, dir: Math.atan2(vx, vz), cone: 0.6, color: d.trail, speed: [3, 8], size: [0.1, 0.22], life: [0.12, 0.28] });
    }
  }

  /** Снаряд повернул: самонаведение или рикошет. Небольшое расхождение с сервером убирается незаметно. */
  shotTurn(id: number, x: number, z: number, vx: number, vz: number, life: number) {
    const s = this.shots.get(id);
    if (!s) return;
    const p = s.obj.position;
    s.vx = vx; s.vz = vz; s.life = life; s.cx = x - p.x; s.cz = z - p.z;
    s.obj.visible = true; s.obj.quaternion.setFromAxisAngle(UP, Math.atan2(vx, vz));
  }

  shotEnd(id: number, x: number, z: number, hit: boolean) {
    const s = this.shots.get(id);
    if (!s) return;
    const d = SHOT[s.look] ?? SHOT.shadow;
    if (hit) {
      this.burst({ x, z, n: d.ribbon ? 13 : d.kind === 'orb' ? 10 : 6, color: d.trail, speed: [1.5, d.ribbon ? 7 : 5], size: [0.1, d.ribbon ? 0.3 : 0.24], life: [0.15, 0.42] });
      if (d.glow) { this.flash(x, z, d.glow * 1.5, d.color, 0.2); if (s.look !== 'shard') this.ring(x, z, d.glow * 0.5, d.color, 0.24, 0.4); }
      for (const c of styles(s.style)) this.burst({ x, z, n: 5, color: c, speed: [2, 6], size: [0.1, 0.26], life: [0.2, 0.45] });
    }
    if (d.ribbon) this.ghosts.push({ trail: s.trail, look: s.look });
    s.obj.removeFromParent(); this.shots.delete(id);
  }

  /** Огненные спутники вокруг героя */
  orbit(eid: number, n: number, x: number, z: number, clock: number) {
    let o = this.orbits.get(eid);
    if (o && o.orbs.length !== n) { for (const b of o.orbs) b.removeFromParent(); this.orbits.delete(eid); o = undefined; }
    if (!n) return;
    if (!o) { const orbs = Array.from({ length: n }, () => this.body('firebolt')); for (const b of orbs) { b.scale.setScalar(0.85); this.group.add(b); } o = { orbs, trails: orbs.map(() => []), seen: 0 }; this.orbits.set(eid, o); }
    o.seen = this.time;
    o.orbs.forEach((b, i) => {
      const t = clock * GAME.orbitSpeed + (i / n) * TAU;
      b.position.set(x + Math.sin(t) * GAME.orbitRadius, 1 + Math.sin(this.time * 3 + i) * 0.12, z + Math.cos(t) * GAME.orbitRadius); b.rotation.y = t + Math.PI / 2;
      this.track(o!.trails[i], b.position, 0.24);
      if (Math.random() < 0.12) this.burst({ x: b.position.x, y: b.position.y, z: b.position.z, n: 1, color: ['#ff8a14', '#ffc04a'], speed: [0, 0.5], up: [0.3, 1.2], size: [0.14, 0.3], life: [0.2, 0.4], gravity: -1, shape: 0 });
    });
  }

  private track(t: TrailPoint[], p: THREE.Vector3, life: number) {
    const last = t.at(-1);
    if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.12) t.push({ x: p.x, y: p.y, z: p.z, t: this.time });
    while (t.length && this.time - t[0].t > life) t.shift();
    if (t.length > 26) t.shift();
  }

  /** Уклонение: пыль, вспышка и полосы ветра */
  dash(x: number, z: number, color: string) {
    this.ring(x, z, 1.5, color, 0.3, 0.35); this.flash(x, z, 2, color, 0.2, 0.7, 0.6);
    this.burst({ x, z, y: 0.2, n: 20, color: ['#e8dcc0', color], speed: [1.5, 5], up: [0.5, 2.8], add: 0.25, size: [0.14, 0.34] });
  }

  // ───────────── Именованные эффекты с сервера ─────────────

  play(name: string, x: number, z: number, r: number, ang: number, extra: number) {
    const q = Math.min(2.2, r / 3);
    switch (name) {
      case 'slash': {
        const second = extra & 1, st = styles(extra >> 1), c = st[0]?.[0] ?? (second ? '#ffcc80' : '#ffa840');
        // Широкое цветное сияние и поверх него яркое тонкое лезвие
        this.slash(x, z, r * 1.12, ang, 2.3, c, 0.3, !!second, 0.55); this.slash(x, z, r, ang, 2.2, '#ffe6c8', 0.18, !!second);
        for (const col of [['#ffd9a0', '#ffffff'], ...st]) this.burst({ x: x + Math.sin(ang) * r * 0.55, z: z + Math.cos(ang) * r * 0.55, n: 7, dir: ang, cone: 1, color: col, speed: [3, 9], up: [0.3, 2.5], size: [0.09, 0.24], life: [0.15, 0.38], spread: r * 0.35 });
        this.light(x + Math.sin(ang) * 1.5, z + Math.cos(ang) * 1.5, c, 22, 0.16); break;
      }
      case 'whirl':
        this.slash(x, z, r * 1.08, ang, TAU * 0.96, '#ff8c1e', 0.46, false, 0.45); this.slash(x, z, r * 0.8, ang + 2.1, TAU * 0.6, '#ffa060', 0.36, false, 0.4); this.slash(x, z, r, ang + 4.2, TAU * 0.6, '#ffd0a0', 0.28, false, 0.6);
        this.ring(x, z, r * 1.1, '#ffb27a', 0.42); this.decal('crack', x, z, r * 0.9, '#ff7a2c', 1);
        for (let i = 0; i < 6; i++) { const a = ang + (i / 6) * TAU; this.burst({ x: x + Math.sin(a) * r * 0.6, z: z + Math.cos(a) * r * 0.6, y: 0.4, n: 8, dir: a + 1.4, cone: 0.35, color: ['#ffd9a0', '#ff9a5c', '#ffffff'], speed: [5, 12], up: [0.5, 3.5], size: [0.12, 0.34], life: [0.25, 0.55] }); }
        this.light(x, z, '#ff9a5c', 30, 0.3); this.shake = Math.max(this.shake, 0.16); break;
      case 'slam': case 'quake':
        this.ring(x, z, r * 1.1, name === 'slam' ? '#ffcf8a' : '#ff8a5c', 0.5, 0.45);
        this.decal('crack', x, z, r * 1.05, '#ff8a3c', 1.8);
        if (name === 'slam') { this.ring(x, z, r * 0.65, '#ffb066', 0.28, 0.4); this.flash(x, z, r * 1.4, '#ff9a40', 0.18, 0.8, 0.55); this.burst({ x, z, y: 0.3, n: 24, color: ['#ffd9a0', '#ff9a3c'], speed: [4, 11], up: [3, 9], size: [0.12, 0.3], life: [0.3, 0.7], gravity: 16 }); }
        this.burst({ x, z, y: 0.2, n: 20 + 18 * q, color: ['#b89a78', '#7d6a58', '#e0c8a0'], speed: [2, 6 + r], up: [3, 9], size: [0.18, 0.52], life: [0.35, 0.9], gravity: 18, add: 0, spread: r * 0.5 });
        this.light(x, z, '#ffb070', 34, 0.28); this.shake = Math.max(this.shake, 0.17 * q + 0.06); break;
      case 'frost':
        this.ring(x, z, r * 1.05, '#9fe8ff', 0.55, 0.5); this.decal('frost', x, z, r, '#7fd0ff', 1.9); this.spikes(x, z, r, Math.round(12 + r * 3)); this.flash(x, z, r * 1.5, '#8fdcff', 0.25, 0.8, 0.8);
        this.burst({ x, z, y: 0.2, n: 50, color: ['#bff2ff', '#6fc8ff', '#ffffff'], speed: [0.5, 4], up: [2, 8], size: [0.14, 0.42], life: [0.4, 1], spread: r * 0.95, gravity: 7, add: 0.55 });
        this.burst({ x, z, y: 0.3, n: 12, color: ['#bfe8ff', '#e8f8ff'], speed: [0.4, 1.6], up: [0.2, 0.9], size: [0.6, 1.3], life: [0.6, 1.2], spread: r * 0.9, gravity: -0.3, shape: 0, add: 0.25 });
        this.light(x, z, '#8fe0ff', 80, 0.5); break;
      case 'meteor':
        this.ring(x, z, r * 1.25, '#ff9a3c', 0.55, 0.55); this.ring(x, z, r * 0.7, '#ffb050', 0.3, 0.5); this.decal('crack', x, z, r * 1.1, '#ff8a14', 2.6); this.flash(x, z, r * 1.7, '#ff961e', 0.24, 1.2, 0.65); this.pillar(x, z, r * 0.42, 7, '#ff961e', 0.45);
        this.burst({ x, z, y: 0.4, n: 64, color: ['#ff5a1f', '#ffb52e', '#ffe9a0'], speed: [3, 12], up: [3, 13], size: [0.18, 0.6], life: [0.35, 1.05], spread: r * 0.5, gravity: 14 });
        this.burst({ x, z, y: 0.3, n: 14, color: ['#5a4038', '#3a2c28'], speed: [3, 8], up: [6, 12], size: [0.25, 0.55], life: [0.5, 1], gravity: 20, add: 0 });
        this.burst({ x, z, y: 0.5, n: 14, color: ['#4a3a3a', '#2f2628'], speed: [1, 4], up: [1.5, 4], size: [0.7, 1.5], life: [0.6, 1.2], shape: 0, add: 0, gravity: -1.5 });
        this.light(x, z, '#ff9a3c', 80, 0.5); this.shake = Math.max(this.shake, 0.26); break;
      case 'blast':
        this.ring(x, z, r, '#ffb066', 0.32, 0.5); this.flash(x, z, r * 1.7, '#ff961e', 0.24);
        this.burst({ x, z, n: 24, color: ['#ff8a14', '#ffc04a', '#ffe9a0'], speed: [2, 8], up: [1, 6], size: [0.16, 0.44], life: [0.22, 0.6] }); this.light(x, z, '#ff9a3c', 46, 0.26); break;
      case 'darkblast':
        this.ring(x, z, r, '#d05fff', 0.42, 0.5); this.flash(x, z, r * 1.5, '#a050e0', 0.28); this.decal('rune', x, z, r, '#b06cff', 0.7);
        this.burst({ x, z, n: 32, color: ['#b04ae0', '#ff5fd2', '#5a2f9a'], speed: [2, 7], up: [2, 8], spread: r * 0.5, life: [0.3, 0.8], size: [0.14, 0.4] }); this.light(x, z, '#c05aff', 56, 0.35); break;
      case 'hex':
        this.decal('rune', x, z, r, '#b06cff', 1.5); this.ring(x, z, r, '#b06cff', 0.6, 0.4); this.ring(x, z, r * 0.6, '#8bff7a', 0.45, 0.4); this.pillar(x, z, r * 0.9, 3.2, '#9050e0', 0.7);
        this.burst({ x, z, y: 0.2, n: 44, color: ['#b06cff', '#8bff7a'], speed: [0.3, 1.8], up: [2, 6], spread: r, gravity: -1, life: [0.5, 1.2], shape: 0, size: [0.24, 0.62] }); this.light(x, z, '#a060ff', 60, 0.5); break;
      case 'raise':
        this.decal('rune', x, z, 1.7, '#8bff7a', 1.1); this.pillar(x, z, 0.8, 4, '#6be05a', 0.6); this.ring(x, z, 1.7, '#8bff7a', 0.5);
        this.burst({ x, z, y: 0.1, n: 26, color: ['#8bff7a', '#d9ffd0', '#5a4a6a'], speed: [0.5, 3], up: [3, 8], size: [0.14, 0.36] }); break;
      case 'thunder':
        this.bolt(new THREE.Vector3(x + rnd(-1.6, 1.6), 11, z + rnd(-1.6, 1.6)), new THREE.Vector3(x, 0.1, z), 0.14, new THREE.Color(2.2, 3.2, 5), 0.3, 0.6);
        this.ring(x, z, r, '#9fd0ff', 0.32, 0.5); this.flash(x, z, r * 2, '#8fc8ff', 0.22, 0.8); this.decal('crack', x, z, r * 0.8, '#7ab8ff', 1);
        this.burst({ x, z, y: 0.3, n: 22, color: ['#8fd0ff', '#ffffff', '#c8b0ff'], speed: [3, 9], up: [1, 7], size: [0.1, 0.28], life: [0.15, 0.45] }); this.light(x, z, '#9fc8ff', 90, 0.24); break;
      case 'warcry':
        for (let i = 0; i < 3; i++) this.ring(x, z, r * (1.15 - i * 0.28), ['#ffc04a', '#ff8a14', '#ffe6b0'][i], 0.62 - i * 0.12, 0.45);
        this.decal('crack', x, z, r * 0.7, '#ff9a2c', 1.4); this.pillar(x, z, 1.5, 6, '#ffa838', 0.55); this.flash(x, z, r * 1.2, '#ffa030', 0.22, 1, 0.5);
        this.burst({ x, z, y: 0.4, n: 46, color: ['#ffc04a', '#ff8a14', '#fff0c8'], speed: [r * 1.4, r * 2.6], up: [0.6, 3.5], drag: 2.6, size: [0.14, 0.4], life: [0.35, 0.75], gravity: 5 });
        this.light(x, z, '#ffb050', 50, 0.45); this.shake = Math.max(this.shake, 0.2); break;
      case 'harvest':
        this.decal('rune', x, z, r, '#7dff6a', 1.3); this.ring(x, z, r, '#8bff7a', 0.5, 0.5); this.ring(x, z, r * 0.6, '#b06cff', 0.4, 0.4); this.pillar(x, z, 1.1, 5, '#6be05a', 0.7);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; this.burst({ x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, y: 0.7, n: 4, dir: a + Math.PI, cone: 0.12, color: ['#8bff7a', '#d9ffd0', '#b06cff'], speed: [r * 1.7, r * 2.5], up: [0.2, 1.6], drag: 1.2, gravity: 0, life: [0.35, 0.6], shape: 0, size: [0.24, 0.55] }); }
        this.light(x, z, '#8bff7a', 56, 0.5); break;
      case 'spawn': this.ring(x, z, r, '#ff5f7a', 0.6); this.burst({ x, z, y: 0.1, n: 14, color: ['#ff5f7a', '#5a2f4a'], speed: [0.4, 2], up: [2, 6], life: [0.4, 0.8] }); break;
      case 'levelup':
        this.ring(x, z, 3.2, '#ffe27a', 0.8, 0.3); this.burst({ x, z, y: 0.2, n: 44, color: ['#ffe27a', '#fff6d0', '#ffb52e'], speed: [0.6, 2.6], up: [4, 9], life: [0.7, 1.3], gravity: 5 }); this.light(x, z, '#ffe08a', 22, 0.6); break;
      case 'revive': this.ring(x, z, r, '#8affc0', 0.8, 0.4); this.burst({ x, z, y: 0.2, n: 36, color: ['#8affc0', '#ffffff'], speed: [0.5, 2], up: [3, 7], life: [0.6, 1.2], gravity: 2 }); this.light(x, z, '#8affc0', 28, 0.6); break;
      case 'heal': this.burst({ x, z, y: 0.6, n: 14, color: ['#7dff9a', '#d8ffe0'], speed: [0.3, 1.2], up: [1.5, 4], gravity: -1, life: [0.5, 0.9] }); break;
      case 'soul': this.burst({ x, z, n: 5, color: ['#8bff7a', '#d9ffd0'], speed: [0.4, 1.4], up: [2, 5], gravity: -2, life: [0.5, 1], shape: 0, size: [0.2, 0.36] }); break;
      case 'spore':
        this.ring(x, z, r, '#a6e05a', 0.4, 0.5); this.decal('crack', x, z, r * 0.8, '#7ac83a', 1);
        this.burst({ x, z, y: 0.3, n: 34, color: ['#a6e05a', '#6d8a3a', '#e8ffb0'], speed: [2, 7], up: [2, 8], spread: r * 0.4, life: [0.35, 0.8], size: [0.16, 0.42] }); this.light(x, z, '#a6e05a', 40, 0.3); break;
      case 'roots':
        // Колья корней по всей линии удара
        for (let i = 1; i < r / 1.5; i++) { const px = x + Math.sin(ang) * i * 1.5, pz = z + Math.cos(ang) * i * 1.5; this.thorn(px, pz, i * 0.018); if (i % 2) this.burst({ x: px, z: pz, y: 0.2, n: 5, color: ['#6d4a30', '#a07a50', '#8bc34a'], speed: [1, 4], up: [2, 7], size: [0.16, 0.42], life: [0.35, 0.7], gravity: 16, add: 0 }); }
        this.shake = Math.max(this.shake, 0.2); break;
      case 'rootcone': case 'darkcone': {
        const c = name === 'rootcone' ? ['#8bc34a', '#c8e67a', '#6d4a30'] : ['#c05aff', '#ff7ae0', '#5a2f9a'];
        for (let i = 0; i < 3; i++) this.burst({ x, z, y: 0.8, n: 24, dir: ang, cone: extra / 2, color: c, speed: [r * (1 + i), r * (1.7 + i)], up: [0, 3], drag: 3.4, size: [0.22, 0.55], life: [0.25, 0.6], gravity: 4, add: name === 'rootcone' ? 0.3 : 0.85 });
        this.slash(x, z, r, ang, extra, c[0], 0.3, false, 0.8); this.light(x + Math.sin(ang) * 4, z + Math.cos(ang) * 4, c[0], 70, 0.35); this.shake = Math.max(this.shake, 0.2); break;
      }
      case 'firecone': {
        for (let i = 0; i < 3; i++) this.burst({ x, z, y: 0.8, n: 26, dir: ang, cone: extra / 2, color: ['#ff5a1f', '#ffb52e', '#ffe9a0'], speed: [r * (1 + i), r * (1.7 + i)], up: [0, 3], drag: 3.4, size: [0.25, 0.6], life: [0.25, 0.6], gravity: 4 });
        this.slash(x, z, r, ang, extra, '#ff7a3c', 0.3); this.light(x + Math.sin(ang) * 4, z + Math.cos(ang) * 4, '#ff7a2c', 90, 0.35); this.shake = Math.max(this.shake, 0.2); break;
      }
      case 'roar': this.ring(x, z, r * 1.6, '#ff6a3c', 0.9, 0.2); this.ring(x, z, r, '#ffb52e', 0.6, 0.2); this.shake = Math.max(this.shake, 0.4); break;
      case 'shieldbreak': this.ring(x, z, r * 2, '#ffe9a0', 0.8); this.burst({ x, z, y: 2.5, n: 70, color: ['#ffb52e', '#ffe9a0'], speed: [4, 12], up: [2, 9], size: [0.2, 0.6], life: [0.5, 1.1], spread: 2 }); this.shake = Math.max(this.shake, 0.35); this.light(x, z, '#ffd27a', 140, 0.6, 3); break;
      case 'cataclysm':
        for (let i = 0; i < 26; i++) { const a = rnd(0, TAU), d = Math.sqrt(Math.random()) * r; this.burst({ x: Math.sin(a) * d, z: Math.cos(a) * d, y: 0.2, n: 9, color: ['#ff4a14', '#ffb52e', '#ffe9a0'], speed: [0.5, 3], up: [5, 14], size: [0.25, 0.7], life: [0.4, 1], gravity: 10 }); }
        this.ring(0, 0, r, '#ff5a1f', 0.8, 0.6); this.light(0, 0, '#ff7a2c', 260, 0.8, 6); this.shake = Math.max(this.shake, 0.6); break;
      case 'bossdeath':
        for (let i = 0; i < 5; i++) setTimeout(() => { this.ring(x, z, 6 + i * 3, '#ffb52e', 0.9); this.burst({ x, z, y: 1 + i, n: 80, color: ['#ff4a14', '#ffb52e', '#fff0a0'], speed: [3, 14], up: [4, 14], size: [0.2, 0.7], life: [0.6, 1.6], spread: 2 }); this.shake = 0.5; this.light(x, z, '#ffb52e', 200, 0.6, 3); }, i * 420);
        break;
    }
  }

  /** Острый корень выскакивает из земли и уходит обратно */
  private thorn(x: number, z: number, wait: number) {
    const o = new THREE.Mesh(this.dartGeo, this.rootMat), s = rnd(1.8, 3.2), tilt = rnd(-0.35, 0.35);
    o.rotation.set(-Math.PI / 2 + tilt, 0, tilt); o.scale.set(3.2, 3.2, s); o.visible = false;
    this.add(o, 0.7 + wait, (k) => { const q = (k * (0.7 + wait) - wait) / 0.7; o.visible = q > 0; o.position.set(x, -1.2 + 1.7 * Math.min(1, q * 6) - 1.7 * Math.max(0, q * 3 - 2), z); }, () => {});
  }
  private readonly rootMat = new THREE.MeshLambertMaterial({ color: '#7a5638' });

  private falling(x: number, z: number, r: number, t: number, boss: boolean, tone = '') {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(tone || (boss ? '#ff5a1f' : '#ffa828')).multiplyScalar(boss ? 2 : 1.25) }), o = new THREE.Mesh(this.orbGeo, m);
    o.scale.setScalar(r * (boss ? 0.32 : 0.4));
    if (!boss) { const g = this.glow('meteor', '#ff961e', 4.2); o.add(g); g.scale.setScalar(4.2); }
    this.add(o, t, (k) => {
      const h = (1 - k) * 17; o.position.set(x - h * 0.45, h + 0.4, z - h * 0.3); o.rotation.set(k * 6, k * 9, 0);
      this.burst({ x: o.position.x, y: o.position.y, z: o.position.z, n: 2, color: tone ? [tone, '#ffffff', '#3a3a3a'] : ['#ff8a14', '#ffc04a', '#5a3a3a'], speed: [0.2, 1.2], up: [0, 2], size: [0.25, 0.6], life: [0.25, 0.55], gravity: -1 });
    }, () => m.dispose());
  }

  zones(rows: ZoneRow[], dt: number) {
    for (const [id, look, , x, z, r, , , , age, delay, dur] of rows) {
      if (!this.zoneSeen.has(id)) {
        this.zoneSeen.add(id);
        if (look === 'flame') this.decal('crack', x, z, r, '#ff8a14', Math.max(0.3, dur - age));
        if (look === 'tempest') { this.decal('rune', x, z, r, '#7ab8ff', dur + delay - age); this.ring(x, z, r, '#9fd0ff', 0.5, 0.4); }
        if (look === 'arrows') this.decal('rune', x, z, r, '#9be564', dur + delay - age);
        if (look === 'meteor' || look.startsWith('boss')) { const t = Math.min(0.75, Math.max(0.1, delay - age)); setTimeout(() => this.falling(x, z, r, t, look !== 'meteor', look === 'bossspore' ? '#9be04a' : look === 'bosssoul' ? '#c05aff' : ''), Math.max(0, delay - age - t) * 1000); }
      }
      if (age < delay || dur <= 0) continue;
      const rate = (n: number) => Math.random() < n * dt;
      if (look === 'arrows') for (let i = 0; i < 3; i++) if (rate(26)) {
        const a = rnd(0, TAU), d = Math.sqrt(Math.random()) * r, o = new THREE.Mesh(this.dartGeo, this.shotMats.get('arrow') ?? new THREE.MeshBasicMaterial({ color: '#e8ffb0' })), ax = x + Math.sin(a) * d, az = z + Math.cos(a) * d;
        o.scale.set(1.2, 1.2, 1.5); o.rotation.x = Math.PI / 2;
        let hit = false;
        this.add(o, 0.4, (k) => { o.position.set(ax, Math.max(0.5, 9 * (1 - k * 2)), az); if (k > 0.47 && !hit) { hit = true; this.burst({ x: ax, z: az, y: 0.15, n: 4, color: ['#c8f58a', '#f4ffd8'], speed: [1, 4], up: [1, 4], size: [0.09, 0.2], life: [0.15, 0.35] }); } }, () => {});
      }
      if (look === 'flame' && rate(16)) this.burst({ x, z, y: 0.1, n: 1, color: ['#ff8a14', '#ffc04a', '#ff961e'], speed: [0, 0.4], up: [1.4, 3.2], spread: r * 0.8, gravity: -1, life: [0.3, 0.65], size: [0.22, 0.5], shape: 0 });
      if (look === 'tempest' && rate(30)) this.burst({ x, z, y: 0.2, n: 1, color: ['#8fd0ff', '#ffffff', '#b8a8ff'], speed: [0.5, 2], up: [1, 4], spread: r, gravity: 0, life: [0.25, 0.6], size: [0.1, 0.26] });
      if (look === 'pool' && rate(22)) this.burst({ x, z, y: 0.15, n: 1, color: ['#ff6a4a', '#b8d04a', '#ff9a6a'], speed: [0.1, 0.5], up: [0.6, 2], spread: r * 0.9, gravity: -0.4, life: [0.5, 1], size: [0.2, 0.5], shape: 0, add: 0.5 });
      if (look === 'toxic' && rate(18)) this.burst({ x, z, y: 0.2, n: 1, color: ['#8be04a', '#4a9a3a', '#c8ff7a'], speed: [0.1, 0.6], up: [0.2, 1.1], spread: r * 0.85, gravity: -0.3, life: [0.7, 1.4], size: [0.4, 0.95], shape: 0, add: 0.25 });
      if (look === 'hex' && rate(26)) this.burst({ x, z, y: 0.1, n: 1, color: ['#b06cff', '#8bff7a'], speed: [0, 0.3], up: [1, 2.5], spread: r, gravity: -0.5, life: [0.6, 1.2], shape: 0, size: [0.2, 0.4] });
    }
    if (this.zoneSeen.size > 400) this.zoneSeen.clear();
  }

  update(dt: number) {
    this.shake *= Math.exp(-7 * dt);
    this.time += dt;
    this.ribbons.begin();
    for (const s of this.shots.values()) {
      s.life -= dt;
      if (s.life < -0.25) { s.obj.visible = false; continue; }
      const k = 1 - Math.exp(-14 * dt), mx = s.cx * k, mz = s.cz * k; s.cx -= mx; s.cz -= mz;
      s.obj.position.x += s.vx * dt + mx; s.obj.position.z += s.vz * dt + mz;
      const look = SHOT[s.look] ?? SHOT.shadow;
      if (look.kind !== 'wave') s.obj.rotateZ(dt * 9);
      if (look.ribbon) { this.track(s.trail, s.obj.position, look.tail!); this.ribbons.add(s.trail, this.time, look.tail!, look.ribbon, this.tint(look.color), 1.25); }
      s.acc += dt;
      if (s.acc > 0.028) { s.acc = 0; const d = look; for (const c of styles(s.style)) this.burst({ x: s.obj.position.x, z: s.obj.position.z, y: 1.05, n: 1, color: c, speed: [0.2, 1.4], up: [-0.4, 1.4], size: [0.12, 0.32], life: [0.2, 0.45], gravity: 0 });
        this.burst({ x: s.obj.position.x, z: s.obj.position.z, y: 1.05, n: 1, color: d.trail[Math.floor(Math.random() * d.trail.length)], speed: [0, 0.5], up: [-0.2, 0.6], size: d.kind === 'orb' ? [0.2, d.ribbon ? d.size * 1.35 : 0.42] : [0.08, 0.16], life: [0.16, 0.36], gravity: 0, shape: d.kind === 'orb' ? 0 : 1 }); }
    }
    for (const g of this.ghosts) { const d = SHOT[g.look]; while (g.trail.length && this.time - g.trail[0].t > d.tail!) g.trail.shift(); this.ribbons.add(g.trail, this.time, d.tail!, d.ribbon!, this.tint(d.color), 1.25); }
    this.ghosts = this.ghosts.filter((g) => g.trail.length > 1);
    for (const [eid, o] of this.orbits) {
      if (this.time - o.seen > 0.1) { for (const b of o.orbs) b.removeFromParent(); this.orbits.delete(eid); continue; }
      for (const t of o.trails) this.ribbons.add(t, this.time, 0.24, 0.2, this.tint('#ff8c14'), 1.1);
    }
    this.ribbons.end();
    const flying = this.timed;
    this.timed = [];
    const left = flying.filter((o) => {
      o.t += dt;
      const k = Math.min(1, o.t / o.dur);
      o.step(k);
      if (k < 1) return true;
      o.obj.removeFromParent(); o.free();
      return false;
    });
    this.timed = left.concat(this.timed);
    for (const s of this.lights) { s.t = Math.max(0, s.t - dt); s.l.intensity = s.t > 0 ? s.p * (s.t / s.dur) : 0; }
    this.particles.update(dt);
  }

  /** Показывает по разу все эффекты в точке, чтобы видеокарта собрала их шейдеры до боя, а не посреди удара */
  warm(x: number, z: number, draw: () => void) {
    for (const n of ['slash', 'whirl', 'slam', 'frost', 'meteor', 'blast', 'darkblast', 'hex', 'raise', 'thunder', 'warcry', 'harvest', 'spore', 'roots', 'rootcone', 'darkcone', 'spawn']) this.play(n, x, z, 3, 0, 1);
    this.chain([x, z, x + 3, z]);
    Object.keys(SHOT).forEach((l, i) => this.shot(-1 - i, l, x, z, 1, 0, 1));
    this.orbit(-1, 1, x, z, 0);
    this.update(0.03);
    draw();
    this.clear(); this.particles.reset(); this.shake = 0;
    for (const s of this.lights) { s.t = 0; s.l.intensity = 0; }
  }

  clear() {
    for (const s of this.shots.values()) s.obj.removeFromParent();
    this.shots.clear(); this.ghosts = [];
    for (const o of this.orbits.values()) for (const b of o.orbs) b.removeFromParent();
    this.orbits.clear();
    for (const o of this.timed) { o.obj.removeFromParent(); o.free(); }
    this.timed = [];
  }
}
