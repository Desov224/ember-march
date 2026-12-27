import type { EnemyId } from './enemies';

/** Тип атаки определяет обработчик в server/sim/boss.ts. */
export type BossAttackKind = 'slam' | 'cleave' | 'meteors' | 'ring' | 'charge' | 'beams' | 'summon' | 'cataclysm' | 'roots' | 'pools' | 'blink';

export interface BossAttack {
  kind: BossAttackKind;
  weight: number;
  cooldown: number;
  /** Время предупреждения перед ударом */
  windup: number;
  damage: number;
  radius?: number;
  count?: number;
  duration?: number;
  arc?: number;
  speed?: number;
  /** Пауза после атаки: окно для урона */
  recover: number;
}

export interface BossPhase {
  /** Фаза начинается, когда доля здоровья опускается до этого значения */
  at: number;
  speed: number;
  /** Обелиски, питающие щит: пока целы, босс неуязвим */
  obelisks: number;
  attacks: BossAttack[];
}

/** Чем босс бьёт: имена снарядов и эффектов на клиенте */
export interface BossLook { fall: string; hit: string; cone: string; orb: string; beam: string }

export interface BossDef {
  look: BossLook;
  shieldBreakStun: number;
  shieldMeteorEvery: number;
  addUnit: EnemyId;
  phases: BossPhase[];
}

const slam: BossAttack = { kind: 'slam', weight: 3, cooldown: 4, windup: 1, damage: 30, radius: 6, recover: 0.7 };
const cleave: BossAttack = { kind: 'cleave', weight: 4, cooldown: 3, windup: 0.85, damage: 24, radius: 9.5, arc: 100, recover: 0.6 };
const meteors: BossAttack = { kind: 'meteors', weight: 3, cooldown: 6, windup: 1.25, damage: 22, radius: 2.7, count: 2, recover: 0.8 };
const ring: BossAttack = { kind: 'ring', weight: 2, cooldown: 7, windup: 0.8, damage: 14, count: 18, speed: 8.5, recover: 0.8 };
const charge: BossAttack = { kind: 'charge', weight: 2, cooldown: 8, windup: 1, damage: 30, radius: 2.4, speed: 24, recover: 1 };

export const BOSSES: Partial<Record<EnemyId, BossDef>> = {
  // Уровень 5: учит читать красные зоны и разбивать обелиски. Две фазы.
  rootlord: {
    look: { fall: 'bossspore', hit: 'spore', cone: 'rootcone', orb: 'thorn', beam: 'beam' },
    shieldBreakStun: 4.5, shieldMeteorEvery: 3.4, addUnit: 'mossling',
    phases: [
      { at: 1, speed: 1, obelisks: 0, attacks: [
        { ...slam, windup: 1.1, damage: 22 }, { ...cleave, windup: 1, damage: 18, radius: 8.5 }, { ...ring, count: 12, speed: 7, damage: 9 },
        { kind: 'roots', weight: 4, cooldown: 5, windup: 1.15, damage: 19, count: 3, radius: 1.2, recover: 0.8 },
      ] },
      { at: 0.5, speed: 1.15, obelisks: 2, attacks: [
        { ...slam, damage: 22 }, { ...cleave, damage: 18, radius: 9 }, { ...ring, count: 18, speed: 7.5, damage: 9 },
        { kind: 'roots', weight: 4, cooldown: 5, windup: 1, damage: 19, count: 5, radius: 1.2, recover: 0.8 },
        { kind: 'pools', weight: 3, cooldown: 9, windup: 1.1, damage: 7, count: 2, radius: 2.8, duration: 5, recover: 0.7 },
        { kind: 'summon', weight: 2, cooldown: 14, windup: 0.8, damage: 0, count: 3, recover: 0.5 },
      ] },
    ],
  },
  // Уровень 10: не подпускает к себе, перемещается, давит лучами. Три фазы.
  lich: {
    look: { fall: 'bosssoul', hit: 'darkblast', cone: 'darkcone', orb: 'shadow', beam: 'darkbeam' },
    shieldBreakStun: 4, shieldMeteorEvery: 3, addUnit: 'shade',
    phases: [
      { at: 1, speed: 1, obelisks: 0, attacks: [
        { ...cleave, damage: 21, radius: 9 }, { ...meteors, damage: 19 }, { ...ring, count: 16, damage: 11 },
        { kind: 'blink', weight: 3, cooldown: 8, windup: 1, damage: 24, radius: 5.5, recover: 0.9 },
      ] },
      { at: 0.66, speed: 1.1, obelisks: 3, attacks: [
        { ...cleave, damage: 21 }, { ...meteors, damage: 19, count: 3 }, { ...ring, count: 20, damage: 11 },
        { kind: 'blink', weight: 4, cooldown: 7, windup: 0.95, damage: 24, radius: 6, recover: 0.8 },
        { kind: 'pools', weight: 2, cooldown: 10, windup: 1.1, damage: 8, count: 2, radius: 2.8, duration: 5, recover: 0.7 },
        { kind: 'summon', weight: 2, cooldown: 15, windup: 0.8, damage: 0, count: 2, recover: 0.5 },
      ] },
      { at: 0.33, speed: 1.2, obelisks: 3, attacks: [
        { ...cleave, damage: 21 }, { ...meteors, damage: 19, count: 3 }, { ...ring, count: 24, damage: 11 },
        { kind: 'blink', weight: 4, cooldown: 6, windup: 0.9, damage: 24, radius: 6, recover: 0.7 },
        { kind: 'beams', weight: 4, cooldown: 14, windup: 1.4, damage: 11, count: 3, duration: 6, radius: 0.9, speed: 0.45, recover: 0.8 },
        { kind: 'summon', weight: 1, cooldown: 17, windup: 0.8, damage: 0, count: 3, recover: 0.5 },
      ] },
    ],
  },
  // Уровень 15: финал
  colossus: {
    look: { fall: 'bossmeteor', hit: 'meteor', cone: 'firecone', orb: 'ember', beam: 'beam' },
    shieldBreakStun: 4,
    shieldMeteorEvery: 3,
    addUnit: 'emberling',
    phases: [
      { at: 1, speed: 1, obelisks: 0, attacks: [slam, cleave, meteors, ring] },
      { at: 0.66, speed: 1.12, obelisks: 3, attacks: [
        slam, cleave, { ...meteors, count: 3 }, charge,
        { kind: 'beams', weight: 3, cooldown: 14, windup: 1.4, damage: 13, count: 2, duration: 7, radius: 0.9, speed: 0.5, recover: 0.8 },
        { kind: 'summon', weight: 2, cooldown: 16, windup: 0.8, damage: 0, count: 3, recover: 0.5 },
      ] },
      { at: 0.33, speed: 1.25, obelisks: 4, attacks: [
        { ...slam, windup: 0.85 }, { ...cleave, windup: 0.75 }, { ...meteors, count: 4 }, { ...ring, count: 26 }, charge,
        { kind: 'beams', weight: 2, cooldown: 15, windup: 1.3, damage: 14, count: 3, duration: 7, radius: 0.9, speed: 0.55, recover: 0.8 },
        { kind: 'summon', weight: 1, cooldown: 18, windup: 0.8, damage: 0, count: 4, recover: 0.5 },
        // Горит вся арена, кроме светлых кругов
        { kind: 'cataclysm', weight: 6, cooldown: 20, windup: 3.8, damage: 75, count: 2, radius: 3.6, recover: 1.5 },
      ] },
    ],
  },
};
