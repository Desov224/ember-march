/** Симуляция без сети: целые забеги за секунды. Запуск: npm run test:sim */
import assert from 'node:assert/strict';
import { CLASS_IDS, classDef, type ClassId } from '../shared/config/classes';
import { GAME } from '../shared/config/game';
import { LEVELS } from '../shared/config/levels';
import { enemyDef } from '../shared/config/enemies';
import { heroStats } from '../shared/config/hero';
import { STAT_CAPS, type StatKey } from '../shared/config/stats';
import { fits, UPGRADES, UPGRADE_BY_ID } from '../shared/config/upgrades';
import { buildLevel } from '../shared/level';
import { BTN } from '../shared/movement';
import { NavGrid } from '../shared/nav';
import { PF, type Snapshot } from '../shared/protocol';
import { makeRng } from '../shared/util';
import { World } from '../server/sim/world';
import { Bot } from './bot';

let failed = 0;
const test = (name: string, fn: () => void) => {
  const t = performance.now();
  try { fn(); console.log(`✓ ${name} (${Math.round(performance.now() - t)} мс)`); } catch (e) { failed++; console.error(`✗ ${name}\n`, e); }
};
const DT = 1 / GAME.tickRate;

function makeWorld(seed: number, classes: ClassId[]) {
  const st = { win: null as boolean | null, offers: 0, picks: 0 };
  const w = new World(seed, { level() {}, offer() { st.offers++; }, offerEnd() { st.picks++; }, upgrades() {}, result(v) { st.win = v; } });
  const ps = classes.map((c, i) => w.addPlayer(i + 1, `p${i + 1}`, c));
  w.start();
  return { w, ps, st };
}

export function playRun(seed: number, classes: ClassId[], limit = 1800) {
  const { w, ps, st } = makeWorld(seed, classes);
  const rng = makeRng(seed + 99), bots = ps.map((p) => new Bot(p.cls, p.eid, rng));
  const times: number[] = []; let lvl = -1, snap: Snapshot | null = null;
  while (st.win === null && w.T < limit) {
    if (w.levelIndex !== lvl) { lvl = w.levelIndex; times.push(Math.round(w.T)); for (const b of bots) b.setLevel(lvl, w.seed); snap = null; }
    if (w.tick % 2 === 0) snap = JSON.parse(JSON.stringify(w.snapshot()));
    if (snap) for (let i = 0; i < ps.length; i++) {
      w.input(ps[i].pid, bots[i].think(snap));
      const o = ps[i].offer; if (o && o.deadline - w.T < GAME.choiceTime - 1.5) w.pick(ps[i].pid, o.id, Math.floor(rng() * 3));
    }
    w.step(DT);
  }
  return { win: st.win, T: Math.round(w.T), level: w.levelIndex + 1, times, ps, st, w };
}

if (process.argv[2] === 'balance') {
  // Таблица баланса: npx tsx tests/sim.test.ts balance [номер команды 0..5]
  const teams: ClassId[][] = [...CLASS_IDS.map((c) => [c]), ['swordsman', 'mage'], [...CLASS_IDS]];
  const pickTeam = process.argv[3];
  for (const t of pickTeam ? [teams[Number(pickTeam)]] : teams) {
    const runs = [1, 2, 3, 4, 5, 6].map((s) => playRun(s * 101, t));
    console.log(t.join('+').padEnd(42), `побед ${runs.filter((r) => r.win).length}/${runs.length}`, runs.map((r) => `${r.win ? 'W' : 'L'}${r.level}:${r.T}с ур.${r.ps[0].level}`).join(' | '));
  }
  process.exit();
}

