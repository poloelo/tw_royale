// Génération de la carte à partir d'une graine. Le monde est continu ; la grille
// `types` n'est qu'un échantillonnage interne (jamais affiché tel quel).
import { CONFIG, type MapType } from '../config';
import { fbm, makeNoise2D } from '../noise';
import { Rng } from '../rng';
import type { Vec } from '../types';

export const T = { plain: 0, forest: 1, mountain: 2, peak: 3, river: 4, ford: 5, lake: 6 } as const;
export type TerrainType = (typeof T)[keyof typeof T];
export const TERRAIN_NAMES = ['Plaine', 'Forêt', 'Montagne', 'Sommet', 'Rivière', 'Gué', 'Lac'];

export interface TerrainFields {
  /** Altitude ≈ [0, 1]. */
  elev(x: number, y: number): number;
  /** Humidité ≈ [0, 1] (forêts). */
  moist(x: number, y: number): number;
}

export interface Thresholds { lake: number; mountain: number; peak: number; forest: number }

export interface Terrain {
  seed: number;
  /** Type de carte (continent, archipel, grand fleuve, montagnes, plaines). */
  mapType: MapType;
  size: number;
  cell: number;
  w: number;
  h: number;
  types: Uint8Array;
  thresholds: Thresholds;
  rivers: Vec[][];
  fords: Vec[];
  fields: TerrainFields;
  /** Fertilité du sol (multiplicateur du grain), grille de CONFIG.fertility.cell unités, `fn` cases de côté. */
  fertility: Float32Array;
  fn: number;
  /** 1 : cellule praticable reliée au reste de la carte (les petites îles isolées ne sont pas constructibles). */
  reach: Uint8Array;
}

export function createFields(seed: number, mapType: MapType = 'continent'): TerrainFields {
  const ne = makeNoise2D(seed);
  const nm = makeNoise2D(seed ^ 0x9e3779b9);
  const es = CONFIG.terrain.elevationScale;
  const ms = CONFIG.terrain.moistureScale;
  const size = CONFIG.world.size;
  const base = (x: number, y: number) => 0.5 + 0.5 * fbm(ne, x / es + 10.3, y / es + 4.7, 5);
  const moist = (x: number, y: number) => 0.5 + 0.5 * fbm(nm, x / ms + 3.1, y / ms + 8.9, 4);
  if (mapType === 'archipel') {
    // la mer gagne vers les bords : des îles au milieu, aucune terre collée au cadre
    return { moist, elev: (x, y) => {
      const ex = Math.min(x, size - x, y, size - y) / (size * 0.18);
      return base(x, y) - 0.25 * Math.max(0, 1 - ex);
    } };
  }
  if (mapType === 'fleuve') {
    // une vallée profonde qui traverse la carte d'un bord à l'autre (sous le niveau des lacs : c'est le fleuve)
    const R = CONFIG.maps.fleuve.river!;
    const ch = greatRiver(seed, size);
    return { moist, elev: (x, y) => {
      const d = ch.dist(x, y);
      const e = base(x, y);
      if (d < R.halfWidth) return -0.2 - 0.2 * (1 - d / R.halfWidth);
      return e - 0.18 * Math.max(0, 1 - (d - R.halfWidth) / 260); // berges basses et larges
    } };
  }
  return { elev: base, moist };
}

/** Tracé du grand fleuve (carte « Grand fleuve ») : ligne sinueuse d'un bord à l'autre, horizontale ou verticale. */
export function greatRiver(seed: number, size: number): { dist: (x: number, y: number) => number; points: Vec[] } {
  const R = CONFIG.maps.fleuve.river!;
  const rng = new Rng(seed ^ 0x77f1e5);
  const vertical = rng.next() < 0.5;
  const p1 = rng.next() * Math.PI * 2, p2 = rng.next() * Math.PI * 2, off = 0.4 + rng.next() * 0.2;
  const center = (u: number) => size * (off + R.meander * Math.sin((u / size) * Math.PI * 2 * 0.9 + p1) + R.meander * 0.45 * Math.sin((u / size) * Math.PI * 2 * 2.1 + p2));
  const points: Vec[] = [];
  for (let u = 0; u <= size; u += 40) points.push(vertical ? { x: center(u), y: u } : { x: u, y: center(u) });
  return {
    points,
    dist: (x, y) => {
      // distance au tracé, approchée par la distance perpendiculaire à l'axe (méandres doux), corrigée par la pente
      const u = vertical ? y : x, v = vertical ? x : y;
      const c = center(u), slope = (center(u + 5) - center(u - 5)) / 10;
      return Math.abs(v - c) / Math.sqrt(1 + slope * slope);
    },
  };
}

