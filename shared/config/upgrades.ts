import type { ClassId } from './classes';
import type { StatEffect } from './stats';

export type Rarity = 'common' | 'rare' | 'epic';

export interface UpgradeDef {
  id: string;
  rarity: Rarity;
  for: ClassId | 'all' | readonly ClassId[];
  /** Сколько раз можно взять за забег */
  max: number;
  /** Иконка из client/src/ui/icons.ts */
  icon: string;
  effects: StatEffect[];
  /** Навык меняет сам бой, а не только числа. Хотя бы один есть в каждом предложении. */
  skill?: boolean;
}

export const RARITY_WEIGHT: Record<Rarity, number> = { common: 62, rare: 29, epic: 9 };
/** Классовые улучшения выпадают чаще общих */
export const CLASS_UPGRADE_BONUS = 1.5;

const U = (id: string, who: UpgradeDef['for'], rarity: Rarity, max: number, icon: string, effects: StatEffect[]): UpgradeDef =>
  ({ id, for: who, rarity, max, icon, effects });

/** Новый навык */
const S = (...a: Parameters<typeof U>): UpgradeDef => ({ ...U(...a), skill: true });

const RANGED = ['mage', 'archer', 'necromancer'] as const;
/** Маг поджигает и бьёт молнией по-своему, у него для этого отдельные карточки */
const NOT_MAGE = ['swordsman', 'archer', 'necromancer'] as const;

export const fits = (u: UpgradeDef, cls: ClassId) => u.for === 'all' || u.for === cls || (Array.isArray(u.for) && u.for.includes(cls));

