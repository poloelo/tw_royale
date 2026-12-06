// Coalition contre le leader : quand un royaume pèse trop lourd (part de la puissance estimée totale),
// une annonce prévient tout le monde et les autres seigneurs libres peuvent conclure des pactes entre eux.
// Les pactes ne vivent que le temps de la coalition.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { powers } from './economy';
import { playSeconds } from './endgame';
import { allied, kingdomOf, type World } from './state';

/** Puissance de chaque royaume (somme de ses membres), et puissance totale. */
export function kingdomPowers(world: World): { by: Map<PlayerId, number>; total: number } {
  const by = new Map<PlayerId, number>();
  let total = 0;
  for (const [id, v] of powers(world)) {
    if (!world.players.get(id)?.alive) continue;
    const k = kingdomOf(world, id);
    by.set(k, (by.get(k) ?? 0) + v);
    total += v;
  }
  return { by, total };
}

function endCoalition(world: World) {
  const leader = world.coalition.leader;
  if (leader === null) return;
  world.coalition.leader = null;
  for (const p of world.players.values()) { p.allies.clear(); p.pactTo = null; }
  world.events.push({ e: 'coalition', leader, on: false });
}

export function stepCoalition(world: World) {
  const C = CONFIG.coalition;
  if (!C.enabled || world.phase !== 'play' || world.tick % Math.round(C.checkSeconds * CONFIG.tickRate) !== 0) return;
  const cur = world.coalition.leader;
  if (cur !== null && (!world.players.get(cur)?.alive || world.players.get(cur)?.overlord !== null)) endCoalition(world);
  if (playSeconds(world) < C.fromMinute * 60) return;
  const { by, total } = kingdomPowers(world);
  if (total <= 0) return;
  const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
  const members = (k: PlayerId) => [...world.players.values()].filter((p) => p.alive && kingdomOf(world, p.id) === k).length;
  const leader = world.coalition.leader;
  if (leader !== null) {
    if ((by.get(leader) ?? 0) / total < C.endShare) endCoalition(world);
    else if (top[0] !== leader && top[1] >= (by.get(leader) ?? 0) * C.switchMargin && top[1] / total >= C.share && members(top[0]) >= C.minMembers) endCoalition(world);
    else return;
  }
  if (top[1] / total >= C.share && members(top[0]) >= C.minMembers) {
    world.coalition = { leader: top[0], since: world.tick };
    world.events.push({ e: 'coalition', leader: top[0], on: true });
  }
}

/** Seigneur libre hors du royaume leader, pendant une coalition. */
function canPact(world: World, pid: PlayerId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Joueur inconnu';
  if (world.coalition.leader === null) return 'Pas de coalition en cours : les pactes ne servent qu’à s’unir contre un royaume dominant';
  if (p.overlord !== null) return 'Un vassal ne conclut pas de pacte';
  if (kingdomOf(world, pid) === world.coalition.leader) return 'Le royaume dominant ne peut pas rejoindre la coalition';
  return null;
}

export function offerPact(world: World, pid: PlayerId, to: PlayerId | null): string | null {
  const p = world.players.get(pid);
  if (!p) return 'Joueur inconnu';
  if (to === null) { p.pactTo = null; return null; }
  const err = canPact(world, pid) ?? canPact(world, to);
  if (err) return err;
  if (to === pid || allied(world, pid, to)) return 'Déjà dans votre camp';
  p.pactTo = to;
  p.pactUntil = world.tick + CONFIG.coalition.pactOfferSeconds * CONFIG.tickRate;
  world.events.push({ e: 'pactOffer', from: pid, to });
  return null;
}

export function acceptPact(world: World, pid: PlayerId, from: PlayerId): string | null {
  const a = world.players.get(from), b = world.players.get(pid);
  if (!a || !b) return 'Joueur inconnu';
  if (a.pactTo !== pid || world.tick > a.pactUntil) return 'Aucune proposition valable';
  const err = canPact(world, pid) ?? canPact(world, from);
  if (err) return err;
  a.pactTo = null;
  a.allies.add(pid);
  b.allies.add(from);
  world.events.push({ e: 'pact', a: from, b: pid });
  return null;
}