/** Remplace pendant `fn` les réglages du type de carte, puis rétablit ceux d'origine. */
export function withMapSettings<R>(mapType: MapType, fn: () => R): R {
  const m = CONFIG.maps[mapType];
  const groups: [Record<string, number>, Partial<Record<string, number>> | undefined][] = [
    [CONFIG.terrain as unknown as Record<string, number>, m.terrain],
    [CONFIG.fertility as unknown as Record<string, number>, m.fertility],
    [CONFIG.water as unknown as Record<string, number>, m.water],
  ];
  const saved = groups.map(([target]) => ({ ...target }));
  for (const [target, over] of groups) if (over) Object.assign(target, over);
  try { return fn(); } finally { groups.forEach(([target], i) => Object.assign(target, saved[i])); }
}

/** Terrain « naturel » (sans les rivières) pour une altitude et une humidité données. */
export function classifyNatural(e: number, m: number, th: Thresholds): TerrainType {
  if (e < th.lake) return T.lake;
  if (e >= th.peak) return T.peak;
  if (e >= th.mountain) return T.mountain;
  if (m > th.forest) return T.forest;
  return T.plain;
}

export function generateTerrain(seed: number, mapType: MapType = 'continent'): Terrain {
  return withMapSettings(mapType, () => buildTerrain(seed, mapType));
}

function buildTerrain(seed: number, mapType: MapType): Terrain {
  const { size, navCell: cell } = CONFIG.world;
  const tc = CONFIG.terrain;
  const w = Math.ceil(size / cell), h = w;
  const fields = createFields(seed, mapType);
  const elev = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) elev[j * w + i] = fields.elev((i + 0.5) * cell, (j + 0.5) * cell);
  const sorted = Float32Array.from(elev).sort();
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const thresholds: Thresholds = { lake: q(tc.lakeShare), mountain: q(1 - tc.mountainShare), peak: q(1 - tc.peakShare), forest: tc.forestMoisture };

  const types = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      types[j * w + i] = classifyNatural(elev[j * w + i], fields.moist((i + 0.5) * cell, (j + 0.5) * cell), thresholds);
    }
  }
  const terrain: Terrain = { seed, mapType, size, cell, w, h, types, thresholds, rivers: [], fords: [], fields, fertility: new Float32Array(0), fn: 0, reach: new Uint8Array(w * h) };
  carveRivers(terrain, new Rng(seed ^ 0x51ed27));
  if (mapType === 'fleuve') greatRiverFords(terrain);
  connectRegions(terrain);
  computeFertility(terrain);
  return terrain;
}

/** Gués du grand fleuve : peu nombreux (un pour `fordEvery` u), répartis le long du tracé. */
function greatRiverFords(t: Terrain) {
  const R = CONFIG.maps.fleuve.river!, W = CONFIG.terrain;
  const { points } = greatRiver(t.seed, t.size);
  const n = Math.max(2, Math.round(t.size / R.fordEvery));
  for (let k = 0; k < n; k++) {
    const p = points[Math.round(((k + 0.5) / n) * (points.length - 1))];
    let made = false;
    forCellsNearSegment(t, p.x, p.y, p.x, p.y, R.halfWidth + W.fordRadius, (idx) => {
      if (t.types[idx] === T.lake || t.types[idx] === T.river) { t.types[idx] = T.ford; made = true; }
    });
    if (made) t.fords.push({ x: p.x, y: p.y });
  }
}

/** Régions praticables (4-connexité) : étiquette de chaque cellule (-1 : infranchissable) et taille de chaque région. */
function labelRegions(t: Terrain): { label: Int32Array; sizes: number[] } {
  const { w, h, types } = t, n = w * h, label = new Int32Array(n).fill(-1), sizes: number[] = [];
  const stack: number[] = [];
  for (let k = 0; k < n; k++) {
    if (label[k] >= 0 || !(terrainSpeed(types[k]) > 0)) continue;
    const id = sizes.length;
    let size = 0;
    label[k] = id; stack.push(k);
    while (stack.length) {
      const c = stack.pop()!;
      size++;
      const i = c % w, j = (c - i) / w;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
        const nk = nj * w + ni;
        if (label[nk] < 0 && terrainSpeed(types[nk]) > 0) { label[nk] = id; stack.push(nk); }
      }
    }
    sizes.push(size);
  }
  return { label, sizes };
}

