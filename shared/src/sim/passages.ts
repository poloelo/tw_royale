// Passages du territoire (zones, étape 2) : l'influence se propage de case en case sur la grille du territoire, au
// coût du terrain. Précalculé une seule fois par carte (le terrain ne change jamais) :
// - chaque case a un point d'ancrage : son centre, ou, si le centre est sur l'eau, la case de gué (20 u) qu'elle
//   contient la plus proche du centre ; sans gué, c'est une case d'eau : à personne, l'influence n'y entre pas ;
// - chaque case a 8 passages vers ses voisines : le segment entre les deux ancrages est suivi sur la grille de terrain
//   de 20 u ; il est bloqué s'il touche un sommet, ou de l'eau sans passer par un gué ; son coût est sa longueur × le
//   coût moyen du terrain traversé (`territory.terrainCost`). Une diagonale n'est ouverte que si l'un des deux chemins
//   en équerre l'est aussi : pas de fuite par les coins.
import { CONFIG } from '../config';
import { T, typeAt, type Terrain } from '../world/terrain';

/** Propagation d'un bâtiment : cases atteintes et coût pour y arriver, par coût croissant. */
export interface Spread { cells: Int32Array; cost: Float32Array }

export interface TerritoryCosts {
  terrain: Terrain;
  n: number;
  cell: number;
  /** Point d'ancrage de chaque case. */
  ax: Float32Array;
  ay: Float32Array;
  /** 1 : case d'eau (centre sur rivière, lac ou mer, aucun gué dans la case). */
  water: Uint8Array;
  /** 1 : case de gué (centre sur l'eau, ancrée sur un gué qu'elle contient). */
  ford: Uint8Array;
  /** Coût de chaque passage (case × 8, dans l'ordre de `DIRS`) ; Infinity : bloqué (bord de carte compris). */
  step: Float32Array;
  /** Plus petit coût de passage : largeur des paquets de la propagation (exacte : un pas ne reste jamais dans son paquet). */
  minStep: number;
  /** Propagations déjà calculées, par position et rayon (le terrain ne change pas). */
  cache: Map<string, Spread>;
  /** Premières cases depuis un point (`seedsOf`), par position. */
  seeds: Map<string, Seeds>;
  /** Coût depuis un point vers toutes les cases, sans limite (`fieldOf`), par position. */
  fields: Map<string, Float64Array>;
  /** Coût de chaque type de terrain (index = valeur de T). */
  table: number[];
}

/** Premières cases d'une propagation depuis un point, et le coût pour les atteindre. */
export interface Seeds { cells: number[]; cost: number[] }

