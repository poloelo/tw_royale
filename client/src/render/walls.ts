// Murs de frontière (`lieux.wall`) : une muraille dessinée à l'encre, comme sur une carte ancienne, posée sur la
// frontière tracée du royaume (les mêmes lignes tremblées que la carte politique) là où ses cases sont murées. Pierre
// claire bordée d'encre des deux côtés, lavis de la couleur du royaume, créneaux du côté de l'extérieur, tours rondes
// aux bouts et de loin en loin. En chantier : pâle et en pointillés ; entamée : fissures sur les cases touchées.
import { CONFIG } from '@tdr/shared';
import type { Graphics } from 'pixi.js';
import type { BorderLoop } from './politics';
import { INK } from './shapes';

/** Un tronçon de muraille : points (x0 y0 x1 y1…), normale vers l'extérieur du royaume en chaque point, et la case murée
 *  la plus proche de chaque point (pour les dégâts). */
export interface WallLine { pts: number[]; out: number[]; cell: number[] }

interface Grid { n: number; cell: number }

/**
 * Les tronçons d'une frontière (`loops`, celles du royaume) qui longent les cases `cells` : chaque point de la frontière
 * à moins de 0,8 case du centre d'une case murée en fait partie ; les points qui se suivent forment un tronçon.
 * `inside(c)` : la case est au royaume (pour orienter les créneaux vers l'extérieur).
 */
export function wallLines(loops: BorderLoop[], cells: Iterable<number>, t: Grid, inside: (c: number) => boolean): WallLine[] {
  const set = new Set(cells), reach = t.cell * 0.8, out: WallLine[] = [];
  if (!set.size) return out;
  const near = (x: number, y: number): number => {
    const i0 = Math.floor(x / t.cell), j0 = Math.floor(y / t.cell);
    let best = -1, bd = reach;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= t.n || j >= t.n) continue;
      const c = j * t.n + i;
      if (!set.has(c)) continue;
      const d = Math.hypot((i + 0.5) * t.cell - x, (j + 0.5) * t.cell - y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };
  const cellAt = (x: number, y: number) => {
    const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
    return i < 0 || j < 0 || i >= t.n || j >= t.n ? -1 : j * t.n + i;
  };
  for (const l of loops) {
    const m = l.pts.length / 2;
    if (m < 3) continue;
    const hit: number[] = [];
    for (let k = 0; k < m; k++) hit.push(near(l.pts[2 * k], l.pts[2 * k + 1]));
    // départ sur un point libre, pour ne pas couper un tronçon en deux au bout de la boucle
    let start = hit.findIndex((c) => c < 0);
    const closed = start < 0;
    if (closed) start = 0;
    let cur: WallLine | null = null;
    for (let s = 0; s <= m; s++) {
      const k = (start + s) % m, c = hit[k];
      if (c >= 0 && !(s === m && !closed)) {
        cur ??= { pts: [], out: [], cell: [] };
        const x = l.pts[2 * k], y = l.pts[2 * k + 1];
        const a = (k - 1 + m) % m, b = (k + 1) % m;
        let nx = -(l.pts[2 * b + 1] - l.pts[2 * a + 1]), ny = l.pts[2 * b] - l.pts[2 * a];
        const len = Math.hypot(nx, ny) || 1;
        nx /= len; ny /= len;
        // la normale pointe hors du royaume
        const probe = cellAt(x + nx * t.cell * 0.45, y + ny * t.cell * 0.45);
        if (probe >= 0 && inside(probe)) { nx = -nx; ny = -ny; }
        cur.pts.push(x, y); cur.out.push(nx, ny); cur.cell.push(c);
      } else if (cur) {
        if (cur.pts.length >= 4) out.push(cur);
        cur = null;
      }
    }
    if (cur && cur.pts.length >= 4) out.push(cur);
  }
  return out;
}

export interface WallLook {
  color: number;
  /** Chantier : pâle et en pointillés. */
  works?: boolean;
  /** Aperçu de pose : teinte unie (vert ou rouge). */
  ghost?: number;
  /** Solidité restante de chaque case (0 à 1) : fissures en dessous de 1. */
  hp?: Map<number, number>;
}

