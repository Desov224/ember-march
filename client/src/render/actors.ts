import * as THREE from 'three';
import { classDef, type ClassId } from '../../../shared/config/classes';
import { ELITE, ENEMY_IDS, enemyDef, type EnemyDef } from '../../../shared/config/enemies';
import { PF, UF } from '../../../shared/protocol';
import { angDiff } from '../../../shared/util';
import { spawnModel, type ModelInstance } from './assets';

const LOWER = /^(leg|shin|hips|root|cape)/;
const halves = new WeakMap<THREE.AnimationClip, [THREE.AnimationClip, THREE.AnimationClip]>();
const ringGeo = new THREE.RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2);
const domeGeo = new THREE.IcosahedronGeometry(1.35, 2);

/** Клип делится на верх и низ тела: на ходу удар играют руки, а ноги продолжают бежать */
function split(c: THREE.AnimationClip) {
  let h = halves.get(c);
  if (!h) {
    const half = (n: string, low: boolean) => new THREE.AnimationClip(`${c.name}_${n}`, c.duration, c.tracks.filter((t) => LOWER.test(t.name) === low));
    h = [half('up', false), half('low', true)]; halves.set(c, h);
  }
  return h;
}

/** Сглаживание, не зависящее от частоты кадров */
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v));
const smooth = (v: number) => v * v * (3 - 2 * v);

/** Разовая анимация: плавно появляется поверх цикла и плавно его отпускает */
interface Once { up: THREE.AnimationAction; low?: THREE.AnimationAction; share: number; hold: boolean; ending: boolean }
const RAD = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion();
const FADE_IN = 0.07, FADE_OUT = 0.16;

/** Пропорции игрушки: крупная голова и кисти с оружием, тело ниже и шире */
const TOY = { hero: { head: 1.62, hand: 1.28, wide: 1.18, tall: 0.92 }, unit: { head: 1.34, hand: 1.12, wide: 1.1, tall: 0.98 }, boss: { head: 1.14, hand: 1, wide: 1, tall: 1 } };

/** Персонаж на сцене: модель, анимации, подсветка состояний. */
export class Actor {
  readonly group = new THREE.Group();
  protected readonly model: ModelInstance;
  protected readonly mixer: THREE.AnimationMixer;
  protected loop: THREE.AnimationAction | null = null;
  protected once: Once | null = null;
  private fading: Once[] = [];
  /** Насколько ноги заняты движением: 0 стоит, 1 идёт или бежит */
  protected legsBusy = 0;
  protected readonly tint = new THREE.Color(1, 1, 1);
  private flash = 0;
  private lastX = NaN;
  private lastZ = NaN;
  /** Сглаженная видимая скорость и её направление */
  speed = 0;
  protected velX = 0;
  protected velZ = 0;

  private readonly big: [THREE.Object3D, number][] = [];

  constructor(name: string, toy: keyof typeof TOY) {
    this.model = spawnModel(name);
    this.group.add(this.model.root);
    const k = TOY[toy];
    for (const [bone, s] of [['head', k.head], ['handL', k.hand], ['handR', k.hand]] as const) { const o = this.model.root.getObjectByName(bone); if (o) this.big.push([o, s]); }
    this.model.root.children[0]?.scale.multiply(new THREE.Vector3(k.wide, k.tall, k.wide));
    this.mixer = new THREE.AnimationMixer(this.model.root);
  }

  protected clip(n: string) { return this.model.clips.find((c) => c.name === n); }

  setLoop(name: string, rate = 1, fade = 0.15) {
    const c = this.clip(name);
    if (!c) return;
    const a = this.mixer.clipAction(c);
    a.timeScale = rate;
    if (a === this.loop) return;
    a.reset().setEffectiveWeight(1).fadeIn(this.loop ? fade : 0).play();
    this.loop?.fadeOut(fade);
    this.loop = a;
  }

  /** Разовая анимация поверх цикла. split: низ тела участвует, только пока персонаж стоит. hold оставляет последнюю позу. */
  playOnce(name: string, rate = 1, opts: { split?: boolean; hold?: boolean; from?: number } = {}) {
    const c = this.clip(name);
    if (!c) return;
    const [uc, lc] = opts.split ? split(c) : [c, undefined];
    const up = this.mixer.clipAction(uc), low = lc && this.mixer.clipAction(lc);
    if (this.once && this.once.up !== up) this.fading.push(this.once);
    // Если этот же удар ещё не отыграл, продолжаем с его веса, без провала к покою
    const share = this.once?.up === up ? this.once.share : (this.fading.find((f) => f.up === up)?.share ?? 0);
    this.fading = this.fading.filter((f) => f.up !== up);
    for (const x of [up, low]) if (x) { x.reset(); x.setLoop(THREE.LoopOnce, 1); x.clampWhenFinished = true; x.timeScale = rate; x.time = opts.from ?? 0; x.setEffectiveWeight(0.001).play(); }
    this.once = { up, low, share, hold: !!opts.hold, ending: false };
  }

