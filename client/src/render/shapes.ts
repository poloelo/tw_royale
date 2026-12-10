// Formes (coordonnées monde), style « carte dessinée » : ombre portée, trait d'encre, couleur du propriétaire
// bien visible (toits, bannières, liserés). Les villes libres ont une teinte sépia.
import type { Graphics } from 'pixi.js';
import { INK_COLOR, type ArmyView, type BuildingView } from '@tdr/shared';

export const INK = INK_COLOR;
const STONE = 0xcfc4ae;
const STONE_DARK = 0xa89c84;
const SHADOW = { color: 0x2a2015, alpha: 0.22 };

export const darken = (c: number, f: number) =>
  (Math.round(((c >> 16) & 255) * f) << 16) | (Math.round(((c >> 8) & 255) * f) << 8) | Math.round((c & 255) * f);
export const lighten = (c: number, f: number) => {
  const ch = (v: number) => Math.round(v + (255 - v) * f);
  return (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
};

function shadow(g: Graphics, x: number, y: number, rx: number, ry: number, alpha: number) {
  g.ellipse(x + rx * 0.18, y + ry * 0.55, rx, ry * 0.55).fill({ color: SHADOW.color, alpha: SHADOW.alpha * alpha });
}

/** Petite bannière à la couleur du propriétaire. */
function banner(g: Graphics, x: number, y: number, h: number, color: number, alpha: number) {
  g.moveTo(x, y).lineTo(x, y - h).stroke({ width: 2, color: INK, alpha });
  g.poly([x, y - h, x + h * 0.62, y - h * 0.82, x, y - h * 0.62]).fill({ color, alpha }).stroke({ width: 1.2, color: INK, alpha });
}

function tower(g: Graphics, x: number, y: number, r: number, roof: number, alpha: number) {
  const line = { width: 2, color: INK, alpha };
  g.rect(x - r, y - r * 0.6, r * 2, r * 1.6).fill({ color: STONE, alpha }).stroke(line);
  g.poly([x - r * 1.25, y - r * 0.55, x, y - r * 2.1, x + r * 1.25, y - r * 0.55]).fill({ color: roof, alpha }).stroke(line);
}

export function drawBuilding(g: Graphics, b: BuildingView, color: number, alpha = 1, tick = 0) {
  const line = { width: 2.4, color: INK, alpha };
  const thin = { width: 1.4, color: INK, alpha };
  const { x, y, r } = b;
  // ville libre (et ville prise, sauf la riche devenue château) : dessin selon sa sorte
  const shape = b.town && b.kind !== 'castle' ? b.town : b.kind;
  switch (shape) {
    case 'castle': {
      shadow(g, x, y + r * 0.35, r * 1.15, r * 0.9, alpha);
      const h = r * 0.72;
      // enceinte, donjon et quatre tours aux toits colorés
      g.roundRect(x - h, y - h * 0.8, h * 2, h * 1.75, 3).fill({ color: STONE_DARK, alpha }).stroke(line);
      for (let k = -3; k <= 3; k++) g.rect(x + k * h * 0.27 - 3, y - h * 0.8 - 5, 6, 5).fill({ color: STONE_DARK, alpha }).stroke(thin);
      g.rect(x - h * 0.42, y - h * 1.15, h * 0.84, h * 1.5).fill({ color: STONE, alpha }).stroke(line);
      g.poly([x - h * 0.55, y - h * 1.1, x, y - h * 1.85, x + h * 0.55, y - h * 1.1]).fill({ color, alpha }).stroke(line);
      g.roundRect(x - h * 0.16, y + h * 0.05, h * 0.32, h * 0.32, 4).fill({ color: INK, alpha });
      for (const [dx, dy] of [[-1, -0.75], [1, -0.75], [-1, 0.9], [1, 0.9]]) tower(g, x + dx * h, y + dy * h * 0.9, r * 0.2, color, alpha);
      banner(g, x, y - h * 1.85, r * 0.55, color, alpha);
      for (let l = 0; l <= b.level; l++) g.star(x - (b.level * 7) + l * 14, y + h * 0.62, 5, 4.5, 2).fill({ color: 0xf6e6a8, alpha }).stroke({ width: 1, color: INK, alpha });
      break;
    }
    case 'village': {
      shadow(g, x, y + r * 0.3, r * 1.1, r * 0.8, alpha);
      // trois maisons au toit coloré autour d'une place
      const houses: [number, number, number][] = [[-0.45, 0.1, 0.5], [0.42, 0.2, 0.46], [0, -0.35, 0.56]];
      for (const [dx, dy, s] of houses) {
        const hx = x + dx * r, hy = y + dy * r, w = r * s;
        g.rect(hx - w * 0.6, hy - w * 0.1, w * 1.2, w * 0.8).fill({ color: 0xe9dcc0, alpha }).stroke(thin);
        g.poly([hx - w * 0.78, hy - w * 0.05, hx, hy - w * 0.8, hx + w * 0.78, hy - w * 0.05]).fill({ color, alpha }).stroke(thin);
      }
      banner(g, x + r * 0.05, y - r * 0.95, r * 0.5, color, alpha);
      break;
    }
    case 'field': {
      const grow = b.growth ?? 1;
      g.roundRect(x - r * 0.95, y - r * 0.7, r * 1.9, r * 1.4, 5).fill({ color: grow < 1 ? 0xb89a68 : 0xe0c56c, alpha }).stroke({ width: 3, color, alpha });
      const ripe = grow >= 1 ? 0xb0902e : 0x8f7a48;
      for (let k = -2; k <= 2; k++) g.moveTo(x - r * 0.78, y + k * r * 0.24).lineTo(x + r * 0.78, y + k * r * 0.24).stroke({ width: 1.8, color: ripe, alpha });
      if (grow < 1) {
        // jauge de pousse
        const w = r * 1.6, yy = y + r * 0.85;
        g.roundRect(x - w / 2, yy, w, 5, 2).fill({ color: INK, alpha: 0.6 * alpha });
        g.roundRect(x - w / 2 + 1, yy + 1, (w - 2) * grow, 3, 1.5).fill({ color: 0x9fd36a, alpha });
      }
      break;
    }
    case 'market': {
      shadow(g, x, y + r * 0.3, r, r * 0.7, alpha);
      g.rect(x - r * 0.8, y - r * 0.15, r * 1.6, r * 0.75).fill({ color: 0xe9dcc0, alpha }).stroke(line);
      // auvent rayé
      for (let k = 0; k < 4; k++) {
        const x0 = x - r * 0.95 + k * r * 0.475;
        g.poly([x0, y - r * 0.15, x0 + r * 0.475, y - r * 0.15, x0 + r * 0.42, y - r * 0.6, x0 + r * 0.05, y - r * 0.6]).fill({ color: k % 2 ? 0xf3ead5 : color, alpha }).stroke(thin);
      }
      g.circle(x + r * 0.45, y + r * 0.35, r * 0.18).fill({ color: 0xe8c04a, alpha }).stroke(thin);
      break;
    }
    case 'tower': {
      shadow(g, x, y + r * 0.6, r * 0.9, r * 0.7, alpha);
      g.rect(x - r * 0.6, y - r * 0.9, r * 1.2, r * 1.8).fill({ color: STONE, alpha }).stroke(line);
      for (let k = -1; k <= 1; k++) g.rect(x + k * r * 0.42 - r * 0.14, y - r * 1.2, r * 0.28, r * 0.32).fill({ color: STONE, alpha }).stroke(thin);
      g.rect(x - r * 0.75, y - r * 0.95, r * 1.5, r * 0.22).fill({ color, alpha }).stroke(thin);
      g.rect(x - r * 0.12, y - r * 0.4, r * 0.24, r * 0.4).fill({ color: INK, alpha });
      banner(g, x, y - r * 1.2, r * 0.9, color, alpha);
      break;
    }
    case 'bourg': {
      // bourg : deux maisons et un puits
      shadow(g, x, y + r * 0.3, r, r * 0.7, alpha);
      for (const [dx, dy, sz] of [[-0.35, 0.1, 0.55], [0.4, -0.1, 0.5]] as [number, number, number][]) {
        const hx = x + dx * r, hy = y + dy * r, w = r * sz;
        g.rect(hx - w * 0.6, hy - w * 0.1, w * 1.2, w * 0.8).fill({ color: 0xe9dcc0, alpha }).stroke(thin);
        g.poly([hx - w * 0.78, hy - w * 0.05, hx, hy - w * 0.75, hx + w * 0.78, hy - w * 0.05]).fill({ color, alpha }).stroke(thin);
      }
      g.circle(x, y + r * 0.6, r * 0.14).fill({ color: STONE, alpha }).stroke(thin);
      break;
    }
    case 'fertile': {
      // ville fertile : maisons entourées de parcelles de blé mûr
      shadow(g, x, y + r * 0.3, r * 1.2, r * 0.9, alpha);
      for (const [dx, dy] of [[-0.95, -0.55], [0.55, -0.7], [-0.9, 0.55], [0.6, 0.55]]) {
        const px = x + dx * r, py = y + dy * r;
        g.rect(px, py, r * 0.42, r * 0.32).fill({ color: 0xe0c56c, alpha }).stroke({ width: 1, color: 0x9a7a2a, alpha });
        g.moveTo(px + 2, py + r * 0.16).lineTo(px + r * 0.42 - 2, py + r * 0.16).stroke({ width: 1, color: 0xb0902e, alpha });
      }
      for (const [dx, dy, sz] of [[-0.25, 0.05, 0.5], [0.3, -0.05, 0.46], [0.02, 0.45, 0.4]] as [number, number, number][]) {
        const hx = x + dx * r, hy = y + dy * r, w = r * sz;
        g.rect(hx - w * 0.6, hy - w * 0.1, w * 1.2, w * 0.8).fill({ color: 0xe9dcc0, alpha }).stroke(thin);
        g.poly([hx - w * 0.78, hy - w * 0.05, hx, hy - w * 0.75, hx + w * 0.78, hy - w * 0.05]).fill({ color, alpha }).stroke(thin);
      }
      // gerbe
      g.poly([x - r * 0.12, y - r * 0.55, x, y - r * 0.95, x + r * 0.12, y - r * 0.55]).fill({ color: 0xf0d060, alpha }).stroke(thin);
      break;
    }
    case 'passage': {
      // ville de passage : porte fortifiée en arche sur une palissade, deux maisons
      shadow(g, x, y + r * 0.3, r * 1.2, r * 0.8, alpha);
      g.moveTo(x - r * 1.15, y + r * 0.15).lineTo(x + r * 1.15, y + r * 0.15).stroke({ width: 4, color: 0x6d5a45, alpha });
      for (let k = -4; k <= 4; k++) if (Math.abs(k) > 1) g.rect(x + k * r * 0.26 - 2, y + r * 0.02, 4, r * 0.28).fill({ color: 0x8a6e4e, alpha }).stroke({ width: 0.8, color: INK, alpha });
      g.rect(x - r * 0.45, y - r * 0.55, r * 0.9, r * 0.85).fill({ color: STONE, alpha }).stroke(line);
      g.roundRect(x - r * 0.18, y - r * 0.15, r * 0.36, r * 0.45, r * 0.18).fill({ color: INK, alpha });
      for (let k = -1; k <= 1; k++) g.rect(x + k * r * 0.3 - r * 0.08, y - r * 0.72, r * 0.16, r * 0.18).fill({ color: STONE, alpha }).stroke(thin);
      g.rect(x - r * 0.48, y - r * 0.6, r * 0.96, r * 0.12).fill({ color, alpha }).stroke(thin);
      for (const [dx, sz] of [[-0.85, 0.4], [0.85, 0.38]] as [number, number][]) {
        const hx = x + dx * r, hy = y - r * 0.4, w = r * sz;
        g.rect(hx - w * 0.6, hy - w * 0.1, w * 1.2, w * 0.8).fill({ color: 0xe9dcc0, alpha }).stroke(thin);
        g.poly([hx - w * 0.78, hy - w * 0.05, hx, hy - w * 0.75, hx + w * 0.78, hy - w * 0.05]).fill({ color, alpha }).stroke(thin);
      }
      break;
    }
    case 'fortin': {
      // fortin (refonte) : palissade de pieux autour d'une tour carrée
      shadow(g, x, y + r * 0.3, r, r * 0.7, alpha);
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2, px = x + Math.cos(a) * r * 0.85, py = y + Math.sin(a) * r * 0.7;
        g.rect(px - 2, py - 5, 4, 7).fill({ color: 0x8a6e4e, alpha }).stroke({ width: 0.8, color: INK, alpha });
      }
      tower(g, x, y + r * 0.1, r * 0.32, color, alpha);
      banner(g, x, y - r * 0.6, r * 0.5, color, alpha);
      break;
    }
    case 'ville':
    case 'riche': {
      // ville (et ancienne ville riche) : remparts circulaires, maisons, grande tour ; pièces d'or pour la riche
      shadow(g, x, y + r * 0.3, r * 1.1, r * 0.9, alpha);
      g.circle(x, y, r * 0.95).fill({ color: STONE_DARK, alpha }).stroke(line);
      g.circle(x, y, r * 0.78).fill({ color: 0xe6d8b8, alpha }).stroke(thin);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + 0.3;
        const hx = x + Math.cos(a) * r * 0.5, hy = y + Math.sin(a) * r * 0.5, w = r * 0.2;
        g.poly([hx - w, hy + w * 0.6, hx - w, hy - w * 0.1, hx, hy - w * 0.8, hx + w, hy - w * 0.1, hx + w, hy + w * 0.6]).fill({ color, alpha }).stroke(thin);
      }
      tower(g, x, y + r * 0.05, r * 0.2, color, alpha);
      banner(g, x, y - r * 0.4, r * 0.4, color, alpha);
      if (shape === 'riche') for (const [dx, dy] of [[0.55, 0.62], [0.72, 0.5]]) g.circle(x + dx * r, y + dy * r, r * 0.14).fill({ color: 0xe8c04a, alpha }).stroke({ width: 1, color: INK, alpha });
      break;
    }
  }
}

