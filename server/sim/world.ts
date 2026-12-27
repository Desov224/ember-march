import { CLASSES, CURSE_AMP, classDef, type ClassId } from '../../shared/config/classes';
import { ELITE, ENEMY_IDS, enemyDef, type EnemyId } from '../../shared/config/enemies';
import { GAME, xpForLevel } from '../../shared/config/game';
import { LEVELS } from '../../shared/config/levels';
import { heroStats } from '../../shared/config/hero';
import { CLASS_UPGRADE_BONUS, RARITY_WEIGHT, fits, UPGRADES, type UpgradeDef } from '../../shared/config/upgrades';
import { buildLevel, type LevelGeo } from '../../shared/level';
import { BTN, stepMove, type InputCmd } from '../../shared/movement';
import { NavGrid } from '../../shared/nav';
import { PF, SHAPES, UF, type GameEvent, type LevelState, type MeState, type PlayerResult, type Snapshot } from '../../shared/protocol';
import { clamp, dist, dist2, makeRng, r2, type Rng } from '../../shared/util';
import { inZone } from '../../shared/zones';
import { castAbility } from './abilities';
import { stepUnit } from './ai';
import { BossBrain } from './boss';
import { bounceShot, onDodge, onHit, onKill, splitShot, stepAuto, stepShot } from './skills';
import type { EncounterRt, HitOpts, Player, Projectile, Unit, Zone } from './types';

export interface WorldHooks {
  level(): void;
  offer(p: Player): void;
  offerEnd(p: Player, id: number, picked: string): void;
  upgrades(p: Player): void;
  result(win: boolean): void;
}

const EMPTY: InputCmd = { seq: 0, mx: 0, mz: 0, ax: 0, az: 1, b: 0 };

/** Один забег. Не знает о сети: на вход команды игроков, на выход снимки и события. */
export class World {
  T = 0;
  tick = 0;
  levelIndex = 0;
  state: LevelState = 'fight';
  geo!: LevelGeo;
  nav!: NavGrid;
  readonly players = new Map<number, Player>();
  readonly units = new Map<number, Unit>();
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  orbs: { id: number; x: number; z: number; until: number }[] = [];
  encounters: EncounterRt[] = [];
  boss: BossBrain | null = null;
  events: GameEvent[] = [];
  readonly rng: Rng;
  over = false;

  private nextId = 1;
  private portalAt = -1;
  private endAt = -1;
  private wipedAt = -1;
  private scale = 1;
  private timers: { at: number; fn: () => void }[] = [];
  private fields = new Map<number, { at: number; f: Int32Array }>();

  constructor(readonly seed: number, private readonly hooks: WorldHooks) {
    this.rng = makeRng(seed ^ 0x5bd1e995);
  }

  // ───────────── Игроки ─────────────

  addPlayer(pid: number, nick: string, cls: ClassId): Player {
    const def = classDef(cls), stats = heroStats(cls, 1, []);
    const p: Player = {
      eid: this.id(), pid, nick, cls, def, stats,
      move: { x: 0, z: 0, vx: 0, vz: 0, dashT: 0, dashX: 0, dashZ: 0, dodgeCd: 0 }, ang: Math.PI / 2,
      hp: stats.maxHp, level: 1, xp: 0,
      queue: [], last: { ...EMPTY }, ack: 0, idleTicks: 0, slack: 9, slackAt: 0,
      cd: { attack: 0, q: 0, e: 0, r: 0 },
      downed: false, revive: 0, present: true, leftAt: 0, shieldUntil: 0,
      upgrades: new Map(), offer: null, pending: 0, cheats: 0,
      windUntil: 0, windCrit: false, rage: { until: 0, power: 0, guard: 0 }, leap: null, god: false,
      auto: { bolt: 0, spirit: 0, nova: 0, trail: 0, thunder: 0, cloud: 0, orbHit: new Map() },
      st: { damage: 0, kills: 0, taken: 0, healed: 0, revives: 0, downs: 0 },
    };
    this.players.set(pid, p);
    return p;
  }

  setPresent(pid: number, present: boolean) {
    const p = this.players.get(pid);
    if (!p || p.present === present) return;
    p.present = present;
    p.queue.length = 0; p.last = { ...EMPTY }; p.ack = 0; p.idleTicks = 0;
    if (present) p.shieldUntil = this.T + GAME.levelStartShield;
    else {
      p.leftAt = this.T;
      for (const u of this.units.values()) if (u.owner === p) this.removeUnit(u);
    }
  }

  input(pid: number, cmd: InputCmd) {
    const p = this.players.get(pid);
    if (!p || !Number.isFinite(cmd.mx + cmd.mz + cmd.ax + cmd.az) || cmd.seq <= (p.queue.at(-1)?.seq ?? p.ack)) return;
    p.queue.push(cmd);
    // Лишние команды склеиваются: ускориться, присылая их чаще, нельзя
    while (p.queue.length > 6) this.mergeInput(p);
  }

  /** Две старшие команды становятся одной, нажатия способностей не теряются */
  private mergeInput(p: Player) { const d = p.queue.shift()!; p.queue[0].b |= d.b & ~BTN.attack; }

  active(p: Player) { return p.present && !p.downed; }
  targetable(p: Player) { return this.active(p) && !p.offer && this.T >= p.shieldUntil; }
  playersIn(x: number, z: number, r: number) {
    return [...this.players.values()].filter((p) => this.active(p) && dist(p.move.x, p.move.z, x, z) < r);
  }

  // ───────────── Уровни ─────────────

