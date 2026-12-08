// Pactes entre royaumes (alliances de 3 au plus : pas d'attaque entre alliés, vision partagée). Rompre un pacte vaut l'étiquette « Traître » pendant quelques minutes.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import type { World } from './state';
import { resetMaturity } from './trade';

/** Alliance d'un joueur : lui et ses alliés de pacte. */
export function allianceOf(world: World, pid: PlayerId): PlayerId[] {
  const p = world.players.get(pid);
  return p ? [pid, ...p.allies] : [];
}

function canPact(world: World, pid: PlayerId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Joueur inconnu';
  return null;
}

export function offerPact(world: World, pid: PlayerId, to: PlayerId | null): string | null {
  const p = world.players.get(pid);
  if (!p) return 'Joueur inconnu';
  if (to === null) { p.pactTo = null; return null; }
  const err = canPact(world, pid) ?? canPact(world, to);
  if (err) return err;
  if (to === pid || p.allies.has(to)) return 'Déjà dans votre camp';
  if (allianceOf(world, pid).length + allianceOf(world, to).length > CONFIG.pacts.maxMembers) return `Une alliance compte ${CONFIG.pacts.maxMembers} royaumes au plus`;
  p.pactTo = to;
  p.pactUntil = world.tick + CONFIG.pacts.offerSeconds * CONFIG.tickRate;
  world.events.push({ e: 'pactOffer', from: pid, to });
  return null;
}

export function acceptPact(world: World, pid: PlayerId, from: PlayerId): string | null {
  const a = world.players.get(from), b = world.players.get(pid);
  if (!a || !b) return 'Joueur inconnu';
  if (a.pactTo !== pid || world.tick > a.pactUntil) return 'Aucune proposition valable';
  const err = canPact(world, pid) ?? canPact(world, from);
  if (err) return err;
  const members = [...new Set([...allianceOf(world, from), ...allianceOf(world, pid)])];
  if (members.length > CONFIG.pacts.maxMembers) return `Une alliance compte ${CONFIG.pacts.maxMembers} royaumes au plus`;
  a.pactTo = null;
  // les deux alliances fusionnent : chacun est allié de tous les autres
  // et s'ouvrent leurs terres (droit de passage par défaut entre alliés)
  for (const m of members) {
    const pm = world.players.get(m)!;
    for (const o of members) if (o !== m) { pm.allies.add(o); pm.passage.add(o); }
  }
  world.offers = world.offers.filter((o) => !(members.includes(o.from) && members.includes(o.to) && o.kind === 'passage'));
  world.events.push({ e: 'pact', a: from, b: pid });
  return null;
}

/** Quitte son alliance sans rien dire (éliminé). */
export function leavePacts(world: World, pid: PlayerId) {
  const p = world.players.get(pid);
  if (!p) return;
  for (const o of p.allies) world.players.get(o)?.allies.delete(pid);
  p.allies.clear();
  p.pactTo = null;
}

/** Rompt ses pactes : l'alliance continue sans lui, et il porte l'étiquette « Traître ». */
export function breakPact(world: World, pid: PlayerId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Joueur inconnu';
  if (p.allies.size === 0) return 'Aucun pacte à rompre';
  // les anciens alliés se ferment leurs terres ; leurs liens commerciaux perdent leur maturité
  for (const o of p.allies) {
    const po = world.players.get(o);
    po?.passage.delete(pid);
    p.passage.delete(o);
    resetMaturity(world, pid, o);
  }
  leavePacts(world, pid);
  p.traitorUntil = world.tick + CONFIG.pacts.traitorSeconds * CONFIG.tickRate;
  world.events.push({ e: 'pactBroken', player: pid });
  return null;
}
