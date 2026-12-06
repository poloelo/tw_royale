// Feu, sans hasard : propagation à vitesse fixe dans le sens du vent, seulement dans les forêts,
// les champs et les bâtiments. Rivières, lacs, routes, murs et zones dégagées l'arrêtent.
import { CONFIG } from '../config';
import type { EntityId, PlayerId } from '../types';
import { removeBuilding } from './buildings';
import { creditKills, setCount } from './armies';
import { type Building, type World } from './state';

/** Directions (0 = est, sens horaire, écran y vers le bas). */
export const WIND_DIRS: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const WIND_NAMES = ['est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest', 'nord', 'nord-est'];

const GARRISONED = new Set(['castle', 'village', 'hamlet', 'mine', 'city', 'camp']);

function hash(a: number, b: number) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Vent initial et prochain changement (appelé à la création de la partie). */
export function initWind(world: World) {
  const w = world.wind;
  w.index = 0;
  w.dir = hash(world.seed, 0) % 8;
  w.next = nextDir(world, w.dir, 1);
  w.changeAt = world.placementEnds + CONFIG.wind.period * CONFIG.tickRate;
}

/** Le vent tourne d'au plus deux huitièmes de tour, de façon déterminée par la graine. */
function nextDir(world: World, dir: number, index: number) {
  return (dir + (hash(world.seed, index) % 5) - 2 + 8) % 8;
}

export const cellOf = (world: World, x: number, y: number) => {
  const f = world.fire, c = CONFIG.fire.cell;
  const i = Math.min(f.n - 1, Math.max(0, Math.floor(x / c))), j = Math.min(f.n - 1, Math.max(0, Math.floor(y / c)));
  return j * f.n + i;
};

/** Bâtiments par case (les murs bloquent le feu, les autres bâtiments brûlent). */
function buildingCells(world: World) {
  const by = new Map<number, Building[]>(), walls = new Set<number>(), c = CONFIG.fire.cell;
  for (const b of world.buildings.values()) {
    if (b.kind === 'wall') {
      const len = Math.hypot(b.x2 - b.x, b.y2 - b.y), steps = Math.max(1, Math.ceil(len / (c / 2)));
      for (let s = 0; s <= steps; s++) walls.add(cellOf(world, b.x + ((b.x2 - b.x) * s) / steps, b.y + ((b.y2 - b.y) * s) / steps));
      continue;
    }
    if (b.resource === 'fish') continue; // les pêcheries ne brûlent pas
    const k = cellOf(world, b.x, b.y);
    by.set(k, [...(by.get(k) ?? []), b]);
  }
  return { by, walls };
}

/** Champs voisins (à portée de propagation du feu) d'un champ, par position : les champs entassés brûlent ensemble. */
export function fieldNeighbors(fields: readonly { x: number; y: number }[], x: number, y: number): number {
  const R = CONFIG.fire.fieldSpread;
  let n = 0;
  for (const f of fields) { const d = Math.hypot(f.x - x, f.y - y); if (d > 1 && d <= R) n++; }
  return n;
}

/** Groupe de champs reliés par la propagation du feu (indices dans `fields`) contenant le point (x, y). */
export function fieldGroup(fields: readonly { x: number; y: number }[], x: number, y: number): number[] {
  const R = CONFIG.fire.fieldSpread, seen = new Set<number>(), stack: { x: number; y: number }[] = [{ x, y }];
  while (stack.length) {
    const p = stack.pop()!;
    fields.forEach((f, i) => {
      if (!seen.has(i) && Math.hypot(f.x - p.x, f.y - p.y) <= R) { seen.add(i); stack.push(f); }
    });
  }
  return [...seen];
}

function burnable(world: World, k: number, cells: ReturnType<typeof buildingCells>) {
  const f = world.fire;
  if (f.burning[k] >= 0 || f.barrier[k] || cells.walls.has(k) || world.tick < f.bareUntil[k]) return false;
  return f.forest[k] === 1 || cells.by.has(k);
}

function lightCell(world: World, k: number, fire: number) {
  const f = world.fire;
  f.burning[k] = world.tick;
  f.fireOf[k] = fire;
  f.douse[k] = 0;
  f.active.add(k);
  const fs = f.fires.get(fire);
  if (fs) fs.cells++;
}

function putOut(world: World, k: number) {
  const f = world.fire;
  f.burning[k] = -1;
  f.active.delete(k);
  f.bareUntil[k] = world.tick + CONFIG.fire.regrowSeconds * CONFIG.tickRate;
  world.stats.cellsBurnt++;
}

/** Une armée allume un feu sur sa position. */
export function ignite(world: World, pid: PlayerId, armyId: EntityId): string | null {
  const a = world.armies.get(armyId);
  if (!a || a.dead || a.owner !== pid) return 'Armée introuvable';
  const p0 = world.players.get(pid)!;
  if (world.tick < p0.fireReady) return `Pas encore : prochain incendie possible dans ${Math.ceil((p0.fireReady - world.tick) / CONFIG.tickRate)} s`;
  if (p0.gold < CONFIG.fire.cost) return `Allumer un incendie coûte ${CONFIG.fire.cost} or`;
  const k = cellOf(world, a.x, a.y);
  if (!burnable(world, k, buildingCells(world))) return 'Rien à brûler ici (forêt, champ ou bâtiment)';
  p0.gold -= CONFIG.fire.cost;
  p0.fireReady = world.tick + CONFIG.fire.cooldown * CONFIG.tickRate;
  const f = world.fire, id = f.nextFire++;
  f.fires.set(id, { owner: pid, cells: 0, start: world.tick });
  lightCell(world, k, id);
  const p = world.players.get(pid);
  if (p) p.arsonUntil = world.tick + CONFIG.fire.arsonSeconds * CONFIG.tickRate;
  world.stats.fires++;
  world.events.push({ e: 'fire', by: pid, x: a.x, y: a.y });
  return null;
}

