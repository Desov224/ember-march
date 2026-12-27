import '@fontsource/alegreya/cyrillic-800.css';
import '@fontsource/alegreya/latin-800.css';
import '@fontsource/alegreya-sans/cyrillic-500.css';
import '@fontsource/alegreya-sans/cyrillic-700.css';
import '@fontsource/alegreya-sans/cyrillic-800.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/alegreya-sans/latin-800.css';
import '@fontsource/alegreya-sans/cyrillic-900.css';
import '@fontsource/alegreya-sans/latin-900.css';
import './style.css';
import type { ClassId } from '../../shared/config/classes';
import { CLASS_IDS } from '../../shared/config/classes';
import type { ServerMsg } from '../../shared/protocol';
import { sound } from './audio';
import { Game, uiScale } from './game';
import { t } from './i18n';
import { Net } from './net';
import { loadAssets } from './render/assets';
import { save, settings } from './settings';
import { h } from './ui/dom';
import { initCursor } from './ui/cursor';
import { canFull, goFull, keepAwake, touch } from './touch';
import { Hud } from './ui/hud';
import { icon } from './ui/icons';
import { lobbyScreen, menuScreen, resultScreen, settingsScreen, type LobbyMsg } from './ui/screens';

const ui = document.getElementById('ui')!;
const layer = h('div', { css: { inset: '0' } }), modal = h('div', { css: { inset: '0' } });
const gear = h('div.corner', {}, canFull() ? h('button.gear.tc', { html: icon('full'), onclick: () => void goFull(true) }) : null, h('button.gear', { html: icon('gear'), onclick: () => toggleSettings() }));
ui.append(layer, gear, modal);

touch.init(document.getElementById('view')!);
const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('overlay') as HTMLCanvasElement, settings.quality);
initCursor(document.getElementById('view')!);
const net = new Net();
sound.volume = settings.volume;

const fit = () => { ui.style.setProperty('zoom', String(uiScale())); };
addEventListener('resize', fit); fit();

let load = 0, busy = false, error = '', me = 0;
let room = new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || null;
let lobby: LobbyMsg | null = null, level: (ServerMsg & { t: 'level' }) | null = null, result: (ServerMsg & { t: 'result' }) | null = null;
const upgrades = new Map<number, Record<string, number>>();
const myClass = (): ClassId => (CLASS_IDS.includes(settings.cls as ClassId) ? (settings.cls as ClassId) : 'swordsman');

function setUrl(code: string | null) { history.replaceState(null, '', code ? `?room=${code}` : location.pathname); room = code; }

function render() {
  document.documentElement.lang = settings.lang; document.title = t('title');
  gear.lastElementChild!.setAttribute('aria-label', t('set.title')); gear.querySelector('.tc')?.setAttribute('aria-label', t('set.full'));
  keepAwake(!!lobby);
  if (level && game.hud) { layer.replaceChildren(game.hud.root); return; }
  if (load >= 1) game.showCamp(lobby?.players ?? []);
  if (!lobby) {
    layer.replaceChildren(menuScreen({
      room, error, busy, load,
      onCreate: (n) => { void goFull(); busy = true; error = ''; net.create(n, myClass()); render(); },
      onJoin: (c, n) => { void goFull(); busy = true; error = ''; net.join(c, n, myClass()); render(); },
      onOwn: () => { setUrl(null); error = ''; render(); },
    }));
    return;
  }
  const host = lobby.host === me;
  if (result) { layer.replaceChildren(resultScreen(result, host, () => net.send({ t: 'again' }), leave)); return; }
  layer.replaceChildren(...lobbyScreen({
    lobby, me, onClass: (c) => { save({ cls: c }); net.send({ t: 'cls', cls: c }); }, onReady: (v) => { void goFull(); net.send({ t: 'ready', v }); }, onStart: () => { void goFull(); net.send({ t: 'start' }); }, onKick: (pid) => net.send({ t: 'kick', pid }), onLeave: leave, redraw: render,
  }));
}

function toMenu(err = '') { lobby = null; level = null; result = null; game.hud = null; busy = false; error = err; upgrades.clear(); modal.replaceChildren(); render(); }
function leave() { net.leave(); setUrl(null); toMenu(); }

function toggleSettings() {
  if (modal.childElementCount) { modal.replaceChildren(); return; }
  modal.replaceChildren(settingsScreen({ inRoom: !!lobby, onClose: () => modal.replaceChildren(), onLeave: leave, onQuality: (q) => game.setQuality(q), onLang: () => { if (level) buildHud(); render(); } }));
}
addEventListener('keydown', (e) => { if (e.code === 'Escape' && (level || modal.childElementCount)) toggleSettings(); });

function buildHud() {
  if (!level) return;
  const mine = level.players.find((p) => p.pid === me);
  if (!mine) return;
  game.hud = new Hud(mine, level.players, level.index, level.total, (id, i) => net.send({ t: 'pick', id, i }));
  game.hud.upgrades(upgrades.get(me) ?? {});
}

let offer: { m: ServerMsg & { t: 'offer' }; at: number } | null = null;
const showOffer = () => { if (offer) game.hud?.offer(offer.m.id, offer.m.options, offer.m.time - (performance.now() - offer.at) / 1000, offer.m.queued); };

net.onMessage = (m) => {
  switch (m.t) {
    case 'welcome': me = m.pid; busy = false; error = ''; setUrl(m.code); game.resetInput(); break;
    case 'lobby': {
      lobby = m;
      if (m.phase === 'lobby') { level = null; result = null; game.hud = null; upgrades.clear(); offer = null; }
      if (!level) render();
      break;
    }
    case 'level':
      if (!level) upgrades.clear();
      level = m; result = null;
      game.enterLevel(m, me); buildHud(); render(); showOffer();
      break;
    case 's': game.snapshot(m); break;
    case 'offer': offer = { m, at: performance.now() }; showOffer(); break;
    case 'offerEnd': if (offer?.m.id === m.id) offer = null; game.hud?.closeOffer(m.id); sound.play('pick'); break;
    case 'upgrades': upgrades.set(m.pid, m.list); if (m.pid === me) game.hud?.upgrades(m.list); break;
    case 'result': result = m; level = null; offer = null; game.hud = null; sound.play(m.win ? 'win' : 'lose'); modal.replaceChildren(); render(); break;
    case 'err': toMenu(t(`err.${m.code}`)); if (m.code === 'no_room' || m.code === 'kicked') setUrl(null); render(); break;
  }
};
net.onStatus = (s) => { if (s === 'dead') toMenu(t('err.dead')); else game.hud?.connection(s === 'lost'); };
game.sendInput = (c) => net.send({ t: 'i', s: c.seq, m: [c.mx, c.mz], a: [c.ax, c.az], b: c.b });
game.onQualityDrop = (q) => save({ quality: q });
setInterval(() => { game.ping = net.ping; }, 500);
Object.assign(window, { __game: game, __net: net });

render();
void loadAssets((k) => { load = Math.min(k, 0.999); const b = layer.querySelector<HTMLElement>('.bar > i'); if (b) b.style.width = `${load * 100}%`; }).then(() => {
  // Имя, набранное во время загрузки, не теряется
  const typed = layer.querySelector<HTMLInputElement>('.menu input')?.value; if (typed) save({ nick: typed });
  load = 1; render(); game.start();
  // Обновили страницу посреди забега: возвращаемся сами
  const s = Net.saved();
  if (s && s.code === room && settings.nick) { busy = true; net.join(s.code, settings.nick, myClass()); render(); }
});
