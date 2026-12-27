import { randomBytes } from 'node:crypto';
import type { WebSocket } from 'ws';
import type { ClassId } from '../shared/config/classes';
import { GAME } from '../shared/config/game';
import { LEVELS } from '../shared/config/levels';
import type { ClientMsg, ErrorCode, PlayerResult, RoomPhase, ServerMsg } from '../shared/protocol';
import { isClassId, World } from './sim/world';

export interface Member {
  pid: number; token: string; ip: string; nick: string; cls: ClassId;
  ready: boolean; ws: WebSocket | null; inRun: boolean; leftAt: number;
}

const TICK = 1 / GAME.tickRate;
/** Сколько мс держим место в лобби, если игрок перезагрузил страницу */
const LOBBY_HOLD = 15_000;
const DEV = process.env.DEV_CHEATS === '1';

export const cleanNick = (v: unknown): string =>
  typeof v === 'string' ? v.normalize('NFC').replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, GAME.nickMax) : '';

export class Room {
  readonly members = new Map<number, Member>();
  phase: RoomPhase = 'lobby';
  world: World | null = null;
  private host = 0;
  private nextPid = 1;
  private readonly banned = new Set<string>();
  private last: (ServerMsg & { t: 'result' }) | null = null;
  emptySince = Date.now();

  constructor(readonly code: string, readonly max: number) {}

  get online() { let n = 0; for (const m of this.members.values()) if (m.ws) n++; return n; }

  // ───────────── Вход и выход ─────────────

  join(ws: WebSocket, nick: string, cls: ClassId, ip: string, token?: string): Member | ErrorCode {
    let m = token ? [...this.members.values()].find((x) => x.token === token) : undefined;
    if (m) {
      const old = m.ws;
      m.ws = ws;
      old?.close(4001, 'replaced');
    } else {
      if (this.banned.has(ip) || (token && this.banned.has(token))) return 'kicked';
      if (this.members.size >= this.max) return 'full';
      const names = new Set([...this.members.values()].map((x) => x.nick));
      let name = nick;
      for (let i = 2; names.has(name); i++) name = `${nick.slice(0, GAME.nickMax - 2)} ${i}`;
      m = { pid: this.nextPid++, token: randomBytes(16).toString('hex'), ip, nick: name, cls, ready: false, ws, inRun: false, leftAt: 0 };
      this.members.set(m.pid, m);
    }
    if (!this.host || !this.members.get(this.host)?.ws) this.host = m.pid;
    this.send(m, { t: 'welcome', code: this.code, pid: m.pid, token: m.token });
    this.lobby();
    if (this.phase === 'playing' && m.inRun && this.world) {
      this.world.setPresent(m.pid, true);
      this.send(m, this.levelMsg());
      for (const p of this.world.players.values()) this.send(m, { t: 'upgrades', pid: p.pid, list: Object.fromEntries(p.upgrades) });
      const p = this.world.players.get(m.pid);
      if (p?.offer) this.send(m, { t: 'offer', id: p.offer.id, options: p.offer.options, time: Math.max(0.5, p.offer.deadline - this.world.T), queued: p.pending });
    } else if (this.phase === 'result' && m.inRun && this.last) this.send(m, this.last);
    return m;
  }

  /** Соединение закрылось; место сохраняется на случай переподключения */
  disconnect(m: Member, ws: WebSocket) {
    if (m.ws !== ws) return;
    m.ws = null; m.leftAt = Date.now(); m.ready = false;
    if (m.inRun) this.world?.setPresent(m.pid, false);
    if (!this.online) this.emptySince = Date.now();
    this.pickHost();
    this.lobby();
  }

  remove(m: Member) {
    if (m.inRun) this.world?.setPresent(m.pid, false);
    this.members.delete(m.pid);
    m.ws = null;
    if (!this.online) this.emptySince = Date.now();
    this.pickHost();
    this.lobby();
  }

  private pickHost() {
    if (this.members.get(this.host)?.ws) return;
    this.host = [...this.members.values()].find((x) => x.ws)?.pid ?? this.host;
  }

  // ───────────── Сообщения ─────────────

  handle(m: Member, msg: ClientMsg) {
    const w = this.world, isHost = m.pid === this.host;
    switch (msg.t) {
      case 'i':
        if (w && m.inRun && validInput(msg)) w.input(m.pid, { seq: msg.s, mx: msg.m[0], mz: msg.m[1], ax: msg.a[0], az: msg.a[1], b: msg.b & 31 });
        break;
      case 'pick': w?.pick(m.pid, msg.id, msg.i); break;
      case 'cls':
        if (this.phase === 'lobby' && isClassId(msg.cls)) { m.cls = msg.cls; m.ready = false; this.lobby(); }
        break;
      case 'ready':
        if (this.phase === 'lobby') { m.ready = msg.v === true; this.lobby(); }
        break;
      case 'start': if (isHost) this.start(); break;
      case 'again':
        if (isHost && this.phase === 'result') this.toLobby();
        break;
      case 'kick': {
        const v = this.members.get(msg.pid);
        if (!isHost || !v || v === m) break;
        this.banned.add(v.token);
        // За прокси или в одной сети адрес общий: по нему блокируем, только если он чужой
        if (v.ip !== m.ip && ![...this.members.values()].some((x) => x !== v && x.ip === v.ip)) this.banned.add(v.ip);
        const ws = v.ws;
        this.send(v, { t: 'err', code: 'kicked' });
        this.remove(v);
        ws?.close(4003, 'kicked');
        break;
      }
      case 'dev': if (DEV) w?.dev(m.pid, String(msg.cmd), Number(msg.n) || 0); break;
    }
  }

