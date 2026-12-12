// Diplomatie de la refonte « Lieux, colonnes et châteaux », étape 4 (docs/rework.md, règle 7).
// - Pacte de non-agression entre deux royaumes : ni l'un ni l'autre ne peut attaquer les lieux ou les colonnes de
//   l'autre, pendant `diplomacy.napSeconds` s. Il expire seul ; on le renouvelle en le reproposant.
// - Alliance (le pacte de l'ancien jeu, `pacts.ts`) : sans durée, `pacts.maxMembers` royaumes au plus, vision partagée,
//   même camp en bataille, pas d'attaque entre alliés. Sans commerce ni droit de passage.
// - Trahison : rompre un pacte de non-agression ou quitter son alliance ajoute 1 au compteur de trahisons du royaume,
//   affiché à côté de son nom, pour toute la partie. Laisser expirer un pacte ne compte pas. Rompre un pacte donne aussi
//   la marque du traître (`lieux.betrayal`) : recrutement réduit pendant un temps. Les alliances sont supprimées
//   (Paul, 2026-12-12) : leurs ordres sont refusés, le code reste.
// - Un seul vainqueur : quand plus personne ne peut attaquer personne (tous alliés ou en paix), alliances et pactes
//   tombent d'eux-mêmes, sans compter comme trahison.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { acceptPact, leavePacts, offerPact } from './pacts';
import { isLieu } from './lieux';
import { allied, type World } from './state';

const D = () => CONFIG.lieux.diplomacy;

/** Refus d'un ordre d'alliance (alliances supprimées, Paul, 2026-12-12). */
export const NO_ALLIANCE = 'Les alliances n’existent plus : seul le pacte de non-agression reste';
/** Refus quand la diplomatie est coupée (`diplomacy.enabled`, partie personnalisée). */
export const NO_DIPLOMACY = 'Pas de diplomatie dans cette partie';

/** Marque du traître (`lieux.betrayal`) : secondes restantes (0 : aucune). */
export function traitorLeft(world: World, pid: PlayerId): number {
  const until = world.players.get(pid)?.traitorUntil ?? 0;
  return Math.max(0, (until - world.tick) / CONFIG.tickRate);
}

/** Recrutement des lieux d'un royaume : × `betrayal.recruitMult` tant qu'il porte la marque du traître. */
export const betrayalMult = (world: World, pid: PlayerId) => (traitorLeft(world, pid) > 0 ? CONFIG.lieux.betrayal.recruitMult : 1);

/** Ticks restants du pacte de non-agression entre `a` et `b` (0 : aucun). */
export function napLeft(world: World, a: PlayerId, b: PlayerId): number {
  const until = world.players.get(a)?.naps.get(b) ?? 0;
  return Math.max(0, until - world.tick);
}

/** `a` et `b` ne peuvent pas s'attaquer : le même, alliés, ou liés par un pacte de non-agression. */
export function atPeace(world: World, a: PlayerId, b: PlayerId): boolean {
  return allied(world, a, b) || napLeft(world, a, b) > 0;
}

/** Message d'un ordre refusé contre un royaume avec qui on a un pacte de non-agression. */
export function napMessage(world: World, other: PlayerId): string {
  const name = world.players.get(other)?.name ?? other;
  return `Pacte de non-agression avec ${name} : rompez-le d’abord (une trahison)`;
}

function setNap(world: World, a: PlayerId, b: PlayerId, until: number) {
  const pa = world.players.get(a), pb = world.players.get(b);
  if (!pa || !pb) return;
  if (until > world.tick) { pa.naps.set(b, until); pb.naps.set(a, until); }
  else { pa.naps.delete(b); pb.naps.delete(a); }
}

const live = (world: World, id: PlayerId) => !!world.players.get(id)?.alive;

/** Propose (ou renouvelle) un pacte de non-agression à `to`. Si `to` en proposait déjà un, il est conclu. */
export function offerNap(world: World, pid: PlayerId, to: PlayerId): string | null {
  if (!D().enabled) return NO_DIPLOMACY;
  if (!live(world, pid) || !live(world, to) || to === pid) return 'Royaume inconnu';
  if (allied(world, pid, to)) return 'Vous êtes déjà alliés';
  const theirs = world.offers.findIndex((f) => f.kind === 'nap' && f.from === to && f.to === pid);
  if (theirs >= 0) return answerTreaty(world, pid, 'nap', to, true);
  world.offers = world.offers.filter((f) => !(f.kind === 'nap' && f.from === pid && f.to === to));
  world.offers.push({ kind: 'nap', from: pid, to, until: world.tick + Math.round(D().offerSeconds * CONFIG.tickRate) });
  world.events.push({ e: 'offer', kind: 'nap', from: pid, to });
  return null;
}

