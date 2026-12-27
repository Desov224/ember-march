import { BOSSES } from '../../../shared/config/bosses';
import { classDef, type ClassId } from '../../../shared/config/classes';
import { ENEMY_IDS, enemyDef, type EnemyId } from '../../../shared/config/enemies';
import { LEVELS } from '../../../shared/config/levels';
import { UPGRADE_BY_ID } from '../../../shared/config/upgrades';
import { PF, UF, type MeState, type Snapshot } from '../../../shared/protocol';
import { t } from '../i18n';
import { touch } from '../touch';
import { h } from './dom';
import { ABILITY_ICON, icon } from './icons';
import { heroStats } from '../../../shared/config/hero';
import { abilityText, attrGains, attrRows, mmss, upgradeChip } from './screens';

export interface RosterEntry { eid: number; pid: number; nick: string; cls: ClassId }

const set = (e: HTMLElement, v: string) => { if (e.textContent !== v) e.textContent = v; };

/** Боевой интерфейс. Узлы создаются один раз, дальше меняются только значения. */
export class Hud {
  readonly root = h('div.hud', { css: { inset: '0' } });
  private readonly title = h('h3'); private readonly goalText = h('span'); private readonly goal = h('p.goal', {}, h('span.ico', { html: icon('skull') }), this.goalText);
  private readonly bossBox: HTMLElement; private readonly bossBar = h('i'); private readonly bossText = h('p'); private readonly bossLine = h('div.bar', {}, this.bossBar); private bossId = '';
  private readonly mates = h('div.mates'); private readonly build = h('div.build');
  private readonly hp = h('i'); private readonly hpLag = h('i.lag'); private readonly hpText = h('b');
  private readonly xp = h('i'); private readonly lvl = h('span'); private readonly extra = h('span'); private readonly info = h('div.info');
  private readonly skills: { el: HTMLElement; num: HTMLElement; was: number }[] = [];
  private readonly fallen: HTMLElement; private readonly fallBar = h('i'); private readonly fallHint = h('p');
  private readonly lost = h('div.running.panel', {}, t('hud.lost'));
  private readonly mateEls = new Map<number, { el: HTMLElement; bar: HTMLElement; lv: HTMLElement }>();
  private static showAttrs = false;
  private readonly attrs = h('div.attrs.panel', { hidden: !Hud.showAttrs });
  private list: [string, number][] = []; private lv = 0;
  private offerEl: HTMLElement | null = null;
  private offerEnds = 0; private offerTotal = 1; private offerId = 0; private offerAt = 0;

  constructor(readonly me: RosterEntry, readonly roster: RosterEntry[], levelIndex: number, total: number, private readonly onPick: (id: number, i: number) => void) {
    const d = classDef(me.cls);
    this.bossBox = h('div.boss', { hidden: true }, this.bossText, this.bossLine);
    const skill = (key: string, ic: string, tip: string, small = false) => {
      const n = h('em'), el = h(`div.skill${small ? '.s' : ''}` as 'div', { html: icon(ic), title: tip, 'data-skill': this.skills.length }, h('i'), n, h('kbd', {}, key));
      this.skills.push({ el, num: n, was: 0 });
      return el;
    };
    this.fallen = h('div.fallen', { hidden: true }, h('h2', {}, t('hud.down')), this.fallHint, h('div.bar', {}, this.fallBar));
    this.root.append(this.fallen, h('div.stage', {}, h('div.xp', {}, h('div', {}, this.xp), this.lvl), this.title, this.goal, this.bossBox), this.mates, this.build,
      h('div.deck', { css: { '--c': d.color } }, h('div.skills', {}, skill(t('ab.attack'), ABILITY_ICON[d.attack.id], abilityText(me.cls, d.attack)), skill('Q', ABILITY_ICON[d.q.id], abilityText(me.cls, d.q)), skill('E', ABILITY_ICON[d.e.id], abilityText(me.cls, d.e)), skill('R', ABILITY_ICON[d.r.id], abilityText(me.cls, d.r)), skill(t('ab.dodge'), 'dodge', '', true)),
        h('div', {}, h('div.hp', {}, this.hpLag, this.hp, this.hpText)), h('div.lvl', {}, this.extra, h('span.tab', { onclick: () => this.toggleAttrs() }, h('kbd.pc', {}, 'Tab'), ` ${t('attr.tab')}`))), this.attrs, this.info, h('div.turn', {}, t('touch.turn')), this.lost);
    this.attrs.onclick = () => this.toggleAttrs();
    this.lost.hidden = true;
    for (const r of roster) if (r.eid !== me.eid) {
      const bar = h('i'), lv = h('small'), el = h('div.mate', { css: { '--c': classDef(r.cls).color } }, h('div.n', {}, h('span', {}, r.nick), lv), h('div.bar', {}, bar));
      this.mates.append(el); this.mateEls.set(r.eid, { el, bar, lv });
    }
    this.level(levelIndex, total);
  }

