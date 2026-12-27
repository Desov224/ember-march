import { classDef, type ClassId } from './classes';
import { computeStats, type StatEffect, type StatKey, type Stats } from './stats';
import { UPGRADE_BY_ID } from './upgrades';

/**
 * Характеристики героя: класс + уровень + выбранные улучшения.
 * Одна формула для сервера (бой) и клиента (окно характеристик), поэтому числа всегда совпадают.
 */
export function heroStats(cls: ClassId, level: number, upgrades: Iterable<readonly [string, number]>): Stats {
  const def = classDef(cls), fx: StatEffect[] = [];
  for (const k in def.growth) fx.push({ stat: k as StatKey, add: def.growth[k as StatKey]! * (level - 1) });
  for (const [id, n] of upgrades) for (let i = 0; i < n; i++) fx.push(...(UPGRADE_BY_ID.get(id)?.effects ?? []));
  return computeStats(def.base, fx);
}
