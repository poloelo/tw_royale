// Marche sur le réseau de routes (rework « routes et régiments », docs/rework-routes.md §3). Au-dessus de
// `routes.offroadMax` hommes, une armée suit les routes : plus court chemin en temps de marche (gué × `speed.ford`),
// depuis le nœud où elle est (ou le point de route le plus proche, même au milieu d'une route : elle peut y faire
// demi-tour) jusqu'au nœud visé (ou au point de route le plus proche de la cible). En dessous, elle peut aussi aller
// hors route (à un point du terrain), plus lentement (× `speed.off`, et le terrain).
import { CONFIG, sizeSpeed } from '../config';
import { NEUTRAL, type PlayerId, type Vec } from '../types';
import { nearestOnNet, nodeNear, type RoadKind, type RoadNet } from '../world/roadNet';
import { armySpeed } from './armies';
import type { Army, Building, World } from './state';
import { markTerritoryDirty } from './territory';

/** Point d'un trajet : `k` dit ce que l'on foule pour y arriver (absent : ancien modèle, marche libre). */
export type Leg = Vec & { k?: RoadKind | 'off' };

/** Une armée de `men` hommes peut-elle aller hors route ? */
export const mayLeaveRoad = (men: number) => men <= CONFIG.routes.offroadMax;

/** Le réseau est-il en service dans cette partie ? */
export const onRoads = (world: World): world is World & { roadNet: RoadNet } => !!world.roadNet && CONFIG.routes.enabled;

/** Vitesse d'une armée sur un point de trajet de sorte `k`. */
export function legSpeed(world: World, a: Army, k: Leg['k']): number {
  const engine = a.engine ? CONFIG.lieux.engine.slow : 1;
  if (k === 'off') return armySpeed(world, a.x, a.y, a.count, false) * CONFIG.routes.speed.off * engine;
  return CONFIG.speed.base * sizeSpeed(a.count) * CONFIG.routes.speed[k ?? 'road'] * engine;
}

/** Pont fermé (brûlé) ? */
const closed = (world: World, edge: number) => (world.burnt.get(edge) ?? -1) > world.tick;

interface Anchor { node: number; edge: number; along: number; x: number; y: number }

/** Où l'on se raccroche au réseau : un nœud (à 3 u près), sinon le point de route le plus proche. */
function anchor(net: RoadNet, p: Vec): Anchor | null {
  const n = nodeNear(net, p.x, p.y, 3);
  if (n >= 0) return { node: n, edge: -1, along: 0, x: net.nodes[n].x, y: net.nodes[n].y };
  const q = nearestOnNet(net, p.x, p.y, CONFIG.routes.snap);
  return q ? { node: -1, edge: q.edge, along: q.along, x: q.x, y: q.y } : null;
}

/** Morceau d'un tracé entre deux distances depuis son début, dans le sens de `from` vers `to`. */
function slice(pts: Vec[], from: number, to: number): Vec[] {
  const lo = Math.min(from, to), hi = Math.max(from, to);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const at = (d: number): Vec => {
    let i = 1;
    while (i < pts.length - 1 && cum[i] < d) i++;
    const L = cum[i] - cum[i - 1] || 1, u = Math.max(0, Math.min(1, (d - cum[i - 1]) / L));
    return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u };
  };
  const out: Vec[] = [at(lo)];
  for (let i = 0; i < pts.length; i++) if (cum[i] > lo && cum[i] < hi) out.push(pts[i]);
  out.push(at(hi));
  return to < from ? out.reverse() : out;
}

/** Temps de marche (u ramenées à la route) d'une arête. */
const cost = (net: RoadNet, e: number) => net.edges[e].len / CONFIG.routes.speed[net.edges[e].kind];

/**
 * Trajet sur les routes de `from` à `to` (premier point : `from`), ou null (pas de réseau, ou rien n'y mène). `to` sur un
 * nœud : on y va ; sinon on va au point de route le plus proche de `to`.
 */