export const UPGRADES: UpgradeDef[] = [
  // Общие
  U('vigor', 'all', 'common', 5, 'heart', [{ stat: 'maxHp', pct: 0.18 }]),
  U('swiftness', 'all', 'common', 4, 'boot', [{ stat: 'speed', pct: 0.07 }]),
  U('keen', 'all', 'common', 5, 'eye', [{ stat: 'critChance', add: 0.07 }]),
  U('focus', 'all', 'common', 5, 'hourglass', [{ stat: 'cdr', add: 0.09 }]),
  U('might', 'all', 'common', 6, 'fist', [{ stat: 'damage', pct: 0.12 }]),
  U('haste', 'all', 'common', 5, 'wind', [{ stat: 'attackSpeed', pct: 0.1 }]),
  U('stoneskin', 'all', 'common', 4, 'shield', [{ stat: 'armor', add: 0.07 }]),
  U('renewal', 'all', 'common', 4, 'leaf', [{ stat: 'regen', add: 1.4 }]),
  U('brutality', 'all', 'rare', 3, 'eye', [{ stat: 'critMult', add: 0.45 }]),
  U('acrobat', 'all', 'rare', 2, 'boot', [{ stat: 'dodgeCdr', add: 0.22 }, { stat: 'speed', pct: 0.05 }]),
  U('medic', 'all', 'rare', 1, 'heart', [{ stat: 'reviveSpeed', add: 1 }, { stat: 'maxHp', pct: 0.12 }]),
  U('lastember', 'all', 'epic', 1, 'flame', [{ stat: 'cheatDeath', add: 1 }]),
  U('starfall', 'all', 'epic', 2, 'star', [{ stat: 'damage', pct: 0.25 }, { stat: 'cdr', add: 0.1 }]),

  // Навыки: эффекты выстрелов и ударов
  S('seeker', RANGED, 'common', 2, 'target', [{ stat: 'homing', add: 1 }]),
  S('ricochet', RANGED, 'rare', 3, 'bounce', [{ stat: 'ricochet', add: 1 }]),
  S('splinter', RANGED, 'epic', 2, 'split', [{ stat: 'splinter', add: 3 }]),
  S('ignition', NOT_MAGE, 'common', 3, 'flame', [{ stat: 'burn', add: 0.4 }]),
  S('stormcharge', NOT_MAGE, 'rare', 3, 'bolt', [{ stat: 'chain', add: 2 }]),
  S('frostedge', NOT_MAGE, 'rare', 3, 'snow', [{ stat: 'freezeChance', add: 0.1 }]),
  S('thunderer', 'all', 'rare', 3, 'thunder', [{ stat: 'thunder', add: 0.14 }]),
  S('firedeath', 'all', 'epic', 2, 'meteor', [{ stat: 'fireDeath', add: 0.9 }, { stat: 'burn', add: 0.2 }]),
  S('toxiccloud', 'all', 'common', 3, 'cloud', [{ stat: 'toxicCloud', add: 0.2 }]),

  // Навыки: действуют сами
  S('livingbolt', 'all', 'rare', 3, 'storm', [{ stat: 'autoBolt', add: 1 }]),
  S('spirits', 'all', 'rare', 3, 'soul', [{ stat: 'spirits', add: 1 }]),
  S('orbiters', 'all', 'rare', 3, 'orbit', [{ stat: 'orbiters', add: 2 }]),
  S('frostnova', 'all', 'rare', 3, 'nova', [{ stat: 'frostNova', add: 1 }]),
  S('firetrail', 'all', 'common', 3, 'flame', [{ stat: 'fireTrail', add: 1 }]),
  S('dashfire', 'all', 'common', 2, 'dodge', [{ stat: 'dashFire', add: 1 }]),

  // Мечник
  S('bladewave', 'swordsman', 'rare', 2, 'wave', [{ stat: 'bladeWave', add: 1 }]),
  U('wideblade', 'swordsman', 'common', 4, 'sword', [{ stat: 'area', pct: 0.18 }]),
  U('thorns', 'swordsman', 'common', 3, 'shield', [{ stat: 'thorns', add: 0.8 }]),
  U('twinstrike', 'swordsman', 'rare', 2, 'sword', [{ stat: 'extraStrike', add: 1 }]),
  U('bloodblade', 'swordsman', 'rare', 3, 'drop', [{ stat: 'lifesteal', add: 0.05 }]),
  U('executioner', 'swordsman', 'rare', 2, 'skull', [{ stat: 'execute', add: 0.6 }]),
  U('cyclone', 'swordsman', 'epic', 2, 'wind', [{ stat: 'whirlRepeat', add: 1 }]),
  U('titan', 'swordsman', 'epic', 1, 'fist', [{ stat: 'maxHp', pct: 0.3 }, { stat: 'damage', pct: 0.2 }, { stat: 'area', pct: 0.15 }]),

  // Маг
  U('wildfire', 'mage', 'common', 3, 'flame', [{ stat: 'burn', add: 0.35 }]),
  U('frosttouch', 'mage', 'common', 3, 'snow', [{ stat: 'freezeChance', add: 0.12 }]),
  U('expanse', 'mage', 'common', 4, 'star', [{ stat: 'area', pct: 0.17 }]),
  U('twinfire', 'mage', 'rare', 3, 'flame', [{ stat: 'extraProjectiles', add: 1 }]),
  U('chainlightning', 'mage', 'rare', 3, 'bolt', [{ stat: 'chain', add: 2 }]),
  U('shatter', 'mage', 'rare', 2, 'snow', [{ stat: 'shatter', add: 0.45 }]),
  U('meteorshower', 'mage', 'epic', 2, 'flame', [{ stat: 'meteorExtra', add: 2 }]),
  U('stormheart', 'mage', 'epic', 1, 'bolt', [{ stat: 'chain', add: 3 }, { stat: 'attackSpeed', pct: 0.15 }]),
  S('ballstorm', 'mage', 'epic', 2, 'orbit', [{ stat: 'ballLightning', add: 1 }]),

  // Лучник
  U('piercing', 'archer', 'common', 4, 'arrow', [{ stat: 'pierce', add: 1 }]),
  U('quickdraw', 'archer', 'common', 4, 'wind', [{ stat: 'attackSpeed', pct: 0.14 }]),
  U('venom', 'archer', 'common', 3, 'drop', [{ stat: 'poison', add: 0.4 }]),
  U('bigquiver', 'archer', 'common', 3, 'arrow', [{ stat: 'volleyArrows', add: 3 }]),
  U('multishot', 'archer', 'rare', 3, 'arrow', [{ stat: 'extraProjectiles', add: 1 }]),
  U('explosive', 'archer', 'rare', 2, 'flame', [{ stat: 'explosive', add: 0.45 }]),
  U('longshot', 'archer', 'rare', 2, 'eye', [{ stat: 'longshot', add: 0.4 }]),
  U('hurricane', 'archer', 'epic', 1, 'wind', [{ stat: 'extraProjectiles', add: 2 }, { stat: 'attackSpeed', pct: 0.2 }]),

  // Некромант
  U('bonearmy', 'necromancer', 'common', 4, 'skull', [{ stat: 'minionDamage', add: 0.3 }]),
  U('ironbones', 'necromancer', 'common', 3, 'shield', [{ stat: 'minionHp', add: 0.45 }]),
  U('widehex', 'necromancer', 'common', 2, 'eye', [{ stat: 'curseRadius', pct: 0.25 }]),
  U('legion', 'necromancer', 'rare', 3, 'skull', [{ stat: 'extraSkeletons', add: 1 }]),
  U('blight', 'necromancer', 'rare', 3, 'drop', [{ stat: 'curseDps', add: 0.55 }]),
  U('splitsoul', 'necromancer', 'rare', 2, 'star', [{ stat: 'extraProjectiles', add: 1 }]),
  U('siphon', 'necromancer', 'rare', 2, 'heart', [{ stat: 'lifesteal', add: 0.05 }]),
  U('corpseblast', 'necromancer', 'epic', 2, 'flame', [{ stat: 'corpseExplosion', add: 1 }]),
  U('boneking', 'necromancer', 'epic', 1, 'star', [{ stat: 'extraSkeletons', add: 2 }, { stat: 'minionDamage', add: 0.4 }, { stat: 'minionHp', add: 0.4 }]),
  S('soulhunt', 'necromancer', 'rare', 2, 'soul', [{ stat: 'soulMissile', add: 1 }]),
  S('burningbones', 'necromancer', 'common', 3, 'flame', [{ stat: 'minionBurn', add: 0.5 }]),
];

export const UPGRADE_BY_ID = new Map(UPGRADES.map((u) => [u.id, u]));
