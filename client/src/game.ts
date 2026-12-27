import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { classDef } from '../../shared/config/classes';
import { ENEMY_IDS, enemyDef } from '../../shared/config/enemies';
import { GAME } from '../../shared/config/game';
import type { LevelDef } from '../../shared/config/levels';
import { buildLevel, LevelGeo } from '../../shared/level';
import { BTN, startLeap, stepMove, type InputCmd, type MoveState } from '../../shared/movement';
import { PF, UF, type GameEvent, type LobbyPlayer, type MeState, type PlayerRow, type ServerMsg, type Snapshot, type UnitRow } from '../../shared/protocol';
import { clamp, lerp, angDiff } from '../../shared/util';
import { sound } from './audio';
import { t } from './i18n';
import { HeroActor, UnitActor } from './render/actors';
import { propGeo } from './render/assets';
import { Fx } from './render/fx';
import { LevelView } from './render/levelView';
import { shared, sharedMaterial } from './render/materials';
import { Overlay } from './render/overlay';
import { Telegraphs } from './render/telegraphs';
import type { Quality } from './settings';
import { battleCursor } from './ui/cursor';
import { byFinger, touch, type Drag } from './touch';
import type { Hud, RosterEntry } from './ui/hud';

const STEP = 1 / GAME.tickRate;
/** Чужие персонажи рисуются с небольшой задержкой. Она сама подстраивается под разброс прихода пакетов. */
const DELAY = { min: 0.09, max: 0.26, extrapolate: 0.08 };
/** Камера. zoom отодвигает её вдоль луча взгляда, угол обзора не меняется. */
const CAM = { dir: [12.2, 18.1, 12.2], zoom: 1.18, boss: 1.22, follow: 0.13, lead: 1.7, leadTime: 0.32 } as const;
/** На маленьком экране камера ближе, чтобы герои и красные зоны были крупнее */
const camZoom = () => (touch.on ? 0.98 : CAM.zoom);
const CAM_LEN = Math.hypot(...CAM.dir);
const CAMP: LevelDef = { id: 'camp', theme: 'camp', areas: [{ t: 'path', a: [0, 0], b: [0, 0], r: 5.5 }], spawn: [0, 0], portal: [50, 50], props: [], scatter: [], encounters: [], enemyHp: 1, enemyDamage: 1 };
const DMG: Record<string, [string, number]> = { phys: ['#fff4dc', 19], fire: ['#ffb066', 19], ice: ['#a8ecff', 19], lightning: ['#9fc8ff', 18], dark: ['#dba6ff', 19], poison: ['#b4f07a', 17], hurt: ['#ff6a5c', 23], heal: ['#7dff9a', 20] };
const SHOT_SOUND: Record<string, string> = { firebolt: 'fire', arrow: 'arrow', soulbolt: 'soul', bolt: 'arrow', thorn: 'arrow', shadow: 'soul', ember: 'fire', wave: 'whirl', stormarrow: 'gale', shard: '', spirit: 'soul' };
const FX_SOUND: Record<string, string> = { slash: 'slash', whirl: 'whirl', slam: 'boom', quake: 'boom', frost: 'ice', meteor: 'boom', blast: 'hit', darkblast: 'dark', hex: 'dark', raise: 'dark', levelup: 'levelup', revive: 'heal', heal: 'heal', firecone: 'fire', roar: 'roar', shieldbreak: 'ice', cataclysm: 'boom', bossdeath: 'roar', thunder: 'zap', warcry: 'cry', harvest: 'dark', spore: 'hit', roots: 'boom', rootcone: 'whirl', darkcone: 'dark' };

/** Интерфейс растёт вместе с экраном: на 1080p в 1,3 раза, на 1440p в 1,7 */
export const uiScale = () => touch.on ? clamp(Math.min(innerWidth, innerHeight) / 430, 0.78, 1.35) : clamp(Math.min(innerHeight / 820, innerWidth / 1400), 1, 2);

/** Пружина с критическим затуханием: догоняет цель без рывков и без колебаний */
interface Spring { p: number; v: number }
function spring(s: Spring, to: number, time: number, dt: number) {
  const w = 2 / time, e = Math.exp(-w * dt), d = s.p - to, t = (s.v + w * d) * dt;
  s.v = (s.v - w * t) * e; s.p = to + (d + t) * e;
}

