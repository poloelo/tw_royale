// Pathfinding : A* sur la grille interne invisible, puis lissage (string pulling)
// qui ne raccourcit jamais à travers un terrain plus coûteux que celui du trajet.
import { CONFIG } from '../config';
import type { Vec } from '../types';
import { cellIndex, terrainSpeed, type Terrain } from './terrain';

const SQRT2 = Math.SQRT2;

/** Coût ajouté en entrant dans une cellule (mur de frontière, par exemple), en unités de coût de cellule ; Infinity :
 *  infranchissable. */
export type ExtraCost = (idx: number) => number;

export class NavGrid {
  readonly w: number;
  readonly h: number;
  readonly cell: number;
  /** Coût de traversée d'une cellule (1 = plaine), Infinity si infranchissable. */
  readonly base: Float32Array;
  /** Multiplicateur de vitesse des routes émergentes (1 = pas de route). */
  readonly road: Float32Array;
  private g: Float32Array;
  private came: Int32Array;
  private stamp: Uint32Array;
  private closed: Uint32Array;
  private search = 0;
  private heap: Heap;

  constructor(readonly terrain: Terrain) {
    this.w = terrain.w;
    this.h = terrain.h;
    this.cell = terrain.cell;
    const n = this.w * this.h;
    this.base = new Float32Array(n);
    this.road = new Float32Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      const s = terrainSpeed(terrain.types[i]);
      this.base[i] = s > 0 ? 1 / s : Infinity;
    }
    this.g = new Float32Array(n);
    this.came = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.heap = new Heap(n);
  }

  cost(idx: number): number {
    return this.base[idx] / this.road[idx];
  }

  /** Cellule franchissable la plus proche (recherche en anneaux), ou -1. */
  nearestPassable(idx: number, maxRing: number): number {
    if (Number.isFinite(this.cost(idx))) return idx;
    const ci = idx % this.w, cj = Math.floor(idx / this.w);
    for (let r = 1; r <= maxRing; r++) {
      let best = -1, bestD = Infinity;
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= this.w || j >= this.h) continue;
          const k = j * this.w + i;
          const d = (i - ci) ** 2 + (j - cj) ** 2;
          if (d < bestD && Number.isFinite(this.cost(k))) { bestD = d; best = k; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  center(idx: number): Vec {
    return { x: ((idx % this.w) + 0.5) * this.cell, y: (Math.floor(idx / this.w) + 0.5) * this.cell };
  }

  /**
   * Trajet lissé de `from` à `to`, ou null si inaccessible.
   * Si la destination est infranchissable, vise le point accessible le plus proche.
   */
  findPath(from: Vec, to: Vec, extra?: ExtraCost): Vec[] | null {
    const t = this.terrain;
    const start = this.nearestPassable(cellIndex(t, from.x, from.y), 6);
    const goalRaw = cellIndex(t, to.x, to.y);
    const goal = this.nearestPassable(goalRaw, 25);
    if (start < 0 || goal < 0) return null;
    const cells = this.astar(start, goal, extra);
    if (!cells) return null;
    const pts = cells.map((c) => this.center(c));
    pts[0] = { x: from.x, y: from.y };
    if (goal === goalRaw) pts[pts.length - 1] = { x: to.x, y: to.y };
    if (pts.length === 1) pts.push(goal === goalRaw ? { x: to.x, y: to.y } : this.center(goal));
    return this.smooth(pts, cells, extra);
  }

  private astar(start: number, goal: number, extra?: ExtraCost): number[] | null {
    const { w, h, g, came, stamp, closed, heap } = this;
    const id = ++this.search;
    const minCost = 1 / CONFIG.roads.speed;
    const gi = goal % w, gj = Math.floor(goal / w);
    const heur = (k: number) => {
      const dx = Math.abs((k % w) - gi), dy = Math.abs(Math.floor(k / w) - gj);
      return (Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy)) * minCost;
    };
    heap.clear();
    stamp[start] = id;
    g[start] = 0;
    came[start] = -1;
    heap.push(start, heur(start));
    while (heap.size > 0) {
      const cur = heap.pop();
      if (cur === goal) break;
      if (closed[cur] === id) continue;
      closed[cur] = id;
      const ci = cur % w, cj = Math.floor(cur / w);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) continue;
          const ni = ci + di, nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
          const nk = nj * w + ni;
          if (closed[nk] === id) continue;
          const c = this.cost(nk);
          if (!Number.isFinite(c)) continue;
          if (di !== 0 && dj !== 0) {
            // pas de coupe de coin entre deux cellules bloquées
            if (!Number.isFinite(this.cost(cj * w + ni)) || !Number.isFinite(this.cost(nj * w + ci))) continue;
            if (extra && (!Number.isFinite(extra(cj * w + ni)) || !Number.isFinite(extra(nj * w + ci)))) continue;
          }
          const ex = extra ? extra(nk) : 0;
          if (!Number.isFinite(ex)) continue;
          const ng = g[cur] + c * (di !== 0 && dj !== 0 ? SQRT2 : 1) + ex;
          if (stamp[nk] !== id || ng < g[nk]) {
            stamp[nk] = id;
            g[nk] = ng;
            came[nk] = cur;
            heap.push(nk, ng + heur(nk));
          }
        }
      }
    }
    if (stamp[goal] !== id) return null;
    const out: number[] = [];
    for (let k = goal; k !== -1; k = came[k]) out.push(k);
    return out.reverse();
  }

  /** Ligne droite praticable sans traverser de cellule plus chère que `maxCost`. */
  lineClear(a: Vec, b: Vec, maxCost: number): boolean {
    const t = this.terrain;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(len / (this.cell * 0.4)));
    const nx = len > 0 ? -(b.y - a.y) / len : 0, ny = len > 0 ? (b.x - a.x) / len : 0;
    const off = this.cell * 0.4; // marge latérale : on ne frôle pas les obstacles
    for (let s = 0; s <= steps; s++) {
      const x = a.x + ((b.x - a.x) * s) / steps;
      const y = a.y + ((b.y - a.y) * s) / steps;
      for (const o of [0, off, -off]) {
        const c = this.cost(cellIndex(t, x + nx * o, y + ny * o));
        if (!(c <= maxCost * 1.0001)) return false;
      }
    }
    return true;
  }

  /** Coût d'un trajet en ligne droite (longueur × coût des cellules traversées), Infinity s'il touche un obstacle
   *  (avec `margin`, s'il le frôle). */
  lineCost(a: Vec, b: Vec, margin = true, extra?: ExtraCost): number {
    const t = this.terrain;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(len / (this.cell * 0.4)));
    const nx = len > 0 ? -(b.y - a.y) / len : 0, ny = len > 0 ? (b.x - a.x) / len : 0;
    const off = this.cell * 0.4; // marge latérale : on ne frôle pas les obstacles
    let sum = 0, last = -1;
    for (let s = 0; s <= steps; s++) {
      const x = a.x + ((b.x - a.x) * s) / steps;
      const y = a.y + ((b.y - a.y) * s) / steps;
      const idx = cellIndex(t, x, y), c = this.cost(idx);
      if (!Number.isFinite(c)) return Infinity;
      // coût ajouté : une fois par cellule entrée (comme dans A*)
      if (extra && s > 0 && idx !== last) sum += extra(idx) * this.cell;
      last = idx;
      if (margin && (!Number.isFinite(this.cost(cellIndex(t, x + nx * off, y + ny * off))) || !Number.isFinite(this.cost(cellIndex(t, x - nx * off, y - ny * off))))) return Infinity;
      if (s > 0) sum += c * (len / steps);
    }
    return sum;
  }

  /**
   * String pulling glouton : depuis chaque point, va le plus loin possible en ligne droite, tant que la ligne ne coûte
   * pas plus que le trajet qu'elle remplace (à `roads.smoothSlack` près). Une route reste donc suivie quand la couper
   * coûterait plus de temps : les colonnes empruntent les routes, qui s'en renforcent (routes émergentes).
   */
  smooth(pts: Vec[], _cells: number[], extra?: ExtraCost): Vec[] {
    if (pts.length <= 2) return pts;
    const prefix = [0];
    for (let k = 1; k < pts.length; k++) prefix.push(prefix[k - 1] + this.lineCost(pts[k - 1], pts[k], false, extra));
    const out: Vec[] = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = i + 1;
      while (j + 1 < pts.length && this.lineCost(pts[i], pts[j + 1], true, extra) <= (prefix[j + 1] - prefix[i]) * CONFIG.roads.smoothSlack) j++;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }
}

