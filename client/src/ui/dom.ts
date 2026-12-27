type Child = Node | string | null | undefined | false;
/** Маленький помощник вместо фреймворка: h('div.panel', {onclick}, ...дети) */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props: Record<string, unknown> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name) as HTMLElementTagNameMap[K];
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (k === 'html') e.innerHTML = v as string;
    else if (k === 'css') for (const [p, x] of Object.entries(v as Record<string, string>)) e.style.setProperty(p, x);
    else if (k in e) (e as unknown as Record<string, unknown>)[k] = v;
    else e.setAttribute(k, String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
