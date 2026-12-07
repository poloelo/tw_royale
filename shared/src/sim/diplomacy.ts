// Diplomatie : commerce ouvert ou fermé avec chaque royaume, victoire par domination (alliances de pacte).
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { endWith } from './endgame';
import { campOf, type World } from './state';

/** Ouvre ou ferme le commerce de `pid` avec le royaume `other` (les caravanes ne circulent que si les deux l'ouvrent). */
export function setTrade(world: World, pid: PlayerId, other: PlayerId, open: boolean): string | null {
  const p = world.players.get(pid), o = world.players.get(other);
  if (!p || !p.alive || !o || other === pid) return 'Royaume inconnu';
  if (open === p.tradeOpen.has(other)) return null;
  if (open) p.tradeOpen.add(other); else p.tradeOpen.delete(other);
  world.events.push({ e: 'trade', from: pid, to: other, open });
  return null;
}

/** Taille de chaque camp (joueur seul ou alliance, membres en vie). */
export function kingdomSizes(world: World): Map<PlayerId, number> {
  const out = new Map<PlayerId, number>();
  for (const p of world.players.values()) if (p.alive) { const k = campOf(world, p.id); out.set(k, (out.get(k) ?? 0) + 1); }
  return out;
}

/** Membres nécessaires pour la domination (seuil abaissé, si configuré, quand il reste peu de camps). */
export function dominationNeeded(alive: number, kingdoms = Infinity): number {
  const d = CONFIG.domination;
  return Math.ceil(alive * (kingdoms <= d.lateKingdoms ? d.lateShare : d.share));
}

export function checkDomination(world: World) {
  if (world.phase !== 'play') return;
  const sizes = kingdomSizes(world);
  const alive = [...sizes.values()].reduce((s, n) => s + n, 0);
  if (alive < 3) return; // à deux, c'est la victoire ordinaire (un seul camp)
  const [k, n] = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0];
  if (n >= dominationNeeded(alive, sizes.size) && sizes.size > 1) endWith(world, k, 'domination');
}

/** Les propositions de pacte périmées disparaissent. */
export function stepDiplomacy(world: World) {
  for (const p of world.players.values()) if (p.pactTo !== null && world.tick > p.pactUntil) p.pactTo = null;
}
