export type AttackKind =
  | 'strike' // удар вблизи с замахом
  | 'shot' // снаряд
  | 'slam' // удар по кругу перед собой
  | 'mortar' // метка под игроком
  | 'charge'; // рывок по линии

export interface EnemyAttack {
  kind: AttackKind;
  range: number;
  /** Время замаха: столько есть у игрока, чтобы уклониться */
  windup: number;
  cooldown: number;
  damage: number;
  radius?: number;
  speed?: number;
  count?: number;
  arc?: number;
  look?: string;
}

export interface EnemyDef {
  id: string;
  hp: number;
  speed: number;
  radius: number;
  /** Высота модели, нужна для полос здоровья */
  height: number;
  xp: number;
  attacks: EnemyAttack[];
  /** Стрелки держат эту дистанцию */
  keepRange?: number;
  aggro: number;
  /** 0..1: сопротивление отбрасыванию, заморозке и замедлению */
  resist?: number;
  immobile?: boolean;
  boss?: boolean;
}

export const ENEMIES = {
  // Уровень 1
  mossling: { id: 'mossling', hp: 34, speed: 3.6, radius: 0.55, height: 1.3, xp: 6, aggro: 12,
    attacks: [{ kind: 'strike', range: 1.7, windup: 0.5, cooldown: 1.3, damage: 7 }] },
  thornling: { id: 'thornling', hp: 28, speed: 3, radius: 0.5, height: 1.5, xp: 8, aggro: 14, keepRange: 8,
    attacks: [{ kind: 'shot', range: 11, windup: 0.6, cooldown: 2.4, damage: 7, speed: 9, look: 'thorn' }] },
  // Уровень 2
  foghound: { id: 'foghound', hp: 40, speed: 7, radius: 0.6, height: 1.2, xp: 8, aggro: 15,
    attacks: [{ kind: 'strike', range: 1.8, windup: 0.35, cooldown: 1.1, damage: 8 }] },
  ghoul: { id: 'ghoul', hp: 72, speed: 4.2, radius: 0.55, height: 1.9, xp: 9, aggro: 13,
    attacks: [{ kind: 'strike', range: 1.9, windup: 0.5, cooldown: 1.3, damage: 11 }] },
  marauder: { id: 'marauder', hp: 48, speed: 4, radius: 0.5, height: 1.9, xp: 10, aggro: 16, keepRange: 10,
    attacks: [{ kind: 'shot', range: 14, windup: 0.55, cooldown: 2, damage: 10, speed: 14, look: 'bolt' }] },
  // Уровень 3
  shade: { id: 'shade', hp: 78, speed: 6.4, radius: 0.5, height: 1.9, xp: 12, aggro: 15,
    attacks: [{ kind: 'strike', range: 1.9, windup: 0.4, cooldown: 1.1, damage: 13 }] },
  sentinel: { id: 'sentinel', hp: 260, speed: 2.9, radius: 0.95, height: 2.8, xp: 26, aggro: 13, resist: 0.6,
    attacks: [
      { kind: 'slam', range: 4.2, windup: 1, cooldown: 3, damage: 24, radius: 3.2 },
      { kind: 'strike', range: 2.4, windup: 0.6, cooldown: 1.6, damage: 15 },
    ] },
  adept: { id: 'adept', hp: 84, speed: 3.6, radius: 0.5, height: 2, xp: 15, aggro: 17, keepRange: 11,
    attacks: [
      { kind: 'mortar', range: 14, windup: 1.15, cooldown: 3.6, damage: 18, radius: 2.5 },
      { kind: 'shot', range: 14, windup: 0.5, cooldown: 1.9, damage: 10, speed: 11, look: 'shadow' },
    ] },
  // Уровень 4
  skitter: { id: 'skitter', hp: 46, speed: 6.6, radius: 0.5, height: 0.9, xp: 6, aggro: 30,
    attacks: [{ kind: 'strike', range: 1.6, windup: 0.35, cooldown: 1, damage: 9 }] },
  jailer: { id: 'jailer', hp: 330, speed: 3.4, radius: 0.95, height: 2.7, xp: 30, aggro: 30, resist: 0.55,
    attacks: [
      { kind: 'charge', range: 11, windup: 0.9, cooldown: 6, damage: 24, radius: 1.3, speed: 20 },
      { kind: 'strike', range: 2.6, windup: 0.6, cooldown: 1.6, damage: 18 },
    ] },
  cultist: { id: 'cultist', hp: 110, speed: 3.7, radius: 0.5, height: 2, xp: 16, aggro: 30, keepRange: 11,
    attacks: [
      { kind: 'shot', range: 14, windup: 0.6, cooldown: 2.6, damage: 11, speed: 11, count: 3, arc: 34, look: 'shadow' },
      { kind: 'mortar', range: 14, windup: 1.1, cooldown: 5, damage: 20, radius: 2.7 },
    ] },
  // Уровень 5
  emberling: { id: 'emberling', hp: 60, speed: 5.4, radius: 0.5, height: 1.2, xp: 5, aggro: 60,
    attacks: [{ kind: 'strike', range: 1.7, windup: 0.4, cooldown: 1.2, damage: 11 }] },
  obelisk: { id: 'obelisk', hp: 230, speed: 0, radius: 1, height: 3.2, xp: 0, aggro: 0, immobile: true, resist: 1, attacks: [] },
  // Боссы 5-го и 10-го уровней
  rootlord: { id: 'rootlord', hp: 2600, speed: 3.1, radius: 1.8, height: 5.4, xp: 0, aggro: 100, resist: 1, boss: true, attacks: [] },
  lich: { id: 'lich', hp: 3600, speed: 3.3, radius: 1.5, height: 5.2, xp: 0, aggro: 100, resist: 1, boss: true, attacks: [] },
  // Босс 15-го уровня
  colossus: { id: 'colossus', hp: 5200, speed: 3.6, radius: 2, height: 5.6, xp: 0, aggro: 100, resist: 1, boss: true, attacks: [] },
  // Союзники игроков
  skeleton: { id: 'skeleton', hp: 70, speed: 6.4, radius: 0.45, height: 1.7, xp: 0, aggro: 12,
    attacks: [{ kind: 'strike', range: 1.8, windup: 0.25, cooldown: 0.9, damage: 1 }] },
} satisfies Record<string, EnemyDef>;

export type EnemyId = keyof typeof ENEMIES;
export const ENEMY_IDS = Object.keys(ENEMIES) as EnemyId[];
export const enemyDef = (id: EnemyId): EnemyDef => ENEMIES[id];

export const ELITE = { hp: 2.6, damage: 1.35, scale: 1.3, xp: 3, speed: 1.08 } as const;
