import { BOSSES, type BossAttack, type BossAttackKind, type BossDef } from '../../shared/config/bosses';
import type { EnemyId } from '../../shared/config/enemies';
import { dist, r2 } from '../../shared/util';
import { nearestTarget, stepCharge } from './ai';
import type { Unit } from './types';
import type { World } from './world';

type BossHandler = (b: BossBrain, a: BossAttack) => void;

/** Поведение босса: фазы, щит с обелисками и набор атак из shared/config/bosses.ts. */
export class BossBrain {
  phase = 0;
  readonly def: BossDef;
  private readonly cds = new Map<BossAttackKind, number>();
  private busy = 1.5;
  private shield = false;
  private meteorT = 0;
  private obelisks = 0;

  constructor(readonly w: World, readonly u: Unit) { this.def = BOSSES[u.def.id as EnemyId]!; }

  onDeath(u: Unit) {
    if (u === this.u) { this.w.fx('bossdeath', u.x, u.z, 8); return; }
    if (u.def.id !== 'obelisk' || --this.obelisks > 0) return;
    this.shield = false;
    this.u.immune = false; this.u.stunT = this.def.shieldBreakStun; this.busy = 0.6;
    this.w.fx('shieldbreak', this.u.x, this.u.z, 6);
    this.w.ev(['m', 'shieldbreak', '']);
  }

  step(dt: number) {
    const { w, u } = this;
    if (u.dead || w.state === 'done') return;
    if (!u.awake) {
      if ([...w.players.values()].some((p) => w.active(p) && dist(p.move.x, p.move.z, u.x, u.z) < 19)) {
        w.wake(u.enc!); w.ev(['m', 'boss', u.def.id]); w.fx('roar', u.x, u.z, 8); this.busy = 2;
      }
      return;
    }
    const next = this.def.phases[this.phase + 1];
    if (next && u.hp <= u.maxHp * next.at) { this.enterPhase(); return; }
    if (this.shield) { this.channel(dt); return; }
    if (u.stunT > 0) return;
    if (u.charge) { stepCharge(w, u, dt); return; }
    for (const [k, v] of this.cds) this.cds.set(k, v - dt);
    this.busy -= dt;
    if (this.busy > 0) return;

    const t = nearestTarget(w, u);
    if (!t) return;
    const ph = this.def.phases[this.phase];
    const ready = ph.attacks.filter((a) => (this.cds.get(a.kind) ?? 0) <= 0 && (a.kind !== 'cleave' && a.kind !== 'slam' || t.d < a.radius! * 0.85) && (a.kind !== 'charge' || t.d > 7));
    // Издали атакует не сразу, а сначала сближается
    if (ready.length && (t.d < 8 || w.rng() < dt * 0.9)) {
      let k = w.rng() * ready.reduce((s, a) => s + a.weight, 0);
      const pick = ready.find((x) => (k -= x.weight) <= 0) ?? ready[0], a = { ...pick, damage: pick.damage * u.dmg };
      this.cds.set(a.kind, a.cooldown);
      this.busy = a.windup + a.recover;
      u.ang = Math.atan2(t.x - u.x, t.z - u.z); u.tx = t.x; u.tz = t.z;
      w.ev(['a', u.eid, `boss_${a.kind}`, r2(a.windup)]);
      ATTACKS[a.kind](this, a);
      return;
    }
    if (t.d > 3.2) {
      const v = u.speed * ph.speed * dt;
      u.x += ((t.x - u.x) / t.d) * v; u.z += ((t.z - u.z) / t.d) * v;
    }
    u.ang = Math.atan2(t.x - u.x, t.z - u.z);
  }