  stopOnce() { if (this.once) { this.fading.push(this.once); this.once = null; } }
  get onceTime() { return this.once?.up.isRunning() ? this.once.up.time : -1; }
  set onceRate(r: number) { if (this.once) { this.once.up.timeScale = r; if (this.once.low) this.once.low.timeScale = r; } }

  private stepOnce(dt: number) {
    const o = this.once;
    if (o && !o.hold && o.up.getClip().duration - o.up.time <= FADE_OUT * 0.8 * o.up.timeScale) o.ending = true;
    if (o && (!o.up.isRunning() && !o.hold)) o.ending = true;
    if (o) o.share = Math.max(0, Math.min(1, o.share + (o.ending ? -dt / FADE_OUT : dt / FADE_IN)));
    for (const f of this.fading) f.share -= dt / FADE_OUT;
    // Цикл всегда весит 1, поэтому доле s соответствует вес s / (1 - s)
    const weigh = (x: THREE.AnimationAction | undefined, s: number) => { const v = Math.min(0.985, smooth(Math.max(0, s))); x?.setEffectiveWeight(Math.max(0.0001, v / (1 - v))); };
    const drop = (x: Once) => { x.up.stop(); x.low?.stop(); };
    for (const x of o ? [...this.fading, o] : this.fading) { weigh(x.up, x.share); weigh(x.low, x.share * (1 - this.legsBusy)); }
    this.fading = this.fading.filter((f) => f.share > 0 || (drop(f), false));
    if (o && o.ending && o.share <= 0) { drop(o); this.once = null; }
  }
  hit(power = 1) { this.flash = Math.max(this.flash, power); }

  protected place(x: number, z: number, dt: number) {
    if (!Number.isNaN(this.lastX) && dt > 0) {
      const k = damp(20, dt), vx = (x - this.lastX) / dt, vz = (z - this.lastZ) / dt, c = Math.min(1, 14 / (Math.hypot(vx, vz) || 1));
      this.velX += (vx * c - this.velX) * k; this.velZ += (vz * c - this.velZ) * k;
      this.speed = Math.hypot(this.velX, this.velZ);
    }
    this.lastX = x; this.lastZ = z;
    this.group.position.x = x; this.group.position.z = z;
  }
  /** Плавный поворот; max ограничивает скорость (рад/с), чтобы разворот на 180° читался, а не мелькал */
  protected turn(ang: number, rate: number, dt: number, max = 16) { this.group.rotation.y += limit(angDiff(ang, this.group.rotation.y) * damp(rate, dt), max * dt); }

  protected animate(dt: number, rate = 1) {
    this.stepOnce(dt * rate);
    this.mixer.update(dt * rate);
    for (const [o, s] of this.big) o.scale.setScalar(s);
    this.flash = Math.max(0, this.flash - dt * 7);
    const { body, glow } = this.model;
    body.color.lerp(this.tint, Math.min(1, dt * 12));
    body.emissive.setScalar(this.flash * 0.75);
    glow.color.setScalar(1.9 + this.flash * 2);
  }

  dispose() { this.group.removeFromParent(); this.mixer.stopAllAction(); this.model.body.dispose(); this.model.glow.dispose(); }
}

export class HeroActor extends Actor {
  flags = 0;
  private readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private spin = 0;
  private lean = 0;
  private wasDown = false;
  private readonly gait: Record<'idle' | 'walk' | 'run', THREE.AnimationAction | null>;
  private readonly spine?: THREE.Object3D;
  private readonly head?: THREE.Object3D;
  private readonly rest = [new THREE.Quaternion(), new THREE.Quaternion()];
  private posed = false;
  private phase = 0;
  private twist = 0;
  /** Бой: торс следит за прицелом точно. Спадает через полсекунды после удара. */
  private combatT = 0;
  private combat = 0;
  private back = false;
  private stepping = false;

