import { settings } from '../settings';
import { en } from './en';
import { ru, type Key } from './ru';

/** Новый язык: скопируйте en.ts, переведите и добавьте сюда. */
export const LANGS: Record<string, Record<Key, string>> = { ru, en };

export function t(key: Key | (string & {}), params?: Record<string, string | number>): string {
  const s = LANGS[settings.lang]?.[key as Key] ?? ru[key as Key] ?? key;
  return params ? s.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? '')) : s;
}
