import { GAME } from '../../shared/config/game';
import type { Element } from '../../shared/config/classes';
import { angDiff, clamp, dist, dist2, r2 } from '../../shared/util';
import type { HitOpts, Player, Projectile, Unit } from './types';
import type { World } from './world';

/**
 * Навыки из карточек: самонаведение, эффекты попаданий, автоматические атаки.
 * Всё зависит только от характеристик игрока, поэтому навыки свободно сочетаются.
 */

/** Биты вида выстрела: клиент добавляет к следу огонь, искры, иней или яд */
export const shotStyle = (p: Player): number => {
  const s = p.stats;
  return (s.burn ? 1 : 0) | (s.chain || s.thunder || s.ballLightning ? 2 : 0) | (s.freezeChance ? 4 : 0) | (s.poison ? 8 : 0);
};

const free = (u: Unit) => !u.owner && !u.dead && !u.immune;

/** Ближайшие проснувшиеся враги в прямой видимости. Спящие группы навыки сами не будят. */
function nearest(w: World, x: number, z: number, r: number, n: number, skip?: Set<number>): Unit[] {
  return [...w.units.values()]
    .filter((u) => free(u) && u.awake && !skip?.has(u.eid) && dist2(u.x, u.z, x, z) < (r + u.radius) ** 2)
    .sort((a, b) => dist2(a.x, a.z, x, z) - dist2(b.x, b.z, x, z))
    .filter((u) => w.nav.clear(x, z, u.x, u.z)).slice(0, n);
}

// ───────────── Снаряды ─────────────

const redirect = (w: World, b: Projectile) => w.ev(['h', b.id, r2(b.x), r2(b.z), r2(b.vx), r2(b.vz), r2(b.life)]);

/** Доворот к цели. Прицел игрока важен: обычный выстрел ищет врага только перед собой. */
function steer(w: World, b: Projectile, dt: number) {
  const speed = Math.hypot(b.vx, b.vz), ang = Math.atan2(b.vx, b.vz);
  let t = b.target ? w.units.get(b.target) : undefined;
  if (t && (!free(t) || b.hit.has(t.eid))) t = undefined;
  if (!t && w.tick % 3 === b.id % 3) {
    const reach = b.seekAll ? 15 : 9, cone = b.seekAll ? 7 : 1.2;
    let best = Infinity;
    for (const u of w.units.values()) {
      if (!free(u) || b.hit.has(u.eid) || (b.seekAll && !u.awake)) continue;
      const d = dist(u.x, u.z, b.x, b.z), off = Math.abs(angDiff(Math.atan2(u.x - b.x, u.z - b.z), ang)), score = d * (1 + off * 1.5);
      if (d < reach && off < cone && score < best && w.nav.clear(b.x, b.z, u.x, u.z)) { best = score; t = u; }
    }
    b.target = t?.eid ?? 0;
  }
  if (t) {
    const max = b.homing * 0.24 * speed * dt, turn = clamp(angDiff(Math.atan2(t.x - b.x, t.z - b.z), ang), -max, max);
    if (Math.abs(turn) > 1e-3) { b.vx = Math.sin(ang + turn) * speed; b.vz = Math.cos(ang + turn) * speed; b.turned = true; }
  }
  if (b.turned && w.tick % GAME.snapshotEvery === 0) { b.turned = false; redirect(w, b); }
}

/** Шаровая молния: снаряд в полёте бьёт током врагов рядом */
function zap(w: World, b: Projectile, dt: number) {
  b.zapAt -= dt;
  if (b.zapAt > 0) return;
  const p = b.owner!, [u] = nearest(w, b.x, b.z, 3.4 * p.stats.area, 1, b.zapped);
  b.zapAt = 0.1;
  // Каждого врага рядом бьём по разу, затем можно по новому кругу
  if (!u) { b.zapped.clear(); return; }
  b.zapped.add(u.eid);
  w.ev(['c', [r2(b.x), r2(b.z), r2(u.x), r2(u.z)]]);
  w.hitUnit(p, u, p.stats.damage * 0.3 * p.stats.ballLightning, { el: 'lightning', noProc: true });
}

export function stepShot(w: World, b: Projectile, dt: number) {
  if (b.hostile) return;
  if (b.homing) steer(w, b, dt);
  if (b.basic && b.owner!.stats.ballLightning) zap(w, b, dt);
}

/** Осколки разлетаются от первой цели */
export function splitShot(w: World, b: Projectile, from: Unit) {
  const p = b.owner!, n = b.split, base = Math.atan2(b.vx, b.vz);
  b.split = 0;
  for (let i = 0; i < n; i++) {
    const ang = base + (n > 1 ? (i / (n - 1) - 0.5) * 2.4 : 0);
    w.shoot({ look: 'shard', x: b.x, z: b.z, hostile: false, owner: p, damage: b.damage * 0.35, el: b.el, homing: b.homing, hit: new Set([from.eid]), style: b.style }, ang, 20, 7);
  }
}

/** Рикошет: снаряд, который должен был исчезнуть, летит к следующему врагу */
export function bounceShot(w: World, b: Projectile): boolean {
  if (b.bounce <= 0) return false;
  const [u] = nearest(w, b.x, b.z, 8, 1, b.hit);
  if (!u) return false;
  const speed = Math.hypot(b.vx, b.vz), d = dist(u.x, u.z, b.x, b.z) || 1;
  b.bounce--; b.damage *= 0.75; b.pierce = 0; b.target = u.eid;
  b.vx = ((u.x - b.x) / d) * speed; b.vz = ((u.z - b.z) / d) * speed; b.life = 10 / speed;
  redirect(w, b);
  return true;
}

