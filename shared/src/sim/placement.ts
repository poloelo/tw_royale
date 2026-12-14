// Placement (jouabilité, point 1) : `lieux.placement.seconds` s avant la partie, carte entière visible, rien ne bouge.
// Chacun choisit un emplacement parmi ceux de N + `extraSpots` joueurs (chacun avec ses villages de départ) et peut
// changer d'avis. Le temps écoulé, qui n'a pas choisi reçoit le meilleur emplacement restant ; les châteaux sont posés,
// la trêve commence.
// Le placement se joue aux ticks négatifs : la partie commence au tick 0, comme sans placement (trêve, engins,
// mesures et accéléré gardent leurs repères).
import { CONFIG } from '../config';
import type { SpotView } from '../messages';
import { NEUTRAL, type PlayerId } from '../types';
import { fertilityAt, T, waterDistance, type Terrain } from '../world/terrain';
import { lieuSites, type LieuSite } from '../world/lieux';
import { startSpots, type Spot } from '../world/spots';
import { assignColors } from './colors';
import { addLieu, isLieu } from './lieux';
import type { World } from './state';

const P = () => CONFIG.lieux.placement;

/** Durée du placement en ticks (0 : pas de placement). */
export const spotPhaseTicks = () => Math.max(0, Math.round(P().seconds * CONFIG.tickRate));

/** Carte d'une partie avec placement : emplacements tirés pour N + `extraSpots` joueurs, lieux neutres (autant que
 *  pour N joueurs), et emplacements proposés : ceux qui ont tous leurs villages de départ (place assez large), s'il en
 *  reste au moins N. Les mêmes pour l'aperçu du menu et la partie. */
export function placementLayout(terrain: Terrain, players: number, seed: number): { spots: Spot[]; sites: LieuSite[]; offered: Spot[] } {
  const spots = startSpots(terrain, players + P().extraSpots, seed);
  const sites = lieuSites(terrain, spots, seed, players);
  const S = CONFIG.lieux.start;
  const offered = spots.filter((s) => sites.filter((b) => Math.hypot(b.x - s.x, b.y - s.y) <= S.distance[1] + 1).length >= S.villages);
  return { spots, sites, offered: offered.length >= players ? offered : spots };
}

/** Infos des emplacements, une fois les lieux neutres posés. */
export function startSpotsInfo(world: World, spots: Spot[]): SpotView[] {
  const t = world.terrain, near = P().near, reach = P().infoReach;
  return spots.map((s) => {
    const lieux = { village: 0, bourg: 0, ville: 0 };
    for (const b of world.buildings.values()) {
      if (!isLieu(b) || b.owner !== NEUTRAL || Math.hypot(b.x - s.x, b.y - s.y) > near) continue;
      if (b.kind === 'village' || b.kind === 'bourg' || b.kind === 'ville') lieux[b.kind]++;
    }
    return { x: s.x, y: s.y, by: null, fertility: Math.round(fertilityAt(t, s.x, s.y) * 100) / 100, lieux,
      water: Math.round(waterDistance(t, s.x, s.y, reach)), ford: Math.round(fordDistance(world, s.x, s.y, reach)) };
  });
}

/** Distance (approchée à la cellule) au gué le plus proche, plafonnée à `max`. */
function fordDistance(world: World, x: number, y: number, max: number): number {
  const t = world.terrain, c = t.cell, r = Math.ceil(max / c), ci = Math.floor(x / c), cj = Math.floor(y / c);
  let best = max;
  for (let j = Math.max(0, cj - r); j <= Math.min(t.h - 1, cj + r); j++) {
    for (let i = Math.max(0, ci - r); i <= Math.min(t.w - 1, ci + r); i++) {
      if (t.types[j * t.w + i] !== T.ford) continue;
      const d = Math.hypot((i + 0.5) * c - x, (j + 0.5) * c - y);
      if (d < best) best = d;
    }
  }
  return best;
}

/** Score d'un emplacement (attribution automatique ; les bots y ajoutent leur goût). */
export function spotScore(s: SpotView): number {
  const p = P();
  return s.fertility + (s.water < p.waterReach ? p.waterBonus : 0) + p.lieuBonus * (s.lieux.village + s.lieux.bourg + s.lieux.ville);
}

/** Choisir (ou changer pour) l'emplacement `i`. */
export function pickSpot(world: World, pid: PlayerId, i: number): string | null {
  if (world.phase !== 'placement') return 'Le placement est terminé';
  const s = world.spots[i];
  if (!s) return 'Emplacement inconnu';
  if (s.by === pid) return null;
  if (s.by !== null) return 'Emplacement déjà pris';
  for (const o of world.spots) if (o.by === pid) o.by = null;
  s.by = pid;
  return null;
}

/** Fin du placement : attribution des emplacements restants, châteaux posés, couleurs, partie lancée. */
export function finishPlacement(world: World) {
  for (const p of world.players.values()) {
    if (world.spots.some((s) => s.by === p.id)) continue;
    let best: SpotView | null = null;
    for (const s of world.spots) if (s.by === null && (!best || spotScore(s) > spotScore(best))) best = s;
    if (best) best.by = p.id;
  }
  for (const s of world.spots) if (s.by !== null) placeStartCastle(world, s.by, s.x, s.y);
  assignColors(world);
  world.phase = 'play';
}

/** Château de départ d'un joueur. */
export function placeStartCastle(world: World, pid: PlayerId, x: number, y: number) {
  const c = addLieu(world, pid, 'castle', x, y);
  c.garrison = CONFIG.lieux.startGarrison;
  const pl = world.players.get(pid)!;
  pl.castleId = c.id;
  pl.home = { x, y };
  pl.stats.castleSpot = { x, y };
}
