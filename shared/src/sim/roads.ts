// Routes émergentes : personne ne construit de route. Chaque passage (armée, convoi, caravane) laisse une trace sur la
// cellule de navigation traversée ; au-delà d'un seuil, la cellule devient une route (tout le monde y va plus vite,
// ennemis compris) ; la trace s'efface avec le temps et une route délaissée disparaît.
import { CONFIG } from '../config';
import type { World } from './state';

/** Un déplacement de `step` unités arrive en (x, y) : la cellule reçoit la trace correspondante (≈ 1 par traversée). */
export function noteMove(world: World, x: number, y: number, step: number) {
  const t = world.terrain;
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  if (i < 0 || j < 0 || i >= t.w || j >= t.h) return;
  world.traffic[j * t.w + i] += step / t.cell;
}

/** La cellule (x, y) est-elle une route ? */
export function roadAt(world: World, x: number, y: number): boolean {
  const t = world.terrain;
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  return i >= 0 && j >= 0 && i < t.w && j < t.h && world.roadOn[j * t.w + i] === 1;
}

/** Usure et naissance des routes, toutes les `roads.refresh` secondes. */
export function stepRoads(world: World) {
  const R = CONFIG.roads;
  const every = Math.max(1, Math.round(R.refresh * CONFIG.tickRate));
  if (world.tick % every !== 0) return;
  const decay = Math.pow(0.5, R.refresh / R.halfLife);
  const tr = world.traffic, on = world.roadOn, road = world.nav.road;
  for (let k = 0; k < tr.length; k++) {
    const v = tr[k];
    if (v === 0) continue;
    const nv = v < 0.01 ? 0 : v * decay;
    tr[k] = nv;
    if (on[k] === 0 && nv >= R.on) { on[k] = 1; road[k] = R.speed; }
    else if (on[k] === 1 && nv < R.off) { on[k] = 0; road[k] = 1; }
  }
}

/** Routes visibles de tous : cellule × 4 + intensité (1 à 3 : la route pâlit en s'effaçant). Une fois par seconde. */
const cache = new WeakMap<World, { at: number; list: number[] }>();
export function roadsView(world: World): number[] {
  const every = Math.max(1, Math.round(CONFIG.roads.refresh * CONFIG.tickRate));
  const at = Math.floor(world.tick / every);
  const c = cache.get(world);
  if (c && c.at === at) return c.list;
  const R = CONFIG.roads, list: number[] = [];
  const tr = world.traffic, on = world.roadOn;
  for (let k = 0; k < on.length; k++) {
    if (on[k] !== 1) continue;
    const v = tr[k];
    list.push(k * 4 + (v >= R.on * 2 ? 3 : v >= R.on ? 2 : 1));
  }
  cache.set(world, { at, list });
  return list;
}
