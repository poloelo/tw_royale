// Mécaniques qui garantissent une fin de partie : engins de siège, pression de fin de partie,
// Couronne (tenir le centre) et victoire au score.
import { CONFIG } from '../config';
import { NEUTRAL } from '../types';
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

/** Multiplicateur défensif d'une garnison, diminué par la pression de fin de partie et les engins du siégeant. */
export function garrisonMult(world: World, b: Building, attacker?: Army): number {
  const m = defenseMult(world, b.owner, b.x, b.y, garrisonDefense(b));
  const keep = (1 - CONFIG.endgame.defenseLoss * endgameK(world)) * (1 - (attacker ? assaultK(world, attacker) : 0));
  return (1 + (m - 1) * keep) * earlyCastleBonus(world, b);
}

/** Anti-rush : le château de niveau 1 se défend mieux en tout début de partie. */
export function earlyCastleBonus(world: World, b: Building): number {
  const c = CONFIG.castle;
  return b.kind === 'castle' && b.owner !== NEUTRAL && b.level === 0 && playSeconds(world) < c.earlyUntil * 60 ? c.earlyBonus : 1;
}

/** Multiplicateur des dégâts infligés aux PV d'un bâtiment assiégé. */
export function siegeDamageMult(world: World, a: Army): number {
  return (1 + CONFIG.siege.assaultHpBonus * assaultK(world, a)) * (1 + CONFIG.endgame.hpPressure * endgameK(world));
}

/** Multiplicateur de production de soldats. */
export const productionMult = (world: World) => 1 + CONFIG.endgame.productionBoost * endgameK(world);

// ---------------------------------------------------------------- Couronne

/** Soldats présents au centre par royaume, du plus fort au plus faible. */
export function centerForces(world: World): [PlayerId, number][] {
  const mid = world.terrain.size / 2, by = new Map<PlayerId, number>();
  for (const a of world.armies.values()) {
    if (a.dead || Math.hypot(a.x - mid, a.y - mid) > CONFIG.crown.radius) continue;
    const k = kingdomOf(world, a.owner);
    by.set(k, (by.get(k) ?? 0) + a.count);
  }
  return [...by.entries()].sort((x, y) => y[1] - x[1]);
}

/** Royaume qui domine le centre en ce moment (null si personne, ou si un rival est trop proche). */
export function centerHolder(world: World): PlayerId | null {
  const c = CONFIG.crown, ranked = centerForces(world);
  if (ranked.length === 0) return null;
  const [k, n] = ranked[0];
  return n >= c.minSoldiers && n >= (ranked[1]?.[1] ?? 0) * c.dominance ? k : null;
}

/**
 * Tenue du centre. Le compteur avance tant que le tenant domine, se fige quand le centre est disputé
 * sans vainqueur net, et repart de zéro (interruption) si un autre royaume prend le dessus ou si le
 * tenant n'a plus assez de soldats sur place.
 */
export function stepCrown(world: World) {
  if (world.phase !== 'play') return;
  if (!CONFIG.crown.enabled || playSeconds(world) < CONFIG.crown.from * 60) { world.crown = null; return; }
  const every = 5;
  if (world.tick % every !== 0) return;
  const c = CONFIG.crown, dt = every / CONFIG.tickRate;
  const forces = centerForces(world), dominant = centerHolder(world);
  const cur = world.crown;
  if (cur && (forces.find(([k]) => k === cur.holder)?.[1] ?? 0) < c.minSoldiers) {
    world.crown = null;
    world.events.push({ e: 'crown', kingdom: null });
  }
  if (dominant && world.crown?.holder !== dominant) {
    world.crown = { holder: dominant, held: 0, contested: false };
    world.events.push({ e: 'crown', kingdom: dominant });
    return;
  }
  if (!world.crown) return;
  world.crown.contested = dominant === null;
  if (!world.crown.contested) world.crown.held += dt;
  if (world.crown.held >= c.hold) endWith(world, world.crown.holder, 'crown');
}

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
