// Une partie : horloge, commandes, enchaînement des systèmes.
// Refonte « Lieux, colonnes et châteaux » (docs/rework.md) : une seule ressource, les hommes. Les anciens systèmes
// (or, réserve, charrettes, commerce, sièges à durée, tir des châteaux, tours, croissance des villes libres, intrusion,
// domination, score) sont débranchés : leurs fichiers restent, `step` ne les appelle plus.
import { clockMs } from './clock';
import { CONFIG } from '../config';
import { PLAYER_COLORS } from '../defs';
import type { Command, GameEvent, WorldView } from '../messages';
import { NEUTRAL, type Personality, type PlayerId } from '../types';
import { lieuSites } from '../world/lieux';
import { buildRoadNet } from '../world/roadNet';
import { stepSeats, stepVillageJoin } from './roadMove';
import { stepBridges, stepWagons } from './wagons';
import { startSpots, type Spot } from '../world/spots';
import type { Terrain } from '../world/terrain';
import { stepBattles } from './battles';
import { stepArrows } from './arrows';
import { ReplayRecorder } from './replay';
import { assignColors } from './colors';
import { moveColumns, resolveColumns } from './columns';
import { applyCommand } from './commands';
import { addLieu, checkEliminations, checkLastStanding, stepLieux } from './lieux';
import { stepEncirclement } from './encircle';
import { stepRally } from './rally';
import { stepBans } from './ban';
import { finishPlacement, pickSpot, placeStartCastle, placementLayout, spotPhaseTicks, startSpotsInfo } from './placement';
import { stepRoads } from './roads';
import { stepWorks } from './works';
import { stepWalls } from './wall';
import { stepEngines } from './engines';
import { stepTreaties } from './treaties';
import { createWorld, type World } from './state';
import { buildView, type ViewObserve } from './view';

export interface PlayerSpec { id: PlayerId; name: string; isBot: boolean; personality?: Personality | null }

export class Match {
  readonly world: World;
  /** L'accéléré de fin de partie (étape 5). */
  readonly replay: ReplayRecorder;
  private pending: { pid: PlayerId; cmd: Command }[] = [];

  /** `spots` : château de départ de chaque joueur, dans l'ordre des joueurs (par défaut `startSpots`, les mêmes que
   *  l'aperçu du menu). `neutrals: false` : pas de lieux neutres (tests). `placement: true` (createGame) : d'abord le
   *  placement (`lieux.placement`) parmi N + `extraSpots` emplacements, aux ticks négatifs ; sinon la partie commence
   *  aussitôt. La trêve dure `lieux.truce` s à partir du tick 0. */
  constructor(seed: number, players: PlayerSpec[], terrain?: Terrain, opts: { neutrals?: boolean; spots?: Spot[] | false; placement?: boolean } = {}) {
    const w = (this.world = createWorld(seed, terrain));
    w.placementEnds = 0;
    w.truceEnds = Math.round(CONFIG.lieux.truce * CONFIG.tickRate);
    w.castleTruceEnds = Math.round(CONFIG.lieux.castleTruce * CONFIG.tickRate);
    players.forEach((p) => this.addPlayer(p));
    const placing = opts.placement === true && opts.spots === undefined && spotPhaseTicks() > 0;
    if (placing) {
      const L = placementLayout(w.terrain, players.length, seed);
      if (opts.neutrals !== false && CONFIG.routes.enabled) w.roadNet = buildRoadNet(w.terrain, [...L.offered, ...L.sites], seed);
      if (opts.neutrals !== false) for (const s of L.sites) addLieu(w, NEUTRAL, s.kind, s.x, s.y);
      this.replay = new ReplayRecorder(w);
      w.spots = startSpotsInfo(w, L.offered);
      w.tick = -spotPhaseTicks();
      w.phase = 'placement';
      return;
    }
    const spots = opts.spots === false ? [] : opts.spots ?? startSpots(w.terrain, players.length, seed);
    const sites = opts.neutrals !== false ? lieuSites(w.terrain, spots, seed) : [];
    // le réseau de routes relie les châteaux et les lieux neutres (pas de réseau sans lieux neutres : mondes de test)
    if (opts.neutrals !== false && CONFIG.routes.enabled) w.roadNet = buildRoadNet(w.terrain, [...spots, ...sites], seed);
    players.forEach((p, i) => { if (spots[i]) placeStartCastle(w, p.id, spots[i].x, spots[i].y); });
    for (const s of sites) addLieu(w, NEUTRAL, s.kind, s.x, s.y);
    this.replay = new ReplayRecorder(w);
    assignColors(w);
    w.phase = 'play';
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
    // partie finie : plus rien ne se passe, et les événements du dernier tick ne doivent pas être relus (le client
    // continue d'appeler `step` et comptait à chaque fois la dernière prise : 984 châteaux pris sur 142 lieux)
    if (w.phase === 'over') { w.events = []; return; }
    w.tick++;
    w.events = [];
    if (w.phase === 'placement') {
      // placement : rien ne bouge, seuls les choix d'emplacement comptent
      for (const { pid, cmd } of this.pending) {
        const err = cmd.t === 'pickSpot' ? (w.players.has(pid) ? pickSpot(w, pid, cmd.spot) : 'Spectateur') : 'Attendez la fin du placement';
        if (err) w.events.push({ e: 'error', player: pid, msg: err });
      }
      this.pending = [];
      if (w.tick >= w.placementEnds) {
        finishPlacement(w);
        this.replay.record(w);
      }
      return;
    }
    for (const { pid, cmd } of this.pending) {
      const err = applyCommand(w, pid, cmd);
      if (err) w.events.push({ e: 'error', player: pid, msg: err });
    }
    this.pending = [];
    const dt = 1 / CONFIG.tickRate;
    const t = this.timed;
    t('colonnes', () => { moveColumns(w, dt); resolveColumns(w); });
    t('batailles', () => stepBattles(w, dt));
    t('flèches', () => stepArrows(w, dt));
    t('ponts', () => stepBridges(w));
    t('fiefs', () => stepSeats(w));
    t('villages', () => stepVillageJoin(w));
    t('charrettes', () => stepWagons(w, dt));
    t('lieux', () => stepLieux(w, dt));
    t('encerclement', () => stepEncirclement(w, dt));
    t('ralliement', () => stepRally(w));
    t('ban', () => stepBans(w));
    t('chantiers', () => stepWorks(w, dt));
    t('murs', () => stepWalls(w, dt));
    t('engins', () => stepEngines(w, dt));
    t('traités', () => stepTreaties(w));
    t('routes', () => { if (!w.roadNet) stepRoads(w); });
    for (const [id, a] of w.armies) if (a.dead || a.count <= 0) w.armies.delete(id);
    t('fin', () => { checkEliminations(w); checkLastStanding(w); });
    t('accéléré', () => this.replay.record(w));
  }

  /** Mesure des performances (`npm run perf`, client `?perf=1`) : temps cumulé (ms) de chaque phase du tick, si
   *  `profile` est posé ; sinon la phase tourne sans mesure. Ne change rien à la partie. */
  profile: Map<string, number> | null = null;
  private timed = (name: string, f: () => void) => {
    const p = this.profile;
    if (!p) { f(); return; }
    const t0 = clockMs();
    f();
    p.set(name, (p.get(name) ?? 0) + clockMs() - t0);
  };

  /** `observe` (partie personnalisée, observation) : tout voir, ou les garnisons exactes de tous les lieux. */
  viewFor(pid: PlayerId, events?: GameEvent[], observe?: ViewObserve): WorldView {
    return buildView(this.world, pid, events, observe);
  }
}