export function roadPath(world: World, from: Vec, to: Vec, owner?: PlayerId): Leg[] | null {
  if (!onRoads(world)) return null;
  const blocked = owner !== undefined ? blockedNodes(world, owner) : undefined;
  return netRoute(world.roadNet, from, to, (e) => closed(world, e), blocked ? (n) => blocked.has(n) : undefined);
}

/** Nœuds que les armées de `owner` ne traversent pas (étape 2, docs/rework-routes.md §4) : forts et châteaux qui ne sont
 *  pas à lui, neutres compris. Ils restent une destination possible (on les attaque). */
export function blockedNodes(world: World, owner: PlayerId): Set<number> {
  const out = new Set<number>();
  for (const b of world.buildings.values()) {
    if ((b.kind === 'fort' || b.kind === 'castle') && b.node !== undefined && b.owner !== owner) out.add(b.node);
  }
  return out;
}

/** Le même trajet, sur un réseau seul (aperçu du client) : `isClosed` dit si une arête est fermée (pont brûlé),
 *  `isBlocked` si un nœud ne se traverse pas (fort ou château d'un autre ; on peut y aller, pas passer). */
export function netRoute(net: RoadNet, from: Vec, to: Vec, isClosed: (edge: number) => boolean = () => false, isBlocked: (node: number) => boolean = () => false): Leg[] | null {
  const A = anchor(net, from), B = anchor(net, to);
  if (!A || !B) return null;
  const N = net.nodes.length, S = N, E = N + 1;
  const dist = new Float64Array(N + 2).fill(Infinity);
  const prev = new Int32Array(N + 2).fill(-1);
  /** Arête prise pour arriver à chaque nœud (-1 : depuis le départ virtuel ; -2 : rien). */
  const via = new Int32Array(N + 2).fill(-2);
  const done = new Uint8Array(N + 2);
  // départ
  const startN = A.node >= 0 ? A.node : S;
  dist[startN] = 0;
  const open: number[] = [startN];
  const relax = (u: number, v: number, c: number, e: number) => {
    if (dist[u] + c < dist[v]) { dist[v] = dist[u] + c; prev[v] = u; via[v] = e; open.push(v); }
  };
  // arrivée virtuelle : depuis les deux bouts de l'arête de B
  const endOf = (u: number) => {
    if (B.node >= 0) return;
    const e = net.edges[B.edge], sp = CONFIG.routes.speed[e.kind];
    if (isClosed(B.edge)) return;
    if (u === e.a) relax(u, E, B.along / sp, B.edge);
    if (u === e.b) relax(u, E, (e.len - B.along) / sp, B.edge);
  };
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
    const u = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (done[u]) continue;
    done[u] = 1;
    const goal = B.node >= 0 ? B.node : E;
    if (u === goal) break;
    if (u === S) {
      const e = net.edges[A.edge], sp = CONFIG.routes.speed[e.kind];
      if (isClosed(A.edge)) continue;
      relax(S, e.a, A.along / sp, A.edge);
      relax(S, e.b, (e.len - A.along) / sp, A.edge);
      // départ et arrivée sur la même arête
      if (B.node < 0 && B.edge === A.edge) relax(S, E, Math.abs(B.along - A.along) / sp, A.edge);
      continue;
    }
    if (u === E) continue;
    // un fort ou un château d'un autre se prend, il ne se traverse pas (le départ, lui, se quitte toujours)
    if (u !== startN && isBlocked(u)) continue;
    for (const eid of net.adj[u]) {
      if (isClosed(eid)) continue;
      const e = net.edges[eid];
      relax(u, e.a === u ? e.b : e.a, cost(net, eid), eid);
    }
    endOf(u);
  }
  const goal = B.node >= 0 ? B.node : E;
  if (!Number.isFinite(dist[goal])) return null;
  // reconstruction
  const chain: number[] = [];
  for (let v = goal; v !== -1; v = prev[v]) chain.unshift(v);
  const out: Leg[] = [{ x: from.x, y: from.y }];
  const push = (pts: Vec[], k: Leg['k']) => { for (const p of pts) { const last = out[out.length - 1]; if (Math.hypot(p.x - last.x, p.y - last.y) > 0.5) out.push({ x: p.x, y: p.y, k }); } };
  // du point de départ au réseau (petit écart, hors route)
  if (Math.hypot(A.x - from.x, A.y - from.y) > 0.5) push([{ x: A.x, y: A.y }], 'off');
  for (let i = 1; i < chain.length; i++) {
    const u = chain[i - 1], v = chain[i], eid = via[v], e = net.edges[eid];
    const posU = u === S ? A.along : u === e.a ? 0 : e.len;
    const posV = v === E ? B.along : v === e.a ? 0 : e.len;
    push(slice(e.pts, posU, posV), e.kind);
  }
  if (chain.length === 1 && A.node >= 0 && B.node >= 0) push([{ x: net.nodes[B.node].x, y: net.nodes[B.node].y }], 'road');
  return out;
}

