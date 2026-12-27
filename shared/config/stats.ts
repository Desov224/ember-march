/**
 * Все числовые параметры персонажа. Улучшения меняют только эти поля,
 * а симуляция только их читает, поэтому улучшения свободно сочетаются.
 */
export const BASE_STATS = {
  maxHp: 100,
  damage: 10,
  speed: 6,
  attackSpeed: 1,
  critChance: 0.05,
  critMult: 1.8,
  /** Сокращение кулдаунов, 0..0.6 */
  cdr: 0,
  /** Поглощение урона, 0..0.7 */
  armor: 0,
  regen: 0,
  lifesteal: 0,
  /** Множитель радиуса и дальности способностей */
  area: 1,
  dodgeCdr: 0,
  reviveSpeed: 1,
  /** Сколько раз за уровень спасает от смертельного удара */
  cheatDeath: 0,

  // Снаряды
  extraProjectiles: 0,
  pierce: 0,
  explosive: 0,
  chain: 0,
  freezeChance: 0,
  /** Доля урона, добавляемая горением или ядом за 3 секунды */
  burn: 0,
  poison: 0,
  shatter: 0,
  meteorExtra: 0,
  volleyArrows: 0,
  longshot: 0,

  // Навыки: эффекты попаданий
  /** Сила доворота снарядов к врагам */
  homing: 0,
  /** Сколько раз снаряд отскочит к следующему врагу */
  ricochet: 0,
  /** Сколько осколков вылетает из первой цели */
  splinter: 0,
  /** Шанс вызвать удар молнии при попадании базовой атакой */
  thunder: 0,
  /** Урон током вокруг летящего снаряда */
  ballLightning: 0,
  /** Урон взрыва горящего врага при гибели */
  fireDeath: 0,
  /** Шанс, что убитый враг оставит ядовитое облако */
  toxicCloud: 0,
  /** Сколько самонаводящихся душ выпускает убитый враг */
  soulMissile: 0,

  // Навыки: действуют сами
  autoBolt: 0,
  spirits: 0,
  orbiters: 0,
  frostNova: 0,
  fireTrail: 0,
  dashFire: 0,

  // Ближний бой
  bladeWave: 0,
  extraStrike: 0,
  whirlRepeat: 0,
  execute: 0,
  thorns: 0,

  // Призыв и проклятия
  extraSkeletons: 0,
  minionDamage: 1,
  minionHp: 1,
  minionBurn: 0,
  curseDps: 0,
  curseRadius: 1,
  corpseExplosion: 0,
};

export type Stats = typeof BASE_STATS;
export type StatKey = keyof Stats;

export interface StatEffect {
  stat: StatKey;
  /** Прибавка к значению */
  add?: number;
  /** Прибавка в долях: 0.2 = +20% от базы; доли складываются между собой */
  pct?: number;
}

export const STAT_CAPS: Partial<Record<StatKey, number>> = {
  cdr: 0.6, armor: 0.7, critChance: 0.9, dodgeCdr: 0.6, freezeChance: 0.7, thunder: 0.6, toxicCloud: 0.7,
};

export function computeStats(base: Partial<Stats>, effects: StatEffect[]): Stats {
  const out: Stats = { ...BASE_STATS, ...base };
  const pct: Partial<Record<StatKey, number>> = {};
  for (const e of effects) {
    if (e.add) out[e.stat] += e.add;
    if (e.pct) pct[e.stat] = (pct[e.stat] ?? 0) + e.pct;
  }
  for (const k in pct) out[k as StatKey] *= 1 + pct[k as StatKey]!;
  for (const k in STAT_CAPS) out[k as StatKey] = Math.min(out[k as StatKey], STAT_CAPS[k as StatKey]!);
  return out;
}