test('ровно 15 уровней, босс на каждом пятом, у каждого проходим путь до портала и всех врагов', () => {
  assert.equal(LEVELS.length, 15);
  LEVELS.forEach((l, i) => assert.equal(l.encounters.some((e) => e.waves.some((w) => w.some((g) => enemyDef(g.enemy).boss))), (i + 1) % 5 === 0, `${l.id}: босс не на своём месте`));
  for (let seed = 1; seed <= 25; seed++) LEVELS.forEach((d, i) => {
    const nav = new NavGrid(buildLevel(i, seed * 7717)), f = nav.field(d.spawn[0], d.spawn[1]);
    for (const [x, z] of [d.portal, ...d.encounters.map((e) => e.at)]) assert.ok(nav.steer(f, x, z), `${d.id}: недостижимо ${x},${z}, seed ${seed}`);
  });
});

test('предложения: 3 разных улучшения своего класса, лимит времени, защита', () => {
  const { w, ps: [p, q] } = makeWorld(5, ['mage', 'archer']);
  for (let i = 0; i < 120; i++) w.step(DT);
  assert.ok(w.targetable(p));
  w.giveXp(GAME.xpBase);
  const o = p.offer!;
  assert.equal(new Set(o.options).size, 3);
  assert.ok(o.options.some((id) => UPGRADE_BY_ID.get(id)!.skill), 'в предложении есть навык');
  for (const id of o.options) assert.ok(fits(UPGRADE_BY_ID.get(id)!, 'mage'));
  assert.ok(!w.targetable(p), 'во время выбора игрок защищён');
  w.hurtPlayer(p, 9999, null); assert.ok(p.hp > 0);
  w.pick(q.pid, o.id, 0); w.pick(p.pid, o.id, 7); w.pick(p.pid, o.id, NaN);
  assert.equal(p.offer, o, 'чужой или неверный выбор отклонён');
  const t = w.T; w.pick(q.pid, q.offer!.id, 0);
  const x0 = q.move.x;
  for (let i = 1; i <= GAME.tickRate * (GAME.choiceTime + 0.2); i++) { w.input(q.pid, { seq: i, mx: 1, mz: 0, ax: 50, az: 0, b: 0 }); w.step(DT); }
  assert.ok(w.T > t + GAME.choiceTime && q.move.x > x0 + 5, 'мир не стоит на паузе');
  assert.equal(p.offer, null); assert.equal(p.upgrades.size, 1, 'по таймауту выбор сделан автоматически');
});

test('каждое улучшение меняет характеристики, пределы соблюдаются', () => {
  for (const u of UPGRADES) {
    const { w, ps: [p] } = makeWorld(1, [CLASS_IDS.find((c) => fits(u, c))!]);
    for (let i = 0; i < u.max; i++) {
      const before = JSON.stringify(p.stats);
      p.offer = { id: 900 + i, options: [u.id], deadline: 1e9 };
      w.pick(p.pid, 900 + i, 0);
      assert.notEqual(JSON.stringify(p.stats), before, u.id);
    }
    for (const k in STAT_CAPS) assert.ok(p.stats[k as 'cdr'] <= STAT_CAPS[k as 'cdr']! + 1e-9);
  }
});

test('сервер не даёт ускориться: лишние команды не добавляют скорости', () => {
  const { w, ps: [p] } = makeWorld(3, ['swordsman']);
  let seq = 0; const x0 = p.move.x;
  for (let i = 0; i < 30; i++) { for (let k = 0; k < 10; k++) w.input(p.pid, { seq: ++seq, mx: 1, mz: 0, ax: 9, az: 0, b: 0 }); w.step(DT); }
  assert.ok(p.move.x - x0 <= p.stats.speed * 1.02, `прошёл ${p.move.x - x0}`);
});

test('движение: быстрый разгон и остановка, по диагонали та же скорость', () => {
  const { w, ps: [p] } = makeWorld(3, ['swordsman']);
  let seq = 0;
  const speed = () => Math.hypot(p.move.vx, p.move.vz);
  const go = (mx: number, mz: number, ticks: number) => { for (let i = 0; i < ticks; i++) { w.input(p.pid, { seq: ++seq, mx, mz, ax: 9, az: 0, b: 0 }); w.step(DT); } };
  const full = p.stats.speed;
  go(1, 0, 1); assert.ok(speed() > full * 0.2 && speed() < full, 'первый такт уже двигает, но не на полной скорости');
  go(1, 0, 3); assert.ok(Math.abs(speed() - full) < 0.01, `полная скорость за 4 такта: ${speed()}`);
  go(0, 0, 3); assert.equal(speed(), 0, 'остановка за 3 такта');
  go(1, 1, 8); assert.ok(Math.abs(speed() - full) < 0.01, `диагональ: ${speed()}`);
});

