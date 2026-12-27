import { CLASS_IDS, classDef, type AbilityDef, type ClassId } from '../../../shared/config/classes';
import { GAME } from '../../../shared/config/game';
import { LEVELS } from '../../../shared/config/levels';
import { UPGRADE_BY_ID } from '../../../shared/config/upgrades';
import type { StatKey, Stats } from '../../../shared/config/stats';
import type { PlayerResult, ServerMsg } from '../../../shared/protocol';
import { sound } from '../audio';
import { LANGS, t } from '../i18n';
import { save, settings, type Quality } from '../settings';
import { h } from './dom';
import { ABILITY_ICON, icon } from './icons';

const ico = (name: string) => h('span.ico', { html: icon(name) });
const num = (v: number) => v.toLocaleString(settings.lang);
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function upgradeChip(id: string, n: number) {
  const u = UPGRADE_BY_ID.get(id);
  if (!u) return null;
  return h(`span.up.${u.rarity}` as 'span', { html: icon(u.icon), 'data-tip': `${t(`up.${id}`)}\n${t(`up.${id}.d`)}` }, n > 1 && h('sub', {}, String(n)));
}

export interface MenuProps { room: string | null; error: string; busy: boolean; load: number; onCreate(nick: string): void; onJoin(code: string, nick: string): void; onOwn(): void }

export function menuScreen(p: MenuProps) {
  const nick = h('input.field', { value: settings.nick, maxLength: GAME.nickMax, placeholder: t('menu.nickHint'), autocomplete: 'off', spellcheck: false });
  const code = h('input.field', { maxLength: 5, placeholder: t('menu.code'), 'aria-label': t('menu.code'), autocomplete: 'off', spellcheck: false });
  const go = (f: (n: string) => void) => () => { const n = nick.value.trim(); if (!n) { nick.focus(); return; } save({ nick: n }); f(n); };
  const main = p.room ? go((n) => p.onJoin(p.room!, n)) : go((n) => p.onCreate(n));
  const ready = p.load >= 1 && !p.busy;
  const form = h('form.panel', { onsubmit: (e: Event) => { e.preventDefault(); if (ready) main(); } },
    h('label', {}, t('menu.nick'), nick),
    p.load < 1
      ? h('div', {}, t('menu.loading'), h('div.bar', {}, h('i', { css: { width: `${p.load * 100}%` } })))
      : h('button.btn.main', { type: 'submit', disabled: !ready }, p.busy ? t('menu.connecting') : p.room ? t('menu.joinRoom', { code: p.room }) : t('menu.create')),
    p.room
      ? h('button.btn', { type: 'button', onclick: p.onOwn }, t('menu.other'))
      : h('div.row', {}, code, h('button.btn', { type: 'button', disabled: !ready, onclick: go((n) => { const c = code.value.trim().toUpperCase(); if (c) p.onJoin(c, n); else code.focus(); }) }, t('menu.join'))),
    p.error ? h('p.err', { role: 'alert' }, p.error) : null);
  return h('div.menu', {}, h('h1', {}, t('title')), h('p.tag', {}, t('tagline', { n: GAME.maxPlayers, l: LEVELS.length })), form, h('p.keys', {}, h('span.pc', {}, t('menu.controls')), h('span.tc', {}, t('menu.touch'))));
}

export type LobbyMsg = ServerMsg & { t: 'lobby' };
export interface LobbyProps { lobby: LobbyMsg; me: number; onClass(c: ClassId): void; onReady(v: boolean): void; onStart(): void; onKick(pid: number): void; onLeave(): void; redraw(): void }

export function abilityText(cls: ClassId, a: AbilityDef) {
  const d = classDef(cls);
  return t(`ab.${a.id}.d`, { dmg: Math.round((d.base.damage ?? 10) * a.damage), n: a.count ?? 0, tick: a.tick ?? 0, dur: a.duration ?? 0, pow: Math.round((a.power ?? 0) * 100), guard: Math.round((a.guard ?? 0) * 100), heal: Math.round((a.heal ?? 0) * 100) });
}

/** Атрибуты для показа: ключ, число знаков, доля в процентах */
const ATTRS: [StatKey, number, boolean][] = [['maxHp', 0, false], ['damage', 1, false], ['speed', 2, false], ['armor', 1, true], ['regen', 1, false], ['attackSpeed', 1, true], ['critChance', 1, true], ['critMult', 0, true], ['cdr', 1, true], ['area', 1, true], ['minionDamage', 0, true], ['minionHp', 0, true]];
const attrName = (k: StatKey) => t(`stat.${k === 'maxHp' ? 'hp' : k}`);
const attrNum = (v: number, digits: number, pct: boolean) => `${(pct ? v * 100 : v).toLocaleString(settings.lang, { maximumFractionDigits: digits })}${pct ? '%' : ''}`;

