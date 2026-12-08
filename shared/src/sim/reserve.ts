// Réserve unique du royaume (hors carte) : les châteaux produisent une petite base, chaque village en ajoute (rendements
// décroissants, et moins s'il est loin de ses châteaux) et relève le plafond. Au-dessus du plafond, le surplus est gardé mais la production s'arrête.
// Les armées partent seulement des châteaux : X % de la réserve, d'un coup (la sortie en file n'est qu'un effet visuel).
import { castleCost, CONFIG } from '../config';
import type { TargetRef } from '../messages';
import type { PlayerId } from '../types';
import { orderArmy, spawnArmy } from './armies';
import { consolidation, isCastle, SENDING_BLOCKED_MSG, sendingBlocked } from './buildings';
import type { Building, World } from './state';

/** Châteaux achevés d'un joueur (sans les chantiers). */
export function castlesOf(world: World, pid: PlayerId): Building[] {
  const out: Building[] = [];
  for (const b of world.buildings.values()) if (b.owner === pid && isCastle(b)) out.push(b);
  return out;
}

/** Châteaux et chantiers d'un joueur (prix du suivant). */
export function castlesAndWorksites(world: World, pid: PlayerId): number {
  let n = 0;
  for (const b of world.buildings.values()) if (b.owner === pid && b.kind === 'castle') n++;
  return n;
}


/** Somme des rendements décroissants des `n` premiers villages : 1 + d + d² + … */
export function villageFactor(n: number): number {
  const d = CONFIG.villages.decay;
  let s = 0;
  for (let k = 0; k < n; k++) s += Math.pow(d, k);
  return s;
}

/** Part de la production pleine d'un village à distance `d` du château le plus proche de son propriétaire. */
export function distanceFactor(d: number): number {
  const D = CONFIG.villages.distance;
  if (d <= D.full) return 1;
  if (d >= D.far) return D.min;
  return 1 - ((1 - D.min) * (d - D.full)) / (D.far - D.full);
}

/** Part de la production pleine d'un village (distance à un château de son propriétaire ; aucun château : le minimum). */
export function villageDistanceFactor(world: World, v: Building, castles: Building[] = castlesOf(world, v.owner)): number {
  let d = Infinity;
  for (const c of castles) d = Math.min(d, Math.hypot(c.x - v.x, c.y - v.y));
  return distanceFactor(d);
}

export interface ReserveInfo { castles: number; villages: number; productive: number; production: number; cap: number }

const emptyInfo = (): ReserveInfo => ({ castles: 0, villages: 0, productive: 0, production: 0, cap: 0 });

/** Pour chaque joueur : châteaux, villages (et ceux qui produisent), production (soldats/s), plafond. Rendements
 *  décroissants : les villages les plus productifs (les plus proches d'un château) comptent en premier. */
export function reserveInfos(world: World): Map<PlayerId, ReserveInfo> {
  const R = CONFIG.reserve, V = CONFIG.villages;
  const out = new Map<PlayerId, ReserveInfo & { base: number; factors: number[] }>();
  const castles = new Map<PlayerId, Building[]>();
  const villages: Building[] = [];
  const info = (pid: PlayerId) => {
    let r = out.get(pid);
    if (!r) { r = { ...emptyInfo(), base: 0, factors: [] }; out.set(pid, r); }
    return r;
  };
  for (const b of world.buildings.values()) {
    if (isCastle(b)) {
      const r = info(b.owner);
      r.castles++; r.base += (R.castleProduction[b.level] ?? R.castleProduction[0]) * consolidation(b, world.tick); r.cap += R.castleCap[b.level] ?? R.castleCap[0];
      let l = castles.get(b.owner);
      if (!l) castles.set(b.owner, (l = []));
      l.push(b);
    } else if (b.kind === 'village') villages.push(b);
  }
  for (const v of villages) {
    const r = info(v.owner);
    r.villages++;
    r.productive++;
    r.factors.push(villageDistanceFactor(world, v, castles.get(v.owner) ?? []) * consolidation(v, world.tick));
  }
  for (const r of out.values()) {
    r.factors.sort((a, b) => b - a);
    let vp = 0;
    for (let k = 0; k < r.factors.length; k++) vp += r.factors[k] * Math.pow(V.decay, k);
    r.production = r.castles > 0 ? r.base + V.production * vp : 0;
    r.cap = Math.round(r.cap + V.cap * villageFactor(r.villages));
  }
  return out;
}

