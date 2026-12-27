import { LEVELS, PROP_SIZE, type Area, type LevelDef, type PropKind } from './config/levels';
import { clamp, dist, makeRng } from './util';

export interface Obstacle { kind: PropKind; x: number; z: number; r: number; hx: number; hz: number; box: boolean; tall: boolean; scale: number; rot: number }

function areaDist(a: Area, x: number, z: number): number {
  if (a.t === 'path') {
    const [px, pz] = nearestOnSegment(a.a[0], a.a[1], a.b[0], a.b[1], x, z);
    return dist(x, z, px, pz) - a.r;
  }
  const dx = Math.abs(x - a.c[0]) - a.h[0], dz = Math.abs(z - a.c[1]) - a.h[1];
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
}

function nearestOnSegment(ax: number, az: number, bx: number, bz: number, x: number, z: number): [number, number] {
  const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz;
  const t = l2 ? clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1) : 0;
  return [ax + vx * t, az + vz * t];
}

/** Ближайшая точка внутри области, уменьшенной на радиус тела */
function clampToArea(a: Area, x: number, z: number, rad: number): [number, number] {
  if (a.t === 'rect') {
    return [clamp(x, a.c[0] - a.h[0] + rad, a.c[0] + a.h[0] - rad), clamp(z, a.c[1] - a.h[1] + rad, a.c[1] + a.h[1] - rad)];
  }
  const [px, pz] = nearestOnSegment(a.a[0], a.a[1], a.b[0], a.b[1], x, z);
  const d = dist(x, z, px, pz), m = a.r - rad;
  return d <= m ? [x, z] : [px + ((x - px) / d) * m, pz + ((z - pz) / d) * m];
}

/** Геометрия уровня. Строится из конфига и seed одинаково на сервере и клиенте. */
export class LevelGeo {
  readonly obstacles: Obstacle[] = [];
  readonly bounds = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };

  constructor(readonly def: LevelDef, readonly index: number, seed: number) {
    const b = this.bounds;
    for (const a of def.areas) {
      const pts = a.t === 'rect'
        ? [[a.c[0] - a.h[0], a.c[1] - a.h[1]], [a.c[0] + a.h[0], a.c[1] + a.h[1]]]
        : [[Math.min(a.a[0], a.b[0]) - a.r, Math.min(a.a[1], a.b[1]) - a.r], [Math.max(a.a[0], a.b[0]) + a.r, Math.max(a.a[1], a.b[1]) + a.r]];
      b.x0 = Math.min(b.x0, pts[0][0]); b.z0 = Math.min(b.z0, pts[0][1]);
      b.x1 = Math.max(b.x1, pts[1][0]); b.z1 = Math.max(b.z1, pts[1][1]);
    }
    const rng = makeRng(seed + index * 7919);
    for (const p of def.props) this.addProp(p.kind, p.at[0], p.at[1], p.scale ?? 1, p.rot ?? 0);
    for (const s of def.scatter) {
      for (let placed = 0, tries = 0; placed < s.count && tries < 400; tries++) {
        const x = b.x0 + rng() * (b.x1 - b.x0), z = b.z0 + rng() * (b.z1 - b.z0);
        const scale = 0.85 + rng() * 0.4, rot = rng() * Math.PI * 2;
        if (!this.canScatter(s.kind, x, z, scale)) continue;
        this.addProp(s.kind, x, z, scale, rot);
        placed++;
      }
    }
  }

  private addProp(kind: PropKind, x: number, z: number, scale: number, rot: number) {
    const s = PROP_SIZE[kind];
    this.obstacles.push({
      kind, x, z, scale, rot, box: !!s.h, tall: s.tall,
      r: (s.r ?? Math.max(...s.h!)) * scale, hx: (s.h?.[0] ?? 0) * scale, hz: (s.h?.[1] ?? 0) * scale,
    });
  }

  /** Препятствие либо у самого края, либо вокруг него остаётся широкий проход */
  private canScatter(kind: PropKind, x: number, z: number, scale: number): boolean {
    const r = (PROP_SIZE[kind].r ?? 1.5) * scale, d = this.dist(x, z);
    const hugging = d < 0.3 && d > -r * 0.6, free = d < -(r + 2.2);
    if (!hugging && !free) return false;
    const { spawn, portal, encounters } = this.def;
    if (dist(x, z, spawn[0], spawn[1]) < 5 || dist(x, z, portal[0], portal[1]) < 6) return false;
    if (encounters.some((e) => dist(x, z, e.at[0], e.at[1]) < 3)) return false;
    return this.obstacles.every((o) => dist(x, z, o.x, o.z) > o.r + r + 2.4);
  }

  /** Расстояние до границы: отрицательное внутри уровня */
  dist(x: number, z: number): number {
    let d = Infinity;
    for (const a of this.def.areas) d = Math.min(d, areaDist(a, x, z));
    return d;
  }

  /** Возвращает допустимую позицию для тела радиуса rad */
  collide(x: number, z: number, rad: number): [number, number] {
    for (let it = 0; it < 2; it++) {
      for (const o of this.obstacles) {
        if (o.box) {
          const dx = x - o.x, dz = z - o.z;
          const ox = o.hx + rad - Math.abs(dx), oz = o.hz + rad - Math.abs(dz);
          if (ox <= 0 || oz <= 0) continue;
          if (ox < oz) x += dx < 0 ? -ox : ox; else z += dz < 0 ? -oz : oz;
        } else {
          const dx = x - o.x, dz = z - o.z, m = o.r + rad, d2 = dx * dx + dz * dz;
          if (d2 >= m * m) continue;
          const d = Math.sqrt(d2) || 0.001;
          x = o.x + (dx / d) * m; z = o.z + (dz / d) * m;
        }
      }
      let best: [number, number] | null = null, bestD = Infinity;
      for (const a of this.def.areas) {
        const c = clampToArea(a, x, z, rad), d = dist(x, z, c[0], c[1]);
        if (d < bestD) { bestD = d; best = c; }
        if (d === 0) break;
      }
      if (best) [x, z] = best;
    }
    return [x, z];
  }

  /** Снаряд упёрся в стену или высокое препятствие */
  blocksShot(x: number, z: number): boolean {
    for (const o of this.obstacles) {
      if (!o.tall) continue;
      if (o.box ? Math.abs(x - o.x) < o.hx && Math.abs(z - o.z) < o.hz : (x - o.x) ** 2 + (z - o.z) ** 2 < o.r * o.r) return true;
    }
    return this.dist(x, z) > 0.8;
  }
}

export const buildLevel = (index: number, seed: number) => new LevelGeo(LEVELS[index], index, seed);
