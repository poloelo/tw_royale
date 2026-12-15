// Validation et application des commandes joueur (mêmes commandes pour humains et bots).
import { armyRadius, CONFIG } from '../config';
import type { Command } from '../messages';
import { BUILDABLE_KINDS, type PlayerId } from '../types';
import { holdArmy, nearestCastle, orderArmy, setCount, spawnArmy } from './armies';
import { buildCheck, buildCost } from './build';
import { countOwned, createBuilding, removeBuilding, villageLimitMessage, villageRoom } from './buildings';
import { placeCastle } from './lifecycle';
import { armyLimit, armyLimitMessage, campaignCount, castlesOf, nextCastleCost, sendArmy } from './reserve';
import { answerOffer, makeOffer, setPassage, setTrade } from './diplomacy';
import { acceptPact, breakPact, offerPact } from './pacts';
import type { World } from './state';
import { markTerritoryDirty, territory } from './territory';
import { retreat } from './battles';
import { levy, redirect } from './columns';
import { burnBridge } from './wagons';
import { buildStructure, raiseCastle } from './works';
import { buildWall, razeWall } from './wall';
import { buildEngine } from './engines';
import { callBan } from './ban';
import { answerTreaty, breakNap, NO_ALLIANCE, offerNap } from './treaties';

/** Refonte (docs/rework.md) : la levée, le changement d'ordre des colonnes et les aménagements ; la diplomatie revient à l'étape 4. */
export function applyCommand(world: World, pid: PlayerId, cmd: Command): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Éliminé';
  if (world.phase !== 'play') return 'La partie est finie';
  if (cmd.t === 'levy') return levy(world, pid, cmd.from, cmd.pct, cmd.target, cmd.engine === true, cmd.ambush === true);
  if (cmd.t === 'engine') return buildEngine(world, pid, cmd.at);
  if (cmd.t === 'ban') return callBan(world, pid, cmd.from, cmd.target);
  if (cmd.t === 'redirect') return redirect(world, pid, cmd.armies, cmd.target, cmd.ambush === true);
  if (cmd.t === 'burnBridge') return burnBridge(world, pid, cmd.edge);
  if (cmd.t === 'pickSpot') return 'Le placement est terminé';
  if (cmd.t === 'structure') return buildStructure(world, pid, cmd.at, cmd.slot, cmd.kind);
  if (cmd.t === 'raiseCastle') return raiseCastle(world, pid, cmd.at);
  if (cmd.t === 'wall') return buildWall(world, pid, cmd.cells);
  if (cmd.t === 'razeWall') return razeWall(world, pid, cmd.id);
  // diplomatie (étape 4) : non-agression, alliance, réponses, trahisons
  if (cmd.t === 'nap') return offerNap(world, pid, cmd.to);
  if (cmd.t === 'breakNap') return breakNap(world, pid, cmd.with);
  // alliances supprimées (Paul, 2026-12-12) : seul le pacte de non-agression reste
  if (cmd.t === 'pact' || cmd.t === 'leaveAlliance' || cmd.t === 'breakPact' || cmd.t === 'acceptPact' || (cmd.t === 'answer' && cmd.kind === 'pact')) return NO_ALLIANCE;
  if (cmd.t === 'answer' && cmd.kind === 'nap') return answerTreaty(world, pid, cmd.kind, cmd.from, cmd.accept, cmd.reason);
  return 'Ordre indisponible';
}