test('некорректные координаты не портят состояние', () => {
  const { w, ps: [p] } = makeWorld(3, ['swordsman']);
  [NaN, Infinity, -Infinity].forEach((v, i) => { w.input(p.pid, { seq: i + 1, mx: v, mz: 0, ax: v, az: v, b: 15 }); w.step(DT); });
  assert.ok(Number.isFinite(p.move.x) && Number.isFinite(p.move.z) && Number.isFinite(p.ang));
});

test('павшего можно поднять; гибель всех завершает забег поражением', () => {
  const { w, ps: [a, b], st } = makeWorld(8, ['swordsman', 'necromancer']);
  for (let i = 0; i < 100; i++) w.step(DT);
  w.hurtPlayer(a, 1e5, null); assert.ok(a.downed);
  b.move.x = a.move.x + 1; b.move.z = a.move.z;
  for (let i = 0; i < GAME.tickRate * (GAME.reviveTime + 0.3); i++) w.step(DT);
  assert.ok(!a.downed && a.hp > 0 && b.st.revives === 1);
  for (let i = 0; i < 90; i++) w.step(DT);
  w.hurtPlayer(a, 1e5, null); w.hurtPlayer(b, 1e5, null);
  for (let i = 0; i < 90; i++) w.step(DT);
  assert.equal(st.win, false);
});

test('все способности всех классов наносят урон', () => {
  for (const c of CLASS_IDS) for (const btn of ['attack', 'q', 'e', 'r'] as const) {
    const { w, ps: [p] } = makeWorld(4, [c]);
    w.units.clear();
    const u = w.spawnUnit('obelisk', p.move.x + 2.4, p.move.z); u.hp = u.maxHp = 1e5;
    for (let i = 1; i < 150; i++) { w.input(p.pid, { seq: i, mx: 0, mz: 0, ax: u.x, az: u.z, b: BTN[btn] }); w.step(DT); }
    assert.ok(u.hp < u.maxHp, `${c}.${btn}`);
  }
});

/** Герой с навыком и толпа неподвижных целей рядом */
function arena(cls: ClassId, up: string, n: number, at: (i: number) => [number, number], hp = 1e5) {
  const { w, ps: [p] } = makeWorld(4, [cls]);
  w.units.clear(); w.encounters.length = 0; Object.assign(w, { stepProgress() {} });
  p.move.x = w.geo.def.spawn[0]; p.move.z = w.geo.def.spawn[1];
  const us = Array.from({ length: n }, (_, i) => { const [x, z] = at(i), u = w.spawnUnit('obelisk', p.move.x + x, p.move.z + z); u.hp = u.maxHp = hp; u.immune = false; return u; });
  if (up) { p.offer = { id: 9, options: [up], deadline: 1e9 }; w.pick(1, 9, 0); }
  p.stats.critChance = 0;
  let seq = 0;
  const run = (ticks: number, o: { ax?: number; az?: number; b?: number; mx?: number } = {}) => { for (let i = 0; i < ticks; i++) { w.input(1, { seq: ++seq, mx: o.mx ?? 0, mz: 0, ax: p.move.x + (o.ax ?? 9), az: p.move.z + (o.az ?? 0), b: o.b ?? 0 }); w.step(DT); } };
  return { w, p, us, run, hurt: () => us.filter((u) => u.hp < u.maxHp).length };
}