/**
 * Eau infranchissable sauf aux gués : chaque rive ou île d'au moins `water.minRegion` cellules est reliée au reste par
 * un gué, au passage le plus étroit (un col est ouvert de même à travers les sommets). Les terres plus petites restent
 * isolées et ne sont pas constructibles (`reach` = 0).
 */
function connectRegions(t: Terrain) {
  const W = CONFIG.water, { w, h, types } = t, n = w * h;
  for (let iter = 0; iter < 80; iter++) {
    const { label, sizes } = labelRegions(t);
    let main = 0;
    for (let r = 1; r < sizes.length; r++) if (sizes[r] > sizes[main]) main = r;
    // la plus grande région isolée d'abord
    let pick = -1;
    for (let r = 0; r < sizes.length; r++) if (r !== main && sizes[r] >= W.minRegion && (pick < 0 || sizes[r] > sizes[pick])) pick = r;
    if (pick < 0) {
      for (let k = 0; k < n; k++) t.reach[k] = label[k] === main ? 1 : 0;
      return;
    }
    // parcours en largeur depuis la région, à travers l'eau et les sommets, jusqu'à une autre région
    const parent = new Int32Array(n).fill(-2);
    let queue: number[] = [];
    for (let k = 0; k < n; k++) if (label[k] === pick) { parent[k] = -1; queue.push(k); }
    let hit = -1;
    while (queue.length && hit < 0) {
      const next: number[] = [];
      for (const c of queue) {
        const i = c % w, j = (c - i) / w;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + di, nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
          const nk = nj * w + ni;
          if (parent[nk] !== -2) continue;
          parent[nk] = c;
          if (label[nk] >= 0 && label[nk] !== pick) { hit = nk; break; }
          if (label[nk] < 0) next.push(nk);
        }
        if (hit >= 0) break;
      }
      queue = next;
    }
    if (hit < 0) { // rien à relier (ne devrait pas arriver) : la région reste isolée
      for (let k = 0; k < n; k++) t.reach[k] = label[k] === main ? 1 : 0;
      return;
    }
    const path: number[] = [];
    for (let c = parent[hit]; c >= 0 && label[c] !== pick; c = parent[c]) path.push(c);
    for (const c of path) {
      const i = c % w, j = (c - i) / w;
      for (let dj = -W.fordHalfWidth; dj <= W.fordHalfWidth; dj++) {
        for (let di = -W.fordHalfWidth; di <= W.fordHalfWidth; di++) {
          const ni = i + di, nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
          const k = nj * w + ni;
          if (types[k] === T.river || types[k] === T.lake) types[k] = T.ford;
          else if (types[k] === T.peak) types[k] = T.mountain;
        }
      }
    }
    if (path.length) {
      const m = path[Math.floor(path.length / 2)], i = m % w;
      t.fords.push({ x: (i + 0.5) * t.cell, y: ((m - i) / w + 0.5) * t.cell });
    }
  }
  const { label, sizes } = labelRegions(t);
  let main = 0;
  for (let r = 1; r < sizes.length; r++) if (sizes[r] > sizes[main]) main = r;
  for (let k = 0; k < n; k++) t.reach[k] = label[k] === main ? 1 : 0;
}

/** Distance à l'eau de chaque cellule de terrain (transformée de distance en deux passes, approchée). */
function waterDistanceGrid(t: Terrain): Float32Array {
  const { w, h, cell } = t, d = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) d[k] = isWater(t.types[k]) ? 0 : 1e9;
  const D = cell, Dd = cell * Math.SQRT2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    if (i > 0) d[k] = Math.min(d[k], d[k - 1] + D);
    if (j > 0) d[k] = Math.min(d[k], d[k - w] + D);
    if (i > 0 && j > 0) d[k] = Math.min(d[k], d[k - w - 1] + Dd);
    if (i < w - 1 && j > 0) d[k] = Math.min(d[k], d[k - w + 1] + Dd);
  }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) {
    const k = j * w + i;
    if (i < w - 1) d[k] = Math.min(d[k], d[k + 1] + D);
    if (j < h - 1) d[k] = Math.min(d[k], d[k + w] + D);
    if (i < w - 1 && j < h - 1) d[k] = Math.min(d[k], d[k + w + 1] + Dd);
    if (i > 0 && j < h - 1) d[k] = Math.min(d[k], d[k + w - 1] + Dd);
  }
  return d;
}

