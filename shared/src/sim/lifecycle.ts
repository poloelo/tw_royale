// Placement initial, villes libres, élimination, victoire.
import { CONFIG } from '../config';
import { NEUTRAL, RESOURCE_KINDS, type PlayerId, type ResourceKind } from '../types';
import { Rng } from '../rng';
import { T, typeAt } from '../world/terrain';
import { buildCheck, siteCheck } from './build';
import { townSites, type TownSite } from '../world/towns';
import type { Spot } from '../world/spots';
import { createBuilding, removeBuilding } from './buildings';
import { leavePacts } from './pacts';
import { allied, type Building, type World } from './state';
import { markTerritoryDirty } from './territory';

export function placeCastle(world: World, pid: PlayerId, x: number, y: number): string | null {
  const p = world.players.get(pid)!;
  if (p.home && Math.hypot(p.home.x - x, p.home.y - y) > CONFIG.placement.moveRadius) return `Trop loin de votre emplacement de départ (${CONFIG.placement.moveRadius} u au plus)`;
  const others = [...world.buildings.values()].filter((b) => b.id !== p.castleId);
  const err = buildCheck({ terrain: world.terrain, buildings: others, resources: world.resources }, pid, 'castle', x, y);
  if (err) return err;
  const existing = p.castleId !== null ? world.buildings.get(p.castleId) : undefined;
  if (existing) {
    existing.x = x;
    existing.y = y;
  } else {
    const c = createBuilding(world, pid, 'castle', x, y);
    p.reserve = CONFIG.reserve.start;
    p.castleId = c.id;
  }
  p.stats.castleSpot = { x, y };
  return null;
}

/** Place un château au hasard pour les joueurs qui n'ont pas choisi à temps. */
export function autoPlaceCastles(world: World) {
  for (const p of world.players.values()) {
    if (p.castleId !== null || !p.alive) continue;
    for (let i = 0; i < 3000; i++) {
      const x = world.rng.next() * world.terrain.size;
      const y = world.rng.next() * world.terrain.size;
      if (placeCastle(world, p.id, x, y) === null) break;
    }
    if (p.castleId === null) eliminate(world, p.id, null, 'Aucun emplacement libre');
  }
}

/** Villes libres d'après les emplacements de départ (les mêmes que l'aperçu du menu). Sans emplacements (placement
 *  libre), les villes « entre » sont réparties sur la carte et les bourgs de départ posés à la fin du placement. */
export function generateTowns(world: World, spots: Spot[]) {
  const sites = townSites(world.terrain, spots, world.seed);
  for (const t of sites) {
    if (spots.length === 0 && t.kind === 'bourg') continue;
    addTown(world, t);
  }
}

/** Bourgs de départ autour des châteaux posés pendant un placement libre (sans emplacements de départ). */
export function placeStartTowns(world: World) {
  const castles = [...world.buildings.values()].filter((b) => b.kind === 'castle').map((b) => ({ x: b.x, y: b.y }));
  const sites = townSites(world.terrain, castles, world.seed ^ 0x51);
  for (const t of sites) {
    if (t.kind !== 'bourg') continue;
    if ([...world.buildings.values()].some((b) => b.kind !== 'field' && Math.hypot(b.x - t.x, b.y - t.y) < b.r + t.r + 40)) continue;
    // seulement les bourgs de départ (près d'un château)
    if (!castles.some((c) => Math.hypot(c.x - t.x, c.y - t.y) <= CONFIG.towns.start.distance[1] + 1)) continue;
    addTown(world, t);
  }
}

export function addTown(world: World, t: TownSite): Building {
  const b = createBuilding(world, NEUTRAL, 'town', t.x, t.y);
  b.town = t.kind;
  b.r = t.r;
  b.garrison = b.garrison0 = t.garrison;
  return b;
}

/** Une ville libre non prise voit sa garnison grossir lentement (jusqu'à `towns.growth.max` × la garnison de départ),
 *  sauf pendant qu'on l'attaque. */