/** Ancien jeu (débranché) : construction, réserve, armées, commerce, passage, pactes. */
export function applyOldCommand(world: World, pid: PlayerId, cmd: Command): string | null {
  const p = world.players.get(pid);
  if (!p || !p.alive) return 'Éliminé';
  if (cmd.t === 'placeCastle') {
    if (world.phase !== 'placement') return 'Le placement est terminé';
    return placeCastle(world, pid, cmd.x, cmd.y);
  }
  if (world.phase !== 'play') return 'Attendez la fin du placement';

  switch (cmd.t) {
    case 'build': {
      if (!BUILDABLE_KINDS.includes(cmd.kind)) return 'Bâtiment inconnu';
      const bans = p.castleBans.filter((z) => z.until > world.tick);
      const err = buildCheck({ terrain: world.terrain, buildings: world.buildings.values(), territory: territory(world), resources: world.resources, bans }, pid, cmd.kind, cmd.x, cmd.y);
      if (err) return err;
      const cost = cmd.kind === 'castle' ? nextCastleCost(world, pid) : buildCost(cmd.kind, countOwned(world, pid, cmd.kind));
      if (cmd.kind === 'castle' && castlesOf(world, pid).length === 0) return 'Château introuvable';
      if (cmd.kind === 'village') { const r = villageRoom(world, pid); if (r.villages >= r.max) return villageLimitMessage(r.villages, r.max); }
      if (p.gold < cost) return 'Pas assez d’or';
      p.gold -= cost;
      const b = createBuilding(world, pid, cmd.kind, cmd.x, cmd.y);
      // un nouveau château est d'abord un chantier (attaquable, ne produit rien)
      if (b.kind === 'castle') b.buildLeft = CONFIG.castles.buildSeconds;
      return null;
    }
    case 'upgrade': {
      const b = world.buildings.get(cmd.id);
      if (!b || b.owner !== pid || b.kind !== 'castle') return 'Seuls les châteaux s’améliorent';
      if (b.buildLeft > 0) return 'Château en chantier';
      if (b.level >= 2) return 'Niveau maximum';
      const cost = CONFIG.castle.upgradeCost[b.level];
      if (p.gold < cost) return 'Pas assez d’or';
      p.gold -= cost;
      b.level++;
      markTerritoryDirty(world); // le rayon du château grandit
      return null;
    }
    case 'demolish': {
      const b = world.buildings.get(cmd.id);
      if (!b || b.owner !== pid || b.kind === 'castle') return 'Impossible de démolir';
      p.gold += Math.floor(buildCost(b.kind, countOwned(world, pid, b.kind) - 1) * CONFIG.economy.demolishRefund);
      removeBuilding(world, b, pid);
      return null;
    }
    case 'send':
      // une armée prise dans la réserve part de ce château
      return sendArmy(world, pid, world.buildings.get(cmd.from), cmd.count, cmd.x, cmd.y, cmd.target);
    case 'pact':
      return offerPact(world, pid, cmd.to);
    case 'acceptPact':
      return acceptPact(world, pid, cmd.from);
    case 'breakPact':
      return breakPact(world, pid);
    case 'trade':
      return setTrade(world, pid, cmd.with, cmd.open);
    case 'offer':
      return makeOffer(world, pid, cmd.kind, cmd.to);
    case 'answer':
      return cmd.kind === 'nap' ? 'Ordre indisponible' : answerOffer(world, pid, cmd.kind, cmd.from, cmd.accept, cmd.reason);
    case 'passage':
      return setPassage(world, pid, cmd.with, cmd.open);
    case 'move': case 'split': case 'recall': case 'hold': {
      const a = world.armies.get(cmd.army);
      if (!a || a.dead || a.owner !== pid) return 'Armée introuvable';
      if (cmd.t === 'hold') { if (a.battle === null) holdArmy(a); return null; }
      if (cmd.t === 'split' && a.battle !== null) return 'Armée engagée dans une bataille';
      // ordre de marche pendant une bataille : retraite (avec pertes)
      if ((cmd.t === 'move' || cmd.t === 'recall') && a.battle !== null) {
        retreat(world, a);
        if (a.dead) return null;
        a.sieging = null;
      }
      if (cmd.t === 'move') {
        // un renfort reste hors limite tant qu'il rejoint une de nos armées ; envoyé ailleurs, il compte de nouveau
        const ally = cmd.target?.t === 'army' ? world.armies.get(cmd.target.id) : undefined;
        const joins = !!ally && !ally.dead && ally.owner === pid && ally.id !== a.id;
        if (a.reinforce && !joins && campaignCount(world, pid) >= armyLimit(world, pid)) return armyLimitMessage(armyLimit(world, pid));
        const err = orderArmy(world, a, cmd.x, cmd.y, cmd.target);
        if (!err && !joins) a.reinforce = false;
        return err;
      }
      if (cmd.t === 'recall') {
        const g = nearestCastle(world, a);
        return g ? orderArmy(world, a, g.x, g.y, { t: 'building', id: g.id }) : 'Aucun château';
      }
      if (a.count < 2) return 'Armée trop petite';
      if (campaignCount(world, pid) >= armyLimit(world, pid)) return armyLimitMessage(armyLimit(world, pid));
      const half = Math.floor(a.count / 2);
      setCount(a, a.count - half);
      const ang = a.path.length ? Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x) + Math.PI / 2 : 0;
      const off = a.r + armyRadius(half) + 4;
      // la moitié détachée s'arrête à côté (sans destination : elle ne refusionne pas)
      spawnArmy(world, pid, half, a.x + Math.cos(ang) * off, a.y + Math.sin(ang) * off);
      return null;
    }
    default:
      return 'Commande inconnue';
  }
}