/** Что изменилось между двумя наборами характеристик: «Здоровье +12» */
export const attrGains = (a: Stats, b: Stats) => ATTRS.filter(([k]) => b[k] - a[k] > 1e-6).map(([k, d, pct]) => h('span', {}, `${attrName(k)} `, h('b', {}, `+${attrNum(b[k] - a[k], Math.max(d, 1), pct)}`)));

/** Строки окна атрибутов: значение сейчас и прибавка за следующий уровень */
export const attrRows = (cls: ClassId, now: Stats, next: Stats) => ATTRS.filter(([k]) => !k.startsWith('minion') || classDef(cls).minion).flatMap(([k, d, pct]) => [h('dt', {}, attrName(k)), h('dd', {}, attrNum(now[k], d, pct)), h('dd.up1', {}, next[k] - now[k] > 1e-6 ? `+${attrNum(next[k] - now[k], Math.max(d, 1), pct)}` : '')]);

function classPanel(cls: ClassId, onClass: (c: ClassId) => void, locked: boolean) {
  const d = classDef(cls), max = { maxHp: 190, damage: 24, speed: 7.5 };
  const stat = (k: 'maxHp' | 'damage' | 'speed', label: string) => [h('span', {}, label), h('div.bar', {}, h('i', { css: { width: `${((d.base[k] ?? 0) / max[k]) * 100}%` } })), h('b', {}, String(d.base[k]))];
  const ab = (a: AbilityDef, key: string) => h('div', {}, ico(ABILITY_ICON[a.id]), h('p', {}, h('kbd.pc', {}, key), ' ', h('b', {}, t(`ab.${a.id}`)), key !== t('ab.attack') ? ` ${t('ab.cd', { n: a.cooldown })}` : '', h('br'), abilityText(cls, a)));
  return h('div.picker.panel', { css: { '--c': d.color } },
    h('div.classes', { role: 'group', 'aria-label': t('lobby.choose') }, ...CLASS_IDS.map((c) => h(`button${c === cls ? '.on' : ''}` as 'button', { css: { '--c': classDef(c).color }, disabled: locked, 'aria-pressed': c === cls, onclick: () => { sound.play('ui'); onClass(c); } }, h('span', { html: icon(ABILITY_ICON[c]) }), t(`class.${c}`)))),
    h('div.about', {},
      h('div.top', {}, h('div', {}, h('h2', {}, t(`class.${cls}`)), h('p', {}, t(`class.${cls}.d`))), h('div.stats', {}, ...stat('maxHp', t('stat.hp')), ...stat('damage', t('stat.damage')), ...stat('speed', t('stat.speed')))),
      h('div.abil', {}, ab(d.attack, t('ab.attack')), ab(d.q, 'Q'), ab(d.e, 'E'), ab(d.r, 'R'), h('div', {}, ico(ABILITY_ICON[d.passive.id]), h('p', {}, h('b', {}, t(`ps.${d.passive.id}`)), ` ${t('ab.passive').toLowerCase()}`, h('br'), t(`ps.${d.passive.id}.d`)))),
      h('p.growth', {}, h('b', {}, `${t('attr.per')}: `), ATTRS.filter(([k]) => d.growth[k]).map(([k, dg, pct]) => `${attrName(k).toLowerCase()} +${attrNum(d.growth[k]!, Math.max(dg, 1), pct)}`).join(', '))));
}

export function lobbyScreen(p: LobbyProps): HTMLElement[] {
  const { lobby, me } = p, mine = lobby.players.find((x) => x.pid === me), host = lobby.host === me, running = lobby.phase !== 'lobby';
  if (!mine) return [];
  const link = `${location.origin}${location.pathname}?room=${lobby.code}`, hidden = settings.hideCode;
  const slots = [...lobby.players.map((x) => h(`div.slot${x.ready || x.pid === lobby.host ? '.ready' : ''}` as 'div', { css: { '--c': classDef(x.cls).color } }, ico(ABILITY_ICON[x.cls]),
    h('div', {}, h('b', {}, x.nick), h('small', {}, `${t(`class.${x.cls}`)}, ${(!x.online ? t('lobby.offline') : x.pid === lobby.host ? t('lobby.host') : t(x.ready ? 'lobby.ready' : 'lobby.notReady')).toLowerCase()}${x.pid === me ? ` (${t('lobby.you')})` : ''}`)),
    host && x.pid !== me ? h('button.btn.small', { onclick: () => p.onKick(x.pid) }, t('lobby.kick')) : null)),
  ...Array.from({ length: Math.max(0, lobby.max - lobby.players.length) }, () => h('div.slot.empty', {}, h('span.ico'), h('span', {}, t('lobby.slot'))))];
  const wait = lobby.players.some((x) => x.online && !x.ready && x.pid !== lobby.host);
  const copy = h('button.btn.small', { onclick: async () => {
    try { await navigator.clipboard.writeText(link); } catch { const i = h('input', { value: link }); document.body.append(i); i.select(); document.execCommand('copy'); i.remove(); }
    copy.textContent = t('lobby.copied'); setTimeout(() => { copy.textContent = t('lobby.copy'); }, 1600);
  } }, t('lobby.copy'));
  return [
    h('aside.party.panel', {}, h('h2', {}, t('lobby.party')), ...slots,
      host ? h('button.btn.main', { disabled: wait || running, onclick: p.onStart }, wait ? t('lobby.waitReady') : t('lobby.start'))
        : running ? null : h(`button.btn${mine.ready ? '' : '.main'}` as 'button', { onclick: () => p.onReady(!mine.ready) }, t(mine.ready ? 'lobby.unready' : 'lobby.beReady')),
      !host && !running && mine.ready ? h('p', {}, t('lobby.waitHost')) : null,
      h('div.invite', {}, h('b', {}, t('lobby.invite')), h('code', {}, hidden ? `••••• (${t('lobby.hidden')})` : link),
        h('div.row', {}, copy, h('button.btn.small', { onclick: () => { save({ hideCode: !hidden }); p.redraw(); } }, t(hidden ? 'lobby.show' : 'lobby.hide')), h('button.btn.small', { onclick: p.onLeave }, t('lobby.leave'))))),
    classPanel(mine.cls, p.onClass, running),
    ...(running ? [h('div.running.panel', {}, t('lobby.running'))] : []),
  ];
}

