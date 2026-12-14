// Trêve du début, défense des garnisons neutres, victoire au score.
import { CONFIG } from '../config';
import type { VictoryKind } from '../messages';
import { NEUTRAL, type PlayerId } from '../types';
import { garrisonDefense } from './buildings';
import { defenseMult } from './combat';
import { campOf, type Building, type World } from './state';
import { cachedPowers } from './economy';

/** Secondes de jeu depuis la fin du placement. */
export const playSeconds = (world: World) => Math.max(0, (world.tick - world.placementEnds) / CONFIG.tickRate);

/** Secondes de trêve restantes (châteaux des joueurs inattaquables), 0 une fois finie. */
export function truceLeft(world: World): number {
  if (world.phase === 'over') return 0;
  return Math.max(0, Math.ceil((world.truceEnds - Math.max(world.tick, world.placementEnds)) / CONFIG.tickRate));
}

/** Secondes restantes de la trêve des châteaux (`lieux.castleTruce`), 0 une fois finie. */
export function castleTruceLeft(world: World): number {
  if (world.phase === 'over') return 0;
  return Math.max(0, Math.ceil((world.castleTruceEnds - Math.max(world.tick, world.placementEnds)) / CONFIG.tickRate));
}

/** Ce lieu est-il un château protégé par la trêve des châteaux ? */
export const castleShielded = (world: World, b: Building) => b.kind === 'castle' && b.owner !== NEUTRAL && castleTruceLeft(world) > 0;

/** Ce bâtiment est-il protégé par la trêve ? */
export const truceProtects = (world: World, b: Building) => b.kind === 'castle' && b.owner !== NEUTRAL && truceLeft(world) > 0;

/** Multiplicateur défensif d'une garnison neutre. */
export function garrisonMult(world: World, b: Building): number {
  return defenseMult(world, b.owner, b.x, b.y, garrisonDefense(b));
}

// ---------------------------------------------------------------- score

/** Puissance d'un camp (joueur seul ou alliance) : somme des puissances de ses membres (la même que le classement). */
export function kingdomPowers(world: World): Map<PlayerId, number> {
  const out = new Map<PlayerId, number>();
  for (const [pid, v] of cachedPowers(world)) {
    const p = world.players.get(pid);
    if (!p?.alive) continue;
    const k = campOf(world, pid);
    out.set(k, (out.get(k) ?? 0) + v);
  }
  return out;
}

export function checkScoreVictory(world: World) {
  if (world.phase !== 'play' || playSeconds(world) < CONFIG.score.at * 60) return;
  const best = [...kingdomPowers(world).entries()].sort((a, b) => b[1] - a[1])[0];
  if (best) endWith(world, best[0], 'score');
}

/** Fin de partie : le camp `k` (un joueur et ses alliés de pacte) l'emporte. */
export function endWith(world: World, k: PlayerId, how: VictoryKind) {
  const alive = [...world.players.values()].filter((p) => p.alive);
  world.phase = 'over';
  world.victory = how;
  world.winners = alive.filter((p) => campOf(world, p.id) === k).map((p) => p.id);
  for (const p of alive) if (world.winners.includes(p.id)) p.rank = 1;
  rankSurvivors(world);
  world.events.push({ e: 'victory', players: world.winners, how });
}

/** Rangs finaux des survivants qui n'ont pas gagné : par puissance de leur camp (une alliance partage son rang). */
export function rankSurvivors(world: World) {
  const kp = kingdomPowers(world);
  const losers = [...world.players.values()].filter((p) => p.alive && !world.winners.includes(p.id));
  const kingdoms = [...new Set(losers.map((p) => campOf(world, p.id)))].sort((a, b) => (kp.get(b) ?? 0) - (kp.get(a) ?? 0));
  let next = world.winners.length + 1;
  for (const k of kingdoms) {
    const members = losers.filter((p) => campOf(world, p.id) === k);
    for (const p of members) p.rank = next;
    next += members.length;
  }
}
