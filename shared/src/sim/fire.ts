// Feu, sans hasard : un champ pillé prend feu, et le feu gagne les champs voisins (à moins de
// CONFIG.fire.fieldSpread) : les champs entassés brûlent ensemble. Les murs l'arrêtent.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { removeBuilding } from './buildings';
import { creditKills, setCount } from './armies';
import { allied, type Building, type World } from './state';

const GARRISONED = new Set(['castle', 'village', 'hamlet', 'mine', 'city', 'camp']);

/** La case de ce point brûle-t-elle ? */
export const burningAt = (world: World, x: number, y: number) => world.fire.burning[cellOf(world, x, y)] >= 0;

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

/** Un champ pillé prend feu (le feu appartient au pillard). */
export function igniteAt(world: World, by: PlayerId, x: number, y: number) {
  if (!CONFIG.fire.enabled) return;
  const f = world.fire, k = cellOf(world, x, y);
  if (f.burning[k] >= 0) return;
  f.bareUntil[k] = 0;
  const id = f.nextFire++;
  f.fires.set(id, { owner: by, cells: 0, start: world.tick });
  lightCell(world, k, id);
  world.stats.fires++;
  world.events.push({ e: 'fire', by, x, y });
}

const STEP = 5;

export function stepFire(world: World) {
  if (!CONFIG.fire.enabled) return;
  const f = world.fire;
  if (f.active.size === 0 || world.tick % STEP !== 0) return;
  const c = CONFIG.fire, tr = CONFIG.tickRate, dt = STEP / tr;
  const cells = buildingCells(world);

  for (const k of [...f.active]) {
    const age = (world.tick - f.burning[k]) / tr;
    const fire = f.fires.get(f.fireOf[k]);
    // un champ en feu enflamme les champs proches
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
    const by = f.fires.get(f.fireOf[k])?.owner;
    if (by !== undefined && allied(world, by, a.owner)) continue; // le pillard et ses alliés laissent brûler
    a.fireAcc += c.armyDps * dt;
    const lost = Math.min(a.count, Math.floor(a.fireAcc));
    if (lost > 0) {
      a.fireAcc -= lost;
      setCount(a, a.count - lost);
      world.stats.fireSoldiersKilled += lost;
      if (by) creditKills(world, by, lost);
    }
    f.douse[k] += dt;
    if (f.douse[k] >= c.extinguishSeconds) putOut(world, k);
  }
}