export function resultScreen(r: ServerMsg & { t: 'result' }, host: boolean, onAgain: () => void, onLeave: () => void) {
  const cols = ['damage', 'kills', 'taken', 'healed', 'revives', 'downs'] as const;
  const best = (k: (typeof cols)[number], v: number) => r.players.length > 1 && v > 0 && ['damage', 'kills', 'healed', 'revives'].includes(k) && v === Math.max(...r.players.map((p) => p[k]));
  const row = (p: PlayerResult) => h('tr', { css: { '--c': classDef(p.cls).color } }, h('td', {}, p.nick, h('small', {}, `${t(`class.${p.cls}`)}, ${t('hud.level', { n: p.level })}`)),
    ...cols.map((k) => h(`td${best(k, p[k]) ? '.best' : ''}` as 'td', {}, num(p[k]))), h('td', {}, h('div.ups', {}, ...Object.entries(p.upgrades).map(([id, n]) => upgradeChip(id, n)))));
  return h('div.veil', {}, h(`div.result.panel${r.win ? '' : '.lose'}` as 'div', {},
    h('div', {}, h('h1', {}, t(r.win ? 'res.win' : 'res.lose')), h('p', {}, r.win ? t('res.winSub', { time: mmss(r.time) }) : t('res.loseSub', { n: r.levelIndex + 1, name: t(`level.${LEVELS[r.levelIndex].id}`), time: mmss(r.time) }))),
    h('div.scroll', {}, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, t('res.player')), ...cols.map((k) => h('th', {}, t(`res.${k}`))), h('th', {}, t('res.build')))), h('tbody', {}, ...[...r.players].sort((a, b) => b.damage - a.damage).map(row)))),
    h('div.row', {}, host ? h('button.btn.main', { onclick: onAgain }, t('res.again')) : h('p', {}, t('res.wait')), h('button.btn', { onclick: onLeave }, t('lobby.leave')))));
}

export function settingsScreen(o: { inRoom: boolean; onClose(): void; onLeave(): void; onQuality(q: Quality): void; onLang(): void }) {
  const draw = () => {
    const seg = <T extends string>(list: [T, string][], cur: string, pick: (v: T) => void) => h('div.seg', {}, ...list.map(([v, label]) => h(`button.btn${v === cur ? '.on' : ''}` as 'button', { 'aria-pressed': v === cur, onclick: () => { pick(v); box.replaceChildren(...draw()); } }, label)));
    return [h('h2', {}, t('set.title')),
      h('div', {}, h('p', {}, t('set.quality')), seg<Quality>([['low', t('set.low')], ['medium', t('set.medium')], ['high', t('set.high')]], settings.quality, (q) => { save({ quality: q }); o.onQuality(q); })),
      h('label', {}, t('set.volume'), h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(settings.volume), oninput: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); save({ volume: v }); sound.volume = v; sound.play('ui'); } })),
      h('div', {}, h('p', {}, t('set.lang')), seg(Object.entries(LANGS).map(([k, l]) => [k, l['lang.name']]), settings.lang, (l) => { save({ lang: l }); o.onLang(); })),
      h('div.row', {}, h('button.btn.main', { onclick: o.onClose }, t('set.close')), o.inRoom ? h('button.btn', { onclick: o.onLeave }, t('set.leave')) : null)];
  };
  const box = h('div.settings.panel', { role: 'dialog', 'aria-label': t('set.title') });
  box.append(...draw());
  return h('div.veil', { onclick: (e: Event) => { if (e.target === e.currentTarget) o.onClose(); } }, box);
}
