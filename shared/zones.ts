import { angDiff, dist } from './util';
import type { Shape } from './protocol';

export interface ZoneShape { shape: Shape; x: number; z: number; r: number; w: number; ang: number; arc: number }

/** Касается ли тело радиуса pr опасной области. Угол 0 смотрит вдоль +Z. */
export function inZone(zn: ZoneShape, x: number, z: number, pr: number): boolean {
  const d = dist(x, z, zn.x, zn.z);
  switch (zn.shape) {
    case 'circle': return d < zn.r + pr;
    case 'safe': return d < zn.r;
    case 'cone': return d < zn.r + pr && (d < pr + 0.6 || Math.abs(angDiff(Math.atan2(x - zn.x, z - zn.z), zn.ang)) < zn.arc / 2 + pr / Math.max(d, 1));
    case 'line': {
      const sx = Math.sin(zn.ang), cz = Math.cos(zn.ang), rx = x - zn.x, rz = z - zn.z;
      const along = rx * sx + rz * cz, side = Math.abs(rx * cz - rz * sx);
      return along > -pr && along < zn.r + pr && side < zn.w + pr;
    }
    case 'field': return d < zn.r;
  }
}