export const reserveInfo = (world: World, pid: PlayerId): ReserveInfo => reserveInfos(world).get(pid) ?? emptyInfo();

export const reserveCap = (world: World, pid: PlayerId) => reserveInfo(world, pid).cap;

/** Armées en campagne d'un joueur (les renforts en route vers une de ses armées ne comptent pas). */
export function campaignCount(world: World, pid: PlayerId): number {
  let n = 0;
  for (const a of world.armies.values()) if (a.owner === pid && !a.dead && !a.reinforce) n++;
  return n;
}

/** Armées en campagne permises : `army.perCastle` par château achevé, entre 1 et `army.maxCampaign`. */
export function armyLimit(world: World, pid: PlayerId): number {
  const A = CONFIG.army;
  return Math.max(1, Math.min(A.maxCampaign, Math.round(castlesOf(world, pid).length * A.perCastle)));
}

export const armyLimitMessage = (n: number) => `${n}/${n} armées en campagne : rappelez-en une, ou envoyez des renforts sur une de vos armées`;

/** Prix du prochain château de ce joueur. */
export const nextCastleCost = (world: World, pid: PlayerId) => castleCost(castlesAndWorksites(world, pid));

/** Envoie une armée de `count` soldats (pris dans la réserve) depuis l'un de ses châteaux vers (x, y). */
export function sendArmy(world: World, pid: PlayerId, b: Building | undefined, count: number, x: number, y: number, target?: TargetRef): string | null {
  const p = world.players.get(pid);
  if (!p || !b || b.owner !== pid) return 'Lieu introuvable';
  if (b.kind !== 'castle') return 'Les armées partent de vos châteaux';
  if (!isCastle(b)) return 'Château en chantier';
  if (sendingBlocked(b)) return SENDING_BLOCKED_MSG;
  // vers une de ses armées : un renfort, hors limite, qui la rejoint
  const ally = target?.t === 'army' ? world.armies.get(target.id) : undefined;
  const reinforce = !!ally && !ally.dead && ally.owner === pid;
  const limit = armyLimit(world, pid);
  if (!reinforce && campaignCount(world, pid) >= limit) return armyLimitMessage(limit);
  const n = Math.min(Math.floor(count), Math.floor(p.reserve));
  if (!(n >= 1)) return 'Réserve vide';
  const dx = x - b.x, dy = y - b.y, d = Math.hypot(dx, dy) || 1;
  const off = Math.min(b.r + 6, d);
  const a = spawnArmy(world, pid, n, b.x + (dx / d) * off, b.y + (dy / d) * off);
  a.reinforce = reinforce;
  const err = orderArmy(world, a, x, y, target);
  if (err) { a.dead = true; world.armies.delete(a.id); return err; }
  p.reserve -= n;
  world.events.push({ e: 'levied', owner: pid, x: Math.round(b.x), y: Math.round(b.y), army: a.id, count: n });
  return null;
}

/** Production de la réserve (jusqu'au plafond ; un surplus au-dessus est gardé, sans production). Chaque soldat recruté
 *  coûte `economy.recruitCost` or : sans or, la production s'arrête. */
export function stepReserve(world: World, dt: number) {
  const infos = reserveInfos(world);
  const cost = CONFIG.economy.recruitCost;
  for (const p of world.players.values()) {
    const r = infos.get(p.id);
    if (!p.alive || !r) continue;
    if (p.reserve >= r.cap || r.production <= 0) continue;
    let n = Math.min(r.cap - p.reserve, r.production * dt);
    if (cost > 0) n = Math.min(n, Math.max(0, p.gold) / cost);
    if (n <= 0) continue;
    const before = Math.floor(p.reserve);
    p.reserve += n;
    p.gold -= n * cost;
    p.stats.goldRecruit += n * cost;
    p.stats.soldiersProduced += Math.floor(p.reserve) - before;
  }
}