  level(i: number, total: number) { this.title.textContent = `${t('hud.stage', { n: i + 1, m: total })}. ${t(`level.${LEVELS[i].id}`)}`; }
  connection(lost: boolean) { this.lost.hidden = !lost; }

  toggleAttrs() { Hud.showAttrs = !Hud.showAttrs; this.attrs.hidden = !Hud.showAttrs; this.drawAttrs(); }
  private stats(level: number) { return heroStats(this.me.cls, level, this.list); }
  private drawAttrs() {
    if (this.attrs.hidden || !this.lv) return;
    this.attrs.replaceChildren(h('h4', {}, `${t('attr.title')}, ${t('hud.level', { n: this.lv })}`), h('dl', {}, ...attrRows(this.me.cls, this.stats(this.lv), this.stats(this.lv + 1))), h('small', {}, t('attr.hint')), h('div.chips.tc', {}, ...this.list.map(([id, n]) => upgradeChip(id, n))));
  }
  /** Герой вырос: показываем, что именно прибавилось */
  private leveled(from: number, to: number) {
    this.root.querySelector('.grow')?.remove();
    const e = h('div.grow', { role: 'status' }, h('h4', {}, t('attr.up', { n: to })), h('div', {}, ...attrGains(this.stats(from), this.stats(to))));
    this.root.append(e); setTimeout(() => e.remove(), 5000);
  }

  upgrades(list: Record<string, number>) {
    this.list = Object.entries(list); this.drawAttrs();
    this.build.replaceChildren(...Object.entries(list).map(([id, n]) => upgradeChip(id, n)).filter((x) => !!x));
  }

  offer(id: number, options: string[], time: number, queued: number) {
    this.closeOffer();
    this.offerId = id; this.offerTotal = Math.max(time, 1); this.offerAt = performance.now(); this.offerEnds = this.offerAt + time * 1000;
    this.offerEl = h('div.offer', { css: { position: 'absolute' } }, h('h2', {}, t('offer.title')), h('div.bar.time', {}, h('i')),
      h('div.cards', {}, ...options.map((o, i) => { const u = UPGRADE_BY_ID.get(o)!; return h(`button.card.${u.rarity}` as 'button', { onclick: () => this.pick(i) }, h('span.ico', { html: icon(u.icon) }), h('div', {}, h('small', {}, u.skill && h('b.skilltag', {}, t('offer.skill')), t(`rar.${u.rarity}`)), h('h3', {}, t(`up.${o}`))), h('p', {}, h('kbd.pc', {}, String(i + 1)), t(`up.${o}.d`))); })),
      h('p.hint', {}, h('span.pc', {}, t('offer.keys')), h('span.tc', {}, t('offer.tap')), t('offer.hint'), queued ? `. ${t('offer.queued', { n: queued })}` : ''));
    this.root.append(this.offerEl);
  }

  /** Случайный клик в бою не должен выбрать карту, поэтому первые доли секунды нажатия не считаются */
  pick(i: number) { if (this.offerEl && performance.now() - this.offerAt > (touch.on ? 700 : 400)) this.onPick(this.offerId, i); }
  get choosing() { return !!this.offerEl; }
  closeOffer(id?: number) { if (id === undefined || id === this.offerId) { this.offerEl?.remove(); this.offerEl = null; } }