test('уровень героя повышает характеристики класса, сервер и клиент считают их одинаково', () => {
  for (const c of CLASS_IDS) {
    const { growth } = classDef(c), { w, ps: [p] } = makeWorld(4, [c]);
    assert.ok(Object.keys(growth).length >= 4, c);
    let was = heroStats(c, 1, []);
    for (let l = 2; l <= 12; l++) { const now = heroStats(c, l, []); for (const k of Object.keys(growth) as StatKey[]) assert.ok(now[k] > was[k], `${c} ${k} ур. ${l}`); was = now; }
    const hp = p.stats.maxHp;
    w.giveXp(200);
    assert.ok(p.level > 2 && p.stats.maxHp > hp && p.hp <= p.stats.maxHp);
    assert.deepEqual(p.stats, heroStats(c, p.level, Object.entries(Object.fromEntries(p.upgrades))));
  }
});

test('умения R: клич усиливает и защищает отряд, буря бьёт многих, стрела летит насквозь, жатва лечит', () => {
  const { w, ps: [a, b] } = makeWorld(4, ['swordsman', 'archer']);
  w.units.clear(); a.shieldUntil = b.shieldUntil = 0; b.move.x = a.move.x + 2; b.move.z = a.move.z;
  const hurt = () => { b.hp = b.stats.maxHp; w.hurtPlayer(b, 20, null); return b.stats.maxHp - b.hp; };
  const plain = hurt();
  w.input(a.pid, { seq: 1, mx: 0, mz: 0, ax: 9, az: 0, b: BTN.r }); w.step(DT);
  assert.ok(Math.abs(hurt() / plain - 0.7) < 0.01, 'защита союзника');
  assert.ok(a.cd.r > 13 && w.snapshot().P.every((p) => p[6] & PF.rage));
  for (let i = 0; i < 30 * 5.2; i++) w.step(DT);
  assert.ok(Math.abs(hurt() - plain) < 0.01, 'клич закончился');
  const line = (i: number): [number, number] => [3 + i * 2.5, 0];
  const s = arena('archer', '', 5, line); s.run(1, { b: BTN.r }); s.run(40); assert.equal(s.hurt(), 5, 'стрела бури');
  const m = arena('mage', '', 4, (i) => [6 + (i % 2) * 3, i < 2 ? 1.5 : -1.5]); m.run(1, { b: BTN.r, ax: 7.5 }); m.run(140); assert.ok(m.hurt() >= 3, 'буря');
  const n = arena('necromancer', '', 4, (i) => [3, i - 1.5]); n.p.hp = 20; n.run(1, { b: BTN.r }); assert.ok(n.p.hp > 20 + n.p.stats.maxHp * 0.15 && n.hurt() === 4, 'жатва');
});

test('самонаведение: выстрел мимо попадает, без навыка нет; стрельба назад не наводится', () => {
  const shot = (cls: ClassId, up: string, x: number, z: number) => { const a = arena(cls, up, 1, () => [x, z]); a.run(1, { b: BTN.attack }); a.run(40); return a.hurt(); };
  for (const c of ['mage', 'archer', 'necromancer'] as const) {
    assert.equal(shot(c, '', 6, 2.6), 0, `${c}: без навыка мимо`);
    assert.equal(shot(c, 'seeker', 6, 2.6), 1, `${c}: с навыком попал`);
    assert.equal(shot(c, 'seeker', -5, 0), 0, `${c}: враг за спиной`);
  }
});

test('рикошет, осколки, цепная молния и шаровая молния задевают соседей', () => {
  const row = (i: number): [number, number] => [5 + (i === 1 ? 1.5 : 0), i === 0 ? 0 : i === 1 ? 2.8 : -2.8];
  for (const [c, up] of [['archer', 'ricochet'], ['archer', 'stormcharge'], ['mage', 'ballstorm']] as const) {
    const base = arena(c, '', 3, row); base.run(1, { b: BTN.attack }); base.run(40);
    const a = arena(c, up, 3, row); a.run(1, { b: BTN.attack }); a.run(40);
    assert.ok(a.hurt() > base.hurt(), `${up}: ${a.hurt()} против ${base.hurt()}`);
  }
  const s = arena('archer', 'splinter', 1, () => [5, 0]); s.run(1, { b: BTN.attack }); let shards = 0;
  for (let i = 0; i < 20; i++) { s.run(1); shards = Math.max(shards, s.w.projectiles.filter((b) => b.look === 'shard').length); }
  assert.equal(shards, 3);
});