  start() { this.loadLevel(0); }

  loadLevel(index: number) {
    this.levelIndex = index;
    this.geo = buildLevel(index, this.seed);
    this.nav = new NavGrid(this.geo);
    this.state = 'fight';
    this.portalAt = -1;
    this.projectiles = []; this.zones = []; this.orbs = []; this.timers = []; this.boss = null;
    this.fields.clear();
    const minions = [...this.units.values()].filter((u) => u.owner?.present);
    this.units.clear();
    const { spawn } = this.geo.def;
    let i = 0;
    for (const p of this.players.values()) {
      const a = (i++ / Math.max(1, this.players.size)) * Math.PI * 2;
      p.move = { x: spawn[0] + Math.sin(a) * 1.4, z: spawn[1] + Math.cos(a) * 1.4, vx: 0, vz: 0, dashT: 0, dashX: 0, dashZ: 0, dodgeCd: 0 };
      p.leap = null;
      if (p.downed) { p.downed = false; p.hp = p.stats.maxHp * GAME.reviveHp; }
      p.hp = Math.max(p.hp, p.stats.maxHp * 0.6);
      p.cheats = p.stats.cheatDeath;
      p.shieldUntil = this.T + GAME.levelStartShield;
    }
    for (const u of minions) { u.x = u.owner!.move.x; u.z = u.owner!.move.z; u.atk = null; this.units.set(u.eid, u); }

    const n = Math.max(1, [...this.players.values()].filter((p) => p.present).length);
    this.scale = n;
    this.encounters = this.geo.def.encounters.map((def) => ({ def, wave: -1, alive: 0, nextAt: 0, awake: false, done: false }));
    for (const e of this.encounters) this.spawnWave(e);
    this.hooks.level();
  }

  private spawnWave(e: EncounterRt) {
    e.wave++;
    for (const g of e.def.waves[e.wave]) {
      const boss = enemyDef(g.enemy).boss;
      const count = g.elite || boss ? g.count : Math.round(g.count * (1 + GAME.coopCount * (this.scale - 1)));
      for (let i = 0; i < count; i++) {
        const [x, z] = boss ? e.def.at : this.freeSpot(e.def.at[0], e.def.at[1], e.def.spread);
        const u = this.spawnUnit(g.enemy, x, z, { elite: g.elite, enc: e });
        u.awake = e.wave > 0;
        if (u.awake) { u.recover = 0.9; this.fx('spawn', x, z, 1.2); }
        if (boss) this.boss = new BossBrain(this, u);
      }
    }
  }

  freeSpot(x: number, z: number, spread: number): [number, number] {
    for (let i = 0; i < 30; i++) {
      const a = this.rng() * Math.PI * 2, r = Math.sqrt(this.rng()) * spread;
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (this.nav.walkable(px, pz) && this.nav.clear(x, z, px, pz)) return [px, pz];
    }
    return this.geo.collide(x, z, 0.6);
  }

  spawnUnit(id: EnemyId, x: number, z: number, o: { elite?: boolean; enc?: EncounterRt; owner?: Player } = {}): Unit {
    const def = enemyDef(id), lv = this.geo.def, n = this.scale - 1;
    let hp = def.hp, dmg = 1, xp = def.xp;
    if (!o.owner) {
      hp *= lv.enemyHp * (1 + (def.boss ? GAME.coopBossHp : GAME.coopHp) * n);
      dmg = lv.enemyDamage;
      // Опыт получает каждый, поэтому лишние враги в кооперативе его не увеличивают
      if (!o.elite) xp /= 1 + GAME.coopCount * n;
    }
    if (o.elite) { hp *= ELITE.hp; dmg *= ELITE.damage; xp *= ELITE.xp; }
    const u: Unit = {
      eid: this.id(), type: ENEMY_IDS.indexOf(id), def, x, z, ang: this.rng() * 6.28,
      hp, maxHp: hp, dmg, speed: def.speed * (o.elite ? ELITE.speed : 1), radius: def.radius * (o.elite ? ELITE.scale : 1), xp,
      elite: !!o.elite, owner: o.owner ?? null, enc: o.enc ?? null,
      awake: true, immune: false, dead: false,
      atk: null, wind: 0, recover: 0, cds: def.attacks.map(() => this.rng() * 0.8), tx: x, tz: z, charge: null,
      kbx: 0, kbz: 0, slow: 0, slowT: 0, frozenT: 0, stunT: 0,
      burn: 0, burnT: 0, poison: 0, poisonT: 0, dotBy: null, dotAcc: 0,
      curseT: 0, curseDps: 0, curseBy: null, born: this.T,
    };
    this.units.set(u.eid, u);
    if (u.enc) u.enc.alive++;
    return u;
  }

  removeUnit(u: Unit) {
    u.dead = true;
    this.units.delete(u.eid);
    this.zones = this.zones.filter((z) => z.src !== u || z.age >= z.delay);
    this.ev(['k', u.eid, r2(u.x), r2(u.z)]);
  }

  // ───────────── Служебное ─────────────

  id() { return this.nextId++; }
  ev(e: GameEvent) { this.events.push(e); }
  fx(name: string, x: number, z: number, r = 0, ang = 0, extra = 0) { this.ev(['f', name, r2(x), r2(z), r2(r), r2(ang), r2(extra)]); }
  after(sec: number, fn: () => void) { this.timers.push({ at: this.T + sec, fn }); }

