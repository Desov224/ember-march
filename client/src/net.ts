import type { ClassId } from '../../shared/config/classes';
import { PROTOCOL, type ClientMsg, type ServerMsg } from '../../shared/protocol';

type Handler = (m: ServerMsg) => void;
const KEY = 'ember-march-session';

/** Соединение с сервером: переподключается само и возвращает игрока на его место. */
export class Net {
  onMessage: Handler = () => {};
  onStatus: (s: 'open' | 'lost' | 'dead') => void = () => {};
  ping = 0;
  private ws: WebSocket | null = null;
  private room: { code: string; token: string } | null = null;
  private intent: ClientMsg | null = null;
  private lostAt = 0;
  private heardAt = 0;
  private manual = false;
  private dropped: WebSocket | null = null;
  private readonly me: { nick: string; cls: ClassId } = { nick: '', cls: 'swordsman' };

  constructor() {
    setInterval(() => this.send({ t: 'ping', c: performance.now() }), 2000);
    // Телефон был свёрнут: связь могла умереть молча. Нет ответа за 2,5 секунды, значит подключаемся заново.
    document.addEventListener('visibilitychange', () => {
      const ws = this.ws, t = performance.now();
      if (document.hidden || !ws || !this.room || this.manual) return;
      this.send({ t: 'ping', c: t });
      setTimeout(() => { if (ws === this.ws && !document.hidden && this.heardAt < t) { this.lost(ws); ws.close(); } }, 2500);
    });
  }

  private url() {
    const custom = import.meta.env.VITE_SERVER_URL as string | undefined;
    return custom || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  create(nick: string, cls: ClassId) { this.begin({ t: 'create', v: PROTOCOL, nick, cls }, nick, cls); }
  join(code: string, nick: string, cls: ClassId) {
    const saved = Net.saved();
    this.begin({ t: 'join', v: PROTOCOL, code, nick, cls, token: saved?.code === code ? saved.token : undefined }, nick, cls);
  }

  /** Сессия вкладки: позволяет вернуться в забег после обновления страницы */
  static saved(): { code: string; token: string } | null {
    try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; }
  }

  private begin(intent: ClientMsg, nick: string, cls: ClassId) {
    this.me.nick = nick; this.me.cls = cls;
    this.manual = false; this.intent = intent; this.lostAt = 0;
    this.connect();
  }

  private connect() {
    this.ws?.close();
    const ws = new WebSocket(this.url());
    this.ws = ws;
    ws.onopen = () => { if (this.intent) this.send(this.intent); };
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      this.heardAt = performance.now();
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.t === 'pong') { this.ping = Math.round(performance.now() - m.c); return; }
      if (m.t === 'welcome') { this.room = { code: m.code, token: m.token }; sessionStorage.setItem(KEY, JSON.stringify(this.room)); this.lostAt = 0; this.onStatus('open'); }
      if (m.t === 'err') { this.manual = true; if (m.code === 'kicked' || m.code === 'no_room') this.forget(); }
      this.onMessage(m);
    };
    ws.onclose = () => this.lost(ws);
  }

  private lost(ws: WebSocket) {
    if (ws !== this.ws || this.manual || ws === this.dropped) return;
    this.dropped = ws;
    this.lostAt ||= Date.now();
    if (!this.room || Date.now() - this.lostAt > 90_000) { this.onStatus('dead'); return; }
    this.onStatus('lost');
    this.intent = { t: 'join', v: PROTOCOL, code: this.room.code, token: this.room.token, nick: this.me.nick, cls: this.me.cls };
    setTimeout(() => { if (ws === this.ws) this.connect(); }, 1200);
  }

  private forget() { this.room = null; sessionStorage.removeItem(KEY); }
  leave() { this.send({ t: 'leave' }); this.manual = true; this.forget(); this.ws?.close(); this.ws = null; }
  send(m: ClientMsg) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
}
