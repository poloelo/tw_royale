import type { PositionMod, PositionModKind } from '@tdr/shared';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export function setText(e: HTMLElement, text: string) {
  if (e.textContent !== text) e.textContent = text;
}

export function formatTime(ticks: number, tickRate: number): string {
  const s = Math.floor(ticks / tickRate);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Effets de position (batailles) : icône et valeur, « ⛰ ×1,3 » (montagne), « ≈ ×0,75 » (gué). */
export const MOD_ICONS: Record<PositionModKind, string> = { mountain: '⛰', ford: '≈' };
export const MOD_NAMES: Record<PositionModKind, string> = { mountain: 'montagne', ford: 'gué' };
export const modLabel = (q: PositionMod) => `${MOD_ICONS[q.kind]} ×${String(Math.round(q.mult * 100) / 100).replace('.', ',')}`;
/** Couleur d'un effet sur la carte : avantage (vert pâle) ou handicap (rouge pâle). */
export const modColor = (q: PositionMod) => (q.mult >= 1 ? 0xc9f2b0 : 0xffb9a3);