/** Les 8 directions des passages : est, sud-est, sud, sud-ouest, ouest, nord-ouest, nord, nord-est. */
export const DIRS: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** Eau qui arrête l'influence : rivière ou lac (mer comprise) dont le coût est Infinity. Une rivière à coût fini
 *  (Paul, 2026-12-12 : l'influence ignore les rivières) se traverse comme une terre. */
const isWaterType = (table: number[], t: number) => (t === T.river || t === T.lake) && !(table[t] < Infinity);

/** Coût de chaque type de terrain (index = valeur de T), lu dans la configuration. */
function costTable(): number[] {
  const C = CONFIG.territory.terrainCost;
  const table: number[] = [];
  for (const [name, v] of Object.entries(T)) table[v] = C[name as keyof typeof C];
  return table;
}

/** Coût du segment (x0, y0) → (x1, y1) : longueur × coût moyen du terrain le long du segment (pas de cell / 4) ;
 *  Infinity s'il touche un sommet, ou de l'eau sans passer par un gué (l'eau franchie au gué coûte comme le gué). */
function segmentCost(t: Terrain, table: number[], x0: number, y0: number, x1: number, y1: number): number {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(d / (t.cell / 4)));
  let sum = 0, water = false, ford = false;
  for (let k = 0; k <= steps; k++) {
    const type = typeAt(t, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
    let c = table[type];
    if (type === T.ford) ford = true;
    if (!(c < Infinity)) {
      if (!isWaterType(table, type)) return Infinity; // sommet
      water = true;
      c = table[T.ford];
    }
    sum += c;
  }
  if (water && !ford) return Infinity;
  return (d * sum) / (steps + 1);
}

const costsCache = new WeakMap<Terrain, TerritoryCosts>();

/** Passages de la carte, calculés au premier appel (à la création de la partie) puis gardés. */
export function territoryCosts(terrain: Terrain): TerritoryCosts {
  let k = costsCache.get(terrain);
  if (!k) costsCache.set(terrain, (k = buildCosts(terrain)));
  return k;
}

function buildCosts(t: Terrain): TerritoryCosts {
  const cell = CONFIG.territory.cell, n = Math.ceil(t.size / cell), N = n * n;
  const table = costTable();
  const ax = new Float32Array(N), ay = new Float32Array(N), water = new Uint8Array(N), ford = new Uint8Array(N);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const c = j * n + i, cx = (i + 0.5) * cell, cy = (j + 0.5) * cell;
      ax[c] = cx; ay[c] = cy;
      if (!isWaterType(table, typeAt(t, cx, cy))) continue;
      // centre sur l'eau : ancrée sur le gué le plus proche du centre parmi les cases de 20 u de la case, sinon eau
      let bd = Infinity;
      const ti0 = Math.floor((i * cell) / t.cell), ti1 = Math.min(t.w - 1, Math.floor(((i + 1) * cell - 1e-6) / t.cell));
      const tj0 = Math.floor((j * cell) / t.cell), tj1 = Math.min(t.h - 1, Math.floor(((j + 1) * cell - 1e-6) / t.cell));
      for (let tj = tj0; tj <= tj1; tj++) {
        for (let ti = ti0; ti <= ti1; ti++) {
          if (t.types[tj * t.w + ti] !== T.ford) continue;
          const fx = (ti + 0.5) * t.cell, fy = (tj + 0.5) * t.cell;
          if (fx < i * cell || fx >= (i + 1) * cell || fy < j * cell || fy >= (j + 1) * cell) continue;
          const d = Math.hypot(fx - cx, fy - cy);
          if (d < bd) { bd = d; ax[c] = fx; ay[c] = fy; }
        }
      }
      if (bd === Infinity) water[c] = 1;
      else ford[c] = 1;
    }
  }
  const step = new Float32Array(N * 8).fill(Infinity);
  // passages est, sud-est, sud, sud-ouest (le retour coûte pareil)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const c = j * n + i;
      if (water[c]) continue;
      for (let e = 0; e < 4; e++) {
        const a = i + DIRS[e][0], b = j + DIRS[e][1];
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a;
        if (water[q]) continue;
        const w = segmentCost(t, table, ax[c], ay[c], ax[q], ay[q]);
        step[c * 8 + e] = w;
        step[q * 8 + e + 4] = w;
      }
    }
  }
  // diagonales : ouvertes seulement si l'un des deux chemins en équerre l'est (pas de fuite entre deux coins d'eau)
  const open = (c: number, e: number) => step[c * 8 + e] < Infinity;
  const dirOf = (dx: number, dy: number) => DIRS.findIndex(([x, y]) => x === dx && y === dy);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const c = j * n + i;
      for (let e = 1; e < 8; e += 2) {
        if (!open(c, e)) continue;
        const [dx, dy] = DIRS[e];
        const h = c + dx, v = c + dy * n; // voisines en équerre (dans la carte : la diagonale l'est)
        const viaH = open(c, dirOf(dx, 0)) && open(h, dirOf(0, dy));
        const viaV = open(c, dirOf(0, dy)) && open(v, dirOf(dx, 0));
        if (!viaH && !viaV) step[c * 8 + e] = Infinity;
      }
    }
  }
  let minStep = Infinity;
  for (let k = 0; k < step.length; k++) if (step[k] > 0 && step[k] < minStep) minStep = step[k];
  return { terrain: t, n, cell, ax, ay, water, ford, step, minStep: minStep < Infinity ? minStep : cell, cache: new Map(), seeds: new Map(), fields: new Map(), table };
}

/** Premières cases d'une propagation depuis (x, y) : la case qui le contient et ses 8 voisines, atteintes en ligne
 *  droite depuis le point (mêmes règles que les passages). */
export function seedsOf(k: TerritoryCosts, x: number, y: number): Seeds {
  const key = `${x},${y}`;
  const hit = k.seeds.get(key);
  if (hit) return hit;
  const table = k.table, n = k.n;
  const i0 = Math.floor(x / k.cell), j0 = Math.floor(y / k.cell);
  const cells: number[] = [], cost: number[] = [];
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const q = j * n + i;
      if (k.water[q]) continue;
      const d = segmentCost(k.terrain, table, x, y, k.ax[q], k.ay[q]);
      if (d < Infinity) { cells.push(q); cost.push(d); }
    }
  }
  if (k.seeds.size >= CONFIG.territory.spreadCache) k.seeds.clear();
  k.seeds.set(key, { cells, cost });
  return { cells, cost };
}

