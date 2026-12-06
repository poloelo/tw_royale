// Une partie : horloge, commandes, enchaînement des systèmes.
import { CONFIG } from '../config';
import { PLAYER_COLORS } from '../defs';
import type { Command, WorldView } from '../messages';
import type { PlayerId } from '../types';
import type { Terrain } from '../world/terrain';
import { moveArmies, resolveContacts } from './armies';
import { applyCommand } from './commands';
import { stepEconomy } from './economy';
import { autoPlaceCastles, checkVictory, placementTicks } from './lifecycle';
import { stepSieges, stepTowers } from './siege';
import { createWorld, type World } from './state';
import { buildView } from './view';

export interface PlayerSpec { id: PlayerId; name: string; isBot: boolean }

export class Match {
  readonly world: World;
  private pending: { pid: PlayerId; cmd: Command }[] = [];

  constructor(seed: number, players: PlayerSpec[], terrain?: Terrain) {
    this.world = createWorld(seed, terrain);
    this.world.placementEnds = placementTicks();
    players.forEach((p) => this.addPlayer(p));
  }

  addPlayer(spec: PlayerSpec) {
    const w = this.world;
    w.players.set(spec.id, {
      id: spec.id, name: spec.name, isBot: spec.isBot, color: PLAYER_COLORS[w.players.size % PLAYER_COLORS.length],
      alive: true, gold: CONFIG.economy.startGold, castleId: null, eliminatedTick: null, cause: null, killedBy: null,
      rank: null, allies: new Set(), stats: { built: {}, soldiersProduced: 0, soldiersKilled: 0, castleSpot: null },
    });
  }

  /** Appliquée au début du tick suivant, dans l'ordre de réception. */
  queueCommand(pid: PlayerId, cmd: Command) {
    this.pending.push({ pid, cmd });
  }

  step() {
    const w = this.world;
    if (w.phase === 'over') return;
    w.tick++;
    w.events = [];
    for (const { pid, cmd } of this.pending) {
      const err = applyCommand(w, pid, cmd);
      if (err) w.events.push({ e: 'error', player: pid, msg: err });
    }
    this.pending = [];
    if (w.phase === 'placement') {
      if (w.tick < w.placementEnds) return;
      autoPlaceCastles(w);
      w.phase = 'play';
    }
    const dt = 1 / CONFIG.tickRate;
    moveArmies(w, dt);
    resolveContacts(w);
    stepSieges(w, dt);
    stepTowers(w, dt);
    stepEconomy(w, dt);
    for (const [id, a] of w.armies) if (a.dead || a.count <= 0) w.armies.delete(id);
    checkVictory(w);
  }

  viewFor(pid: PlayerId): WorldView {
    return buildView(this.world, pid);
  }
}