  private enterPhase() {
    const { w, u } = this;
    this.phase++;
    const ph = this.def.phases[this.phase];
    u.hp = Math.max(u.hp, u.maxHp * (ph.at - 0.02));
    u.charge = null; u.burnT = u.poisonT = u.curseT = 0;
    w.zones = w.zones.filter((z) => !z.hostile);
    w.fx('roar', u.x, u.z, 10);
    w.ev(['m', 'phase', String(this.phase + 1)]);
    w.ev(['a', u.eid, 'boss_channel', 99]);
    this.shield = true; u.immune = true; this.meteorT = 2;
    this.obelisks = ph.obelisks;
    const off = w.rng() * 6.28;
    for (let i = 0; i < ph.obelisks; i++) {
      const a = off + (i / ph.obelisks) * 6.28;
      w.spawnUnit('obelisk', Math.sin(a) * 15, Math.cos(a) * 15);
      w.fx('spawn', Math.sin(a) * 15, Math.cos(a) * 15, 2);
    }
  }

  private channel(dt: number) {
    const { u } = this, d = Math.hypot(u.x, u.z);
    if (d > 0.3) { const v = Math.min(d, 9 * dt); u.x -= (u.x / d) * v; u.z -= (u.z / d) * v; }
    this.meteorT -= dt;
    if (this.meteorT > 0) return;
    this.meteorT = this.def.shieldMeteorEvery;
    this.meteors({ windup: 1.3, damage: 18 * u.dmg, radius: 2.5, count: 1 + this.phase });
  }

  meteors(a: Pick<BossAttack, 'windup' | 'damage' | 'radius' | 'count'>) {
    const { w } = this;
    for (const p of w.players.values()) {
      if (!w.targetable(p)) continue;
      for (let i = 0; i < a.count!; i++) {
        const t = w.rng() * 6.28, r = i ? 2 + w.rng() * 3.5 : 0;
        w.addZone({ look: this.def.look.fall, x: p.move.x + Math.sin(t) * r, z: p.move.z + Math.cos(t) * r, r: a.radius!, hostile: true, delay: a.windup + i * 0.18, src: this.u, fire: (z) => { w.fx(this.def.look.hit, z.x, z.z, z.r); w.hurtArea(z, a.damage); } });
      }
    }
  }

  /** Держит босса на месте, пока длится атака */
  hold(sec: number) { this.busy = sec; }
}

