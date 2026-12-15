// Lieux dessinés à l'encre (piste D) : château, village, bourg, ville. Même vue de face que l'ancien dessin, avec plus
// de détail : toits à deux pans (côté ombre plus sombre), pierres et créneaux, meurtrières, portes, cheminées, arbres.
// Le détail fin (traits de pierre, fenêtres, fumée) n'est tracé que de près (`fine`), pour rester lisible et léger de loin.
// Unités du monde ; couleurs : la couleur du maître sur les toits et la bannière.
import type { Graphics } from 'pixi.js';
import { CONFIG, INK_COLOR } from '@tdr/shared';
import { drawBlason } from './blason';

const INK = INK_COLOR;
const STONE = 0xd6cbb3;
const STONE_SHADE = 0xb3a68b;
const STONE_DARK = 0xa89c84;
const WALL = 0xf0e5ca;
const TIMBER = 0x6a5238;
const GROUND = 0xc9b688;
const LEAF = 0x5d7a48;
const LEAF_LIGHT = 0x7c9a5e;

const shade = (c: number, f: number) =>
  (Math.round(((c >> 16) & 255) * f) << 16) | (Math.round(((c >> 8) & 255) * f) << 8) | Math.round((c & 255) * f);

interface Pen { line: { width: number; color: number; alpha: number }; thin: { width: number; color: number; alpha: number }; hair: { width: number; color: number; alpha: number }; alpha: number; fine: boolean }

function pen(alpha: number, z: number): Pen {
  const L = CONFIG.lieux.ink;
  return {
    line: { width: L.line, color: INK, alpha },
    thin: { width: L.thin, color: INK, alpha },
    hair: { width: Math.max(L.hair, 0.6 / Math.max(z, 0.05)), color: INK, alpha: alpha * L.hairAlpha },
    alpha,
    fine: z >= L.fineZoom,
  };
}

function shadow(g: Graphics, x: number, y: number, rx: number, ry: number, alpha: number) {
  g.ellipse(x + rx * 0.18, y + ry * 0.55, rx, ry * 0.55).fill({ color: 0x2a2015, alpha: 0.22 * alpha });
}

/** Tache de terre battue sous un hameau ou un bourg. */
function ground(g: Graphics, x: number, y: number, rx: number, ry: number, alpha: number) {
  g.ellipse(x, y, rx, ry).fill({ color: GROUND, alpha: 0.45 * alpha });
}

function banner(g: Graphics, x: number, y: number, h: number, color: number, p: Pen) {
  g.moveTo(x, y).lineTo(x, y - h).stroke({ ...p.thin, width: p.thin.width * 1.3 });
  // flamme à queue d'aronde
  g.poly([x, y - h, x + h * 0.7, y - h * 0.9, x + h * 0.52, y - h * 0.78, x + h * 0.7, y - h * 0.66, x, y - h * 0.6])
    .fill({ color, alpha: p.alpha }).stroke(p.thin);
  g.circle(x, y - h, h * 0.06).fill({ color: 0xe8c04a, alpha: p.alpha }).stroke(p.hair);
}

/** Toit à deux pans : pan gauche à la couleur, pan droit dans l'ombre ; faîtage et quelques traits de tuiles. */
function roof(g: Graphics, l: number, r: number, base: number, top: number, color: number, p: Pen) {
  const m = (l + r) / 2;
  g.poly([l, base, m, top, m, base]).fill({ color, alpha: p.alpha });
  g.poly([m, top, r, base, m, base]).fill({ color: shade(color, 0.72), alpha: p.alpha });
  if (p.fine) for (const t of [0.35, 0.65]) g.moveTo(m + (r - m) * t * 0.9, base + (top - base) * (1 - t)).lineTo(m + (r - m) * (t * 0.9 + 0.08), base).stroke(p.hair);
  g.poly([l, base, m, top, r, base]).stroke(p.thin);
}

