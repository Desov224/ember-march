export type Quality = 'low' | 'medium' | 'high';
export interface Settings { lang: string; quality: Quality; volume: number; nick: string; cls: string; hideCode: boolean }

const KEY = 'ember-march-settings';
/** Телефон начинает со средней графики: без свечения, зато ровно и не греется */
const phone = matchMedia('(hover: none) and (pointer: coarse)').matches;
const defaults: Settings = { lang: 'ru', quality: phone ? 'medium' : 'high', volume: 0.6, nick: '', cls: 'swordsman', hideCode: true };

function load(): Settings { try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...defaults }; } }
export const settings = load();
export function save(patch: Partial<Settings>) { Object.assign(settings, patch); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* приватный режим */ } }
