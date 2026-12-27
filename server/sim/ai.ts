import type { EnemyAttack } from '../../shared/config/enemies';
import { angDiff, dist, r2 } from '../../shared/util';
import type { Player, Unit } from './types';
import type { World } from './world';

interface Target { x: number; z: number; d: number; player: Player | null; unit: Unit | null }

export function nearestTarget(w: World, u: Unit): Target | null {
  let best: Target | null = null;
  const offer = (x: number, z: number, player: Player | null, unit: Unit | null, bias: number) => {
    const d = dist(u.x, u.z, x, z);
    if (!best || d + bias < best.d) best = { x, z, d, player, unit };
  };
  if (u.owner) {
    for (const v of w.units.values()) if (!v.owner && v.awake && !v.immune) offer(v.x, v.z, null, v, 0);
  } else {
    for (const p of w.players.values()) if (w.targetable(p)) offer(p.move.x, p.move.z, p, null, 0);
    for (const v of w.units.values()) if (v.owner) offer(v.x, v.z, null, v, 1);
  }
  return best;
}

export function stepUnit(w: World, u: Unit, dt: number) {
  // Отбрасывание затухает независимо от состояния
  u.x += u.kbx * dt; u.z += u.kbz * dt;
  const k = Math.exp(-7 * dt); u.kbx *= k; u.kbz *= k;
  if (u.def.boss || u.def.immobile) return;
  if (u.frozenT > 0 || u.stunT > 0) return;
  const pace = u.slowT > 0 ? 1 - u.slow : 1;
  for (let i = 0; i < u.cds.length; i++) u.cds[i] -= dt * pace;

  if (u.charge) { stepCharge(w, u, dt); return; }
  if (u.recover > 0) { u.recover -= dt; return; }
  if (u.atk) {
    u.wind -= dt * pace;
    if (u.wind <= 0) { const a = u.atk; u.atk = null; u.recover = 0.25; execute(w, u, a); }
    return;
  }

  const t = nearestTarget(w, u);
  if (!u.awake) {
    if (t && u.enc && t.d < u.def.aggro && w.nav.clear(u.x, u.z, t.x, t.z)) w.wake(u.enc);
    return;
  }
  const own = u.owner;
  if (own) {
    const od = dist(u.x, u.z, own.move.x, own.move.z);
    if (od > 24) { u.x = own.move.x; u.z = own.move.z; return; }
    if (!t || t.d > u.def.aggro || od > 15) { if (od > 3.2) go(w, u, own.move.x, own.move.z, own, pace, dt); return; }
  }
  if (!t) return;

  const see = w.nav.clear(u.x, u.z, t.x, t.z), reach = t.unit ? t.unit.radius : 0.5;
  if (see || t.d < 2) {
    for (let i = 0; i < u.def.attacks.length; i++) {
      const a = u.def.attacks[i];
      if (u.cds[i] > 0 || t.d - reach > (a.kind === 'strike' ? a.range - 0.5 + (u.radius - u.def.radius) : a.range)) continue;
      if (a.kind === 'charge' && t.d < 4) continue;
      begin(w, u, i, t);
      return;
    }
  }
  const keep = u.def.keepRange;
  if (keep && see) {
    if (t.d < keep * 0.55) { stepTo(u, u.x * 2 - t.x, u.z * 2 - t.z, 0.8 * pace, dt); return; }
    if (t.d < keep) { u.ang = Math.atan2(t.x - u.x, t.z - u.z); return; }
  }
  if (t.d - reach < u.radius + 0.35) { u.ang = Math.atan2(t.x - u.x, t.z - u.z); return; }
  if (see) stepTo(u, t.x, t.z, pace, dt);
  else go(w, u, t.x, t.z, t.player ?? t.unit?.owner ?? own, pace, dt);
}

function go(w: World, u: Unit, x: number, z: number, via: Player | null, pace: number, dt: number) {
  const dir = via && !w.nav.clear(u.x, u.z, x, z) ? w.nav.steer(w.field(via), u.x, u.z) : null;
  if (dir) stepTo(u, u.x + dir[0], u.z + dir[1], pace, dt); else stepTo(u, x, z, pace, dt);
}

function stepTo(u: Unit, x: number, z: number, pace: number, dt: number) {
  const dx = x - u.x, dz = z - u.z, l = Math.hypot(dx, dz) || 1, v = u.speed * pace * dt;
  u.x += (dx / l) * v; u.z += (dz / l) * v;
  u.ang = Math.atan2(dx, dz);
}

