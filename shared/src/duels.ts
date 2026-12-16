// Duels de mesure (docs/rework-routes.md, « Combat ») : petites batailles construites à la main, sans bots, pour lire
// la règle de combat (durée, pertes, hommes au contact). Servent au script `npm run duels -w server` et aux tests.
import { CONFIG } from './config';
import { createGame, type Game } from './game';
import type { PlayerId } from './types';
import { spawnArmy } from './sim/armies';
import { bodyLine, roadPath } from './sim/roadMove';
import { battleFronts, frontMen } from './sim/battles';
import type { Army, Building, World } from './sim/state';

export type DuelKind = 'plaine' | 'route' | 'marche' | 'coupee' | 'fort' | 'chateau';
export const DUEL_KINDS: DuelKind[] = ['plaine', 'route', 'marche', 'coupee', 'fort', 'chateau'];
export const DUEL_LABEL: Record<DuelKind, string> = {
  plaine: 'en plaine (hors route)', route: 'sur une route (B posté)', marche: 'colonnes en marche (face à face)',
  coupee: 'contre une colonne coupée', fort: 'assaut d’un fort (B = garnison)',
  chateau: 'assaut d’un château (B = garnison)',
};

export interface DuelSample { t: number; a: number; b: number; frontA: number; frontB: number; battles: number }
export interface DuelResult {
  kind: DuelKind; nA: number; nB: number;
  /** Secondes entre le premier contact et la fin de la dernière bataille (null : pas de contact ; `limit` : pas finie). */
  duration: number | null; ended: boolean;
  lostA: number; lostB: number; leftA: number; leftB: number;
  winner: 'A' | 'B' | null;
  /** Morceaux de B (colonne coupée) et ce qu'ils deviennent. */
  pieces: number; cuts: number;
  /** Morts dues aux flèches (fort, château). */
  arrowKills: number;
  samples: DuelSample[];
  note: string;
}

/** Partie sans bots, trêves finies (fleuve, graine 3 : la carte des tests de combat). */
export function duelGame(seed = 3): Game {
  const g = createGame({ seed, bots: 6, map: 'fleuve' });
  while (g.match.world.phase === 'placement') { g.runner.tick(); g.match.step(); }
  g.bots.length = 0;
  const w = g.match.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  return g;
}

/** Une longue route loin de tout fort et château (pas de flèches) : ses deux bouts. */
export function quietEdge(w: World) {
  const net = w.roadNet!;
  const holds = [...w.buildings.values()].filter((x) => x.kind === 'fort' || x.kind === 'castle');
  const far = (x: number, y: number) => holds.every((h) => Math.hypot(h.x - x, h.y - y) > 320);
  const e = net.edges
    .filter((x) => x.kind === 'road' && far(net.nodes[x.a].x, net.nodes[x.a].y) && far(net.nodes[x.b].x, net.nodes[x.b].y))
    .sort((x, y) => y.len - x.len)[0];
  return { p: net.nodes[e.a], q: net.nodes[e.b] };
}

const players = (w: World) => [...w.players.keys()] as PlayerId[];
const menOf = (w: World, pid: PlayerId, fort?: Building) =>
  [...w.armies.values()].filter((x) => !x.dead && x.owner === pid).reduce((s, x) => s + x.count, 0) + (fort && fort.owner === pid ? Math.floor(fort.garrison) : 0);
const march = (w: World, a: Army, from: { x: number; y: number }, to: { x: number; y: number }) => {
  a.path = roadPath(w, from, to, a.owner)!.slice(1);
  a.target = { t: 'point', x: to.x, y: to.y };
};
const step = (g: Game, s: number) => { for (let i = 0; i < Math.round(s * CONFIG.tickRate); i++) g.match.step(); };

