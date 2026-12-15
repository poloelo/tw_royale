// Formes (coordonnées monde), style « carte dessinée » : ombre portée, trait d'encre, couleur du propriétaire
// bien visible (toits, bannières, liserés). Les villes libres ont une teinte sépia.
import type { Graphics } from 'pixi.js';
import { CONFIG, INK_COLOR, NEUTRAL, type ArmyView, type BuildingView } from '@tdr/shared';
import { drawBlason } from './blason';
import { inkBourg, inkCastle, inkFort, inkVillage, inkVille } from './lieuInk';

export const INK = INK_COLOR;
const STONE = 0xcfc4ae;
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

/** Rework « routes » : le fanion d'un fort ou d'un château tenu est la bannière de son armée, dessinée à part (mât
 *  vide quand elle est dehors) ; le dessin du lieu n'en met donc pas. */
let holdMasts = false;
export function setHoldMasts(on: boolean) { holdMasts = on; }

/** `pattern` : motif du blason du propriétaire (−1 : pas de blason), peint sur le donjon d'un château ; `z` : zoom
 *  (détail fin des lieux à l'encre seulement de près). */
export function drawBuilding(g: Graphics, b: BuildingView, color: number, alpha = 1, tick = 0, pattern = -1, z = 1) {
  const line = { width: 2.4, color: INK, alpha };
  const thin = { width: 1.4, color: INK, alpha };
  const { x, y, r } = b;
  // ville libre (et ville prise, sauf la riche devenue château) : dessin selon sa sorte
  const shape = b.town && b.kind !== 'castle' ? b.town : b.kind;
  // lieux de la refonte : dessin à l'encre détaillé (`lieuInk.ts`)
  const mast = !(holdMasts && b.owner !== NEUTRAL && (shape === 'castle' || shape === 'fort'));
  if (shape === 'castle') return inkCastle(g, x, y, r, color, pattern, b.level, alpha, z, mast);
  if (shape === 'village') return inkVillage(g, x, y, r, color, alpha, z);
  if (shape === 'bourg') return inkBourg(g, x, y, r, color, alpha, z);
  if (shape === 'fort') return inkFort(g, x, y, r, color, alpha, z, mast);
  if (shape === 'ville' || shape === 'riche') return inkVille(g, x, y, r, color, alpha, z, shape === 'riche');
  switch (shape) {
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
export function drawArmy(g: Graphics, a: Pick<ArmyDisplay, 'x' | 'y' | 'r' | 'count'> & Partial<Pick<ArmyDisplay, 'heading' | 'moving' | 'id'>>, color: number, alpha = 1, time = 0, pattern = -1) {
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
  // bannière de la colonne : le blason de son royaume, à gauche
  if (pattern >= 0) drawBlason(g, a.x - a.r - 5, a.y - a.r * 0.35, Math.max(9, a.r * 0.7), color, pattern, alpha);
}

const WALL = 0xa89780, WOOD = 0x8a5a32, SCAFFOLD = 0x6b4a2a;

/**
 * Aménagements d'un lieu (refonte, étape 3) : remparts en enceinte (tourelles plus grosses au niveau 2), caserne en
 * longue maison à droite, tour de guet à gauche. En chantier : pâles, avec un échafaudage et l'avancement des travaux.
 * Unités du monde ; `z` (zoom) ne sert qu'aux traits fins.
 */
export function drawStructures(g: Graphics, b: BuildingView, z: number) {
  // engin de siège qui attend dans un château (ou son chantier), en bas à gauche
  if (b.kind === 'castle' && b.engine !== undefined) {
    const x = b.x - b.r - 16, y = b.y + b.r * 0.55;
    drawEngine(g, x, y, 1, b.engine > 0 ? 0.5 : 1);
    if (b.engine > 0) arcDone(g, x, y, 18, 1 - b.engine / CONFIG.lieux.engine.buildSeconds, z);
  }
  for (const s of b.structures ?? []) {
    if (!s) continue;
    const works = s.next > 0, lv = Math.max(s.level, s.next);
    const alpha = works && s.level === 0 ? 0.5 : 1;
    const done = works ? 1 - s.left / CONFIG.lieux.structures.buildSeconds : 1;
    if (s.kind === 'remparts') {
      const w = Math.max(lv >= 2 ? 6 : 4, (lv >= 2 ? 3 : 2) / z), t = Math.max(lv >= 2 ? 5 : 3.5, (lv >= 2 ? 3.5 : 2.5) / z), R = b.r + 12 + w, n = 8;
      const pts: number[] = [];
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + Math.PI / n; pts.push(b.x + Math.cos(a) * R, b.y + Math.sin(a) * R); }
      if (works && s.level === 0) {
        // chantier : enceinte en pointillés
        for (let k = 0; k < n; k++) {
          const x0 = pts[k * 2], y0 = pts[k * 2 + 1], x1 = pts[((k + 1) % n) * 2], y1 = pts[((k + 1) % n) * 2 + 1];
          g.moveTo(x0, y0).lineTo(x0 + (x1 - x0) * 0.55, y0 + (y1 - y0) * 0.55);
        }
        g.stroke({ width: w, color: SCAFFOLD, alpha: 0.8 });
      } else {
        g.poly(pts, true).stroke({ width: w + 2, color: INK, alpha: 0.85 }).poly(pts, true).stroke({ width: w, color: WALL, alpha });
        for (let k = 0; k < n; k++) g.rect(pts[k * 2] - t, pts[k * 2 + 1] - t, t * 2, t * 2).fill({ color: WALL, alpha }).stroke({ width: 1.2, color: INK, alpha: 0.9 });
      }
      if (works) arcDone(g, b.x, b.y, R + w, done, z);
    } else if (s.kind === 'caserne') {
      const x = b.x + b.r + 14, y = b.y + b.r * 0.45;
      g.rect(x - 9, y - 4, 18, 9).fill({ color: WOOD, alpha }).stroke({ width: 1.4, color: INK, alpha: 0.9 });
      g.poly([x - 10, y - 4, x, y - 10, x + 10, y - 4], true).fill({ color: 0x6e4a2a, alpha }).stroke({ width: 1.2, color: INK, alpha: 0.9 });
      g.moveTo(x + 6, y - 7).lineTo(x + 6, y - 17).stroke({ width: 1.2, color: INK, alpha });
      g.poly([x + 6, y - 17, x + 12, y - 15, x + 6, y - 13], true).fill({ color: 0xc0392b, alpha });
      if (works) arcDone(g, x, y - 2, 14, done, z);
    } else {
      const x = b.x - b.r - 12, y = b.y - b.r * 0.3;
      g.rect(x - 3.5, y - 9, 7, 16).fill({ color: WALL, alpha }).stroke({ width: 1.3, color: INK, alpha: 0.9 });
      g.poly([x - 5.5, y - 9, x, y - 17, x + 5.5, y - 9], true).fill({ color: 0x7a3b2a, alpha }).stroke({ width: 1.2, color: INK, alpha: 0.9 });
      g.rect(x - 1.2, y - 6, 2.4, 3).fill({ color: INK, alpha });
      if (works) arcDone(g, x, y - 3, 15, done, z);
    }
  }
}

/** Avancement d'un chantier : arc doré autour de l'ouvrage. */
function arcDone(g: Graphics, x: number, y: number, R: number, done: number, z: number) {
  g.moveTo(x, y - R).arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, done) * Math.PI * 2).stroke({ width: 3 / Math.max(z, 0.3), color: 0xf0c060, alpha: 0.95 });
}