  addZone(z: Partial<Zone> & Pick<Zone, 'look' | 'x' | 'z' | 'r' | 'hostile'>): Zone {
    const zone: Zone = {
      id: this.id(), shape: 'circle', w: 0, ang: 0, arc: 0, age: 0, delay: 0, duration: 0, every: 0.5, acc: 0, spin: 0, src: null, ...z,
    };
    this.zones.push(zone);
    return zone;
  }

  shoot(o: Partial<Projectile> & Pick<Projectile, 'look' | 'x' | 'z' | 'hostile' | 'damage'>, ang: number, speed: number, range: number) {
    const p: Projectile = {
      id: this.id(), vx: Math.sin(ang) * speed, vz: Math.cos(ang) * speed, life: range / speed, r: 0.35, owner: null,
      el: 'phys', pierce: 0, hit: new Set(), splash: 0, explosive: 0, basic: false, crit: false, ox: o.x, oz: o.z,
      homing: 0, seekAll: false, target: 0, turned: false, bounce: 0, split: 0, zapAt: 0, zapped: new Set(), style: 0, ...o,
    };
    this.projectiles.push(p);
    this.ev(['p', p.id, p.look, r2(p.x), r2(p.z), r2(p.vx), r2(p.vz), r2(p.life), p.hostile ? 1 : 0, p.owner?.eid ?? 0, p.style]);
  }

  enemiesIn(x: number, z: number, r: number): Unit[] {
    const out: Unit[] = [];
    for (const u of this.units.values()) if (!u.owner && dist2(u.x, u.z, x, z) < (r + u.radius) ** 2) out.push(u);
    return out;
  }

  field(p: Player): Int32Array {
    const c = this.fields.get(p.pid);
    if (c && this.T - c.at < 0.4) return c.f;
    const f = this.nav.field(p.move.x, p.move.z, c?.f);
    this.fields.set(p.pid, { at: this.T, f });
    return f;
  }

  // ───────────── Урон ─────────────

  hitUnit(p: Player | null, u: Unit, base: number, o: HitOpts): number {
    if (u.dead || u.owner) return 0;
    if (u.enc) this.wake(u.enc); else u.awake = true;
    if (u.immune) { this.ev(['d', u.eid, 0, 'immune', 0]); return 0; }
    let dmg = base * (0.93 + this.rng() * 0.14), crit = false;
    if (p) {
      const s = p.stats;
      crit = !!o.crit || (!o.minion && this.rng() < s.critChance);
      if (crit) dmg *= s.critMult;
      if (s.execute && u.hp < u.maxHp * 0.3) dmg *= 1 + s.execute;
      if (!o.minion && this.T < p.rage.until) dmg *= 1 + p.rage.power;
      if (s.shatter && (u.frozenT > 0 || u.slowT > 0)) dmg *= 1 + s.shatter;
    }
    if (u.curseT > 0) dmg *= 1 + CURSE_AMP;
    if (u.def.boss && u.stunT > 0) dmg *= 1.25;
    const dealt = Math.min(dmg, u.hp);
    u.hp -= dmg;
    this.ev(['d', u.eid, Math.max(1, Math.round(dmg)), o.el, crit ? 1 : 0]);
    if (p) {
      p.st.damage += dealt;
      if (p.stats.lifesteal && !o.noProc) this.heal(p, dealt * p.stats.lifesteal, true);
    }
    const soft = 1 - (u.def.resist ?? 0);
    if (o.kb && soft > 0) {
      const dx = u.x - (o.fromX ?? u.x), dz = u.z - (o.fromZ ?? u.z), l = Math.hypot(dx, dz) || 1;
      u.kbx += (dx / l) * o.kb * soft; u.kbz += (dz / l) * o.kb * soft;
    }
    if (o.slow) { u.slow = Math.max(u.slowT > 0 ? u.slow : 0, o.slow * soft); u.slowT = Math.max(u.slowT, 1.2); }
    if (o.freeze && soft > 0.2) this.freeze(u, o.freeze * soft);
    if (o.stun && soft > 0) this.stun(u, o.stun * soft);
    if (p && !o.noProc) {
      // Пассивка мага поджигает огнём; навык «Поджигание» действует на любое попадание
      const mage = p.def.passive.id === 'ignite', burn = mage && o.el !== 'fire' ? 0 : p.stats.burn + (mage ? p.def.passive.a : 0);
      if (burn) this.dot(u, p, 'burn', dmg * burn);
      if (p.stats.poison && !o.minion) this.dot(u, p, 'poison', dmg * p.stats.poison);
      if (o.basic && p.stats.freezeChance && this.rng() < p.stats.freezeChance) this.freeze(u, 1.4 * soft);
      if (o.basic && p.stats.chain) this.chain(p, u, dmg * 0.45);
      onHit(this, p, u, o);
    }
    if (u.hp <= 0) this.killUnit(u, p);
    return dealt;
  }

  private freeze(u: Unit, sec: number) {
    if (sec < 0.15) return;
    u.frozenT = Math.max(u.frozenT, sec);
    this.interrupt(u);
  }
  private stun(u: Unit, sec: number) { u.stunT = Math.max(u.stunT, sec); this.interrupt(u); }
  interrupt(u: Unit) {
    if (u.atk) { u.atk = null; this.zones = this.zones.filter((z) => z.src !== u || z.age >= z.delay); }
    u.charge = null;
  }

  dot(u: Unit, p: Player, kind: 'burn' | 'poison', total: number) {
    const dps = total / 3;
    if (kind === 'burn') { u.burn = u.burnT > 0 ? Math.max(u.burn, dps) : dps; u.burnT = 3; }
    else { u.poison = Math.min((u.poisonT > 0 ? u.poison * 0.6 : 0) + dps, dps * 4); u.poisonT = 3; }
    u.dotBy = p;
  }

