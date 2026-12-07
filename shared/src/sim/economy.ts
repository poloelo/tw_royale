// Or (production, entretien, tribut des vassaux) et production de soldats.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { fieldGrown, fieldIncome, fieldSupplied, fisheryIncome, holdingIncome, production } from './buildings';
import { guardOf, reserveCap } from './levy';
import { setCount } from './armies';
import type { Army, Building, World } from './state';

export interface IncomeBreakdown {
  castle: number;
  /** Champs : grain produit (estimation ; l'or n'arrive qu'avec les charrettes). */
  fields: number;
  /** Sites neutres conquis (hameaux, mine, ville). */
  holdings: number;
  tributeIn: number;
  tributeOut: number;
  /** Commerce : revenu moyen des routes entre marchés (versé à l'arrivée des convois, pas en continu). */
  trade: number;
  upkeep: number;
  net: number;
  soldiers: number;
}

const zero = (): IncomeBreakdown => ({ castle: 0, fields: 0, holdings: 0, tributeIn: 0, tributeOut: 0, trade: 0, upkeep: 0, net: 0, soldiers: 0 });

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
      if (fieldSupplied(world, b)) { r.fields += fieldIncome(b, world.tick); r.holdings += fisheryIncome(b, world.tick); }
    } else r.holdings += holdingIncome(b);
    r.soldiers += Math.floor(b.garrison);
  }
  for (const [id, r] of out) r.soldiers += Math.floor(world.players.get(id)?.reserve ?? 0); // la réserve est payée aussi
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
  for (const route of world.routes.values()) {
    const oa = world.buildings.get(route.a)?.owner, ob = world.buildings.get(route.b)?.owner;
    for (const o of new Set([oa, ob])) { const r = o !== undefined ? out.get(o) : undefined; if (r) r.trade += route.gold / CONFIG.trade.caravanEvery; }
  }
  for (const r of out.values()) r.net = r.castle + r.fields + r.holdings + r.tributeIn - r.tributeOut + r.trade - r.upkeep;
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

