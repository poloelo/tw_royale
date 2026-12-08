// Une partie : horloge, commandes, enchaînement des systèmes.
import { CONFIG } from '../config';
import { PLAYER_COLORS } from '../defs';
import type { Command, GameEvent, WorldView } from '../messages';
import type { Personality, PlayerId } from '../types';
import type { Terrain } from '../world/terrain';
import { moveArmies, resolveContacts } from './armies';
import { applyCommand } from './commands';
import { stepEconomy } from './economy';
import { checkDomination, stepDiplomacy } from './diplomacy';
import { stepTrade } from './trade';
import { stepCarts } from './carts';
import { stepBattles } from './battles';
import { assignColors } from './colors';
import { checkScoreVictory } from './endgame';
import { stepFire } from './fire';
import { autoPlaceCastles, checkVictory, placeCastle, placeStartTowns, generateTowns, generateResources, stepTowns, placementTicks } from './lifecycle';
import { startSpots, type Spot } from '../world/spots';
import { stepCastleFire, stepSieges, stepTowers } from './siege';
import { stepReserve } from './reserve';
import { stepWorksites } from './buildings';
import { stepRoads } from './roads';
import { createWorld, type World } from './state';
import { buildView } from './view';

export interface PlayerSpec { id: PlayerId; name: string; isBot: boolean; personality?: Personality | null }

export class Match {
  readonly world: World;
  private pending: { pid: PlayerId; cmd: Command }[] = [];
  private neutrals: boolean;
  private freePlacement: boolean;

  /** `spots` : emplacements de départ des châteaux, dans l'ordre des joueurs (par défaut `startSpots`, les mêmes que
   *  l'aperçu du menu ; `false` : chacun choisit pendant le placement). */
  constructor(seed: number, players: PlayerSpec[], terrain?: Terrain, opts: { neutrals?: boolean; spots?: Spot[] | false } = {}) {
    this.world = createWorld(seed, terrain);
    this.world.placementEnds = placementTicks();
    this.world.truceEnds = this.world.placementEnds + CONFIG.truce.seconds * CONFIG.tickRate;
    this.neutrals = opts.neutrals !== false;
    this.freePlacement = opts.spots === false;
    players.forEach((p) => this.addPlayer(p));
    const spots = opts.spots === false ? [] : opts.spots ?? startSpots(this.world.terrain, players.length, seed);
    players.forEach((p, i) => {
      if (!spots[i]) return;
      placeCastle(this.world, p.id, spots[i].x, spots[i].y);
      this.world.players.get(p.id)!.home = { x: spots[i].x, y: spots[i].y };
    });
    // villes libres d'après les emplacements de départ ; les ressources s'écartent des châteaux et des villes
    if (this.neutrals) generateTowns(this.world, spots);
    generateResources(this.world, players.length);
  }

  addPlayer(spec: PlayerSpec) {
    const w = this.world;
    // joueur humain : couleur fixée dès l'arrivée (la première libre, bleu vif d'abord), jamais réattribuée
    const taken = new Set([...w.players.values()].filter((p) => !p.isBot).map((p) => p.color));
    const color = spec.isBot ? PLAYER_COLORS[1 + (w.players.size % (PLAYER_COLORS.length - 1))] : PLAYER_COLORS.find((c) => !taken.has(c)) ?? PLAYER_COLORS[0];
    w.players.set(spec.id, {
      id: spec.id, name: spec.name, isBot: spec.isBot, color,
      alive: true, gold: CONFIG.economy.startGold, castleId: null, eliminatedTick: null, cause: null, killedBy: null,
      rank: null, allies: new Set(), tradeOpen: new Set(), passage: new Set(), reserve: 0, goldCap: CONFIG.economy.treasuryPerCastle[0], castleBans: [], raidAlertAt: -1e9, pattern: 0, pactTo: null, pactUntil: 0, traitorUntil: 0, lastMarch: -1e9, personality: spec.personality ?? null, home: null,
      stats: { built: {}, soldiersProduced: 0, soldiersKilled: 0, castleSpot: null, firstFallTick: null, goldEarned: 0, castlesTaken: 0, townsTaken: 0, tradeGold: 0, lootGold: 0, grainGold: 0, goldRecruit: 0, goldUpkeep: 0, goldOverflow: 0, soldiersDeserted: 0, trespasses: 0 },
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
      if (this.neutrals && this.freePlacement) placeStartTowns(w);
      assignColors(w);
      w.phase = 'play';
    }
    const dt = 1 / CONFIG.tickRate;
    moveArmies(w, dt);
    resolveContacts(w);
    stepSieges(w, dt);
    stepBattles(w, dt);
    stepCastleFire(w, dt);
    stepTowers(w, dt);
    stepTrade(w, dt);
    stepCarts(w, dt);
    stepRoads(w);
    stepWorksites(w, dt);
    stepTowns(w, dt);
    stepEconomy(w, dt);
    stepReserve(w, dt);
    stepFire(w);
    stepDiplomacy(w);
    for (const [id, a] of w.armies) if (a.dead || a.count <= 0) w.armies.delete(id);
    checkVictory(w);
    checkDomination(w);
    checkScoreVictory(w);
  }

  viewFor(pid: PlayerId, events?: GameEvent[]): WorldView {
    return buildView(this.world, pid, events);
  }
}
