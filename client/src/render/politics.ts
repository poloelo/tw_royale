// Carte politique, purement visuelle : zone d'influence de chaque royaume (château, villages, tours…),
// fusionnée en une forme douce sur une grille basse résolution lissée à l'affichage. Sert aussi à la minimap,
// au placement du nom des royaumes et à l'infobulle de zone.
import { Texture } from 'pixi.js';
import { CONFIG, NEUTRAL, type BuildingView, type PlayerId, type PlayerView } from '@tdr/shared';

export interface KingdomArea {
  lord: PlayerId;
  /** Centre de la zone (pondéré par l'influence) et nombre de cases. */
  x: number;
  y: number;
  cells: number;
}

const mix = (a: number, b: number, t: number) => {
  const ch = (c: number, s: number) => (c >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) * (1 - t) + ch(b, s) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
};

/** Motif n° k au pixel (x, y) de la texture lissée : uni, rayures, points, hachures, damier… */
function patternAt(k: number, x: number, y: number): boolean {
  const P = 9;
  switch (k) {
    case 1: return (x + y) % P < 2;
    case 2: return ((x - y) % P + P) % P < 2;
    case 3: return x % P < 3 && y % P < 3;
    case 4: return (x + y) % (P + 3) < 2 || ((x - y) % (P + 3) + P + 3) % (P + 3) < 2;
    case 5: return (Math.floor(x / (P + 6)) + Math.floor(y / (P + 6))) % 2 === 0 && (x + y) % 3 === 0; // damier pointillé, léger
    case 6: return y % P < 2;
    case 7: return x % P < 2;
    default: return false;
  }
}

export class PoliticalMap {
  readonly texture: Texture;
  /** Version unie et non lissée (minimap : pas de moiré). */
  readonly flatTexture: Texture;
  readonly n: number;
  areas: KingdomArea[] = [];
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  /** Rendu lissé (agrandi + flou) : formes douces sans marches d'escalier. */
  private big = document.createElement('canvas');
  private bctx: CanvasRenderingContext2D;
  static readonly UPSCALE = 6;
  private img: ImageData;
  private best: Float32Array;
  /** Royaume (index dans `lords`) et propriétaire du bâtiment dominant, par case (−1 : personne). */
  private kingdom: Int16Array;
  private owner: Int16Array;
  /** Case en bordure de royaume (le motif s'y arrête : pas de marches d'escalier). */
  private edgeCell: Uint8Array;
  private lords: PlayerId[] = [];
  private owners: PlayerId[] = [];

  constructor() {
    const P = CONFIG.politics;
    this.n = Math.ceil(CONFIG.world.size / P.cell);
    this.canvas.width = this.canvas.height = this.n;
    this.ctx = this.canvas.getContext('2d')!;
    this.img = this.ctx.createImageData(this.n, this.n);
    this.big.width = this.big.height = this.n * PoliticalMap.UPSCALE;
    this.bctx = this.big.getContext('2d')!;
    this.best = new Float32Array(this.n * this.n);
    this.kingdom = new Int16Array(this.n * this.n);
    this.owner = new Int16Array(this.n * this.n);
    this.edgeCell = new Uint8Array(this.n * this.n);
    this.texture = Texture.from(this.big);
    this.texture.source.scaleMode = 'linear';
    this.flatTexture = Texture.from(this.canvas);
    this.flatTexture.source.scaleMode = 'linear';
  }