  private chain(p: Player, from: Unit, dmg: number) {
    const hit = new Set([from.eid]), pts = [r2(from.x), r2(from.z)];
    let cur = from;
    for (let i = 0; i < p.stats.chain; i++) {
      let next: Unit | null = null, bd = (6 * p.stats.area) ** 2;
      for (const u of this.units.values()) {
        if (u.owner || u.immune || hit.has(u.eid)) continue;
        const d = dist2(u.x, u.z, cur.x, cur.z);
        if (d < bd) { bd = d; next = u; }
      }
      if (!next) break;
      hit.add(next.eid); pts.push(r2(next.x), r2(next.z));
      cur = next;
    }
    if (pts.length <= 2) return;
    this.ev(['c', pts]);
    hit.delete(from.eid);
    for (const id of hit) { const u = this.units.get(id); if (u) this.hitUnit(p, u, dmg, { el: 'lightning', noProc: true }); }
  }

  private killUnit(u: Unit, by: Player | null) {
    if (u.dead) return;
    this.removeUnit(u);
    if (by) by.st.kills++;
    if (u.enc) u.enc.alive--;
    this.boss?.onDeath(u);
    const cb = u.curseT > 0 ? u.curseBy : null;
    if (cb?.stats.corpseExplosion) {
      const r = 3 * cb.stats.area;
      this.fx('darkblast', u.x, u.z, r);
      for (const v of this.enemiesIn(u.x, u.z, r)) this.hitUnit(cb, v, cb.stats.damage * 1.3 * cb.stats.corpseExplosion, { el: 'dark', noProc: true });
    }
    onKill(this, u, by);
    for (const p of this.players.values()) {
      if (p.def.passive.id !== 'soulharvest' || !this.active(p) || dist(p.move.x, p.move.z, u.x, u.z) > 14) continue;
      this.heal(p, p.stats.maxHp * p.def.passive.a, true);
      p.cd.q = Math.max(0, p.cd.q - p.def.passive.b); p.cd.e = Math.max(0, p.cd.e - p.def.passive.b); p.cd.r = Math.max(0, p.cd.r - p.def.passive.b);
      this.fx('soul', u.x, u.z, 0, 0, p.eid);
    }
    if (u.def.id !== 'obelisk' && this.rng() < GAME.orbChance * (u.elite ? 4 : 1)) this.orbs.push({ id: this.id(), x: u.x, z: u.z, until: this.T + 25 });
    if (u.xp) this.giveXp(u.xp);
  }

  hurtPlayer(p: Player, amount: number, src: Unit | null) {
    if (!this.targetable(p) || p.move.dashT > 0 || p.god || this.state === 'done') return;
    const s = p.stats;
    if (p.def.passive.id === 'unbroken' && p.hp < s.maxHp * p.def.passive.a) amount *= 1 - p.def.passive.b;
    if (this.T < p.rage.until) amount *= 1 - p.rage.guard;
    amount *= 1 - s.armor;
    p.st.taken += Math.min(amount, p.hp);
    p.hp -= amount;
    this.ev(['d', p.eid, Math.max(1, Math.round(amount)), 'hurt', 0]);
    if (s.thorns && src && !src.dead) this.hitUnit(p, src, s.damage * s.thorns, { el: 'phys', noProc: true });
    if (p.hp > 0) return;
    if (p.cheats > 0) {
      p.cheats--; p.hp = s.maxHp * 0.35; p.shieldUntil = this.T + 2;
      this.fx('revive', p.move.x, p.move.z, 3);
      return;
    }
    p.hp = 0; p.downed = true; p.revive = 0; p.leap = null; p.move.dashT = 0; p.st.downs++;
    for (const u of this.units.values()) if (u.owner === p) this.removeUnit(u);
    this.ev(['m', 'downed', p.nick]);
  }

  hurtMinion(u: Unit, amount: number) {
    if (u.dead) return;
    u.hp -= amount;
    if (u.hp <= 0) this.removeUnit(u);
  }

  /** Урон всем союзникам в области */
  hurtArea(zn: Zone, dmg: number, once?: Set<number>) {
    for (const p of this.players.values()) {
      if (!this.active(p) || once?.has(p.eid) || !inZone(zn, p.move.x, p.move.z, 0.35)) continue;
      once?.add(p.eid);
      this.hurtPlayer(p, dmg, null);
    }
    for (const u of [...this.units.values()]) if (u.owner && inZone(zn, u.x, u.z, 0.3)) this.hurtMinion(u, dmg);
  }

  heal(p: Player, amount: number, quiet = false) {
    if (!this.active(p)) return;
    const v = Math.min(amount, p.stats.maxHp - p.hp);
    if (v <= 0) return;
    p.hp += v; p.st.healed += v;
    if (!quiet && v >= 1) this.ev(['d', p.eid, Math.round(v), 'heal', 0]);
  }

  // ───────────── Опыт и улучшения ─────────────

  giveXp(amount: number) {
    for (const p of this.players.values()) {
      if (!p.present) continue;
      p.xp += amount;
      let ups = 0;
      while (p.xp >= xpForLevel(p.level)) { p.xp -= xpForLevel(p.level); p.level++; ups++; }
      if (!ups) continue;
      p.pending += ups;
      this.recompute(p);
      this.heal(p, p.stats.maxHp * GAME.levelUpHeal);
      this.fx('levelup', p.move.x, p.move.z, 2, 0, p.eid);
      if (!p.offer) this.nextOffer(p);
    }
  }