/** Maison à colombages : mur clair, porte, fenêtre, toit à deux pans, cheminée qui fume (option). */
function house(g: Graphics, x: number, y: number, w: number, color: number, p: Pen, smoke = false, flip = false) {
  g.rect(x - w * 0.6, y - w * 0.1, w * 1.2, w * 0.8).fill({ color: WALL, alpha: p.alpha });
  g.rect(x + w * 0.25, y - w * 0.1, w * 0.35, w * 0.8).fill({ color: shade(WALL, 0.86), alpha: p.alpha });
  g.rect(x - w * 0.6, y - w * 0.1, w * 1.2, w * 0.8).stroke(p.thin);
  const dx = flip ? w * 0.22 : -w * 0.22;
  g.rect(x + dx - w * 0.1, y + w * 0.35, w * 0.2, w * 0.35).fill({ color: TIMBER, alpha: p.alpha });
  if (p.fine) {
    // colombages et fenêtre
    g.moveTo(x - w * 0.6, y + w * 0.25).lineTo(x + w * 0.6, y + w * 0.25).stroke(p.hair);
    g.moveTo(x - dx - w * 0.12, y + w * 0.02).lineTo(x - dx + w * 0.12, y + w * 0.02).stroke(p.hair);
    g.rect(x - dx - w * 0.08, y + w * 0.36, w * 0.16, w * 0.14).fill({ color: 0x4a3c2a, alpha: p.alpha });
  }
  if (smoke) {
    const cx = x + (flip ? -w * 0.38 : w * 0.38), cy = y - w * 0.42;
    g.rect(cx - w * 0.07, cy - w * 0.2, w * 0.14, w * 0.3).fill({ color: STONE_SHADE, alpha: p.alpha }).stroke(p.thin);
    if (p.fine) g.moveTo(cx, cy - w * 0.25).bezierCurveTo(cx + w * 0.25, cy - w * 0.45, cx - w * 0.15, cy - w * 0.65, cx + w * 0.15, cy - w * 0.9).stroke({ ...p.hair, alpha: p.alpha * 0.45 });
  }
  roof(g, x - w * 0.78, x + w * 0.78, y - w * 0.05, y - w * 0.8, color, p);
}

function tree(g: Graphics, x: number, y: number, s: number, p: Pen) {
  g.rect(x - s * 0.08, y, s * 0.16, s * 0.4).fill({ color: TIMBER, alpha: p.alpha });
  g.circle(x, y - s * 0.15, s * 0.42).fill({ color: LEAF, alpha: p.alpha }).stroke(p.thin);
  if (p.fine) g.circle(x - s * 0.12, y - s * 0.28, s * 0.18).fill({ color: LEAF_LIGHT, alpha: p.alpha });
}

/** Lignes d'assises de pierre sur un pan de mur (de près). */
function courses(g: Graphics, x: number, y: number, w: number, h: number, step: number, p: Pen) {
  if (!p.fine) return;
  let row = 0;
  for (let yy = y + step; yy < y + h - step * 0.3; yy += step, row++) {
    g.moveTo(x + 1, yy).lineTo(x + w - 1, yy);
    for (let xx = x + (row % 2 ? step : step * 1.8); xx < x + w - 2; xx += step * 1.8) g.moveTo(xx, yy).lineTo(xx, yy + step);
  }
  g.stroke(p.hair);
}

function crenels(g: Graphics, x: number, y: number, w: number, s: number, color: number, p: Pen) {
  const n = Math.max(2, Math.round(w / (s * 2)));
  const step = w / n;
  for (let k = 0; k < n; k++) g.rect(x + k * step + step * 0.2, y - s, step * 0.6, s).fill({ color, alpha: p.alpha }).stroke(p.thin);
}

/** Tour ronde vue de face : fût ombré à droite, créneaux, meurtrière, toit conique à deux tons. */
function tower(g: Graphics, x: number, y: number, r: number, color: number, p: Pen) {
  g.rect(x - r, y - r * 0.6, r * 2, r * 1.7).fill({ color: STONE, alpha: p.alpha });
  g.rect(x + r * 0.3, y - r * 0.6, r * 0.7, r * 1.7).fill({ color: STONE_SHADE, alpha: p.alpha });
  g.rect(x - r, y - r * 0.6, r * 2, r * 1.7).stroke(p.thin);
  g.rect(x - r * 0.1, y - r * 0.1, r * 0.2, r * 0.5).fill({ color: INK, alpha: p.alpha });
  g.rect(x - r * 1.15, y - r * 0.78, r * 2.3, r * 0.26).fill({ color: STONE, alpha: p.alpha }).stroke(p.thin);
  roof(g, x - r * 1.25, x + r * 1.25, y - r * 0.78, y - r * 2.3, color, p);
  g.circle(x, y - r * 2.35, Math.max(1, r * 0.12)).fill({ color: 0xe8c04a, alpha: p.alpha }).stroke(p.hair);
}

