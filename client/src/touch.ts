/**
 * Управление пальцами: слева плавающий джойстик, справа кнопки умений.
 * Режим включается сам от первого касания и выключается, когда двигают мышь.
 */
const STICK = 54, AIM_FROM = 16, AIM_FULL = 78;

/** Палец на кнопке. slot: 0 атака, 1..3 умения. x, y: куда тянут, длина до 1. aimed: игрок целится сам. */
export interface Drag { id: number; slot: number; ox: number; oy: number; x: number; y: number; aimed: boolean; el: Element | null }

/** Палец или перо. Всё остальное считаем мышью. */
export const byFinger = (e: PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';

class Touch {
  on = matchMedia('(hover: none) and (pointer: coarse)').matches;
  /** Джойстик: направление на экране, длина до 1 */
  readonly move = { x: 0, y: 0 };
  drag: Drag | null = null;
  /** Умение отпустили: бросаем туда, куда тянули, или в ближайшего врага */
  onCast: (d: Drag) => void = () => {};
  onDodge: () => void = () => {};
  /** Умения вокруг себя целиться не должны и срабатывают сразу */
  instant: (slot: number) => boolean = () => false;
  private active = false;
  private stick: { id: number; ox: number; oy: number } | null = null;
  private readonly base = document.createElement('div');
  private readonly knob = document.createElement('i');

  init(view: HTMLElement) {
    this.base.id = 'stick'; this.base.append(this.knob); view.after(this.base);
    this.mark();
    addEventListener('pointerdown', (e) => {
      if (!byFinger(e)) return;
      this.set(true);
      if (this.active) this.down(e, view);
    }, true);
    addEventListener('pointermove', (e) => { if (byFinger(e)) this.track(e); else if (e.movementX || e.movementY) this.set(false); });
    addEventListener('pointerup', (e) => this.up(e, true));
    addEventListener('pointercancel', (e) => this.up(e, false));
    addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); });
    // Safari увеличивает страницу щипком даже там, где это запрещено
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  /** Джойстик нужен только в бою */
  play(v: boolean) { if (v === this.active) return; this.active = v; this.reset(); this.mark(); }
  get attacking() { return this.drag?.slot === 0; }

  reset() { this.stick = null; this.move.x = this.move.y = 0; this.release(); this.draw(); }

  private set(v: boolean) { if (v === this.on) return; this.on = v; this.reset(); this.mark(); dispatchEvent(new Event('resize')); }
  private mark() { document.documentElement.classList.toggle('touch', this.on); this.base.hidden = !this.on || !this.active; }
  private release() { this.drag?.el?.classList.remove('held'); this.drag = null; }

  private down(e: PointerEvent, view: HTMLElement) {
    const el = (e.target as Element).closest?.('[data-skill]') ?? null;
    if (!el && e.target !== view) return;
    if (el || e.clientX > innerWidth * 0.5) {
      const slot = el ? Number(el.getAttribute('data-skill')) : 0;
      if (slot === 4) { this.onDodge(); return; }
      if (slot && this.instant(slot)) { this.onCast({ id: e.pointerId, slot, ox: 0, oy: 0, x: 0, y: 0, aimed: false, el }); return; }
      this.release();
      this.drag = { id: e.pointerId, slot, ox: e.clientX, oy: e.clientY, x: 0, y: 0, aimed: false, el };
      el?.classList.add('held');
    } else if (!this.stick) { this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY }; this.draw(); }
  }

  private track(e: PointerEvent) {
    const s = this.stick, d = this.drag;
    if (s?.id === e.pointerId) {
      let x = e.clientX - s.ox, y = e.clientY - s.oy; const l = Math.hypot(x, y);
      // Палец ушёл далеко: джойстик подтягивается за ним, обратный ход остаётся быстрым
      if (l > STICK * 1.5) { const k = (l - STICK * 1.5) / l; s.ox += x * k; s.oy += y * k; x -= x * k; y -= y * k; }
      const n = Math.hypot(x, y) || 1, v = Math.min(1, Math.max(0, n / STICK - 0.14) / 0.6);
      this.move.x = (x / n) * v; this.move.y = (y / n) * v; this.draw(x, y);
    } else if (d?.id === e.pointerId) {
      const x = e.clientX - d.ox, y = e.clientY - d.oy, l = Math.hypot(x, y);
      if (l > AIM_FROM) d.aimed = true;
      const k = Math.min(1, l / AIM_FULL) / (l || 1); d.x = x * k; d.y = y * k;
    }
  }

  private up(e: PointerEvent, cast: boolean) {
    if (this.stick?.id === e.pointerId) { this.stick = null; this.move.x = this.move.y = 0; this.draw(); }
    const d = this.drag;
    if (d?.id !== e.pointerId) return;
    this.release();
    if (d.slot && cast) this.onCast(d);
  }

  private draw(x = 0, y = 0) {
    const s = this.stick, k = Math.min(1, STICK / (Math.hypot(x, y) || 1));
    this.base.classList.toggle('held', !!s);
    this.base.style.left = s ? `${s.ox}px` : ''; this.base.style.top = s ? `${s.oy}px` : '';
    this.knob.style.transform = `translate(${x * k}px, ${y * k}px)`;
  }
}
export const touch = new Touch();

/** Полный экран и альбомный поворот. Работает на Android и iPad; iPhone такого не разрешает, там просто ничего не случится. */
export const canFull = () => !!document.documentElement.requestFullscreen;
export async function goFull(toggle = false) {
  if (!canFull() || (!touch.on && !toggle)) return;
  try {
    if (document.fullscreenElement) { if (toggle) await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?(o: string): Promise<void> }).lock?.('landscape');
  } catch { /* браузер не разрешил: играем как есть */ }
}

/** Экран телефона не гаснет, пока игрок ждёт в лобби или выбирает улучшение */
let lock: { release(): Promise<void> } | null = null, wanted = false;
async function hold() { try { if (wanted && !document.hidden) lock = await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<typeof lock> } }).wakeLock?.request('screen') ?? null; } catch { lock = null; } }
export function keepAwake(v: boolean) { if (v === wanted) return; wanted = v; if (v) void hold(); else { void lock?.release(); lock = null; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) void hold(); });
