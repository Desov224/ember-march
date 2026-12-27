import type { AbilityDef, ClassDef, ClassId, Element } from '../../shared/config/classes';
import type { EnemyAttack, EnemyDef } from '../../shared/config/enemies';
import type { Encounter } from '../../shared/config/levels';
import type { Stats } from '../../shared/config/stats';
import type { InputCmd, MoveState } from '../../shared/movement';
import type { ZoneShape } from '../../shared/zones';

export interface Offer { id: number; options: string[]; deadline: number }

export interface Player {
  eid: number; pid: number; nick: string; cls: ClassId; def: ClassDef; stats: Stats;
  move: MoveState; ang: number;
  hp: number; level: number; xp: number;
  queue: InputCmd[]; last: InputCmd; ack: number; idleTicks: number; slack: number; slackAt: number;
  cd: { attack: number; q: number; e: number; r: number };
  downed: boolean; revive: number;
  present: boolean; leftAt: number;
  shieldUntil: number;
  upgrades: Map<string, number>;
  offer: Offer | null; pending: number;
  cheats: number;
  windUntil: number; windCrit: boolean;
  /** Боевой клич: до какого времени, прибавка к урону, поглощение */
  rage: { until: number; power: number; guard: number };
  /** Действие по завершении рывка-способности */
  leap: (() => void) | null;
  god: boolean;
  /** Таймеры навыков: сколько ждать или до какого времени закрыто */
  auto: { bolt: number; spirit: number; nova: number; trail: number; thunder: number; cloud: number; orbHit: Map<number, number> };
  st: { damage: number; kills: number; taken: number; healed: number; revives: number; downs: number };
}

export interface EncounterRt { def: Encounter; wave: number; alive: number; nextAt: number; awake: boolean; done: boolean }

export interface Unit {
  eid: number; type: number; def: EnemyDef;
  x: number; z: number; ang: number;
  hp: number; maxHp: number; dmg: number; speed: number; radius: number; xp: number;
  elite: boolean; owner: Player | null; enc: EncounterRt | null;
  awake: boolean; immune: boolean; dead: boolean;
  atk: EnemyAttack | null; wind: number; recover: number; cds: number[];
  tx: number; tz: number;
  charge: { t: number; vx: number; vz: number; hit: Set<number>; dmg: number } | null;
  kbx: number; kbz: number;
  slow: number; slowT: number; frozenT: number; stunT: number;
  burn: number; burnT: number; poison: number; poisonT: number; dotBy: Player | null; dotAcc: number;
  curseT: number; curseDps: number; curseBy: Player | null;
  born: number;
}

export interface Projectile {
  id: number; look: string; x: number; z: number; vx: number; vz: number; life: number; r: number;
  hostile: boolean; owner: Player | null; damage: number;
  el: Element; pierce: number; hit: Set<number>; splash: number; explosive: number; basic: boolean; crit: boolean; ox: number; oz: number;
  /** Навыки: сила доворота, поиск цели во все стороны, цель, отскоки, осколки, вид следа */
  homing: number; seekAll: boolean; target: number; turned: boolean; bounce: number; split: number; zapAt: number; zapped: Set<number>; style: number;
}

export interface Zone extends ZoneShape {
  id: number; look: string; hostile: boolean;
  age: number; delay: number; duration: number;
  /** Срабатывает один раз по окончании предупреждения */
  fire?: (z: Zone) => void;
  /** Срабатывает каждые every секунд в активной фазе */
  tick?: (z: Zone) => void;
  every: number; acc: number;
  spin: number;
  src: Unit | null;
}

export interface HitOpts {
  el: Element; basic?: boolean; crit?: boolean; kb?: number; freeze?: number; slow?: number; stun?: number;
  noProc?: boolean; fromX?: number; fromZ?: number; minion?: boolean;
}

export type AbilityHandler = (p: Player, a: AbilityDef) => boolean;
