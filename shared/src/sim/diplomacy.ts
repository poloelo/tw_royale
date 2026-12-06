// Diplomatie : allégeance volontaire, alertes des vassaux attaqués, victoire par domination.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { endWith } from './endgame';
import { leavePacts } from './pacts';
import { kingdomOf, type World } from './state';

/** Propose son allégeance à `to` (null : retire la proposition). */
export function offerFealty(world: World, pid: PlayerId, to: PlayerId | null): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Joueur inconnu';
  if (to === null) { p.fealtyTo = null; return null; }
  const lord = world.players.get(to);
  if (!lord || !lord.alive || to === pid) return 'Seigneur inconnu';
  if (p.overlord !== null) return 'Vous êtes déjà vassal';
  if (kingdomOf(world, to) === pid) return 'C’est déjà votre vassal';
  if (world.dominant.lord !== null && kingdomOf(world, to) === world.dominant.lord) return 'Royaume dominant : il ne peut plus recevoir d’allégeance';
  p.fealtyTo = to;
  p.fealtyUntil = world.tick + CONFIG.fealty.offerSeconds * CONFIG.tickRate;
  world.events.push({ e: 'fealtyOffer', from: pid, to });
  return null;
}

/** `pid` accepte l'allégeance proposée par `from` : `from` et ses vassaux rejoignent le royaume de `pid`. */
export function acceptFealty(world: World, pid: PlayerId, from: PlayerId): string | null {
  const v = world.players.get(from), me = world.players.get(pid);
  if (!v || !me || !v.alive || !me.alive) return 'Joueur inconnu';
  if (v.fealtyTo !== pid || world.tick > v.fealtyUntil) return 'Aucune proposition valable';
  if (v.overlord !== null) return 'Déjà vassal';
  const lord = kingdomOf(world, pid);
  if (lord === from) return 'Impossible';
  if (lord === world.dominant.lord) return 'Royaume dominant : il ne peut plus recevoir d’allégeance';
  v.fealtyTo = null;
  v.overlord = lord;
  v.vassalSince = world.tick;
  leavePacts(world, from);
  for (const o of world.players.values()) if (o.alive && o.overlord === from) o.overlord = lord;
  world.events.push({ e: 'fealty', vassal: from, lord });
  return null;
}

/** Le seigneur est prévenu quand le château (ou un village) de son vassal est assiégé. */
export function alertVassalAttacked(world: World, vassal: PlayerId, by: PlayerId, x: number, y: number) {
  const v = world.players.get(vassal);
  if (!v || v.overlord === null) return;
  if (world.tick - v.lastAttackAlert < CONFIG.fealty.alertSeconds * CONFIG.tickRate) return;
  v.lastAttackAlert = world.tick;
  world.events.push({ e: 'vassalAttacked', vassal, lord: v.overlord, by, x, y });
}

/** Taille de chaque royaume (membres en vie). */
export function kingdomSizes(world: World): Map<PlayerId, number> {
  const out = new Map<PlayerId, number>();
  for (const p of world.players.values()) if (p.alive) out.set(kingdomOf(world, p.id), (out.get(kingdomOf(world, p.id)) ?? 0) + 1);
  return out;
}

/** Membres nécessaires pour la domination. */
export const dominationNeeded = (alive: number) => Math.ceil(alive * CONFIG.domination.share);

export function checkDomination(world: World) {
  if (world.phase !== 'play') return;
  const sizes = kingdomSizes(world);
  const alive = [...sizes.values()].reduce((s, n) => s + n, 0);
  if (alive < 3) return; // à deux, c'est la victoire ordinaire (un seul royaume)
  const [k, n] = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0];
  if (n >= dominationNeeded(alive) && sizes.size > 1) endWith(world, k, 'domination');
}

/** Les propositions périmées disparaissent. */
export function stepDiplomacy(world: World) {
  for (const p of world.players.values()) {
    if (p.fealtyTo !== null && world.tick > p.fealtyUntil) p.fealtyTo = null;
    if (p.pactTo !== null && world.tick > p.pactUntil) p.pactTo = null;
    if (p.routeOffer && world.tick > p.routeOffer.until) p.routeOffer = null;
  }
}