export function inkCastle(g: Graphics, x: number, y: number, r: number, color: number, pattern: number, level: number, alpha: number, z: number, mast = true) {
  const p = pen(alpha, z);
  shadow(g, x, y + r * 0.35, r * 1.2, r * 0.95, alpha);
  const h = r * 0.72;
  // courtine : mur de façade, assises, créneaux, porte à herse
  const wx = x - h, wy = y - h * 0.8, ww = h * 2, wh = h * 1.75;
  g.rect(wx, wy, ww, wh).fill({ color: STONE_DARK, alpha });
  g.rect(wx + ww * 0.7, wy, ww * 0.3, wh).fill({ color: shade(STONE_DARK, 0.85), alpha });
  courses(g, wx, wy, ww, wh, h * 0.2, p);
  g.rect(wx, wy, ww, wh).stroke(p.line);
  crenels(g, wx, wy, ww, h * 0.14, STONE_DARK, p);
  const gw = h * 0.42, gy = y + h * 0.95, gx = x - gw / 2;
  g.moveTo(gx, gy).lineTo(gx, gy - h * 0.35).arc(x, gy - h * 0.35, gw / 2, Math.PI, 0).lineTo(gx + gw, gy).closePath().fill({ color: INK, alpha });
  if (p.fine) {
    for (let k = 1; k < 4; k++) g.moveTo(gx + (gw * k) / 4, gy - h * 0.5).lineTo(gx + (gw * k) / 4, gy);
    for (let k = 1; k < 3; k++) g.moveTo(gx, gy - (h * 0.4 * k) / 3).lineTo(gx + gw, gy - (h * 0.4 * k) / 3);
    g.stroke({ width: p.hair.width, color: STONE, alpha: alpha * 0.8 });
  }
  // donjon
  const kx = x - h * 0.42, ky = y - h * 1.2, kw = h * 0.84, kh = h * 1.45;
  g.rect(kx, ky, kw, kh).fill({ color: STONE, alpha });
  g.rect(kx + kw * 0.68, ky, kw * 0.32, kh).fill({ color: STONE_SHADE, alpha });
  courses(g, kx, ky, kw, kh, h * 0.17, p);
  g.rect(kx, ky, kw, kh).stroke(p.line);
  crenels(g, kx - h * 0.06, ky, kw + h * 0.12, h * 0.12, STONE, p);
  for (const dx of [-0.2, 0.2]) g.rect(x + dx * h - h * 0.035, ky + kh * 0.12, h * 0.07, h * 0.2).fill({ color: INK, alpha });
  roof(g, x - h * 0.5, x + h * 0.5, ky - h * 0.12, y - h * 1.95, color, p);
  // quatre tours d'angle
  for (const [dx, dy] of [[-1, -0.75], [1, -0.75], [-1, 0.92], [1, 0.92]]) tower(g, x + dx * h, y + dy * h * 0.9, r * 0.2, color, p);
  if (mast) banner(g, x, y - h * 1.95, r * 0.6, color, p);
  if (pattern >= 0) drawBlason(g, x, y - h * 0.48, h * 0.62, color, pattern, alpha);
  for (let l = 0; l <= level; l++) g.star(x - level * 7 + l * 14, y + h * 0.62, 5, 4.5, 2).fill({ color: 0xf6e6a8, alpha }).stroke({ width: 1, color: INK, alpha });
}

export function inkVillage(g: Graphics, x: number, y: number, r: number, color: number, alpha: number, z: number) {
  const p = pen(alpha, z);
  shadow(g, x, y + r * 0.3, r * 1.15, r * 0.85, alpha);
  ground(g, x, y + r * 0.2, r * 1.05, r * 0.6, alpha);
  if (p.fine) {
    // haie de piquets
    for (let k = -3; k <= 3; k++) g.moveTo(x + k * r * 0.17 - r * 0.15, y + r * 0.62).lineTo(x + k * r * 0.17 - r * 0.15, y + r * 0.47);
    g.moveTo(x - r * 0.68, y + r * 0.54).lineTo(x + r * 0.38, y + r * 0.54);
    g.stroke(p.thin);
  }
  tree(g, x + r * 0.8, y + r * 0.1, r * 0.42, p);
  house(g, x, y - r * 0.35, r * 0.56, color, p, true);
  house(g, x - r * 0.45, y + r * 0.1, r * 0.5, color, p);
  house(g, x + r * 0.42, y + r * 0.22, r * 0.44, color, p, false, true);
  banner(g, x - r * 0.05, y - r * 0.95, r * 0.5, color, p);
}