  private start() {
    if (this.phase !== 'lobby') return;
    const on = [...this.members.values()].filter((m) => m.ws);
    if (on.some((m) => m.pid !== this.host && !m.ready)) return;
    this.phase = 'playing';
    const w = new World(randomBytes(4).readUInt32LE(), {
      level: () => this.broadcast(this.levelMsg()),
      offer: (p) => this.sendTo(p.pid, { t: 'offer', id: p.offer!.id, options: p.offer!.options, time: GAME.choiceTime, queued: p.pending }),
      offerEnd: (p, id, picked) => this.sendTo(p.pid, { t: 'offerEnd', id, picked }),
      upgrades: (p) => this.broadcast({ t: 'upgrades', pid: p.pid, list: Object.fromEntries(p.upgrades) }),
      result: (win) => this.finish(win),
    });
    this.world = w;
    for (const m of this.members.values()) {
      m.inRun = !!m.ws; m.ready = false;
      if (m.inRun) w.addPlayer(m.pid, m.nick, m.cls);
    }
    this.lobby();
    w.start();
  }

  private finish(win: boolean) {
    const w = this.world!, players: PlayerResult[] = w.results();
    this.last = { t: 'result', win, time: Math.round(w.T), levelIndex: w.levelIndex, players };
    this.flush();
    this.phase = 'result';
    this.broadcast(this.last);
    this.world = null;
    this.lobby();
  }

  private toLobby() {
    this.phase = 'lobby'; this.world = null; this.last = null;
    for (const m of [...this.members.values()]) { m.inRun = false; m.ready = false; if (!m.ws) this.members.delete(m.pid); }
    this.lobby();
  }

  // ───────────── Такт ─────────────

  update() {
    const w = this.world;
    if (w && this.online) {
      w.step(TICK);
      if (this.world && w.tick % GAME.snapshotEvery === 0) this.flush();
    }
  }

  /** Раз в секунду: освобождает места тех, кто не вернулся */
  housekeeping(now: number) {
    for (const m of [...this.members.values()]) {
      if (m.ws) continue;
      const hold = m.inRun && this.phase === 'playing' ? GAME.reconnectTime * 1000 : LOBBY_HOLD;
      if (now - m.leftAt > hold) this.remove(m);
    }
    if (this.phase === 'playing' && ![...this.members.values()].some((m) => m.inRun)) this.toLobby();
  }

  private flush() {
    const w = this.world!;
    // Общая часть сериализуется один раз на комнату, личная дописывается каждому
    const body = JSON.stringify(w.snapshot()).slice(0, -1);
    for (const m of this.members.values()) {
      if (!m.ws || !m.inRun) continue;
      if (m.ws.bufferedAmount > 4_000_000) { m.ws.terminate(); continue; }
      m.ws.send(`${body},"me":${JSON.stringify(w.me(m.pid))}}`);
    }
  }

  private levelMsg(): ServerMsg {
    const w = this.world!;
    return { t: 'level', index: w.levelIndex, total: LEVELS.length, seed: w.seed, time: Math.round(w.T), players: [...w.players.values()].map((p) => ({ eid: p.eid, pid: p.pid, nick: p.nick, cls: p.cls })) };
  }

  private lobby() {
    this.broadcast({
      t: 'lobby', code: this.code, phase: this.phase, host: this.host, max: this.max,
      players: [...this.members.values()].map((m) => ({ pid: m.pid, nick: m.nick, cls: m.cls, ready: m.ready, online: !!m.ws, inRun: m.inRun })),
    }, true);
  }

  private broadcast(msg: ServerMsg, all = false) {
    const s = JSON.stringify(msg);
    for (const m of this.members.values()) if (m.ws && (all || m.inRun)) m.ws.send(s);
  }
  private sendTo(pid: number, msg: ServerMsg) { const m = this.members.get(pid); if (m) this.send(m, msg); }
  private send(m: Member, msg: ServerMsg) { m.ws?.send(JSON.stringify(msg)); }
}

function validInput(m: { s: unknown; m: unknown; a: unknown; b: unknown }): boolean {
  const pair = (v: unknown, lim: number) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= lim);
  return Number.isSafeInteger(m.s) && pair(m.m, 1.01) && pair(m.a, 1000) && Number.isInteger(m.b);
}
