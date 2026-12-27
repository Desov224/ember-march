import { GAME } from './config/game';
import type { LevelGeo } from './level';

export const BTN = { attack: 1, q: 2, e: 4, dodge: 8, r: 16 } as const;

export interface InputCmd { seq: number; mx: number; mz: number; ax: number; az: number; b: number }

export interface MoveState {
  x: number; z: number;
  /** Текущая скорость: разгон и торможение */
  vx: number; vz: number;
  /** Остаток рывка и его скорость */
  dashT: number; dashX: number; dashZ: number;
  dodgeCd: number;
}

/** Скорость тянется к нужной. Чем резче разворот, тем сильнее ускорение: герой не скользит. */
function steer(s: MoveState, tx: number, tz: number, speed: number, dt: number) {
  const dx = tx - s.vx, dz = tz - s.vz, d = Math.hypot(dx, dz);
  if (d < 1e-6) { s.vx = tx; s.vz = tz; return; }
  const want = Math.hypot(tx, tz), now = Math.hypot(s.vx, s.vz);
  let rate = speed / (want > 0 ? GAME.moveStartTime : GAME.moveStopTime);
  if (want > 0 && now > 0) rate *= 1.5 - (0.5 * (s.vx * tx + s.vz * tz)) / (want * now);
  const k = Math.min(1, (rate * dt) / d);
  s.vx += dx * k; s.vz += dz * k;
}

/** Прыжок к точке прицела. Общий код, чтобы клиент начинал его сразу, не дожидаясь сервера. */
export function startLeap(s: MoveState, ax: number, az: number, range: number, geo: LevelGeo) {
  const ang = Math.atan2(ax - s.x, az - s.z), sin = Math.sin(ang), cos = Math.cos(ang), reach = Math.min(range, Math.hypot(ax - s.x, az - s.z));
  let x = s.x + sin * reach, z = s.z + cos * reach;
  if (geo.dist(x, z) > 0) [x, z] = geo.collide(x, z, 0.3);
  const d = Math.max(0.5, Math.hypot(x - s.x, z - s.z)), t = 0.18 + d * 0.022;
  s.dashT = t; s.dashX = (sin * d) / t; s.dashZ = (cos * d) / t;
}

/**
 * Один шаг движения персонажа. Сервер считает по нему настоящую позицию,
 * клиент тем же кодом предсказывает её, поэтому управление не ждёт сеть.
 */
export function stepMove(s: MoveState, inp: InputCmd, speed: number, dodgeCooldown: number, canAct: boolean, geo: LevelGeo, dt: number): boolean {
  let dodged = false;
  s.dodgeCd = Math.max(0, s.dodgeCd - dt);
  let mx = inp.mx, mz = inp.mz;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  if (canAct && inp.b & BTN.dodge && s.dodgeCd <= 0 && s.dashT <= 0) {
    let dx = mx, dz = mz;
    if (l < 0.1) { dx = inp.ax - s.x; dz = inp.az - s.z; }
    const d = Math.hypot(dx, dz) || 1;
    s.dashX = (dx / d) * GAME.dashSpeed; s.dashZ = (dz / d) * GAME.dashSpeed;
    s.dashT = GAME.dashTime; s.dodgeCd = dodgeCooldown;
    dodged = true;
  }
  const ox = s.x, oz = s.z;
  if (s.dashT > 0) {
    const t = Math.min(dt, s.dashT);
    s.x += s.dashX * t; s.z += s.dashZ * t;
    s.dashT -= t;
    if (s.dashT < 1e-6) s.dashT = 0;
    // Из рывка выходим в бег без остановки
    const d = Math.hypot(s.dashX, s.dashZ) || 1, v = canAct ? speed * (l > 0.1 ? 1 : 0.4) : 0;
    s.vx = (s.dashX / d) * v; s.vz = (s.dashZ / d) * v;
  } else if (canAct) {
    const v = speed * (inp.b & BTN.attack ? GAME.attackMoveMul : 1);
    steer(s, mx * v, mz * v, speed, dt);
    s.x += s.vx * dt; s.z += s.vz * dt;
  } else s.vx = s.vz = 0;
  const [cx, cz] = geo.collide(s.x, s.z, GAME.playerRadius);
  if (s.dashT <= 0 && Math.abs(cx - s.x) + Math.abs(cz - s.z) > 1e-6) {
    // Упёрлись: скорость остаётся только вдоль стены
    const vx = (cx - ox) / dt, vz = (cz - oz) / dt, k = Math.min(1, Math.hypot(s.vx, s.vz) / (Math.hypot(vx, vz) || 1));
    s.vx = vx * k; s.vz = vz * k;
  }
  s.x = cx; s.z = cz;
  return dodged;
}
