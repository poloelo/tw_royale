// Validation et application des commandes joueur (mêmes commandes pour humains et bots).
import { armyRadius, CONFIG } from '../config';
import type { Command } from '../messages';
import { BUILDABLE_KINDS, type PlayerId } from '../types';
import { holdArmy, nearestGarrison, orderArmy, setCount, spawnArmy } from './armies';
import { buildCheck, buildCost } from './build';
import { countOwned, createBuilding, removeBuilding } from './buildings';
import { placeCastle, rebel } from './lifecycle';
import { campaignCount, cancelLevy, leviable, startLevy } from './levy';
import { allied } from './state';
import { acceptFealty, offerFealty } from './diplomacy';
import { hireMercs } from './mercs';
import { acceptPact, breakPact, offerPact } from './pacts';
import { acceptRoute, autoRoadCost, autoRoadTarget, buildAutoRoad, deleteRoute, drawRoute } from './trade';
import type { World } from './state';
import { territory } from './territory';
import { retreat } from './battles';
import { distToSegment } from '../world/terrain';

export function applyCommand(world: World, pid: PlayerId, cmd: Command): string | null {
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
      const err = buildCheck({ terrain: world.terrain, buildings: world.buildings.values(), territory: territory(world), resources: world.resources }, pid, cmd.kind, cmd.x, cmd.y, cmd.x2, cmd.y2);
      if (err) return err;
      // route automatique vers le dépôt ou le réseau le plus proche : son prix est inclus
      const roadTo = autoRoadTarget(world.buildings.values(), world.routes.values(), pid, cmd.kind, cmd.x, cmd.y);
      const cost = buildCost(cmd.kind, cmd.x, cmd.y, cmd.x2, cmd.y2, countOwned(world, pid, cmd.kind)) + autoRoadCost(roadTo, cmd.x, cmd.y);
      if (p.gold < cost) return 'Pas assez d’or';
      if (cmd.kind === 'wall' && world.armies.size > 0) {
        // pas de mur posé sur une armée
        for (const a of world.armies.values()) {
          const d = distToSegment(a.x, a.y, cmd.x, cmd.y, cmd.x2!, cmd.y2!);
          if (!a.dead && d < a.r + CONFIG.wall.thickness / 2) return 'Une armée est sur le passage';
        }
      }
      p.gold -= cost;
      const nb = createBuilding(world, pid, cmd.kind, cmd.x, cmd.y, cmd.x2, cmd.y2);
      buildAutoRoad(world, nb);
      return null;
    }
    case 'upgrade': {
      const b = world.buildings.get(cmd.id);
      if (!b || b.owner !== pid || b.kind !== 'castle') return 'Seul le château s’améliore';
      if (b.level >= 2) return 'Niveau maximum';
      const cost = CONFIG.castle.upgradeCost[b.level];
      if (p.gold < cost) return 'Pas assez d’or';
      p.gold -= cost;
      b.level++;
      const ratio = b.hp / b.maxHp;
      b.maxHp = CONFIG.castle.hp[b.level];
      b.hp = b.maxHp * ratio;
      return null;
    }
    case 'demolish': {
      const b = world.buildings.get(cmd.id);
      if (!b || b.owner !== pid || b.kind === 'castle') return 'Impossible de démolir';
      p.gold += Math.floor(buildCost(b.kind, b.x, b.y, b.x2, b.y2, countOwned(world, pid, b.kind) - 1) * CONFIG.economy.demolishRefund);
      removeBuilding(world, b, pid);
      return null;
    }
    case 'send': {
      // levée : l'armée se forme peu à peu sur place (réserve du royaume, soldats stationnés), puis part
      const b = world.buildings.get(cmd.from);
      if (cmd.target?.t === 'building') {
        const tb = world.buildings.get(cmd.target.id);
        if (tb && !allied(world, tb.owner, pid) && tb.kind !== 'wall' && Math.min(Math.floor(cmd.count), b ? leviable(world, b) : 0) < CONFIG.army.minAttack) return `Il faut au moins ${CONFIG.army.minAttack} soldats pour attaquer`;
      }
      return startLevy(world, pid, b, cmd.count, cmd.x, cmd.y, cmd.target);
    }
    case 'rebel':
      return rebel(world, pid);
    case 'mark': {
      const p = world.players.get(pid);
      if (!p) return 'Joueur inconnu';
      if (cmd.id === null) { p.mark = null; return null; }
      const b = world.buildings.get(cmd.id);
      if (!b) return 'Cible introuvable';
      p.mark = { id: b.id, rx: cmd.rx ?? b.x, ry: cmd.ry ?? b.y, go: !!cmd.go };
      return null;
    }
    case 'fealty':
      return offerFealty(world, pid, cmd.to);
    case 'acceptFealty':
      return acceptFealty(world, pid, cmd.from);
    case 'pact':
      return offerPact(world, pid, cmd.to);
    case 'acceptPact':
      return acceptPact(world, pid, cmd.from);
    case 'breakPact':
      return breakPact(world, pid);
    case 'route':
      return drawRoute(world, pid, cmd.from, cmd.to);
    case 'acceptRoute':
      return acceptRoute(world, pid, cmd.from);
    case 'deleteRoute':
      return deleteRoute(world, pid, cmd.id);
    case 'mercs':
      return hireMercs(world, pid, cmd.target, cmd.gold);
    case 'move': case 'split': case 'recall': case 'hold': {
      const a = world.armies.get(cmd.army);
      if (!a || a.dead || a.owner !== pid) return 'Armée introuvable';
      // ordre donné pendant la levée : elle s'arrête là, l'armée part avec ceux déjà sortis
      if (a.musterAt !== null) { const mb = world.buildings.get(a.musterAt); if (mb) cancelLevy(world, mb); a.musterAt = null; }
      if (cmd.t === 'hold') { if (a.battle === null) holdArmy(a); return null; }
      if (cmd.t === 'split' && a.battle !== null) return 'Armée engagée dans une bataille';
      // ordre de marche pendant une bataille : retraite (avec pertes)
      if ((cmd.t === 'move' || cmd.t === 'recall') && a.battle !== null) {
        retreat(world, a);
        if (a.dead) return null;
        a.sieging = null;
      }
      if (cmd.t === 'move') return orderArmy(world, a, cmd.x, cmd.y, cmd.target);
      if (cmd.t === 'recall') {
        const g = nearestGarrison(world, a);
        return g ? orderArmy(world, a, g.x, g.y, { t: 'building', id: g.id }) : 'Aucune garnison';
      }
      if (a.count < 2) return 'Armée trop petite';
      if (campaignCount(world, pid) >= CONFIG.army.maxCampaign) return `${CONFIG.army.maxCampaign} armées en campagne au plus`;
      const half = Math.floor(a.count / 2);
      setCount(a, a.count - half);
      const ang = a.path.length ? Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x) + Math.PI / 2 : 0;
      const off = a.r + armyRadius(half) + 4;
      spawnArmy(world, pid, half, a.x + Math.cos(ang) * off, a.y + Math.sin(ang) * off);
      return null;
    }
    default:
      return 'Commande inconnue';
  }
}
