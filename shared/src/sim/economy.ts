// Or : château, sites conquis, pêcheries, commerce. Dépenses continues : entretien des soldats (réserve et armées) et
// recrutement (dans reserve.ts). Trésor plafonné selon les châteaux : l'or gagné au-delà est perdu.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { consolidation, fieldIncome, fieldSupplied, fisheryIncome, holdingIncome, isCastle } from './buildings';
import { reserveInfos } from './reserve';
import type { World } from './state';

export interface IncomeBreakdown {
  castle: number;
  /** Champs : grain produit (estimation ; l'or n'arrive qu'avec les convois). */
  fields: number;
  /** Villes libres prises, pêcheries. */
  holdings: number;
  /** Commerce : revenu moyen des caravanes (versé à l'arrivée, pas en continu). */
  trade: number;
  /** Dépenses par seconde : entretien des soldats, recrutement (si la réserve se remplit). */
  upkeep: number;
  recruit: number;
  net: number;
}

const zero = (): IncomeBreakdown => ({ castle: 0, fields: 0, holdings: 0, trade: 0, upkeep: 0, recruit: 0, net: 0 });

/** Plafond du trésor d'un joueur : somme de `economy.treasuryPerCastle` de ses châteaux achevés (au moins le niveau 0). */
export function treasuryCaps(world: World): Map<PlayerId, number> {
  const T = CONFIG.economy.treasuryPerCastle, out = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) if (isCastle(b)) out.set(b.owner, (out.get(b.owner) ?? 0) + (T[b.level] ?? T[0]));
  return out;
}

/** Ajoute de l'or ; au-delà du plafond du trésor, l'or est perdu (compté dans `goldOverflow`). */
export function addGold(world: World, pid: PlayerId, amount: number) {
  const p = world.players.get(pid);
  if (!p) return;
  if (amount > 0) {
    const room = Math.max(0, p.goldCap - p.gold);
    const kept = Math.min(amount, room);
    p.gold += kept;
    p.stats.goldEarned += kept;
    p.stats.goldOverflow += amount - kept;
  } else p.gold += amount;
}

/** Revenus et dépenses par seconde de tous les joueurs. */
export function incomeBreakdowns(world: World): Map<PlayerId, IncomeBreakdown> {
  const out = new Map<PlayerId, IncomeBreakdown>();
  for (const id of world.players.keys()) out.set(id, zero());
  const E = CONFIG.economy;
  for (const b of world.buildings.values()) {
    const r = out.get(b.owner);
    if (!r) continue;
    if (b.kind === 'castle') { if (isCastle(b)) { r.castle += E.castleIncome[b.level] * consolidation(b, world.tick); r.holdings += holdingIncome(b, world.tick); } }
    else if (b.kind === 'field') {
      if (b.raidedBy === null && fieldSupplied(world, b)) { r.fields += fieldIncome(b, world.tick); r.holdings += fisheryIncome(b, world.tick); }
    } else r.holdings += holdingIncome(b, world.tick);
  }
  for (const route of world.routes.values()) {
    const oa = world.buildings.get(route.a)?.owner, ob = world.buildings.get(route.b)?.owner;
    for (const o of new Set([oa, ob])) { const r = o !== undefined ? out.get(o) : undefined; if (r) r.trade += route.gold / CONFIG.trade.caravanEvery; }
  }
  // dépenses : entretien de tous les soldats (bien plus cher en campagne), recrutement tant que la réserve n'est pas pleine
  for (const a of world.armies.values()) { const r = out.get(a.owner); if (r && !a.dead) r.upkeep += a.count * E.upkeep * E.armyUpkeepMult; }
  const infos = reserveInfos(world);
  for (const p of world.players.values()) {
    const r = out.get(p.id)!;
    r.upkeep += p.reserve * E.upkeep;
    const ri = infos.get(p.id);
    if (ri && p.reserve < ri.cap) r.recruit = ri.production * E.recruitCost;
  }
  for (const r of out.values()) r.net = r.castle + r.fields + r.holdings + r.trade - r.upkeep - r.recruit;
  return out;
}

