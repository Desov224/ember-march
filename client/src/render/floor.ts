import * as THREE from 'three';

/** Рисунок пола: R тень шва, G оттенок плиты, B блик на кромке. Плитка бесшовная, строится один раз. */
export const FLOOR_SIZE = { slab: 21, tile: 16 };
const N = 512, cache = new Map<string, THREE.DataTexture>();
const step = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

export function floorTexture(kind: 'slab' | 'tile'): THREE.DataTexture {
  const old = cache.get(kind);
  if (old) return old;
  const px = new Uint8Array(N * N * 4), size = FLOOR_SIZE[kind], n = kind === 'slab' ? 6 : size / 2, cell = size / n, mod = (v: number) => ((v % n) + n) % n;
  const cx = new Float32Array(25), cy = new Float32Array(25);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i / N) * n, v = (j / N) * n;
    let edge: number, dx: number, dy: number, tone: number;
    if (kind === 'slab') {
      // Крупные плиты неправильной формы: ближайший центр и расстояние до границы с соседним
      const gx = Math.floor(u), gy = Math.floor(v); let best = 0, bd = 9;
      for (let k = 0; k < 25; k++) {
        const x = gx + (k % 5) - 2, y = gy + Math.floor(k / 5) - 2;
        cx[k] = x + 0.5 + (hash(mod(x), mod(y)) - 0.5) * 0.72; cy[k] = y + 0.5 + (hash(mod(x) + 19, mod(y) + 7) - 0.5) * 0.72;
        const d = (cx[k] - u) ** 2 + (cy[k] - v) ** 2; if (d < bd) { bd = d; best = k; }
      }
      edge = 9; dx = u - cx[best]; dy = v - cy[best];
      for (let k = 0; k < 25; k++) if (k !== best) { const ax = cx[k] - cx[best], ay = cy[k] - cy[best], l = Math.hypot(ax, ay); edge = Math.min(edge, (l / 2) - (dx * ax + dy * ay) / l); }
      tone = hash(mod(gx + (best % 5) - 2) + 3, mod(gy + Math.floor(best / 5) - 2) + 11);
    } else {
      const row = Math.floor(v), x = u + (row % 2) * 0.5, col = Math.floor(x); dx = x - col - 0.5; dy = v - row - 0.5;
      edge = 0.5 - Math.max(Math.abs(dx), Math.abs(dy)); tone = hash(mod(col) + 5, row + 2);
    }
    edge *= cell;
    const l = Math.hypot(dx, dy) || 1, lit = -(dx + dy * 0.6) / l, rim = step(0.08, 0.2, edge) * (1 - step(0.2, 0.46, edge)), k = (j * N + i) * 4;
    px[k] = 255 * Math.min(1, 1 - step(0.02, 0.13, edge) + rim * Math.max(0, -lit) * 0.4); px[k + 1] = 255 * tone; px[k + 2] = 255 * rim * Math.max(0, lit); px[k + 3] = 255;
  }
  const t = new THREE.DataTexture(px, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  cache.set(kind, t);
  return t;
}

/** Пол: цвет вершин это трава или край, а плиты накладываются поверх там, где можно ходить (aD < 0) */
export function floorMaterial(kind: 'slab' | 'tile', a: string, b: string): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uFloor: { value: floorTexture(kind) }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uRag: { value: kind === 'slab' ? 1.5 : 0 }, uSize: { value: 1 / FLOOR_SIZE[kind] } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aD; varying float vD; varying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xz; vD = aD;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFloor; uniform vec3 uA, uB; uniform float uRag, uSize; varying float vD; varying vec2 vP;').replace('#include <color_fragment>', /* glsl */ `
      { vec3 f = texture2D(uFloor, vP * uSize).rgb;
        vec3 g = mix(uA, uB, f.g) * (1. - .5 * f.r) * (1. + .5 * f.b);
        g = mix(g, vColor.rgb * (1. - .4 * f.r), step(.9, f.g) * .45);
        g *= 1. - .34 * smoothstep(-2.2, .4, vD);
        diffuseColor.rgb = mix(g, vColor.rgb, smoothstep(.0, .3, vD + (f.g - .6) * uRag)); }`);
  };
  m.customProgramCacheKey = () => 'floor';
  return m;
}
