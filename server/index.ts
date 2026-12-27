import { randomInt } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { GAME } from '../shared/config/game';
import { PROTOCOL, type ClientMsg, type ErrorCode } from '../shared/protocol';
import { cleanNick, Room, type Member } from './room';
import { isClassId } from './sim/world';
import { serveStatic } from './static';

const env = process.env;
const PORT = Number(env.PORT ?? 7777);
const MAX_PLAYERS = Math.max(1, Number(env.MAX_PLAYERS ?? GAME.maxPlayers));
const MAX_ROOMS = Number(env.MAX_ROOMS ?? 50);
/** Через запятую, например https://game.example.com. Пусто: разрешены все. */
const ORIGINS = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
/** Ускорение симуляции, только для автотестов */
const SIM_SPEED = Math.max(1, Math.min(20, Number(env.SIM_SPEED ?? 1)));

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, here.endsWith('dist') ? 'client' : '../dist/client');
const rooms = new Map<string, Room>();

const http = createServer((req, res) => {
  if (req.url === '/healthz') { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, rooms: rooms.size })); return; }
  void serveStatic(root, req, res);
});

const wss = new WebSocketServer({
  server: http, path: '/ws', maxPayload: 2048,
  verifyClient: ({ origin }: { origin: string }) => !ORIGINS.length || ORIGINS.includes(origin),
});

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newCode() {
  for (;;) {
    const code = Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    if (!rooms.has(code)) return code;
  }
}

const ipOf = (req: IncomingMessage) =>
  (env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress || '';

const alive = new WeakSet<WebSocket>();

wss.on('connection', (ws, req) => {
  const ip = ipOf(req);
  let room: Room | null = null, me: Member | null = null;
  let budget = 200, refill = Date.now();
  alive.add(ws);
  ws.on('pong', () => alive.add(ws));
  ws.on('error', () => ws.terminate());
  const fail = (code: ErrorCode) => ws.send(JSON.stringify({ t: 'err', code }));

  ws.on('message', (raw) => {
    // Ограничение частоты: обычный клиент шлёт около 30 сообщений в секунду
    const now = Date.now();
    budget = Math.min(200, budget + ((now - refill) / 1000) * 90 * SIM_SPEED); refill = now;
    if (--budget < 0) { if (budget < -400) ws.terminate(); return; }

    let msg: ClientMsg;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'ping') { ws.send(JSON.stringify({ t: 'pong', c: Number(msg.c) || 0 })); return; }
    if (msg.t === 'create' || msg.t === 'join') {
      if (me) return;
      if (msg.v !== PROTOCOL) { fail('outdated'); return; }
      const nick = cleanNick(msg.nick), cls = isClassId(msg.cls) ? msg.cls : 'swordsman';
      if (!nick) { fail('bad_nick'); return; }
      let target: Room | undefined;
      if (msg.t === 'create') {
        if (rooms.size >= MAX_ROOMS) { fail('server_full'); return; }
        target = new Room(newCode(), MAX_PLAYERS);
        rooms.set(target.code, target);
      } else target = rooms.get(String(msg.code).toUpperCase());
      if (!target) { fail('no_room'); return; }
      const r = target.join(ws, nick, cls, ip, msg.t === 'join' && typeof msg.token === 'string' ? msg.token : undefined);
      if (typeof r === 'string') { fail(r); return; }
      room = target; me = r;
      return;
    }
    if (!room || !me || me.ws !== ws) return;
    if (msg.t === 'leave') { room.remove(me); room = me = null; return; }
    try { room.handle(me, msg); } catch (e) { console.error(`[${room.code}]`, e); }
  });
  ws.on('close', () => { if (room && me) room.disconnect(me, ws); });
});

// Главный цикл с накоплением времени: таймеры Windows неточны, а шаг симуляции должен быть постоянным
let prev = performance.now(), acc = 0;
const STEP = 1000 / GAME.tickRate;
setInterval(() => {
  const now = performance.now();
  acc = Math.min(acc + now - prev, 250); prev = now;
  while (acc >= STEP) {
    acc -= STEP;
    for (let k = 0; k < SIM_SPEED; k++) for (const r of rooms.values()) {
      try { r.update(); } catch (e) { console.error(`[${r.code}] ошибка симуляции`, e); }
    }
  }
}, 8);

setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    r.housekeeping(now);
    if (!r.online && now - r.emptySince > 120_000) rooms.delete(code);
  }
}, 1000);

setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.has(ws)) { ws.terminate(); continue; }
    alive.delete(ws); ws.ping();
  }
}, 15_000);

// Ошибки http-сервера ws пересылает в wss, поэтому слушаем там
wss.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') console.error(`Порт ${PORT} занят другой программой. Задайте свободный, например: $env:PORT = "${PORT + 1}"; npm start`);
  else console.error(e);
  process.exit(1);
});
http.listen(PORT, () => {
  console.log(`Пепельный поход: http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) console.log(`  в локальной сети: http://${a.address}:${PORT}`);
});

const shutdown = () => { for (const ws of wss.clients) ws.close(1012, 'restart'); http.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