  private nextOffer(p: Player) {
    p.offer = null;
    if (p.pending <= 0) { p.shieldUntil = Math.max(p.shieldUntil, this.T + GAME.choiceAfterShield); return; }
    p.pending--;
    const all = UPGRADES.filter((u) => fits(u, p.cls) && (p.upgrades.get(u.id) ?? 0) < u.max), options: string[] = [];
    const draw = (pool: UpgradeDef[]) => {
      const w = pool.map((u) => (RARITY_WEIGHT[u.rarity] / pool.filter((v) => v.rarity === u.rarity).length) * (u.for === 'all' ? 1 : CLASS_UPGRADE_BONUS));
      let k = this.rng() * w.reduce((a, b) => a + b, 0), i = 0;
      while (i < pool.length - 1 && (k -= w[i]) > 0) i++;
      const { id } = pool[i];
      all.splice(all.indexOf(pool[i]), 1);
      return id;
    };
    // Одно место из трёх всегда за навыком, меняющим бой; остальные случайные
    const skills = all.filter((u) => u.skill);
    if (skills.length) options.push(draw(skills));
    while (options.length < 3 && all.length) options.splice(Math.floor(this.rng() * (options.length + 1)), 0, draw(all));
    if (!options.length) { p.pending = 0; return; }
    p.offer = { id: this.id(), options, deadline: this.T + GAME.choiceTime };
    this.hooks.offer(p);
  }

  pick(pid: number, offerId: number, index: number) {
    const p = this.players.get(pid);
    if (!p?.offer || p.offer.id !== offerId || !Number.isInteger(index) || index < 0 || index >= p.offer.options.length) return;
    const { id, options } = p.offer, picked = options[index];
    p.upgrades.set(picked, (p.upgrades.get(picked) ?? 0) + 1);
    this.recompute(p);
    this.hooks.offerEnd(p, id, picked);
    this.hooks.upgrades(p);
    this.nextOffer(p);
  }

  private recompute(p: Player) {
    const old = p.stats;
    p.stats = heroStats(p.cls, p.level, p.upgrades);
    if (!p.downed) p.hp = clamp(p.hp + Math.max(0, p.stats.maxHp - old.maxHp), 1, p.stats.maxHp);
    p.cheats += Math.max(0, p.stats.cheatDeath - old.cheatDeath);
  }

  // ───────────── Шаг симуляции ─────────────

