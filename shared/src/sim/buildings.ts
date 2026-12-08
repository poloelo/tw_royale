// Création, destruction et caractéristiques des bâtiments.
import { CONFIG } from '../config';
import { NEUTRAL, type BuildingKind, type PlayerId } from '../types';
import { fertilityAt } from '../world/terrain';
import { allied, type Building, type Resource, type World } from './state';
import { markTerritoryDirty, territory, territoryAt } from './territory';

export function maxHpOf(kind: BuildingKind, level: number): number {
  if (kind === 'castle') return CONFIG.castle.hp[level];
  return CONFIG.buildings[kind].hp;
}

export function visionOf(b: { kind: BuildingKind; level: number }): number {
  return b.kind === 'castle' ? CONFIG.castle.vision[b.level] : CONFIG.buildings[b.kind].vision;
}

/** Grain potentiel d'un champ par seconde (fertilité, ou filon d'or), sans tenir compte de la pousse.
 *  Pêcherie : revenu continu (pas de grain). */
export function fieldYield(b: Pick<Building, 'fertility' | 'resource'>): number {
  if (b.resource === 'gold') return CONFIG.resources.gold.yield;
  if (b.resource === 'fish') return 0;
  return CONFIG.economy.fieldIncome * b.fertility;
}

/** Ressource spéciale libre à portée d'un point (un champ posé là l'exploite). */
export function resourceAt(world: Pick<World, 'resources'>, x: number, y: number, buildings?: Iterable<{ kind: string; x: number; y: number }>): Resource | null {
  const snap = CONFIG.resources.snap;
  for (const r of world.resources) {
    if (Math.hypot(r.x - x, r.y - y) > snap) continue;
    if (buildings) for (const b of buildings) if (b.kind === 'field' && Math.hypot(b.x - r.x, b.y - r.y) <= snap) return null;
    return r;
  }
  return null;
}

/** Le champ est-il dans sa zone (ou une zone alliée) ? Sinon il ne produit rien. */
export function fieldSupplied(world: World, b: Building): boolean {
  const o = territoryAt(territory(world), b.x, b.y);
  return o !== null && allied(world, o, b.owner);
}

export function fieldGrown(b: Building, tick: number): boolean {
  return tick - b.builtTick >= CONFIG.economy.fieldGrowTime * CONFIG.tickRate;
}

/** Part de ce qu'un lieu rapporte (or et soldats) : réduite pendant la consolidation qui suit sa conquête. */
export function consolidation(b: Pick<Building, 'consolidUntil'>, tick: number): number {
  return tick < b.consolidUntil ? CONFIG.conquest.consolidation.share : 1;
}

/** Le lieu vient d'être conquis : il rapporte moins pendant `conquest.consolidation.seconds`. */
export function startConsolidation(world: World, b: Building) {
  b.consolidUntil = world.tick + Math.round(CONFIG.conquest.consolidation.seconds * CONFIG.tickRate);
}

export function fieldIncome(b: Building, tick: number): number {
  return fieldGrown(b, tick) ? fieldYield(b) * consolidation(b, tick) : 0;
}

/** Revenu continu d'une pêcherie mûre. */
export function fisheryIncome(b: Building, tick: number): number {
  return b.resource === 'fish' && fieldGrown(b, tick) ? CONFIG.resources.fish.income * consolidation(b, tick) : 0;
}

/** Nombre de bâtiments d'un type possédés (prix croissant des champs et des tours). */
export function countOwned(world: World, owner: PlayerId, kind: BuildingKind): number {
  let n = 0;
  for (const b of world.buildings.values()) if (b.owner === owner && b.kind === kind) n++;
  return n;
}
export const fieldsOwned = (world: World, owner: PlayerId) => countOwned(world, owner, 'field');


export function createBuilding(world: World, owner: PlayerId, kind: BuildingKind, x: number, y: number): Building {
  const hp = maxHpOf(kind, 0);
  const b: Building = {
    id: world.nextId++, owner, kind, x, y, r: CONFIG.buildings[kind].radius, hp, maxHp: hp, level: 0,
    garrison: 0, prodAcc: 0, fertility: 1, resource: null, shotAcc: 0, alertAt: -1e9, reward: 0, lastHitBy: null, lastHitCount: 0,
    builtTick: world.tick, grain: 0, cartReady: 0, siege: null, siegeAlertAt: -1e9, raidedBy: null, buildLeft: 0, consolidUntil: 0,
  };
  if (kind === 'field') {
    b.fertility = fertilityAt(world.terrain, x, y);
    const res = resourceAt(world, x, y, world.buildings.values());
    if (res) b.resource = res.kind;
  }
  markTerritoryDirty(world);
  world.buildings.set(b.id, b);
  const p = world.players.get(owner);
  if (p) p.stats.built[kind] = (p.stats.built[kind] ?? 0) + 1;
  return b;
}

export function removeBuilding(world: World, b: Building, by: PlayerId | null) {
  world.buildings.delete(b.id);
  markTerritoryDirty(world);
  world.events.push({ e: 'destroyed', x: b.x, y: b.y, kind: b.kind, owner: b.owner, by });
}

/** Château achevé (pas un chantier). */
export const isCastle = (b: Pick<Building, 'kind' | 'buildLeft'>) => b.kind === 'castle' && !(b.buildLeft > 0);
/** Château en chantier. */
export const isWorksite = (b: Pick<Building, 'kind' | 'buildLeft'>) => b.kind === 'castle' && b.buildLeft > 0;

/** Chantiers : les travaux avancent ; achevé, le château compte comme les autres. */
export function stepWorksites(world: World, dt: number) {
  for (const b of world.buildings.values()) {
    if (!isWorksite(b)) continue;
    b.buildLeft = Math.max(0, b.buildLeft - dt);
    if (b.buildLeft === 0) {
      markTerritoryDirty(world);
      world.events.push({ e: 'castleBuilt', x: Math.round(b.x), y: Math.round(b.y), owner: b.owner, id: b.id });
    }
  }
}

/** Seuls les sites neutres (camps, sites) ont une garnison : il faut la battre avant de les prendre. */
export const hasGarrison = (b: Pick<Building, 'kind' | 'owner'>) => b.owner === NEUTRAL && (b.kind === 'camp' || b.kind === 'site');
/** Les armées partent seulement des châteaux. */
export const canSendFrom = (kind: BuildingKind) => kind === 'castle';

/** Bonus défensif d'une garnison neutre. */
export function garrisonDefense(b: Building): number {
  const n = CONFIG.neutrals;
  if (b.kind === 'site') return b.level > 0 ? n.richSite.defense : n.site.defense;
  return n.defense;
}

/** Revenu continu d'un site neutre conquis. */
export function holdingIncome(b: Building, tick = 0): number {
  if (b.owner === NEUTRAL) return 0;
  const n = CONFIG.neutrals;
  return (b.kind === 'site' ? (b.level > 0 ? n.richSite.income : n.site.income) : 0) * consolidation(b, tick);
}
