// Pactes entre seigneurs (alliances de 3 au plus : pas d'attaque entre alliés, portes ouvertes, vision partagée,
// commerce sans accord préalable). Rompre un pacte vaut l'étiquette « Traître » pendant quelques minutes.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { powers } from './economy';
import { kingdomOf, type World } from './state';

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

/** Part de la puissance totale tenue par un royaume (0..1). */
export function powerShare(world: World, k: PlayerId): number {
  const { by, total } = kingdomPowers(world);
  return total > 0 ? (by.get(k) ?? 0) / total : 0;
}

/** Alliance d'un seigneur : lui et ses alliés de pacte. */
export function allianceOf(world: World, pid: PlayerId): PlayerId[] {
  const p = world.players.get(pid);
  return p ? [pid, ...p.allies] : [];
}

function canPact(world: World, pid: PlayerId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Joueur inconnu';
  if (p.overlord !== null) return 'Un vassal ne conclut pas de pacte (son seigneur le fait pour lui)';
  return null;
}

export function offerPact(world: World, pid: PlayerId, to: PlayerId | null): string | null {
  const p = world.players.get(pid);
  if (!p) return 'Joueur inconnu';
  if (to === null) { p.pactTo = null; return null; }
  const err = canPact(world, pid) ?? canPact(world, to);
  if (err) return err;
  if (to === pid || p.allies.has(to) || kingdomOf(world, to) === pid) return 'Déjà dans votre camp';
  if (allianceOf(world, pid).length + allianceOf(world, to).length > CONFIG.pacts.maxMembers) return `Une alliance compte ${CONFIG.pacts.maxMembers} seigneurs au plus`;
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
  if (members.length > CONFIG.pacts.maxMembers) return `Une alliance compte ${CONFIG.pacts.maxMembers} seigneurs au plus`;
  a.pactTo = null;
  // les deux alliances fusionnent : chacun est allié de tous les autres
  for (const m of members) {
    const pm = world.players.get(m)!;
    for (const o of members) if (o !== m) pm.allies.add(o);
  }
  world.events.push({ e: 'pact', a: from, b: pid });
  return null;
}

/** Quitte son alliance sans rien dire (devenu vassal, éliminé). */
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
  leavePacts(world, pid);
  p.traitorUntil = world.tick + CONFIG.pacts.traitorSeconds * CONFIG.tickRate;
  world.events.push({ e: 'pactBroken', player: pid });
  return null;
}