/** Fertilité : bonus de l'eau, plaines riches tirées d'un bruit, malus de la forêt et de la montagne. */
function computeFertility(t: Terrain) {
  const F = CONFIG.fertility, fc = F.cell, fn = Math.ceil(t.size / fc);
  const noise = makeNoise2D(t.seed ^ 0x7f4a7c15);
  const wd = waterDistanceGrid(t);
  const out = new Float32Array(fn * fn);
  const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  for (let j = 0; j < fn; j++) {
    for (let i = 0; i < fn; i++) {
      const x = (i + 0.5) * fc, y = (j + 0.5) * fc;
      const k = cellIndex(t, x, y), type = t.types[k];
      const water = Math.max(0, 1 - wd[k] / F.waterRange);
      const n = 0.5 + 0.5 * fbm(noise, x / F.noiseScale + 5.1, y / F.noiseScale + 1.7, 3);
      let v = F.base + (1 - F.base) * Math.max(water, smooth(F.richFrom, F.richFull, n));
      if (type === T.forest) v *= F.forest;
      else if (type === T.mountain || type === T.peak) v *= F.mountain;
      out[j * fn + i] = F.min + (F.max - F.min) * Math.pow(v, F.curve);
    }
  }
  t.fertility = out;
  t.fn = fn;
}

/** Fertilité du sol en (x, y), interpolée. */
export function fertilityAt(t: Terrain, x: number, y: number): number {
  const fc = CONFIG.fertility.cell, n = t.fn;
  const gx = Math.max(0, Math.min(n - 1.001, x / fc - 0.5)), gy = Math.max(0, Math.min(n - 1.001, y / fc - 0.5));
  const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j;
  const f = t.fertility, k = j * n + i;
  return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + n] * (1 - u) + f[k + n + 1] * u) * v;
}

function carveRivers(t: Terrain, rng: Rng) {
  const tc = CONFIG.terrain;
  const starts: Vec[] = [];
  for (let r = 0; r < tc.rivers; r++) {
    for (let attempt = 0; attempt < 80; attempt++) {
      const x = 200 + rng.next() * (t.size - 400);
      const y = 200 + rng.next() * (t.size - 400);
      const e = t.fields.elev(x, y);
      if (e < t.thresholds.mountain - 0.07 || e >= t.thresholds.mountain) continue;
      if (starts.some((s) => Math.hypot(s.x - x, s.y - y) < 700)) continue;
      const path = traceRiver(t, x, y, rng);
      if (polylineLength(path) < tc.minRiverLength) continue;
      starts.push({ x, y });
      t.rivers.push(path);
      rasterizeRiver(t, path);
      break;
    }
  }
}

function traceRiver(t: Terrain, x0: number, y0: number, rng: Rng): Vec[] {
  const pts: Vec[] = [{ x: x0, y: y0 }];
  let x = x0, y = y0;
  const a = rng.next() * Math.PI * 2;
  let dx = Math.cos(a), dy = Math.sin(a);
  const step = 20;
  for (let s = 0; s < 500; s++) {
    const gx = t.fields.elev(x + 15, y) - t.fields.elev(x - 15, y);
    const gy = t.fields.elev(x, y + 15) - t.fields.elev(x, y - 15);
    const g = Math.hypot(gx, gy);
    const wob = (rng.next() - 0.5) * 0.25;
    // inertie forte + pente : méandres doux, pas de boucles
    let nx = dx * 0.9 - dy * wob, ny = dy * 0.9 + dx * wob;
    if (g > 1e-6) { nx -= (gx / g) * 0.3; ny -= (gy / g) * 0.3; }
    const n = Math.hypot(nx, ny) || 1;
    dx = nx / n; dy = ny / n;
    x += dx * step; y += dy * step;
    if (x < 0 || y < 0 || x > t.size || y > t.size) {
      pts.push({ x: Math.max(0, Math.min(t.size, x)), y: Math.max(0, Math.min(t.size, y)) });
      break;
    }
    // ne jamais repasser près de son propre tracé
    if (pts.slice(0, -8).some((p) => Math.hypot(p.x - x, p.y - y) < 90)) break;
    pts.push({ x, y });
    const type = typeAt(t, x, y);
    if (type === T.lake || type === T.river) break; // se jette dans un lac ou une autre rivière
  }
  return pts;
}