  constructor(readonly cls: ClassId, own: boolean) {
    super(cls, 'hero');
    const color = new THREE.Color(classDef(cls).color);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(own ? 1.5 : 0.9), transparent: true, opacity: own ? 0.95 : 0.6, depthWrite: false }));
    this.ring.position.y = 0.05;
    this.dome = new THREE.Mesh(domeGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color('#ffe08a') }, a: { value: 0 } },
      vertexShader: 'varying float f; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); f = pow(1. - abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))), 2.2); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 c; uniform float a; varying float f; void main(){ gl_FragColor = vec4(c * 1.6, (f * .9 + .06) * a); }',
    }));
    this.dome.position.y = 0.95;
    this.group.add(this.ring, this.dome);
    const act = (n: string, w: number) => { const c = this.clip(n); if (!c) return null; const x = this.mixer.clipAction(c); x.play(); x.setEffectiveWeight(w); return x; };
    this.gait = { idle: act('idle', 1), walk: act('walk', 0), run: act('run', 0) };
    for (const x of [this.gait.walk, this.gait.run]) if (x) x.timeScale = 0;
    this.spine = this.model.root.getObjectByName('spine'); this.head = this.model.root.getObjectByName('head');
  }

  anim(name: string, interval: number) {
    if (name === 'dodge') { this.lean = 1; return; }
    this.combatT = 0.55;
    if (name === 'attack') this.playOnce('attack', Math.max(1, 0.46 / Math.max(0.12, interval)), { split: true });
    else {
      this.playOnce(name, 1, { split: this.cls !== 'swordsman' });
      if (this.cls === 'swordsman' && name === 'q') this.spin = 1;
    }
  }

  /** Покой, шаг и бег смешиваются по скорости и делят одну фазу шага, поэтому ноги не проскальзывают */
  private locomotion(dt: number) {
    const v = this.flags & PF.dash ? Math.min(this.speed, 8) : this.speed, walkV = 2.4, runV = 4.6;
    const walkIn = smooth(Math.min(1, v / walkV)), runIn = smooth(Math.max(0, Math.min(1, (v - walkV) / (runV - walkV))));
    const { idle, walk, run } = this.gait;
    const w = walk ? walkIn * (1 - runIn) : 0, r = run ? (walk ? runIn : walkIn) : 0;
    this.phase = (this.phase + ((this.back ? -1 : 1) * v * dt) / (2.3 + 1.42 * runIn) + 1) % 1;
    this.legsBusy = walkIn;
    idle?.setEffectiveWeight(Math.max(0.0001, 1 - w - r));
    for (const [x, k] of [[walk, w], [run, r]] as const) if (x) { x.setEffectiveWeight(Math.max(0.0001, k)); x.time = this.phase * x.getClip().duration; }
  }

  /**
   * Ноги смотрят туда, куда герой бежит, торс доворачивается к прицелу.
   * В бою при отходе от цели герой пятится, а не разворачивается к ней спиной.
   */
  private orient(aim: number, dt: number, down: boolean) {
    this.combatT -= dt;
    this.combat += ((this.combatT > 0 ? 1 : 0) - this.combat) * damp(16, dt);
    if (down) { this.twist += -this.twist * damp(12, dt); return; }
    const fighting = this.combatT > 0, yaw = this.group.rotation.y;
    if (this.speed > 0.7) {
      const move = Math.atan2(this.velX, this.velZ), off = angDiff(move, aim);
      this.back = fighting && Math.abs(off) > (this.back ? 80 : 105) * RAD;
      const legs = this.back ? move + Math.PI : move;
      this.turn(fighting ? legs + angDiff(aim, legs) * 0.35 : legs, 15, dt, fighting ? 22 : 16);
      this.stepping = false;
    } else {
      // Стоя голова и торс следят за курсором, а ноги переступают, когда поворот становится большим
      this.back = false;
      const off = Math.abs(angDiff(aim, yaw));
      this.stepping = fighting || off > (this.stepping ? 4 : 40) * RAD;
      if (this.stepping) this.turn(aim, 13, dt, fighting ? 22 : 13);
    }
    const lim = (55 + 35 * this.combat) * RAD, want = Math.max(-lim, Math.min(lim, angDiff(aim, this.group.rotation.y)));
    this.twist += limit((want - this.twist) * damp(20, dt), (8 + 14 * this.combat) * dt);
  }

  update(x: number, z: number, ang: number, flags: number, dt: number, attacking = false) {
    this.flags = flags;
    const down = !!(flags & PF.downed);
    if (attacking) this.combatT = Math.max(this.combatT, 0.3);
    this.group.visible = !(flags & PF.absent);
    this.place(x, z, dt);
    this.orient(ang, dt, down);
    if (down !== this.wasDown) { if (down) this.playOnce('die', 1, { hold: true }); else this.stopOnce(); this.wasDown = down; }
    this.locomotion(dt);
    this.spin = Math.max(0, this.spin - dt * 2.4);
    this.lean = Math.max(0, this.lean - dt * 4);
    const r = this.model.root;
    r.rotation.y = -(this.spin ** 1.4) * Math.PI * 4;
    r.rotation.x = Math.sin(this.lean * Math.PI) * 0.75 * (this.spin > 0 ? 0 : 1);
    r.position.y = Math.sin(this.lean * Math.PI) * 0.25;
    this.tint.setScalar(down ? 0.55 : 1);
    const u = this.dome.material.uniforms.a, want = flags & PF.choosing ? 1 : flags & PF.shielded ? 0.6 : 0;
    u.value += (want - u.value) * Math.min(1, dt * 8);
    this.dome.visible = u.value > 0.02;
    this.ring.visible = !down;
    // Доворот торса добавляется поверх анимации; перед следующим кадром исходная поза возвращается
    const { spine, head } = this;
    if (this.posed) { spine?.quaternion.copy(this.rest[0]); head?.quaternion.copy(this.rest[1]); }
    this.animate(dt);
    if (spine && head) {
      this.rest[0].copy(spine.quaternion); this.rest[1].copy(head.quaternion); this.posed = true;
      const part = 0.62 + 0.38 * this.combat;
      spine.quaternion.premultiply(Q.setFromAxisAngle(UP, this.twist * part));
      head.quaternion.premultiply(Q.setFromAxisAngle(UP, this.twist * (1 - part)));
    }
  }
}

