// Placement initial, élimination, victoire.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { buildCheck } from './build';
import { createBuilding, removeBuilding } from './buildings';
import type { World } from './state';

export function placeCastle(world: World, pid: PlayerId, x: number, y: number): string | null {
  const p = world.players.get(pid)!;
  const others = [...world.buildings.values()].filter((b) => b.id !== p.castleId);
  const err = buildCheck({ terrain: world.terrain, buildings: others }, pid, 'castle', x, y);
  if (err) return err;
  const existing = p.castleId !== null ? world.buildings.get(p.castleId) : undefined;
  if (existing) {
    existing.x = x;
    existing.y = y;
  } else {
    const c = createBuilding(world, pid, 'castle', x, y);
    c.garrison = 20;
    p.castleId = c.id;
  }
  p.stats.castleSpot = { x, y };
  return null;
}

/** Place un château au hasard pour les joueurs qui n'ont pas choisi à temps. */
export function autoPlaceCastles(world: World) {
  for (const p of world.players.values()) {
    if (p.castleId !== null || !p.alive) continue;
    for (let i = 0; i < 2000; i++) {
      const x = world.rng.next() * world.terrain.size;
      const y = world.rng.next() * world.terrain.size;
      if (placeCastle(world, p.id, x, y) === null) break;
    }
    if (p.castleId === null) eliminate(world, p.id, null, 'Aucun emplacement libre');
  }
}

export function eliminate(world: World, pid: PlayerId, by: PlayerId | null, cause: string) {
  const p = world.players.get(pid);
  if (!p || !p.alive) return;
  p.rank = [...world.players.values()].filter((o) => o.alive).length;
  p.alive = false;
  p.eliminatedTick = world.tick;
  p.cause = cause;
  p.killedBy = by;
  p.castleId = null;
  for (const b of [...world.buildings.values()]) if (b.owner === pid) removeBuilding(world, b, by);
  for (const a of world.armies.values()) if (a.owner === pid) a.dead = true;
  world.events.push({ e: 'eliminated', player: pid, by, cause });
}

export function checkVictory(world: World) {
  if (world.phase !== 'play') return;
  const alive = [...world.players.values()].filter((p) => p.alive);
  const allAllied = alive.every((a) => alive.every((b) => a === b || a.allies.has(b.id)));
  if (alive.length <= 1 || allAllied) {
    if (world.players.size < 2 && alive.length === 1) return; // partie solo de test : pas de victoire immédiate
    world.phase = 'over';
    world.winners = alive.map((p) => p.id);
    for (const p of alive) p.rank = 1;
    world.events.push({ e: 'victory', players: world.winners });
  }
}

export const placementTicks = () => Math.round(CONFIG.placement.duration * CONFIG.tickRate);
