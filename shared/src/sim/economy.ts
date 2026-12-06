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

export function stepEconomy(world: World, dt: number) {
  const incomes = incomeBreakdowns(world);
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