/** Pâturages : bonus de production de soldats de la garnison la plus proche de chacun (château ou village du même joueur). */
export function pastureBonus(world: World): Map<number, number> {
  const out = new Map<number, number>();
  for (const f of world.buildings.values()) {
    if (f.kind !== 'field' || f.resource !== 'pasture' || !fieldGrown(f, world.tick) || !fieldSupplied(world, f)) continue;
    let best: Building | null = null, bestD = Infinity;
    for (const b of world.buildings.values()) {
      if (b.owner !== f.owner || (b.kind !== 'castle' && b.kind !== 'village')) continue;
      const d = Math.hypot(b.x - f.x, b.y - f.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    if (best) out.set(best.id, (out.get(best.id) ?? 0) + CONFIG.resources.pasture.production);
  }
  return out;
}

export function stepEconomy(world: World, dt: number) {
  const incomes = incomeBreakdowns(world);
  tickCache.set(world, { tick: world.tick, incomes });
  // revenus continus : château, sites, pêcheries (les champs paient à l'arrivée des charrettes)
  for (const [id, r] of incomes) {
    const p = world.players.get(id)!;
    if (!p.alive) continue;
    earn(world, id, (r.castle + r.holdings) * dt);
    p.gold = Math.max(0, p.gold - r.upkeep * dt);
  }
  const pasture = pastureBonus(world);
  const caps = new Map<string, number>();
  // une garnison engagée dans une bataille ne lève plus de soldats
  const fighting = new Set<number>();
  for (const bt of world.battles.values()) for (const sd of bt.sides) if (sd.garrison !== null) fighting.add(sd.garrison);
  for (const b of world.buildings.values()) {
    const p = world.players.get(b.owner);
    const rate = production(b) * (1 + (pasture.get(b.id) ?? 0));
    // à court d'or (entretien impayé), la production de soldats s'arrête ; elle remplit la garde fixe du lieu,
    // puis la réserve du royaume (plafonnée)
    if (!p || !p.alive || rate <= 0 || p.gold <= 0 || fighting.has(b.id)) continue;
    const toGuard = b.garrison < guardOf(b);
    if (!toGuard && p.reserve >= (caps.get(p.id) ?? (caps.set(p.id, reserveCap(world, p.id)), caps.get(p.id)!))) continue;
    b.prodAcc += rate * dt;
    const n = Math.floor(b.prodAcc);
    if (n > 0) {
      b.prodAcc -= n;
      if (toGuard) b.garrison += n; else p.reserve += n;
      p.stats.soldiersProduced += n;
    }
  }
}

/** Caisse vide et revenu net négatif : les soldats impayés désertent. */
export function deserting(world: World, pid: PlayerId, net: number): boolean {
  const p = world.players.get(pid);
  return !!p && p.alive && p.gold <= 0 && net < 0;
}

/**
 * Désertion : caisse vide, une part des soldats impayés (déficit / entretien par soldat) s'en va chaque seconde,
 * pris dans le plus gros groupe (armée ou garnison) : les armées géantes fondent les premières.
 */
export function stepDesertion(world: World, dt: number) {
  const E = CONFIG.economy;
  for (const [id, r] of cachedIncomes(world)) {
    const p = world.players.get(id)!;
    if (!deserting(world, id, r.net)) { p.desertAcc = 0; continue; }
    p.desertAcc += (-r.net / E.upkeepPerSoldier) * E.desertion * dt;
    let n = Math.floor(p.desertAcc);
    if (n <= 0) continue;
    p.desertAcc -= n;
    // la réserve (hors carte) déserte d'abord
    const fromReserve = Math.min(n, Math.floor(p.reserve));
    p.reserve -= fromReserve; n -= fromReserve; world.stats.deserted += fromReserve;
    while (n > 0) {
      let bestA: Army | null = null, bestB: Building | null = null, best = 0;
      for (const a of world.armies.values()) if (a.owner === id && !a.dead && a.mercUntil === null && a.count > best) { best = a.count; bestA = a; bestB = null; }
      for (const b of world.buildings.values()) if (b.owner === id && Math.floor(b.garrison) > best) { best = Math.floor(b.garrison); bestB = b; bestA = null; }
      if (best <= 0) break;
      const k = Math.min(n, Math.max(1, Math.ceil(best * 0.01)));
      if (bestA) setCount(bestA, bestA.count - k);
      else if (bestB) bestB.garrison -= k;
      world.stats.deserted += k;
      n -= k;
    }
  }
}

/** Puissance estimée de chaque joueur : soldats + revenu + vassaux + niveau du château. */
export function powers(world: World, incomes = incomeBreakdowns(world)): Map<PlayerId, number> {
  const P = CONFIG.power, out = new Map<PlayerId, number>();
  const soldiers = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) soldiers.set(b.owner, (soldiers.get(b.owner) ?? 0) + b.garrison);
  for (const a of world.armies.values()) if (!a.dead && a.mercUntil === null) soldiers.set(a.owner, (soldiers.get(a.owner) ?? 0) + a.count);
  for (const p of world.players.values()) soldiers.set(p.id, (soldiers.get(p.id) ?? 0) + p.reserve);
  for (const p of world.players.values()) {
    if (!p.alive) { out.set(p.id, 0); continue; }
    const vassals = [...world.players.values()].filter((o) => o.alive && o.overlord === p.id).length;
    const castle = p.castleId !== null ? world.buildings.get(p.castleId) : undefined;
    const inc = incomes.get(p.id);
    out.set(p.id, (soldiers.get(p.id) ?? 0) * P.perSoldier + Math.max(0, inc?.net ?? 0) * P.perIncome + vassals * P.perVassal + (castle?.kind === 'castle' ? castle.level * P.perCastleLevel : 0));
  }
  return out;
}

