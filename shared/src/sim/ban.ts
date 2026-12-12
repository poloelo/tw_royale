// Ban (jouabilité, point 2b, `lieux.ban`) : une seconde source d'hommes, qui ne sert qu'à attaquer.
// - Toutes les `every` s (le premier à la fin de la trêve), un château libre (à soi, hors bataille, pas encerclé) lève
//   une colonne de `men` hommes qui ne sortent d'aucune garnison.
// - Elle ne vise qu'un lieu neutre ou ennemi : pas de renfort, pas d'interception, pas de fusion.
// - Elle se disperse `afterArrival` s après son arrivée devant le lieu, ou `lifeMax` s après son départ, ou si elle
//   n'a plus de cible ; si elle prend le lieu, ses survivants y restent en garnison.
// - Elle est vue de tous, à travers le brouillard, et son départ est annoncé.
import { CONFIG } from '../config';
import type { TargetRef } from '../messages';
import type { EntityId, PlayerId } from '../types';
import { spawnArmy } from './armies';
import { levyTarget } from './columns';
import { dissolveBan, isLieu, lieuBattle } from './lieux';
import type { World } from './state';

const B = () => CONFIG.lieux.ban;
const ticks = (s: number) => Math.round(s * CONFIG.tickRate);

/** Secondes avant le prochain ban du royaume (0 : prêt). */
export function banLeft(world: World, pid: PlayerId): number {
  const p = world.players.get(pid);
  if (!p) return 0;
  return Math.max(0, Math.ceil(((p.banAt ?? world.truceEnds) - world.tick) / CONFIG.tickRate));
}

/** Pourquoi ce château ne peut pas lever le ban (null : il peut). */
export function banFromError(world: World, pid: PlayerId, from: EntityId): string | null {
  const c = world.buildings.get(from);
  if (!c || c.owner !== pid || c.kind !== 'castle') return 'Le ban part d’un de vos châteaux';
  if (lieuBattle(world, c.id)) return 'Château en bataille : le ban ne peut pas partir';
  if (c.encircled) return 'Château encerclé : le ban ne peut pas partir';
  return null;
}

/** Lève le ban : une colonne de `ban.men` hommes part du château `from` vers le lieu `target`. */
export function callBan(world: World, pid: PlayerId, from: EntityId, target: TargetRef): string | null {
  if (!B().enabled) return 'Pas de ban dans cette partie';
  const left = banLeft(world, pid);
  if (left > 0) return `Ban prêt dans ${left} s`;
  if (target?.t !== 'building') return 'Le ban ne vise qu’un lieu';
  const L = world.buildings.get(target.id);
  if (!L || !isLieu(L)) return 'Cible inconnue';
  if (L.owner === pid) return 'Le ban ne renforce pas : visez un lieu neutre ou ennemi';
  const err = banFromError(world, pid, from);
  if (err) return err;
  const dest = levyTarget(world, pid, target);
  if (typeof dest === 'string') return dest;
  const c = world.buildings.get(from)!;
  const path = world.nav.findPath(c, dest);
  if (!path) return 'Cible inaccessible';
  const a = spawnArmy(world, pid, B().men, c.x, c.y);
  a.source = c.id;
  a.path = path.slice(1);
  a.target = { ...dest.to };
  a.ban = { until: world.tick + ticks(B().lifeMax) };
  world.players.get(pid)!.banAt = world.tick + ticks(B().every);
  world.stats.bans++;
  world.events.push({ e: 'banOut', army: a.id, owner: pid, x: Math.round(c.x), y: Math.round(c.y), target: L.id, kind: L.kind, tx: Math.round(L.x), ty: Math.round(L.y), targetOwner: L.owner });
  return null;
}

/** Le ban se disperse à son heure, même en pleine bataille. */
export function stepBans(world: World) {
  for (const a of world.armies.values()) if (a.ban && !a.dead && world.tick >= a.ban.until) dissolveBan(world, a);
}

/** Secondes avant que la colonne du ban se disperse. */
export const banLeftOf = (world: World, until: number) => Math.max(0, Math.ceil((until - world.tick) / CONFIG.tickRate));