  toast(text: string, alarm = false) {
    this.root.querySelector('.toast')?.remove();
    const e = h(`div.toast${alarm ? '.alarm' : ''}` as 'div', { css: { position: 'absolute' }, role: 'status' }, text);
    this.root.append(e); setTimeout(() => e.remove(), 2800);
  }

  update(s: Snapshot, me: MeState, ping: number) {
    const row = s.P.find((p) => p[0] === this.me.eid);
    if (!row) return;
    const share = `${Math.max(0, (row[4] / row[5]) * 100)}%`, down = !!(row[6] & PF.downed);
    this.hp.style.width = this.hpLag.style.width = share; set(this.hpText, `${row[4]} / ${row[5]}`); this.root.classList.toggle('low', row[4] / row[5] < 0.3);
    this.xp.style.width = `${(me.xp / me.xpn) * 100}%`; set(this.lvl, t('hud.level', { n: row[7] })); set(this.extra, me.mm ? t('hud.minions', { n: me.mn, m: me.mm }) : '');
    if (row[7] !== this.lv) { const was = this.lv; this.lv = row[7]; if (was && row[7] > was) this.leveled(was, row[7]); this.drawAttrs(); }
    const cds: [number, number][] = [[me.cd[0] > 0.7 ? me.cd[0] : 0, me.cm[0]], [me.cd[1], me.cm[1]], [me.cd[2], me.cm[2]], [me.cd[3], me.cm[3]], [me.dcd, me.dmax]];
    cds.forEach(([c, m], i) => {
      const k = this.skills[i];
      k.el.style.setProperty('--p', `${Math.min(100, (c / m) * 100)}%`); set(k.num, c > 0.05 ? (c >= 1 ? String(Math.ceil(c)) : c.toFixed(1)) : '');
      if (c <= 0 && k.was > 0 && i) { k.el.classList.remove('flash'); void k.el.offsetWidth; k.el.classList.add('flash'); }
      k.was = c;
    });
    this.fallen.hidden = !down;
    if (down) { const help = s.P.some((p) => p !== row && !(p[6] & (PF.downed | PF.absent))); set(this.fallHint, t(help ? 'hud.downHint' : 'hud.downSolo')); this.fallBar.style.width = `${row[8] * 100}%`; }
    for (const p of s.P) {
      const m = this.mateEls.get(p[0]);
      if (!m) continue;
      m.bar.style.width = `${(p[4] / p[5]) * 100}%`; set(m.lv, t('hud.level', { n: p[7] }));
      m.el.classList.toggle('down', !!(p[6] & PF.downed)); m.el.classList.toggle('off', !!(p[6] & PF.absent));
    }
    const boss = s.U.find((u) => enemyDef(ENEMY_IDS[u[1]]).boss), id = boss ? ENEMY_IDS[boss[1]] : '';
    this.bossBox.hidden = !boss || !!(boss[6] & UF.dormant);
    if (boss && id !== this.bossId) { this.bossId = id; this.bossLine.replaceChildren(this.bossBar, ...(BOSSES[id as EnemyId]?.phases ?? []).slice(1).map((p) => h('u', { css: { left: `${p.at * 100}%` } }))); }
    if (boss) { const im = !!(boss[6] & UF.immune); this.bossBar.style.width = `${boss[5] * 100}%`; this.bossBox.classList.toggle('immune', im); set(this.bossText, `${t(`boss.${id}`)}. ${im ? t('hud.immune') : t('hud.phase', { n: s.L.boss + 1 })}`); }
    const goal = s.L.s === 'portal' ? (s.L.portal >= 0 ? t('hud.portalIn', { n: Math.ceil(s.L.portal) }) : t('hud.portal')) : boss || s.L.s === 'done' ? '' : t('hud.enemies', { n: s.L.left });
    set(this.goalText, goal); this.goal.hidden = !goal; this.goal.classList.toggle('go', s.L.s === 'portal');
    set(this.info, `${mmss(s.L.run)}, ${t('hud.ping', { n: ping })}`);
    if (this.offerEl) (this.offerEl.querySelector('.time > i') as HTMLElement).style.width = `${Math.max(0, ((this.offerEnds - performance.now()) / 1000 / this.offerTotal) * 100)}%`;
  }
}
