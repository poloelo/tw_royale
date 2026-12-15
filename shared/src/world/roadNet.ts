// Réseau de routes du rework « routes et régiments » (docs/rework-routes.md, étape 1). Généré une fois avec la carte,
// d'après le terrain et la place des lieux (châteaux possibles, forts, villages) : les mêmes entrées donnent le même
// réseau.
//
// - Nœuds : un par lieu, plus les carrefours (là où deux routes se rejoignent ou se séparent, et au bout de chaque pont
//   ou gué). Arêtes : des tronçons de route, de pont ou de gué, chacun avec son tracé.
// - Quelles routes : l'arbre couvrant le plus court (tout est relié), plus une part des arêtes du graphe de Gabriel
//   (des boucles) ; ce qui n'en reçoit pas donne des culs-de-sac.
// - Tracé : A* sur la grille de navigation. Les cellules déjà en route coûtent moins : une nouvelle route rejoint les
//   anciennes, d'où des carrefours en T ou en Y et des goulots dans les cols. Une rivière ne se franchit qu'à un gué de
//   la carte ou à un pont : les places de pont sont choisies avant les tracés, le long des rivières, loin des gués.
import { CONFIG } from '../config';
import { Rng } from '../rng';
import type { Vec } from '../types';
import { greatRiver, T, type Terrain } from './terrain';

export type RoadKind = 'road' | 'bridge' | 'ford';
export interface RoadNode { id: number; x: number; y: number; /** Nœud d'un lieu (sinon carrefour). */ site: boolean }
export interface RoadEdge { id: number; a: number; b: number; kind: RoadKind; pts: Vec[]; len: number }
export interface RoadNet {
  nodes: RoadNode[];
  edges: RoadEdge[];
  /** Arêtes de chaque nœud. */
  adj: number[][];
  /** Index des tronçons de tracé : case de `cell` u → [arête, segment]. */
  index: Map<number, [number, number][]>;
  cell: number;
}

const SQRT2 = Math.SQRT2;

/** Réglages de génération du type de carte (`routes.gen`, remplacés par `maps.<type>.routes`). */
function genSettings(t: Terrain) {
  return { ...CONFIG.routes.gen, ...(CONFIG.maps[t.mapType]?.routes ?? {}) };
}