/** Engin de siège (trébuchet) : châssis sur roues, montant, bras et contrepoids, à l'encre. */
export function drawEngine(g: Graphics, x: number, y: number, k = 1, alpha = 1) {
  const W = 14 * k, H = 4 * k;
  g.rect(x - W, y - H / 2, W * 2, H).fill({ color: WOOD, alpha }).stroke({ width: 1.4 * k, color: INK, alpha: 0.9 });
  for (const dx of [-W * 0.65, W * 0.65]) g.circle(x + dx, y + H / 2 + 2 * k, 3.4 * k).fill({ color: 0x5a3a20, alpha }).stroke({ width: 1.2 * k, color: INK, alpha: 0.9 });
  g.poly([x - 6 * k, y - H / 2, x, y - 16 * k, x + 6 * k, y - H / 2], false).stroke({ width: 2 * k, color: INK, alpha });
  g.moveTo(x - 15 * k, y - 22 * k).lineTo(x + 10 * k, y - 11 * k).stroke({ width: 2.4 * k, color: 0x6e4a2a, alpha });
  g.rect(x + 7 * k, y - 11 * k, 7 * k, 6 * k).fill({ color: 0x4a4038, alpha }).stroke({ width: 1.1 * k, color: INK, alpha: 0.9 });
  g.circle(x - 15 * k, y - 22 * k, 2.2 * k).fill({ color: 0x8a8070, alpha }).stroke({ width: 1 * k, color: INK, alpha: 0.9 });
}