/** Trajet hors route (petites troupes) : l'A* du terrain, chaque point marqué `off`. */
export function offroadPath(world: World, from: Vec, to: Vec): Leg[] | null {
  const p = world.nav.findPath(from, to);
  return p ? p.map((q, i) => (i === 0 ? { x: q.x, y: q.y } : { x: q.x, y: q.y, k: 'off' as const })) : null;
}

/** Le point visé est-il sur le réseau (un nœud) ? */
export const isNodeAt = (world: World, p: Vec) => onRoads(world) && nodeNear(world.roadNet, p.x, p.y, 3) >= 0;

/** Multiplicateur d'une garnison de `garrison` hommes dans un lieu de plafond `cap` (`routes.combat.garrisonMult`
 *  jusqu'au plafond ; au-dessus, les hommes en trop se battent sans le bonus des murs : il se dilue). */
export function garrisonBonus(garrison: number, cap: number): number {
  const m = CONFIG.routes.combat.garrisonMult;
  return garrison <= cap || garrison <= 0 ? m : 1 + (m - 1) * (cap / garrison);
}

/** Bâtiment militaire (rework « routes », Paul 2026-12-15) : un fort ou un château. Chacun a au plus une armée dehors. */
export const isHold = (b: { kind: string }) => b.kind === 'fort' || b.kind === 'castle';

/** Armée dehors d'un fort ou d'un château de son maître (une armée coupée en deux en compte deux morceaux) : la première
 *  trouvée, ou null s'il peut en envoyer une. */
export function armyOut(world: World, b: { id: number; owner: PlayerId }): Army | null {
  let found: Army | null = null;
  for (const a of world.armies.values()) {
    if (a.dead || a.home !== b.id || a.owner !== b.owner) continue;
    if (a.standard) return a;
    found ??= a;
  }
  return found;
}

/** Forts et châteaux d'un royaume dont l'armée est dehors, et leur nombre (sa limite d'armées : forts + château). */
export function roadArmyCount(world: World, pid: PlayerId): number {
  const homes = new Set<number>();
  for (const a of world.armies.values()) {
    if (a.dead || a.owner !== pid || a.home == null) continue;
    const h = world.buildings.get(a.home);
    if (h && h.owner === pid) homes.add(a.home);
  }
  return homes.size;
}
export function roadArmyLimit(world: World, pid: PlayerId): number {
  let n = 0;
  for (const b of world.buildings.values()) if (b.owner === pid && isHold(b)) n++;
  return n;
}

/** Hommes de front d'un régiment de `count` hommes. */
export function bodyWidth(count: number): number {
  const B = CONFIG.routes.body;
  return Math.max(B.width[0], Math.min(B.width[1], Math.round(Math.sqrt(count) / B.widthDiv)));
}

