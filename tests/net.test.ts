/** Настоящий сервер и настоящие WebSocket-клиенты. Запуск: npm run test:net */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import { CLASS_IDS, type ClassId } from '../shared/config/classes';
import { LEVELS } from '../shared/config/levels';
import { PF, type ClientMsg, type PlayerResult, type ServerMsg, type Snapshot } from '../shared/protocol';
import { PROTOCOL } from '../shared/protocol';
import { Bot } from './bot';

const PORT = 3900 + Math.floor(Math.random() * 90);
const SPEED = 14;
const URL = `ws://127.0.0.1:${PORT}/ws`;
const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  env: { ...process.env, PORT: String(PORT), SIM_SPEED: String(SPEED), DEV_CHEATS: '1', MAX_PLAYERS: '4' }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise<void>((ok, no) => { server.stdout!.on('data', (d) => { if (String(d).includes('http')) ok(); }); server.on('exit', () => no(new Error('сервер упал'))); });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(cond: () => unknown, what: string, ms = 8000) {
  const t = Date.now();
  while (!cond()) { if (Date.now() - t > ms) throw new Error(`не дождались: ${what}`); await wait(10); }
}

class Client {
  ws!: WebSocket; pid = 0; token = ''; code = ''; err = ''; snaps = 0; bytes = 0;
  lobby: (ServerMsg & { t: 'lobby' }) | null = null;
  level: (ServerMsg & { t: 'level' }) | null = null;
  result: { win: boolean; players: PlayerResult[] } | null = null;
  snap: Snapshot | null = null;
  offer: (ServerMsg & { t: 'offer' }) | null = null;
  upgrades = new Map<number, Record<string, number>>();
  levels: number[] = []; auto = false; closed = 0;
  bot: Bot;
  constructor(readonly nick: string, readonly cls: ClassId) { this.bot = new Bot(cls); }
  async open() {
    this.ws = new WebSocket(URL);
    this.ws.on('message', (d) => this.on(JSON.parse(String(d)), (d as Buffer).length));
    this.ws.on('close', (c) => { this.closed = c; });
    await new Promise((r, j) => { this.ws.once('open', r); this.ws.once('error', j); });
    return this;
  }
  send(m: ClientMsg) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  private on(m: ServerMsg, size: number) {
    if (m.t === 'welcome') { this.pid = m.pid; this.token = m.token; this.code = m.code; }
    else if (m.t === 'lobby') this.lobby = m;
    else if (m.t === 'err') this.err = m.code;
    else if (m.t === 'upgrades') this.upgrades.set(m.pid, m.list);
    else if (m.t === 'result') { this.result = m; this.level = null; }
    else if (m.t === 'offer') { this.offer = m; if (this.auto) setTimeout(() => this.send({ t: 'pick', id: m.id, i: 0 }), 40); }
    else if (m.t === 'level') { this.level = m; this.levels.push(m.index); this.bot.setLevel(m.index, m.seed); this.bot.eid = m.players.find((p) => p.pid === this.pid)!.eid; }
    else if (m.t === 's') {
      this.snap = m; this.snaps++; this.bytes += size;
      if (this.auto && this.level) for (let k = 0; k < 2; k++) { const c = this.bot.think(m); this.send({ t: 'i', s: c.seq, m: [c.mx, c.mz], a: [c.ax, c.az], b: c.b }); }
    }
  }
}

let failed = 0;
async function test(name: string, fn: () => Promise<void>) {
  const t = Date.now();
  try { await fn(); console.log(`✓ ${name} (${Date.now() - t} мс)`); } catch (e) { failed++; console.error(`✗ ${name}\n`, e); }
}
async function party() {
  const cs = await Promise.all(CLASS_IDS.map((c, i) => new Client(`Зритель${i + 1}`, c).open()));
  cs[0].send({ t: 'create', v: PROTOCOL, nick: cs[0].nick, cls: cs[0].cls });
  await until(() => cs[0].code, 'создание комнаты');
  for (const c of cs.slice(1)) { c.send({ t: 'join', v: PROTOCOL, code: cs[0].code, nick: c.nick, cls: c.cls }); await until(() => c.pid, 'вход'); }
  return cs;
}

