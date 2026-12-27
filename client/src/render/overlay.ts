import * as THREE from 'three';
import { clamp } from '../../../shared/util';

interface Num { x: number; y: number; z: number; text: string; color: string; size: number; t: number; dx: number }

/** Плоский слой поверх сцены: имена, полосы здоровья, числа урона, указатели. */
export class Overlay {
  private readonly g: CanvasRenderingContext2D;
  private readonly v = new THREE.Vector3();
  private nums: Num[] = [];
  private w = 0; private h = 0;
  /** Во сколько раз крупнее рисовать подписи на больших экранах */
  scale = 1;

  constructor(private readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }

  resize(w: number, h: number) {
    const k = Math.min(devicePixelRatio, 2);
    this.w = w; this.h = h; this.canvas.width = w * k; this.canvas.height = h * k; this.g.setTransform(k, 0, 0, k, 0, 0);
  }

  number(x: number, y: number, z: number, text: string, color: string, size: number) {
    if (this.nums.length > 90) this.nums.shift();
    this.nums.push({ x: x + (Math.random() - 0.5) * 0.7, y, z, text, color, size, t: 0, dx: (Math.random() - 0.5) * 34 });
  }

  clear() { this.nums = []; this.g.clearRect(0, 0, this.w, this.h); }
  begin() { this.g.clearRect(0, 0, this.w, this.h); this.g.textAlign = 'center'; this.g.textBaseline = 'middle'; this.g.lineJoin = 'round'; }

  project(cam: THREE.Camera, x: number, y: number, z: number): [number, number, boolean] {
    this.v.set(x, y, z).project(cam);
    return [(this.v.x * 0.5 + 0.5) * this.w, (-this.v.y * 0.5 + 0.5) * this.h, this.v.z < 1];
  }

  text(s: string, x: number, y: number, size: number, color: string, weight = 700) {
    size *= this.scale;
    const g = this.g;
    g.font = `${weight} ${size}px "Alegreya Sans", sans-serif`; g.lineWidth = Math.max(3, size / 4.2); g.strokeStyle = 'rgba(18,12,40,.92)';
    g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
  }

  /** Полоса с круглыми краями. cells делит её на деления, как в аркадах */
  bar(x: number, y: number, w: number, h: number, k: number, color: string, cells = 0) {
    w *= this.scale; h *= this.scale;
    const g = this.g;
    const l = x - w / 2, b = Math.max(1.5, h * 0.22), v = w * clamp(k, 0, 1), box = (px: number, py: number, pw: number, ph: number, r: number) => { g.beginPath(); g.roundRect(px, py, pw, ph, r); g.fill(); };
    g.fillStyle = 'rgba(18,12,40,.92)'; box(l - b, y - b, w + b * 2, h + b * 2, h * 0.5);
    g.fillStyle = color; box(l, y, v, h, Math.min(h * 0.32, v / 2));
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(l + 1, y + h * 0.12, Math.max(0, v - 2), h * 0.26);
    g.fillStyle = 'rgba(18,12,40,.6)'; for (let i = 1; i < cells; i++) g.fillRect(l + (w * i) / cells - 0.7, y, 1.4, h);
  }

  circle(x: number, y: number, r: number, k: number, color: string) {
    const g = this.g;
    g.lineWidth = 7; g.strokeStyle = 'rgba(8,14,18,.8)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    g.lineWidth = 5; g.strokeStyle = color; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); g.stroke();
  }

  /** Стрелка у края экрана к цели, которой не видно */
  pointer(cam: THREE.Camera, fx: number, fz: number, x: number, z: number, color: string) {
    const [sx, sy] = this.project(cam, x, 1, z), m = 70;
    if (sx > m && sx < this.w - m && sy > m && sy < this.h - 130) return;
    const [cx, cy] = this.project(cam, fx, 1, fz), a = Math.atan2(sy - cy, sx - cx), r = Math.min(this.w, this.h) * 0.3, g = this.g;
    g.save(); g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.rotate(a);
    g.beginPath(); g.moveTo(17, 0); g.lineTo(-9, -12); g.lineTo(-3, 0); g.lineTo(-9, 12); g.closePath();
    g.lineWidth = 5; g.strokeStyle = 'rgba(8,14,18,.8)'; g.stroke(); g.fillStyle = color; g.fill(); g.restore();
  }

  numbers(cam: THREE.Camera, dt: number) {
    this.nums = this.nums.filter((n) => (n.t += dt) < 0.85);
    for (const n of this.nums) {
      const k = n.t / 0.85, [x, y, ok] = this.project(cam, n.x, n.y, n.z);
      if (!ok) continue;
      this.g.globalAlpha = Math.min(1, (1 - k) * 2.6);
      this.text(n.text, x + n.dx * k, y - 46 * (1 - (1 - k) ** 2), n.size * (n.t < 0.1 ? 0.7 + n.t * 6 : 1.3 - Math.min(0.3, (n.t - 0.1) * 2)) * 1.12, n.color, 900);
    }
    this.g.globalAlpha = 1;
  }
}