export function inkBourg(g: Graphics, x: number, y: number, r: number, color: number, alpha: number, z: number) {
  const p = pen(alpha, z);
  shadow(g, x, y + r * 0.3, r * 1.15, r * 0.8, alpha);
  ground(g, x, y + r * 0.15, r * 1.1, r * 0.65, alpha);
  // église : nef et clocher à flèche
  const cx = x + r * 0.05, cy = y - r * 0.3;
  g.rect(cx - r * 0.12, cy - r * 0.15, r * 0.6, r * 0.42).fill({ color: STONE, alpha }).stroke(p.thin);
  roof(g, cx - r * 0.18, cx + r * 0.54, cy - r * 0.12, cy - r * 0.42, color, p);
  g.rect(cx - r * 0.3, cy - r * 0.55, r * 0.26, r * 0.82).fill({ color: STONE, alpha });
  g.rect(cx - r * 0.12, cy - r * 0.55, r * 0.08, r * 0.82).fill({ color: STONE_SHADE, alpha });
  g.rect(cx - r * 0.3, cy - r * 0.55, r * 0.26, r * 0.82).stroke(p.thin);
  g.rect(cx - r * 0.2, cy - r * 0.42, r * 0.06, r * 0.14).fill({ color: INK, alpha });
  roof(g, cx - r * 0.34, cx, cy - r * 0.55, cy - r * 1.05, color, p);
  g.moveTo(cx - r * 0.17, cy - r * 1.05).lineTo(cx - r * 0.17, cy - r * 1.22).moveTo(cx - r * 0.24, cy - r * 1.15).lineTo(cx - r * 0.1, cy - r * 1.15).stroke(p.thin);
  house(g, x - r * 0.55, y + r * 0.12, r * 0.48, color, p, true);
  house(g, x + r * 0.55, y + r * 0.05, r * 0.44, color, p, false, true);
  house(g, x - r * 0.05, y + r * 0.42, r * 0.42, color, p);
  // puits
  g.ellipse(x + r * 0.55, y + r * 0.6, r * 0.13, r * 0.07).fill({ color: STONE, alpha }).stroke(p.thin);
  if (p.fine) g.moveTo(x + r * 0.45, y + r * 0.6).lineTo(x + r * 0.45, y + r * 0.42).lineTo(x + r * 0.65, y + r * 0.42).lineTo(x + r * 0.65, y + r * 0.6).stroke(p.thin);
}

export function inkVille(g: Graphics, x: number, y: number, r: number, color: number, alpha: number, z: number, rich: boolean) {
  const p = pen(alpha, z);
  shadow(g, x, y + r * 0.3, r * 1.15, r * 0.95, alpha);
  // enceinte : anneau de pierre crénelé, tours aux quatre coins, porte au sud
  g.circle(x, y, r * 0.98).fill({ color: STONE_DARK, alpha }).stroke(p.line);
  g.circle(x, y, r * 0.8).fill({ color: 0xe6d8b8, alpha }).stroke(p.thin);
  if (p.fine) {
    const n = 20;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      g.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8).lineTo(x + Math.cos(a) * r * 0.98, y + Math.sin(a) * r * 0.98);
    }
    g.stroke(p.hair);
  }
  // ruelles en croix
  g.moveTo(x, y + r * 0.8).lineTo(x, y - r * 0.8).moveTo(x - r * 0.8, y + r * 0.1).lineTo(x + r * 0.8, y + r * 0.1).stroke({ width: r * 0.07, color: GROUND, alpha: alpha * 0.8 });
  // maisons serrées, au fond d'abord
  const spots: [number, number, number][] = [[-0.45, -0.42, 0.3], [0.42, -0.45, 0.3], [-0.62, 0.02, 0.28], [0.62, -0.02, 0.28], [-0.4, 0.42, 0.3], [0.38, 0.45, 0.3]];
  for (const [dx, dy, s] of spots) house(g, x + dx * r, y + dy * r, r * s, color, p, dx < 0 && dy < 0, dx > 0);
  // beffroi au centre
  const bx = x, by = y + r * 0.05, bw = r * 0.3;
  g.rect(bx - bw / 2, by - r * 0.55, bw, r * 0.7).fill({ color: STONE, alpha });
  g.rect(bx + bw * 0.15, by - r * 0.55, bw * 0.35, r * 0.7).fill({ color: STONE_SHADE, alpha });
  g.rect(bx - bw / 2, by - r * 0.55, bw, r * 0.7).stroke(p.thin);
  g.rect(bx - bw * 0.15, by - r * 0.42, bw * 0.3, r * 0.16).fill({ color: INK, alpha });
  roof(g, bx - bw * 0.65, bx + bw * 0.65, by - r * 0.55, by - r * 1.05, color, p);
  banner(g, bx, by - r * 1.05, r * 0.42, color, p);
  for (const [dx, dy] of [[-0.72, -0.62], [0.72, -0.62], [-0.72, 0.68], [0.72, 0.68]]) tower(g, x + dx * r, y + dy * r, r * 0.13, color, p);
  // porte
  g.roundRect(x - r * 0.12, y + r * 0.78, r * 0.24, r * 0.2, r * 0.08).fill({ color: INK, alpha });
  if (rich) for (const [dx, dy] of [[0.55, 0.85], [0.75, 0.72]]) g.circle(x + dx * r, y + dy * r, r * 0.13).fill({ color: 0xe8c04a, alpha }).stroke(p.thin);
}

