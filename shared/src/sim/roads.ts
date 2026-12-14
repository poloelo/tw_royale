// Routes émergentes : personne ne construit de route. Chaque passage (armée, convoi, caravane) laisse une trace sur la
// cellule de navigation traversée ; au-delà d'un seuil, la cellule devient une route (tout le monde y va plus vite,
// ennemis compris) ; la trace s'efface avec le temps et une route délaissée disparaît.
import { CONFIG } from '../config';
import type { World } from './state';

/** Un déplacement de (x0, y0) à (x, y) (un pas, plus court qu'une cellule) : la cellule où l'on entre reçoit un passage.
 *  Compter les entrées, et non la longueur parcourue dans la cellule, évite les trous : une marche en biais qui ne fait
 *  qu'effleurer le coin d'une cellule y compte autant qu'ailleurs, et la route reste continue. */
export function noteMove(world: World, x0: number, y0: number, x: number, y: number) {
  const t = world.terrain;
  const i = Math.floor(x / t.cell), j = Math.floor(y / t.cell);
  if (i < 0 || j < 0 || i >= t.w || j >= t.h) return;
  if (i === Math.floor(x0 / t.cell) && j === Math.floor(y0 / t.cell)) return;
  world.traffic[j * t.w + i] += 1;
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