/** Tas binaire minimal (indices de cellules, priorité flottante). */
class Heap {
  private idx: Int32Array;
  private pri: Float64Array;
  size = 0;
  constructor(cap: number) {
    this.idx = new Int32Array(cap * 4);
    this.pri = new Float64Array(cap * 4);
  }
  clear() { this.size = 0; }
  push(k: number, p: number) {
    if (this.size >= this.idx.length) this.grow();
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.pri[parent] <= p) break;
      this.idx[i] = this.idx[parent];
      this.pri[i] = this.pri[parent];
      i = parent;
    }
    this.idx[i] = k;
    this.pri[i] = p;
  }
  pop(): number {
    const top = this.idx[0];
    const lastK = this.idx[--this.size];
    const lastP = this.pri[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.pri[c + 1] < this.pri[c]) c++;
      if (this.pri[c] >= lastP) break;
      this.idx[i] = this.idx[c];
      this.pri[i] = this.pri[c];
      i = c;
    }
    this.idx[i] = lastK;
    this.pri[i] = lastP;
    return top;
  }
  private grow() {
    const ni = new Int32Array(this.idx.length * 2); ni.set(this.idx); this.idx = ni;
    const np = new Float64Array(this.pri.length * 2); np.set(this.pri); this.pri = np;
  }
}
