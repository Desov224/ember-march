import { uiScale } from '../game';

/**
 * Игровой курсор. Это настоящий курсор системы с нашей картинкой, а не рисунок поверх игры,
 * поэтому он не отстаёт от руки. Светлая фигура в толстой тёмной обводке видна и на снегу, и в темноте, и во вспышках.
 */
const wrap = (body: string, size: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const INK = '#0a0f14';

/** Прицел: кольцо, четыре метки и точка. r сжимается при атаке, цвет меняется над врагом. */
const aim = (ring: string, mark: string, r: number) => {
  const shape = `<circle cx="24" cy="24" r="${r}"/><path d="M24 3v8M24 37v8M3 24h8M37 24h8"/>`;
  return `<g stroke="${INK}" stroke-width="8">${shape}</g><g stroke="${mark}" stroke-width="4">${shape}</g><circle cx="24" cy="24" r="${r}" stroke="${ring}" stroke-width="3"/><circle cx="24" cy="24" r="4.500" fill="${INK}"/><circle cx="24" cy="24" r="2.800" fill="${mark}"/>`;
};
/** Клинок-указатель для меню */
const blade = (fill: string, light: string) => `<path d="M4 4L41 18L25 24L18 41Z" stroke="${INK}" stroke-width="7"/><path d="M4 4L41 18L25 24L18 41Z" fill="${fill}" stroke="#fff" stroke-width="2.500"/><path d="M4 4L41 18L25 24Z" fill="${light}"/>`;
const text = `<path d="M17 6h14M17 42h14M24 6v36" stroke="${INK}" stroke-width="9"/><path d="M17 6h14M17 42h14M24 6v36" stroke="#ffd23c" stroke-width="4"/>`;

const ART = {
  menu: { svg: blade('#ff7a2c', '#ffc65a'), hot: 4 / 48, size: 40, back: 'auto' },
  hot: { svg: blade('#ffd23c', '#fff6c8'), hot: 4 / 48, size: 46, back: 'pointer' },
  text: { svg: text, hot: 0.5, size: 32, back: 'text' },
  aim: { svg: aim('#ffffff', '#ffd23c', 13), hot: 0.5, size: 46, back: 'crosshair' },
  foe: { svg: aim('#ffe0d8', '#ff2f22', 13), hot: 0.5, size: 50, back: 'crosshair' },
  fire: { svg: aim('#ffffff', '#ffd23c', 9), hot: 0.5, size: 46, back: 'crosshair' },
  foefire: { svg: aim('#ffe0d8', '#ff2f22', 9), hot: 0.5, size: 50, back: 'crosshair' },
} as const;
export type CursorKind = keyof typeof ART;

const cache = new Map<string, string>();
function css(kind: CursorKind, small: boolean) {
  // У края окна браузер не показывает курсоры крупнее 32 точек, поэтому там берём малый
  const a = ART[kind], size = small ? 32 : Math.min(84, Math.round(a.size * uiScale())), key = `${kind}${size}`;
  let v = cache.get(key);
  if (!v) { const p = Math.round(size * a.hot); cache.set(key, (v = `url("data:image/svg+xml,${encodeURIComponent(wrap(a.svg, size))}") ${p} ${p}, ${a.back}`)); }
  return v;
}

let edge = false, battle: CursorKind = 'menu', view: HTMLElement;
function apply() {
  const root = document.documentElement.style;
  for (const k of ['menu', 'hot', 'text'] as const) root.setProperty(`--cur-${k}`, css(k, edge));
  view.style.cursor = css(battle, edge);
}

export function initCursor(canvas: HTMLElement) {
  view = canvas;
  addEventListener('resize', apply);
  addEventListener('pointermove', (e) => {
    const m = 50 * uiScale(), near = e.clientX < m || e.clientY < m || e.clientX > innerWidth - m || e.clientY > innerHeight - m;
    if (near !== edge) { edge = near; apply(); }
  });
  apply();
}

/** Что показывать над полем боя. Стиль меняется, только когда меняется вид. */
export function battleCursor(kind: CursorKind) {
  if (kind === battle || !view) return;
  battle = kind;
  view.style.cursor = css(battle, edge);
}