/** Le réseau d'une carte, reliant tous les `sites` (une position par lieu, emplacements de château compris). */
export function buildRoadNet(t: Terrain, sites: Vec[], seed: number): RoadNet {
  const G = genSettings(t);
  const rng = new Rng((seed * 48271) ^ 0x70ad);
  const { w, h, cell } = t, n = w * h;

  // 1. coût de chaque cellule pour un tracé ; places de pont sur les rivières
  const base = new Float32Array(n);
  const bridge = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const ty = t.types[k];
    base[k] = ty === T.plain ? G.cost.plain : ty === T.forest ? G.cost.forest : ty === T.mountain ? G.cost.mountain
      : ty === T.ford ? (CONFIG.routes.fordsAsBridges ? G.cost.bridge : G.cost.ford) : Infinity;
    // plus de gués (`routes.fordsAsBridges`) : le passage à gué devient un pont
    if (ty === T.ford && CONFIG.routes.fordsAsBridges) bridge[k] = 1;
  }
  const rivers: { pts: Vec[]; half: number }[] = t.rivers.map((pts) => ({ pts, half: CONFIG.terrain.riverWidth / 2 }));
  if (t.mapType === 'fleuve' && CONFIG.maps.fleuve.river) rivers.push({ pts: greatRiver(t.seed, t.size).points, half: CONFIG.maps.fleuve.river.halfWidth });
  /** Places de pont : centre et direction de la rivière (pour savoir de quelle rive est un lieu). */
  const bridgeSites: { x: number; y: number; dx: number; dy: number }[] = [];
  for (const r of rivers) {
    // on longe la rivière par pas de `bridgeStep` u ; une place de pont là où l'on est à `bridgeGap` u au moins de tout
    // gué et à `bridgeEvery` u au moins (le long de la rivière) de la place précédente : les ponts tombent entre les gués
    let walked = 0, last = -Infinity, carry = 0;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
      for (let s = carry; s < d; s += G.bridgeStep) {
        const at = walked + s;
        if (at - last < G.bridgeEvery || at < G.bridgeStep * 2) continue;
        const x = a.x + ((b.x - a.x) * s) / d, y = a.y + ((b.y - a.y) * s) / d;
        if (t.fords.some((f) => Math.hypot(f.x - x, f.y - y) < G.bridgeGap)) continue;
        last = at;
        bridgeSites.push({ x, y, dx: (b.x - a.x) / d, dy: (b.y - a.y) / d });
        const R = r.half + G.bridgeRadius;
        const i0 = Math.max(0, Math.floor((x - R) / cell)), i1 = Math.min(w - 1, Math.floor((x + R) / cell));
        const j0 = Math.max(0, Math.floor((y - R) / cell)), j1 = Math.min(h - 1, Math.floor((y + R) / cell));
        for (let jj = j0; jj <= j1; jj++) for (let ii = i0; ii <= i1; ii++) {
          const k = jj * w + ii, ty = t.types[k];
          if ((ty === T.river || ty === T.lake) && Math.hypot((ii + 0.5) * cell - x, (jj + 0.5) * cell - y) <= R) { bridge[k] = 1; base[k] = G.cost.bridge; }
        }
      }
      carry = (((carry - d) % G.bridgeStep) + G.bridgeStep) % G.bridgeStep;
      walked += d;
    }
  }

  // 2. nœuds des lieux
  const nodes: RoadNode[] = [];
  const nodeCell = new Int32Array(n).fill(-1);
  const cellOf = (x: number, y: number) => Math.max(0, Math.min(h - 1, Math.floor(y / cell))) * w + Math.max(0, Math.min(w - 1, Math.floor(x / cell)));
  const siteNode: number[] = [];
  for (const s of sites) {
    let c = cellOf(s.x, s.y);
    if (nodeCell[c] >= 0) { siteNode.push(nodeCell[c]); continue; }
    if (!Number.isFinite(base[c])) c = nearestOpen(base, w, h, c);
    const id = nodes.length;
    nodes.push({ id, x: s.x, y: s.y, site: true });
    nodeCell[c] = id;
    siteNode.push(id);
  }

  // 3. paires à relier : arbre couvrant le plus court, puis une part des arêtes de Gabriel
  const pairs = gabriel(nodes);
  pairs.sort((p, q) => p[2] - q[2]);
  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const tree: [number, number, number][] = [], extra: [number, number, number][] = [];
  for (const p of pairs) {
    const ra = find(p[0]), rb = find(p[1]);
    if (ra !== rb) { parent[ra] = rb; tree.push(p); } else if (p[2] <= G.maxEdge && rng.next() < G.loops) extra.push(p);
  }

  // 4. tracés, intégrés au réseau au fur et à mesure
  // chaque place de pont relie le lieu le plus proche de chaque rive (à `bridgeReach` u au plus) : les ponts servent
  const crossings: [number, number, number][] = [];
  const has = new Set([...tree, ...extra].map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`));
  for (const bs of bridgeSites) {
    let left = -1, right = -1, dl = G.bridgeReach, dr = G.bridgeReach;
    for (const nd of nodes) {
      const d = Math.hypot(nd.x - bs.x, nd.y - bs.y);
      const side = bs.dx * (nd.y - bs.y) - bs.dy * (nd.x - bs.x);
      if (side > 0 && d < dl) { dl = d; left = nd.id; }
      if (side < 0 && d < dr) { dr = d; right = nd.id; }
    }
    if (left < 0 || right < 0) continue;
    const key = `${Math.min(left, right)}-${Math.max(left, right)}`;
    if (has.has(key)) continue;
    has.add(key);
    crossings.push([left, right, dl + dr]);
  }
  const net = new Builder(t, nodes, nodeCell, base, bridge);
  for (const [a, b] of [...tree, ...extra, ...crossings]) net.connect(a, b);
  // ce qui reste séparé (un tracé impossible) : relié au plus proche nœud du groupe principal
  net.joinComponents();

  // 5. arêtes finales : tracés lissés, coupés aux ponts et gués
  return net.finish(G.smooth);
}

/** Cellule franchissable la plus proche (anneaux). */
function nearestOpen(base: Float32Array, w: number, h: number, c: number): number {
  const ci = c % w, cj = Math.floor(c / w);
  for (let r = 1; r < 30; r++) {
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (i < 0 || j < 0 || i >= w || j >= h || Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
      if (Number.isFinite(base[j * w + i])) return j * w + i;
    }
  }
  return c;
}

/** Graphe de Gabriel des nœuds : [a, b, distance]. */
function gabriel(nodes: RoadNode[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, r2 = ((a.x - b.x) ** 2 + (a.y - b.y) ** 2) / 4;
      let ok = true;
      for (let k = 0; k < nodes.length && ok; k++) {
        if (k === i || k === j) continue;
        if ((nodes[k].x - mx) ** 2 + (nodes[k].y - my) ** 2 < r2) ok = false;
      }
      if (ok) out.push([i, j, Math.sqrt(r2) * 2]);
    }
  }
  return out;
}

interface BEdge { a: number; b: number; cells: number[] }

/** Construction du réseau en cellules : chaque route est une suite de cellules entre deux nœuds. */
class Builder {
  private readonly w: number;
  private readonly h: number;
  private readonly edges: (BEdge | null)[] = [];
  /** Arête et rang de chaque cellule de route (-1 : pas de route ; une cellule de nœud n'appartient à aucune arête). */
  private readonly roadEdge: Int32Array;
  private readonly roadIdx: Int32Array;
  private readonly g: Float32Array;
  private readonly came: Int32Array;
  private readonly stamp: Uint32Array;
  private readonly closed: Uint32Array;
  private search = 0;

  constructor(private t: Terrain, private nodes: RoadNode[], private nodeCell: Int32Array, private base: Float32Array, private bridge: Uint8Array) {
    this.w = t.w;
    this.h = t.h;
    const n = t.w * t.h;
    this.roadEdge = new Int32Array(n).fill(-1);
    this.roadIdx = new Int32Array(n).fill(-1);
    this.g = new Float32Array(n);
    this.came = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.closed = new Uint32Array(n);
  }

  private cellOfNode(id: number): number {
    for (let k = 0; k < this.nodeCell.length; k++) if (this.nodeCell[k] === id) return k;
    return -1;
  }

  private nodeCellCache = new Map<number, number>();
  private nodeAt(id: number): number {
    let c = this.nodeCellCache.get(id);
    if (c === undefined) { c = this.cellOfNode(id); this.nodeCellCache.set(id, c); }
    return c;
  }

  /** Coût d'entrée dans une cellule : moins cher si c'est déjà une route ou un nœud. */
  private cost(k: number): number {
    const c = this.base[k];
    return this.roadEdge[k] >= 0 || this.nodeCell[k] >= 0 ? c * CONFIG.routes.gen.reuse : c;
  }

  private astar(start: number, goal: number): number[] | null {
    const { w, h, g, came, stamp, closed } = this;
    const id = ++this.search;
    const gi = goal % w, gj = Math.floor(goal / w), minCost = CONFIG.routes.gen.reuse * CONFIG.routes.gen.cost.plain;
    const heap = new MinHeap();
    g[start] = 0; stamp[start] = id; came[start] = -1;
    heap.push(start, 0);
    while (heap.size) {
      const cur = heap.pop();
      if (cur === goal) break;
      if (closed[cur] === id) continue;
      closed[cur] = id;
      const ci = cur % w, cj = Math.floor(cur / w);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
        const nk = nj * w + ni;
        if (closed[nk] === id) continue;
        // une route ne passe par un nœud de lieu que s'il est son but (elle s'y arrêterait)
        if (this.nodeCell[nk] >= 0 && nk !== goal && this.nodes[this.nodeCell[nk]].site) continue;
        const c = this.cost(nk);
        if (!Number.isFinite(c)) continue;
        if (di && dj && (!Number.isFinite(this.base[cj * w + ni]) || !Number.isFinite(this.base[nj * w + ci]))) continue;
        const ng = g[cur] + c * (di && dj ? SQRT2 : 1);
        if (stamp[nk] !== id || ng < g[nk]) {
          stamp[nk] = id; g[nk] = ng; came[nk] = cur;
          const dx = Math.abs(ni - gi), dy = Math.abs(nj - gj);
          heap.push(nk, ng + (Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy)) * minCost);
        }
      }
    }
    if (stamp[goal] !== id) return null;
    const out: number[] = [];
    for (let k = goal; k !== -1; k = came[k]) out.push(k);
    return out.reverse();
  }

  private addEdge(a: number, b: number, cells: number[]): number {
    if (a === b && cells.length < 3) return -1;
    const id = this.edges.length;
    this.edges.push({ a, b, cells });
    for (let i = 1; i < cells.length - 1; i++) { this.roadEdge[cells[i]] = id; this.roadIdx[cells[i]] = i; }
    return id;
  }

  /** Nœud sur la cellule `c` : celui qui y est, sinon un carrefour qui coupe la route qui y passe (ou un carrefour seul). */
  private nodeOn(c: number): number {
    if (this.nodeCell[c] >= 0) return this.nodeCell[c];
    const id = this.nodes.length;
    this.nodes.push({ id, x: ((c % this.w) + 0.5) * this.t.cell, y: (Math.floor(c / this.w) + 0.5) * this.t.cell, site: false });
    this.nodeCell[c] = id;
    this.nodeCellCache.set(id, c);
    const e = this.roadEdge[c];
    if (e >= 0) {
      const E = this.edges[e]!, i = this.roadIdx[c];
      this.edges[e] = null;
      for (const k of E.cells) if (this.roadEdge[k] === e) { this.roadEdge[k] = -1; this.roadIdx[k] = -1; }
      this.addEdge(E.a, id, E.cells.slice(0, i + 1));
      this.addEdge(id, E.b, E.cells.slice(i));
    }
    return id;
  }

  /** Carrefour sur la cellule `c`, sans toucher aux routes qui y passent (découpe finale). */
  private plainNode(c: number): number {
    if (this.nodeCell[c] >= 0) return this.nodeCell[c];
    const id = this.nodes.length;
    this.nodes.push({ id, x: ((c % this.w) + 0.5) * this.t.cell, y: (Math.floor(c / this.w) + 0.5) * this.t.cell, site: false });
    this.nodeCell[c] = id;
    return id;
  }

  /** Relie deux nœuds par le tracé le moins cher, en suivant les routes existantes quand elles y mènent. */
  connect(a: number, b: number): boolean {
    const ca = this.nodeAt(a), cb = this.nodeAt(b);
    if (ca < 0 || cb < 0 || ca === cb) return false;
    const path = this.astar(ca, cb);
    if (!path) return false;
    const onNet = (k: number) => this.roadEdge[k] >= 0 || this.nodeCell[k] >= 0;
    let from = a, run: number[] = [ca];
    for (let i = 1; i < path.length; i++) {
      const c = path[i], prev = path[i - 1];
      const here = onNet(c), before = onNet(prev);
      if (!here) {
        // on quitte le réseau : un nœud là où l'on part
        if (before && run.length === 1 && i > 1) { from = this.nodeOn(prev); run = [prev]; }
        run.push(c);
        continue;
      }
      if (run.length > 1 || !before) {
        // on rejoint le réseau (ou un nœud) : nouvelle route depuis `from`
        const to = this.nodeOn(c);
        run.push(c);
        if (to !== from) this.addEdge(from, to, run);
        from = to; run = [c];
        continue;
      }
      // on suit le réseau : un saut d'une route à une autre sans nœud commun devient un carrefour
      const ep = this.roadEdge[prev], ec = this.roadEdge[c];
      if (ep >= 0 && ec >= 0 && ep !== ec && this.nodeCell[prev] < 0 && this.nodeCell[c] < 0) {
        const n1 = this.nodeOn(prev), n2 = this.nodeOn(c);
        if (n1 !== n2 && !this.linked(n1, n2)) this.addEdge(n1, n2, [prev, c]);
      }
      from = this.nodeCell[c] >= 0 ? this.nodeCell[c] : from;
      run = [c];
    }
    return true;
  }

  private linked(x: number, y: number): boolean {
    return this.edges.some((e) => e && ((e.a === x && e.b === y) || (e.a === y && e.b === x)));
  }

  /** Les groupes de nœuds de lieux séparés du groupe principal : reliés par leur paire la plus proche. */
  joinComponents() {
    for (let guard = 0; guard < 50; guard++) {
      const comp = this.components();
      const main = comp[this.nodes.findIndex((n) => n.site)];
      const lone = this.nodes.filter((n) => n.site && comp[n.id] !== main);
      if (!lone.length) return;
      let best: [number, number, number] | null = null;
      for (const p of lone) for (const q of this.nodes) {
        if (!q.site || comp[q.id] !== main) continue;
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (!best || d < best[2]) best = [p.id, q.id, d];
      }
      // impossible de le relier (île sans passage) : on s'arrête
      if (!best || !this.connect(best[0], best[1])) return;
    }
  }

  private components(): number[] {
    const comp = this.nodes.map((_, i) => i);
    const find = (i: number): number => (comp[i] === i ? i : (comp[i] = find(comp[i])));
    for (const e of this.edges) if (e) { const ra = find(e.a), rb = find(e.b); if (ra !== rb) comp[ra] = rb; }
    return this.nodes.map((_, i) => find(i));
  }

  /** Arêtes finales : coupées autour de chaque pont ou gué (une arête à part, à brûler ou à passer lentement), tracées
   *  par le centre des cellules puis lissées, bouts fixés sur les nœuds. */
  finish(smoothing: number): RoadNet {
    const { t } = this;
    const crossing = (k: number) => this.bridge[k] ? 'bridge' : t.types[k] === T.ford ? 'ford' : null;
    const parts: { a: number; b: number; kind: RoadKind; cells: number[] }[] = [];
    for (const e of this.edges) {
      if (!e) continue;
      // découpe : suites de cellules de même sorte (route, pont, gué) ; un nœud sur la première cellule de chaque suite
      const L = e.cells.length, kinds = e.cells.map((k): RoadKind => crossing(k) ?? 'road');
      let start = 0, from = e.a;
      for (let i = 1; i < L; i++) {
        if (i === L - 1) {
          parts.push({ a: from, b: e.b, kind: kinds[Math.max(start, L - 2)], cells: e.cells.slice(start) });
          break;
        }
        if (kinds[i] === kinds[i - 1] || i === start) continue;
        const to = this.plainNode(e.cells[i]);
        parts.push({ a: from, b: to, kind: kinds[i - 1], cells: e.cells.slice(start, i + 1) });
        from = to;
        start = i;
      }
    }
    const nodes = this.nodes.map((nd) => ({ ...nd }));
    const edges: RoadEdge[] = [];
    const seen = new Map<string, number>();
    for (const p of parts) {
      if (p.a === p.b) continue;
      const pts: Vec[] = p.cells.map((k) => ({ x: ((k % this.w) + 0.5) * t.cell, y: (Math.floor(k / this.w) + 0.5) * t.cell }));
      pts[0] = { x: nodes[p.a].x, y: nodes[p.a].y };
      pts[pts.length - 1] = { x: nodes[p.b].x, y: nodes[p.b].y };
      const sm = p.kind === 'road' ? chaikin(simplify(pts), smoothing) : [pts[0], pts[pts.length - 1]];
      const len = polyLen(sm);
      const key = p.a < p.b ? `${p.a}-${p.b}` : `${p.b}-${p.a}`;
      const dup = seen.get(key);
      if (dup !== undefined) {
        if (edges[dup].len <= len) continue;
        edges[dup] = { ...edges[dup], kind: p.kind, pts: p.a === edges[dup].a ? sm : sm.slice().reverse(), len };
        continue;
      }
      seen.set(key, edges.length);
      edges.push({ id: edges.length, a: p.a, b: p.b, kind: p.kind, pts: sm, len });
    }
    contract(nodes, edges, CONFIG.routes.gen.mergeBelow);
    // nœuds sans arête (carrefours abandonnés) : gardés, sans voisins
    const adj: number[][] = nodes.map(() => []);
    for (const e of edges) { adj[e.a].push(e.id); adj[e.b].push(e.id); }
    const net: RoadNet = { nodes, edges, adj, index: new Map(), cell: CONFIG.routes.indexCell };
    indexNet(net);
    return net;
  }
}

/** Fusionne les carrefours trop proches d'un autre nœud (arête de route plus courte que `minLen`) : le carrefour
 *  disparaît dans l'autre nœud (un lieu garde sa place). Les ponts et gués ne sont pas touchés. Renumérote les arêtes. */
function contract(nodes: RoadNode[], edges: RoadEdge[], minLen: number) {
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (e.kind !== 'road' || e.len >= minLen) continue;
      const A = nodes[e.a], B = nodes[e.b];
      if (A.site && B.site) continue;
      // on garde un lieu, sinon le nœud du bout `a`
      const keep = A.site ? e.a : B.site ? e.b : e.a, gone = keep === e.a ? e.b : e.a;
      if (edges.some((o) => o !== e && o.kind !== 'road' && (o.a === gone || o.b === gone))) continue;
      edges.splice(i, 1);
      i--;
      const K = nodes[keep];
      for (const o of edges) {
        if (o.a === gone) { o.a = keep; o.pts[0] = { x: K.x, y: K.y }; o.len = polyLen(o.pts); }
        if (o.b === gone) { o.b = keep; o.pts[o.pts.length - 1] = { x: K.x, y: K.y }; o.len = polyLen(o.pts); }
      }
      changed = true;
    }
    if (!changed) break;
  }
  // boucles et doublons nés des fusions
  const seen = new Map<string, RoadEdge>();
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const key = e.a < e.b ? `${e.a}-${e.b}` : `${e.b}-${e.a}`;
    const dup = seen.get(key);
    if (e.a === e.b || (dup && dup.len <= e.len)) { edges.splice(i--, 1); continue; }
    if (dup) { edges.splice(edges.indexOf(dup), 1); i--; }
    seen.set(key, e);
  }
  edges.forEach((e, i) => { e.id = i; });
}

/** Retire les points alignés (tracé en cellules → segments). */
function simplify(pts: Vec[]): Vec[] {
  if (pts.length <= 2) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-6) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Lissage de Chaikin, bouts fixes. */
function chaikin(pts: Vec[], iter: number): Vec[] {
  let p = pts;
  for (let it = 0; it < iter && p.length > 2; it++) {
    const q: Vec[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      if (i < p.length - 2) q.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

export function polyLen(pts: Vec[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return s;
}

/** Index des segments de tracé par case de `net.cell` u (pour trouver la route la plus proche d'un point). */
function indexNet(net: RoadNet) {
  const C = net.cell;
  for (const e of net.edges) {
    for (let i = 1; i < e.pts.length; i++) {
      const a = e.pts[i - 1], b = e.pts[i];
      const i0 = Math.floor(Math.min(a.x, b.x) / C), i1 = Math.floor(Math.max(a.x, b.x) / C);
      const j0 = Math.floor(Math.min(a.y, b.y) / C), j1 = Math.floor(Math.max(a.y, b.y) / C);
      for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
        const key = j * 100000 + ii;
        let l = net.index.get(key);
        if (!l) net.index.set(key, (l = []));
        l.push([e.id, i]);
      }
    }
  }
}

/** Point du réseau le plus proche de (x, y), à `max` u au plus : l'arête, le segment, la distance depuis son nœud `a`
 *  et le point. */
export function nearestOnNet(net: RoadNet, x: number, y: number, max = 400): { edge: number; along: number; x: number; y: number; d: number } | null {
  const C = net.cell, r = Math.ceil(max / C), ci = Math.floor(x / C), cj = Math.floor(y / C);
  let best: { edge: number; along: number; x: number; y: number; d: number } | null = null;
  const seen = new Set<number>();
  for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
    for (const [eid, s] of net.index.get(j * 100000 + i) ?? []) {
      const key = eid * 1048576 + s;
      if (seen.has(key)) continue;
      seen.add(key);
      const e = net.edges[eid], a = e.pts[s - 1], b = e.pts[s];
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
      const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)) : 0;
      const px = a.x + dx * u, py = a.y + dy * u, d = Math.hypot(px - x, py - y);
      if (d > max || (best && d >= best.d)) continue;
      let along = 0;
      for (let k = 1; k < s; k++) along += Math.hypot(e.pts[k].x - e.pts[k - 1].x, e.pts[k].y - e.pts[k - 1].y);
      along += Math.sqrt(L2) * u;
      best = { edge: eid, along, x: px, y: py, d };
    }
  }
  return best;
}

/** Nœud à (x, y) à `tol` u près, ou -1. */
export function nodeNear(net: RoadNet, x: number, y: number, tol = 3): number {
  let best = -1, bd = tol;
  for (const nd of net.nodes) {
    if (!net.adj[nd.id].length) continue; // carrefour fondu dans un autre (`mergeBelow`) : plus relié à rien
    const d = Math.hypot(nd.x - x, nd.y - y);
    if (d <= bd) { bd = d; best = nd.id; }
  }
  return best;
}

/** Tas binaire minimal. */
class MinHeap {
  private k: number[] = [];
  private p: number[] = [];
  get size() { return this.k.length; }
  push(k: number, p: number) {
    const K = this.k, P = this.p;
    let i = K.length;
    K.push(k); P.push(p);
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (P[q] <= p) break;
      K[i] = K[q]; P[i] = P[q]; i = q;
    }
    K[i] = k; P[i] = p;
  }
  pop(): number {
    const K = this.k, P = this.p, top = K[0];
    const lk = K.pop()!, lp = P.pop()!;
    if (K.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= K.length) break;
        if (c + 1 < K.length && P[c + 1] < P[c]) c++;
        if (P[c] >= lp) break;
        K[i] = K[c]; P[i] = P[c]; i = c;
      }
      K[i] = lk; P[i] = lp;
    }
    return top;
  }
}
