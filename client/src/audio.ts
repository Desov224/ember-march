/** Звуки синтезируются на лету: файлов нет, лицензий тоже. */
type Wave = OscillatorType | 'noise';
interface Tone { w: Wave; f: [number, number]; d: number; v: number; at?: number; lp?: number }

const S: Record<string, Tone[]> = {
  slash: [{ w: 'noise', f: [2600, 700], d: 0.13, v: 0.2 }],
  arrow: [{ w: 'noise', f: [3800, 1500], d: 0.08, v: 0.14 }, { w: 'triangle', f: [620, 240], d: 0.09, v: 0.12 }],
  fire: [{ w: 'noise', f: [900, 260], d: 0.22, v: 0.22 }, { w: 'sawtooth', f: [240, 90], d: 0.16, v: 0.07 }],
  soul: [{ w: 'sine', f: [520, 190], d: 0.22, v: 0.16 }, { w: 'triangle', f: [780, 300], d: 0.16, v: 0.07 }],
  whirl: [{ w: 'noise', f: [600, 2600], d: 0.32, v: 0.26 }],
  boom: [{ w: 'sine', f: [130, 36], d: 0.45, v: 0.5 }, { w: 'noise', f: [800, 110], d: 0.4, v: 0.3 }],
  ice: [{ w: 'triangle', f: [1900, 900], d: 0.3, v: 0.13 }, { w: 'triangle', f: [2700, 1400], d: 0.24, v: 0.09, at: 0.05 }, { w: 'noise', f: [5200, 2200], d: 0.26, v: 0.1 }],
  dark: [{ w: 'sawtooth', f: [150, 60], d: 0.4, v: 0.13, lp: 700 }, { w: 'sine', f: [330, 110], d: 0.4, v: 0.2 }],
  zap: [{ w: 'square', f: [1700, 240], d: 0.09, v: 0.06 }, { w: 'noise', f: [5200, 1800], d: 0.1, v: 0.12 }],
  cry: [{ w: 'sawtooth', f: [150, 235], d: 0.55, v: 0.2, lp: 900 }, { w: 'sawtooth', f: [226, 352], d: 0.5, v: 0.12, lp: 1200, at: 0.04 }, { w: 'noise', f: [300, 1200], d: 0.4, v: 0.14 }],
  gale: [{ w: 'noise', f: [500, 3600], d: 0.4, v: 0.3 }, { w: 'triangle', f: [880, 160], d: 0.3, v: 0.16 }, { w: 'sine', f: [140, 50], d: 0.3, v: 0.3 }],
  hit: [{ w: 'noise', f: [1300, 320], d: 0.06, v: 0.13 }],
  crit: [{ w: 'noise', f: [2300, 420], d: 0.09, v: 0.18 }, { w: 'square', f: [420, 170], d: 0.08, v: 0.05 }],
  hurt: [{ w: 'sawtooth', f: [230, 100], d: 0.17, v: 0.15, lp: 900 }, { w: 'noise', f: [700, 220], d: 0.12, v: 0.17 }],
  dodge: [{ w: 'noise', f: [600, 2000], d: 0.17, v: 0.13 }],
  levelup: [523, 659, 784, 1047].map((f, i) => ({ w: 'triangle' as const, f: [f, f] as [number, number], d: 0.3, v: 0.15, at: i * 0.08 })),
  pick: [{ w: 'triangle', f: [660, 660], d: 0.12, v: 0.15 }, { w: 'triangle', f: [990, 990], d: 0.24, v: 0.15, at: 0.08 }],
  heal: [{ w: 'sine', f: [560, 900], d: 0.22, v: 0.13 }],
  portal: [392, 494, 587].map((f, i) => ({ w: 'sine' as const, f: [f, f * 1.01] as [number, number], d: 0.85, v: 0.13, at: i * 0.14 })),
  down: [{ w: 'sawtooth', f: [320, 60], d: 0.75, v: 0.17, lp: 1000 }],
  roar: [{ w: 'sawtooth', f: [120, 44], d: 1.15, v: 0.32, lp: 520 }, { w: 'noise', f: [520, 130], d: 1.05, v: 0.3 }],
  win: [523, 659, 784, 1047, 1319].map((f, i) => ({ w: 'triangle' as const, f: [f, f] as [number, number], d: 0.65, v: 0.17, at: i * 0.13 })),
  lose: [392, 330, 262, 196].map((f, i) => ({ w: 'triangle' as const, f: [f, f * 0.98] as [number, number], d: 0.7, v: 0.16, at: i * 0.22 })),
  ui: [{ w: 'triangle', f: [540, 680], d: 0.07, v: 0.08 }],
  warn: [{ w: 'square', f: [440, 440], d: 0.15, v: 0.06 }, { w: 'square', f: [440, 440], d: 0.15, v: 0.06, at: 0.25 }],
};

class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private readonly last = new Map<string, number>();
  private vol = 0.6;

  constructor() {
    const wake = () => {
      if (!this.ctx) {
        this.ctx = new AudioContext(); this.out = this.ctx.createGain(); this.out.gain.value = this.vol;
        const c = this.ctx.createDynamicsCompressor(); this.out.connect(c).connect(this.ctx.destination);
        this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      void this.ctx.resume();
    };
    // Телефоны разрешают звук только после того, как палец отпустили
    for (const e of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(e, wake);
  }

  set volume(v: number) { this.vol = v; if (this.ctx) this.out.gain.value = v; }

  /** gap не даёт десяткам одинаковых звуков слиться в шум */
  play(name: string, gain = 1, gap = 0.05) {
    const c = this.ctx;
    if (!c || !this.vol || gain < 0.03) return;
    const now = c.currentTime;
    if (now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    const det = 0.94 + Math.random() * 0.12;
    for (const t of S[name] ?? []) {
      const at = now + (t.at ?? 0), g = c.createGain(), f0 = t.f[0] * det, f1 = t.f[1] * det;
      g.gain.setValueAtTime(t.v * gain, at); g.gain.exponentialRampToValueAtTime(0.0008, at + t.d);
      let src: AudioScheduledSourceNode, tail: AudioNode;
      const flt = c.createBiquadFilter();
      if (t.w === 'noise') {
        const b = c.createBufferSource(); b.buffer = this.noise; b.loop = true; src = b;
        flt.type = 'bandpass'; flt.Q.value = 0.8; flt.frequency.setValueAtTime(f0, at); flt.frequency.exponentialRampToValueAtTime(f1, at + t.d); tail = b.connect(flt);
      } else {
        const o = c.createOscillator(); o.type = t.w; o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + t.d); src = o;
        flt.type = 'lowpass'; flt.frequency.value = t.lp ?? 9000; tail = o.connect(flt);
      }
      tail.connect(g).connect(this.out);
      src.start(at); src.stop(at + t.d + 0.02);
    }
  }
}
export const sound = new Sound();
