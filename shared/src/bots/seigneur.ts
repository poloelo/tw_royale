// Bot de la refonte « Lieux, colonnes et châteaux » (docs/rework.md), version minimale (étape 1). Il voit la même vue
// filtrée qu'un humain, avec ses limites (attention, délai de réaction, un ordre toutes les quelques secondes :
// `bots.human`), et n'envoie que des levées, aux mêmes pourcentages que l'interface.
// - Il garde une part de ses hommes dans chaque lieu (`lieux.bots.keep`) : il n'envoie jamais plus que le plus grand
//   pourcentage qui la respecte.
// - Il défend un de ses lieux attaqué s'il perd, depuis ses lieux voisins.
// - Il attaque le lieu le plus prenable à sa portée : neutre ou ennemi, s'il peut y envoyer `margin` × la défense
//   estimée (garnison vue, ou dernière vue plus ce qu'il a produit depuis), en tenant compte de la distance ; les lieux
//   du leader (nettement plus de lieux que la moyenne) passent devant.
// - Faute de cible, un lieu plein envoie la moitié de ses hommes vers celui des siens le plus proche de l'ennemi.
// - Chantiers (étape 3, `lieux.botWorks`), de temps en temps après la trêve : remparts aux lieux du front et près des
//   gués, caserne à l'arrière. Mêmes commandes et même vue qu'un humain.
// - Étape 4 (`lieux.botDiplo`) : un royaume cible suivi jusqu'au bout (`focus` s), un lieu manqué plusieurs fois laissé
//   un temps ; engins de siège bâtis dans un château et emmenés contre les lieux bien défendus ; diplomatie (pactes de
//   non-agression avec les voisins qui ne sont pas la cible, jamais avec un traître marqué ou récidiviste ni le
//   leader ; un partenaire devenu leader peut être trahi). Jamais d'attaque contre un royaume en paix avec lui.
import { CONFIG, type Difficulty, type LieuBotLimits } from '../config';
import type { BattleView, BuildingView, Command, WorldView } from '../messages';
import { Rng } from '../rng';
import { engineError, engineWaitView } from '../sim/engines';
import { spotScore } from '../sim/placement';
import { visionOf } from '../sim/buildings';
import { maxLevel, structureCost, structureEnabled } from '../sim/structures';
import { NEUTRAL, type EntityId, type LieuKind, type Personality, type PlayerId, type StructureKind, type Vec } from '../types';
import type { Terrain } from '../world/terrain';
import { nearestOnNet, nodeNear, type RoadNet } from '../world/roadNet';
import type { Bot } from './bot';
import { HumanLayer } from './human';
import { followsInfluence } from '../sim/rally';
import { cellCenter, frontierCell, terrainBlocked, wallPayers, wallShapeError } from '../sim/wall';

type Lieu = BuildingView & { kind: LieuKind };
const LIEUX = new Set<string>(['village', 'bourg', 'ville', 'fort', 'castle']);
const isLieu = (b: BuildingView): b is Lieu => LIEUX.has(b.kind);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Château d'un autre royaume protégé par la trêve des châteaux (`lieux.castleTruce`, vu dans la vue). */
/** Ni château sous la trêve des châteaux, ni village d'un royaume (il suit l'influence, `lieux.rally`) : pas une
 *  cible d'attaque. */
/** Rework « routes » : village déjà en feu (pillé), rien à y gagner pour l'instant. */
const burning = (b: BuildingView) => (b.burning ?? 0) > 0;

const shielded = (view: WorldView, b: { kind: string; owner: PlayerId }) => (b.kind === 'castle' && b.owner !== NEUTRAL && (view.castleTruce ?? 0) > 0) || followsInfluence(b);

export class SeigneurBot implements Bot {
  readonly journal: { t: number; text: string }[] = [];
  readonly decisions: Record<string, number> = {};
  readonly human: HumanLayer;
  protected limits: LieuBotLimits;
  protected rng: Rng;
  protected started = false;
  /** Dernière garnison vue de chaque lieu d'un royaume (et quand). */
  protected seen = new Map<EntityId, { g: number; t: number }>();
  /** Dernière levée vers chaque cible (s) : on ne la redécide pas aussitôt. */
  protected sentTo = new Map<EntityId, number>();
  protected now = 0;
  /** Dernier ordre de chantier (s). */
  protected lastWorks = -1e9;
  /** Dernière décision diplomatique (s). */
  protected lastDiplo = -1e9;
  /** Royaume cible et jusqu'à quand (s). */
  protected focusOn: { pid: PlayerId; until: number } | null = null;
  /** Levées vers chaque lieu qui n'est pas à nous (nombre, première). */
  protected tries = new Map<EntityId, { n: number; t: number }>();
  /** Dernière grande levée contre un château (`grandEvery`), depuis le début de son rassemblement. */
  protected lastGrand = -1e9;
  /** Portée contre un château (grande levée, rassemblement) : `reach`, × `botFinish.reachMult` quand il ne reste que
   *  `botFinish.alive` royaumes ou moins (on achève le dernier rival, même loin). Recalculée à chaque décision. */
  protected castleReach = 0;
  /** Rassemblement en cours contre un château : lieu de rassemblement, vagues à faire partir (s, lieux, part), début et
   *  heure limite (s). Ses lieux ne servent à rien d'autre en attendant. */
  protected gather: { target: EntityId; rally: EntityId; start: number; until: number; waves: { at: number; from: EntityId[]; pct: number }[]; coalition?: boolean } | null = null;
  /** Royaumes en paix avec nous (alliés ou pacte de non-agression), et le leader, recalculés à chaque décision. */
  protected peace = new Set<PlayerId>();
  protected leader: PlayerId | null = null;
  /** Colonnes des autres royaumes vues récemment (dernier effectif, quand) : hommes estimés de chacun (`botThreat`). */
  protected cols = new Map<EntityId, { owner: PlayerId; count: number; x: number; y: number; t: number; px: number; py: number; pt: number }>();
  /** Coalition (proposition 3) : dernière levée lancée avec chaque château du leader (s). */
  protected joinedAt = new Map<EntityId, number>();
  /** Royaume qui masse des hommes près d'un de nos châteaux, et jusqu'à quand (s) ; dernière réaction par château. */
  protected threat: { pid: PlayerId; until: number; why: string } | null = null;
  protected threatAt = new Map<EntityId, number>();
  protected get threatPid(): PlayerId | null { return this.threat?.pid ?? null; }
  /** Propositions déjà répondues (genre:royaume → quand). */
  protected answered = new Map<string, number>();
  /** Pactes en cours (partenaire → vu actif) et fin du dernier pacte avec chacun (`botDiplo.napCooldown`). */
  protected napSeen = new Set<PlayerId>();
  protected napEnded = new Map<PlayerId, number>();
  /** Plus grand nombre de lieux vu pour chaque royaume. */
  protected peak = new Map<PlayerId, number>();

  /** Placement : moment du choix (s depuis le début du placement), goût pour chaque emplacement, tirage à part (le
   *  reste de la partie garde ses tirages). */
  protected pickAt: number | null = null;
  protected taste: number[] = [];
  protected placeRng: Rng;

  constructor(readonly id: PlayerId, protected terrain: Terrain, seed: number, readonly personality: Personality, readonly difficulty: Difficulty = 'normal') {
    this.rng = new Rng(seed);
    this.placeRng = new Rng((seed * 31) ^ 0x9a1ace);
    this.limits = CONFIG.lieux.bots[difficulty];
    this.human = new HumanLayer(id, this.rng, difficulty, (p) => p === id);
  }

  /** Réseau de routes de la carte (rework « routes », vu de tous) : null, pas de réseau. */
  net: RoadNet | null = null;
  /** Rework « routes » : composante de chaque nœud du réseau privé des forts et châteaux des autres (-1 : un de ceux-là),
   *  recalculée à chaque décision. En attendant le nouveau bot (étape 4), le bot ne vise que ce qu'il peut atteindre. */
  protected comp: Int32Array | null = null;
  protected blocked = new Set<number>();
  /** Composantes de départ de chacun de ses lieux (pour une décision). */
  protected compsOf = new Map<EntityId, number[]>();
  protected compsTo = new Map<EntityId, number[]>();
  protected nodeOf = new Map<EntityId, number>();

  protected computeReach(view: WorldView) {
    const net = this.net;
    if (!net) { this.comp = null; return; }
    this.blocked = new Set();
    for (const b of view.buildings) if ((b.kind === 'fort' || b.kind === 'castle') && b.owner !== this.id) { const n = this.node(b); if (n >= 0) this.blocked.add(n); }
    const comp = new Int32Array(net.nodes.length).fill(-1);
    let c = 0;
    for (let s = 0; s < net.nodes.length; s++) {
      if (comp[s] >= 0 || this.blocked.has(s)) continue;
      comp[s] = c;
      const open = [s];
      while (open.length) {
        const u = open.pop()!;
        for (const e of net.adj[u]) { const E = net.edges[e], v = E.a === u ? E.b : E.a; if (comp[v] < 0 && !this.blocked.has(v)) { comp[v] = c; open.push(v); } }
      }
      c++;
    }
    this.comp = comp;
    this.compsOf.clear();
    this.compsTo.clear();
  }

  protected node(b: { id: EntityId; x: number; y: number }): number {
    let n = this.nodeOf.get(b.id);
    if (n === undefined) { n = this.net ? nodeNear(this.net, b.x, b.y, 3) : -1; this.nodeOf.set(b.id, n); }
    return n;
  }

  /** Composantes d'où part une armée ou un lieu à soi. */
  protected compsAt(p: { x: number; y: number; id?: EntityId }): number[] {
    const net = this.net!, comp = this.comp!;
    // un id négatif : une armée (elle bouge, son nœud ne se garde pas d'une décision à l'autre)
    const n = p.id !== undefined && p.id >= 0 ? this.node({ id: p.id, x: p.x, y: p.y }) : nodeNear(net, p.x, p.y, 3);
    if (n >= 0) return comp[n] >= 0 ? [comp[n]] : net.adj[n].map((e) => { const E = net.edges[e]; return comp[E.a === n ? E.b : E.a]; }).filter((k) => k >= 0);
    const q = nearestOnNet(net, p.x, p.y, CONFIG.routes.snap);
    if (!q) return [];
    const E = net.edges[q.edge];
    return [comp[E.a], comp[E.b]].filter((k) => k >= 0);
  }

