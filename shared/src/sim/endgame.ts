// Mécaniques qui garantissent une fin de partie : engins de siège, hausse de production en fin de partie,
// victoire au score.
import { CONFIG } from '../config';
import type { VictoryKind } from '../messages';
import type { PlayerId } from '../types';
import { garrisonDefense } from './buildings';
import { defenseMult } from './combat';
import { kingdomOf, type Army, type Building, type World } from './state';

/** Secondes de jeu depuis la fin du placement. */
export const playSeconds = (world: World) => Math.max(0, (world.tick - world.placementEnds) / CONFIG.tickRate);

/** Pression de fin de partie, de 0 (avant `from`) à 1 (à partir de `full`). */
export function endgameK(world: World): number {
  const e = CONFIG.endgame, m = playSeconds(world) / 60;
  return Math.min(1, Math.max(0, (m - e.from) / (e.full - e.from)));
}

/** Effet des engins de siège d'une armée, de 0 à 1 selon la durée du siège. */
export function assaultK(world: World, a: Army): number {
  if (a.sieging === null || a.siegeSince === null) return 0;
  const s = CONFIG.siege, t = (world.tick - a.siegeSince) / CONFIG.tickRate;
  return Math.min(1, Math.max(0, (t - s.assaultDelay) / s.assaultRamp));
}

/** Multiplicateur défensif d'une garnison, diminué par les engins du siégeant (jauge visible). */
export function garrisonMult(world: World, b: Building, attacker?: Army): number {
  const m = defenseMult(world, b.owner, b.x, b.y, garrisonDefense(b));
  return 1 + (m - 1) * (1 - (attacker ? assaultK(world, attacker) : 0));
}

/** Multiplicateur des dégâts infligés aux PV d'un bâtiment assiégé. */
export function siegeDamageMult(world: World, a: Army): number {
  return 1 + CONFIG.siege.assaultHpBonus * assaultK(world, a);
}

/** Multiplicateur de production de soldats. */
export const productionMult = (world: World) => 1 + CONFIG.endgame.productionBoost * endgameK(world);

// ---------------------------------------------------------------- score

/** Puissance d'un royaume : soldats, or, bâtiments et vassaux de tous ses membres. */
export function kingdomScores(world: World): Map<PlayerId, number> {
  const s = CONFIG.score, out = new Map<PlayerId, number>();
  const add = (pid: PlayerId, v: number) => {
    const p = world.players.get(pid);
    if (!p?.alive) return;
    const k = kingdomOf(world, pid);
    out.set(k, (out.get(k) ?? 0) + v);
  };
  for (const p of world.players.values()) {
    if (!p.alive) continue;
    add(p.id, p.gold * s.gold);
    if (p.overlord) add(p.id, s.vassal);
  }
  for (const b of world.buildings.values()) {
    let v = Math.floor(b.garrison) * s.soldier;
    if (b.kind === 'castle') v += s.castleByLevel[b.level];
    else if (b.kind === 'village') v += s.village;
    else if (b.kind === 'field') v += s.field;
    else if (b.kind === 'hamlet' || b.kind === 'mine' || b.kind === 'city') v += s.holding;
    add(b.owner, v);
  }
  for (const a of world.armies.values()) if (!a.dead) add(a.owner, a.count * s.soldier);
  return out;
}

export function checkScoreVictory(world: World) {
  if (world.phase !== 'play' || playSeconds(world) < CONFIG.score.at * 60) return;
  const best = [...kingdomScores(world).entries()].sort((a, b) => b[1] - a[1])[0];
  if (best) endWith(world, best[0], 'score');
}

/** Fin de partie : le royaume `k` (seigneur et vassaux) l'emporte. */
export function endWith(world: World, k: PlayerId, how: VictoryKind) {
  const alive = [...world.players.values()].filter((p) => p.alive);
  world.phase = 'over';
  world.victory = how;
  world.winners = alive.filter((p) => kingdomOf(world, p.id) === k).map((p) => p.id);
  for (const p of alive) if (world.winners.includes(p.id)) p.rank = 1;
  world.events.push({ e: 'victory', players: world.winners, how });
}