  update(buildings: BuildingView[], players: PlayerView[], colorOf: (p: PlayerId) => number) {
    const P = CONFIG.politics, n = this.n, cell = P.cell;
    const byId = new Map(players.map((p) => [p.id, p]));
    const lordOf = (id: PlayerId) => byId.get(id)?.overlord ?? id;
    this.best.fill(0);
    this.kingdom.fill(-1);
    this.owner.fill(-1);
    const lordIdx = new Map<PlayerId, number>(), ownerIdx = new Map<PlayerId, number>();
    this.lords = []; this.owners = [];
    const idx = (m: Map<PlayerId, number>, list: PlayerId[], id: PlayerId) => {
      let i = m.get(id);
      if (i === undefined) { i = list.length; list.push(id); m.set(id, i); }
      return i;
    };
    for (const b of buildings) {
      const R = P.radius[b.kind];
      if (!R || b.owner === NEUTRAL || !byId.get(b.owner)?.alive) continue;
      const R2 = b.kind === 'castle' ? R * (1 + 0.15 * b.level) : R;
      const k = idx(lordIdx, this.lords, lordOf(b.owner)), o = idx(ownerIdx, this.owners, b.owner);
      const i0 = Math.max(0, Math.floor((b.x - R2) / cell)), i1 = Math.min(n - 1, Math.floor((b.x + R2) / cell));
      const j0 = Math.max(0, Math.floor((b.y - R2) / cell)), j1 = Math.min(n - 1, Math.floor((b.y + R2) / cell));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot((i + 0.5) * cell - b.x, (j + 0.5) * cell - b.y);
          const v = 1 - d / R2;
          if (v <= 0) continue;
          const c = j * n + i;
          if (v > this.best[c]) { this.best[c] = v; this.kingdom[c] = k; this.owner[c] = o; }
        }
      }
    }
    // couleurs, bordures et centres
    const data = this.img.data;
    const sums = this.lords.map(() => ({ x: 0, y: 0, w: 0, cells: 0 }));
    const lordCol = this.lords.map((l) => colorOf(l));
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const c = j * n + i, k = this.kingdom[c], q = c * 4;
        if (k < 0) { data[q + 3] = 0; this.edgeCell[c] = 1; continue; }
        const ownerId = this.owners[this.owner[c]];
        const col = ownerId === this.lords[k] ? lordCol[k] : mix(lordCol[k], colorOf(ownerId), P.vassalTint);
        const edge = (i > 0 && this.kingdom[c - 1] !== k) || (i < n - 1 && this.kingdom[c + 1] !== k) || (j > 0 && this.kingdom[c - n] !== k) || (j < n - 1 && this.kingdom[c + n] !== k);
        this.edgeCell[c] = edge ? 1 : 0;
        const fade = Math.min(1, this.best[c] * 4);
        data[q] = (col >> 16) & 255; data[q + 1] = (col >> 8) & 255; data[q + 2] = col & 255;
        data[q + 3] = Math.round(255 * (edge ? P.border : P.alpha * fade));
        const s = sums[k], w = this.best[c];
        s.x += (i + 0.5) * cell * w; s.y += (j + 0.5) * cell * w; s.w += w; s.cells++;
      }
    }
    this.ctx.putImageData(this.img, 0, 0);
    const B = this.bctx, size = this.big.width;
    B.clearRect(0, 0, size, size);
    B.imageSmoothingEnabled = true;
    B.filter = `blur(${PoliticalMap.UPSCALE * 0.6}px)`;
    B.drawImage(this.canvas, 0, 0, size, size);
    B.filter = 'none';
    // motif propre à chaque royaume (celui de son seigneur) : distingue deux voisins de couleurs proches
    const pats = this.lords.map((l) => byId.get(l)?.pattern ?? 0);
    if (pats.some((p) => p > 0)) {
      const U = PoliticalMap.UPSCALE, im = B.getImageData(0, 0, size, size), d = im.data;
      for (let y = 0; y < size; y++) {
        const row = Math.floor(y / U) * n;
        for (let x = 0; x < size; x++) {
          const c = row + Math.floor(x / U), k = this.kingdom[c];
          if (k < 0 || this.edgeCell[c] || !pats[k] || !patternAt(pats[k], x, y)) continue;
          const q = (y * size + x) * 4;
          if (d[q + 3] < 8) continue;
          d[q] *= 0.72; d[q + 1] *= 0.72; d[q + 2] *= 0.72;
          d[q + 3] = Math.min(255, d[q + 3] + 30);
        }
      }
      B.putImageData(im, 0, 0);
    }
    this.texture.source.update();
    this.flatTexture.source.update();
    this.areas = this.lords.map((lord, k) => ({ lord, x: sums[k].x / (sums[k].w || 1), y: sums[k].y / (sums[k].w || 1), cells: sums[k].cells }));
  }

  /** Royaume dont la zone couvre ce point (null : aucun). */
  lordAt(x: number, y: number): PlayerId | null {
    const cell = CONFIG.politics.cell, i = Math.floor(x / cell), j = Math.floor(y / cell);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return null;
    const k = this.kingdom[j * this.n + i];
    return k < 0 ? null : this.lords[k];
  }
}