/** Fort (rework « routes ») : enceinte carrée basse, palissade de pierre crénelée, deux tours de porte, petit donjon
 *  carré au fond ; toits et bannière à la couleur du maître. Plus trapu que le château, sans blason. */
export function inkFort(g: Graphics, x: number, y: number, r: number, color: number, alpha: number, z: number, mast = true) {
  const p = pen(alpha, z);
  shadow(g, x, y + r * 0.3, r * 1.1, r * 0.85, alpha);
  const h = r * 0.7;
  // donjon carré au fond
  const kx = x - h * 0.38, ky = y - h * 1.25, kw = h * 0.76, kh = h * 1.1;
  g.rect(kx, ky, kw, kh).fill({ color: STONE, alpha });
  g.rect(kx + kw * 0.66, ky, kw * 0.34, kh).fill({ color: STONE_SHADE, alpha });
  courses(g, kx, ky, kw, kh, h * 0.18, p);
  g.rect(kx, ky, kw, kh).stroke(p.line);
  crenels(g, kx - h * 0.05, ky, kw + h * 0.1, h * 0.13, STONE, p);
  g.rect(x - h * 0.04, ky + kh * 0.2, h * 0.08, h * 0.2).fill({ color: INK, alpha });
  // enceinte de façade, plus basse et large
  const wx = x - h * 1.05, wy = y - h * 0.35, ww = h * 2.1, wh = h * 1.15;
  g.rect(wx, wy, ww, wh).fill({ color: STONE_DARK, alpha });
  g.rect(wx + ww * 0.72, wy, ww * 0.28, wh).fill({ color: shade(STONE_DARK, 0.85), alpha });
  courses(g, wx, wy, ww, wh, h * 0.2, p);
  g.rect(wx, wy, ww, wh).stroke(p.line);
  crenels(g, wx, wy, ww, h * 0.14, STONE_DARK, p);
  // porte entre deux tours carrées
  const gw = h * 0.4, gy = wy + wh, gx = x - gw / 2;
  g.moveTo(gx, gy).lineTo(gx, gy - h * 0.32).arc(x, gy - h * 0.32, gw / 2, Math.PI, 0).lineTo(gx + gw, gy).closePath().fill({ color: INK, alpha });
  for (const dx of [-1, 1]) {
    const tx = x + dx * h * 0.42, tw = h * 0.3, tt = wy - h * 0.3;
    g.rect(tx - tw / 2, tt, tw, gy - tt).fill({ color: STONE, alpha }).stroke(p.thin);
    crenels(g, tx - tw / 2 - h * 0.03, tt, tw + h * 0.06, h * 0.1, STONE, p);
  }
  // meurtrières de la courtine
  if (p.fine) for (const dx of [-0.82, 0.82]) g.rect(x + dx * h - h * 0.03, wy + wh * 0.35, h * 0.06, h * 0.22).fill({ color: INK, alpha });
  roof(g, kx - h * 0.08, kx + kw + h * 0.08, ky - h * 0.1, ky - h * 0.6, color, p);
  if (mast) banner(g, x, ky - h * 0.6, r * 0.5, color, p);
}

/** Pied du fanion d'un fort ou d'un château (au faîte de son donjon) : là où flotte la bannière de son armée quand elle
 *  est à la maison (rework « routes », une armée par fort ou château), à la place du fanion dessiné. */
export function holdMastFoot(kind: string, x: number, y: number, r: number): { x: number; y: number; h: number } {
  if (kind === 'castle') return { x, y: y - r * 0.72 * 1.95, h: r * 0.6 };
  return { x, y: y - r * 0.7 * 1.85, h: r * 0.5 };
}
