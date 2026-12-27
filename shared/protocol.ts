import type { ClassId } from './config/classes';

/** Протокол: JSON поверх WebSocket. Клиент присылает только намерения, сервер присылает результат. */

/** Растёт, когда старая страница несовместима с новым сервером: игрок увидит просьбу обновить её */
export const PROTOCOL = 4;

export type RoomPhase = 'lobby' | 'playing' | 'result';

export interface LobbyPlayer { pid: number; nick: string; cls: ClassId; ready: boolean; online: boolean; inRun: boolean }

export interface PlayerResult {
  pid: number; nick: string; cls: ClassId; level: number;
  damage: number; kills: number; taken: number; healed: number; revives: number; downs: number;
  upgrades: Record<string, number>;
}

export type ClientMsg =
  | { t: 'create'; v: number; nick: string; cls: ClassId }
  | { t: 'join'; v: number; code: string; nick: string; cls: ClassId; token?: string }
  | { t: 'cls'; cls: ClassId }
  | { t: 'ready'; v: boolean }
  | { t: 'start' }
  | { t: 'kick'; pid: number }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'i'; s: number; m: [number, number]; a: [number, number]; b: number }
  | { t: 'pick'; id: number; i: number }
  | { t: 'ping'; c: number }
  | { t: 'dev'; cmd: string; n?: number };

export type ErrorCode = 'no_room' | 'full' | 'kicked' | 'bad_nick' | 'server_full' | 'outdated';

export type ServerMsg =
  | { t: 'welcome'; code: string; pid: number; token: string }
  | { t: 'lobby'; code: string; phase: RoomPhase; host: number; max: number; players: LobbyPlayer[] }
  | { t: 'level'; index: number; total: number; seed: number; players: { eid: number; pid: number; nick: string; cls: ClassId }[]; time: number }
  | { t: 'offer'; id: number; options: string[]; time: number; queued: number }
  | { t: 'offerEnd'; id: number; picked: string }
  | { t: 'upgrades'; pid: number; list: Record<string, number> }
  | { t: 'result'; win: boolean; time: number; levelIndex: number; players: PlayerResult[] }
  | { t: 'err'; code: ErrorCode }
  | { t: 'pong'; c: number }
  | Snapshot;

export const PF = { downed: 1, dash: 2, shielded: 4, choosing: 8, absent: 16, lowguard: 32, rage: 64 } as const;
export const UF = { elite: 1, frozen: 2, burning: 4, cursed: 8, minion: 16, stunned: 32, dormant: 64, immune: 128, winding: 256, poisoned: 512 } as const;

export const SHAPES = ['circle', 'cone', 'line', 'field', 'safe'] as const;
export type Shape = (typeof SHAPES)[number];

/** eid, x, z, угол, hp, maxHp, флаги, уровень, прогресс подъёма, число огненных спутников */
export type PlayerRow = [number, number, number, number, number, number, number, number, number, number];
/** eid, индекс типа, x, z, угол, доля hp, флаги */
export type UnitRow = [number, number, number, number, number, number, number];
/** id, вид, форма, x, z, радиус или длина, ширина, угол, дуга, возраст, задержка, длительность, враждебная */
export type ZoneRow = [number, string, number, number, number, number, number, number, number, number, number, number, 0 | 1];

export type LevelState = 'fight' | 'portal' | 'done';

/**
 * События кадра:
 * p: снаряд появился [id, вид, x, z, vx, vz, жизнь, враждебный, владелец, биты вида следа]
 * h: снаряд повернул [id, x, z, vx, vz, жизнь]
 * x: снаряд исчез [id, x, z, попал]
 * d: урон или лечение [eid, значение, тип, крит]
 * a: анимация [eid, имя, угол]
 * f: эффект [имя, x, z, радиус, угол, доп.]
 * c: цепная молния [x1, z1, x2, z2, ...]
 * k: смерть [eid, x, z]
 * m: сообщение [ключ, параметр]
 */
export type GameEvent =
  | ['p', number, string, number, number, number, number, number, 0 | 1, number, number]
  | ['h', number, number, number, number, number, number]
  | ['x', number, number, number, 0 | 1]
  | ['d', number, number, string, 0 | 1]
  | ['a', number, string, number]
  | ['f', string, number, number, number, number, number]
  | ['c', number[]]
  | ['k', number, number, number]
  | ['m', string, string];

export interface MeState {
  ack: number;
  x: number; z: number; vx: number; vz: number;
  dt: number; dx: number; dz: number;
  dcd: number;
  /** Скорость и полный кулдаун уклонения: нужны предсказанию */
  sp: number; dmax: number;
  /** Кулдауны: [атака, Q, E, R] остаток и максимум */
  cd: [number, number, number, number]; cm: [number, number, number, number];
  xp: number; xpn: number;
  mn: number; mm: number;
}

export interface Snapshot {
  t: 's';
  T: number;
  P: PlayerRow[];
  U: UnitRow[];
  Z: ZoneRow[];
  O: [number, number, number][];
  L: { s: LevelState; left: number; total: number; portal: number; boss: number; run: number };
  E: GameEvent[];
  me?: MeState;
}