/** Dessine une muraille le long de ses tronçons. `z` : zoom de la caméra. */
export function drawWallLines(g: Graphics, lines: WallLine[], look: WallLook, z: number) {
  const L = CONFIG.wallLook;
  const W = Math.max(L.width, L.minPx / z), px = 1 / z, alpha = look.ghost !== undefined ? 0.7 : look.works ? 0.5 : 1;
  const stone = look.ghost ?? L.stone;
  for (const ln of lines) {
    const p = ln.pts, m = p.length / 2;
    // corps : encre des deux côtés, pierre, lavis de la couleur du royaume
    const path = () => { g.moveTo(p[0], p[1]); for (let k = 1; k < m; k++) g.lineTo(p[2 * k], p[2 * k + 1]); };
    path(); g.stroke({ width: W + 2.6 * px, color: INK, alpha: 0.85 * alpha, cap: 'round', join: 'round' });
    path(); g.stroke({ width: W, color: stone, alpha, cap: 'round', join: 'round' });
    if (look.ghost === undefined) { path(); g.stroke({ width: W * 0.35, color: look.color, alpha: 0.45 * alpha, cap: 'round', join: 'round' }); }
    // assises de pierres : traits courts en travers, de loin en loin
    let along = 0;
    const merlon = W * L.merlonEvery, tower = L.towerEvery;
    let nextM = merlon * 0.5, nextT = tower * 0.5, i = 0;
    for (let k = 1; k < m; k++) {
      const x0 = p[2 * k - 2], y0 = p[2 * k - 1], x1 = p[2 * k], y1 = p[2 * k + 1];
      const d = Math.hypot(x1 - x0, y1 - y0);
      if (d <= 0) continue;
      while (nextM <= along + d) {
        const f = (nextM - along) / d, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f;
        const nx = ln.out[2 * k] * (1 - f) + ln.out[2 * k - 2] * f, ny = ln.out[2 * k + 1] * (1 - f) + ln.out[2 * k - 1] * f;
        const tx = (x1 - x0) / d, ty = (y1 - y0) / d, h = W * 0.32;
        if (!(look.works && i % 2)) {
          // créneau : un petit carré à cheval sur le bord extérieur
          const cx = x + nx * W * 0.5, cy = y + ny * W * 0.5;
          g.poly([cx - tx * h - nx * h, cy - ty * h - ny * h, cx + tx * h - nx * h, cy + ty * h - ny * h, cx + tx * h + nx * h, cy + ty * h + ny * h, cx - tx * h + nx * h, cy - ty * h + ny * h], true)
            .fill({ color: stone, alpha }).stroke({ width: 1.1 * px, color: INK, alpha: 0.85 * alpha });
          // joint de pierre en travers du chemin de ronde
          g.moveTo(x - nx * W * 0.45, y - ny * W * 0.45).lineTo(x + nx * W * 0.15, y + ny * W * 0.15).stroke({ width: 0.9 * px, color: INK, alpha: 0.5 * alpha });
        }
        // fissures d'une case entamée
        const hp = look.hp?.get(ln.cell[k]);
        if (hp !== undefined && hp < 1 && i % 2 === 0) {
          const c = (1 - hp) * W * 0.9;
          g.moveTo(x - tx * c * 0.3 + nx * W * 0.4, y - ty * c * 0.3 + ny * W * 0.4).lineTo(x + tx * c * 0.2, y + ty * c * 0.2).lineTo(x - tx * c * 0.25 - nx * W * 0.4, y - ty * c * 0.25 - ny * W * 0.4)
            .stroke({ width: 1.6 * px, color: 0x8a2b1a, alpha: 0.9 });
        }
        nextM += merlon; i++;
      }
      while (nextT <= along + d && look.ghost === undefined) {
        const f = (nextT - along) / d;
        tower1(g, x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, W, look, alpha, px);
        nextT += tower;
      }
      along += d;
    }
    // tours aux deux bouts
    tower1(g, p[0], p[1], W, look, alpha, px);
    tower1(g, p[2 * m - 2], p[2 * m - 1], W, look, alpha, px);
  }
}

function tower1(g: Graphics, x: number, y: number, W: number, look: WallLook, alpha: number, px: number) {
  const r = W * CONFIG.wallLook.towerR;
  g.circle(x, y, r).fill({ color: look.ghost ?? CONFIG.wallLook.stone, alpha }).stroke({ width: 1.6 * px, color: INK, alpha: 0.9 * alpha });
  g.circle(x, y, r * 0.55).stroke({ width: 1 * px, color: INK, alpha: 0.55 * alpha });
  if (look.ghost === undefined) g.circle(x, y, r * 0.3).fill({ color: look.color, alpha: 0.9 * alpha });
}
