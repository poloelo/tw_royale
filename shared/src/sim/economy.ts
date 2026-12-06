// Or (production, entretien, tribut des vassaux) et production de soldats.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { fieldIncome, garrisonCap, holdingIncome, production, refreshFieldCompetition } from './buildings';
import { productionMult } from './endgame';
import type { World } from './state';

export interface IncomeBreakdown {
  castle: number;
  fields: number;
  /** Sites neutres conquis (hameaux, mine, ville). */
  holdings: number;
  tributeIn: number;
  tributeOut: number;
  upkeep: number;
  net: number;
  soldiers: number;
}

const zero = (): IncomeBreakdown => ({ castle: 0, fields: 0, holdings: 0, tributeIn: 0, tributeOut: 0, upkeep: 0, net: 0, soldiers: 0 });

export function addGold(world: World, pid: PlayerId, amount: number) {
  const p = world.players.get(pid);
  if (!p) return;
  p.gold += amount;
  if (amount > 0) p.stats.goldEarned += amount;
}

/** Revenus et dépenses par seconde de tous les joueurs. */
export function incomeBreakdowns(world: World): Map<PlayerId, IncomeBreakdown> {
  refreshFieldCompetition(world);
  const out = new Map<PlayerId, IncomeBreakdown>();
  for (const id of world.players.keys()) out.set(id, zero());
  for (const b of world.buildings.values()) {
    const r = out.get(b.owner);
    if (!r) continue;
    if (b.kind === 'castle') r.castle += CONFIG.economy.castleIncome[b.level];
    else if (b.kind === 'field') r.fields += fieldIncome(b, world.tick);
    else r.holdings += holdingIncome(b);
    r.soldiers += Math.floor(b.garrison);
  }
  for (const a of world.armies.values()) {
    const r = out.get(a.owner);
    if (r && !a.dead && a.mercUntil === null) r.soldiers += a.count; // mercenaires : payés d'avance
  }
  for (const [id, r] of out) {
    const lord = world.players.get(id)?.overlord;
    if (lord && out.has(lord)) {
      r.tributeOut = (r.castle + r.fields + r.holdings) * CONFIG.conquest.tribute;
      out.get(lord)!.tributeIn += r.tributeOut;
    }
    r.upkeep = r.soldiers * CONFIG.economy.upkeepPerSoldier;
  }
  // le tribut des vassaux allège l'entretien de l'armée du seigneur
  const vassals = new Map<PlayerId, number>();
  for (const p of world.players.values()) if (p.alive && p.overlord) vassals.set(p.overlord, (vassals.get(p.overlord) ?? 0) + 1);
  for (const [lord, n] of vassals) {
    const r = out.get(lord);
    if (r) r.upkeep *= 1 - Math.min(CONFIG.conquest.upkeepReliefMax, n * CONFIG.conquest.upkeepReliefPerVassal);
  }
  for (const r of out.values()) r.net = r.castle + r.fields + r.holdings + r.tributeIn - r.tributeOut - r.upkeep;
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

export function stepEconomy(world: World, dt: number) {
  const incomes = incomeBreakdowns(world);
  tickCache.set(world, { tick: world.tick, incomes });
  for (const [id, r] of incomes) {
    const p = world.players.get(id)!;
    if (!p.alive) continue;
    const gain = (r.castle + r.fields + r.holdings + r.tributeIn - r.tributeOut) * dt;
    p.stats.goldEarned += gain;
    p.gold = Math.max(0, p.gold + gain - r.upkeep * dt);
  }
  // or récent des champs (ce qu'un pillard peut voler)
  const decay = Math.exp(-dt / CONFIG.economy.raidWindow);
  const boost = productionMult(world);
  for (const b of world.buildings.values()) {
    if (b.kind === 'field') b.recent = b.recent * decay + fieldIncome(b, world.tick) * dt;
    const p = world.players.get(b.owner);
    const rate = production(b);
    // à court d'or (entretien impayé), la production de soldats s'arrête
    if (!p || !p.alive || rate <= 0 || p.gold <= 0 || b.garrison >= garrisonCap(b)) continue;
    b.prodAcc += rate * boost * dt;
    const n = Math.floor(b.prodAcc);
    if (n > 0) {
      b.prodAcc -= n;
      b.garrison += n;
      p.stats.soldiersProduced += n;
    }
  }
}

/** Puissance estimée de chaque joueur : soldats + revenu + vassaux + niveau du château. */
export function powers(world: World, incomes = incomeBreakdowns(world)): Map<PlayerId, number> {
  const P = CONFIG.power, out = new Map<PlayerId, number>();
  const soldiers = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) soldiers.set(b.owner, (soldiers.get(b.owner) ?? 0) + b.garrison);
  for (const a of world.armies.values()) if (!a.dead && a.mercUntil === null) soldiers.set(a.owner, (soldiers.get(a.owner) ?? 0) + a.count);
  for (const p of world.players.values()) {
    if (!p.alive) { out.set(p.id, 0); continue; }
    const vassals = [...world.players.values()].filter((o) => o.alive && o.overlord === p.id).length;
    const castle = p.castleId !== null ? world.buildings.get(p.castleId) : undefined;
    const inc = incomes.get(p.id);
    out.set(p.id, (soldiers.get(p.id) ?? 0) * P.perSoldier + Math.max(0, inc?.net ?? 0) * P.perIncome + vassals * P.perVassal + (castle?.kind === 'castle' ? castle.level * P.perCastleLevel : 0));
  }
  return out;
}

