import type { LevelGeo } from './level';

/** Сетка проходимости и поля расстояний: враги обходят углы и препятствия. */
export class NavGrid {
  readonly w: number;
  readonly h: number;
  private readonly x0: number;
  private readonly z0: number;
  private readonly walk: Uint8Array;

  constructor(geo: LevelGeo) {
    const b = geo.bounds;
    this.x0 = Math.floor(b.x0) - 1; this.z0 = Math.floor(b.z0) - 1;
    this.w = Math.ceil(b.x1) + 2 - this.x0; this.h = Math.ceil(b.z1) + 2 - this.z0;
    this.walk = new Uint8Array(this.w * this.h);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + i + 0.5, z = this.z0 + j + 0.5;
      const [cx, cz] = geo.collide(x, z, 0.6);
      this.walk[j * this.w + i] = Math.hypot(cx - x, cz - z) < 0.05 ? 1 : 0;
    }
  }

  private idx(x: number, z: number) {
    const i = Math.floor(x - this.x0), j = Math.floor(z - this.z0);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }

  walkable(x: number, z: number) { const k = this.idx(x, z); return k >= 0 && this.walk[k] === 1; }

  /** Прямая видимость по проходимым клеткам */
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.5);
    for (let i = 1; i < n; i++) if (!this.walkable(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
    return true;
  }

  /** Расстояния в клетках от точки до всех клеток */
  field(x: number, z: number, out?: Int32Array): Int32Array {
    const f = out ?? new Int32Array(this.w * this.h);
    f.fill(-1);
    const start = this.nearest(x, z);
    if (start < 0) return f;
    const q = new Int32Array(this.w * this.h);
    let head = 0, tail = 0;
    q[tail++] = start; f[start] = 0;
    while (head < tail) {
      const k = q[head++], i = k % this.w;
      const next = [i > 0 ? k - 1 : -1, i < this.w - 1 ? k + 1 : -1, k - this.w, k + this.w];
      for (const n of next) if (n >= 0 && n < f.length && this.walk[n] && f[n] < 0) { f[n] = f[k] + 1; q[tail++] = n; }
    }
    return f;
  }

  private nearest(x: number, z: number): number {
    const k = this.idx(x, z);
    if (k >= 0 && this.walk[k]) return k;
    for (let r = 1; r < 6; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const n = this.idx(x + dx, z + dz);
      if (n >= 0 && this.walk[n]) return n;
    }
    return -1;
  }

  /** Направление к источнику поля; null, если пути нет или мы уже на месте */
  steer(f: Int32Array, x: number, z: number): [number, number] | null {
    const k = this.nearest(x, z);
    if (k < 0) return null;
    const i = k % this.w, j = (k / this.w) | 0;
    let best = f[k] < 0 ? 1e9 : f[k], bi = i, bj = j;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ni = i + di, nj = j + dj;
      if ((!di && !dj) || ni < 0 || nj < 0 || ni >= this.w || nj >= this.h) continue;
      const n = nj * this.w + ni;
      if (f[n] < 0 || (di && dj && (!this.walk[j * this.w + ni] || !this.walk[nj * this.w + i]))) continue;
      const c = f[n] + (di && dj ? 0.4 : 0);
      if (c < best) { best = c; bi = ni; bj = nj; }
    }
    if (bi === i && bj === j) return null;
    const vx = this.x0 + bi + 0.5 - x, vz = this.z0 + bj + 0.5 - z, l = Math.hypot(vx, vz) || 1;
    return [vx / l, vz / l];
  }
}
