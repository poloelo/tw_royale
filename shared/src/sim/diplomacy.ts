// Diplomatie : commerce ouvert ou fermé avec chaque royaume, victoire par domination (alliances de pacte).
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { endWith, kingdomPowers } from './endgame';
import { acceptPact } from './pacts';
import { allied, campOf, hasPassage, type Army, type World } from './state';
import { territory, territoryAt } from './territory';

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
  if (n >= dominationNeeded(alive, sizes.size) && sizes.size > 1) { endWith(world, k, 'domination'); return; }
  // par la puissance (même mesure que le classement)
  const D = CONFIG.domination;
  if (sizes.size < 2 || world.tick < world.placementEnds + D.powerFrom * 60 * CONFIG.tickRate || world.tick % CONFIG.tickRate !== 0) return;
  const powers = [...kingdomPowers(world).entries()];
  const total = powers.reduce((s, [, v]) => s + v, 0);
  const [best, bp] = powers.sort((a, b) => b[1] - a[1])[0];
  if (total > 0 && bp / total >= D.powerShare) endWith(world, best, 'domination');
}

/** Ouvre ou ferme ses terres (et ses routes) au royaume `other`. */
export function setPassage(world: World, pid: PlayerId, other: PlayerId, open: boolean): string | null {
  const p = world.players.get(pid), o = world.players.get(other);
  if (!p || !p.alive || !o || other === pid) return 'Royaume inconnu';
  if (open === p.passage.has(other)) return null;
  if (open) p.passage.add(other); else p.passage.delete(other);
  world.offers = world.offers.filter((f) => !(f.kind === 'passage' && f.from === other && f.to === pid));
  world.events.push({ e: 'passage', from: pid, to: other, open });
  return null;
}

/** Propose un échange commercial (on ouvre son commerce ; l'autre accepte en ouvrant le sien) ou demande le droit
 *  de passage sur les terres de `to`. */
export function makeOffer(world: World, pid: PlayerId, kind: 'trade' | 'passage', to: PlayerId): string | null {
  const p = world.players.get(pid), o = world.players.get(to);
  if (!p || !p.alive || !o || !o.alive || to === pid) return 'Royaume inconnu';
  if (kind === 'trade') {
    setTrade(world, pid, to, true);
    if (o.tradeOpen.has(pid)) return null; // déjà ouvert de son côté : le lien existe
  } else if (hasPassage(world, to, pid)) return 'Vous avez déjà le droit de passage';
  world.offers = world.offers.filter((f) => !(f.kind === kind && f.from === pid && f.to === to));
  world.offers.push({ kind, from: pid, to, until: world.tick + Math.round(CONFIG.diplomacy.offerSeconds * CONFIG.tickRate) });
  world.events.push({ e: 'offer', kind, from: pid, to });
  return null;
}

/** Répond à une proposition reçue (pacte, échange, passage). */
export function answerOffer(world: World, pid: PlayerId, kind: 'pact' | 'trade' | 'passage', from: PlayerId, accept: boolean, reason?: string): string | null {
  const a = world.players.get(from);
  if (!a) return 'Royaume inconnu';
  if (kind === 'pact') {
    if (a.pactTo !== pid) return 'Aucune proposition valable';
    if (accept) { const err = acceptPact(world, pid, from); if (err) return err; }
    else a.pactTo = null;
  } else {
    const k = world.offers.findIndex((f) => f.kind === kind && f.from === from && f.to === pid);
    if (k < 0) return 'Aucune proposition valable';
    world.offers.splice(k, 1);
    if (accept) {
      const err = kind === 'trade' ? setTrade(world, pid, from, true) : setPassage(world, pid, from, true);
      if (err) return err;
    }
  }
  // raison courte d'un refus (bots), bornée pour l'affichage
  const why = !accept && reason ? reason.slice(0, 80) : undefined;
  world.events.push({ e: 'offerAnswer', kind, from, to: pid, accept, ...(why ? { reason: why } : {}) });
  return null;
}

/** Armées sur les terres d'un autre royaume sans droit de passage : annoncées au propriétaire (au plus une fois
 *  toutes les `trespassEvery` s par paire). Rend le propriétaire des terres, s'il y en a un et qu'elle n'y a pas droit. */
export function trespassing(world: World, a: Army): PlayerId | null {
  const owner = territoryAt(territory(world), a.x, a.y);
  if (owner === null || owner === a.owner || hasPassage(world, owner, a.owner)) return null;
  return owner;
}

function noteTrespass(world: World, owner: PlayerId, a: Army) {
  const key = `${owner}>${a.owner}`;
  const last = world.trespassAt.get(key) ?? -1e9;
  if (world.tick - last < CONFIG.diplomacy.trespassEvery * CONFIG.tickRate) return;
  world.trespassAt.set(key, world.tick);
  world.events.push({ e: 'trespass', owner, by: a.owner, x: Math.round(a.x), y: Math.round(a.y), count: a.count, war: !allied(world, owner, a.owner) });
  const p = world.players.get(a.owner);
  if (p) p.stats.trespasses++;
}

/** Propositions périmées ; intrusions annoncées (une fois par seconde). */
export function stepDiplomacy(world: World) {
  for (const p of world.players.values()) if (p.pactTo !== null && world.tick > p.pactUntil) p.pactTo = null;
  if (world.offers.length) world.offers = world.offers.filter((f) => world.tick <= f.until && world.players.get(f.from)?.alive && world.players.get(f.to)?.alive);
  if (world.tick % CONFIG.tickRate !== 0) return;
  for (const a of world.armies.values()) {
    if (a.dead) continue;
    const owner = trespassing(world, a);
    if (owner !== null) noteTrespass(world, owner, a);
  }
}