function aimMesh(geo: THREE.BufferGeometry, color: string, opacity = 0.9) {
  const m = new THREE.Mesh(geo.rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  m.visible = false; m.renderOrder = 3;
  return m;
}

/** Команда, ещё не подтверждённая сервером. cast: какая способность сработала на этом шаге. */
type Sent = InputCmd & { cast?: 'attack' | 'q' | 'e' | 'r' };
const SLOT = { attack: 0, q: 1, e: 2, r: 3 } as const;

interface Frame { T: number; P: Map<number, PlayerRow>; U: Map<number, UnitRow>; snap: Snapshot }

/** Сцена и игровой цикл клиента. Решения принимает сервер, здесь только показ и предсказание своего шага. */
export class Game {
  hud: Hud | null = null;
  ping = 0;
  sendInput: (c: InputCmd) => void = () => {};
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 1, 160);
  private composer: EffectComposer | null = null;
  private readonly sun = new THREE.DirectionalLight();
  private readonly hemi = new THREE.HemisphereLight();
  private readonly campLight = new THREE.PointLight('#ff9a4c', 24, 16, 1.4);
  private readonly fx: Fx;
  private readonly tele = new Telegraphs();
  private readonly over: Overlay;
  private level: LevelView | null = null;
  private geo: LevelGeo | null = null;
  private mode: 'camp' | 'play' = 'camp';
  private quality: Quality = 'high';
  private time = 0;
  private lastT = 0;

  private readonly heroes = new Map<number, HeroActor>();
  private readonly units = new Map<number, UnitActor>();
  private corpses: UnitActor[] = [];
  private readonly orbs = new Map<number, THREE.Object3D>();
  private readonly orbGeo = new THREE.OctahedronGeometry(0.27).scale(0.8, 1.15, 0.8);
  private readonly orbMat = new THREE.MeshLambertMaterial({ color: '#39b4ff', emissive: '#1478ff', emissiveIntensity: 0.9, flatShading: true });
  private readonly reviveRings = new Map<number, THREE.Mesh>();
  private readonly ringGeo = new THREE.RingGeometry(GAME.reviveRadius - 0.14, GAME.reviveRadius, 48).rotateX(-Math.PI / 2);
  private readonly ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#6dffae').multiplyScalar(1.3), transparent: true, depthWrite: false });
  private campKey = '';
  private camp: { x: number; z: number; name: string }[] = [];

  private frames: Frame[] = [];
  /** Время мира, которое сейчас рисуем; base: сдвиг часов сервера, jitter: разброс прихода пакетов */
  private clock = 0;
  private base = 0;
  private jitter = 0;
  private delay = 0.12;
  private roster: RosterEntry[] = [];
  private meEid = 0;
  private me: MeState | null = null;

  private seq = 0;
  private pending: Sent[] = [];
  /** Предсказанные кулдауны: анимация удара начинается сразу, не дожидаясь ответа сервера */
  private readonly cds = [0, 0, 0, 0];
  private readonly shown = new Map<string, number>();
  private pred: MoveState | null = null;
  private prev = { x: 0, z: 0 };
  private readonly err = { x: 0, z: 0 };
  private acc = 0;
  private readonly keys = new Set<string>();
  private readonly latch = { q: 0, e: 0, r: 0, dodge: 0 };
  private readonly mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };
  private readonly aim = new THREE.Vector3(0, 0, 1);
  private readonly look = new THREE.Vector3();
  private readonly follow = { x: { p: 0, v: 0 }, z: { p: 0, v: 0 }, lx: { p: 0, v: 0 }, lz: { p: 0, v: 0 } };
  private camSnap = true;
  private bossLevel = false;
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);
  private slow = 0;

  // Прицел для пальцев: кольцо под целью, круг и полоса, пока игрок целится умением
  private target = 0;
  private readonly face = { x: 0, z: 1 };
  private thrown: { x: number; z: number; until: number } | null = null;
  private readonly mark = aimMesh(new THREE.RingGeometry(0.86, 1, 40), '#ff5a48');
  private readonly spot = aimMesh(new THREE.RingGeometry(0.93, 1, 56), '#ffe08a');
  private readonly lane = aimMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), '#ffe08a', 0.3);

  constructor(private readonly canvas: HTMLCanvasElement, overlay: HTMLCanvasElement, quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.over = new Overlay(overlay);
    this.fx = new Fx(3);
    const sh = this.sun.shadow; sh.camera.left = sh.camera.bottom = -31; sh.camera.right = sh.camera.top = 31; sh.camera.near = 5; sh.camera.far = 90; sh.bias = -0.0006; sh.normalBias = 0.05;
    this.campLight.position.set(0, 2, 0.4);
    this.renderer.info.autoReset = false;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.campLight, this.fx.group, this.tele.group);
    this.setQuality(quality);
    addEventListener('resize', () => this.resize());
    // Поворот телефона: часть браузеров сообщает новый размер с опозданием
    addEventListener('orientationchange', () => { for (const ms of [120, 450]) setTimeout(() => dispatchEvent(new Event('resize')), ms); });
    this.scene.add(this.mark, this.spot, this.lane);
    this.bindInput(); this.bindTouch();
  }

  // ───────────── Настройки и камера ─────────────

  setQuality(q: Quality) {
    this.quality = q; this.cold = true;
    this.renderer.shadowMap.enabled = this.sun.castShadow = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.fx.particles.budget = q === 'low' ? 0.5 : 1;
    this.composer?.dispose(); this.composer = null;
    if (q === 'high') {
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.5, 1.05));
      this.composer.addPass(new OutputPass());
    }
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) m.needsUpdate = true; });
    this.resize();
  }

  private resize() {
    const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, this.quality === 'low' ? 1 : this.quality === 'medium' ? (touch.on ? 1.5 : 1.25) : 1.75);
    this.renderer.setPixelRatio(r); this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(r); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.fov = this.mode === 'camp' ? 40 : w < h ? 50 : 33; this.camera.updateProjectionMatrix();
    this.over.resize(w, h); this.over.scale = uiScale(); shared.uHole.value = (h * r * 0.13) / camZoom();
  }

  private buildLevel(geo: LevelGeo, seed: number) {
    this.level?.dispose();
    this.geo = geo; this.level = new LevelView(geo, seed);
    this.scene.add(this.level.group);
    const th = this.level.theme;
    this.scene.background = new THREE.Color(th.fog); this.scene.fog = new THREE.Fog(th.fog, th.fogNear + (this.mode === 'camp' ? 0 : CAM_LEN * this.zoomExtra()), th.fogFar + (this.mode === 'camp' ? 0 : CAM_LEN * this.zoomExtra()));
    this.hemi.color.set(th.sky); this.hemi.groundColor.set(th.bounce); this.hemi.intensity = th.ambient;
    this.sun.color.set(th.sun); this.sun.intensity = th.sunPower;
  }

  /** Насколько камера дальше исходной: туман отодвигается вместе с ней */
  private zoomExtra() { return (camZoom() - 1) * (this.geo?.def.theme === 'arena' ? CAM.boss : 1); }

  private clearActors() {
    for (const m of [this.heroes, this.units]) { for (const a of m.values()) a.dispose(); m.clear(); }
    for (const c of this.corpses) c.dispose();
    this.corpses = [];
    for (const o of this.orbs.values()) o.removeFromParent();
    for (const o of this.reviveRings.values()) o.removeFromParent();
    this.reviveRings.clear();
    this.orbs.clear(); this.fx.clear(); this.tele.update([], 0, 0); this.over.clear();
  }

  // ───────────── Лагерь: меню и лобби ─────────────

  showCamp(players: LobbyPlayer[]) {
    const key = players.map((p) => `${p.pid}${p.cls}${p.nick}`).join();
    if (this.mode === 'camp' && this.level && key === this.campKey) return;
    if (this.mode !== 'camp' || !this.level) {
      this.mode = 'camp'; touch.play(false); this.mark.visible = this.spot.visible = this.lane.visible = false; this.frames = []; this.pred = null; this.me = null;
      this.clearActors();
      this.buildLevel(new LevelGeo(CAMP, 0, 11), 11);
      const f = propGeo('campfire');
      if (f.body) { const m = new THREE.Mesh(f.body, sharedMaterial('solid')); m.castShadow = true; this.level!.group.add(m); }
      if (f.glow) this.level!.group.add(new THREE.Mesh(f.glow, sharedMaterial('glow')));
      this.campLight.visible = true; this.resize();
    }
    this.campKey = key;
    for (const a of this.heroes.values()) a.dispose();
    this.heroes.clear(); this.camp = [];
    const show = players.length ? players.map((p) => ({ id: p.pid, cls: p.cls, name: p.nick })) : (['swordsman', 'mage', 'archer', 'necromancer'] as const).map((cls, i) => ({ id: -1 - i, cls, name: '' }));
    show.forEach((p, i) => {
      const a = (i - (show.length - 1) / 2) * 0.72, x = Math.sin(a) * 2.9, z = -Math.cos(a) * 2.5 + 0.4, h = new HeroActor(p.cls, false);
      this.heroes.set(p.id, h); this.scene.add(h.group);
      h.group.rotation.y = -a * 0.55;
      this.camp.push({ x, z, name: p.name });
    });
  }

  // ───────────── Сообщения сервера ─────────────

  enterLevel(m: ServerMsg & { t: 'level' }, mePid: number) {
    this.mode = 'play'; touch.play(true); this.target = 0; this.thrown = null; this.campKey = ''; this.camera.clearViewOffset(); this.campLight.visible = false;
    this.clearActors();
    this.buildLevel(buildLevel(m.index, m.seed), m.seed);
    this.bossLevel = this.geo!.def.encounters.some((e) => e.waves.some((w) => w.some((s) => enemyDef(s.enemy).boss)));
    this.roster = m.players; this.meEid = m.players.find((p) => p.pid === mePid)?.eid ?? 0;
    this.frames = []; this.pred = null; this.pending = []; this.err.x = this.err.z = 0; this.me = null;
    const [sx, sz] = this.geo!.def.spawn; this.look.set(sx, 0, sz); this.camSnap = true;
    this.resize();
  }

  /** Новое соединение: сервер снова ждёт номера команд с начала */
  resetInput() { this.seq = 0; this.pending = []; }

  snapshot(s: Snapshot) {
    if (this.mode !== 'play') return;
    const last = this.frames.at(-1);
    if (last && s.T < last.T) this.frames = [];
    this.frames.push({ T: s.T, P: new Map(s.P.map((p) => [p[0], p])), U: new Map(s.U.map((u) => [u[0], u])), snap: s });
    if (this.frames.length > 12) this.frames.shift();
    this.sync(s.T);
    if (s.me) this.reconcile(s.me);
    for (const e of s.E) this.event(e);
    this.level?.setPortal(s.L.s === 'portal');
  }

  /** Оцениваем часы сервера по самым быстрым пакетам, а задержку показа по опоздавшим */
  private sync(T: number) {
    const o = performance.now() / 1000 - T, gap = GAME.snapshotEvery / GAME.tickRate;
    if (this.frames.length === 1 || Math.abs(o - this.base) > 0.8) { this.base = o; this.jitter = 0.02; this.clock = T - this.delay; return; }
    this.base = Math.min(o, this.base + 0.0004);
    this.jitter = Math.max(o - this.base, this.jitter * 0.985);
    const want = clamp(gap + this.jitter * 1.1 + 0.012, DELAY.min, DELAY.max);
    this.delay += clamp(want - this.delay, -0.002, 0.012);
  }

  private reconcile(me: MeState) {
    this.me = me;
    const st: MoveState = { x: me.x, z: me.z, vx: me.vx || 0, vz: me.vz || 0, dashT: me.dt, dashX: me.dx, dashZ: me.dz, dodgeCd: me.dcd };
    this.pending = this.pending.filter((c) => c.seq > me.ack);
    const can = this.canAct();
    this.cds.splice(0, 4, ...me.cd);
    for (const c of this.pending) { stepMove(st, c, me.sp, me.dmax, can, this.geo!, STEP); this.tickCasts(st, c); }
    if (this.pred) {
      const ex = this.pred.x - st.x, ez = this.pred.z - st.z;
      // Небольшое расхождение сглаживаем, большое (телепорт, прыжок) принимаем сразу
      if (Math.hypot(ex, ez) < 5) { this.err.x += ex; this.err.z += ez; this.prev.x -= ex; this.prev.z -= ez; } else { this.err.x = this.err.z = 0; this.prev = { x: st.x, z: st.z }; }
    } else this.prev = { x: st.x, z: st.z };
    this.pred = st;
  }

  /** Кулдауны и прыжок на одном шаге предсказания, в том же порядке, что на сервере */
  private tickCasts(st: MoveState, c: Sent) {
    for (let i = 0; i < 4; i++) this.cds[i] = Math.max(0, this.cds[i] - STEP);
    if (!c.cast) return;
    this.cds[SLOT[c.cast]] = this.me!.cm[SLOT[c.cast]];
    const cls = this.roster.find((r) => r.eid === this.meEid)?.cls;
    const a = cls && c.cast !== 'attack' ? classDef(cls)[c.cast] : null;
    if (a?.kind === 'leap') startLeap(st, c.ax, c.az, a.range!, this.geo!);
  }

  private canAct() { return !((this.frames.at(-1)?.P.get(this.meEid)?.[6] ?? 0) & PF.downed); }
  private nick(eid: number) { return this.roster.find((r) => r.eid === eid)?.nick ?? ''; }

  private near(x: number, z: number) { return clamp(1.15 - Math.hypot(x - this.look.x, z - this.look.z) / 26, 0, 1); }

  private act(h: HeroActor, name: string, own: boolean) {
    h.anim(name, own && this.me ? this.me.cm[0] : 0.45);
    if (name !== 'dodge') return;
    const p = h.group.position;
    this.fx.dash(p.x, p.z, classDef(h.cls).color); sound.play('dodge', this.near(p.x, p.z));
  }

  private event(e: GameEvent) {
    // Вкладка свёрнута: кадры не рисуются, поэтому и эффекты не копим
    if (e[0] !== 'k' && e[0] !== 'm' && performance.now() - this.lastT > 600) return;
    switch (e[0]) {
      case 'p': { const [, id, look, x, z, vx, vz, life, , , style] = e; this.fx.shot(id, look, x, z, vx, vz, life, style); sound.play(SHOT_SOUND[look] ?? 'soul', this.near(x, z) * (e[9] === this.meEid ? 0.8 : 0.4)); break; }
      case 'h': this.fx.shotTurn(e[1], e[2], e[3], e[4], e[5], e[6]); break;
      case 'x': this.fx.shotEnd(e[1], e[2], e[3], !!e[4]); break;
      case 'd': {
        const [, eid, n, kind, crit] = e, u = this.units.get(eid), hero = this.heroes.get(eid), a = u ?? hero;
        if (!a) break;
        const p = a.group.position, own = eid === this.meEid;
        if (kind === 'immune') { u?.hit(0.4); break; }
        if (u) { u.hurtAt = this.time; u.hit(u.def.boss ? 0.22 : crit ? 0.8 : 0.4); sound.play(crit ? 'crit' : 'hit', this.near(p.x, p.z), 0.06); }
        if (hero && kind === 'hurt') { hero.hit(1.2); if (own) { sound.play('hurt'); this.fx.shake = Math.max(this.fx.shake, 0.16); } }
        if (hero && !own) break;
        const [col, size] = DMG[kind] ?? DMG.phys;
        const wide = u?.def.boss ? 2.6 : 0;
        this.over.number(p.x + (Math.random() - 0.5) * wide, u ? u.height + 0.1 : 2.1, p.z, kind === 'heal' ? `+${n}` : crit ? `${n}!` : String(n), crit ? '#ffe04a' : col, crit ? size * 1.45 : size);
        break;
      }
      case 'a': {
        const [, eid, name, v] = e, h = this.heroes.get(eid), u = this.units.get(eid);
        // Свою анимацию уже показали в момент нажатия
        if (eid === this.meEid && this.time - (this.shown.get(name) ?? -9) < 1) { this.shown.delete(name); break; }
        if (h) {
          this.act(h, name, eid === this.meEid);
        }
        if (u) { if (name === 'wind') u.windup(v); else if (name === 'hit') u.strike(); else if (name.startsWith('boss_')) u.bossAttack(name.slice(5), v); }
        break;
      }
      case 'f': { const [, name, x, z, r, ang, ex] = e; this.fx.play(name, x, z, r, ang, ex); const snd = FX_SOUND[name]; if (snd) sound.play(snd, name === 'levelup' && ex !== this.meEid ? 0 : this.near(x, z) * (name === 'slash' ? 0.8 : 1), 0.07); break; }
      case 'c': this.fx.chain(e[1]); sound.play('zap', this.near(e[1][0], e[1][1]), 0.08); break;
      case 'k': {
        const u = this.units.get(e[1]);
        if (!u) break;
        this.units.delete(e[1]);
        if (ENEMY_IDS.indexOf(u.def.id as never) >= 0 && u.def.id === 'obelisk') { this.fx.play('shieldbreak', e[2], e[3], 2, 0, 0); sound.play('ice'); u.dispose(); break; }
        u.die(); this.corpses.push(u);
        this.fx.burst({ x: e[2], z: e[3], y: u.height * 0.5, n: 10, color: ['#f3ead7', '#8a94a0'], speed: [1.5, 5], up: [2, 6], size: [0.12, 0.3], add: 0.2 });
        break;
      }
      case 'm': {
        const [, key, p] = e;
        const alarm = key === 'cataclysm' || key === 'phase' || key === 'downed';
        if (key === 'downed') { sound.play('down'); if (p === this.nick(this.meEid)) break; }
        if (key === 'portal' || key === 'bossdown') sound.play('portal');
        if (key === 'cataclysm') sound.play('warn');
        this.hud?.toast(key === 'boss' ? t(`boss.${p}`) : t(`msg.${key}`, { p }), alarm);
        break;
      }
    }
  }

  // ───────────── Ввод ─────────────

  private bindInput() {
    const typing = (e: Event) => e.target instanceof HTMLInputElement;
    addEventListener('keydown', (e) => {
      if (typing(e) || this.mode !== 'play') return;
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat || e.ctrlKey || e.metaKey) return;
      this.keys.add(e.code);
      if (e.code === 'KeyQ') this.latch.q = 6;
      if (e.code === 'KeyE') this.latch.e = 6;
      if (e.code === 'KeyR') this.latch.r = 6;
      if (e.code === 'Tab') this.hud?.toggleAttrs();
      if (e.code === 'Space') this.latch.dodge = 5;
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (n >= 0) this.hud?.pick(n);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    const reset = () => { this.keys.clear(); this.mouse.down = false; };
    addEventListener('blur', reset); document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
    addEventListener('pointermove', (e) => { if (byFinger(e)) return; this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    this.canvas.addEventListener('pointerdown', (e) => { if (e.button === 0 && !byFinger(e)) { this.mouse.down = true; this.mouse.x = e.clientX; this.mouse.y = e.clientY; } });
    addEventListener('pointerup', (e) => { if (e.button === 0) this.mouse.down = false; });
    addEventListener('contextmenu', (e) => { if (this.mode === 'play') e.preventDefault(); });
  }

  /** Герой атакует: зажата кнопка мыши или палец на кнопке атаки */
  private get firing() { return this.mouse.down || touch.attacking; }
  private get myClass() { return this.roster.find((r) => r.eid === this.meEid)?.cls ?? 'swordsman'; }

  private bindTouch() {
    const names = ['attack', 'q', 'e', 'r'] as const, ability = (slot: number) => classDef(this.myClass)[names[slot]];
    touch.instant = (slot) => !ability(slot).range;
    touch.onDodge = () => { this.latch.dodge = 5; };
    touch.onCast = (d) => {
      if (d.aimed && this.pred) { const [x, z] = this.dragAim(d); this.thrown = { x, z, until: this.time + 0.25 }; this.aim.set(this.pred.x + x, 0.6, this.pred.z + z); }
      this.latch[names[d.slot] as 'q' | 'e' | 'r'] = 6;
    };
  }

  /** Куда тянут палец: смещение от героя в мире. Экран повёрнут на 45°. */
  private dragAim(d: Drag): [number, number] {
    const def = classDef(this.myClass), a = [def.attack, def.q, def.e, def.r][d.slot], l = Math.hypot(d.x, d.y) || 1, reach = d.slot ? Math.max(1.5, l * a.range!) : 9;
    return [(((d.x + d.y) * Math.SQRT1_2) / l) * reach, (((d.y - d.x) * Math.SQRT1_2) / l) * reach];
  }

  /** Цель для пальцев: ближайший видимый враг. Прежняя цель чуть предпочтительнее, чтобы прицел не прыгал. */
  private findTarget(hx: number, hz: number): UnitRow | null {
    const far = Math.max(classDef(this.myClass).attack.range!, 9) + 2, geo = this.geo!;
    let best: UnitRow | null = null, bs = 1e9;
    for (const u of this.frames.at(-1)?.U.values() ?? []) {
      if (u[6] & UF.minion) continue;
      const dx = u[2] - hx, dz = u[3] - hz, d = Math.hypot(dx, dz);
      if (d > far) continue;
      let s = d + (u[6] & UF.immune ? 14 : 0) + (u[6] & UF.dormant ? 5 : 0) - (u[0] === this.target ? 1.5 : 0);
      if (s >= bs) continue;
      for (let t = 0.8; t < d; t += 0.8) if (geo.blocksShot(hx + (dx / d) * t, hz + (dz / d) * t)) { s += 30; break; }
      if (s < bs) { bs = s; best = u; }
    }
    this.target = best?.[0] ?? 0;
    return best;
  }

  private touchAim(hx: number, hz: number) {
    const d = touch.drag, u = this.findTarget(hx, hz), { x, y } = touch.move, l = Math.hypot(x, y);
    if (l > 0.1) { this.face.x = ((x + y) * Math.SQRT1_2) / l; this.face.z = ((y - x) * Math.SQRT1_2) / l; }
    if (this.thrown && this.time > this.thrown.until) this.thrown = null;
    let ox = this.face.x * 6, oz = this.face.z * 6;
    if (this.thrown) ({ x: ox, z: oz } = this.thrown);
    else if (d?.aimed) [ox, oz] = this.dragAim(d);
    else if (u) { ox = u[2] - hx; oz = u[3] - hz; }
    this.aim.set(hx + ox, 0.6, hz + oz);
    const act = this.canAct(), foe = u && this.units.get(u[0]), cast = act && d?.aimed && d.slot ? d.slot : 0, def = classDef(this.myClass);
    this.mark.visible = act && !!foe && !d?.aimed;
    if (foe) { this.mark.position.set(foe.group.position.x, 0.07, foe.group.position.z); this.mark.scale.setScalar(foe.def.radius + 0.4); }
    const a = cast ? [def.attack, def.q, def.e, def.r][cast] : null, area = a?.radius ?? 0, dist = Math.hypot(ox, oz);
    this.spot.visible = !!area; this.lane.visible = act && !!d?.aimed;
    this.spot.position.set(hx + ox, 0.08, hz + oz); this.spot.scale.setScalar(area || 1);
    this.lane.position.set(hx, 0.07, hz); this.lane.rotation.y = Math.atan2(ox, oz); this.lane.scale.set(0.5, 1, area ? dist : a ? a.range! : Math.min(def.attack.range!, 12));
  }

  private command(): InputCmd {
    const k = (...c: string[]) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    // Экран повёрнут на 45°: «вверх» на экране это (-1, -1) в мире
    const sx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + touch.move.x, sy = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - touch.move.y, l = Math.max(1, Math.hypot(sx, sy));
    let mx = ((sx - sy) * Math.SQRT1_2) / l, mz = ((-sx - sy) * Math.SQRT1_2) / l;
    let b = this.firing ? BTN.attack : 0;
    if (this.keys.has('KeyQ') || this.latch.q-- > 0) b |= BTN.q;
    if (this.keys.has('KeyE') || this.latch.e-- > 0) b |= BTN.e;
    if (this.keys.has('KeyR') || this.latch.r-- > 0) b |= BTN.r;
    if (this.latch.dodge-- > 0) {
      b |= BTN.dodge;
      // С телефона прицел смотрит на врага, поэтому стоящий герой отскакивает от него, а не к нему
      if (touch.on && !sx && !sy && this.pred) { const dx = this.pred.x - this.aim.x, dz = this.pred.z - this.aim.z, d = Math.hypot(dx, dz) || 1; mx = dx / d; mz = dz / d; }
    }
    const r = (v: number) => Math.round(v * 1000) / 1000;
    return { seq: ++this.seq, mx: r(mx), mz: r(mz), ax: r(this.aim.x), az: r(this.aim.z), b };
  }

  /** Один шаг ввода и предсказания. Вызывается с частотой такта сервера. */
  private inputStep() {
    if (!this.pred || !this.me || !this.geo) return;
    const c: Sent = this.command(), st = this.pred, flags = this.frames.at(-1)?.P.get(this.meEid)?.[6] ?? 0;
    this.sendInput(c);
    this.pending.push(c);
    if (this.pending.length > 90) this.pending.shift();
    this.prev = { x: st.x, z: st.z };
    const wasDash = st.dashT > 0, dodged = stepMove(st, c, this.me.sp, this.me.dmax, this.canAct(), this.geo, STEP);
    const ready = (n: 'attack' | 'q' | 'e' | 'r') => !!(c.b & BTN[n]) && this.cds[SLOT[n]] <= STEP * 0.5;
    if (!(flags & (PF.downed | PF.choosing)) && st.dashT <= 0 && this.frames.at(-1)?.snap.L.s !== 'done') c.cast = ready('q') ? 'q' : ready('e') ? 'e' : ready('r') ? 'r' : ready('attack') ? 'attack' : undefined;
    this.tickCasts(st, c);
    const h = this.heroes.get(this.meEid), show = dodged && !wasDash ? 'dodge' : c.cast;
    if (h && show) { this.act(h, show, true); this.shown.set(show, this.time); }
  }

  // ───────────── Кадр ─────────────

  start() { const loop = (now: number) => { requestAnimationFrame(loop); this.frame(now); }; requestAnimationFrame(loop); }

  private frame(now: number) {
    const raw = (now - this.lastT) / 1000, dt = Math.min(raw, 0.1);
    this.lastT = now; this.time += dt;
    this.level?.update(this.time);
    if (this.mode === 'camp') this.campFrame(dt); else this.playFrame(dt);
    this.fx.update(dt);
    if (this.cold && this.mode === 'play' && this.frames.length) this.warmUp();
    this.renderer.info.reset();
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    this.watchFps(raw);
  }

  /** Новый уровень или качество графики: один скрытый кадр со всеми эффектами. На экран он не попадает. */
  private cold = true;
  private warmUp() {
    this.cold = false;
    this.fx.warm(this.look.x, this.look.z, () => {
      this.renderer.setRenderTarget(this.composer?.readBuffer ?? null);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
    });
  }

  /** Если кадров стабильно мало, графика сама понижается на ступень */
  onQualityDrop: (q: Quality) => void = () => {};
  private watchFps(raw: number) {
    if (document.hidden || raw > 0.5 || this.mode !== 'play') return;
    this.slow = raw > (touch.on ? 1 / 27 : 1 / 32) ? this.slow + raw : Math.max(0, this.slow - raw * 1.5);
    if (this.slow < 5 || this.quality === 'low') return;
    this.slow = 0;
    const q = this.quality === 'high' ? 'medium' : 'low';
    this.setQuality(q); this.onQualityDrop(q);
  }

  private motes(dt: number, x: number, z: number, r: number) {
    const th = this.level!.theme;
    if (Math.random() < dt * 9) this.fx.burst({ x, z, y: 0.3 + Math.random() * 3, n: 1, color: th.motes, speed: [0.1, 0.6], up: [0.1, 0.8], spread: r, gravity: -0.15, drag: 0.2, life: [2, 4], size: [0.06, 0.14], shape: 0 });
    for (const f of this.level!.fires) if (Math.hypot(f.x - x, f.z - z) < 24 && Math.random() < dt * 22) this.fx.burst({ x: f.x, y: f.y, z: f.z, n: 1, color: ['#ff6a1f', '#ffc04a'], speed: [0.1, 0.5], up: [1.2, 2.8], spread: 0.3, gravity: -1, life: [0.4, 0.9], size: [0.2, 0.46], shape: 0 });
  }

  private campFrame(dt: number) {
    battleCursor('menu');
    const cam = this.camera, k = this.time * 0.12;
    cam.position.set(Math.sin(k) * 0.7, 3.1 + Math.sin(k * 1.7) * 0.12, 9.6); cam.lookAt(0, 1.25, -0.6);
    // Сцена сдвигается из-под панелей: в меню вправо, в лобби влево и вверх
    const w = innerWidth, h = innerHeight, lobby = !!this.camp[0]?.name, wide = w > 760;
    cam.setViewOffset(w, h, wide ? (lobby ? w * 0.11 : -w * 0.17) : 0, lobby ? h * (h < 760 ? 0.17 : 0.1) : wide ? 0 : -h * 0.2, w, h);
    this.sun.position.set(-14, 22, -10); this.sun.target.position.set(0, 0, 0);
    this.campLight.intensity = 24 + Math.sin(this.time * 11) * 2.6 + Math.sin(this.time * 17.3) * 2;
    shared.uHero.value.set(-1e4, -1e4, 0);
    const list = [...this.heroes.values()];
    this.over.begin();
    list.forEach((h, i) => {
      const c = this.camp[i];
      h.group.position.set(c.x, 0, c.z); h.update(c.x, c.z, h.group.rotation.y, 0, dt);
      if (c.name) { const [x, y] = this.over.project(cam, c.x, h.cls === 'mage' ? 3.05 : 2.6, c.z); this.over.text(c.name, x, y, 19, '#f3ead7'); }
    });
    if (Math.random() < dt * 30) this.fx.burst({ x: 0, y: 0.35, z: 0, n: 1, color: ['#ff6a1f', '#ffc04a'], speed: [0.1, 0.5], up: [1.5, 3.6], spread: 0.3, gravity: -1, life: [0.5, 1.2], size: [0.22, 0.55], shape: 0 });
    this.motes(dt, 0, 0, 6);
  }

  private playFrame(dt: number) {
    const last = this.frames.at(-1);
    if (!last || !this.geo || !this.level) return;
    this.clock += dt;
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= STEP) { this.acc -= STEP; this.inputStep(); }

    const lag = performance.now() / 1000 - this.base - this.delay - this.clock;
    this.clock += Math.abs(lag) > 0.5 ? lag : lag * (1 - Math.exp(-3 * dt));

    // Два снимка вокруг момента отрисовки. Если свежий опаздывает, недолго продолжаем движение.
    const T = Math.min(this.clock, last.T + DELAY.extrapolate);
    let a = this.frames[0], b = last;
    for (let i = this.frames.length - 1; i > 0; i--) if (this.frames[i - 1].T <= T) { a = this.frames[i - 1]; b = this.frames[i]; break; }
    const k = b.T > a.T ? Math.max(0, (T - a.T) / (b.T - a.T)) : 1, kr = Math.min(1, k);
    // Далёкий скачок (призыв, перенос) не растягиваем в полёт
    const mix = (p: number, q: number) => (Math.abs(q - p) > 4 ? q : p + (q - p) * k);
    const f = Math.exp(-12 * dt); this.err.x *= f; this.err.z *= f;

    let hx = this.look.x, hz = this.look.z;
    for (const p of last.P.values()) {
      const [eid] = p, own = eid === this.meEid;
      let h = this.heroes.get(eid);
      if (!h) { h = new HeroActor(this.roster.find((r) => r.eid === eid)?.cls ?? 'swordsman', own); this.heroes.set(eid, h); this.scene.add(h.group); }
      if (own && this.pred) {
        const s = this.acc / STEP;
        hx = lerp(this.prev.x, this.pred.x, s) + this.err.x; hz = lerp(this.prev.z, this.pred.z, s) + this.err.z;
        h.update(hx, hz, Math.atan2(this.aim.x - hx, this.aim.z - hz), p[6], dt, this.firing && !(p[6] & PF.choosing));
      } else {
        const A = a.P.get(eid) ?? p, B = b.P.get(eid) ?? p;
        h.update(mix(A[1], B[1]), mix(A[2], B[2]), A[3] + angDiff(B[3], A[3]) * kr, p[6], dt);
      }
    }
    for (const p of last.P.values()) { const h = this.heroes.get(p[0]); if (h) this.fx.orbit(p[0], p[9], h.group.position.x, h.group.position.z, this.clock); }
    // Боевой клич: жар вокруг усиленных героев
    for (const p of last.P.values()) if (p[6] & PF.rage && Math.random() < dt * 20) { const h = this.heroes.get(p[0]); if (h) this.fx.burst({ x: h.group.position.x, z: h.group.position.z, y: 0.2, n: 1, color: ['#ffb52e', '#ff8a14'], speed: [0.1, 0.5], up: [1.6, 3], spread: 0.7, gravity: -1, life: [0.4, 0.8], size: [0.16, 0.34], shape: 0 }); }
    for (const p of last.P.values()) {
      const down = !!(p[6] & PF.downed) && !(p[6] & PF.absent);
      let ring = this.reviveRings.get(p[0]);
      if (down && !ring) { ring = new THREE.Mesh(this.ringGeo, this.ringMat); this.scene.add(ring); this.reviveRings.set(p[0], ring); }
      if (!down && ring) { ring.removeFromParent(); this.reviveRings.delete(p[0]); }
      ring?.position.set(p[1], 0.06, p[2]);
    }
    this.ringMat.opacity = 0.6 + Math.sin(this.time * 5) * 0.25;
    for (const u of last.U.values()) {
      const [eid, type, , , , , flags] = u;
      let o = this.units.get(eid);
      const A = a.U.get(eid) ?? u, B = b.U.get(eid) ?? u;
      if (!o) { o = new UnitActor(type, !!(flags & UF.elite)); this.units.set(eid, o); this.scene.add(o.group); o.group.rotation.y = u[4]; }
      o.update(mix(A[2], B[2]), mix(A[3], B[3]), A[4] + angDiff(B[4], A[4]) * kr, u[5], flags, dt);
    }
    for (const [eid, o] of this.units) if (!last.U.has(eid)) { o.dispose(); this.units.delete(eid); }
    this.corpses = this.corpses.filter((c) => { if (c.updateCorpse(dt)) return true; c.dispose(); return false; });
    this.syncOrbs(last.snap.O);
    this.tele.update(last.snap.Z, clamp(performance.now() / 1000 - this.base - last.T, 0, 0.3), this.time);
    this.fx.zones(last.snap.Z, dt);
    this.motes(dt, hx, hz, 14);
    this.moveCamera(hx, hz, dt);
    this.drawOverlay(last, hx, hz, dt);
    this.pointer();
    if (this.me) this.hud?.update(last.snap, this.me, this.ping);
  }

  private moveCamera(hx: number, hz: number, dt: number) {
    const cam = this.camera, w = innerWidth, h = innerHeight, ndcX = touch.on ? touch.move.x * 0.5 : (this.mouse.x / w) * 2 - 1, ndcY = touch.on ? -touch.move.y * 0.5 : -(this.mouse.y / h) * 2 + 1;
    // За героем камера идёт быстро, к прицелу смещается медленнее: резкий взмах мышью её не дёргает
    const f = this.follow, dead = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.12), nx = dead(ndcX), ny = dead(ndcY);
    if (this.camSnap || Math.hypot(hx - f.x.p, hz - f.z.p) > 14) { this.camSnap = false; f.x.p = hx; f.z.p = hz; f.x.v = f.z.v = f.lx.p = f.lx.v = f.lz.p = f.lz.v = 0; }
    spring(f.x, hx, CAM.follow, dt); spring(f.z, hz, CAM.follow, dt);
    spring(f.lx, (nx - ny) * CAM.lead, CAM.leadTime, dt); spring(f.lz, (-nx - ny) * CAM.lead, CAM.leadTime, dt);
    this.look.set(f.x.p + f.lx.p, 0, f.z.p + f.lz.p);
    const q = this.fx.shake, sx = (Math.random() - 0.5) * q, sz = (Math.random() - 0.5) * q, m = camZoom() * (this.bossLevel ? CAM.boss : 1), [cx, cy, cz] = CAM.dir;
    cam.position.set(this.look.x + cx * m + sx, 0.4 + cy * m, this.look.z + cz * m + sz); cam.lookAt(this.look.x + sx, 0.4, this.look.z + sz);
    cam.updateMatrixWorld();
    if (touch.on) this.touchAim(hx, hz);
    else { this.mark.visible = this.spot.visible = this.lane.visible = false; this.ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), cam); this.ray.ray.intersectPlane(this.plane, this.aim); }
    const d = this.level!.theme.sunDir;
    // Тень двигается крупными шагами, иначе её края мерцают
    const tx = Math.round(this.look.x * 2) / 2, tz = Math.round(this.look.z * 2) / 2;
    this.sun.target.position.set(tx, 0, tz); this.sun.position.set(tx + d[0] * 34, d[1] * 34, tz + d[2] * 34);
    const r = this.renderer.getPixelRatio(), v = new THREE.Vector3(hx, 1, hz), view = v.clone().applyMatrix4(cam.matrixWorldInverse); v.project(cam);
    shared.uHero.value.set((v.x * 0.5 + 0.5) * w * r, (v.y * 0.5 + 0.5) * h * r, -view.z);
  }

  /** Над врагом прицел краснеет, при атаке сжимается */
  private pointer() {
    if (touch.on) return;
    let foe = false;
    for (const u of this.units.values()) { const p = u.group.position; if (!(u.flags & UF.minion) && Math.hypot(p.x - this.aim.x, p.z - this.aim.z) < u.def.radius + 0.55) { foe = true; break; } }
    battleCursor(foe ? (this.mouse.down ? 'foefire' : 'foe') : this.mouse.down ? 'fire' : 'aim');
  }

  private syncOrbs(list: [number, number, number][]) {
    const ids = new Set(list.map((o) => o[0]));
    for (const [id, x, z] of list) if (!this.orbs.has(id)) { const m = new THREE.Mesh(this.orbGeo, this.orbMat); m.position.set(x, 0.7, z); this.scene.add(m); this.orbs.set(id, m); }
    for (const [id, m] of this.orbs) { if (!ids.has(id)) { m.removeFromParent(); this.orbs.delete(id); continue; } m.rotation.y = this.time * 2.4; m.position.y = 0.7 + Math.sin(this.time * 3 + id) * 0.12; }
  }

  private drawOverlay(f: Frame, hx: number, hz: number, dt: number) {
    const o = this.over, cam = this.camera;
    o.begin();
    for (const u of this.units.values()) {
      if (u.def.boss || (u.flags & UF.dormant) || (u.hp >= 1 && !(u.flags & UF.elite)) || (this.time - u.hurtAt > 6 && !(u.flags & UF.elite) && !(u.flags & UF.minion))) continue;
      const p = u.group.position, [x, y] = o.project(cam, p.x, u.height + 0.35, p.z), el = !!(u.flags & UF.elite);
      o.bar(x, y, el ? 66 : 42, el ? 9 : 7, u.hp, u.flags & UF.minion ? '#6fe05a' : el ? '#ffc23a' : '#ff4148');
    }
    for (const r of this.roster) {
      const h = this.heroes.get(r.eid), row = f.P.get(r.eid);
      if (!h || !row || row[6] & PF.absent) continue;
      const p = h.group.position, down = !!(row[6] & PF.downed), [x, y] = o.project(cam, p.x, down ? 1.2 : h.cls === 'mage' ? 3.05 : 2.65, p.z);
      if (r.eid !== this.meEid) {
        o.text(r.nick, x, y - 9, 15, down ? '#ff9a8a' : classDef(r.cls).color);
        if (!down) o.bar(x, y + 2, 50, 7, row[4] / row[5], '#4fd24a');
        o.pointer(cam, hx, hz, p.x, p.z, down ? '#ff5c4c' : classDef(r.cls).color);
      }
      else if (!down) { const k = row[4] / row[5]; o.bar(x, y, 66, 11, k, k < 0.3 ? '#ff4148' : k < 0.55 ? '#ffb52e' : '#4fd24a', Math.min(12, Math.round(row[5] / 25))); o.text(String(row[4]), x, y + 5 * o.scale, 14, '#ffffff', 900); }
      if (down) { o.circle(x, y + 22, 15, row[8], '#8affc0'); const near = Math.hypot(p.x - hx, p.z - hz); if (r.eid !== this.meEid && near < 9) o.text(t(near <= GAME.reviveRadius ? 'hud.revive' : 'hud.reviveCome'), x, y + 54, 16, '#d8ffe8'); }
    }
    // Куда идти: к ближайшему врагу или к порталу
    if (f.snap.L.s === 'portal') { const [x, z] = this.geo!.def.portal; o.pointer(cam, hx, hz, x, z, '#7ff0ff'); }
    else { let best: UnitRow | null = null, bd = Infinity; for (const u of f.U.values()) if (!(u[6] & UF.minion)) { const d = Math.hypot(u[2] - hx, u[3] - hz); if (d < bd) { bd = d; best = u; } } if (best) o.pointer(cam, hx, hz, best[2], best[3], '#ffb066'); }
    o.numbers(cam, dt);
  }

  /** Для автопроверки в браузере */
  debug() { const i = this.renderer.info.render; return { mode: this.mode, calls: i.calls, tris: i.triangles, units: this.units.size, heroes: this.heroes.size, pred: this.pred, pending: this.pending.length, err: { ...this.err }, quality: this.quality, look: this.look.toArray(), delay: this.delay, jitter: this.jitter }; }
}