/** Rangs d'un régiment de `count` hommes (au plus `body.maxRows` : au-delà, un rang compte plus d'hommes). */
export const bodyRows = (count: number) => Math.min(CONFIG.routes.body.maxRows, Math.ceil(count / bodyWidth(count)));

/** Longueur du corps d'un régiment de `count` hommes (u) : rangs × écart. */
export function bodyLength(count: number): number {
  return bodyRows(count) * CONFIG.routes.body.rowGap;
}

/** Fief de chaque village possédé : le fort ou le château de son seigneur le plus proche par la route (ponts brûlés
 *  compris). Recalculé une fois par seconde. */
export function stepSeats(world: World) {
  if (!onRoads(world) || world.tick % CONFIG.tickRate !== 0) return;
  const net = world.roadNet, N = net.nodes.length;
  const seats = new Map<PlayerId, { node: number; id: number }[]>();
  for (const b of world.buildings.values()) {
    if ((b.kind === 'fort' || b.kind === 'castle') && b.node !== undefined && b.owner !== NEUTRAL) {
      let l = seats.get(b.owner);
      if (!l) seats.set(b.owner, (l = []));
      l.push({ node: b.node, id: b.id });
    }
  }
  const near = new Map<PlayerId, Int32Array>();
  for (const [pid, list] of seats) {
    const dist = new Float64Array(N).fill(Infinity), owner = new Int32Array(N).fill(-1);
    const open: number[] = [];
    for (const s of list) { dist[s.node] = 0; owner[s.node] = s.id; open.push(s.node); }
    const done = new Uint8Array(N);
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
      const u = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      if (done[u]) continue;
      done[u] = 1;
      for (const eid of net.adj[u]) {
        if (closed(world, eid)) continue;
        const e = net.edges[eid], v = e.a === u ? e.b : e.a, d = dist[u] + cost(net, eid);
        if (d < dist[v]) { dist[v] = d; owner[v] = owner[u]; open.push(v); }
      }
    }
    near.set(pid, owner);
  }
  // fief de chaque village (`routes.villageJoin`) : le fort ou le château le plus proche par la route, quel que soit
  // son maître (neutre compris)
  const all: { node: number; id: number }[] = [];
  for (const b of world.buildings.values()) if ((b.kind === 'fort' || b.kind === 'castle') && b.node !== undefined) all.push({ node: b.node, id: b.id });
  const fief = nearestOwner(world, all);
  for (const b of world.buildings.values()) {
    if (b.kind !== 'village') continue;
    const o = b.node !== undefined ? near.get(b.owner)?.[b.node] ?? -1 : -1;
    b.seat = o >= 0 ? o : undefined;
    const f = b.node !== undefined ? fief[b.node] : -1;
    b.fief = f >= 0 ? f : undefined;
  }
}

/** Pour chaque nœud, la source la plus proche par la route (ponts fermés exclus) : son id, ou -1. */
function nearestOwner(world: World, list: { node: number; id: number }[]): Int32Array {
  const net = world.roadNet!, N = net.nodes.length;
  const dist = new Float64Array(N).fill(Infinity), owner = new Int32Array(N).fill(-1);
  const open: number[] = [];
  for (const s of list) { dist[s.node] = 0; owner[s.node] = s.id; open.push(s.node); }
  const done = new Uint8Array(N);
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
    const u = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (done[u]) continue;
    done[u] = 1;
    for (const eid of net.adj[u]) {
      if (closed(world, eid)) continue;
      const e = net.edges[eid], v = e.a === u ? e.b : e.a, d = dist[u] + cost(net, eid);
      if (d < dist[v]) { dist[v] = d; owner[v] = owner[u]; open.push(v); }
    }
  }
  return owner;
}

/**
 * Ralliement des villages (`routes.villageJoin`), une fois par seconde : un village neutre dont le fief est à un
 * royaume se rallie à lui en `seconds` s ; le compte s'arrête tant qu'une armée d'un autre royaume y est postée, et
 * repart de zéro si le fief change de maître.
 */