const ATTACKS: Record<BossAttackKind, BossHandler> = {
  slam: ({ w, u }, a) => void w.addZone({ look: 'slam', x: u.x, z: u.z, r: a.radius!, hostile: true, delay: a.windup, src: u, fire: (z) => { w.fx('quake', z.x, z.z, z.r); w.hurtArea(z, a.damage); } }),
  cleave: ({ w, u, def }, a) => void w.addZone({ look: 'cleave', shape: 'cone', x: u.x, z: u.z, r: a.radius!, ang: u.ang, arc: (a.arc! * Math.PI) / 180, hostile: true, delay: a.windup, src: u, fire: (z) => { w.fx(def.look.cone, z.x, z.z, z.r, z.ang, z.arc); w.hurtArea(z, a.damage); } }),
  meteors: (b, a) => b.meteors(a),
  ring: ({ w, u, def }, a) => w.after(a.windup, () => {
    if (u.dead || u.immune) return;
    const off = w.rng() * 6.28;
    for (let i = 0; i < a.count!; i++) w.shoot({ look: def.look.orb, x: u.x, z: u.z, hostile: true, damage: a.damage, r: 0.3 }, off + (i / a.count!) * 6.28, a.speed!, 26);
  }),
  charge: ({ w, u }, a) => {
    const len = Math.min(24, dist(u.x, u.z, u.tx, u.tz) + 5);
    w.addZone({ look: 'charge', shape: 'line', x: u.x, z: u.z, r: len, w: a.radius!, ang: u.ang, hostile: true, delay: a.windup, src: u, fire: () => {
      if (!u.immune) u.charge = { t: len / a.speed!, vx: Math.sin(u.ang) * a.speed!, vz: Math.cos(u.ang) * a.speed!, hit: new Set(), dmg: a.damage };
    } });
  },
  beams: (b, a) => {
    const { w, u } = b;
    const dir = w.rng() < 0.5 ? 1 : -1;
    for (let i = 0; i < a.count!; i++) w.addZone({
      look: b.def.look.beam, shape: 'line', x: u.x, z: u.z, r: 26, w: a.radius!, ang: u.ang + 0.6 + (i / a.count!) * 6.28, hostile: true,
      delay: a.windup, duration: a.duration!, every: 0.4, spin: dir * a.speed!, src: u,
      tick: (z) => { if (!u.dead) w.hurtArea(z, a.damage); },
    });
    // Пока лучи вращаются, колосс стоит на месте
    b.hold(a.windup + a.duration! + a.recover);
  },
  summon: (b, a) => b.w.after(a.windup, () => {
    if (b.u.dead) return;
    const n = Math.round(a.count! * (1 + 0.4 * (b.w.players.size - 1)));
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 6.28, [x, z] = b.w.geo.collide(b.u.x + Math.sin(t) * 5, b.u.z + Math.cos(t) * 5, 0.6);
      b.w.fx('spawn', x, z, 1.2);
      b.w.spawnUnit(b.def.addUnit, x, z).recover = 0.8;
    }
  }),
  // Корни рвутся из земли прямыми линиями: одна к цели, остальные веером
  roots: ({ w, u }, a) => {
    for (let i = 0; i < a.count!; i++) w.addZone({
      look: 'roots', shape: 'line', x: u.x, z: u.z, r: 19, w: a.radius!, ang: u.ang + (i - (a.count! - 1) / 2) * 0.5, hostile: true, delay: a.windup, src: u,
      fire: (z) => { w.fx('roots', z.x, z.z, z.r, z.ang); w.hurtArea(z, a.damage); },
    });
  },
  // Лужи под героями: сначала предупреждение, потом земля жжёт несколько секунд
  pools: ({ w, u }, a) => {
    for (const p of w.players.values()) if (w.targetable(p)) for (let i = 0; i < a.count!; i++) {
      const t = w.rng() * 6.28, d = i ? 3 + w.rng() * 3 : 0;
      w.addZone({ look: 'pool', x: p.move.x + Math.sin(t) * d, z: p.move.z + Math.cos(t) * d, r: a.radius!, hostile: true, delay: a.windup, duration: a.duration!, every: 0.5, src: u, tick: (z) => { if (!u.dead) w.hurtArea(z, a.damage); } });
    }
  },
  // Исчезает и появляется рядом со случайным героем, затем взрыв вокруг себя
  blink: (b, a) => {
    const { w, u } = b, near = [...w.players.values()].filter((p) => w.targetable(p)), p = near[Math.floor(w.rng() * near.length)];
    if (!p) return;
    const t = w.rng() * 6.28;
    w.fx('darkblast', u.x, u.z, 3);
    [u.x, u.z] = w.geo.collide(p.move.x + Math.sin(t) * 3, p.move.z + Math.cos(t) * 3, u.radius);
    u.ang = Math.atan2(p.move.x - u.x, p.move.z - u.z);
    w.fx('darkblast', u.x, u.z, 3);
    w.addZone({ look: 'nova', x: u.x, z: u.z, r: a.radius!, hostile: true, delay: a.windup, src: u, fire: (z) => { w.fx('darkblast', z.x, z.z, z.r); w.hurtArea(z, a.damage); } });
  },
  cataclysm: ({ w, u }, a) => {
    const off = w.rng() * 6.28, safe = [0, 1].slice(0, a.count!).map((i) => {
      const t = off + i * Math.PI, d = 8 + w.rng() * 6;
      return w.addZone({ look: 'safe', shape: 'safe', x: Math.sin(t) * d, z: Math.cos(t) * d, r: a.radius!, hostile: false, delay: a.windup, duration: 0.1, src: u });
    });
    w.ev(['m', 'cataclysm', '']);
    w.addZone({ look: 'cataclysm', shape: 'field', x: 0, z: 0, r: 40, hostile: true, delay: a.windup, src: u, fire: () => {
      w.fx('cataclysm', 0, 0, 23);
      for (const p of w.players.values()) if (w.active(p) && !safe.some((s) => dist(s.x, s.z, p.move.x, p.move.z) < s.r)) w.hurtPlayer(p, a.damage, null);
      for (const m of [...w.units.values()]) if (m.owner && !safe.some((s) => dist(s.x, s.z, m.x, m.z) < s.r)) w.hurtMinion(m, a.damage);
    } });
  },
};