/** Propose l'alliance à `to` (ou retire sa proposition avec null) : le pacte de l'ancien jeu. */
export function offerAlliance(world: World, pid: PlayerId, to: PlayerId | null): string | null {
  if (to !== null && !live(world, to)) return 'Royaume inconnu';
  // une proposition croisée : l'alliance est conclue
  if (to !== null && world.players.get(to)?.pactTo === pid && world.tick <= world.players.get(to)!.pactUntil) return answerTreaty(world, pid, 'pact', to, true);
  return offerPact(world, pid, to);
}

/** Répond à une proposition de non-agression ou d'alliance. */
export function answerTreaty(world: World, pid: PlayerId, kind: 'nap' | 'pact', from: PlayerId, accept: boolean, reason?: string): string | null {
  if (!D().enabled) return NO_DIPLOMACY;
  if (!live(world, from) || !live(world, pid)) return 'Royaume inconnu';
  if (kind === 'nap') {
    const k = world.offers.findIndex((f) => f.kind === 'nap' && f.from === from && f.to === pid);
    if (k < 0) return 'Aucune proposition valable';
    world.offers.splice(k, 1);
    if (accept) {
      const until = world.tick + Math.round(D().napSeconds * CONFIG.tickRate);
      setNap(world, pid, from, until);
      world.events.push({ e: 'nap', a: from, b: pid, seconds: D().napSeconds });
    }
  } else {
    const a = world.players.get(from)!;
    if (a.pactTo !== pid || world.tick > a.pactUntil) return 'Aucune proposition valable';
    if (accept) {
      const err = acceptPact(world, pid, from);
      if (err) return err;
      // entre alliés, plus besoin de pacte de non-agression ; ni de commerce ni de droit de passage dans la refonte
      for (const m of [pid, ...world.players.get(pid)!.allies]) {
        const pm = world.players.get(m)!;
        for (const o of pm.allies) setNap(world, m, o, 0);
      }
    } else a.pactTo = null;
  }
  const why = !accept && reason ? reason.slice(0, 80) : undefined;
  world.events.push({ e: 'offerAnswer', kind, from, to: pid, accept, ...(why ? { reason: why } : {}) });
  return null;
}

/** Rompt le pacte de non-agression avec `other` : une trahison. */
export function breakNap(world: World, pid: PlayerId, other: PlayerId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Royaume inconnu';
  if (napLeft(world, pid, other) <= 0) return 'Aucun pacte de non-agression avec ce royaume';
  setNap(world, pid, other, 0);
  p.betrayals++;
  // marque du traître : recrutement réduit pendant `betrayal.seconds`, perte immédiate éventuelle
  const B = CONFIG.lieux.betrayal;
  p.traitorUntil = world.tick + Math.round(B.seconds * CONFIG.tickRate);
  if (B.loss > 0) for (const b of world.buildings.values()) if (b.owner === pid && isLieu(b)) b.garrison *= 1 - B.loss;
  world.events.push({ e: 'betrayal', player: pid, with: [other], kind: 'nap' });
  return null;
}

/** Quitte son alliance : une trahison. */
export function leaveAlliance(world: World, pid: PlayerId): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Royaume inconnu';
  if (p.allies.size === 0) return 'Vous n’avez pas d’alliés';
  const former = [...p.allies];
  leavePacts(world, pid);
  p.betrayals++;
  world.events.push({ e: 'betrayal', player: pid, with: former, kind: 'alliance' });
  return null;
}

/** Propositions périmées, pactes de non-agression expirés (sans trahison), éliminés qui quittent leurs liens. */
export function stepTreaties(world: World) {
  for (const p of world.players.values()) if (p.pactTo !== null && (world.tick > p.pactUntil || !live(world, p.pactTo))) p.pactTo = null;
  if (world.offers.length) world.offers = world.offers.filter((f) => world.tick <= f.until && live(world, f.from) && live(world, f.to));
  for (const p of world.players.values()) {
    for (const [o, until] of p.naps) {
      if (world.tick < until && p.alive && live(world, o)) continue;
      p.naps.delete(o);
      world.players.get(o)?.naps.delete(p.id);
      if (p.alive && live(world, o) && p.id < o) world.events.push({ e: 'napEnd', a: p.id, b: o });
    }
    if (!p.alive && p.allies.size) leavePacts(world, p.id);
  }
}

/**
 * Un seul vainqueur : si plus aucun royaume en vie ne peut en attaquer un autre (tous alliés ou en paix), alliances et
 * pactes de non-agression tombent. Rend vrai s'ils sont tombés.
 */
export function dissolveIfStuck(world: World): boolean {
  const alive = [...world.players.values()].filter((p) => p.alive);
  if (alive.length < 2) return false;
  if (!alive.every((a) => alive.every((b) => atPeace(world, a.id, b.id)))) return false;
  for (const p of alive) { leavePacts(world, p.id); p.naps.clear(); }
  world.offers = world.offers.filter((f) => f.kind !== 'nap');
  world.events.push({ e: 'alliancesEnd', players: alive.map((p) => p.id) });
  return true;
}