/** Monte un duel de `nA` (attaquant, royaume A) contre `nB` (royaume B). */
export function setupDuel(g: Game, kind: DuelKind, nA: number, nB: number): { A: Army; B: Army | null; fort?: Building } {
  if (kind === 'chateau') {
    // château de B tenu par `nB` hommes, A arrive dessus (ses armées et celles des autres retirées)
    const w = g.match.world, [a, b] = players(w);
    for (const x of w.armies.values()) x.dead = true;
    w.armies.clear();
    const c = [...w.buildings.values()].find((x) => x.kind === 'castle' && x.owner === b)!;
    c.garrison = nB;
    const A = spawnArmy(w, a, nA, c.x + 1, c.y);
    A.target = { t: 'building', id: c.id };
    return { A, B: null, fort: c };
  }
  const w = g.match.world, [a, b] = players(w), { p, q } = quietEdge(w);
  const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
  if (kind === 'plaine') {
    // à 120 u de la route, perpendiculairement : B posté, A le charge (il le vise)
    const L = Math.hypot(q.x - p.x, q.y - p.y), nx = -(q.y - p.y) / L, ny = (q.x - p.x) / L;
    const B = spawnArmy(w, b, nB, mx + nx * 120, my + ny * 120);
    const A = spawnArmy(w, a, nA, B.x + 4, B.y);
    A.target = { t: 'army', id: B.id };
    return { A, B };
  }
  if (kind === 'route') {
    // B posté sur la route, au sommet du milieu du trajet de p à q
    const path = roadPath(w, p, q, b)!, mid = path[Math.floor(path.length / 2)];
    const B = spawnArmy(w, b, nB, mid.x, mid.y);
    const A = spawnArmy(w, a, nA, p.x, p.y);
    march(w, A, p, q);
    return { A, B };
  }
  if (kind === 'marche') {
    const A = spawnArmy(w, a, nA, p.x, p.y), B = spawnArmy(w, b, nB, q.x, q.y);
    march(w, A, p, q);
    march(w, B, q, p);
    return { A, B };
  }
  if (kind === 'coupee') {
    // B marche de p vers q ; quand tout son corps est sur la route, A, posté à côté du milieu, le charge
    const B = spawnArmy(w, b, nB, p.x, p.y);
    march(w, B, p, q);
    step(g, 6);
    const line = bodyLine(B);
    let len = 0;
    for (let i = 1; i < line.length; i++) len += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
    let half = len / 2, at = line[0];
    for (let i = 1; i < line.length; i++) {
      const d = Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
      if (half <= d) { const f = half / d; at = { x: line[i - 1].x + (line[i].x - line[i - 1].x) * f, y: line[i - 1].y + (line[i].y - line[i - 1].y) * f }; break; }
      half -= d;
    }
    const A = spawnArmy(w, a, nA, at.x + 3, at.y + 3);
    A.target = { t: 'army', id: B.id };
    return { A, B };
  }
  // fort : B tient un fort avec `nB` hommes, A arrive dessus
  const f = [...w.buildings.values()].find((x) => x.kind === 'fort')!;
  f.owner = b;
  f.garrison = nB;
  w.blockVersion++;
  const A = spawnArmy(w, a, nA, f.x + 1, f.y);
  A.target = { t: 'building', id: f.id };
  return { A, B: null, fort: f };
}

/** Joue un duel jusqu'à la fin des batailles (au plus `limit` s après le premier contact). */
export function runDuel(kind: DuelKind, nA: number, nB: number, limit = 180, seed = 3): DuelResult {
  const g = duelGame(seed), w = g.match.world, [a, b] = players(w);
  const { fort } = setupDuel(g, kind, nA, nB);
  const startB = menOf(w, b, fort), startA = menOf(w, a, fort);
  const ours = () => [...w.battles.values()].filter((bt) => bt.sides.some((s) => s.owner === a || s.owner === b));
  const samples: DuelSample[] = [];
  let first: number | null = null, last = 0, cuts0 = w.stats.cuts ?? 0, arrows0 = w.stats.arrowKills ?? 0;
  const per = CONFIG.tickRate;
  for (let i = 0; i < (limit + 60) * per; i++) {
    g.match.step();
    const bts = ours();
    if (bts.length && first === null) first = w.tick;
    if (bts.length) last = w.tick;
    if (first !== null && (w.tick - first) % per === 0) {
      let fa = 0, fb = 0;
      for (const bt of bts) for (const s of bt.sides) { const n = frontMen(w, bt, bt.sides.indexOf(s) as 0 | 1); if (s.owner === a) fa += n; else fb += n; }
      samples.push({ t: (w.tick - first) / per, a: menOf(w, a, fort), b: menOf(w, b, fort), frontA: fa, frontB: fb, battles: bts.length });
    }
    if (first !== null && !bts.length && w.tick - last > per) break;
    if (first !== null && w.tick - first > limit * per) break;
    if (first === null && i > 60 * per) break;
  }
  const leftA = menOf(w, a, fort), leftB = fort ? (fort.owner === b ? Math.floor(fort.garrison) : 0) + menOf(w, b) : menOf(w, b);
  const ended = first !== null && !ours().length;
  const winner = leftA > 0 && leftB <= 0 ? 'A' : leftB > 0 && leftA <= 0 ? 'B' : null;
  const pieces = [...w.armies.values()].filter((x) => x.owner === b && !x.dead).length;
  let note = '';
  const what = kind === 'chateau' ? 'château' : 'fort';
  if (fort) note = fort.owner === a ? `${what} pris` : fort.owner === b ? `${what} tenu` : `${what} neutre`;
  if (first === null) note = 'pas de contact';
  return {
    kind, nA, nB, duration: first === null ? null : (last - first) / per, ended,
    lostA: startA - leftA, lostB: startB - leftB, leftA, leftB, winner, pieces, cuts: (w.stats.cuts ?? 0) - cuts0, arrowKills: (w.stats.arrowKills ?? 0) - arrows0, samples, note,
  };
}