const BOSS_CLIP: Record<string, string> = { slam: 'slam', cleave: 'cleave', charge: 'charge' };

export class UnitActor extends Actor {
  readonly def: EnemyDef;
  readonly height: number;
  hp = 1;
  flags = 0;
  /** Время с последнего урона: полоса здоровья прячется, когда бой затих */
  hurtAt = -99;
  private dieT = -1;
  private aura?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private grow = 0;
  private moving = false;
  private readonly size: number;

  constructor(type: number, elite: boolean) {
    const id = ENEMY_IDS[type];
    super(id, enemyDef(id).boss ? 'boss' : 'unit');
    this.def = enemyDef(id);
    this.size = elite ? ELITE.scale : 1;
    this.height = this.def.height * this.size;
    if (elite) {
      this.aura = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb52e').multiplyScalar(1.8), transparent: true, opacity: 0.9, depthWrite: false }));
      this.aura.scale.setScalar(this.def.radius * 2); this.aura.position.y = 0.06; this.group.add(this.aura);
    }
  }

  windup(sec: number) { this.playOnce('attack', 0.5 / Math.max(0.1, sec)); }
  strike() { if (this.onceTime < 0) this.playOnce('attack', 1.5, { from: 0.48 }); else this.onceRate = 1.4; }
  bossAttack(kind: string, sec: number) {
    const c = BOSS_CLIP[kind] ?? 'cast';
    this.playOnce(c, 0.5 / Math.max(0.2, sec));
    setTimeout(() => { this.onceRate = 0.9; }, sec * 1000);
  }

  update(x: number, z: number, ang: number, hp: number, flags: number, dt: number) {
    this.hp = hp; this.flags = flags;
    this.grow = Math.min(1, this.grow + dt * 4);
    this.model.root.scale.setScalar(this.size * (0.3 + 0.7 * (1 - (1 - this.grow) ** 2)));
    this.place(x, z, dt); this.turn(ang, 16, dt);
    // Порог с запасом, чтобы враг не дёргался между бегом и покоем
    const moving = this.speed > (this.moving ? 0.3 : 0.65);
    this.moving = moving;
    if (this.def.boss) {
      if (flags & UF.immune) { this.stopOnce(); this.setLoop('channel'); }
      else if (flags & UF.stunned) { this.stopOnce(); this.setLoop('stun'); }
      else this.setLoop(moving ? 'run' : 'idle', moving ? Math.max(0.7, this.speed / 4) : 1, 0.2);
    } else this.setLoop(moving ? 'run' : 'idle', moving ? Math.max(0.55, this.speed / this.def.speed) : 1, 0.2);
    const frozen = !!(flags & UF.frozen);
    if (frozen) this.tint.set(0.7, 1.5, 2.2);
    else if (flags & UF.cursed) this.tint.set(1.1, 0.62, 1.55);
    else if (flags & UF.burning) this.tint.set(1.7, 0.95, 0.65);
    else if (flags & UF.poisoned) this.tint.set(0.8, 1.45, 0.6);
    else this.tint.setScalar(1.22);
    if (this.aura) this.aura.rotation.y += dt * 2;
    this.animate(dt, frozen ? 0 : flags & UF.stunned && !this.def.boss ? 0.25 : 1);
  }

  die() {
    this.dieT = 0;
    this.tint.setScalar(1);
    if (this.aura) this.aura.visible = false;
    this.playOnce('die', 1.15, { hold: true });
  }

  /** false, когда тело пора убрать */
  updateCorpse(dt: number): boolean {
    this.dieT += dt;
    const keep = this.def.boss ? 5 : 1.1;
    this.animate(dt);
    this.group.position.y = -Math.max(0, this.dieT - keep) * (this.def.boss ? 1.2 : 1.6);
    return this.dieT < keep + (this.def.boss ? 3 : 0.9);
  }
}