  step(dt: number) {
    if (this.over) return;
    this.T += dt; this.tick++;
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= this.T);
      if (due.length) { this.timers = this.timers.filter((t) => t.at > this.T); for (const t of due) t.fn(); }
    }
    for (const p of this.players.values()) this.stepPlayer(p, dt);
    this.stepRevive(dt);
    this.stepProjectiles(dt);
    this.stepZones(dt);
    for (const u of [...this.units.values()]) if (!u.dead) { this.stepStatus(u, dt); if (!u.dead) stepUnit(this, u, dt); }
    this.boss?.step(dt);
    this.separate();
    this.stepOrbs();
    this.stepProgress();
  }

  speedOf(p: Player) { return p.stats.speed * (this.T < p.windUntil ? 1 + p.def.passive.a : 1); }
  dodgeMax(p: Player) { return GAME.dodgeCooldown * (1 - p.stats.dodgeCdr); }

  private stepPlayer(p: Player, dt: number) {
    if (!p.present) return;
    if (p.offer && this.T >= p.offer.deadline) this.pick(p.pid, p.offer.id, Math.floor(this.rng() * p.offer.options.length));
    // На неровной связи в очереди сам собой копится запас команд: он прячет опоздания, но добавляет задержку.
    // Лишнее убираем, только пока герой стоит: на бегу пропущенный шаг был бы виден как рывок
    p.slack = Math.min(p.slack, p.queue.length);
    if (++p.slackAt >= 30) {
      if (p.slack > 1 && !p.move.vx && !p.move.vz && p.move.dashT <= 0 && !p.queue.some((c) => c.mx || c.mz)) this.mergeInput(p);
      p.slack = 9; p.slackAt = 0;
    }
    let inp = p.queue.shift();
    if (inp) { p.last = inp; p.ack = inp.seq; p.idleTicks = 0; } else {
      // Пакет задержался: недолго повторяем последнюю команду, затем останавливаемся
      p.idleTicks++;
      inp = p.idleTicks < 12 ? { ...p.last, b: p.last.b & BTN.attack } : { ...p.last, mx: 0, mz: 0, b: 0 };
    }
    const m = p.move, s = p.stats;
    if (!p.downed) {
      p.ang = Math.atan2(inp.ax - m.x, inp.az - m.z);
      if (s.regen) this.heal(p, s.regen * dt, true);
    }
    const wasDash = m.dashT > 0;
    if (stepMove(m, inp, this.speedOf(p), this.dodgeMax(p), !p.downed, this.geo, dt)) {
      this.ev(['a', p.eid, 'dodge', r2(Math.atan2(m.dashX, m.dashZ))]);
      onDodge(this, p);
      if (p.def.passive.id === 'windstep') { p.windUntil = this.T + p.def.passive.b; p.windCrit = true; }
    }
    if (wasDash && m.dashT <= 0 && p.leap) { const f = p.leap; p.leap = null; f(); }
    const c = p.cd;
    c.attack = Math.max(0, c.attack - dt); c.q = Math.max(0, c.q - dt); c.e = Math.max(0, c.e - dt); c.r = Math.max(0, c.r - dt);
    if (p.downed || p.offer || this.state === 'done') return;
    stepAuto(this, p, dt);
    if (m.dashT > 0) return;
    if (inp.b & BTN.q && c.q <= 0 && castAbility(this, p, p.def.q)) { c.q = p.def.q.cooldown * (1 - s.cdr); this.ev(['a', p.eid, 'q', r2(p.ang)]); }
    else if (inp.b & BTN.e && c.e <= 0 && castAbility(this, p, p.def.e)) { c.e = p.def.e.cooldown * (1 - s.cdr); this.ev(['a', p.eid, 'e', r2(p.ang)]); }
    else if (inp.b & BTN.r && c.r <= 0 && castAbility(this, p, p.def.r)) { c.r = p.def.r.cooldown * (1 - s.cdr); this.ev(['a', p.eid, 'r', r2(p.ang)]); }
    else if (inp.b & BTN.attack && c.attack <= 0 && castAbility(this, p, p.def.attack)) { c.attack = p.def.attack.cooldown / s.attackSpeed; this.ev(['a', p.eid, 'attack', r2(p.ang)]); }
  }

  private stepRevive(dt: number) {
    for (const p of this.players.values()) {
      if (!p.downed || !p.present) continue;
      let best: Player | null = null;
      for (const q of this.players.values()) {
        if (q === p || !this.active(q) || q.offer || dist(q.move.x, q.move.z, p.move.x, p.move.z) > GAME.reviveRadius) continue;
        if (!best || q.stats.reviveSpeed > best.stats.reviveSpeed) best = q;
      }
      if (!best) { p.revive = Math.max(0, p.revive - dt / 6); continue; }
      p.revive += (dt * best.stats.reviveSpeed) / GAME.reviveTime;
      if (p.revive >= 1) { best.st.revives++; this.raise(p, GAME.reviveHp); }
    }
  }

  private raise(p: Player, share: number) {
    p.downed = false; p.revive = 0; p.hp = p.stats.maxHp * share; p.shieldUntil = this.T + 2;
    this.fx('revive', p.move.x, p.move.z, 2.5);
  }

  private stepProjectiles(dt: number) {
    // Осколки и души добавляют снаряды прямо во время шага, поэтому список собирается заново
    const flying = this.projectiles;
    this.projectiles = [];
    const alive = flying.filter((b) => {
      stepShot(this, b, dt);
      const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vz) * dt) / 0.45)), h = dt / n;
      for (let i = 0; i < n; i++) {
        b.x += b.vx * h; b.z += b.vz * h; b.life -= h;
        if (b.hostile ? this.hostileHit(b) : this.friendlyHit(b)) { this.ev(['x', b.id, r2(b.x), r2(b.z), 1]); return false; }
        if (b.life <= 0 || this.geo.blocksShot(b.x, b.z)) {
          if (b.splash) this.splash(b, null);
          this.ev(['x', b.id, r2(b.x), r2(b.z), b.life > 0 || b.splash ? 1 : 0]);
          return false;
        }
      }
      return true;
    });
    this.projectiles = alive.concat(this.projectiles);
  }

  private hostileHit(b: Projectile): boolean {
    for (const p of this.players.values()) {
      if (!this.targetable(p) || p.move.dashT > 0 || dist2(b.x, b.z, p.move.x, p.move.z) > (0.5 + b.r) ** 2) continue;
      this.hurtPlayer(p, b.damage, null);
      return true;
    }
    for (const u of this.units.values()) if (u.owner && dist2(b.x, b.z, u.x, u.z) < (u.radius + b.r) ** 2) { this.hurtMinion(u, b.damage); return true; }
    return false;
  }

  private friendlyHit(b: Projectile): boolean {
    for (const u of this.units.values()) {
      if (u.owner || b.hit.has(u.eid) || dist2(b.x, b.z, u.x, u.z) > (u.radius + b.r) ** 2) continue;
      b.hit.add(u.eid);
      const p = b.owner!;
      let dmg = b.damage;
      if (p.stats.longshot) dmg *= 1 + p.stats.longshot * clamp(dist(b.x, b.z, b.ox, b.oz) / 12, 0, 1);
      this.hitUnit(p, u, dmg, { el: b.el, basic: b.basic, crit: b.crit, kb: 2.5, fromX: b.x - b.vx, fromZ: b.z - b.vz });
      if (b.splash || b.explosive) this.splash(b, u);
      if (b.split) splitShot(this, b, u);
      if (b.pierce-- <= 0) return !bounceShot(this, b);
      b.damage *= 0.85;
      return false;
    }
    return false;
  }

  private splash(b: Projectile, direct: Unit | null) {
    const p = b.owner!, r = (b.splash || 2.2) * p.stats.area, k = b.splash ? 0.6 : b.explosive;
    this.fx(b.el === 'dark' ? 'darkblast' : 'blast', b.x, b.z, r);
    for (const u of this.enemiesIn(b.x, b.z, r)) if (u !== direct) this.hitUnit(p, u, b.damage * k, { el: b.el === 'phys' ? 'fire' : b.el });
  }

  private stepZones(dt: number) {
    for (const z of [...this.zones]) {
      const before = z.age;
      z.age += dt;
      z.ang += z.spin * dt * (z.age > z.delay ? 1 : 0.35);
      if (before < z.delay + 1e-9 && z.age >= z.delay) z.fire?.(z);
      if (z.age >= z.delay && z.duration > 0 && z.tick) {
        z.acc += dt;
        while (z.acc >= z.every) { z.acc -= z.every; z.tick(z); }
      }
    }
    this.zones = this.zones.filter((z) => z.age < z.delay + z.duration);
  }

  private stepStatus(u: Unit, dt: number) {
    if (u.owner && !this.active(u.owner)) { this.removeUnit(u); return; }
    u.slowT -= dt; u.frozenT -= dt; u.stunT -= dt;
    let dps = 0;
    if (u.burnT > 0) { u.burnT -= dt; dps += u.burn; }
    if (u.poisonT > 0) { u.poisonT -= dt; dps += u.poison; }
    const cursed = u.curseT > 0;
    if (cursed) { u.curseT -= dt; dps += u.curseDps; }
    if (dps <= 0) { u.dotAcc = 0; return; }
    u.dotAcc += dt;
    if (u.dotAcc < 0.5) return;
    u.dotAcc -= 0.5;
    const by = cursed && u.curseDps ? u.curseBy : u.dotBy;
    this.hitUnit(by, u, dps * 0.5, { el: u.burnT > 0 ? 'fire' : cursed && u.curseDps ? 'dark' : 'poison', noProc: true, minion: true });
  }

  private separate() {
    const a = [...this.units.values()];
    for (let i = 0; i < a.length; i++) {
      const u = a[i];
      for (let j = i + 1; j < a.length; j++) {
        const v = a[j], m = (u.radius + v.radius) * 0.9, dx = v.x - u.x, dz = v.z - u.z;
        if (Math.abs(dx) > m || Math.abs(dz) > m) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 >= m * m) continue;
        const d = Math.sqrt(d2) || 0.01, push = (m - d) * 0.5, ux = d2 ? dx / d : 1, uz = d2 ? dz / d : 0;
        const fu = u.def.immobile || u.def.boss ? 0 : 1, fv = v.def.immobile || v.def.boss ? 0 : 1;
        u.x -= ux * push * fu; u.z -= uz * push * fu; v.x += ux * push * fv; v.z += uz * push * fv;
      }
    }
    for (const u of a) if (!u.def.immobile) [u.x, u.z] = this.geo.collide(u.x, u.z, Math.min(u.radius, 1.2));
  }

  private stepOrbs() {
    this.orbs = this.orbs.filter((o) => {
      if (this.T > o.until) return false;
      for (const p of this.players.values()) {
        if (!this.active(p) || p.hp >= p.stats.maxHp || dist2(o.x, o.z, p.move.x, p.move.z) > 2.2) continue;
        this.heal(p, p.stats.maxHp * GAME.orbHeal);
        this.fx('heal', p.move.x, p.move.z, 1.5, 0, p.eid);
        return false;
      }
      return true;
    });
  }

  wake(e: EncounterRt) {
    if (e.awake) return;
    e.awake = true;
    for (const u of this.units.values()) if (u.enc === e && !u.awake) { u.awake = true; u.recover = 0.2 + this.rng() * 0.4; }
  }

  private stepProgress() {
    const all = [...this.players.values()], here = all.filter((p) => p.present);
    if (this.state === 'fight') {
      let open = false;
      for (const e of this.encounters) {
        if (e.done) continue;
        if (e.alive > 0) { open = true; continue; }
        if (e.wave + 1 < e.def.waves.length) {
          open = true;
          if (!e.nextAt) { e.nextAt = this.T + 1.6; this.ev(['m', 'wave', String(e.wave + 2)]); }
          else if (this.T >= e.nextAt) { e.nextAt = 0; this.spawnWave(e); }
        } else e.done = true;
      }
      if (!open) this.clearLevel();
    } else if (this.state === 'portal') {
      const [px, pz] = this.geo.def.portal;
      const up = here.filter((p) => !p.downed), inside = up.filter((p) => dist(p.move.x, p.move.z, px, pz) < GAME.portalRadius);
      if (!inside.length) this.portalAt = -1;
      else {
        if (this.portalAt < 0) this.portalAt = this.T + GAME.portalCountdown;
        if (inside.length === up.length) this.portalAt = Math.min(this.portalAt, this.T + GAME.portalAllInDelay);
        if (this.T >= this.portalAt) { this.loadLevel(this.levelIndex + 1); return; }
      }
    } else if (this.T >= this.endAt) { this.finish(true); return; }

    if (this.state === 'done') return;
    // Поражение: никто не стоит на ногах (недавно отключившийся даёт небольшую отсрочку)
    const standing = all.some((p) => !p.downed && (p.present || this.T - p.leftAt < GAME.disconnectGrace));
    if (standing) this.wipedAt = -1;
    else if (this.wipedAt < 0) this.wipedAt = this.T + 1.8;
    else if (this.T >= this.wipedAt) this.finish(false);
  }

  private clearLevel() {
    for (const p of this.players.values()) if (p.downed) this.raise(p, GAME.reviveHp);
    for (const u of [...this.units.values()]) if (!u.owner) this.removeUnit(u);
    this.zones = this.zones.filter((z) => !z.hostile);
    this.projectiles = this.projectiles.filter((b) => { if (b.hostile) this.ev(['x', b.id, r2(b.x), r2(b.z), 0]); return !b.hostile; });
    if (this.levelIndex >= LEVELS.length - 1) { this.state = 'done'; this.endAt = this.T + 4.5; this.ev(['m', 'bossdead', '']); }
    else { this.state = 'portal'; this.ev(['m', this.boss ? 'bossdown' : 'portal', this.boss?.u.def.id ?? '']); }
  }

  private finish(win: boolean) { this.over = true; this.hooks.result(win); }

  results(): PlayerResult[] {
    return [...this.players.values()].map((p) => ({
      pid: p.pid, nick: p.nick, cls: p.cls, level: p.level,
      damage: Math.round(p.st.damage), kills: p.st.kills, taken: Math.round(p.st.taken), healed: Math.round(p.st.healed),
      revives: p.st.revives, downs: p.st.downs, upgrades: Object.fromEntries(p.upgrades),
    }));
  }

  /** Команды отладки. Доступны, только если сервер запущен с DEV_CHEATS=1. */
  dev(pid: number, cmd: string, n = 0) {
    const p = this.players.get(pid);
    if (!p) return;
    if (cmd === 'god') p.god = !p.god;
    if (cmd === 'xp') this.giveXp(n || 60);
    if (cmd === 'level' && LEVELS[n]) this.loadLevel(n);
    if (cmd === 'clear') for (const u of [...this.units.values()]) if (!u.owner && u.awake) { u.immune = false; this.hitUnit(p, u, u.def.boss ? u.maxHp * 0.12 : 1e6, { el: 'phys', noProc: true, minion: true }); }
    if (cmd === 'up' && UPGRADES[n]) { p.upgrades.set(UPGRADES[n].id, (p.upgrades.get(UPGRADES[n].id) ?? 0) + 1); this.recompute(p); this.hooks.upgrades(p); }
    if (cmd === 'hurt') this.hurtPlayer(p, n || 50, null);
  }

  // ───────────── Снимок ─────────────

  snapshot(): Snapshot {
    let left = 0, total = 0;
    for (const e of this.encounters) {
      const size = (w: number) => e.def.waves[w].reduce((s, g) => s + (g.elite || enemyDef(g.enemy).boss ? g.count : Math.round(g.count * (1 + GAME.coopCount * (this.scale - 1)))), 0);
      e.def.waves.forEach((_, w) => { total += size(w); if (w > e.wave) left += size(w); });
      left += e.alive;
    }
    const s: Snapshot = {
      t: 's', T: Math.round(this.T * 1000) / 1000,
      P: [...this.players.values()].map((p) => [
        p.eid, r2(p.move.x), r2(p.move.z), r2(p.ang), Math.min(Math.ceil(p.hp), Math.round(p.stats.maxHp)), Math.round(p.stats.maxHp),
        (p.downed ? PF.downed : 0) | (p.move.dashT > 0 ? PF.dash : 0) | (this.T < p.shieldUntil ? PF.shielded : 0) | (p.offer ? PF.choosing : 0)
          | (p.present ? 0 : PF.absent) | (p.def.passive.id === 'unbroken' && p.hp < p.stats.maxHp * p.def.passive.a ? PF.lowguard : 0) | (this.T < p.rage.until && !p.downed ? PF.rage : 0),
        p.level, r2(p.revive), p.downed || !p.present ? 0 : p.stats.orbiters,
      ]),
      U: [...this.units.values()].map((u) => [
        u.eid, u.type, r2(u.x), r2(u.z), r2(u.ang), Math.round((u.hp / u.maxHp) * 1000) / 1000,
        (u.elite ? UF.elite : 0) | (u.frozenT > 0 ? UF.frozen : 0) | (u.burnT > 0 ? UF.burning : 0) | (u.curseT > 0 ? UF.cursed : 0) | (u.owner ? UF.minion : 0)
          | (u.stunT > 0 ? UF.stunned : 0) | (u.awake ? 0 : UF.dormant) | (u.immune ? UF.immune : 0) | (u.atk ? UF.winding : 0) | (u.poisonT > 0 ? UF.poisoned : 0),
      ]),
      Z: this.zones.map((z) => [z.id, z.look, SHAPES.indexOf(z.shape), r2(z.x), r2(z.z), r2(z.r), r2(z.w), r2(z.ang), r2(z.arc), r2(z.age), r2(z.delay), r2(z.duration), z.hostile ? 1 : 0]),
      O: this.orbs.map((o) => [o.id, r2(o.x), r2(o.z)]),
      L: { s: this.state, left, total, portal: this.portalAt < 0 ? -1 : r2(Math.max(0, this.portalAt - this.T)), boss: this.boss?.phase ?? -1, run: Math.round(this.T) },
      E: this.events,
    };
    this.events = [];
    return s;
  }

  me(pid: number): MeState | undefined {
    const p = this.players.get(pid);
    if (!p) return undefined;
    const m = p.move, k = 1 - p.stats.cdr;
    let mn = 0;
    if (p.def.minion) for (const u of this.units.values()) if (u.owner === p) mn++;
    return {
      ack: p.ack, x: m.x, z: m.z, vx: m.vx, vz: m.vz, dt: m.dashT, dx: m.dashX, dz: m.dashZ, dcd: m.dodgeCd, sp: this.speedOf(p), dmax: this.dodgeMax(p),
      cd: [r2(p.cd.attack), r2(p.cd.q), r2(p.cd.e), r2(p.cd.r)], cm: [r2(p.def.attack.cooldown / p.stats.attackSpeed), r2(p.def.q.cooldown * k), r2(p.def.e.cooldown * k), r2(p.def.r.cooldown * k)],
      xp: r2(p.xp), xpn: xpForLevel(p.level), mn, mm: p.def.maxMinions ? p.def.maxMinions + p.stats.extraSkeletons : 0,
    };
  }
}

export const isClassId = (v: unknown): v is ClassId => typeof v === 'string' && Object.hasOwn(CLASSES, v);
