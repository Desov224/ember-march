import type { AbilityDef, AbilityKind } from '../../shared/config/classes';
import type { EnemyId } from '../../shared/config/enemies';
import { startLeap } from '../../shared/movement';
import { angDiff, clamp, dist } from '../../shared/util';
import { inZone } from '../../shared/zones';
import { shotStyle } from './skills';
import type { Player, Zone } from './types';
import type { World } from './world';

type Handler = (w: World, p: Player, a: AbilityDef) => boolean;

const RAD = Math.PI / 180;

function aimPoint(w: World, p: Player, range: number): [number, number] {
  const { x, z } = p.move, d = Math.min(range, dist(x, z, p.last.ax, p.last.az));
  const px = x + Math.sin(p.ang) * d, pz = z + Math.cos(p.ang) * d;
  return w.geo.dist(px, pz) > 0 ? w.geo.collide(px, pz, 0.3) : [px, pz];
}

/** Новый тип способности: добавьте вид в AbilityKind и обработчик сюда. */
const HANDLERS: Record<AbilityKind, Handler> = {
  arc(w, p, a) {
    const strike = (mul: number) => {
      const { x, z } = p.move, r = a.range! * p.stats.area, arc = a.arc! * RAD;
      w.fx(a.look, x, z, r, p.ang, (mul < 1 ? 1 : 0) + shotStyle(p) * 2);
      for (const u of w.enemiesIn(x, z, r)) {
        const d = dist(x, z, u.x, u.z);
        if (d > 1 && Math.abs(angDiff(Math.atan2(u.x - x, u.z - z), p.ang)) > arc / 2 + u.radius / d) continue;
        w.hitUnit(p, u, p.stats.damage * a.damage * mul, { el: a.element, basic: true, kb: 5, fromX: x, fromZ: z });
      }
    };
    strike(1);
    if (p.stats.bladeWave) w.shoot({
      look: 'wave', x: p.move.x + Math.sin(p.ang), z: p.move.z + Math.cos(p.ang), hostile: false, owner: p, el: a.element, r: 0.8, pierce: 3 + p.stats.pierce, homing: 1, style: shotStyle(p),
      damage: p.stats.damage * 0.5 * p.stats.bladeWave,
    }, p.ang, 17, 9);
    for (let i = 1; i <= p.stats.extraStrike; i++) w.after(0.13 * i, () => { if (w.active(p)) strike(0.55); });
    return true;
  },

  spin(w, p, a) {
    const spin = () => {
      const { x, z } = p.move, r = a.radius! * p.stats.area;
      w.fx(a.look, x, z, r);
      for (const u of w.enemiesIn(x, z, r)) w.hitUnit(p, u, p.stats.damage * a.damage, { el: a.element, kb: 9, fromX: x, fromZ: z });
    };
    spin();
    for (let i = 1; i <= p.stats.whirlRepeat; i++) w.after(0.4 * i, () => { if (w.active(p)) spin(); });
    return true;
  },

  leap(w, p, a) {
    const m = p.move;
    startLeap(m, p.last.ax, p.last.az, a.range!, w.geo);
    p.leap = () => {
      const r = a.radius! * p.stats.area;
      w.fx(a.look, m.x, m.z, r);
      for (const u of w.enemiesIn(m.x, m.z, r)) w.hitUnit(p, u, p.stats.damage * a.damage, { el: a.element, stun: a.stun, kb: 4, fromX: m.x, fromZ: m.z });
    };
    return true;
  },

  projectile(w, p, a) {
    const basic = a === p.def.attack, s = p.stats;
    const n = a.count! + (basic ? s.extraProjectiles : s.volleyArrows);
    const spread = (basic ? Math.min(60, a.arc! * (n - 1)) : a.arc! * (1 + s.volleyArrows * 0.05)) * RAD;
    const crit = p.windCrit;
    p.windCrit = false;
    for (let i = 0; i < n; i++) {
      const ang = p.ang + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
      w.shoot({
        look: a.look, x: p.move.x + Math.sin(ang) * 0.7, z: p.move.z + Math.cos(ang) * 0.7, hostile: false, owner: p, el: a.element, basic, crit,
        // Дополнительные снаряды базовой атаки слабее первого, чтобы не обесценить другие улучшения
        damage: s.damage * a.damage * (basic && n > 1 ? (1 + 0.6 * (n - 1)) / n : 1),
        pierce: s.pierce, splash: a.splash ?? 0, explosive: s.explosive,
        homing: s.homing, bounce: s.ricochet, split: basic ? s.splinter : 0, style: shotStyle(p),
      }, ang, a.speed!, a.range! * (s.homing ? 1.2 : 1));
    }
    return true;
  },

  ground(w, p, a) {
    const [cx, cz] = aimPoint(w, p, a.range!), r = a.radius! * p.stats.area;
    const drop = (x: number, z: number, delay: number, mul: number) => w.addZone({
      look: a.look, x, z, r: r * (mul < 1 ? 0.8 : 1), hostile: false, delay,
      fire: (zn) => {
        w.fx(a.look, x, z, zn.r);
        for (const u of w.enemiesIn(x, z, zn.r)) w.hitUnit(p, u, p.stats.damage * a.damage * mul, { el: a.element, freeze: a.freeze, slow: a.freeze ? 0.4 : 0, kb: a.freeze ? 0 : 7, fromX: x, fromZ: z });
      },
    });
    drop(cx, cz, a.delay!, 1);
    if (a.element === 'fire') for (let i = 1; i <= p.stats.meteorExtra; i++) {
      const t = w.rng() * 6.28, d = r * (0.8 + w.rng() * 0.6);
      drop(cx + Math.sin(t) * d, cz + Math.cos(t) * d, a.delay! + 0.22 * i, 0.55);
    }
    return true;
  },

  rain(w, p, a) {
    const [x, z] = aimPoint(w, p, a.range!);
    w.addZone({
      look: a.look, x, z, r: a.radius! * p.stats.area, hostile: false, delay: 0.3, duration: a.duration!, every: a.tick!, acc: a.tick!,
      tick: (zn) => { for (const u of w.enemiesIn(x, z, zn.r)) w.hitUnit(p, u, p.stats.damage * a.damage, { el: a.element, slow: a.slow }); },
    });
    return true;
  },

  summon(w, p, a) {
    const mine = [...w.units.values()].filter((u) => u.owner === p).sort((u, v) => u.born - v.born);
    const max = p.def.maxMinions! + p.stats.extraSkeletons, n = Math.min(max, a.count! + p.stats.extraSkeletons);
    while (mine.length + n > max) w.removeUnit(mine.shift()!);
    for (const u of mine) u.hp = u.maxHp;
    for (let i = 0; i < n; i++) {
      const t = p.ang + (i / n) * 6.28, [x, z] = w.geo.collide(p.move.x + Math.sin(t) * 1.8, p.move.z + Math.cos(t) * 1.8, 0.45);
      const u = w.spawnUnit(p.def.minion as EnemyId, x, z, { owner: p });
      u.maxHp = u.hp = u.maxHp * p.stats.minionHp * (1 + 0.1 * (p.level - 1));
      u.dmg = a.damage;
      u.recover = 0.35;
      w.fx('raise', x, z, 1);
    }
    return true;
  },

  curse(w, p, a) {
    const [x, z] = aimPoint(w, p, a.range!), r = a.radius! * p.stats.area * p.stats.curseRadius;
    w.fx(a.look, x, z, r);
    for (const u of w.enemiesIn(x, z, r)) {
      w.hitUnit(p, u, p.stats.damage * a.damage, { el: a.element, slow: a.slow });
      curse(p, u, a.duration!);
    }
    if (p.stats.curseDps) w.addZone({
      look: a.look, x, z, r, hostile: false, duration: a.duration!, every: 0.5,
      // Пока область держится, проклятие ложится и на вошедших позже
      tick: (zn: Zone) => { for (const u of w.enemiesIn(x, z, r)) if (inZone(zn, u.x, u.z, u.radius)) curse(p, u, Math.max(u.curseT, 1.5)); },
    });
    return true;
  },

  cry(w, p, a) {
    const { x, z } = p.move, r = a.radius! * p.stats.area;
    w.fx(a.look, x, z, r);
    // Сначала усиление, чтобы и сам удар клича был сильнее
    for (const q of w.playersIn(x, z, r * 1.6)) q.rage = { until: w.T + a.duration!, power: a.power!, guard: a.guard! };
    for (const u of w.enemiesIn(x, z, r)) w.hitUnit(p, u, p.stats.damage * a.damage, { el: a.element, slow: a.slow, kb: 13, fromX: x, fromZ: z });
    return true;
  },

  storm(w, p, a) {
    const [x, z] = aimPoint(w, p, a.range!), r = a.radius! * p.stats.area, hit = a.splash! * p.stats.area;
    w.addZone({
      look: a.look, x, z, r, hostile: false, delay: 0.25, duration: a.duration!, every: a.tick!, acc: a.tick!,
      tick: () => {
        const foes = w.enemiesIn(x, z, r).filter((u) => !u.immune), t = w.rng() * 6.28, d = r * Math.sqrt(w.rng()) * 0.9;
        const u = foes[Math.floor(w.rng() * foes.length)], bx = u ? u.x : x + Math.sin(t) * d, bz = u ? u.z : z + Math.cos(t) * d;
        w.fx('thunder', bx, bz, hit);
        for (const v of w.enemiesIn(bx, bz, hit)) w.hitUnit(p, v, p.stats.damage * a.damage, { el: a.element, slow: 0.25 });
      },
    });
    return true;
  },

  lance(w, p, a) {
    const crit = p.windCrit;
    p.windCrit = false;
    w.shoot({
      look: a.look, x: p.move.x + Math.sin(p.ang) * 0.8, z: p.move.z + Math.cos(p.ang) * 0.8, hostile: false, owner: p, el: a.element, crit,
      damage: p.stats.damage * a.damage, pierce: 99, r: 0.9 * p.stats.area, style: shotStyle(p),
    }, p.ang, a.speed!, a.range!);
    return true;
  },

  drain(w, p, a) {
    const { x, z } = p.move, r = a.radius! * p.stats.area, foes = w.enemiesIn(x, z, r);
    w.fx(a.look, x, z, r);
    let n = 0;
    for (const u of foes) if (w.hitUnit(p, u, p.stats.damage * a.damage, { el: a.element, slow: a.slow }) > 0) { n++; w.fx('soul', u.x, u.z, 0, 0, p.eid); }
    // Босс один, но крупный: за него лечение как за троих
    if (foes.some((u) => u.def.boss && !u.immune)) n += 2;
    if (n) for (const q of w.playersIn(x, z, r * 1.6)) w.heal(q, q.stats.maxHp * a.heal! * Math.min(6, n));
    return true;
  },
};

function curse(p: Player, u: { curseT: number; curseBy: Player | null; curseDps: number }, sec: number) {
  u.curseT = clamp(sec, 0, 10);
  u.curseBy = p;
  u.curseDps = p.stats.damage * p.stats.curseDps;
}

export const castAbility = (w: World, p: Player, a: AbilityDef): boolean => HANDLERS[a.kind](w, p, a);