/** Résultat d'une convergence (bataille à plusieurs fronts, Paul 2026-12-15). */
export interface ConvergeResult {
  /** Secondes du premier contact à la fin de la dernière bataille (null : pas de contact). */
  duration: number | null; ended: boolean;
  lostA: number; leftA: number; leftB: number; winner: 'A' | 'B' | null;
  /** Plus grand nombre de fronts vus dans une bataille, et si le camp de B a été encerclé. */
  fronts: number; encircled: boolean;
}

/**
 * Convergence : B (`nB` hommes) posté sur un carrefour à 3 routes loin de tout fort ; trois armées de A (`nA` hommes
 * chacune) arrivent par trois routes différentes (`same` : toutes par la même), et visent B (`aim` 'army'), marchent
 * sur le carrefour ('point'), ou visent le village où B est posté ('village' : un carrefour qui est un village).
 */
export function runConverge(nA: number, nB: number, opts: { same?: boolean; aim?: 'army' | 'point' | 'village'; limit?: number; seed?: number } = {}): ConvergeResult {
  const aim = opts.aim ?? 'army', limit = opts.limit ?? 120;
  const g = duelGame(opts.seed ?? 3), w = g.match.world, net = w.roadNet!, [a, b] = players(w);
  for (const x of w.armies.values()) x.dead = true;
  w.armies.clear();
  const holds = [...w.buildings.values()].filter((x) => x.kind === 'fort' || x.kind === 'castle');
  const far = (x: number, y: number) => holds.every((h) => Math.hypot(h.x - x, h.y - y) > 400);
  const villageAt = (n: { x: number; y: number }) => [...w.buildings.values()].find((v) => v.kind === 'village' && Math.hypot(v.x - n.x, v.y - n.y) < 3);
  const node = net.nodes.findIndex((n, i) => net.adj[i].length >= 3 && far(n.x, n.y)
    && (aim === 'village' ? !!villageAt(n) : !n.site && net.adj[i].every((e) => net.edges[e].len > 150 && net.edges[e].kind === 'road')));
  const nd = net.nodes[node];
  const V = aim === 'village' ? villageAt(nd)! : null;
  if (V) V.owner = b;
  const B = spawnArmy(w, b, nB, nd.x, nd.y);
  const starts = net.adj[node].slice(0, 3).map((ei) => {
    const e = net.edges[ei];
    return e.a === node ? e.pts[Math.min(e.pts.length - 1, 6)] : e.pts[Math.max(0, e.pts.length - 7)];
  });
  for (let i = 0; i < 3; i++) {
    const s = opts.same ? starts[0] : starts[i];
    const A = spawnArmy(w, a, nA, s.x + (opts.same ? i * 0.1 : 0), s.y);
    if (aim === 'army') A.target = { t: 'army', id: B.id };
    else { A.path = roadPath(w, s, nd, a)!.slice(1); A.target = aim === 'village' ? { t: 'building', id: V!.id } : { t: 'point', x: nd.x, y: nd.y }; }
  }
  const ours = () => [...w.battles.values()].filter((bt) => bt.sides.some((sd) => sd.owner === a || sd.owner === b));
  let first: number | null = null, last = 0, fronts = 0, encircled = false;
  const per = CONFIG.tickRate;
  for (let i = 0; i < (limit + 60) * per; i++) {
    g.match.step();
    const bts = ours();
    if (bts.length && first === null) first = w.tick;
    if (bts.length) last = w.tick;
    for (const bt of bts) { const f = battleFronts(w, bt); if (f) { fronts = Math.max(fronts, f.angles.length); encircled ||= f.encircled; } }
    if (first !== null && !bts.length && w.tick - last > per) break;
    if (first !== null && w.tick - first > limit * per) break;
  }
  const leftA = menOf(w, a), leftB = menOf(w, b);
  return {
    duration: first === null ? null : (last - first) / per, ended: first !== null && !ours().length,
    lostA: 3 * nA - leftA, leftA, leftB, winner: leftA > 0 && leftB <= 0 ? 'A' : leftB > 0 && leftA <= 0 ? 'B' : null, fronts, encircled,
  };
}