function spirit(w: World, p: Player, x: number, z: number, ang: number, dmg: number, look: string, el: Element) {
  w.shoot({ look, x, z, hostile: false, owner: p, damage: p.stats.damage * dmg, el, homing: 2.6, seekAll: true, style: 0 }, ang, 13, 20);
}

// ───────────── Попадания и гибель врагов ─────────────

function thunder(w: World, p: Player, x: number, z: number, mul: number) {
  const r = 1.8 * p.stats.area;
  w.fx('thunder', x, z, r);
  for (const u of w.enemiesIn(x, z, r)) w.hitUnit(p, u, p.stats.damage * mul, { el: 'lightning', noProc: true, stun: 0.25 });
}

export function onHit(w: World, p: Player, u: Unit, o: HitOpts) {
  if (!o.basic || !p.stats.thunder || w.T < p.auto.thunder || w.rng() >= p.stats.thunder) return;
  p.auto.thunder = w.T + 0.2;
  const { x, z } = u;
  w.after(0.06, () => thunder(w, p, x, z, 1.4));
}

export function onKill(w: World, u: Unit, by: Player | null) {
  const f = u.burnT > 0 ? u.dotBy : null;
  if (f?.stats.fireDeath) {
    const r = 2.8 * f.stats.area;
    w.fx('blast', u.x, u.z, r);
    for (const v of w.enemiesIn(u.x, u.z, r)) { w.hitUnit(f, v, f.stats.damage * f.stats.fireDeath, { el: 'fire', noProc: true }); if (!v.dead) w.dot(v, f, 'burn', f.stats.damage * 0.4); }
  }
  if (!by || !w.active(by)) return;
  const s = by.stats;
  if (s.soulMissile) for (let i = 0; i < s.soulMissile; i++) spirit(w, by, u.x, u.z, w.rng() * 6.28, 0.8, 'soulbolt', 'dark');
  if (s.toxicCloud && w.T >= by.auto.cloud && w.rng() < s.toxicCloud) {
    by.auto.cloud = w.T + 0.5;
    const { x, z } = u, r = 2.4 * s.area;
    w.addZone({ look: 'toxic', x, z, r, hostile: false, duration: 3, every: 0.5, tick: () => { for (const v of w.enemiesIn(x, z, r)) w.hitUnit(by, v, by.stats.damage * 0.35, { el: 'poison', noProc: true, slow: 0.2 }); } });
  }
}

// ───────────── Автоматические атаки ─────────────

export function onDodge(w: World, p: Player) {
  if (!p.stats.dashFire) return;
  const { x, z } = p.move, r = 2.8 * p.stats.area;
  w.fx('blast', x, z, r);
  for (const u of w.enemiesIn(x, z, r)) w.hitUnit(p, u, p.stats.damage * 1.3 * p.stats.dashFire, { el: 'fire', kb: 7, fromX: x, fromZ: z });
}

export function stepAuto(w: World, p: Player, dt: number) {
  const s = p.stats, a = p.auto, { x, z } = p.move, k = 1 - s.cdr;
  /** Готовый навык ждёт цель и не тратится впустую */
  const ready = (key: 'bolt' | 'spirit' | 'nova' | 'trail') => (a[key] = Math.max(0, a[key] - dt)) <= 0;

  if (s.autoBolt && ready('bolt')) {
    const t = nearest(w, x, z, 11, s.autoBolt);
    if (t.length) { a.bolt = 2.2 * k; for (const u of t) thunder(w, p, u.x, u.z, 1.1); }
  }
  if (s.spirits && ready('spirit') && nearest(w, x, z, 13, 1).length) {
    a.spirit = 2.4 * k;
    const n = 1 + s.spirits;
    for (let i = 0; i < n; i++) spirit(w, p, x, z, p.ang + Math.PI + (i - (n - 1) / 2) * 0.9, 0.7, 'spirit', 'lightning');
  }
  if (s.frostNova && ready('nova')) {
    const r = 4 * s.area;
    if (nearest(w, x, z, r - 0.6, 1).length) {
      a.nova = 5.5 * k;
      w.fx('frost', x, z, r);
      for (const u of w.enemiesIn(x, z, r)) w.hitUnit(p, u, s.damage * 0.8 * s.frostNova, { el: 'ice', freeze: 0.8, slow: 0.45 });
    }
  }
  if (s.fireTrail && ready('trail') && Math.hypot(p.move.vx, p.move.vz) > 1.5 && w.state === 'fight') {
    a.trail = 0.45;
    w.addZone({ look: 'flame', x, z, r: 1.2, hostile: false, duration: 2.2, every: 0.4, tick: () => { for (const u of w.enemiesIn(x, z, 1.2)) w.hitUnit(p, u, p.stats.damage * 0.3 * p.stats.fireTrail, { el: 'fire', noProc: true }); } });
  }
  if (s.orbiters) for (let i = 0; i < s.orbiters; i++) {
    const t = w.T * GAME.orbitSpeed + (i / s.orbiters) * Math.PI * 2, ox = x + Math.sin(t) * GAME.orbitRadius, oz = z + Math.cos(t) * GAME.orbitRadius;
    for (const u of w.enemiesIn(ox, oz, 0.5)) {
      if ((a.orbHit.get(u.eid) ?? 0) > w.T) continue;
      a.orbHit.set(u.eid, w.T + 0.45);
      w.hitUnit(p, u, s.damage * 0.55, { el: 'fire', kb: 3, fromX: x, fromZ: z });
    }
    if (a.orbHit.size > 200) a.orbHit.clear();
  }
}