export function polylineLength(pts: Vec[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return l;
}

export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax, vy = by - ay;
  const l2 = vx * vx + vy * vy;
  const k = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
  return Math.hypot(px - (ax + vx * k), py - (ay + vy * k));
}

/** Applique `fn` à chaque cellule dont le centre est à moins de `r` du segment AB. */
export function forCellsNearSegment(t: Terrain, ax: number, ay: number, bx: number, by: number, r: number, fn: (idx: number) => void) {
  const c = t.cell;
  const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / c)), i1 = Math.min(t.w - 1, Math.floor((Math.max(ax, bx) + r) / c));
  const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / c)), j1 = Math.min(t.h - 1, Math.floor((Math.max(ay, by) + r) / c));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (distToSegment((i + 0.5) * c, (j + 0.5) * c, ax, ay, bx, by) <= r) fn(j * t.w + i);
    }
  }
}

function rasterizeRiver(t: Terrain, pts: Vec[]) {
  const tc = CONFIG.terrain;
  for (let i = 1; i < pts.length; i++) {
    forCellsNearSegment(t, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y, tc.riverWidth / 2, (idx) => {
      if (t.types[idx] !== T.lake) t.types[idx] = T.river;
    });
  }
  // gués réguliers le long de la rivière
  let acc = 0;
  let next = tc.fordEvery / 2;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    while (acc + seg >= next) {
      const k = (next - acc) / seg;
      const fx = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k;
      const fy = pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k;
      if (typeAt(t, fx, fy) === T.river) {
        t.fords.push({ x: fx, y: fy });
        forCellsNearSegment(t, fx, fy, fx, fy, tc.fordRadius, (idx) => {
          if (t.types[idx] === T.river) t.types[idx] = T.ford;
        });
      }
      next += tc.fordEvery;
    }
    acc += seg;
  }
}

export function cellIndex(t: Terrain, x: number, y: number): number {
  const i = Math.max(0, Math.min(t.w - 1, Math.floor(x / t.cell)));
  const j = Math.max(0, Math.min(t.h - 1, Math.floor(y / t.cell)));
  return j * t.w + i;
}

export function typeAt(t: Terrain, x: number, y: number): TerrainType {
  return t.types[cellIndex(t, x, y)] as TerrainType;
}

export function inWorld(t: Terrain, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < t.size && y < t.size;
}

/** Multiplicateur de vitesse d'un terrain (0 = infranchissable). Lu dans CONFIG à chaque appel : une partie
 *  personnalisée peut changer `speed` (avant, une table figée au chargement du module). */
export function terrainSpeed(type: number): number {
  const S = CONFIG.speed;
  return type === T.plain ? S.plain : type === T.forest ? S.forest : type === T.mountain ? S.mountain : type === T.ford ? S.ford : 0;
}

export const isWater = (type: number) => type === T.river || type === T.ford || type === T.lake;
/** Peut-on construire sur ce terrain ? */
export const isBuildableTerrain = (type: number) => type === T.plain || type === T.forest || type === T.mountain;

/** Cellule reliée au reste de la carte (constructible) ? */
export function reachableAt(t: Terrain, x: number, y: number): boolean {
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  return i >= 0 && j >= 0 && i < t.w && j < t.h && (t.reach.length === 0 || t.reach[j * t.w + i] === 1);
}

/** Distance (approchée à la cellule) à l'eau la plus proche, plafonnée à `max`. */
export function waterDistance(t: Terrain, x: number, y: number, max: number): number {
  const c = t.cell;
  const r = Math.ceil(max / c);
  const ci = Math.floor(x / c), cj = Math.floor(y / c);
  let best = max;
  for (let j = cj - r; j <= cj + r; j++) {
    if (j < 0 || j >= t.h) continue;
    for (let i = ci - r; i <= ci + r; i++) {
      if (i < 0 || i >= t.w || !isWater(t.types[j * t.w + i])) continue;
      const d = Math.hypot((i + 0.5) * c - x, (j + 0.5) * c - y) - c / 2;
      if (d < best) best = Math.max(0, d);
    }
  }
  return best;
}
