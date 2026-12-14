// Villages qui suivent leur seigneur (Paul, 2026-12-12, `lieux.rally`). Un village qui appartient à un royaume ne se
// prend plus en bataille : il suit le royaume dont un bourg, une ville ou un château a l'influence la plus
// forte sur lui (influence du territoire, qui suit le terrain ; les villages n'y comptent pas). Quand un royaume qui
// n'est ni son allié ni en paix avec son maître y dépasse son maître pendant `delay` s, le village passe à lui, vide ;
// sa garnison rentre en colonne au plus proche des lieux de son ancien maître. Un village neutre se prend encore par
// bataille. Pas pendant la trêve. Recalculé une fois par seconde.
import { CONFIG } from '../config';
import { LIEU_KINDS, NEUTRAL, type EntityId, type PlayerId } from '../types';
import { spawnArmy } from './armies';
import { truceLeft } from './endgame';
import { homeward, isLieu, lieuBattle, takeLieu } from './lieux';
import { spreadOf, territoryCosts } from './passages';
import { allied, type Building, type World } from './state';
import { castleReach, territoryRadius } from './territory';
import { atPeace } from './treaties';

const R = () => CONFIG.lieux.rally;

/** Ce lieu suit-il l'influence (village d'un royaume) ? Alors il ne se prend pas en bataille. */
export const followsInfluence = (b: { kind: string; owner: PlayerId }) => R().enabled && b.owner !== NEUTRAL && (R().kinds as string[]).includes(b.kind);

/** Message de refus d'une attaque contre un village qui suit son seigneur. */
export const rallyMessage = 'Ce village suit le seigneur le plus influent autour de lui : prenez le bourg, la ville ou le château qui le tient';

/** Influence sur chaque village d'un royaume : pour chaque royaume, la plus forte de ses lieux qui ne suivent pas
 *  l'influence, et le lieu qui la donne. */
export function villageInfluence(world: World): Map<EntityId, Map<PlayerId, { v: number; src: EntityId }>> {
  return influenceOn(world, (b) => followsInfluence(b), (s) => !followsInfluence(s));
}

/** Influence sur les lieux `target` : pour chaque royaume en vie, la plus forte de ses lieux `source` (calcul du
 *  territoire, qui suit le terrain), et le lieu qui la donne. Sert aux villages qui suivent leur seigneur et au partage
 *  d'un royaume tombé (`fallKingdom`). */
export function influenceOn(world: World, target: (b: Building) => boolean, source: (b: Building) => boolean): Map<EntityId, Map<PlayerId, { v: number; src: EntityId }>> {
  const costs = territoryCosts(world.terrain), { n, cell } = costs;
  const at = new Map<number, Building[]>(), out = new Map<EntityId, Map<PlayerId, { v: number; src: EntityId }>>();
  const lieux = new Map<PlayerId, number>();
  for (const b of world.buildings.values()) {
    if (!(LIEU_KINDS as readonly string[]).includes(b.kind) || b.owner === NEUTRAL) continue;
    lieux.set(b.owner, (lieux.get(b.owner) ?? 0) + 1);
    if (!target(b)) continue;
    const i = Math.floor(b.x / cell), j = Math.floor(b.y / cell);
    if (i < 0 || j < 0 || i >= n || j >= n) continue;
    const c = j * n + i;
    (at.get(c) ?? at.set(c, []).get(c)!).push(b);
    out.set(b.id, new Map());
  }
  if (!at.size) return out;
  for (const s of world.buildings.values()) {
    if (!isLieu(s) || s.owner === NEUTRAL || !source(s) || !world.players.get(s.owner)?.alive) continue;
    const reach = s.kind === 'castle' ? castleReach(lieux.get(s.owner) ?? 0) : undefined;
    const r = territoryRadius({ kind: s.kind, level: s.level, buildLeft: s.buildLeft, reach });
    if (r <= 0) continue;
    const sp = spreadOf(costs, s.x, s.y, r);
    for (let k = 0; k < sp.cells.length; k++) {
      const vs = at.get(sp.cells[k]);
      if (!vs) continue;
      const v = 1 - sp.cost[k] / r;
      if (v <= 0) continue;
      for (const b of vs) {
        const m = out.get(b.id)!, cur = m.get(s.owner);
        if (!cur || v > cur.v || (v === cur.v && s.id < cur.src)) m.set(s.owner, { v, src: s.id });
      }
    }
  }
  return out;
}

/** Une fois par seconde : qui tient chaque village, qui le gagne, et passage au bout de `delay` s. */
export function stepRally(world: World) {
  if (world.phase !== 'play' || world.tick % CONFIG.tickRate !== 0) return;
  const truce = truceLeft(world) > 0;
  const inf = villageInfluence(world);
  for (const b of [...world.buildings.values()]) {
    if (!isLieu(b)) continue;
    if (!followsInfluence(b)) { b.rally = null; b.heldBy = null; continue; }
    const m = inf.get(b.id), own = m?.get(b.owner);
    b.heldBy = own?.src ?? null;
    let to: PlayerId | null = null, tv = own?.v ?? 0;
    if (!truce && m && !lieuBattle(world, b.id)) {
      for (const [p, { v }] of m) {
        if (p === b.owner || allied(world, p, b.owner) || atPeace(world, p, b.owner)) continue;
        if (v > tv || (v === tv && to !== null && p < to)) { tv = v; to = p; }
      }
    }
    if (to === null) {
      if (b.rally) { b.rally = null; world.events.push({ e: 'rallyEnd', id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner }); }
      continue;
    }
    if (!b.rally || b.rally.to !== to) {
      b.rally = { to, left: R().delay };
      world.events.push({ e: 'rallyStart', id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), owner: b.owner, to, seconds: R().delay });
    } else b.rally.left -= 1;
    if (b.rally.left <= 0) rallyVillage(world, b, to);
  }
}

/** Le village passe à `to`, vide ; sa garnison rentre au plus proche des lieux de son ancien maître. */
function rallyVillage(world: World, b: Building, to: PlayerId) {
  const from = b.owner, men = Math.floor(b.garrison);
  b.rally = null;
  b.heldBy = null;
  world.stats.rallied = (world.stats.rallied ?? 0) + 1;
  world.events.push({ e: 'rallied', id: b.id, kind: b.kind, x: Math.round(b.x), y: Math.round(b.y), from, by: to, men });
  takeLieu(world, b, to, 0);
  if (men >= 1) homeward(world, spawnArmy(world, from, men, b.x, b.y), true);
}