// mémoire de travail de la propagation (réutilisée d'un appel à l'autre)
const work = { gen: 0, dist: new Float64Array(0), seen: new Int32Array(0), done: new Int32Array(0), buckets: [] as number[][] };

/**
 * Propagation (Dijkstra par paquets, exacte) depuis (x, y), tant que le coût reste sous `limit`. `visit(c, coût)` est
 * appelée une fois par case atteinte, par coût croissant ; elle renvoie 0 pour continuer à partir de la case, 1 pour
 * ne pas aller plus loin depuis elle, 2 pour tout arrêter. `wall` (murs de frontière, `lieux.wall`) : cases où l'on
 * n'entre pas, et entre deux d'entre elles voisines en diagonale on ne passe pas.
 */
export function propagate(k: TerritoryCosts, x: number, y: number, limit: number, visit: (c: number, cost: number) => number, wall?: Uint8Array): void {
  const n = k.n, N = n * n, W = k.minStep, step = k.step;
  if (work.dist.length < N) { work.dist = new Float64Array(N); work.seen = new Int32Array(N); work.done = new Int32Array(N); work.gen = 0; }
  const gen = ++work.gen, dist = work.dist, seen = work.seen, done = work.done, buckets = work.buckets;
  const off = DIRS.map(([dx, dy]) => dx + dy * n);
  let top = -1;
  const push = (c: number, d: number) => {
    if (seen[c] === gen && d >= dist[c]) return;
    seen[c] = gen;
    dist[c] = d;
    const b = Math.floor(d / W);
    while (buckets.length <= b) buckets.push([]);
    buckets[b].push(c);
    if (b > top) top = b;
  };
  const seeds = seedsOf(k, x, y);
  for (let s = 0; s < seeds.cells.length; s++) if (seeds.cost[s] < limit && !(wall && wall[seeds.cells[s]])) push(seeds.cells[s], seeds.cost[s]);
  let stop = false;
  for (let b = 0; b <= top; b++) {
    const list = buckets[b];
    if (stop || b * W >= limit) { list.length = 0; continue; }
    for (let t = 0; t < list.length && !stop; t++) {
      const c = list[t];
      if (done[c] === gen) continue;
      done[c] = gen;
      const d = dist[c];
      const r = visit(c, d);
      if (r === 2) { stop = true; break; }
      if (r === 1) continue;
      const base = c * 8;
      for (let e = 0; e < 8; e++) {
        const nd = d + step[base + e];
        if (!(nd < limit)) continue;
        const q = c + off[e];
        if (wall && (wall[q] || (DIRS[e][0] !== 0 && DIRS[e][1] !== 0 && wall[c + DIRS[e][0]] && wall[c + DIRS[e][1] * n]))) continue;
        if (done[q] !== gen) push(q, nd);
      }
    }
    list.length = 0;
  }
}

/** Propagation d'un bâtiment de rayon R en (x, y), gardée en mémoire (même position, même rayon : même résultat). */
/** Coût depuis (x, y) vers chaque case, sans limite (Infinity : inatteignable), gardé en mémoire par position :
 *  le rattachement d'un bâtiment hors de portée de tous ses châteaux s'en sert à chaque recalcul. */
export function fieldOf(k: TerritoryCosts, x: number, y: number, store: Map<string, Float64Array> | null = k.fields): Float64Array {
  const key = `${x},${y}`;
  const hit = store?.get(key);
  if (hit) return hit;
  const f = new Float64Array(k.n * k.n).fill(Infinity);
  propagate(k, x, y, Infinity, (c, d) => { f[c] = d; return 0; });
  if (store) {
    if (store.size >= CONFIG.territory.fieldCache) store.clear();
    store.set(key, f);
  }
  return f;
}

export function spreadOf(k: TerritoryCosts, x: number, y: number, R: number, cache: Map<string, Spread> | null = k.cache, wall?: { mask: Uint8Array; key: string }): Spread {
  const key = wall ? `${x},${y},${R},${wall.key}` : `${x},${y},${R}`;
  const hit = cache?.get(key);
  if (hit) return hit;
  const cells: number[] = [], cost: number[] = [];
  propagate(k, x, y, R, (c, d) => { cells.push(c); cost.push(d); return 0; }, wall?.mask);
  const s = { cells: Int32Array.from(cells), cost: Float32Array.from(cost) };
  if (cache) {
    if (cache.size >= CONFIG.territory.spreadCache) cache.clear();
    cache.set(key, s);
  }
  return s;
}
