// Помощник для ручной проверки: вставьте в консоль браузера на сервере, запущенном с DEV_CHEATS=1.
// Управляет игрой через те же клавиши и мышь, что и человек.
(() => {
  const S = (ms) => new Promise((r) => setTimeout(r, ms));
  const K = (c, on = true) => dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c }));
  const g = window.__game, view = document.getElementById('view');
  const D = (cmd, n) => window.__net.send({ t: 'dev', cmd, n });
  const held = new Set();
  const hold = (want) => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) { const w = want.has(k); if (w !== held.has(k)) { K(k, w); w ? held.add(k) : held.delete(k); } } };
  const stat = () => { const s = g.frames.at(-1)?.snap; return JSON.stringify({ ...g.debug(), L: s?.L, hp: s?.P.map((p) => p.slice(4, 8)) }); };
  const start = async (cls = 0, nick = 'Стример') => {
    for (let i = 0; i < 50 && !document.querySelector('.btn.main:not(:disabled)'); i++) await S(200);
    const i = document.querySelector('.menu input');
    if (i) { i.value = nick; document.querySelector('.btn.main').click(); await S(700); }
    document.querySelectorAll('.classes button')[cls]?.click(); await S(300);
  };
  // Обход стен: волна от цели по сетке 1 м, шаг в сторону убывания
  const route = (tx, tz, x, z) => {
    const geo = g.geo, b = geo.bounds, w = Math.ceil(b.x1 - b.x0) + 2, h = Math.ceil(b.z1 - b.z0) + 2;
    const at = (px, pz) => Math.round(pz - b.z0) * w + Math.round(px - b.x0);
    if (route.geo !== geo) {
      route.geo = geo;
      route.free = Array.from({ length: w * h }, (_, i) => { const px = b.x0 + (i % w), pz = b.z0 + Math.floor(i / w); return geo.dist(px, pz) < -0.5 && !geo.obstacles.some((o) => Math.hypot(o.x - px, o.z - pz) < (o.r || 3) + 0.5); });
    }
    const from = at(x, z), D = new Int32Array(w * h).fill(-1), q = [at(tx, tz)];
    D[q[0]] = 0;
    for (let i = 0; i < q.length && D[from] < 0; i++) for (const d of [1, -1, w, -w]) { const n = q[i] + d; if (n >= 0 && n < D.length && D[n] < 0 && (route.free[n] || n === from)) { D[n] = D[q[i]] + 1; q.push(n); } }
    let c = from;
    for (let k = 0; k < 3; k++) for (const d of [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1]) if (D[c + d] >= 0 && D[c + d] < D[c]) { c += d; break; }
    return c === from ? [tx, tz] : [b.x0 + (c % w), b.z0 + Math.floor(c / w)];
  };
  let on = false;
  const pilot = async (sec, range = 2, fight = true) => {
    on = true;
    const end = performance.now() + sec * 1000;
    let n = 0;
    while (on && performance.now() < end) {
      await S(50); n++;
      const s = g.frames.at(-1)?.snap, me = g.pred;
      if (!s || !me) continue;
      let tx, tz, best = 1e9;
      if (s.L.s === 'portal') { [tx, tz] = g.geo.def.portal; best = Math.hypot(tx - me.x, tz - me.z); }
      else for (const u of s.U) if (!(u[6] & (16 | 128))) { const d = Math.hypot(u[2] - me.x, u[3] - me.z); if (d < best) { best = d; [tx, tz] = [u[2], u[3]]; } }
      const fallen = s.P.find((p) => p[0] !== g.meEid && p[6] & 1 && !(p[6] & 16));
      if (fallen) { [tx, tz] = [fallen[1], fallen[2]]; best = Math.hypot(tx - me.x, tz - me.z); }
      const want = new Set();
      if (tx !== undefined) {
        const [x, y] = g.over.project(g.camera, tx, 0.6, tz);
        dispatchEvent(new PointerEvent('pointermove', { clientX: Math.max(5, Math.min(innerWidth - 5, x)), clientY: Math.max(5, Math.min(innerHeight - 5, y)) }));
        const [gx, gz] = best > 5 ? route(tx, tz, me.x, me.z) : [tx, tz], gl = best > 5 ? Math.hypot(gx - me.x, gz - me.z) || 1 : best;
        const dx = gx - me.x, dz = gz - me.z, sx = dx - dz, sy = -dx - dz, sgn = fallen ? (best > 1.5 ? 1 : 0) : s.L.s === 'portal' || best > range ? 1 : best < range * 0.5 ? -1 : 0;
        const side = Math.sin(n / 13) * 0.7;
        const ax = (sx * sgn) / gl + (fallen ? 0 : side), ay = (sy * sgn) / gl - (fallen ? 0 : side);
        if (ax > 0.4) want.add('KeyD'); if (ax < -0.4) want.add('KeyA'); if (ay > 0.4) want.add('KeyW'); if (ay < -0.4) want.add('KeyS');
        if (fight && best < range + 3) {
          view.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: x, clientY: y }));
          if (n % 20 === 0) { K('KeyQ'); K('KeyQ', false); }
          if (n % 33 === 0) { K('KeyE'); K('KeyE', false); }
          if (n % 47 === 0) { K('KeyR'); K('KeyR', false); }
        } else dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
        if (n % 90 === 0) { K('Space'); K('Space', false); }
      }
      hold(want);
      if (n % 16 === 0) K('Digit1');
    }
    hold(new Set()); dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
  };
  Object.assign(window, { S, K, D, stat, start, pilot, stop: () => { on = false; } });
})();