  /** Peut-on aller de `from` (un de ses lieux, ou une armée) à `to` par la route ? (Toujours, sans réseau.) */
  protected reaches(from: { x: number; y: number; id?: EntityId }, to: { id: EntityId; x: number; y: number }): boolean {
    if (!this.net || !this.comp) return true;
    const net = this.net, comp = this.comp;
    let targets = this.compsTo.get(to.id);
    if (!targets) {
      const t = this.node(to);
      targets = t < 0 ? [] : comp[t] >= 0 ? [comp[t]] : net.adj[t].map((e) => { const E = net.edges[e]; return comp[E.a === t ? E.b : E.a]; });
      this.compsTo.set(to.id, targets);
    }
    if (!targets.length) return true;
    let src = from.id !== undefined ? this.compsOf.get(from.id) : undefined;
    if (!src) { src = this.compsAt(from); if (from.id !== undefined) this.compsOf.set(from.id, src); }
    return src.some((k) => targets.includes(k));
  }

  /** Journal des mesures : raison de chaque commande décidée (la dernière phrase de `log` pendant la décision). */
  readonly why = new WeakMap<Command, string>();
  protected lastWhy = '';
  /** Journal : catégorie de chaque commande (château visé, fort sur la route, défense nécessaire, opportunité…). */
  readonly motifs = new WeakMap<Command, string>();
  protected lastMotif = '';
  /** Journal : rang du royaume (leader, dans les premiers), vu par le bot ; vide pour l'ancien bot. */
  status(): string { return ''; }
  /** Dernière vue perçue (pour `explain`) et pourquoi le royaume cible a été choisi. */
  protected lastView: WorldView | null = null;
  /** Dernière prise d'un de nos lieux par chaque royaume (s de partie) : murs quand on se sent menacé. */
  /** Dernière perte d'un de leurs lieux (s). */
  protected lostAt = -Infinity;
  protected focusWhy = '';

  protected note(k: string) { this.decisions[k] = (this.decisions[k] ?? 0) + 1; }
  protected log(text: string) {
    this.lastWhy = text;
    if (this.journal.length < 400) this.journal.push({ t: Math.round(this.now), text });
  }

  think(raw: WorldView): Command[] {
    this.now = raw.tick / CONFIG.tickRate;
    if (raw.phase === 'placement') return this.place(raw);
    if (!raw.me.alive || raw.phase !== 'play') return [];
    if (!this.started) { this.human.learn(raw); this.started = true; }
    for (const b of raw.buildings) if (b.owner !== this.id && b.owner !== NEUTRAL && b.garrison >= 0) this.seen.set(b.id, { g: b.garrison, t: this.now });
    for (const e of raw.events) if ((e.e === 'captured' || e.e === 'rallied') && e.from === this.id) this.lostAt = this.now;
    this.rememberColumns(raw);
    const view = this.human.perceive(raw);
    this.lastView = view;
    if (!this.human.busy) {
      this.lastWhy = '';
      this.lastMotif = '';
      const cmds = this.decide(view);
      for (const c of cmds) { this.why.set(c, this.lastWhy); if (this.lastMotif) this.motifs.set(c, this.lastMotif); }
      this.human.plan(cmds, view);
    }
    return this.human.release(view, this.now);
  }

  // ------------------------------------------------------------------ placement

  /** Placement : à un moment tiré dans `placement.botDelay` s, le meilleur emplacement restant (score commun plus un
   *  goût personnel tiré pour chaque emplacement) ; une fois choisi, il n'en change plus. */
  protected place(view: WorldView): Command[] {
    const P = CONFIG.lieux.placement;
    if (!view.spots.length || view.spots.some((s) => s.by === this.id)) return [];
    if (this.pickAt === null) {
      this.pickAt = P.botDelay[0] + this.placeRng.next() * (P.botDelay[1] - P.botDelay[0]);
      this.taste = view.spots.map(() => this.placeRng.next() * P.botTaste);
    }
    const elapsed = P.seconds - view.placementLeft / CONFIG.tickRate;
    if (elapsed < this.pickAt) return [];
    let best = -1, score = -Infinity;
    view.spots.forEach((s, i) => {
      if (s.by !== null) return;
      const v = spotScore(s) + (this.taste[i] ?? 0);
      if (v > score) { score = v; best = i; }
    });
    if (best < 0) return [];
    this.note('placement');
    return [{ t: 'pickSpot', spot: best }];
  }

  // ------------------------------------------------------------------ estimations

  /** Engins de siège : selon la difficulté, et s'ils existent dans cette partie (`engine.enabled`). */
  protected get useEngines(): boolean {
    return this.limits.engines && CONFIG.lieux.engine.enabled;
  }

  /** Plus grand pourcentage d'envoi qui garde la part voulue des hommes dans le lieu. */
  protected maxPct(b: Lieu, keepOther = this.limits.keep): number {
    const keep = b.kind === 'castle' ? this.limits.castleKeep : keepOther;
    const ok = CONFIG.lieux.sendPercents.filter((p) => p <= (1 - keep) * 100 + 1e-9);
    return ok.length ? ok[ok.length - 1] : 0;
  }

  /** Garnison estimée d'un lieu : vue, ou dernière vue plus sa production depuis (au plus son plafond). */
  protected garrisonOf(b: Lieu): number {
    if (b.garrison >= 0) return b.garrison;
    const s = this.seen.get(b.id), stats = CONFIG.lieux.kinds[b.kind];
    if (!s) return stats.cap * 0.6;
    return Math.min(stats.cap, s.g + stats.production * (this.now - s.t));
  }

  /** Hommes à envoyer pour prendre un lieu à `d` u : défense estimée à l'arrivée × marge. */
  protected need(b: Lieu, d: number): number {
    const stats = CONFIG.lieux.kinds[b.kind];
    const travel = d / CONFIG.speed.base;
    const g = b.owner === NEUTRAL ? b.garrison : Math.min(stats.cap, this.garrisonOf(b) + stats.production * travel);
    return Math.ceil(g * (b.defense ?? stats.defense) * this.limits.margin) + 1;
  }

  // ------------------------------------------------------------------ décision

  protected decide(view: WorldView): Command[] {
    const mine = view.buildings.filter((b): b is Lieu => isLieu(b) && b.owner === this.id);
    this.computeReach(view);
    if (!mine.length) return this.idleColumns(view);
    this.leader = this.leaderOf(view);
    this.castleReach = this.castleReachOf(view);
    const self = view.players.find((p) => p.id === this.id);
    this.peace = new Set(view.players.filter((p) => p.id !== this.id && ((self?.allies.includes(p.id) ?? false) || (p.nap ?? 0) > 0)).map((p) => p.id));
    if (this.focusOn && (this.now > this.focusOn.until || this.peace.has(this.focusOn.pid) || !view.players.some((p) => p.id === this.focusOn!.pid && p.alive))) this.focusOn = null;
    if (this.threat && (this.now > this.threat.until || this.peace.has(this.threat.pid) || !view.players.some((p) => p.id === this.threat!.pid && p.alive))) this.threat = null;
    const diplo = this.diplomacy(view, mine);
    if (diplo) return [diplo];
    // une colonne restée sans ordre (tous nos lieux encerclés : elle ne peut rentrer nulle part)
    const idle = this.idleColumns(view);
    if (idle.length) return idle;
    const walled = this.walledColumns(view, mine);
    if (walled.length) return walled;
    let free = mine.filter((b) => b.battle === undefined && b.garrison >= 1);
    // hommes déjà en route vers chaque cible
    const inbound = new Map<EntityId, number>();
    for (const a of view.armies) if (a.owner === this.id && a.target?.t === 'building') inbound.set(a.target.id, (inbound.get(a.target.id) ?? 0) + a.count);

    const defend = this.defend(view, mine, free.filter((b) => !this.reserved(b.id)), inbound);
    if (defend) return [defend];
    const threatened = this.threatened(view, mine, free, inbound);
    if (threatened) return [threatened];
    const gathering = this.gathering(view, free, inbound);
    if (gathering) return [gathering];
    // le lieu de rassemblement et les sources des vagues à venir ne servent à rien d'autre
    if (this.gather) free = free.filter((b) => !this.reserved(b.id));
    const ban = this.ban(view, mine, inbound);
    if (ban) return [ban];
    const join = this.joinAttack(view, mine, free, inbound);
    if (join) return [join];
    const grand = this.grand(view, mine, free, inbound);
    if (grand) return [grand];
    const overflow = this.overflow(view, mine, free);
    if (overflow) return [overflow];
    const works = this.works(view, mine, free);
    if (works) return [works];
    const attack = this.attack(view, mine, free, inbound);
    if (attack) return [attack];
    const regroup = this.regroup(view, mine, free);
    return regroup ? [regroup] : [];
  }

