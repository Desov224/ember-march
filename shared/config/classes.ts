import type { Stats } from './stats';

export type Element = 'phys' | 'fire' | 'ice' | 'lightning' | 'dark' | 'poison';

/** Тип способности определяет обработчик в server/sim/abilities.ts. */
export type AbilityKind =
  | 'arc' // удар дугой перед собой
  | 'spin' // круговой удар
  | 'leap' // рывок к точке и удар по площади
  | 'projectile' // снаряд или веер снарядов
  | 'ground' // удар по точке с задержкой
  | 'rain' // область, наносящая урон со временем
  | 'summon'
  | 'curse'
  | 'cry' // клич: отбрасывает врагов, усиливает отряд
  | 'storm' // область, где молнии сами выбирают врагов
  | 'lance' // один мощный снаряд насквозь
  | 'drain'; // урон вокруг, лечение за каждого задетого

export interface AbilityDef {
  id: string;
  kind: AbilityKind;
  element: Element;
  cooldown: number;
  /** Множитель от урона персонажа */
  damage: number;
  range?: number;
  radius?: number;
  /** Угол дуги или веера в градусах */
  arc?: number;
  speed?: number;
  count?: number;
  delay?: number;
  duration?: number;
  tick?: number;
  stun?: number;
  freeze?: number;
  slow?: number;
  /** Клич: прибавка к урону отряда и доля поглощённого урона */
  power?: number;
  guard?: number;
  /** Лечение отряда за каждого задетого врага, доля здоровья */
  heal?: number;
  /** Радиус взрыва снаряда */
  splash?: number;
  /** Имя внешнего вида снаряда или эффекта на клиенте */
  look: string;
}

export type PassiveId = 'unbroken' | 'ignite' | 'windstep' | 'soulharvest';

export interface ClassDef {
  id: string;
  color: string;
  base: Partial<Stats>;
  /** Прибавка к характеристикам за каждый уровень героя */
  growth: Partial<Stats>;
  attack: AbilityDef;
  q: AbilityDef;
  e: AbilityDef;
  r: AbilityDef;
  passive: { id: PassiveId; a: number; b: number };
  minion?: string;
  maxMinions?: number;
}

export const CLASSES = {
  swordsman: {
    id: 'swordsman',
    color: '#ff8a4c',
    base: { maxHp: 180, damage: 20, speed: 6.3, armor: 0.17, critChance: 0.06 },
    growth: { maxHp: 12, damage: 1.1, armor: 0.008, regen: 0.12, speed: 0.03 },
    attack: { id: 'sweep', kind: 'arc', element: 'phys', cooldown: 0.48, damage: 1, range: 3.1, arc: 120, look: 'slash' },
    q: { id: 'whirl', kind: 'spin', element: 'phys', cooldown: 4.5, damage: 2.3, radius: 4, look: 'whirl' },
    e: { id: 'comet', kind: 'leap', element: 'phys', cooldown: 8, damage: 2.4, range: 8, radius: 3.4, stun: 1.4, look: 'slam' },
    r: { id: 'warcry', kind: 'cry', element: 'phys', cooldown: 14, damage: 1.2, radius: 6, duration: 5, slow: 0.4, power: 0.25, guard: 0.3, look: 'warcry' },
    // Ниже доли a здоровья получает на b меньше урона
    passive: { id: 'unbroken', a: 0.45, b: 0.35 },
  },
  mage: {
    id: 'mage',
    color: '#5cc8ff',
    base: { maxHp: 95, damage: 21, speed: 5.9, critChance: 0.08 },
    growth: { maxHp: 5, damage: 1.4, cdr: 0.01, area: 0.012, speed: 0.03 },
    attack: { id: 'firebolt', kind: 'projectile', element: 'fire', cooldown: 0.6, damage: 1, range: 17, speed: 19, count: 1, arc: 12, splash: 1.5, look: 'firebolt' },
    q: { id: 'frostbloom', kind: 'ground', element: 'ice', cooldown: 6.5, damage: 1.5, range: 13, radius: 4.2, delay: 0.25, freeze: 2, look: 'frost' },
    e: { id: 'meteor', kind: 'ground', element: 'fire', cooldown: 9, damage: 4.2, range: 15, radius: 4, delay: 0.8, look: 'meteor' },
    r: { id: 'tempest', kind: 'storm', element: 'lightning', cooldown: 13, damage: 0.6, range: 15, radius: 5, duration: 4, tick: 0.3, splash: 1.6, look: 'tempest' },
    // Огонь поджигает: доля урона a за b секунд
    passive: { id: 'ignite', a: 0.4, b: 3 },
  },
  archer: {
    id: 'archer',
    color: '#9be564',
    base: { maxHp: 110, damage: 17, speed: 6.8, critChance: 0.14, critMult: 1.9, dodgeCdr: 0.25 },
    growth: { maxHp: 5, damage: 0.9, attackSpeed: 0.015, critChance: 0.008, speed: 0.05 },
    attack: { id: 'shot', kind: 'projectile', element: 'phys', cooldown: 0.44, damage: 1, range: 20, speed: 30, count: 1, arc: 12, look: 'arrow' },
    q: { id: 'volley', kind: 'projectile', element: 'phys', cooldown: 5, damage: 1.05, range: 16, speed: 27, count: 7, arc: 50, look: 'arrow' },
    e: { id: 'rain', kind: 'rain', element: 'phys', cooldown: 9, damage: 0.62, range: 17, radius: 4.4, duration: 3, tick: 0.35, slow: 0.35, look: 'arrows' },
    r: { id: 'stormarrow', kind: 'lance', element: 'phys', cooldown: 11, damage: 4.5, range: 24, speed: 34, look: 'stormarrow' },
    // После уклонения: скорость +a на b секунд, следующий выстрел критический
    passive: { id: 'windstep', a: 0.3, b: 2 },
  },
  necromancer: {
    id: 'necromancer',
    color: '#c78bff',
    base: { maxHp: 115, damage: 16, speed: 5.9, critChance: 0.05 },
    growth: { maxHp: 6, damage: 0.8, cdr: 0.008, minionDamage: 0.03, speed: 0.03 },
    attack: { id: 'soulbolt', kind: 'projectile', element: 'dark', cooldown: 0.56, damage: 1, range: 16, speed: 18, count: 1, arc: 14, look: 'soulbolt' },
    q: { id: 'raise', kind: 'summon', element: 'dark', cooldown: 6, damage: 0.65, count: 2, look: 'raise' },
    e: { id: 'hex', kind: 'curse', element: 'dark', cooldown: 8, damage: 1.2, range: 15, radius: 4.6, duration: 6, slow: 0.3, look: 'hex' },
    r: { id: 'harvest', kind: 'drain', element: 'dark', cooldown: 12, damage: 1.6, radius: 6.5, slow: 0.4, heal: 0.04, look: 'harvest' },
    // Гибель врага рядом лечит на долю a и сокращает кулдауны на b секунд
    passive: { id: 'soulharvest', a: 0.03, b: 0.35 },
    minion: 'skeleton',
    maxMinions: 3,
  },
} satisfies Record<string, ClassDef>;

export type ClassId = keyof typeof CLASSES;
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
export const classDef = (id: ClassId): ClassDef => CLASSES[id];
/** Насколько проклятие увеличивает получаемый врагом урон */
export const CURSE_AMP = 0.3;