export function incomeOf(world: World, pid: PlayerId): IncomeBreakdown {
  return incomeBreakdowns(world).get(pid) ?? zero();
}

/**
 * Revenus et puissances mémorisés pour le tick courant : les vues des joueurs (une par bot qui réfléchit) en ont
 * besoin à chaque fois, alors qu'ils ne changent qu'une fois par tick.
 */
const tickCache = new WeakMap<World, { tick: number; incomes?: Map<PlayerId, IncomeBreakdown>; powers?: Map<PlayerId, number> }>();

function cacheOf(world: World) {
  let c = tickCache.get(world);
  if (!c || c.tick !== world.tick) { c = { tick: world.tick }; tickCache.set(world, c); }
  return c;
}

export function cachedIncomes(world: World): Map<PlayerId, IncomeBreakdown> {
  const c = cacheOf(world);
  return (c.incomes ??= incomeBreakdowns(world));
}

export function cachedPowers(world: World): Map<PlayerId, number> {
  const c = cacheOf(world);
  return (c.powers ??= powers(world, cachedIncomes(world)));
}

/** Verse de l'or gagné par un joueur en vie (charrettes, revenus continus). */
export function earn(world: World, pid: PlayerId, amount: number) {
  const p = world.players.get(pid);
  if (!p || !p.alive || amount <= 0) return;
  addGold(world, pid, amount);
}

export function stepEconomy(world: World, dt: number) {
  const E = CONFIG.economy;
  const caps = treasuryCaps(world);
  for (const p of world.players.values()) p.goldCap = caps.get(p.id) ?? E.treasuryPerCastle[0];
  const incomes = incomeBreakdowns(world);
  tickCache.set(world, { tick: world.tick, incomes });
  for (const [id, r] of incomes) {
    const p = world.players.get(id)!;
    if (!p.alive) continue;
    // revenus continus : château, villes prises, pêcheries (les champs paient à l'arrivée des convois)
    earn(world, id, (r.castle + r.holdings) * dt);
    // entretien : payé tant qu'il reste de l'or ; trésor vide, une part de la réserve déserte
    const due = r.upkeep * dt;
    if (due <= 0) continue;
    const paid = Math.min(due, Math.max(0, p.gold));
    p.gold -= paid;
    p.stats.goldUpkeep += paid;
    if (paid < due - 1e-9 && p.reserve > 0) {
      const lost = p.reserve * E.desertPerSecond * dt;
      p.reserve -= lost;
      p.stats.soldiersDeserted += lost;
    }
  }
}

/** Puissance estimée de chaque joueur : soldats (réserve et armées) + revenu + niveaux des châteaux. */
export function powers(world: World, incomes = incomeBreakdowns(world)): Map<PlayerId, number> {
  const P = CONFIG.power, out = new Map<PlayerId, number>();
  const soldiers = new Map<PlayerId, number>();
  const levels = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) if (isCastle(b)) levels.set(b.owner, (levels.get(b.owner) ?? 0) + b.level);
  for (const a of world.armies.values()) if (!a.dead) soldiers.set(a.owner, (soldiers.get(a.owner) ?? 0) + a.count);
  for (const p of world.players.values()) soldiers.set(p.id, (soldiers.get(p.id) ?? 0) + p.reserve);
  for (const p of world.players.values()) {
    if (!p.alive) { out.set(p.id, 0); continue; }
    const inc = incomes.get(p.id);
    out.set(p.id, (soldiers.get(p.id) ?? 0) * P.perSoldier + (inc ? inc.castle + inc.fields + inc.holdings + inc.trade : 0) * P.perIncome + (levels.get(p.id) ?? 0) * P.perCastleLevel);
  }
  return out;
}

