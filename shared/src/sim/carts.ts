// Convois de grain : chaque champ stocke son grain ; les champs qui livrent au même dépôt (château ou village le plus
// proche) forment un groupe, servi par un seul convoi régulier : il ramasse le grain du groupe, l'apporte au dépôt qui
// le paie en or, puis revient à vide. Il suit le réseau routier (bien plus rapide), quitte à faire un détour.
// Visible et interceptable : une armée ennemie assez nombreuse au contact vole la cargaison.
import { CONFIG } from '../config';
import { cellIndex, terrainSpeed, typeAt } from '../world/terrain';
import { fieldGrown, fieldSupplied, fieldYield } from './buildings';
import { addGold, earn } from './economy';
import { SpatialHash } from './spatial';
import type { Army, Building, Cart, World } from './state';
import { onRoad, pavedAt } from './territory';
import { findThief, noteTraffic, pathOf, pointAt } from './trade';

/** Charge d'une charrette de ce champ (les filons d'or remplissent de grosses charrettes). */
export function cartLoad(f: Pick<Building, 'resource'>): number {
  return CONFIG.carts.capacity * (f.resource === 'gold' ? CONFIG.resources.gold.cartLoad : 1);
}

/** Stock maximal du champ. */
export const grainCap = (f: Pick<Building, 'resource'>) => cartLoad(f) * CONFIG.carts.storage;

/** Vitesse d'une charrette en (x, y). */
export function cartSpeed(world: World, x: number, y: number): number {
  const C = CONFIG.carts;
  if (onRoad(world, x, y)) return C.roadSpeed * (pavedAt(world, x, y) ? CONFIG.roads.pavedSpeed : 1);
  return C.speed * (terrainSpeed(typeAt(world.terrain, x, y)) || CONFIG.speed.ford);
}

/** Garnison du joueur la plus proche du champ (château ou village), où livrer le grain. */
export function depotFor(world: World, f: Building): Building | null {
  let best: Building | null = null, bestD = Infinity;
  for (const b of world.buildings.values()) {
    if (b.owner !== f.owner || (b.kind !== 'castle' && b.kind !== 'village')) continue;
    const d = Math.hypot(b.x - f.x, b.y - f.y);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

type PathInfo = { dest: number; path: Cart['path']; cum: number[]; length: number; at: number };
const paths = new WeakMap<World, Map<number, PathInfo>>();

/** Vitesse relative d'un convoi sur route : le trajet suit le réseau routier même avec un détour. */
export const convoyRoadBoost = () => CONFIG.carts.roadSpeed / CONFIG.carts.speed;

function pathFor(world: World, f: Building, dest: Building): PathInfo | null {
  let m = paths.get(world);
  if (!m) { m = new Map(); paths.set(world, m); }
  const old = m.get(f.id);
  if (old && old.dest === dest.id && world.tick - old.at < CONFIG.carts.repath * CONFIG.tickRate) return old;
  const p = pathOf(world, f, dest, convoyRoadBoost());
  if (!p) { m.delete(f.id); return null; }
  const info = { dest: dest.id, ...p, at: world.tick };
  m.set(f.id, info);
  return info;
}

/** Durée estimée d'un aller (s) entre un champ et son dépôt, sur la ligne droite (aperçu). */
export function cartTripEstimate(world: World, f: Building): number {
  const d = depotFor(world, f);
  if (!d) return Infinity;
  const L = Math.hypot(d.x - f.x, d.y - f.y), steps = Math.max(1, Math.ceil(L / 40));
  let t = 0;
  for (let s = 0; s < steps; s++) {
    const k = (s + 0.5) / steps;
    t += L / steps / cartSpeed(world, f.x + (d.x - f.x) * k, f.y + (d.y - f.y) * k);
  }
  return t;
}

export function stepCarts(world: World, dt: number) {
  const C = CONFIG.carts, tick = world.tick;
  // un convoi par dépôt : groupes de champs (même dépôt) déjà servis
  const busy = new Set<number>();
  for (const c of world.carts.values()) busy.add(c.dest);
  const groups = new Map<number, { dest: Building; fields: Building[] }>();
  for (const f of world.buildings.values()) {
    if (f.kind !== 'field') continue;
    const y = fieldYield(f);
    if (y <= 0 || !fieldGrown(f, tick) || !fieldSupplied(world, f)) continue;
    f.grain = Math.min(grainCap(f), f.grain + y * dt);
    const dest = depotFor(world, f);
    if (!dest || busy.has(dest.id)) continue;
    let g = groups.get(dest.id);
    if (!g) { g = { dest, fields: [] }; groups.set(dest.id, g); }
    g.fields.push(f);
  }
  // départs : le convoi part du champ le plus chargé quand le groupe a de quoi remplir une charge
  for (const { dest, fields } of groups.values()) {
    let total = 0, pick: Building | null = null;
    for (const f of fields) { total += f.grain; if (!pick || f.grain > pick.grain) pick = f; }
    if (!pick || total < C.capacity || fields.some((f) => tick < f.cartReady)) continue;
    const p = pathFor(world, pick, dest);
    if (!p) continue;
    for (const f of fields) f.grain = 0;
    const id = world.nextId++;
    world.carts.set(id, { id, field: pick.id, owner: pick.owner, dest: dest.id, path: p.path, cum: p.cum, length: p.length, dist: 0, load: total, back: false, x: pick.x, y: pick.y });
  }
  if (world.carts.size === 0) return;
  const hash = new SpatialHash<Army>(200);
  for (const a of world.armies.values()) if (!a.dead) hash.insert(a, a.x, a.y, a.r);
  for (const c of [...world.carts.values()]) {
    const f = world.buildings.get(c.field), dest = world.buildings.get(c.dest);
    // dépôt perdu (ou passé à l'ennemi) : la cargaison est perdue ; champ disparu : la charrette rentrée disparaît
    if (!dest || dest.owner !== c.owner || (!f && c.back)) { world.carts.delete(c.id); continue; }
    c.dist += cartSpeed(world, c.x, c.y) * dt;
    const pt = pointAt(c, c.back ? c.length - c.dist : c.dist);
    const before = cellIndex(world.terrain, c.x, c.y);
    c.x = pt.x; c.y = pt.y;
    const idx = cellIndex(world.terrain, c.x, c.y);
    if (idx !== before) noteTraffic(world, idx);
    const thief = findThief(world, hash, c.x, c.y, [c.owner]);
    if (thief) {
      world.carts.delete(c.id);
      // tout le groupe attend avant le convoi suivant
      for (const o of world.buildings.values()) if (o.kind === 'field' && o.owner === c.owner && depotFor(world, o)?.id === c.dest) o.cartReady = tick + Math.round(C.respawn * CONFIG.tickRate);
      if (c.load > 0) {
        addGold(world, thief.owner, c.load);
        const pt2 = world.players.get(thief.owner);
        if (pt2) pt2.stats.lootGold += c.load;
      }
      world.events.push({ e: 'convoyLooted', x: Math.round(c.x), y: Math.round(c.y), by: thief.owner, owner: c.owner, gold: Math.round(c.load) });
      continue;
    }
    if (c.dist < c.length) continue;
    if (!c.back) {
      earn(world, c.owner, c.load);
      const po = world.players.get(c.owner);
      if (po) po.stats.grainGold += c.load;
      c.load = 0;
      c.back = true;
      c.dist = 0;
    } else world.carts.delete(c.id);
  }
}
