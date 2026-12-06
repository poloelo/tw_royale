// Formes géométriques (coordonnées monde). Couleur du propriétaire bien visible.
import type { Graphics } from 'pixi.js';
import { CONFIG, type ArmyView, type BuildingView } from '@tdr/shared';

export const darken = (c: number, f: number) =>
  (Math.round(((c >> 16) & 255) * f) << 16) | (Math.round(((c >> 8) & 255) * f) << 8) | Math.round((c & 255) * f);

export function drawBuilding(g: Graphics, b: BuildingView, color: number, alpha = 1) {
  const dark = darken(color, 0.45);
  const line = { width: 3, color: dark, alpha };
  const { x, y, r } = b;
  switch (b.kind) {
    case 'castle': {
      const h = r * 0.78;
      g.rect(x - h, y - h, h * 2, h * 2).fill({ color, alpha }).stroke(line);
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        g.circle(x + dx * h, y + dy * h, r * 0.3).fill({ color, alpha }).stroke(line);
      }
      g.rect(x - h * 0.45, y - h * 0.45, h * 0.9, h * 0.9).fill({ color: dark, alpha });
      for (let l = 0; l <= b.level; l++) g.circle(x - 10 + l * 10, y, 3.2).fill({ color: 0xffffff, alpha });
      break;
    }
    case 'village': {
      g.poly([x - r * 0.75, y - r * 0.05, x, y - r * 0.85, x + r * 0.75, y - r * 0.05, x + r * 0.75, y + r * 0.7, x - r * 0.75, y + r * 0.7])
        .fill({ color, alpha }).stroke(line);
      g.rect(x - r * 0.18, y + r * 0.2, r * 0.36, r * 0.5).fill({ color: dark, alpha });
      break;
    }
    case 'field': {
      g.roundRect(x - r * 0.95, y - r * 0.7, r * 1.9, r * 1.4, 4).fill({ color: 0xd9c46a, alpha }).stroke({ width: 4, color, alpha });
      for (let k = -2; k <= 2; k++) g.moveTo(x - r * 0.8, y + k * r * 0.24).lineTo(x + r * 0.8, y + k * r * 0.24).stroke({ width: 2, color: 0xa89040, alpha });
      break;
    }
    case 'market': {
      g.poly([x - r, y + r * 0.6, x - r * 0.8, y - r * 0.2, x, y - r * 0.85, x + r * 0.8, y - r * 0.2, x + r, y + r * 0.6]).fill({ color, alpha }).stroke(line);
      g.poly([x - r * 0.3, y + r * 0.6, x, y - r * 0.85, x + r * 0.3, y + r * 0.6]).fill({ color: 0xffffff, alpha: 0.55 * alpha });
      g.circle(x, y + r * 0.15, r * 0.22).fill({ color: 0xffd23f, alpha });
      break;
    }
    case 'tower': {
      g.circle(x, y, r).fill({ color, alpha }).stroke(line);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        g.rect(x + Math.cos(a) * r * 0.75 - 3, y + Math.sin(a) * r * 0.75 - 3, 6, 6).fill({ color: dark, alpha });
      }
      g.circle(x, y, r * 0.35).fill({ color: dark, alpha });
      break;
    }
    case 'wall': {
      const t = CONFIG.wall.thickness;
      g.moveTo(b.x, b.y).lineTo(b.x2, b.y2).stroke({ width: t + 4, color: dark, alpha, cap: 'round' });
      g.moveTo(b.x, b.y).lineTo(b.x2, b.y2).stroke({ width: t, color: 0x9d9a92, alpha, cap: 'round' });
      g.moveTo(b.x, b.y).lineTo(b.x2, b.y2).stroke({ width: 3, color, alpha });
      if (b.gate) {
        const mx = (b.x + b.x2) / 2, my = (b.y + b.y2) / 2;
        const len = Math.hypot(b.x2 - b.x, b.y2 - b.y) || 1;
        const ux = (b.x2 - b.x) / len, uy = (b.y2 - b.y) / len;
        g.moveTo(mx - ux * 18, my - uy * 18).lineTo(mx + ux * 18, my + uy * 18).stroke({ width: t + 2, color: 0x8a5a2b, alpha });
      }
      break;
    }
  }
}

export function hpBar(g: Graphics, x: number, y: number, w: number, frac: number, scale: number) {
  const h = 5 / scale;
  g.rect(x - w / 2, y, w, h).fill(0x000000);
  g.rect(x - w / 2, y, w * frac, h).fill(frac > 0.5 ? 0x6be36b : frac > 0.25 ? 0xffc23d : 0xff4d4d);
}

/** Armée : petit groupe de points, nombre selon l'effectif. */
export function drawArmy(g: Graphics, a: Pick<ArmyView, 'x' | 'y' | 'r' | 'count'>, color: number, alpha = 1) {
  const dark = darken(color, 0.4);
  g.circle(a.x, a.y, a.r).fill({ color, alpha: 0.12 * alpha }).stroke({ width: 1.5, color, alpha: 0.5 * alpha });
  const n = Math.max(1, Math.min(28, Math.round(Math.sqrt(a.count) * 1.7)));
  const dot = Math.max(2.6, a.r * 0.17);
  for (let i = 0; i < n; i++) {
    const rr = n === 1 ? 0 : a.r * 0.78 * Math.sqrt((i + 0.5) / n);
    const ang = i * 2.39996;
    g.circle(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr, dot).fill({ color, alpha }).stroke({ width: 1, color: dark, alpha });
  }
}