function begin(w: World, u: Unit, i: number, t: Target) {
  const a = u.def.attacks[i], dmg = a.damage * u.dmg;
  u.atk = a; u.wind = a.windup; u.cds[i] = a.cooldown * (0.9 + w.rng() * 0.3) + a.windup;
  u.ang = Math.atan2(t.x - u.x, t.z - u.z); u.tx = t.x; u.tz = t.z;
  w.ev(['a', u.eid, 'wind', r2(a.windup)]);
  if (a.kind === 'slam') {
    const r = a.radius! * (u.elite ? 1.2 : 1);
    w.addZone({ look: 'slam', x: u.x + Math.sin(u.ang) * 1.6, z: u.z + Math.cos(u.ang) * 1.6, r, hostile: true, delay: a.windup, src: u, fire: (zn) => { w.fx('quake', zn.x, zn.z, r); w.hurtArea(zn, dmg); } });
  } else if (a.kind === 'mortar') {
    w.addZone({ look: 'mortar', x: t.x, z: t.z, r: a.radius!, hostile: true, delay: a.windup, src: u, fire: (zn) => { w.fx('darkblast', zn.x, zn.z, zn.r); w.hurtArea(zn, dmg); } });
  } else if (a.kind === 'charge') {
    w.addZone({ look: 'charge', shape: 'line', x: u.x, z: u.z, r: a.range + 2, w: a.radius!, ang: u.ang, hostile: true, delay: a.windup, src: u });
  }
}

function execute(w: World, u: Unit, a: EnemyAttack) {
  const dmg = a.damage * u.dmg;
  w.ev(['a', u.eid, 'hit', r2(u.ang)]);
  if (a.kind === 'strike') {
    const reach = a.range + (u.radius - u.def.radius) + 0.3;
    const facing = (x: number, z: number) => Math.abs(angDiff(Math.atan2(x - u.x, z - u.z), u.ang)) < 1.1;
    if (u.owner) {
      const p = u.owner;
      for (const v of w.enemiesIn(u.x, u.z, reach)) if (facing(v.x, v.z)) {
        const dmg = p.stats.damage * p.stats.minionDamage * u.dmg;
        w.hitUnit(p, v, dmg, { el: 'dark', minion: true, noProc: true, kb: 1.5, fromX: u.x, fromZ: u.z });
        if (p.stats.minionBurn && !v.dead && !v.immune) w.dot(v, p, 'burn', dmg * p.stats.minionBurn);
        break;
      }
      return;
    }
    for (const p of w.playersIn(u.x, u.z, reach + 0.5)) if (facing(p.move.x, p.move.z)) w.hurtPlayer(p, dmg, u);
    for (const v of [...w.units.values()]) if (v.owner && dist(v.x, v.z, u.x, u.z) < reach + v.radius && facing(v.x, v.z)) w.hurtMinion(v, dmg);
  } else if (a.kind === 'shot') {
    const n = a.count ?? 1, arc = ((a.arc ?? 0) * Math.PI) / 180;
    for (let i = 0; i < n; i++) w.shoot({ look: a.look!, x: u.x + Math.sin(u.ang) * 0.6, z: u.z + Math.cos(u.ang) * 0.6, hostile: true, damage: dmg, r: 0.25 }, u.ang + (n > 1 ? (i / (n - 1) - 0.5) * arc : 0), a.speed!, a.range + 5);
  } else if (a.kind === 'charge') {
    u.charge = { t: (a.range + 2) / a.speed!, vx: Math.sin(u.ang) * a.speed!, vz: Math.cos(u.ang) * a.speed!, hit: new Set(), dmg };
  }
}

export function stepCharge(w: World, u: Unit, dt: number): boolean {
  const c = u.charge!;
  u.x += c.vx * dt; u.z += c.vz * dt; c.t -= dt;
  for (const p of w.playersIn(u.x, u.z, u.radius + 0.7)) if (!c.hit.has(p.eid) && p.move.dashT <= 0) { c.hit.add(p.eid); w.hurtPlayer(p, c.dmg, u); }
  for (const v of [...w.units.values()]) if (v.owner && !c.hit.has(v.eid) && dist(v.x, v.z, u.x, u.z) < u.radius + 0.6) { c.hit.add(v.eid); w.hurtMinion(v, c.dmg); }
  if (c.t > 0 && w.geo.dist(u.x, u.z) < -0.5) return true;
  u.charge = null; u.recover = 0.8;
  w.fx('quake', u.x, u.z, 1.8);
  return false;
}