test('поджигание, гром, волна клинка, взрыв горящих и ядовитое облако', () => {
  for (const c of ['swordsman', 'archer', 'necromancer'] as const) { const a = arena(c, 'ignition', 1, () => [2.4, 0]); a.run(1, { b: BTN.attack }); a.run(12); assert.ok(a.us[0].burnT > 0, c); }
  const t = arena('swordsman', 'thunderer', 1, () => [2.4, 0]); let bolts = 0;
  for (let i = 0; i < 600; i++) { t.run(1, { b: BTN.attack }); bolts += t.w.events.filter((e) => e[0] === 'f' && e[1] === 'thunder').length; t.w.events.length = 0; }
  assert.ok(bolts > 1 && bolts < 20, `ударов молнии: ${bolts}`);
  const v = arena('swordsman', 'bladewave', 1, () => [7, 0]); v.run(1, { b: BTN.attack }); v.run(30); assert.equal(v.hurt(), 1);
  const f = arena('archer', 'firedeath', 3, (i) => [4 + i * 1.8, 0]); f.w.dot(f.us[0], f.p, 'burn', 10); f.us[0].hp = 0.1; f.w.hitUnit(f.p, f.us[0], 5, { el: 'phys' });
  assert.ok(f.us[1].hp < f.us[1].maxHp && f.us[1].burnT > 0);
  const x = arena('mage', 'toxiccloud', 2, (i) => [5 + i, 0]); x.p.stats.toxicCloud = 1; x.w.hitUnit(x.p, x.us[0], 1e9, { el: 'phys' }); x.run(30); assert.equal(x.hurt(), 1 + 1);
});

test('автоматические навыки действуют без нажатий и не будят спящих врагов', () => {
  for (const up of ['livingbolt', 'spirits', 'orbiters', 'frostnova']) {
    const a = arena('archer', up, 1, () => [2.6, 0]); a.run(120); assert.equal(a.hurt(), 1, up);
    const s = arena('archer', up, 1, () => [8, 0]); s.us[0].awake = false; s.run(120); assert.equal(s.hurt(), 0, `${up}: спящий`);
  }
  const trail = arena('archer', 'firetrail', 1, () => [1.5, 1.2]); trail.run(40, { mx: 1 }); assert.equal(trail.hurt(), 1, 'след');
  const dash = arena('archer', 'dashfire', 1, () => [0, 2]); dash.run(3, { b: BTN.dodge, mx: -1 }); assert.equal(dash.hurt(), 1, 'рывок');
  const soul = arena('necromancer', 'soulhunt', 2, (i) => [4 + i * 4, 0]); soul.w.hitUnit(soul.p, soul.us[0], 1e9, { el: 'dark' }); soul.run(60); assert.equal(soul.hurt(), 2, 'душа');
});

const only = process.argv[2] ? Number(process.argv[2]) : 0;
const solo = CLASS_IDS.map((c) => ({ c, r: playRun(only || 101, [c]) }));
const team = playRun(only || 303, [...CLASS_IDS]);
for (const { c, r } of solo) console.log(`  соло ${c}: ${r.win ? 'победа' : 'поражение'} на ур. ${r.level}, ${r.T} с, уровни начаты в ${r.times}`);
console.log(`  команда: ${team.win ? 'победа' : 'поражение'} на ур. ${team.level}, ${team.T} с, уровни начаты в ${team.times}; выбрано улучшений ${team.st.picks}`);
test('забеги завершаются без зависаний, хотя бы один соло-класс и команда из 4 побеждают', () => {
  for (const { c, r } of solo) assert.notEqual(r.win, null, `${c} завис`);
  assert.ok(solo.some(({ r }) => r.win), 'нет соло-победы');
  assert.equal(team.win, true);
  assert.equal(team.times.length, 15);
  assert.ok(team.st.picks >= 20);
});
process.exit(failed ? 1 : 0);
