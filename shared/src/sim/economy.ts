// Or : château, sites conquis, pêcheries, tribut des vassaux, commerce. Pas d'entretien des soldats (la réserve a un
// plafond). La production de soldats est dans reserve.ts.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { fieldIncome, fieldSupplied, fisheryIncome, holdingIncome } from './buildings';
import type { World } from './state';

export interface IncomeBreakdown {
  castle: number;
  /** Champs : grain produit (estimation ; l'or n'arrive qu'avec les convois). */
  fields: number;
  /** Sites neutres conquis, pêcheries. */
  holdings: number;
  tributeIn: number;
  tributeOut: number;
  /** Commerce : revenu moyen des caravanes (versé à l'arrivée, pas en continu). */
  trade: number;
  net: number;
}

const zero = (): IncomeBreakdown => ({ castle: 0, fields: 0, holdings: 0, tributeIn: 0, tributeOut: 0, trade: 0, net: 0 });

export function addGold(world: World, pid: PlayerId, amount: number) {
  const p = world.players.get(pid);
  if (!p) return;
  p.gold += amount;
  if (amount > 0) p.stats.goldEarned += amount;
}

/** Revenus et dépenses par seconde de tous les joueurs. */
export function incomeBreakdowns(world: World): Map<PlayerId, IncomeBreakdown> {
  const out = new Map<PlayerId, IncomeBreakdown>();
  for (const id of world.players.keys()) out.set(id, zero());
  for (const b of world.buildings.values()) {
    const r = out.get(b.owner);
    if (!r) continue;
    if (b.kind === 'castle') r.castle += CONFIG.economy.castleIncome[b.level];
    else if (b.kind === 'field') {
      if (b.raidedBy === null && fieldSupplied(world, b)) { r.fields += fieldIncome(b, world.tick); r.holdings += fisheryIncome(b, world.tick); }
    } else r.holdings += holdingIncome(b, world.tick);
  }
  for (const [id, r] of out) {
    const lord = world.players.get(id)?.overlord;
    if (lord && out.has(lord)) {
      r.tributeOut = (r.castle + r.fields + r.holdings) * CONFIG.conquest.tribute;
      out.get(lord)!.tributeIn += r.tributeOut;
    }
  }
  for (const route of world.routes.values()) {
    const oa = world.buildings.get(route.a)?.owner, ob = world.buildings.get(route.b)?.owner;
    for (const o of new Set([oa, ob])) { const r = o !== undefined ? out.get(o) : undefined; if (r) r.trade += route.gold / CONFIG.trade.caravanEvery; }
  }
  for (const r of out.values()) r.net = r.castle + r.fields + r.holdings + r.tributeIn - r.tributeOut + r.trade;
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

/** Verse de l'or gagné par un joueur, tribut à son seigneur déduit (charrettes, revenus continus). */
export function earn(world: World, pid: PlayerId, amount: number) {
  const p = world.players.get(pid);
  if (!p || !p.alive || amount <= 0) return;
  const lord = p.overlord !== null ? world.players.get(p.overlord) : undefined;
  const tribute = lord?.alive ? amount * CONFIG.conquest.tribute : 0;
  if (lord && tribute > 0) addGold(world, lord.id, tribute);
  addGold(world, pid, amount - tribute);
}

export function stepEconomy(world: World, dt: number) {
  const incomes = incomeBreakdowns(world);
  tickCache.set(world, { tick: world.tick, incomes });
  // revenus continus : château, sites, pêcheries (les champs paient à l'arrivée des convois)
  for (const [id, r] of incomes) {
    if (!world.players.get(id)!.alive) continue;
    earn(world, id, (r.castle + r.holdings) * dt);
  }
}

/** Puissance estimée de chaque joueur : soldats (réserve et armées) + revenu + vassaux + niveaux des châteaux. */
export function powers(world: World, incomes = incomeBreakdowns(world)): Map<PlayerId, number> {
  const P = CONFIG.power, out = new Map<PlayerId, number>();
  const soldiers = new Map<PlayerId, number>();
  const levels = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) if (b.kind === 'castle') levels.set(b.owner, (levels.get(b.owner) ?? 0) + b.level);
  for (const a of world.armies.values()) if (!a.dead && a.mercUntil === null) soldiers.set(a.owner, (soldiers.get(a.owner) ?? 0) + a.count);
  for (const p of world.players.values()) soldiers.set(p.id, (soldiers.get(p.id) ?? 0) + p.reserve);
  for (const p of world.players.values()) {
    if (!p.alive) { out.set(p.id, 0); continue; }
    const vassals = [...world.players.values()].filter((o) => o.alive && o.overlord === p.id).length;
    const inc = incomes.get(p.id);
    out.set(p.id, (soldiers.get(p.id) ?? 0) * P.perSoldier + Math.max(0, inc?.net ?? 0) * P.perIncome + vassals * P.perVassal + (levels.get(p.id) ?? 0) * P.perCastleLevel);
  }
  return out;
}