export function stepTowns(world: World, dt: number) {
  const G = CONFIG.towns.growth;
  const attacked = new Set<number>();
  for (const a of world.armies.values()) if (!a.dead && a.sieging !== null) attacked.add(a.sieging);
  for (const b of world.buildings.values()) {
    if (b.kind !== 'town' || b.owner !== NEUTRAL || attacked.has(b.id)) continue;
    b.garrison = Math.min(b.garrison0 * G.max, b.garrison + b.garrison0 * G.perMinute * dt / 60);
  }
}

/**
 * Ressources spéciales, visibles dès le départ : filon d'or près des montagnes, pêcherie au bord d'un lac. Une pour `perPlayers` joueurs : elles sont disputées.
 */
export function generateResources(world: World, players: number) {
  const R = CONFIG.resources, size = world.terrain.size, t = world.terrain;
  const rng = new Rng(world.seed ^ 0x2545f491);
  const count = Math.max(R.min, Math.round(players / R.perPlayers));
  const near = (x: number, y: number, d: number, ok: (type: number) => boolean) => {
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      if (ok(typeAt(t, x + Math.cos(a) * d, y + Math.sin(a) * d))) return true;
    }
    return false;
  };
  const fits: Record<ResourceKind, (x: number, y: number) => boolean> = {
    gold: (x, y) => near(x, y, 75, (ty) => ty === T.mountain || ty === T.peak) || near(x, y, 110, (ty) => ty === T.peak),
    fish: (x, y) => near(x, y, 65, (ty) => ty === T.lake),
  };
  for (let n = 0; n < count; n++) {
    const first = n % RESOURCE_KINDS.length;
    for (let k = 0; k < RESOURCE_KINDS.length; k++) {
      const kind = RESOURCE_KINDS[(first + k) % RESOURCE_KINDS.length];
      let placed = false;
      for (let i = 0; i < 1500 && !placed; i++) {
        const x = 200 + rng.next() * (size - 400), y = 200 + rng.next() * (size - 400);
        if (world.resources.some((r) => Math.hypot(r.x - x, r.y - y) < R.spacing)) continue;
        if ([...world.buildings.values()].some((b) => Math.hypot(b.x - x, b.y - y) < b.r + 160)) continue;
        if (siteCheck({ terrain: t, buildings: [] }, 'field', x, y) || !fits[kind](x, y)) continue;
        world.resources.push({ id: world.nextId++, kind, x: Math.round(x), y: Math.round(y) });
        placed = true;
      }
      if (placed) break;
    }
  }
}

/** Armée totale d'un joueur : réserve et armées en campagne. */
export function armyStrength(world: World, pid: PlayerId): number {
  let n = Math.floor(world.players.get(pid)?.reserve ?? 0);
  for (const a of world.armies.values()) if (a.owner === pid && !a.dead) n += a.count;
  return n;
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
  leavePacts(world, pid);
  // ses villages et champs deviennent neutres (à prendre, sans garnison) ; le reste est détruit
  for (const b of [...world.buildings.values()]) {
    if (b.owner !== pid) continue;
    if (b.kind === 'village' || b.kind === 'field') {
      b.owner = NEUTRAL; b.garrison = 0; b.siege = null; b.raidedBy = null; b.grain = 0;
      markTerritoryDirty(world);
    } else removeBuilding(world, b, by);
  }
  for (const a of world.armies.values()) if (a.owner === pid) a.dead = true;
  world.events.push({ e: 'eliminated', player: pid, by, cause });
}

/** Victoire : il ne reste qu'un seul camp (un joueur, ou une alliance). */
export function checkVictory(world: World) {
  if (world.phase !== 'play') return;
  const alive = [...world.players.values()].filter((p) => p.alive);
  const oneSide = alive.every((a) => alive.every((b) => allied(world, a.id, b.id)));
  if (alive.length <= 1 || oneSide) {
    if (world.players.size < 2 && alive.length === 1) return; // partie solo de test : pas de victoire immédiate
    world.phase = 'over';
    world.victory = 'kingdom';
    world.winners = alive.map((p) => p.id);
    for (const p of alive) p.rank = 1;
    world.events.push({ e: 'victory', players: world.winners, how: 'kingdom' });
  }
}

export const placementTicks = () => Math.round(CONFIG.placement.duration * CONFIG.tickRate);