/**
 * Siège à plusieurs fronts (Paul, 2026-12-16) : un fort de B tenu par `nG` hommes, sur un nœud à 2 routes ou plus ;
 * deux armées de A (`nA` hommes chacune) arrivent par deux routes différentes (`same` : par la même).
 */
export function runSiegeFronts(nA: number, nG: number, opts: { same?: boolean; limit?: number; seed?: number } = {}): ConvergeResult & { taken: boolean } {
  const limit = opts.limit ?? 120;
  const g = duelGame(opts.seed ?? 3), w = g.match.world, net = w.roadNet!, [a, b] = players(w);
  for (const x of w.armies.values()) x.dead = true;
  w.armies.clear();
  const node = net.nodes.findIndex((n, i) => n.site && net.adj[i].length >= 2
    && [...w.buildings.values()].some((f) => f.kind === 'fort' && Math.hypot(f.x - n.x, f.y - n.y) < 3));
  const nd = net.nodes[node];
  const f = [...w.buildings.values()].find((x) => x.kind === 'fort' && Math.hypot(x.x - nd.x, x.y - nd.y) < 3)!;
  f.owner = b;
  f.garrison = nG;
  w.blockVersion++;
  // départs à la même distance du fort par la route, pour arriver ensemble
  const starts = net.adj[node].slice(0, 2).map((ei) => {
    const e = net.edges[ei], pts = e.a === node ? e.pts : [...e.pts].reverse();
    let left = 110;
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (left <= d) { const t = left / d; return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t }; }
      left -= d;
    }
    return pts[pts.length - 1];
  });
  for (let i = 0; i < 2; i++) {
    const s = opts.same ? starts[0] : starts[i];
    const A = spawnArmy(w, a, nA, s.x + (opts.same ? i * 0.1 : 0), s.y);
    A.path = roadPath(w, s, f, a)?.slice(1) ?? [];
    A.target = { t: 'building', id: f.id };
  }
  const ours = () => [...w.battles.values()].filter((bt) => bt.sides.some((sd) => sd.owner === a || sd.owner === b));
  let first: number | null = null, last = 0, fronts = 0, encircled = false;
  const per = CONFIG.tickRate;
  for (let i = 0; i < (limit + 60) * per; i++) {
    g.match.step();
    const bts = ours();
    if (bts.length && first === null) first = w.tick;
    if (bts.length) last = w.tick;
    for (const bt of bts) { const fr = battleFronts(w, bt); if (fr) { fronts = Math.max(fronts, fr.angles.length); encircled ||= fr.encircled; } }
    if (first !== null && !bts.length && w.tick - last > per) break;
    if (first !== null && w.tick - first > limit * per) break;
  }
  const leftA = menOf(w, a, f), leftB = f.owner === b ? Math.floor(f.garrison) : 0;
  return {
    duration: first === null ? null : (last - first) / per, ended: first !== null && !ours().length,
    lostA: 2 * nA - leftA, leftA, leftB, winner: f.owner === a ? 'A' : f.owner === b ? 'B' : null, fronts, encircled, taken: f.owner === a,
  };
}
