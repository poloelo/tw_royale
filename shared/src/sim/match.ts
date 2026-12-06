// Une partie : horloge, commandes, enchaînement des systèmes.
import { CONFIG } from '../config';
import { PLAYER_COLORS } from '../defs';
import type { Command, GameEvent, WorldView } from '../messages';
import type { Personality, PlayerId } from '../types';
import type { Terrain } from '../world/terrain';
import { moveArmies, resolveContacts } from './armies';
import { applyCommand } from './commands';
import { stepEconomy } from './economy';
import { checkScoreVictory, stepCrown } from './endgame';
import { autoPlaceCastles, checkVictory, generateNeutrals, placementTicks } from './lifecycle';
import { stepSieges, stepTowers } from './siege';
import { createWorld, type World } from './state';
import { buildView } from './view';

export interface PlayerSpec { id: PlayerId; name: string; isBot: boolean; personality?: Personality | null }

export class Match {
  readonly world: World;
  private pending: { pid: PlayerId; cmd: Command }[] = [];

  constructor(seed: number, players: PlayerSpec[], terrain?: Terrain, opts: { neutrals?: boolean } = {}) {
    this.world = createWorld(seed, terrain);
    this.world.placementEnds = placementTicks();
    if (opts.neutrals !== false) generateNeutrals(this.world);
    players.forEach((p) => this.addPlayer(p));
  }

  addPlayer(spec: PlayerSpec) {
    const w = this.world;
    w.players.set(spec.id, {
      id: spec.id, name: spec.name, isBot: spec.isBot, color: PLAYER_COLORS[w.players.size % PLAYER_COLORS.length],
      alive: true, gold: CONFIG.economy.startGold, castleId: null, eliminatedTick: null, cause: null, killedBy: null,
      rank: null, allies: new Set(), overlord: null, vassalSince: null, falls: 0, rebelled: false, mark: null, personality: spec.personality ?? null,
      stats: { built: {}, soldiersProduced: 0, soldiersKilled: 0, castleSpot: null, firstFallTick: null, goldEarned: 0, castlesTaken: 0 },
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
    stepCrown(w);
    checkVictory(w);
    checkScoreVictory(w);
  }

  viewFor(pid: PlayerId, events?: GameEvent[]): WorldView {
    return buildView(this.world, pid, events);
  }
}