/** Coupe-feu : la forêt autour de l'armée est abattue (et ce qui y brûle, éteint). */
export function firebreak(world: World, pid: PlayerId, armyId: EntityId): string | null {
  const a = world.armies.get(armyId);
  if (!a || a.dead || a.owner !== pid) return 'Armée introuvable';
  const f = world.fire, r = CONFIG.fire.firebreakRadius, k0 = cellOf(world, a.x, a.y);
  const i0 = k0 % f.n, j0 = Math.floor(k0 / f.n);
  for (let j = j0 - r; j <= j0 + r; j++) {
    for (let i = i0 - r; i <= i0 + r; i++) {
      if (i < 0 || j < 0 || i >= f.n || j >= f.n) continue;
      const k = j * f.n + i;
      if (f.burning[k] >= 0) putOut(world, k);
      if (f.forest[k]) f.bareUntil[k] = world.tick + CONFIG.fire.regrowSeconds * CONFIG.tickRate;
    }
  }
  return null;
}

const STEP = 5;

export function stepFire(world: World) {
  const w = world.wind;
  if (world.tick >= w.changeAt && world.phase === 'play') {
    w.index++;
    w.dir = w.next;
    w.next = nextDir(world, w.dir, w.index + 1);
    w.changeAt += CONFIG.wind.period * CONFIG.tickRate;
  }
  const f = world.fire;
  if (f.active.size === 0 || world.tick % STEP !== 0) return;
  const c = CONFIG.fire, tr = CONFIG.tickRate, dt = STEP / tr;
  const cells = buildingCells(world);

  // propagation sous le vent (case sous le vent et ses deux voisines en biais)
  for (const k of [...f.active]) {
    const age = (world.tick - f.burning[k]) / tr;
    const fire = f.fires.get(f.fireOf[k]);
    if (age >= c.spreadSeconds && age < c.spreadSeconds + dt && fire && fire.cells < c.maxCells && (world.tick - fire.start) / tr < c.maxSeconds) {
      const i = k % f.n, j = Math.floor(k / f.n);
      for (const d of [w.dir, (w.dir + 1) % 8, (w.dir + 7) % 8]) {
        const [dx, dy] = WIND_DIRS[d], ni = i + dx, nj = j + dy;
        if (ni < 0 || nj < 0 || ni >= f.n || nj >= f.n) continue;
        const nk = nj * f.n + ni;
        if (burnable(world, nk, cells)) lightCell(world, nk, f.fireOf[k]);
      }
    }
    // un champ en feu enflamme vite les champs proches, quel que soit le vent
    if (age >= c.fieldSpreadSeconds && age < c.fieldSpreadSeconds + dt && fire) {
      for (const b of cells.by.get(k) ?? []) {
        if (b.kind !== 'field') continue;
        for (const o of world.buildings.values()) {
          if (o.kind !== 'field' || o === b || o.resource === 'fish' || Math.hypot(o.x - b.x, o.y - b.y) > c.fieldSpread) continue;
          const nk = cellOf(world, o.x, o.y);
          if (f.burning[nk] < 0 && !cells.walls.has(nk) && world.tick >= f.bareUntil[nk]) lightCell(world, nk, f.fireOf[k]);
        }
      }
    }
    if (age >= c.burnSeconds) putOut(world, k);
  }

  // bâtiments dans le feu
  for (const k of f.active) {
    const bs = cells.by.get(k);
    if (!bs) continue;
    const by = f.fires.get(f.fireOf[k])?.owner ?? null;
    for (const b of bs) {
      if (!world.buildings.has(b.id)) continue;
      const floor = GARRISONED.has(b.kind) ? b.maxHp * c.garrisonedHpFloor : 0;
      const dmg = Math.min(c.buildingDps * dt, Math.max(0, b.hp - floor));
      b.hp -= dmg;
      world.stats.fireHpDamage += dmg;
      if (b.hp <= 0 && !GARRISONED.has(b.kind)) {
        removeBuilding(world, b, by);
        world.stats.fireBuildingsDestroyed++;
      }
    }
  }

  // armées dans le feu : elles souffrent, mais l'éteignent en restant au contact
  for (const a of world.armies.values()) {
    if (a.dead) continue;
    const k = cellOf(world, a.x, a.y);
    if (f.burning[k] < 0) continue;
    a.fireAcc += c.armyDps * dt;
    const lost = Math.min(a.count, Math.floor(a.fireAcc));
    if (lost > 0) {
      a.fireAcc -= lost;
      setCount(a, a.count - lost);
      world.stats.fireSoldiersKilled += lost;
      const by = f.fires.get(f.fireOf[k])?.owner;
      if (by && by !== a.owner) creditKills(world, by, lost);
    }
    f.douse[k] += dt;
    if (f.douse[k] >= c.extinguishSeconds) putOut(world, k);
  }
}