  /** Une colonne sans ordre (sans cible ni trajet : plus aucun lieu, ou aucun où rentrer) va au lieu le plus prenable,
   *  le plus proche si aucun ne l'est. Sans cela, elle resterait plantée, et un royaume sans lieu ne serait jamais
   *  éliminé. */
  protected idleColumns(view: WorldView): Command[] {
    const self = view.players.find((p) => p.id === this.id);
    const peace = new Set(view.players.filter((p) => p.id !== this.id && ((self?.allies.includes(p.id) ?? false) || (p.nap ?? 0) > 0)).map((p) => p.id));
    const a = view.armies.find((o) => o.owner === this.id && o.battle === undefined && !o.target && (o.path?.length ?? 0) === 0);
    if (!a) return [];
    let best: { b: Lieu; score: number } | null = null;
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === this.id || peace.has(b.owner) || (b.owner !== NEUTRAL && view.truce > 0) || shielded(view, b) || burning(b) || !this.reaches({ x: a.x, y: a.y, id: -a.id }, b)) continue;
      const d = dist(a, b), need = this.need(b, d);
      const score = (need <= a.count ? 0 : 1e9) + need * (1 + d / 800);
      if (!best || score < best.score) best = { b, score };
    }
    if (!best) return [];
    this.note('colonne sans ordre');
    this.log(`colonne sans ordre : sa colonne ${a.id} part vers ${best.b.kind} ${best.b.id}`);
    return [{ t: 'redirect', armies: [a.id], target: { t: 'building', id: best.b.id } }];
  }

  /** Une colonne arrêtée au pied d'un mur trop solide pour elle (P1) rentre au plus proche de ses lieux (une fois par
   *  colonne : si elle ne peut pas, elle attend). */
  protected walledColumns(view: WorldView, mine: Lieu[]): Command[] {
    const a = view.armies.find((o) => o.owner === this.id && o.wallStop !== undefined && o.battle === undefined && !this.wallRecalled.has(o.id));
    if (!a) return [];
    this.wallRecalled.add(a.id);
    const home = mine.filter((b) => !b.encircled).sort((p, q) => dist(p, a) - dist(q, a))[0];
    if (!home) return [];
    this.note('colonne arrêtée par un mur');
    this.log(`colonne arrêtée par un mur : sa colonne ${a.id} (${a.count} h., brèche de ${a.wallStop}) rentre à ${home.kind} ${home.id}`);
    return [{ t: 'redirect', armies: [a.id], target: { t: 'building', id: home.id } }];
  }
  protected wallRecalled = new Set<EntityId>();

  /** Sources les plus proches d'une cible, à sa portée ; un seul pourcentage pour toutes (une seule levée). */
  protected plan(target: { x: number; y: number; id: EntityId }, need: number, free: Lieu[], first?: Lieu,
    sources = this.limits.sources, keep = this.limits.keep): { from: EntityId[]; pct: number } | null {
    let near = free.filter((b) => b.id !== target.id && dist(b, target) <= this.limits.reach && this.maxPct(b, keep) > 0 && this.reaches(b, target))
      .sort((a, b) => dist(a, target) - dist(b, target)).slice(0, sources);
    // une source imposée (le château de l'engin) passe en tête
    if (first) near = [first, ...near.filter((b) => b.id !== first.id)].slice(0, sources);
    for (const pct of CONFIG.lieux.sendPercents) {
      const from: EntityId[] = [];
      let sum = 0;
      for (const b of near) {
        if (pct > this.maxPct(b, keep)) continue;
        const n = Math.floor(b.garrison * pct / 100);
        if (n < 1) continue;
        from.push(b.id);
        sum += n;
        if (sum >= need && (!first || from[0] === first.id)) return { from, pct };
      }
    }
    return null;
  }

  /** Hommes qu'une levée vers `target` pourrait réunir au plus (mêmes sources et même part gardée que `plan`). */
  protected available(target: { x: number; y: number; id: EntityId }, free: Lieu[], sources = this.limits.sources, keep = this.limits.keep): number {
    return free.filter((b) => b.id !== target.id && dist(b, target) <= this.limits.reach && this.maxPct(b, keep) > 0 && this.reaches(b, target))
      .sort((a, b) => dist(a, target) - dist(b, target)).slice(0, sources)
      .reduce((n, b) => n + Math.floor(b.garrison * this.maxPct(b, keep) / 100), 0);
  }

  /** Ce que le bot vise en ce moment, pour l'observation d'une partie personnalisée (client) : lecture seule, sans
   *  effet sur ses décisions. Heures en s de partie. */
  observed() {
    return {
      difficulty: this.difficulty, reach: this.limits.reach, now: this.now, leader: this.leader,
      focus: this.focusOn ? { pid: this.focusOn.pid, until: this.focusOn.until, why: this.focusWhy } : null,
      gather: this.gather ? { target: this.gather.target, rally: this.gather.rally, until: this.gather.until } : null,
    };
  }

  /**
   * État d'esprit du bot, pour le journal des mesures (`shared/src/journal.ts`) : royaume cible et pourquoi, les trois
   * meilleures attaques envisagées (besoin, hommes réunissables, verdict) et le château ennemi le plus proche. Calculé
   * sur la dernière vue perçue, sans rien changer à ses décisions.
   */
  /** Portée contre un château : voir `castleReach`. */
  protected castleReachOf(view: WorldView): number {
    const F = CONFIG.lieux.botFinish, alive = view.players.filter((p) => p.alive).length;
    return this.limits.reach * (alive <= F.alive ? F.reachMult : 1);
  }

  explain(): Record<string, unknown> | null {
    const view = this.lastView;
    if (!view || !view.me.alive || view.phase !== 'play') return null;
    this.castleReach = this.castleReachOf(view);
    const L = this.limits, D = CONFIG.lieux.botDiplo;
    const name = (pid: PlayerId) => (pid === NEUTRAL ? 'neutre' : view.players.find((p) => p.id === pid)?.name ?? pid);
    const mine = view.buildings.filter((b): b is Lieu => isLieu(b) && b.owner === this.id);
    const free = mine.filter((b) => b.battle === undefined && b.garrison >= 1);
    const inbound = new Map<EntityId, number>();
    for (const a of view.armies) if (a.owner === this.id && a.target?.t === 'building') inbound.set(a.target.id, (inbound.get(a.target.id) ?? 0) + a.count);
    const leader = this.leader !== this.id ? this.leader : null;
    const castlesOf = new Map<PlayerId, number>();
    for (const b of view.buildings) if (b.kind === 'castle') castlesOf.set(b.owner, (castlesOf.get(b.owner) ?? 0) + 1);
    const lieuxOf = new Map(view.players.map((p) => [p.id, p.lieux]));
    const near = (b: { x: number; y: number }) => mine.reduce((d, m) => Math.min(d, dist(m, b)), Infinity);
    const r0 = (v: number) => Math.round(v);

    // attaques envisagées : tous les lieux à portée qui ne sont pas à nous, classés comme dans `attack`
    const options: { id: EntityId; sorte: string; maitre: string; distance: number; besoin: number; reunissables: number; score: number; verdict: string }[] = [];
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === this.id) continue;
      const d = near(b);
      if (d > L.reach) continue;
      const need = this.need(b, d) - (inbound.get(b.id) ?? 0);
      let bias = 1;
      if (b.owner === leader || b.owner === this.threatPid) bias *= L.leaderBias;
      if (b.owner === this.focusOn?.pid) bias *= D.focusBias * (b.kind === 'castle' ? D.castleBias : 1);
      if (b.kind === 'castle' && b.owner !== NEUTRAL && (castlesOf.get(b.owner) ?? 0) <= 1) bias *= D.lastCastleBias;
      if (b.owner !== NEUTRAL && (lieuxOf.get(b.owner) ?? 0) <= D.finishAt && (this.peak.get(b.owner) ?? 0) >= 2 * D.finishAt) bias *= D.finishBias;
      const avail = this.available(b, free);
      const tr = this.tries.get(b.id);
      let verdict = '';
      if (this.peace.has(b.owner)) verdict = 'en paix (allié ou pacte)';
      else if (b.owner !== NEUTRAL && view.truce > 0) verdict = 'trêve';
      else if (followsInfluence(b)) verdict = 'village qui suit son seigneur (ne se prend pas)';
      else if (shielded(view, b)) verdict = 'trêve des châteaux';
      else if (need <= 0) verdict = 'assez d’hommes déjà en route';
      else if (b.owner === NEUTRAL && b.battle !== undefined && !inbound.has(b.id)) verdict = 'neutre déjà attaqué par un autre';
      else if (tr && this.now - tr.t <= D.triesReset && tr.n >= D.tries) verdict = `abandonnée après ${tr.n} essais`;
      else if (this.now - (this.sentTo.get(b.id) ?? -1e9) < 8) verdict = 'levée envoyée il y a moins de 8 s';
      else if (avail < need) verdict = 'pas assez d’hommes';
      options.push({ id: b.id, sorte: b.kind, maitre: name(b.owner), distance: r0(d), besoin: Math.max(0, need), reunissables: avail, score: r0(Math.max(1, need) * (1 + d / 800) * bias), verdict });
    }
    options.sort((a, b) => a.score - b.score);
    const best = options.find((o) => o.verdict === '');
    for (const o of options) if (o.verdict === '') o.verdict = o === best ? 'retenue (meilleur score)' : `moins bonne que ${best!.sorte} ${best!.id}`;
    // les trois meilleures envisagées : sans les lieux en paix, la trêve, ni ceux vers qui assez d'hommes sont en route
    const attaques = options.filter((o) => !o.verdict.startsWith('en paix') && o.verdict !== 'trêve' && o.besoin > 0).slice(0, 3);

    // château ennemi le plus proche (d'un royaume qui n'est pas en paix avec nous, s'il y en a un)
    let chateau: Record<string, unknown> | null = null;
    const all = view.buildings.filter((b): b is Lieu => b.kind === 'castle' && b.owner !== this.id && b.owner !== NEUTRAL && isLieu(b));
    const castles = all.some((b) => !this.peace.has(b.owner)) ? all.filter((b) => !this.peace.has(b.owner)) : all;
    const c = castles.length ? castles.reduce((x, y) => (near(x) < near(y) ? x : y)) : null;
    if (c) {
      const d = near(c), g = this.garrisonOf(c), def = c.defense ?? CONFIG.lieux.kinds.castle.defense;
      // comme `grand` : besoin et engin depuis le lieu de rassemblement, hommes de tous les lieux à `gatherSeconds` de lui
      const plan = this.gatherPlan(c, free);
      const gn = plan ? this.gatherNeed(c, plan.rally, inbound) : null;
      const need = gn && !gn.engine ? gn.need : this.need(c, d) - (inbound.get(c.id) ?? 0);
      const needE = gn?.engine ? gn.need : null;
      const avail = plan?.total ?? 0;
      const tr = this.tries.get(c.id);
      const wait = L.grandEvery - (this.now - this.lastGrand);
      let decision: string;
      if (this.gather) decision = this.gather.target === c.id ? 'rassemblement en cours contre lui' : `rassemblement en cours contre le château ${this.gather.target}`;
      else if (this.peace.has(c.owner)) decision = 'renonce : en paix (allié ou pacte)';
      else if (view.truce > 0) decision = 'renonce : trêve';
      else if (shielded(view, c)) decision = 'renonce : trêve des châteaux';
      else if (d > this.castleReach) decision = `renonce : hors de portée (${r0(d)} u, portée ${r0(this.castleReach)})`;
      else if (need <= 0) decision = 'attaque : assez d’hommes déjà en route';
      else if (tr && this.now - tr.t <= D.triesReset && tr.n >= D.tries) decision = `renonce : ${tr.n} essais récents sans succès`;
      else if (avail < need && (needE === null || avail < needE)) decision = `renonce : pas assez d’hommes (besoin ${need}${needE !== null ? `, ${needE} avec un engin` : ''}, réunissables ${avail})`;
      else if (wait > 0) decision = `attend la prochaine grande levée (${r0(wait)} s)`;
      else decision = 'attaque possible (rassemblement puis grande levée)';
      chateau = {
        id: c.id, maitre: name(c.owner), distance: r0(d), garnison: r0(g), defense: Math.round(def * 100) / 100, force: r0(g * def),
        besoin: Math.max(0, need), besoin_avec_engin: needE, reunissables: avail, en_route: inbound.get(c.id) ?? 0,
        rassemblement: plan ? { lieu: plan.rally.id, sorte: plan.rally.kind, sources: plan.sources.length } : null,
        dernier_chateau: (castlesOf.get(c.owner) ?? 0) <= 1, decision,
        detail: this.gatherDetail(c, free),
      };
    }
    const men = mine.reduce((n, b) => n + Math.max(0, b.garrison), 0);
    return {
      cible: this.focusOn ? { royaume: name(this.focusOn.pid), pourquoi: this.focusWhy, encore_s: r0(this.focusOn.until - this.now) } : null,
      leader: leader ? name(leader) : null,
      menace: this.threat ? { royaume: name(this.threat.pid), quoi: this.threat.why, encore_s: r0(this.threat.until - this.now) } : null,
      hommes_en_garnison: r0(men), hommes_reunissables: r0(free.reduce((n, b) => n + Math.floor(b.garrison * this.maxPct(b) / 100), 0)),
      ordres_en_attente: this.human.busy,
      attaques, chateau,
    };
  }

  /** D'où viennent les hommes réunissables sur un château (journal) : tous nos lieux libres, la part gardée, puis
   *  l'ancienne règle (`reach`, distance de la source à la cible) et le rassemblement (`gatherSeconds`). */
  protected gatherDetail(c: Lieu, free: Lieu[]) {
    const L = this.limits;
    const send = (bs: Lieu[], keep: number) => bs.reduce((n, b) => n + Math.floor(b.garrison * this.maxPct(b, keep) / 100), 0);
    const others = free.filter((b) => b.id !== c.id);
    const inReach = others.filter((b) => dist(b, c) <= L.reach);
    return {
      lieux_libres: others.length,
      hommes_libres: others.reduce((n, b) => n + Math.max(0, b.garrison), 0),
      apres_part_gardee: send(others, L.grandKeep),
      lieux_a_portee: inReach.length,
      hommes_a_portee: inReach.reduce((n, b) => n + Math.max(0, b.garrison), 0),
      a_portee_apres_part_gardee: send(inReach, L.grandKeep),
      a_2_portees_apres_part_gardee: send(others.filter((b) => dist(b, c) <= 2 * L.reach), L.grandKeep),
      rassemblables: this.gatherPlan(c, free)?.total ?? 0,
    };
  }

  /** Lieu retenu par le rassemblement en cours (lieu de rassemblement ou source d'une vague à venir). */
  protected reserved(id: EntityId): boolean {
    const g = this.gather;
    return !!g && (g.rally === id || g.waves.some((w) => w.from.includes(id)));
  }

  protected levy(from: EntityId[], pct: number, target: EntityId, engine = false): Command {
    this.sentTo.set(target, this.now);
    return { t: 'levy', from, pct, target: { t: 'building', id: target }, ...(engine ? { engine: true } : {}) };
  }

  /** Colonnes des autres vues (`menOf`) : une colonne qui disparaît à l'intérieur de notre vue (entrée dans un lieu,
   *  morte) est oubliée tout de suite, sinon ses hommes compteraient deux fois ; sortie de notre vue, on la garde
   *  `botThreat.columnMemory` s. */
  protected rememberColumns(raw: WorldView) {
    const here = new Set<EntityId>();
    for (const a of raw.armies) {
      if (a.owner === this.id) continue;
      here.add(a.id);
      const o = this.cols.get(a.id);
      // position précédente, pour son cap (coalition) : renouvelée toutes les 2 s environ
      const prev = o && this.now - o.pt >= 2 ? { px: o.x, py: o.y, pt: o.t } : o ? { px: o.px, py: o.py, pt: o.pt } : { px: a.x, py: a.y, pt: this.now };
      this.cols.set(a.id, { owner: a.owner, count: a.count, x: a.x, y: a.y, t: this.now, ...prev });
    }
    const sees = (p: { x: number; y: number }) => raw.buildings.some((b) => b.owner === this.id && isLieu(b) && dist(b, p) < visionOf(b) * 0.9)
      || raw.armies.some((a) => a.owner === this.id && dist(a, p) < CONFIG.army.vision * 0.9);
    for (const [id, c] of this.cols) if (this.now - c.t > CONFIG.lieux.botThreat.columnMemory || (!here.has(id) && sees(c))) this.cols.delete(id);
  }

  /** Hommes estimés de chaque royaume, d'après ce que le bot a vu : garnisons (vues, ou dernière vue plus la
   *  production, ou, jamais vu, ce qu'il a pu recruter depuis le début de la partie, au plus son plafond) et colonnes vues depuis moins de `botThreat.columnMemory` s. */
  protected menOf(view: WorldView): Map<PlayerId, number> {
    const men = new Map<PlayerId, number>();
    const add = (pid: PlayerId, n: number) => men.set(pid, (men.get(pid) ?? 0) + n);
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === NEUTRAL) continue;
      // une garnison vue au-dessus du plafond (un rassemblement) le reste jusqu'à ce qu'on la revoie
      const s = this.seen.get(b.id);
      // un lieu jamais vu : ce qu'il a pu recruter depuis le début, au plus son plafond (l'intérieur d'un royaume
      // recrute jusqu'au plafond)
      const k = CONFIG.lieux.kinds[b.kind], unseen = Math.min(k.cap, CONFIG.lieux.startGarrison + k.production * Math.max(0, this.now));
      add(b.owner, b.owner === this.id ? Math.max(0, b.garrison) : b.garrison >= 0 ? b.garrison : !s ? unseen : s.g > k.cap ? s.g : this.garrisonOf(b));
    }
    for (const a of view.armies) if (a.owner === this.id) add(this.id, a.count);
    for (const c of this.cols.values()) add(c.owner, c.count);
    return men;
  }

  /** Le royaume qui a nettement plus d'hommes estimés que la moyenne des royaumes en vie (`botThreat.leaderAbove`,
   *  proposition 2)
   *  ou, sans `botThreat.byMen`, qui tient nettement plus de lieux, s'il y en a un. */
  protected leaderOf(view: WorldView): PlayerId | null {
    const alive = view.players.filter((p) => p.alive);
    if (CONFIG.lieux.botThreat.byMen) {
      const men = this.menOf(view);
      const mean = alive.reduce((s, p) => s + (men.get(p.id) ?? 0), 0) / Math.max(1, alive.length);
      const top = alive.reduce((m, p) => ((men.get(p.id) ?? 0) > (m ? men.get(m.id) ?? 0 : -1) ? p : m), null as (typeof alive)[number] | null);
      return top && (men.get(top.id) ?? 0) >= CONFIG.lieux.botThreat.leaderAbove * mean ? top.id : null;
    }
    const mean = alive.reduce((s, p) => s + p.lieux, 0) / Math.max(1, alive.length);
    const top = alive.reduce((m, p) => (p.lieux > (m?.lieux ?? -1) ? p : m), null as (typeof alive)[number] | null);
    return top && top.lieux >= CONFIG.lieux.leaderAbove * mean ? top.id : null;
  }

  /** Un royaume masse des hommes près d'un de nos châteaux (proposition 2) : colonnes et garnisons vues à moins de
   *  `botThreat.radius` u, au moins `minMen` et plus de `ratio` × sa garnison × sa défense. Le bot y envoie des renforts (jusqu'à égaler
   *  ces hommes), marque ce royaume comme menace (`mark` s) et cherchera la paix ailleurs (`diplomacy`). */
  protected threatened(view: WorldView, mine: Lieu[], free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    const T = CONFIG.lieux.botThreat;
    if (!T.enabled || view.truce > 0) return null;
    for (const c of mine) {
      if (c.kind !== 'castle' || c.battle !== undefined || c.encircled || (view.castleTruce ?? 0) > 0) continue;
      if (this.now - (this.threatAt.get(c.id) ?? -1e9) < T.every) continue;
      const by = new Map<PlayerId, number>();
      const add = (pid: PlayerId, n: number) => { if (pid !== this.id && pid !== NEUTRAL && !this.peace.has(pid)) by.set(pid, (by.get(pid) ?? 0) + n); };
      for (const a of view.armies) if (dist(a, c) <= T.radius) add(a.owner, a.count);
      for (const b of view.buildings) if (isLieu(b) && b.garrison >= 0 && dist(b, c) <= T.radius) add(b.owner, b.garrison);
      const def = c.defense ?? CONFIG.lieux.kinds.castle.defense, own = Math.max(0, c.garrison) + (inbound.get(c.id) ?? 0);
      let worst: { pid: PlayerId; men: number } | null = null;
      for (const [pid, men] of by) if (men >= T.minMen && men > T.ratio * own * def && (!worst || men > worst.men)) worst = { pid, men };
      if (!worst) continue;
      this.threatAt.set(c.id, this.now);
      const what = `${Math.round(worst.men)} hommes de ${worst.pid} à moins de ${T.radius} u du château ${c.id} (${Math.round(own)} × ${def.toFixed(2)})`;
      const who = view.players.find((p) => p.id === worst!.pid)?.name ?? worst.pid;
      this.threat = { pid: worst.pid, until: this.now + T.mark, why: what.replace(` de ${worst.pid} `, ` de ${who} `) };
      this.note('menace');
      const need = Math.ceil(worst.men / def - own);
      const src = free.filter((b) => b.id !== c.id && !this.reserved(b.id));
      const avail = this.available(c, src);
      const p = need > 0 && avail >= 1 ? this.plan(c, Math.min(need, avail), src) : null;
      if (!p) { this.log(`menace : ${what}, aucun renfort possible`); continue; }
      this.log(`menace : ${what}, renforts`);
      return this.levy(p.from, p.pct, c.id);
    }
    return null;
  }

  /** Un de nos lieux se bat et perd : renforts des voisins. */
  protected defend(view: WorldView, mine: Lieu[], free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    for (const b of mine) {
      // un lieu encerclé ne reçoit plus de renfort (jouabilité 2a)
      if (b.battle === undefined || b.encircled || this.now - (this.sentTo.get(b.id) ?? -1e9) < 15) continue;
      const bt = view.battles.find((x: BattleView) => x.id === b.battle);
      if (!bt) continue;
      const [us, them] = bt.a.lieu === b.id ? [bt.a, bt.b] : [bt.b, bt.a];
      const gap = them.count * 1.2 - (us.count + (inbound.get(b.id) ?? 0)) * (us.defense ?? 1);
      if (gap <= 0) continue;
      const p = this.plan(b, Math.ceil(gap / (us.defense ?? 1)), free);
      if (!p) continue;
      this.note('défense');
      this.log(`défend ${b.kind} ${b.id}`);
      return this.levy(p.from, p.pct, b.id);
    }
    return null;
  }

  /** Coalition (proposition 3), d'après ce que l'on voit seulement : la colonne d'un tiers (au moins
   *  `botCoalition.minColumn` hommes) dont le cap mène droit sur un château du leader, qu'elle atteint en moins de
   *  `horizon` s : nous y envoyons aussi des hommes, depuis tous nos lieux qui arrivent à `window` s près en même temps
   *  qu'elle (part gardée `grandKeep`), assez pour prendre le château après elle (au moins `minShare` du besoin). Une fois par château toutes les
   *  `every` s. */
  protected joinAttack(view: WorldView, mine: Lieu[], free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    const C = CONFIG.lieux.botCoalition;
    const leader = this.leader !== this.id ? this.leader : null;
    if (!C.enabled || !leader || this.peace.has(leader) || view.truce > 0 || (view.castleTruce ?? 0) > 0) return null;
    const castles = view.buildings.filter((b): b is Lieu => b.kind === 'castle' && isLieu(b) && b.owner === leader
      && this.now - (this.joinedAt.get(b.id) ?? -1e9) >= C.every && mine.some((m) => dist(m, b) <= this.castleReach));
    if (!castles.length) return null;
    for (const [, c] of this.cols) {
      if (c.owner === leader || c.owner === NEUTRAL || c.count < C.minColumn || this.now - c.t > 2 || c.t - c.pt < 0.5) continue;
      const vx = (c.x - c.px) / (c.t - c.pt), vy = (c.y - c.py) / (c.t - c.pt), v = Math.hypot(vx, vy);
      if (v < CONFIG.speed.base * 0.2) continue;
      for (const L of castles) {
        const dx = L.x - c.x, dy = L.y - c.y, d = Math.hypot(dx, dy);
        if (d < 1 || (vx * dx + vy * dy) / (v * d) < C.heading) continue;
        const eta = d / v;
        if (eta > C.horizon) continue;
        const src = free.filter((b) => !this.reserved(b.id) && Math.abs(dist(b, L) / CONFIG.speed.base - eta) <= C.window);
        const full = this.need(L, Math.min(...src.map((b) => dist(b, L)), Infinity)) - (inbound.get(L.id) ?? 0);
        const need = Math.max(Math.ceil(full - c.count), Math.ceil(full * C.minShare));
        if (need <= 0) continue;
        // tous nos lieux qui arrivent au bon moment, part gardée comme pour une grande levée
        const p = this.plan(L, need, src, undefined, src.length, this.limits.grandKeep);
        if (!p) continue;
        this.joinedAt.set(L.id, this.now);
        this.note('coalition');
        this.log(`coalition : la colonne de ${c.owner} (${c.count} h.) marche sur le château ${L.id} du leader ${leader}, nous aussi (${need} hommes)`);
        return this.levy(p.from, p.pct, L.id);
      }
    }
    return null;
  }

  /** Le lieu le plus prenable : besoin × distance, les lieux du leader devant. */
  protected attack(view: WorldView, mine: Lieu[], free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    const D = CONFIG.lieux.botDiplo;
    const leader = this.leader !== this.id ? this.leader : null;
    // engins prêts dans nos châteaux libres
    if (!this.focusOn && leader && view.truce <= 0 && !this.peace.has(leader)
      && view.buildings.some((b) => b.owner === leader && isLieu(b) && mine.some((m) => dist(m, b) <= this.limits.reach))) {
      this.focusOn = { pid: leader, until: this.now + this.limits.focus };
      this.focusWhy = 'le leader, à portée';
      this.log(`prend le leader ${leader} pour cible`);
    }
    const lieuxOf = new Map(view.players.map((p) => [p.id, p.lieux]));
    const castlesOf = new Map<PlayerId, number>();
    for (const b of view.buildings) if (b.kind === 'castle') castlesOf.set(b.owner, (castlesOf.get(b.owner) ?? 0) + 1);
    for (const p of view.players) this.peak.set(p.id, Math.max(this.peak.get(p.id) ?? 0, p.lieux));
    const engines = this.useEngines ? free.filter((b) => b.kind === 'castle' && b.engine === 0 && this.maxPct(b) > 0) : [];
    let best: { b: Lieu; score: number; plan: { from: EntityId[]; pct: number }; engine: boolean; need: number } | null = null;
    // coalition (proposition 3) : tant que nous ciblons le leader, son lieu le moins cher (hommes à envoyer)
    const C = CONFIG.lieux.botCoalition, onLeader = C.enabled && !!leader && this.focusOn?.pid === leader;
    let bestL: { b: Lieu; plan: { from: EntityId[]; pct: number }; need: number } | null = null;
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === this.id || this.peace.has(b.owner)) continue;
      if ((b.owner !== NEUTRAL && view.truce > 0) || shielded(view, b) || burning(b)) continue;
      if (this.now - (this.sentTo.get(b.id) ?? -1e9) < 8) continue;
      // un neutre que d'autres sont en train de prendre : on n'y va pas (il ne sera plus neutre à l'arrivée)
      if (b.owner === NEUTRAL && b.battle !== undefined && !inbound.has(b.id)) continue;
      const tr = this.tries.get(b.id);
      if (tr && this.now - tr.t > D.triesReset) this.tries.delete(b.id);
      else if (tr && tr.n >= D.tries) continue;
      let d = Infinity;
      for (const m of mine) d = Math.min(d, dist(m, b));
      if (d > this.limits.reach) continue;
      const need = this.need(b, d) - (inbound.get(b.id) ?? 0);
      if (need <= 0) continue;
      let bias = 1;
      if (b.owner === leader || b.owner === this.threatPid) bias *= this.limits.leaderBias;
      if (b.owner === this.focusOn?.pid) bias *= D.focusBias * (b.kind === 'castle' ? D.castleBias : 1);
      // son dernier château : le prendre fait tomber tout son royaume
      if (b.kind === 'castle' && b.owner !== NEUTRAL && (castlesOf.get(b.owner) ?? 0) <= 1) bias *= D.lastCastleBias;
      if (b.owner !== NEUTRAL && (lieuxOf.get(b.owner) ?? 0) <= D.finishAt && (this.peak.get(b.owner) ?? 0) >= 2 * D.finishAt) bias *= D.finishBias;
      let score = need * (1 + d / 800) * bias, engine = false, plan: { from: EntityId[]; pct: number } | null = null;
      // avec un engin : plus de remparts, 30 % de la garnison en moins, mais une marche plus lente
      const def = b.defense ?? CONFIG.lieux.kinds[b.kind].defense;
      if (engines.length && def >= D.engineDefense) {
        const e = engines.reduce((x, y) => (dist(x, b) < dist(y, b) ? x : y));
        const ed = dist(e, b);
        if (ed <= this.limits.reach) {
          const needE = this.needWithEngine(b, ed) - (inbound.get(b.id) ?? 0);
          if (needE <= need * (1 - D.engineGain)) {
            const sE = needE * (1 + ed / 800) * bias;
            if (!best || sE < best.score) {
              const pE = this.plan(b, needE, free, e);
              if (pE) { score = sE; engine = true; plan = pE; }
            }
          }
        }
      }
      if (onLeader && b.owner === leader && (!bestL || need < bestL.need)) {
        const pL = this.plan(b, need, free);
        if (pL) bestL = { b, plan: pL, need };
      }
      if (best && score >= best.score) continue;
      plan ??= this.plan(b, need, free);
      if (plan) best = { b, score, plan, engine, need };
    }
    let coalition = false;
    if (bestL && best && best.b.owner !== leader && bestL.need <= C.costMult * best.need) {
      best = { b: bestL.b, score: 0, plan: bestL.plan, engine: false, need: bestL.need };
      this.note('coalition');
      coalition = true;
    }
    if (!best) return null;
    const t = best.b;
    this.note(t.owner === NEUTRAL ? 'neutre' : t.owner === leader ? 'leader' : t.owner === this.focusOn?.pid ? 'cible' : 'ennemi');
    if (best.engine) this.note('engin');
    if (t.owner !== NEUTRAL && !this.focusOn) {
      this.focusOn = { pid: t.owner, until: this.now + this.limits.focus };
      this.focusWhy = `première attaque contre lui (${t.kind} ${t.id})`;
      this.log(`prend ${t.owner} pour cible`);
    }
    const tr = this.tries.get(t.id);
    this.tries.set(t.id, { n: (tr?.n ?? 0) + 1, t: tr?.t ?? this.now });
    this.log(`attaque ${t.kind} ${t.id} (${t.owner}) avec ${best.plan.pct} % de ${best.plan.from.length} lieu(x)${best.engine ? ' et un engin' : ''}${coalition ? ', coalition : le leader d’abord' : ''}`);
    return this.levy(best.plan.from, best.plan.pct, t.id, best.engine);
  }

  /** Part d'envoi du lieu de rassemblement : il ne garde que `keep` × son plafond (`castleKeep` pour un château). */
  protected rallyPct(r: Lieu): number {
    const keepMen = (r.kind === 'castle' ? this.limits.castleKeep : this.limits.keep) * CONFIG.lieux.kinds[r.kind].cap;
    const ok = CONFIG.lieux.sendPercents.filter((p) => r.garrison * (1 - p / 100) >= keepMen - 1e-9);
    return ok.length ? ok[ok.length - 1] : 0;
  }

  /**
   * Rassemblement possible contre un château : le lieu de rassemblement (notre ville ou château libre le plus proche
   * du château, s'il n'est pas à plus de `botGather.cityExtra` u de plus que notre lieu libre le plus proche ; sinon ce
   * lieu ; à portée), les sources (nos lieux libres à moins de `gatherSeconds` de marche de lui, part gardée `grandKeep`) et
   * les hommes qu'il pourrait lancer : les siens au-delà de sa garde, plus ceux des sources. Avec `want`, seulement les
   * sources les plus proches de lui qui suffisent à l'atteindre.
   */
  protected gatherPlan(c: Lieu, free: Lieu[], want = Infinity): { rally: Lieu; sources: { b: Lieu; pct: number; s: number }[]; total: number } | null {
    const L = this.limits;
    const spots = free.filter((b) => b.id !== c.id && !b.encircled && dist(b, c) <= (this.castleReach || L.reach));
    if (!spots.length) return null;
    // une ville ou un château plutôt qu'un village, s'il n'est pas beaucoup plus loin (moins de désertion pendant l'attente)
    const nearest = spots.reduce((x, y) => (dist(x, c) < dist(y, c) ? x : y));
    const big = spots.filter((b) => b.kind !== 'village' && dist(b, c) <= dist(nearest, c) + CONFIG.lieux.botGather.cityExtra);
    const rally = big.length ? big.reduce((x, y) => (dist(x, c) < dist(y, c) ? x : y)) : nearest;
    const sources: { b: Lieu; pct: number; s: number }[] = [];
    let total = Math.floor(rally.garrison * this.rallyPct(rally) / 100);
    const near = free.filter((b) => b.id !== rally.id && b.id !== c.id && !b.encircled)
      .map((b) => ({ b, pct: this.maxPct(b, L.grandKeep), s: dist(b, rally) / CONFIG.speed.base }))
      .filter((x) => x.s <= L.gatherSeconds && x.pct > 0 && Math.floor(x.b.garrison * x.pct / 100) >= 1)
      .sort((x, y) => x.s - y.s);
    for (const x of near) {
      if (total >= want) break;
      sources.push(x);
      total += Math.floor(x.b.garrison * x.pct / 100);
    }
    return { rally, sources, total };
  }

  /** Hommes à lancer contre `c` depuis le lieu de rassemblement, et s'il emmène son engin (château avec un engin prêt). */
  protected gatherNeed(c: Lieu, rally: Lieu, inbound: Map<EntityId, number>): { need: number; engine: boolean } {
    const d = dist(rally, c);
    const need = this.need(c, d) - (inbound.get(c.id) ?? 0);
    if (this.useEngines && rally.kind === 'castle' && rally.engine === 0) {
      const needE = this.needWithEngine(c, d) - (inbound.get(c.id) ?? 0);
      if (needE <= need * (1 - CONFIG.lieux.botDiplo.engineGain)) return { need: needE, engine: true };
    }
    return { need, engine: false };
  }

  /**
   * Grande levée contre un château ennemi, en deux temps (changement A) : au plus une toutes les `grandEvery` s, le
   * château le moins cher à prendre (son dernier château, celui du leader ou de notre cible devant), s'il suffit d'y
   * réunir tous nos lieux à moins de `gatherSeconds` de marche du lieu de rassemblement (notre lieu le plus proche du
   * château). Les sources partent vers lui en vagues (`botGather.step`), les plus loin d'abord, pour arriver ensemble ;
   * puis `launch` lance tout d'un coup.
   */
  protected grand(view: WorldView, mine: Lieu[], free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    const L = this.limits, D = CONFIG.lieux.botDiplo, G = CONFIG.lieux.botGather;
    if (this.gather || view.truce > 0 || (view.castleTruce ?? 0) > 0 || this.now - this.lastGrand < L.grandEvery) return null;
    const leader = this.leader !== this.id ? this.leader : null;
    const castlesOf = new Map<PlayerId, number>();
    for (const b of view.buildings) if (b.kind === 'castle') castlesOf.set(b.owner, (castlesOf.get(b.owner) ?? 0) + 1);
    type Grand = { b: Lieu; score: number; plan: NonNullable<ReturnType<SeigneurBot['gatherPlan']>>; need: number };
    let best: Grand | null = null;
    // coalition (proposition 3) : tant que nous ciblons le leader, ses châteaux à portée passent avant tous les autres
    const C = CONFIG.lieux.botCoalition, onLeader = C.enabled && !!leader && this.focusOn?.pid === leader;
    let bestL: Grand | null = null;
    for (const b of view.buildings) {
      if (b.kind !== 'castle' || !isLieu(b) || b.owner === this.id || b.owner === NEUTRAL || this.peace.has(b.owner)) continue;
      if (this.now - (this.sentTo.get(b.id) ?? -1e9) < 8) continue;
      const tr = this.tries.get(b.id);
      if (tr && this.now - tr.t <= D.triesReset && tr.n >= D.tries) continue;
      let d = Infinity;
      for (const m of mine) d = Math.min(d, dist(m, b));
      if (d > this.castleReach) continue;
      const all = this.gatherPlan(b, free);
      if (!all) continue;
      const { need } = this.gatherNeed(b, all.rally, inbound);
      if (need <= 0 || all.total < need) continue;
      // pas plus que le besoin et une marge : le surplus déserterait dans le lieu pris
      const plan = this.gatherPlan(b, free, need * G.surplus)!;
      let bias = 1;
      if (b.owner === leader || b.owner === this.threatPid) bias *= L.leaderBias;
      if (b.owner === this.focusOn?.pid) bias *= D.focusBias;
      if ((castlesOf.get(b.owner) ?? 0) <= 1) bias *= D.lastCastleBias;
      const score = need * (1 + d / 800) * bias;
      if (!best || score < best.score) best = { b, score, plan, need };
      if (onLeader && b.owner === leader && (!bestL || score < bestL.score)) bestL = { b, score, plan, need };
    }
    if (bestL && best !== bestL) { best = bestL; this.note('coalition'); }
    if (!best) return null;
    const t = best.b, { rally, sources } = best.plan;
    this.lastGrand = this.now;
    this.focusOn = { pid: t.owner, until: this.now + L.focus };
    this.focusWhy = `grande levée contre son château ${t.id}`;
    // vagues : chaque source part de sorte à arriver avec la plus lointaine (départs arrondis à `step` s)
    const far = Math.max(0, ...sources.map((x) => x.s));
    const waves = new Map<string, { at: number; from: EntityId[]; pct: number }>();
    for (const x of sources) {
      const at = this.now + Math.floor((far - x.s) / G.step) * G.step;
      const k = `${at}:${x.pct}`;
      if (!waves.has(k)) waves.set(k, { at, from: [], pct: x.pct });
      waves.get(k)!.from.push(x.b.id);
    }
    this.gather = {
      target: t.id, rally: rally.id, start: this.now, until: this.now + far + G.wait, coalition: onLeader && t.owner === leader,
      waves: [...waves.values()].sort((a, b) => a.at - b.at || b.pct - a.pct),
    };
    this.note('rassemblement');
    this.log(`rassemblement contre le château ${t.id} (${t.owner}${onLeader && t.owner === leader ? ', coalition contre le leader' : ''}) : ${sources.length} lieu(x) vers ${rally.kind} ${rally.id}, ${best.plan.total} hommes pour ${best.need}`);
    return this.gathering(view, free, inbound);
  }

  /** Rassemblement en cours : prochaine vague due, puis, quand toutes sont arrivées (ou au plus tard `until`), la levée
   *  depuis le lieu de rassemblement ; abandonné si le château n'est plus une cible ou le lieu plus à nous. */
  protected gathering(view: WorldView, free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    const g = this.gather;
    if (!g) return null;
    const t = view.buildings.find((b) => b.id === g.target), r = view.buildings.find((b) => b.id === g.rally);
    const stop = (why: string) => {
      this.gather = null;
      const tr = this.tries.get(g.target);
      this.tries.set(g.target, { n: (tr?.n ?? 0) + 1, t: tr?.t ?? this.now });
      this.note('rassemblement abandonné');
      this.log(`rassemblement contre le château ${g.target} abandonné : ${why}`);
      return null;
    };
    if (!t || !isLieu(t) || t.kind !== 'castle' || t.owner === this.id || t.owner === NEUTRAL || this.peace.has(t.owner)) return stop('le château n’est plus une cible');
    if (!r || !isLieu(r) || r.owner !== this.id || r.encircled) return stop('lieu de rassemblement perdu');
    const wave = g.waves[0];
    if (wave && wave.at <= this.now) {
      g.waves.shift();
      const from = wave.from.filter((id) => free.some((b) => b.id === id));
      if (!from.length) return this.gathering(view, free, inbound);
      this.log(`rassemblement : ${wave.pct} % de ${from.length} lieu(x) vers ${r.kind} ${r.id} (château ${t.id} ensuite${g.coalition ? ', coalition contre le leader' : ''})`);
      return { t: 'levy', from, pct: wave.pct, target: { t: 'building', id: r.id } };
    }
    if (wave) return null;
    // toutes les vagues sont parties : on attend qu'elles soient arrivées (ou `until`)
    const coming = view.armies.some((a) => a.owner === this.id && a.target?.t === 'building' && a.target.id === r.id);
    if (coming && this.now < g.until) return null;
    if (r.battle !== undefined) return this.now < g.until + CONFIG.lieux.botGather.wait ? null : stop('lieu de rassemblement attaqué');
    const { need, engine } = this.gatherNeed(t, r, inbound);
    const max = this.rallyPct(r);
    // la plus petite part qui suffit avec la marge, sinon tout ce qu'il peut lancer
    const pct = CONFIG.lieux.sendPercents.find((p) => p <= max && Math.floor(r.garrison * p / 100) >= need * CONFIG.lieux.botGather.surplus) ?? max;
    const n = Math.floor(r.garrison * pct / 100);
    if (need <= 0) { this.gather = null; return null; }
    // un peu court (désertion en attendant, garnison qui a grandi) : on y va quand même, la marge du besoin couvre
    if (pct <= 0 || n < need * CONFIG.lieux.botGather.launch) return stop(`${n} hommes réunis pour ${need}`);
    this.gather = null;
    const tr = this.tries.get(t.id);
    this.tries.set(t.id, { n: (tr?.n ?? 0) + 1, t: tr?.t ?? this.now });
    this.note('grande levée');
    if (engine) this.note('engin');
    this.log(`grande levée contre le château ${t.id} (${t.owner}) : ${pct} % de ${r.kind} ${r.id}, ${n} hommes pour ${need}${engine ? ' et un engin' : ''} (rassemblés en ${Math.round(this.now - g.start)} s)${g.coalition ? ', coalition contre le leader' : ''}`);
    return this.levy([r.id], pct, t.id, engine);
  }

  /** Ban (jouabilité 2b) : dès qu'il est prêt, vers le lieu le plus prenable qu'il suffit à prendre, un lieu déjà
   *  attaqué sans succès devant. */
  protected ban(view: WorldView, mine: Lieu[], inbound: Map<EntityId, number>): Command | null {
    if (!CONFIG.lieux.ban.enabled || (view.me.banIn ?? 1) > 0 || view.truce > 0) return null;
    const castles = mine.filter((b) => b.kind === 'castle' && b.battle === undefined && !b.encircled);
    if (!castles.length) return null;
    const leader = this.leader !== this.id ? this.leader : null;
    let best: { b: Lieu; c: Lieu; score: number } | null = null;
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === this.id || this.peace.has(b.owner)) continue;
      if (b.owner === NEUTRAL && b.battle !== undefined && !inbound.has(b.id)) continue;
      if (shielded(view, b) || burning(b)) continue;
      const c = castles.reduce((x, y) => (dist(x, b) < dist(y, b) ? x : y));
      const d = dist(c, b);
      if (d > this.limits.reach) continue;
      const need = this.need(b, d) - (inbound.get(b.id) ?? 0);
      if (need > CONFIG.lieux.ban.men) continue;
      let score = Math.max(1, need) * (1 + d / 800);
      if (b.owner === leader || b.owner === this.threatPid) score *= this.limits.leaderBias;
      if (b.owner === this.focusOn?.pid) score *= CONFIG.lieux.botDiplo.focusBias;
      if ((this.tries.get(b.id)?.n ?? 0) > 0) score *= CONFIG.lieux.botBan.triedBias;
      if (!best || score < best.score) best = { b, c, score };
    }
    if (!best) return null;
    this.note('ban');
    this.sentTo.set(best.b.id, this.now);
    this.log(`lève le ban vers ${best.b.kind} ${best.b.id} (${best.b.owner})`);
    return { t: 'ban', from: best.c.id, target: { t: 'building', id: best.b.id } };
  }

  /** Hommes à envoyer avec un engin : défense de la sorte (sans remparts), garnison à l'arrivée moins `engine.kill`. */
  protected needWithEngine(b: Lieu, d: number): number {
    const stats = CONFIG.lieux.kinds[b.kind];
    const travel = d / (CONFIG.speed.base * CONFIG.lieux.engine.slow);
    const g = b.owner === NEUTRAL ? b.garrison : Math.min(stats.cap, this.garrisonOf(b) + stats.production * travel);
    return Math.ceil(g * (1 - CONFIG.lieux.engine.kill) * stats.defense * this.limits.margin) + 1;
  }

  /** Un lieu plein sans cible envoie la moitié de ses hommes vers notre lieu le plus proche de l'ennemi qui a encore de
   *  la place sous son plafond. */
  protected regroup(view: WorldView, mine: Lieu[], free: Lieu[]): Command | null {
    const others = view.buildings.filter((b) => isLieu(b) && b.owner !== this.id);
    if (!others.length || mine.length < 2) return null;
    const front = (m: Lieu) => { let d = Infinity; for (const o of others) d = Math.min(d, dist(m, o)); return d; };
    // vers un lieu qui a de la place : au-dessus du plafond, les hommes désertent (`lieux.desertion`)
    const open = mine.filter((b) => !b.encircled && b.cap !== undefined && b.garrison < b.cap);
    if (!open.length) return null;
    const head = open.reduce((a, b) => (front(b) < front(a) ? b : a));
    const full = free.find((b) => b.id !== head.id && b.cap !== undefined && b.garrison >= CONFIG.lieux.regroupAt * b.cap && front(b) > front(head) + 100);
    if (!full || this.now - (this.sentTo.get(head.id) ?? -1e9) < 10) return null;
    this.note('regroupe');
    return this.levy([full.id], CONFIG.lieux.regroupPct, head.id);
  }

  /** Débordement (`lieux.botOverflow`) : un lieu qui dépasse son plafond d'au moins `minExcess` hommes envoie ce surplus
   *  (sinon il déserterait) vers le lieu de rassemblement en cours, ou vers notre lieu le plus proche d'un rival s'il
   *  est plus près de lui d'au moins `frontGain` u. Les attaques et les grandes levées y puisent ensuite. */
  protected overflow(view: WorldView, mine: Lieu[], free: Lieu[]): Command | null {
    const O = CONFIG.lieux.botOverflow;
    if (!O.enabled || mine.length < 2) return null;
    const rivals = view.buildings.filter((b) => isLieu(b) && b.owner !== this.id && b.owner !== NEUTRAL && !this.peace.has(b.owner));
    if (!rivals.length) return null;
    const front = (m: Vec) => { let d = Infinity; for (const o of rivals) d = Math.min(d, dist(m, o)); return d; };
    const rally = this.gather ? mine.find((b) => b.id === this.gather!.rally) : undefined;
    const head = rally ?? mine.filter((b) => !b.encircled).reduce<Lieu | null>((a, b) => (!a || front(b) < front(a) ? b : a), null);
    if (!head) return null;
    let best: { b: Lieu; excess: number } | null = null;
    for (const b of free) {
      if (b.id === head.id || b.cap === undefined || this.reserved(b.id)) continue;
      const excess = b.garrison - b.cap;
      if (excess < O.minExcess || (!rally && front(b) < front(head) + O.frontGain)) continue;
      if (!best || excess > best.excess) best = { b, excess };
    }
    if (!best) return null;
    const pct = Math.min(100, Math.ceil((100 * best.excess) / best.b.garrison));
    this.note('déborde');
    this.log(`déborde : ${best.excess} hommes en trop de ${best.b.kind} ${best.b.id} vers ${head.kind} ${head.id}`);
    return this.levy([best.b.id], pct, head.id);
  }

  // ------------------------------------------------------------------ chantiers

  /** Distance au lieu le plus proche d'un autre royaume (neutres exclus). */
  protected frontDist(view: WorldView, p: Vec): number {
    let d = Infinity;
    for (const o of view.buildings) if (isLieu(o) && o.owner !== this.id && o.owner !== NEUTRAL && !this.peace.has(o.owner)) d = Math.min(d, dist(o, p));
    return d;
  }

  protected nearFord(p: Vec, r: number): boolean {
    return this.terrain.fords.some((f) => dist(f, p) < r);
  }

  /** Un château, un engin ou un aménagement, au plus un ordre toutes les `worksEvery` s, après la trêve. */
  protected works(view: WorldView, mine: Lieu[], free: Lieu[]): Command | null {
    if (view.truce > 0 || this.now - this.lastWorks < this.limits.worksEvery) return null;
    const order = this.raiseOrder(view, mine, free) ?? this.engineOrder(view, free) ?? this.wallOrder(view, mine) ?? this.structureOrder(view, free);
    if (order) this.lastWorks = this.now;
    return order;
  }

  /** Un second château (puis d'autres) quand le royaume grandit : le bourg ou la ville la plus loin du front. */
  protected raiseOrder(view: WorldView, mine: Lieu[], free: Lieu[]): Command | null {
    const R = CONFIG.lieux.raise, B = CONFIG.lieux.botRaise;
    const castles = mine.filter((b) => b.kind === 'castle').length;
    if (mine.some((b) => b.raise !== undefined)) return null;
    const want = mine.length < B.minLieux ? 1 : 2 + Math.floor((mine.length - B.minLieux) / B.perLieux);
    if (castles >= want || (view.me.raiseIn ?? 0) > 0) return null;
    const cost = view.me.nextCastle;
    let best: { b: Lieu; front: number } | null = null;
    for (const b of free) {
      if (!R.kinds.includes(b.kind) || b.encircled || b.garrison < cost) continue;
      const front = this.frontDist(view, b);
      if (!best || front > best.front) best = { b, front };
    }
    if (!best) return null;
    this.note('nouveau château');
    this.log(`élève ${best.b.kind} ${best.b.id} en château`);
    return { t: 'raiseCastle', at: best.b.id };
  }

  /** Remparts au front (et près des gués), caserne à l'arrière ; dans un emplacement vide, ou remparts au niveau 2. */
  protected structureOrder(view: WorldView, free: Lieu[]): Command | null {
    const W = CONFIG.lieux.botWorks;
    let best: { b: Lieu; slot: number; kind: StructureKind; score: number } | null = null;
    for (const b of free) {
      const slots = b.structures;
      if (!slots || (b.build ?? 0) > 0) continue;
      const cap = b.cap ?? CONFIG.lieux.kinds[b.kind].cap;
      const front = this.frontDist(view, b);
      const atFront = front < W.front || this.nearFord(b, W.fordNear);
      const atBack = front > W.back && (b.kind === 'castle' || b.kind === 'ville' || b.kind === 'bourg');
      const want: StructureKind | null = atFront ? 'remparts' : atBack ? 'caserne' : null;
      if (!want || !structureEnabled(want)) continue;
      const cur = slots.findIndex((x) => x?.kind === want);
      let slot = -1, level = 1;
      if (cur >= 0) {
        const s = slots[cur]!;
        // remparts II au château seulement
        if (want !== 'remparts' || b.kind !== 'castle' || s.next > 0 || s.level >= maxLevel(want)) continue;
        slot = cur; level = s.level + 1;
      } else {
        slot = slots.findIndex((x) => !x);
        if (slot < 0) continue;
      }
      const cost = structureCost(want, level);
      if (b.garrison - cost < W.spare * cap) continue;
      // les plus gros lieux d'abord, le front avant l'arrière
      const score = cap * (want === 'remparts' ? 2 : 1);
      if (!best || score > best.score) best = { b, slot, kind: want, score };
    }
    if (!best) return null;
    this.note(best.kind);
    this.log(`${best.kind} à ${best.b.kind} ${best.b.id}`);
    return { t: 'structure', at: best.b.id, slot: best.slot, kind: best.kind };
  }

  /** Mur de frontière (`lieux.botWall`, P2, décision de Paul du 2026-12-14) : murer avant de tomber, pas pendant.
   *  Quand ils n'ont perdu aucun lieu depuis `calmSeconds` s, face à un voisin qui a au moins `threat` fois leurs lieux
   *  et dont les terres touchent leur frontière à moins de `guard` u d'une de leurs villes ou d'un de leurs châteaux :
   *  ils murent ce tronçon seulement, à partir de la case la plus proche du lieu, de proche en proche le long de la
   *  frontière. Le lieu le plus exposé d'abord (château, puis le plus proche de l'ennemi). */
  protected wallOrder(view: WorldView, mine: Lieu[]): Command | null {
    const B = CONFIG.lieux.botWall, P = CONFIG.lieux.wall;
    const t = view.territory;
    if (!P.enabled || !t || view.truce > 0 || !mine.length || this.now - this.lostAt < B.calmSeconds) return null;
    const walled = new Set<number>();
    let have = 0;
    for (const w of view.walls) for (const c of w.cells) { walled.add(c); if (w.owner === this.id) have++; }
    const room = Math.min(B.maxCells, mine.length * B.perLieu - have);
    if (room < P.minCells) return null;
    const blocked = terrainBlocked(this.terrain);
    const n = t.n, me = t.ids.indexOf(this.id);
    if (me < 0) return null;
    // voisins plus gros, par terres
    const big = new Map<number, PlayerId>();
    for (const p of view.players) {
      if (!p.alive || p.id === this.id || this.peace.has(p.id) || p.lieux < mine.length * B.threat) continue;
      const k = t.ids.indexOf(p.id);
      if (k >= 0) big.set(k, p.id);
    }
    if (!big.size) return null;
    // cases de ma frontière (pas murées) qui touchent les terres d'un voisin plus gros
    const faces = new Map<number, number>();
    for (let c = 0; c < n * n; c++) {
      if (t.owner[c] !== me || walled.has(c) || !frontierCell(t, blocked, this.id, c)) continue;
      const i = c % n, j = Math.floor(c / n);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (i + di < 0 || i + di >= n || j + dj < 0 || j + dj >= n) continue;
        const o = t.owner[(j + dj) * n + i + di];
        if (big.has(o)) { faces.set(c, o); break; }
      }
    }
    if (!faces.size) return null;
    // les villes et châteaux que ces terres bordent, le plus exposé d'abord
    const guarded = mine.filter((b) => b.kind === 'ville' || b.kind === 'castle').map((b) => {
      const near = [...faces.keys()].filter((c) => dist(cellCenter(t, c), b) <= B.guard);
      const d = near.reduce((m, c) => Math.min(m, dist(cellCenter(t, c), b)), Infinity);
      return { b, near, d };
    }).filter((o) => o.near.length >= P.minCells).sort((p, q) => (p.b.kind === 'castle' ? 0 : 1) - (q.b.kind === 'castle' ? 0 : 1) || p.d - q.d);
    for (const { b, near } of guarded) {
      const stretch = new Set(near);
      let seed = -1, sd = Infinity;
      for (const c of near) { const d = dist(cellCenter(t, c), b); if (d < sd) { sd = d; seed = c; } }
      // de proche en proche le long de la frontière, devant ce lieu seulement
      const cells = [seed], got = new Set(cells);
      while (cells.length < room) {
        let next = -1, nd = Infinity;
        for (const c of cells) {
          const i = c % n, j = Math.floor(c / n);
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const q = (j + dj) * n + i + di;
            if (i + di < 0 || i + di >= n || !stretch.has(q) || got.has(q)) continue;
            const d = dist(cellCenter(t, q), b);
            if (d < nd) { nd = d; next = q; }
          }
        }
        if (next < 0) break;
        cells.push(next); got.add(next);
      }
      const pay = wallPayers(t, mine, this.id, cells, (o) => o.battle !== undefined);
      const afford = Math.floor(pay.have / B.keep / P.menPerCell);
      if (afford < cells.length) cells.length = Math.max(0, afford);
      if (cells.length < P.minCells) continue;
      if (wallShapeError(t, blocked, this.id, cells, (c) => walled.has(c))) continue;
      const foe = big.get(faces.get(seed)!)!;
      this.note('mur');
      this.log(`mur devant ${b.kind} ${b.id} face à ${foe} (${cells.length} cases)`);
      return { t: 'wall', cells };
    }
    return null;
  }

  /** Engin de siège dans un château libre, s'il garde assez d'hommes et qu'un lieu bien défendu est à sa portée. */
  protected engineOrder(view: WorldView, free: Lieu[]): Command | null {
    if (!this.useEngines) return null;
    const wait = engineWaitView(view);
    if (wait > 0) return null;
    // un engin à la fois : en chantier, prêt ou en route
    if (view.buildings.some((b) => b.owner === this.id && b.engine !== undefined && b.engine !== null)) return null;
    if (view.armies.some((a) => a.owner === this.id && a.engine)) return null;
    const W = CONFIG.lieux.botWorks, D = CONFIG.lieux.botDiplo, E = CONFIG.lieux.engine;
    for (const b of free) {
      if (b.kind !== 'castle' || engineError(b, this.id, wait, b.battle !== undefined)) continue;
      const cap = b.cap ?? CONFIG.lieux.kinds.castle.cap;
      if (b.garrison - E.cost < W.spare * cap) continue;
      const hard = view.buildings.some((o) => isLieu(o) && o.owner !== this.id && o.owner !== NEUTRAL && !this.peace.has(o.owner)
        && (o.defense ?? CONFIG.lieux.kinds[o.kind].defense) >= D.engineDefense && dist(o, b) <= this.limits.reach);
      if (!hard) continue;
      this.note('engin bâti');
      this.log(`engin de siège au château ${b.id}`);
      return { t: 'engine', at: b.id };
    }
    return null;
  }

  // ------------------------------------------------------------------ diplomatie

  /** Répond aux propositions reçues, puis, de temps en temps, trahit un partenaire devenu leader ou propose un traité. */
  protected diplomacy(view: WorldView, mine: Lieu[]): Command | null {
    if (!CONFIG.lieux.diplomacy.enabled) return null; // diplomatie coupée (partie personnalisée)
    const D = CONFIG.lieux.botDiplo;
    const players = new Map(view.players.map((p) => [p.id, p]));
    const self = players.get(this.id);
    if (!self) return null;
    for (const [k, t] of this.answered) if (this.now - t > 30) this.answered.delete(k);
    const alive = view.players.filter((p) => p.alive).length;
    const late = alive <= D.napAlive && alive < view.players.length;
    // royaumes dont nos colonnes vont attaquer un lieu : pas de paix avec eux (les colonnes devraient rentrer)
    const marching = new Set<PlayerId>();
    for (const a of view.armies) {
      if (a.owner !== this.id || a.target?.t !== 'building') continue;
      const id = a.target.id, b = view.buildings.find((o) => o.id === id);
      if (b && b.owner !== this.id && b.owner !== NEUTRAL) marching.add(b.owner);
    }
    // pactes finis depuis la dernière décision : on note quand (pas de nouveau pacte avec lui avant `napCooldown` s)
    for (const pid of [...this.napSeen]) if (!((players.get(pid)?.nap ?? 0) > 0)) { this.napSeen.delete(pid); this.napEnded.set(pid, this.now); }
    for (const p of view.players) if ((p.nap ?? 0) > 0) this.napSeen.add(p.id);
    const napCount = view.players.filter((p) => (p.nap ?? 0) > 0).length;
    const lieuxOf = (pid: PlayerId) => view.buildings.filter((b) => isLieu(b) && b.owner === pid);
    const near = (a: { x: number; y: number }[], b: { x: number; y: number }[]) => a.some((x) => b.some((y) => dist(x, y) <= D.napReach));
    // un voisin direct plus faible : on ne l'épargne pas
    const weakNeighbor = (p: (typeof view.players)[number]) => p.lieux < self.lieux && near(mine, lieuxOf(p.id));
    const cooling = (pid: PlayerId) => this.now - (this.napEnded.get(pid) ?? -1e9) < D.napCooldown;
    // réponses
    for (const o of view.me.offers) {
      if (o.kind !== 'nap') continue;
      const key = `${o.kind}:${o.from}`;
      if (this.answered.has(key)) continue;
      this.answered.set(key, this.now);
      const p = players.get(o.from);
      if (!p) continue;
      let why: string | null = null;
      if (p.id === this.leader) why = 'Vous êtes déjà trop puissant';
      else if (p.betrayals >= D.trust) why = 'Vous avez trahi trop souvent';
      else if (p.traitor) why = 'Vous portez encore la marque du traître';
      else if (o.kind === 'nap' && (p.id === this.focusOn?.pid || marching.has(p.id))) why = 'Nos armées sont déjà en marche contre vous';
      else if (o.kind === 'nap' && late) why = 'L’heure n’est plus aux traités';
      else if (o.kind === 'nap' && napCount >= D.maxNaps) why = 'Nous sommes déjà liés par un pacte';
      else if (o.kind === 'nap' && weakNeighbor(p)) why = 'Un voisin aussi faible n’a rien à nous offrir';
      else if (o.kind === 'nap' && cooling(p.id)) why = 'Notre dernier pacte vient à peine de finir';
      this.note(why ? 'refuse' : 'accepte paix');
      this.log(`${why ? 'refuse' : 'accepte'} ${o.kind} de ${o.from}${why ? ` : ${why}` : ''}`);
      return { t: 'answer', kind: o.kind, from: o.from, accept: !why, ...(why ? { reason: why } : {}) };
    }
    if (view.truce > 0 || this.now - this.lastDiplo < this.limits.diploEvery) return null;
    this.lastDiplo = this.now;
    const leader = this.leader !== this.id ? this.leader : null;
    // un partenaire qui masse ses hommes devant notre château (au moins `napBreakMen` vus à moins de `botThreat.radius`
    // u, plus de `botThreat.ratio` × sa garnison) : le pacte est rompu
    const T = CONFIG.lieux.botThreat;
    const massing = (pid: PlayerId) => mine.some((c) => {
      if (c.kind !== 'castle') return false;
      const men = view.armies.reduce((n, a) => n + (a.owner === pid && dist(a, c) <= T.radius ? a.count : 0), 0);
      return men >= D.napBreakMen && men > T.ratio * Math.max(0, c.garrison);
    });
    const menace = [...this.napSeen].find((pid) => (players.get(pid)?.nap ?? 0) > 0 && massing(pid));
    if (menace) {
      this.note('trahit');
      this.log(`rompt la paix avec ${menace}, qui masse ses hommes devant son château`);
      return { t: 'breakNap', with: menace };
    }
    // trahison : un partenaire devenu leader
    if (leader && (players.get(leader)?.lieux ?? 0) >= CONFIG.lieux.botDiplo.betrayAbove * self.lieux && this.rng.next() < this.limits.betray) {
      if ((players.get(leader)?.nap ?? 0) > 0) {
        this.note('trahit');
        this.log(`rompt la paix avec ${leader}, devenu trop puissant`);
        return { t: 'breakNap', with: leader };
      }
    }
    if (view.me.offersSent.length) return null;
    const ok = (p: (typeof view.players)[number]) => p.alive && p.id !== this.id && p.id !== leader && p.betrayals < D.trust && !p.traitor && !this.peace.has(p.id) && !weakNeighbor(p) && !cooling(p.id);
    // paix sur nos arrières : avec le plus fort voisin qui n'est pas notre cible, quand nous en avons une
    const naps = view.players.filter((p) => (p.nap ?? 0) > 0).length;
    // menacé (proposition 2) : la paix avec un autre voisin que celui qui masse ses hommes
    const front = this.focusOn?.pid ?? this.threat?.pid;
    if (front && naps < D.maxNaps && !late) {
      const pick = view.players.filter((p) => ok(p) && p.id !== front && p.id !== this.threat?.pid && !marching.has(p.id) && near(mine, lieuxOf(p.id)))
        .sort((a, b) => b.lieux - a.lieux)[0];
      if (pick) {
        this.note('propose paix');
        this.log(`propose la paix à ${pick.id}`);
        return { t: 'nap', to: pick.id };
      }
    }
    return null;
  }
}