export interface ArmyDisplay extends ArmyView {
  /** Cap (radians) lissé et intensité du mouvement (0 = à l'arrêt, 1 = en marche). */
  heading: number;
  moving: number;
}

/**
 * Armée : formation souple orientée dans le sens de la marche, soldats qui flottent légèrement.
 * Halo clair et trait d'encre pour qu'elle ressorte toujours sur la carte.
 */
export function drawArmy(g: Graphics, a: Pick<ArmyDisplay, 'x' | 'y' | 'r' | 'count'> & Partial<Pick<ArmyDisplay, 'heading' | 'moving' | 'id'>>, color: number, alpha = 1, time = 0) {
  const heading = a.heading ?? 0, moving = a.moving ?? 0;
  g.circle(a.x, a.y, a.r + 3).fill({ color: 0xfff8e6, alpha: 0.35 * alpha });
  g.circle(a.x, a.y, a.r).fill({ color, alpha: 0.18 * alpha }).stroke({ width: 2, color: INK, alpha: 0.65 * alpha });
  const n = Math.max(1, Math.min(32, Math.round(Math.sqrt(a.count) * 1.8)));
  const dot = Math.max(2.6, a.r * 0.16);
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const seed = (a.id ?? 0) * 1.7;
  for (let i = 0; i < n; i++) {
    const rr = n === 1 ? 0 : a.r * 0.76 * Math.sqrt((i + 0.5) / n);
    const ang = i * 2.39996;
    // formation étirée dans l'axe de marche, avec un léger flottement
    let fx = Math.cos(ang) * rr * (1 + 0.18 * moving), fy = Math.sin(ang) * rr * (1 - 0.12 * moving);
    fx += Math.sin(time * (2.2 + moving * 3) + i * 1.3 + seed) * dot * 0.35;
    fy += Math.cos(time * 1.7 + i * 2.1 + seed) * dot * 0.3;
    const px = a.x + fx * cos - fy * sin, py = a.y + fx * sin + fy * cos;
    g.circle(px, py, dot).fill({ color, alpha }).stroke({ width: 1.2, color: INK, alpha });
  }
  if (moving > 0.2) {
    // pointe de flèche discrète dans le sens de la marche
    const tx = a.x + cos * (a.r + 7), ty = a.y + sin * (a.r + 7);
    g.poly([tx + cos * 6, ty + sin * 6, tx - sin * 5, ty + cos * 5, tx + sin * 5, ty - cos * 5]).fill({ color: INK, alpha: 0.55 * moving * alpha });
  }
}
