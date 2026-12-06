// Mercenaires : achetés très cher, ils apparaissent sur le bord de la carte le plus proche de la cible,
// marchent vers elle, n'entrent jamais en garnison et disparaissent après leur mission ou un délai.
import { CONFIG, sizeSpeed } from '../config';
import { NEUTRAL, type EntityId, type PlayerId } from '../types';
import { orderArmy, spawnArmy } from './armies';
import { playSeconds } from './endgame';
import { allied, type World } from './state';

/** Point d'apparition : le bord de carte le plus proche de la cible, accessible. */
export function mercSpawnPoint(world: World, x: number, y: number): { x: number; y: number } {
  const s = world.terrain.size, m = CONFIG.mercs.edgeMargin;
  const cands = [
    { x: m, y, d: x }, { x: s - m, y, d: s - x }, { x, y: m, d: y }, { x, y: s - m, d: s - y },
  ].sort((a, b) => a.d - b.d);
  for (const c of cands) {
    // on glisse le long du bord jusqu'à trouver un point praticable
    for (let off = 0; off < s; off += 80) {
      for (const sgn of [1, -1]) {
        const p = c.x === m || c.x === s - m ? { x: c.x, y: Math.min(s - m, Math.max(m, c.y + sgn * off)) } : { x: Math.min(s - m, Math.max(m, c.x + sgn * off)), y: c.y };
        if (world.nav.findPath(p, { x, y })) return p;
      }
    }
  }
  return { x: cands[0].x, y: cands[0].y };
}

export function hireMercs(world: World, pid: PlayerId, target: EntityId, gold: number): string | null {
  const c = CONFIG.mercs, p = world.players.get(pid), b = world.buildings.get(target);
  if (!p || !p.alive) return 'Joueur inconnu';
  if (playSeconds(world) < c.fromMinute * 60) return `Mercenaires disponibles à partir de la minute ${c.fromMinute}`;
  if (world.tick < p.mercsReady) return 'Les mercenaires ne sont pas encore disponibles';
  if (!b || b.owner === NEUTRAL || allied(world, b.owner, pid)) return 'Cible invalide';
  const count = Math.min(c.maxSoldiers, Math.floor(Math.min(gold, p.gold) / c.costPerSoldier));
  if (count < c.minSoldiers) return `Il faut au moins ${c.minSoldiers * c.costPerSoldier} or`;
  p.gold -= count * c.costPerSoldier;
  p.mercsReady = world.tick + c.cooldown * CONFIG.tickRate;
  const at = mercSpawnPoint(world, b.x, b.y);
  world.pendingMercs.push({ owner: pid, target, count, spawnTick: world.tick + c.muster * CONFIG.tickRate, x: at.x, y: at.y });
  const eta = c.muster + Math.hypot(b.x - at.x, b.y - at.y) * 1.15 / (CONFIG.speed.base * sizeSpeed(count));
  world.events.push({ e: 'mercs', by: pid, owner: b.owner, target, x: b.x, y: b.y, count, eta: Math.round(eta) });
  return null;
}

export function stepMercs(world: World) {
  for (const m of [...world.pendingMercs]) {
    if (world.tick < m.spawnTick) continue;
    world.pendingMercs.splice(world.pendingMercs.indexOf(m), 1);
    const b = world.buildings.get(m.target);
    if (!world.players.get(m.owner)?.alive) continue;
    const a = spawnArmy(world, m.owner, m.count, m.x, m.y);
    a.mercUntil = world.tick + CONFIG.mercs.lifetime * CONFIG.tickRate;
    if (b && !allied(world, b.owner, m.owner)) orderArmy(world, a, b.x, b.y, { t: 'building', id: b.id });
  }
  for (const a of world.armies.values()) {
    if (a.dead || a.mercUntil === null || world.tick < a.mercUntil) continue;
    a.dead = true;
    world.events.push({ e: 'mercsLeft', owner: a.owner, x: a.x, y: a.y });
  }
}