export function stepVillageJoin(world: World) {
  const J = CONFIG.routes.villageJoin;
  if (!onRoads(world) || world.phase !== 'play' || world.tick % CONFIG.tickRate !== 0) return;
  for (const b of world.buildings.values()) {
    if (b.kind !== 'village') continue;
    if (!J.enabled || b.owner !== NEUTRAL) { b.join = undefined; continue; }
    const h = b.fief !== undefined ? world.buildings.get(b.fief) : undefined;
    const to = h && h.owner !== NEUTRAL ? h.owner : null;
    if (!to) { b.join = undefined; continue; }
    if (!b.join || b.join.to !== to) b.join = { to, t: 0 };
    if (joinBlocked(world, b, to)) continue;
    b.join.t += 1;
    if (b.join.t < J.seconds) continue;
    b.join = undefined;
    b.owner = to;
    b.garrison = 0;
    b.cartLoad = 0;
    markTerritoryDirty(world);
    world.stats.rallied = (world.stats.rallied ?? 0) + 1;
    world.events.push({ e: 'villageJoined', id: b.id, x: Math.round(b.x), y: Math.round(b.y), by: to });
  }
}

/** Une armée d'un autre royaume que `to` est postée sur le village. */
export function joinBlocked(world: World, b: Building, to: PlayerId): boolean {
  for (const a of world.armies.values()) {
    if (a.dead || a.owner === to || a.owner === NEUTRAL || a.path.length > 0) continue;
    if (Math.hypot(a.x - b.x, a.y - b.y) <= b.r + a.r + 2) return true;
  }
  return false;
}

/** Demi-largeur du corps d'un régiment de `count` hommes (u). */
export function bodyHalfWidth(count: number): number {
  return ((bodyWidth(count) - 1) * CONFIG.routes.body.colGap) / 2;
}

/** Corps d'une armée : de sa tête vers l'arrière le long de son trajet, sur `bodyLength` u (au moins sa tête). */
export function bodyLine(a: Army): Vec[] {
  const out: Vec[] = [{ x: a.x, y: a.y }];
  let left = bodyLength(a.count);
  const t = a.trail ?? [];
  let px = a.x, py = a.y;
  for (let i = t.length - 1; i >= 0 && left > 0; i--) {
    const d = Math.hypot(t[i].x - px, t[i].y - py);
    if (d < 1e-6) continue;
    if (d >= left) { out.push({ x: px + ((t[i].x - px) * left) / d, y: py + ((t[i].y - py) * left) / d }); break; }
    out.push({ x: t[i].x, y: t[i].y });
    left -= d;
    px = t[i].x;
    py = t[i].y;
  }
  return out;
}

/** Distance d'un point à une ligne brisée. */
export function distToLine(x: number, y: number, line: Vec[]): number {
  if (line.length === 1) return Math.hypot(x - line[0].x, y - line[0].y);
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const u = L > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(x - (a.x + dx * u), y - (a.y + dy * u)));
  }
  return best;
}

/** Point d'une ligne brisée le plus proche de (x, y), avec sa distance depuis le début de la ligne (`along`) et l'indice
 *  du segment (`seg` : entre `line[seg - 1]` et `line[seg]`). */
export function projectOnLine(x: number, y: number, line: Vec[]): { x: number; y: number; along: number; seg: number; dist: number } {
  if (line.length === 1) return { x: line[0].x, y: line[0].y, along: 0, seg: 0, dist: Math.hypot(x - line[0].x, y - line[0].y) };
  let best = { x: line[0].x, y: line[0].y, along: 0, seg: 1, dist: Infinity }, run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
    const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)) : 0;
    const px = a.x + dx * u, py = a.y + dy * u, d = Math.hypot(x - px, y - py);
    if (d < best.dist) best = { x: px, y: py, along: run + L * u, seg: i, dist: d };
    run += L;
  }
  return best;
}
