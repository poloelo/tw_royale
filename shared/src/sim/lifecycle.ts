// Placement initial, sites neutres, renaissance des vassaux, rébellion, élimination, victoire.
import { CONFIG } from '../config';
import { NEUTRAL, RESOURCE_KINDS, type BuildingKind, type PlayerId, type ResourceKind } from '../types';
import { Rng } from '../rng';
import { fertilityAt, T, typeAt } from '../world/terrain';
import { buildCheck, siteCheck } from './build';
import { createBuilding, removeBuilding } from './buildings';
import { guardOf } from './levy';
import { leavePacts } from './pacts';
import { allied, type World } from './state';

export function placeCastle(world: World, pid: PlayerId, x: number, y: number): string | null {
  const p = world.players.get(pid)!;
  const others = [...world.buildings.values()].filter((b) => b.id !== p.castleId);
  const err = buildCheck({ terrain: world.terrain, buildings: others, resources: world.resources }, pid, 'castle', x, y);
  if (err) return err;
  const existing = p.castleId !== null ? world.buildings.get(p.castleId) : undefined;
  if (existing) {
    existing.x = x;
    existing.y = y;
  } else {
    const c = createBuilding(world, pid, 'castle', x, y);
    c.garrison = guardOf(c);
    p.reserve = CONFIG.levy.startReserve;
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

/** Camps de départ : quelques petits camps autour de chaque château, pour agir dès la première minute. */
export function placeStartCamps(world: World) {
  const S = CONFIG.neutrals.startCamps, size = world.terrain.size, rng = world.rng;
  const castles = [...world.buildings.values()].filter((b) => b.kind === 'castle');
  for (const c of castles) {
    let placed = 0;
    for (let i = 0; i < 60 && placed < S.perPlayer; i++) {
      const a = rng.next() * Math.PI * 2, d = S.minDistance + rng.next() * (S.maxDistance - S.minDistance);
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      if (x < 100 || y < 100 || x > size - 100 || y > size - 100) continue;
      // assez loin des autres châteaux pour rester « le sien », sans chevaucher ni coller un autre site
      if (castles.some((o) => o !== c && Math.hypot(o.x - x, o.y - y) < d)) continue;
      if ([...world.buildings.values()].some((b) => b.kind !== 'field' && b.kind !== 'wall' && Math.hypot(b.x - x, b.y - y) < b.r + 90)) continue;
      if (world.resources.some((r) => Math.hypot(r.x - x, r.y - y) < 150)) continue;
      if (siteCheck({ terrain: world.terrain, buildings: [...world.buildings.values()] }, 'camp', x, y)) continue;
      const b = createBuilding(world, NEUTRAL, 'camp', x, y);
      b.garrison = Math.round(S.garrison[0] + rng.next() * (S.garrison[1] - S.garrison[0]));
      b.reward = S.reward;
      placed++;
    }
  }
}

/** Sites neutres : camps de bandits et hameaux dispersés, mine d'or et ville libre au centre. */
export function generateNeutrals(world: World) {
  const n = CONFIG.neutrals;
  const size = world.terrain.size;
  const rng = world.rng;
  const ctx = () => ({ terrain: world.terrain, buildings: [...world.buildings.values()] });
  const spaced = (x: number, y: number) => {
    for (const b of world.buildings.values()) if (Math.hypot(b.x - x, b.y - y) < n.minSpacing) return false;
    return true;
  };
  const place = (kind: BuildingKind, garrison: number, pick: () => { x: number; y: number }, tries = 400) => {
    for (let i = 0; i < tries; i++) {
      const { x, y } = pick();
      if (x < 150 || y < 150 || x > size - 150 || y > size - 150) continue;
      if (!spaced(x, y) || siteCheck(ctx(), kind, x, y)) continue;
      const b = createBuilding(world, NEUTRAL, kind, x, y);
      b.garrison = garrison;
      return b;
    }
    return null;
  };
  // sites riches répartis autour du centre
  const ang = rng.next() * Math.PI * 2;
  for (let s = 0; s < n.richSites; s++) {
    const a = ang + (s * Math.PI * 2) / n.richSites;
    let spread = n.centerSpread * 0.5;
    const b = place('site', n.richSite.garrison, () => {
      spread = Math.min(n.centerSpread * 1.5, spread + 3);
      const r = spread * (0.6 + rng.next() * 0.4);
      const aa = a + (rng.next() - 0.5) * 0.8;
      return { x: size / 2 + Math.cos(aa) * r, y: size / 2 + Math.sin(aa) * r };
    });
    if (b) { b.level = 1; b.r = n.richSite.radius; b.hp = b.maxHp = n.richSite.hp; }
  }
  const anywhere = () => ({ x: rng.next() * size, y: rng.next() * size });
  const between = (r: number[]) => Math.round(r[0] + rng.next() * (r[1] - r[0]));
  for (let i = 0; i < n.camps; i++) place('camp', between(n.camp.garrison), anywhere);
  for (let i = 0; i < n.sites; i++) place('site', between(n.site.garrison), anywhere);
}

/**
 * Ressources spéciales, visibles dès le départ : filon d'or près des montagnes, pêcherie au bord d'un lac,
 * pâturage sur une plaine fertile. Une pour `perPlayers` joueurs : elles sont disputées.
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
    pasture: (x, y) => typeAt(t, x, y) === T.plain && fertilityAt(t, x, y) >= 1.3,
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

/** Le vaincu repart avec un petit camp, loin de ses ennemis. Renvoie false s'il n'y a plus de place. */
export function respawnVassal(world: World, pid: PlayerId): boolean {
  const p = world.players.get(pid)!;
  const size = world.terrain.size;
  const all = [...world.buildings.values()];
  for (const minD of [CONFIG.conquest.respawnMinDistance, CONFIG.conquest.respawnMinDistance * 0.6, 0]) {
    for (let i = 0; i < 1500; i++) {
      const x = world.rng.next() * size, y = world.rng.next() * size;
      if (minD > 0 && all.some((b) => b.owner !== NEUTRAL && b.owner !== pid && Math.hypot(b.x - x, b.y - y) < minD)) continue;
      if (buildCheck({ terrain: world.terrain, buildings: all, resources: world.resources }, pid, 'castle', x, y)) continue;
      const c = createBuilding(world, pid, 'castle', x, y);
      c.garrison = CONFIG.conquest.respawnGarrison;
      p.castleId = c.id;
      p.gold += CONFIG.conquest.respawnGold;
      return true;
    }
  }
  return false;
}

/** Le vassal se libère : plus de tribut, et le seigneur est prévenu. */
export function rebel(world: World, pid: PlayerId): string | null {
  const p = world.players.get(pid);
  if (!p || p.overlord === null) return 'Vous n’êtes pas vassal';
  const lord = p.overlord;
  const r = CONFIG.rebellion;
  if (p.vassalSince !== null && (world.tick - p.vassalSince) / CONFIG.tickRate < r.lockSeconds) {
    return `Rébellion impossible pendant les ${Math.round(r.lockSeconds / 60)} premières minutes de vassalité`;
  }
  const mine = armyStrength(world, pid), theirs = armyStrength(world, lord);
  if (mine <= theirs * r.minArmyShare) return `Armée trop faible : il faut plus de ${Math.round(r.minArmyShare * 100)} % de celle de votre seigneur`;
  p.rebelled = true;
  p.overlord = null;
  p.vassalSince = null;
  world.events.push({ e: 'rebellion', player: pid, lord });
  return null;
}

/** Armée totale d'un joueur : garnisons et armées en campagne. */
export function armyStrength(world: World, pid: PlayerId): number {
  let n = 0;
  for (const b of world.buildings.values()) if (b.owner === pid) n += Math.floor(b.garrison);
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
  p.overlord = null;
  leavePacts(world, pid);
  for (const b of [...world.buildings.values()]) if (b.owner === pid) removeBuilding(world, b, by);
  for (const a of world.armies.values()) if (a.owner === pid) a.dead = true;
  // ses vassaux éventuels (cas sans conquête) redeviennent libres
  for (const v of world.players.values()) if (v.overlord === pid) { v.overlord = null; v.vassalSince = null; }
  world.events.push({ e: 'eliminated', player: pid, by, cause });
}

/** Victoire : il ne reste qu'un seul camp (un seigneur et ses vassaux, ou une alliance). */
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
