// Une partie : horloge, commandes, enchaînement des systèmes.
// Refonte « Lieux, colonnes et châteaux » (docs/rework.md) : une seule ressource, les hommes. Les anciens systèmes
// (or, réserve, charrettes, commerce, sièges à durée, tir des châteaux, tours, croissance des villes libres, intrusion,
// domination, score) sont débranchés : leurs fichiers restent, `step` ne les appelle plus.
import { CONFIG } from '../config';
import { PLAYER_COLORS } from '../defs';
import type { Command, GameEvent, WorldView } from '../messages';
import { NEUTRAL, type Personality, type PlayerId } from '../types';
import { lieuSites } from '../world/lieux';
import { startSpots, type Spot } from '../world/spots';
import type { Terrain } from '../world/terrain';
import { stepBattles } from './battles';
import { ReplayRecorder } from './replay';
import { assignColors } from './colors';
import { moveColumns, resolveColumns } from './columns';
import { applyCommand } from './commands';
import { addLieu, checkEliminations, checkLastStanding, stepLieux } from './lieux';
import { stepRoads } from './roads';
import { stepWorks } from './works';
import { stepEngines } from './engines';
import { stepTreaties } from './treaties';
import { createWorld, type World } from './state';
import { buildView } from './view';

export interface PlayerSpec { id: PlayerId; name: string; isBot: boolean; personality?: Personality | null }

export class Match {
  readonly world: World;
  /** L'accéléré de fin de partie (étape 5). */
  readonly replay: ReplayRecorder;
  private pending: { pid: PlayerId; cmd: Command }[] = [];

  /** `spots` : château de départ de chaque joueur, dans l'ordre des joueurs (par défaut `startSpots`, les mêmes que
   *  l'aperçu du menu). `neutrals: false` : pas de lieux neutres (tests). La partie commence aussitôt (pas de
   *  placement) ; la trêve dure `lieux.truce` s. */
  constructor(seed: number, players: PlayerSpec[], terrain?: Terrain, opts: { neutrals?: boolean; spots?: Spot[] | false } = {}) {
    const w = (this.world = createWorld(seed, terrain));
    w.placementEnds = 0;
    w.truceEnds = Math.round(CONFIG.lieux.truce * CONFIG.tickRate);
    players.forEach((p) => this.addPlayer(p));
    const spots = opts.spots === false ? [] : opts.spots ?? startSpots(w.terrain, players.length, seed);
    players.forEach((p, i) => {
      const s = spots[i];
      if (!s) return;
      const c = addLieu(w, p.id, 'castle', s.x, s.y);
      c.garrison = CONFIG.lieux.startGarrison;
      const pl = w.players.get(p.id)!;
      pl.castleId = c.id;
      pl.home = { x: s.x, y: s.y };
      pl.stats.castleSpot = { x: s.x, y: s.y };
    });
    if (opts.neutrals !== false) for (const s of lieuSites(w.terrain, spots, seed)) addLieu(w, NEUTRAL, s.kind, s.x, s.y);
    assignColors(w);
    w.phase = 'play';
    this.replay = new ReplayRecorder(w);
    this.replay.record(w);
  }

  addPlayer(spec: PlayerSpec) {
    const w = this.world;
    // joueur humain : couleur fixée dès l'arrivée (la première libre, bleu vif d'abord), jamais réattribuée
    const taken = new Set([...w.players.values()].filter((p) => !p.isBot).map((p) => p.color));
    const color = spec.isBot ? PLAYER_COLORS[1 + (w.players.size % (PLAYER_COLORS.length - 1))] : PLAYER_COLORS.find((c) => !taken.has(c)) ?? PLAYER_COLORS[0];
    w.players.set(spec.id, {
      id: spec.id, name: spec.name, isBot: spec.isBot, color,
      alive: true, gold: 0, castleId: null, eliminatedTick: null, cause: null, killedBy: null,
      rank: null, allies: new Set(), naps: new Map(), betrayals: 0, tradeOpen: new Set(), passage: new Set(), reserve: 0, goldCap: 0, castleBans: [], raidAlertAt: -1e9, pattern: 0, pactTo: null, pactUntil: 0, traitorUntil: 0, lastMarch: -1e9, personality: spec.personality ?? null, home: null,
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
    const dt = 1 / CONFIG.tickRate;
    moveColumns(w, dt);
    resolveColumns(w);
    stepBattles(w, dt);
    stepLieux(w, dt);
    stepWorks(w, dt);
    stepEngines(w, dt);
    stepTreaties(w);
    stepRoads(w);
    for (const [id, a] of w.armies) if (a.dead || a.count <= 0) w.armies.delete(id);
    checkEliminations(w);
    checkLastStanding(w);
    this.replay.record(w);
  }

  viewFor(pid: PlayerId, events?: GameEvent[]): WorldView {
    return buildView(this.world, pid, events);
  }
}