await Promise.all([
  test('лобби: лимит мест, готовность, права ведущего, кик, неверный код', async () => {
    const cs = await party(), [host, a, b] = cs;
    await until(() => cs.every((c) => c.lobby?.players.length === 4), 'четверо в лобби у всех');
    const extra = await new Client('Лишний', 'mage').open();
    extra.send({ t: 'join', v: PROTOCOL, code: host.code, nick: 'Лишний', cls: 'mage' }); await until(() => extra.err === 'full', 'отказ: полно');
    extra.err = ''; extra.send({ t: 'create', v: PROTOCOL - 1, nick: 'x', cls: 'mage' }); await until(() => extra.err === 'outdated', 'отказ: старая страница');
    extra.err = ''; extra.send({ t: 'join', v: PROTOCOL, code: 'ZZZZZ', nick: 'x', cls: 'mage' }); await until(() => extra.err === 'no_room', 'отказ: нет комнаты');
    host.send({ t: 'start' }); a.send({ t: 'start' }); a.send({ t: 'kick', pid: host.pid }); await wait(150);
    assert.equal(host.lobby!.phase, 'lobby', 'без готовности и без прав не стартует');
    host.send({ t: 'kick', pid: b.pid }); await until(() => b.err === 'kicked' && host.lobby!.players.length === 3, 'кик');
    a.ws.close(); await until(() => host.lobby!.players.some((p) => !p.online), 'отключение видно');
    cs.forEach((c) => c.ws.close()); extra.ws.close();
  }),
  test('4 клиента: переподключение в бою, 15 уровней, результат, повторный забег и поражение', async () => {
    const cs = await party(), [host] = cs;
    for (const c of cs) c.auto = true;
    for (const c of cs.slice(1)) c.send({ t: 'ready', v: true });
    await until(() => host.lobby!.players.filter((p) => p.ready).length === 3, 'готовность');
    host.send({ t: 'start' });
    await until(() => cs.every((c) => c.snap), 'снимки у всех');
    assert.ok(cs.every((c) => c.level!.seed === host.level!.seed && c.snap!.P.length === 4));

    // Мусор и попытки обмана не ломают сервер и не дают преимуществ
    const c1 = cs[1];
    c1.ws.send('{{{'); c1.ws.send('null'); c1.ws.send('{"t":"i","s":1e9,"m":[99,0],"a":[0,0],"b":1}'); c1.ws.send('{"t":"pick","id":"x","i":-1}');

    // Обрыв связи и возврат с тем же токеном
    await wait(400);
    const old = cs[3], oldEid = old.bot.eid; old.auto = false; old.ws.close();
    await until(() => host.snap!.P.find((p) => p[0] === oldEid)![6] & PF.absent, 'игрок помечен отсутствующим');
    const back = await new Client(old.nick, old.cls).open(); back.auto = true;
    back.send({ t: 'join', v: PROTOCOL, code: host.code, nick: old.nick, cls: old.cls, token: old.token });
    await until(() => back.level && back.snap, 'возврат в забег');
    assert.equal(back.bot.eid, oldEid); cs[3] = back;

    await until(() => cs.every((c) => c.result), 'конец забега', 120_000);
    assert.ok(host.result!.win, `ожидалась победа, уровни ${host.levels}`);
    assert.deepEqual(host.levels, [...LEVELS.keys()]);
    assert.ok(host.result!.players.every((p) => p.damage > 0 && p.level > 5 && Object.keys(p.upgrades).length > 0));
    assert.ok(cs.every((c) => c.upgrades.size === 4), 'улучшения союзников видны всем');
    console.log(`  трафик: ~${(host.bytes / host.snaps / 1024).toFixed(2)} КБ на снимок, ~${((host.bytes / host.snaps) * 15 / 1024).toFixed(0)} КБ/с на игрока`);

    cs[1].send({ t: 'again' }); await wait(100); assert.equal(host.lobby!.phase, 'result', 'новый забег запускает только ведущий');
    for (const c of cs) { c.result = null; c.levels = []; c.auto = false; }
    host.send({ t: 'again' }); await until(() => cs.every((c) => c.lobby!.phase === 'lobby'), 'возврат в лобби');
    for (const c of cs.slice(1)) c.send({ t: 'ready', v: true });
    await until(() => host.lobby!.players.filter((p) => p.ready).length === 3, 'готовность 2');
    host.send({ t: 'start' }); await until(() => cs.every((c) => c.level), 'второй забег');
    await until(() => host.snap!.T < 50 && host.snap!.T > 5, 'второй забег идёт с нуля');
    assert.ok(host.snap!.P.every((p) => p[7] === 1), 'прокачка сброшена');
    for (const c of cs) c.send({ t: 'dev', cmd: 'hurt', n: 99999 });
    await until(() => cs.every((c) => c.result && !c.result.win), 'поражение');
    cs.forEach((c) => c.ws.close());
  }),
]);
server.kill();
process.exit(failed ? 1 : 0);
