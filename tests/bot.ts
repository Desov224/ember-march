import { CLASSES, type ClassId } from '../shared/config/classes';
import { ENEMY_IDS, enemyDef } from '../shared/config/enemies';
import { buildLevel, type LevelGeo } from '../shared/level';
import { BTN, type InputCmd } from '../shared/movement';
import { NavGrid } from '../shared/nav';
import { PF, SHAPES, UF, type Snapshot } from '../shared/protocol';
import { dist } from '../shared/util';
import { inZone } from '../shared/zones';

/** Тестовый игрок. Видит только то, что сервер присылает клиенту, и отвечает обычными командами. */
export class Bot {
  geo!: LevelGeo;
  nav!: NavGrid;
  private seq = 0;
  private strafe = 1;

  constructor(readonly cls: ClassId, public eid = 0, private readonly rnd: () => number = Math.random) {}

  setLevel(index: number, seed: number) { this.geo = buildLevel(index, seed); this.nav = new NavGrid(this.geo); }

  think(s: Snapshot): InputCmd {
    const cmd: InputCmd = { seq: ++this.seq, mx: 0, mz: 0, ax: 0, az: 0, b: 0 };
    const me = s.P.find((p) => p[0] === this.eid);
    if (!me || me[6] & PF.downed) return cmd;
    const [, x, z] = me;
    if (this.rnd() < 0.01) this.strafe *= -1;
    const go = (tx: number, tz: number) => {
      let dx = tx - x, dz = tz - z;
      if (!this.nav.clear(x, z, tx, tz)) { const d = this.nav.steer(this.nav.field(tx, tz), x, z); if (d) [dx, dz] = d; }
      const l = Math.hypot(dx, dz) || 1; cmd.mx = dx / l; cmd.mz = dz / l;
    };

    const foes = s.U.filter((u) => !(u[6] & UF.minion)).map((u) => ({ u, d: dist(x, z, u[2], u[3]) - enemyDef(ENEMY_IDS[u[1]]).radius })).sort((a, b) => a.d - b.d);
    const target = foes.find((f) => !(f.u[6] & UF.immune)) ?? foes[0];
    const down = s.P.find((p) => p[6] & PF.downed && !(p[6] & PF.absent));
    const hurt = me[4] < me[5] * 0.45, orb = hurt ? s.O.map((o) => ({ o, d: dist(x, z, o[1], o[2]) })).sort((a, b) => a.d - b.d)[0] : undefined;
    const c = CLASSES[this.cls], range = this.cls === 'swordsman' ? 2.2 : 9;

    if (target) {
      const [, , tx, tz] = target.u;
      cmd.ax = tx; cmd.az = tz;
      const see = this.nav.clear(x, z, tx, tz);
      if (target.d < c.attack.range! - 0.4 && see) cmd.b |= BTN.attack;
      if (target.d < 9 && see) cmd.b |= this.cls === 'swordsman' && target.d > 3 ? BTN.e : BTN.q | BTN.e;
      if (target.d < (this.cls === 'swordsman' || this.cls === 'necromancer' ? 5 : 11) && see) cmd.b |= BTN.r;
      if (target.d > range || !see) go(tx, tz);
      else if (this.cls !== 'swordsman' && target.d < 5) go(x * 2 - tx, z * 2 - tz);
      else { cmd.mx = (-(tz - z) / Math.max(0.5, target.d + 1)) * this.strafe * 0.8; cmd.mz = ((tx - x) / Math.max(0.5, target.d + 1)) * this.strafe * 0.8; }
    } else if (s.L.s === 'portal') go(...this.geo.def.portal);
    if (orb && orb.d < 14) go(orb.o[1], orb.o[2]);
    if (down && (!target || target.d > 3 || this.eid % 2)) go(down[1], down[2]);

    // Уклонение от предупреждений
    const safe = s.Z.filter((q) => SHAPES[q[2]] === 'safe').sort((a, b) => dist(x, z, a[3], a[4]) - dist(x, z, b[3], b[4]))[0];
    for (const q of s.Z) {
      if (!q[12]) continue;
      const zn = { shape: SHAPES[q[2]], x: q[3], z: q[4], r: q[5], w: q[6], ang: q[7], arc: q[8] };
      if (zn.shape === 'field') { if (safe && dist(x, z, safe[3], safe[4]) > safe[5] * 0.5) { go(safe[3], safe[4]); if (q[10] - q[9] < 1) cmd.b |= BTN.dodge; } break; }
      if (!inZone(zn, x, z, 0.8)) continue;
      const away = zn.shape === 'line' ? Math.sign((x - zn.x) * Math.cos(zn.ang) - (z - zn.z) * Math.sin(zn.ang)) || 1 : 0;
      if (away) { cmd.mx = Math.cos(zn.ang) * away; cmd.mz = -Math.sin(zn.ang) * away; }
      else { const d = dist(x, z, zn.x, zn.z) || 1; cmd.mx = (x - zn.x) / d; cmd.mz = (z - zn.z) / d; if (d < 0.05) cmd.mx = 1; }
      if (q[10] - q[9] < 0.35) cmd.b |= BTN.dodge;
      break;
    }
    return cmd;
  }
}
