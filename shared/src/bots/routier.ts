// Bot du rework « routes et régiments » (docs/rework-routes.md §7, étape 4). Il hérite du bot des lieux
// (`SeigneurBot`) les limites humaines (attention, réaction, rythme : `HumanLayer`), le placement, la diplomatie et le
// journal ; il remplace la décision. Il voit la même vue filtrée qu'un humain et n'envoie que ses commandes (levée,
// nouvel ordre, pont brûlé, diplomatie). Un ordre par décision, dans cet ordre :
// - défendre : une armée ennemie qui vise un de ses forts ou son château et l'emporterait (d'après sa simulation de
//   l'assaut) : il brûle un pont qu'elle va franchir, l'intercepte avec une armée assez grosse qui arrive avant elle sur
//   sa route (la coupe si elle la touche sur sa longueur), sinon renforce le lieu depuis ce qui y arrive à temps ;
// - brûler un pont que va franchir une armée ennemie qui marche vers un de ses lieux ;
// - attaquer : le lieu au meilleur rapport valeur / hommes à envoyer, à portée par la route (trajet calculé comme celui
//   des armées : forts et châteaux des autres ne se traversent pas, ponts brûlés fermés ; un détour compte) : villages
//   neutres (une petite troupe), forts (ceux qui lui cachent des lieux sur la route valent plus), villages ennemis à
//   piller, châteaux après la trêve des châteaux ; avec une armée postée, une levée, ou en rassemblant d'abord dans son
//   lieu le plus proche de la cible ;
// - un fort plein envoie son surplus vers le front ; une armée postée sans ordre rentre au plus proche de ses lieux
//   (limite d'armées : forts + 2).
import { CONFIG, sizeSpeed, type Difficulty, type RouteBotLimits } from '../config';
import type { ArmyView, BuildingView, Command, WorldView } from '../messages';
import { contactMen } from '../sim/battles';
import { visionOf } from '../sim/buildings';
import { garrisonBonus } from '../sim/roadMove';
import { NEUTRAL, type EntityId, type LieuKind, type Personality, type PlayerId, type Vec } from '../types';
import { nearestOnNet, nodeNear } from '../world/roadNet';
import type { Terrain } from '../world/terrain';
import { SeigneurBot } from './seigneur';

type Lieu = BuildingView & { kind: LieuKind };
const LIEUX = new Set<string>(['village', 'bourg', 'ville', 'fort', 'castle']);
const isLieu = (b: BuildingView): b is Lieu => LIEUX.has(b.kind);
const hold = (b: { kind: string }) => b.kind === 'fort' || b.kind === 'castle';
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
const pathLen = (p: Vec[], from: Vec) => { let s = 0, q = from; for (const v of p) { s += dist(q, v); q = v; } return s; };
/** Secondes de marche pour `u` u de route (ramenées à la vitesse sur route) d'une armée de `men` hommes. */
const secs = (u: number, men: number) => u / (CONFIG.speed.base * sizeSpeed(Math.max(1, men)));

/** Flèches tirées par seconde par une garnison de `g` hommes (`routes.combat.arrows`), touches comprises. */
function arrowKills(g: number): number {
  const A = CONFIG.routes.combat.arrows;
  return g < 1 ? 0 : Math.min(A.max, A.base + g / A.perMen) * A.hit;
}

/**
 * Assaut de `att` hommes contre une garnison de `g` hommes d'un fort ou d'un château (front d'assaut fixe, garnison ×
 * `garrisonMult`, flèches si `armed` : un lieu d'un royaume, pas un neutre ; l'approche sous les flèches comprise).
 * Renvoie les survivants de l'attaquant, ou un nombre négatif (les défenseurs qui restent) s'il échoue.
 */
export function assault(att: number, g: number, armed: boolean, kind: LieuKind): number {
  const C = CONFIG.routes.combat, dt = 0.5, cap = CONFIG.lieux.kinds[kind].cap;
  let a = att, d = g;
  if (armed) a -= ((C.arrows.range[kind] ?? 0) / CONFIG.speed.base) * arrowKills(d);
  for (let t = 0; a > 0 && d > 0.5 && t < 900; t += dt) {
    const fa = contactMen(a, d, true), fd = contactMen(d, a, true);
    const kd = fa * C.kill * dt, ka = (fd * C.kill * garrisonBonus(d, cap) + (armed ? arrowKills(d) : 0)) * dt;
    d -= kd;
    a -= ka;
  }
  return d <= 0.5 ? Math.max(0, a) : -d;
}

/** Résultats de `assaultNeed` et `holdNeed` déjà calculés (garnison et survivants arrondis). */
const memo = new Map<string, number>();
function cached(key: string, f: () => number): number {
  let v = memo.get(key);
  if (v === undefined) {
    if (memo.size > 20000) memo.clear();
    v = f();
    memo.set(key, v);
  }
  return v;
}

/** Plus petit nombre d'hommes qui prend la garnison `g` avec au moins `keep` survivants. */
export function assaultNeed(g: number, armed: boolean, kind: LieuKind, keep: number): number {
  if (g < 0.5) return Math.max(1, Math.ceil(keep));
  const G = Math.round(g), K = Math.ceil(keep);
  return cached(`a${G}:${armed ? 1 : 0}:${kind}:${K}`, () => searchNeed(G, armed, kind, K));
}

function searchNeed(g: number, armed: boolean, kind: LieuKind, keep: number): number {
  let lo = 1, hi = 64;
  while (assault(hi, g, armed, kind) < keep && hi < 20000) hi *= 2;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (assault(m, g, armed, kind) >= keep) hi = m; else lo = m; }
  return hi;
}

/** Plus petite garnison qui tient contre `att` hommes. */
export function holdNeed(att: number, armed: boolean, kind: LieuKind): number {
  const A = Math.round(att);
  return cached(`h${A}:${armed ? 1 : 0}:${kind}`, () => searchHold(A, armed, kind));
}

function searchHold(att: number, armed: boolean, kind: LieuKind): number {
  let lo = 0, hi = 32;
  while (assault(att, hi, armed, kind) > 0 && hi < 20000) hi *= 2;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (assault(att, m, armed, kind) > 0) lo = m; else hi = m; }
  return hi;
}

/** Tas binaire (distance, nœud) pour Dijkstra. */
class Heap {
  private d: number[] = [];
  private n: number[] = [];
  get size() { return this.n.length; }
  push(d: number, n: number) {
    const D = this.d, N = this.n;
    let i = N.length;
    D.push(d); N.push(n);
    while (i > 0) { const p = (i - 1) >> 1; if (D[p] <= d) break; D[i] = D[p]; N[i] = N[p]; i = p; }
    D[i] = d; N[i] = n;
  }
  pop(): number {
    const D = this.d, N = this.n, top = N[0], ld = D.pop()!, ln = N.pop()!;
    if (N.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, md = ld;
        if (l < N.length && D[l] < md) { m = l; md = D[l]; }
        if (r < N.length && D[r] < md) { m = r; md = D[r]; }
        if (m === i) break;
        D[i] = D[m]; N[i] = N[m]; i = m;
      }
      D[i] = ld; N[i] = ln;
    }
    return top;
  }
}

interface Threat { army: ArmyView; to: Lieu; eta: number }
type FieldMuster = NonNullable<RoutierBot['muster']> & { at: { n: number; x: number; y: number } };
interface Option { b: Lieu; kind: 'take' | 'pillage'; need: number; value: number; t: number; score: number; verdict: string;
  /** Pourquoi cette cible (journal) : château visé, fort sur la route, fort qui menace notre château, opportunité. */
  motif: string }
/** Décapitation (`routes.bot.decap`) : le château visé, les forts qui barrent sa route (du château vers nous), les
 *  hommes qu'il faut pour le prendre et ce qu'on peut réunir. */
interface Plan { castle: Lieu; route: Lieu[]; first: Lieu | null; need: number; cost: number; gather: number; feasible: boolean }
type GameEventOf<K> = Extract<WorldView['events'][number], { e: K }>;

export class RoutierBot extends SeigneurBot {
  /** Réglages du bot des routes pour sa difficulté (`routes.bots`). */
  readonly R: RouteBotLimits;
  /** Rassemblement en cours avant l'assaut d'un fort ou d'un château : lieu de rassemblement, heure limite (s). */
  muster: { target: EntityId; rally: EntityId; started: number; until: number; need: number; waves: { at: number; n: number }[];
    /** Rassemblement sur un carrefour (`routes.bot.field`) : le nœud et sa position ; `rally` vaut alors -1. */
    at?: { n: number; x: number; y: number };
    /** Pince (`routes.bot.pincer`, Paul 2026-12-15) : second carrefour, qui aborde la cible par une autre route. */
    at2?: { n: number; x: number; y: number };
    /** Pourquoi cette cible (journal). */
    motif?: string } | null = null;
  /** Décapitation : château visé à la dernière recherche ; forts pris à décider (garder ou continuer), gardés, laissés ;
   *  forts perdus (quand) ; dernier ordre de défense par lieu ; rang par lieux parmi les royaumes en vie. */
  decap: Plan | null = null;
  private captured: { id: EntityId; at: number }[] = [];
  private kept = new Set<EntityId>();
  private letGo = new Set<EntityId>();
  private lostForts = new Map<EntityId, number>();
  private defendedAt = new Map<EntityId, number>();
  rank = 99;
  /** Lieux de rassemblement récents (jusqu'à quand) : une vague n'en part pas, un nouveau rassemblement les reprend. */
  private rallies = new Map<EntityId, number>();
  /** Ce que voulait l'ordre vers chaque lieu (prendre, piller) ; dernière cible vue de chacune de ses armées. */
  private aims = new Map<EntityId, 'take' | 'pillage'>();
  private lastTarget = new Map<EntityId, EntityId>();
  private lastRetarget = -1e9;
  /** Dernière armée rappelée pour libérer une place à l'assaut (s). */
  private freedAt = -1e9;
  /** Première fois qu'on a vu chacune de ses armées postée sans ordre (s). */
  private idleSince = new Map<EntityId, number>();
  /** Ravitaillement (`routes.bot.supply`) : prochaine réflexion. */
  private supplyAt = 0;
  /** Pour `explain` : menaces et options de la dernière décision. */
  private lastThreats: Threat[] = [];
  private lastOptions: Option[] = [];
  /** Nœuds bloqués (forts et châteaux des autres) et ponts fermés, pour une décision ; temps de marche calculés. */
  private blk = new Set<number>();
  private shut = new Set<number>();
  private fields = new Map<string, Float64Array>();
  private bridgeMids: { edge: number; x: number; y: number }[] | null = null;

  constructor(id: PlayerId, terrain: Terrain, seed: number, personality: Personality, difficulty: Difficulty = 'normal') {
    super(id, terrain, seed, personality, difficulty);
    this.R = CONFIG.routes.bots[difficulty];
  }

  // ------------------------------------------------------------------ chemins

  /** Temps de marche par la route (u ramenées à la vitesse sur route : un gué compte 1 / `speed.ford`) depuis `starts`
   *  vers chaque nœud. Comme le trajet d'une armée : forts et châteaux des autres se visent mais ne se traversent pas,
   *  ponts brûlés fermés. */
  private dijkstra(starts: { n: number; d: number }[]): Float64Array {
    const net = this.net!, S = CONFIG.routes.speed;
    const d = new Float64Array(net.nodes.length).fill(Infinity);
    const done = new Uint8Array(net.nodes.length);
    const heap = new Heap();
    const first = new Set<number>();
    for (const s of starts) if (s.d < d[s.n]) { d[s.n] = s.d; heap.push(s.d, s.n); first.add(s.n); }
    while (heap.size) {
      const u = heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      if (this.blk.has(u) && !first.has(u)) continue;
      for (const e of net.adj[u]) {
        if (this.shut.has(e)) continue;
        const E = net.edges[e], v = E.a === u ? E.b : E.a, nd = d[u] + E.len / S[E.kind];
        if (nd < d[v]) { d[v] = nd; heap.push(nd, v); }
      }
    }
    return d;
  }

  /** Départs d'un point du terrain : son nœud, sinon les deux bouts de la route la plus proche. */
  private startsAt(p: Vec): { n: number; d: number }[] {
    const net = this.net!;
    const n = nodeNear(net, p.x, p.y, 3);
    if (n >= 0) return [{ n, d: 0 }];
    // une armée est presque toujours sur une route : on cherche d'abord tout près
    const q = nearestOnNet(net, p.x, p.y, 40) ?? nearestOnNet(net, p.x, p.y, CONFIG.routes.snap);
    if (!q || this.shut.has(q.edge)) return [];
    const E = net.edges[q.edge], sp = CONFIG.routes.speed[E.kind];
    return [{ n: E.a, d: q.d + q.along / sp }, { n: E.b, d: q.d + (E.len - q.along) / sp }];
  }

  /** Temps de marche depuis un lieu ou une armée (calculé une fois par décision). */
  private fieldOf(o: { id: EntityId; x: number; y: number }, army: boolean): Float64Array {
    const key = `${army ? 'a' : 'b'}${o.id}`;
    let f = this.fields.get(key);
    if (!f) {
      const n = army ? -1 : this.node(o);
      f = this.dijkstra(n >= 0 ? [{ n, d: 0 }] : this.startsAt(o));
      this.fields.set(key, f);
    }
    return f;
  }

  /** u de route d'un lieu ou d'une armée à un lieu (Infinity : pas de route). */
  private road(from: { id: EntityId; x: number; y: number }, army: boolean, to: Lieu): number {
    const n = this.node(to);
    return n < 0 ? Infinity : this.fieldOf(from, army)[n];
  }

  // ------------------------------------------------------------------ décision

  /** Forts pris et perdus depuis la dernière réflexion (tous les événements, même ceux d'une réflexion sautée). */
  override think(raw: WorldView): Command[] {
    for (const e of raw.events) {
      if (e.e !== 'lieuTaken' || e.kind !== 'fort') continue;
      const t = e as GameEventOf<'lieuTaken'>, now = raw.tick / CONFIG.tickRate;
      if (t.by === this.id) { this.captured.push({ id: t.id, at: now }); this.lostForts.delete(t.id); }
      else if (t.from === this.id) { this.lostForts.set(t.id, now); this.kept.delete(t.id); this.letGo.delete(t.id); }
    }
    return super.think(raw);
  }

  /** Rang du royaume vu par le bot (journal) : « leader », « 2e » ou « 3e » (parmi les `decap.top` premiers par lieux). */
  override status(): string {
    if (!this.net || this.rank > CONFIG.routes.bot.decap.top) return '';
    return this.rank === 1 ? 'leader' : `${this.rank}e`;
  }
  /** Posture offensive : dans les `decap.top` premiers. */
  private offensive(): boolean {
    const D = CONFIG.routes.bot.decap;
    return D.enabled && this.rank <= D.top;
  }
  private motive(m: string) { this.lastMotif = m; }

  protected override decide(view: WorldView): Command[] {
    if (!this.net) return super.decide(view);
    const net = this.net;
    if (!this.bridgeMids) {
      this.bridgeMids = net.edges.filter((e) => e.kind === 'bridge').map((e) => { const m = e.pts[Math.floor(e.pts.length / 2)]; return { edge: e.id, x: m.x, y: m.y }; });
    }
    this.fields.clear();
    this.blk = new Set();
    for (const b of view.buildings) if (hold(b) && b.owner !== this.id) { const n = this.node(b); if (n >= 0) this.blk.add(n); }
    this.shut = new Set((view.bridges ?? []).filter((b) => b.left > 0).map((b) => b.edge));

    const mine = view.buildings.filter((b): b is Lieu => isLieu(b) && b.owner === this.id);
    const myArmies = view.armies.filter((a) => a.owner === this.id);
    this.leader = this.leaderOf(view);
    // rang par lieux (chiffre public) parmi les royaumes en vie
    const alive = view.players.filter((p) => p.alive).sort((p, q) => q.lieux - p.lieux);
    this.rank = Math.max(1, alive.findIndex((p) => p.id === this.id) + 1) || 99;
    const self = view.players.find((p) => p.id === this.id);
    this.peace = new Set(view.players.filter((p) => p.id !== this.id && ((self?.allies.includes(p.id) ?? false) || (p.nap ?? 0) > 0)).map((p) => p.id));
    if (this.focusOn && (this.now > this.focusOn.until || this.peace.has(this.focusOn.pid) || !view.players.some((p) => p.id === this.focusOn!.pid && p.alive))) this.focusOn = null;
    if (this.muster && (this.now > this.muster.until || (!this.muster.at && !view.buildings.some((b) => b.id === this.muster!.rally && b.owner === this.id))
      || view.buildings.find((b) => b.id === this.muster!.target)?.owner === this.id)) {
      if (this.muster.at) this.log(`abandonne le rassemblement au carrefour ${this.muster.at.n} contre ${this.muster.target}`);
      this.muster = null;
    }
    // décapitation : un rassemblement contre un fort hors du plan cède la place au château visé
    const P = this.decap;
    if (this.muster && P?.feasible && this.muster.target !== P.castle.id && !P.route.some((b) => b.id === this.muster!.target)
      && view.buildings.find((b) => b.id === this.muster!.target)?.kind !== 'castle') {
      this.log(`abandonne le rassemblement contre ${this.muster.target} : le château ${P.castle.id} passe d'abord`);
      this.muster = null;
    }
    // armées postées sans ordre : depuis quand
    for (const a of myArmies) {
      if (a.battle === undefined && (a.path?.length ?? 0) === 0) { if (!this.idleSince.has(a.id)) this.idleSince.set(a.id, this.now); }
      else this.idleSince.delete(a.id);
    }
    for (const id of this.idleSince.keys()) if (!myArmies.some((a) => a.id === id)) this.idleSince.delete(id);

    if (mine.length) {
      const diplo = this.diplomacy(view, mine);
      if (diplo) return [diplo];
    }
    const threats = this.threats(view, mine);
    this.lastThreats = threats;
    const defend = this.defendHolds(view, mine, myArmies, threats);
    if (defend) return [defend];
    const burn = this.burnAhead(view, mine, myArmies, threats);
    if (burn) return [burn];
    const after = this.afterCapture(view, mine);
    if (after) return [after];
    const guard = this.ambushGuard(view, mine, myArmies);
    if (guard) return [guard];
    const supply = this.supplyStep(view, mine, myArmies);
    if (supply) return [supply];
    // une armée en embuscade reste à son poste (elle rentre d'elle-même après `ambush.keep` s : `sendHome`)
    const free = myArmies.filter((a) => a.ambush === undefined);
    const retargeted = this.retarget(view, mine, free);
    if (retargeted) return [retargeted];
    const mustered = this.musterStep(view, mine);
    if (mustered) return [mustered];
    const attack = this.attackBest(view, mine, free);
    if (attack) return [attack];
    const overflow = this.overflowRoutes(view, mine);
    if (overflow) return [overflow];
    const home = this.sendHome(mine, myArmies);
    return home ? [home] : [];
  }

  /** Armées ennemies (ni alliées ni en paix) dont le trajet finit sur un de ses lieux, ou qui s'y battent. */
  private threats(view: WorldView, mine: Lieu[]): Threat[] {
    const out: Threat[] = [];
    if (!mine.length) return out;
    for (const a of view.armies) {
      if (a.owner === this.id || a.owner === NEUTRAL || this.peace.has(a.owner)) continue;
      if (view.truce > 0) continue;
      const path = a.path ?? [];
      const end = path.length ? path[path.length - 1] : a;
      let to = mine.find((b) => dist(b, end) < 20);
      if (!to && a.battle !== undefined) to = mine.find((b) => b.battle === a.battle);
      if (!to) continue;
      out.push({ army: a, to, eta: path.length ? secs(pathLen(path, a), a.count) : 0 });
    }
    return out.sort((p, q) => p.eta - q.eta);
  }

  /** Hommes à soi qui arriveront dans le lieu `L` avant `eta` s (armées qui le visent). */
  private inboundTo(L: Lieu, myArmies: ArmyView[], eta = Infinity): number {
    let n = 0;
    for (const a of myArmies) {
      if (a.target?.t !== 'building' || a.target.id !== L.id || a.battle !== undefined) continue;
      if (secs(pathLen(a.path ?? [], a), a.count) <= eta) n += a.count;
    }
    return n;
  }

  /** Portée d'attaque (u de route) : `bots.<difficulté>.reach`, qui grandit de `reachGrow.perMin` par minute après
   *  `reachGrow.from` s de partie, puis sans limite après `reachGrow.freeAt` s : en fin de partie, plus rien n'est
   *  « trop loin ». */
  private reach(): number {
    const G = CONFIG.routes.bot.reachGrow;
    if (this.now >= G.freeAt) return Infinity;
    return this.R.reach * (1 + G.perMin * Math.max(0, this.now - G.from) / 60);
  }

  /** Plus grand pourcentage d'envoi (paliers des bots) qui garde la part voulue d'un fort ou du château. */
  private pctOf(b: Lieu, defending = false): number {
    const keep = defending ? (b.kind === 'castle' ? this.R.castleKeep : 0) : b.kind === 'castle' ? this.R.castleKeep : this.R.fortKeep;
    const ok = CONFIG.lieux.sendPercents.filter((p) => p <= (1 - keep) * 100 + 1e-9);
    return ok.length ? ok[ok.length - 1] : 0;
  }

  /**
   * Ravitaillement (`routes.bot.supply`) : une de ses armées qui assiège un fort ou un château, ou se bat depuis au moins
   * `battleSec` s, reçoit un renfort du fort ou château le plus proche par la route (au plus `maxSec` s de marche) qui a
   * des hommes au-dessus de `keep` ; une colonne de renfort en route par armée au plus.
   */
  private supplyStep(view: WorldView, mine: Lieu[], myArmies: ArmyView[]): Command | null {
    const S = CONFIG.routes.bot.supply;
    if (!S.enabled || !CONFIG.routes.supply.enabled || this.now < this.supplyAt) return null;
    this.supplyAt = this.now + S.every;
    const fed = new Set(myArmies.filter((a) => a.supply !== undefined).map((a) => a.supply!));
    let best: { a: ArmyView; b: Lieu; pct: number; n: number; t: number; why: string } | null = null;
    for (const a of myArmies) {
      if (a.battle === undefined || a.supply !== undefined || fed.has(a.id)) continue;
      const bt = view.battles.find((x) => x.id === a.battle);
      const tr = a.target, tg = tr?.t === 'building' ? view.buildings.find((b) => b.id === tr.id) : undefined;
      const siege = !!tg && hold(tg) && tg.owner !== this.id;
      if (!bt || (!siege && bt.since < S.battleSec)) continue;
      const [me, foe] = bt.a.owner === this.id ? [bt.a, bt.b] : [bt.b, bt.a];
      if (me.count < S.notLosing * foe.count * (foe.defense ?? 1)) continue;
      const field = this.fieldOf(a, true);
      for (const b of mine) {
        if (!hold(b) || b.garrison - S.keep < S.min) continue;
        const n0 = this.node(b);
        const t = n0 < 0 ? Infinity : secs(field[n0], b.garrison);
        if (!(t <= S.maxSec) || (best && t >= best.t)) continue;
        const room = (b.garrison - S.keep) * S.share;
        const ok = CONFIG.lieux.sendPercents.filter((p) => Math.floor((b.garrison * p) / 100) <= room);
        const pct = ok.length ? ok[ok.length - 1] : 0, n = Math.floor((b.garrison * pct) / 100);
        if (n < Math.max(S.min, CONFIG.routes.supply.min)) continue;
        best = { a, b, pct, n, t, why: siege ? 'siège' : 'bataille longue' };
      }
    }
    if (!best) return null;
    this.motive('ravitaillement');
    this.log(`ravitaille l'armée ${best.a.id} (${best.why}) : ${best.n} hommes de ${best.b.id}, ${Math.round(best.t)} s`);
    return { t: 'levy', from: [best.b.id], pct: best.pct, target: { t: 'army', id: best.a.id } };
  }

  /** Une armée par bâtiment militaire : ses forts et son château dont l'armée est à la maison (ils peuvent en lever
   *  une). */
  private freeHolds(mine: Lieu[]): Lieu[] {
    return mine.filter((b) => hold(b) && b.out === undefined);
  }
  private slots(mine: Lieu[]): number {
    return this.freeHolds(mine).length;
  }

  /** Défendre un fort ou le château qui tomberait (château d'abord) : pont brûlé, interception, renfort. */
  private defendHolds(view: WorldView, mine: Lieu[], myArmies: ArmyView[], threats: Threat[]): Command | null {
    const by = new Map<EntityId, Threat[]>();
    for (const t of threats) if (hold(t.to)) by.set(t.to.id, [...(by.get(t.to.id) ?? []), t]);
    const order = [...by.keys()].map((id) => mine.find((b) => b.id === id)!).sort((a, b) => (a.kind === 'castle' ? 0 : 1) - (b.kind === 'castle' ? 0 : 1));
    const D = CONFIG.routes.bot.decap, castle = mine.find((b) => b.kind === 'castle');
    const top = this.offensive();
    // ses armées engagées dans la décapitation (au rassemblement, ou en route vers le château visé ou un fort qui barre
    // sa route) ne défendent pas un fort
    const P = this.decap, planIds = new Set(P ? [P.castle.id, ...P.route.map((b) => b.id)] : []);
    const committed = (a: ArmyView) => this.atRally(a) || (a.target?.t === 'building' && planIds.has(a.target.id));
    for (const L of order) {
      const ts = by.get(L.id)!;
      const eta = Math.max(0, ts[0].eta);
      const att = ts.reduce((n, t) => n + t.army.count, 0);
      const have = Math.max(0, L.garrison) + this.inboundTo(L, myArmies, eta + this.R.defendSlack);
      const left = assault(att, have, true, L.kind);
      if (left <= 0) continue;
      const deficit = holdNeed(att, true, L.kind) - have;
      const fort = D.enabled && L.kind === 'fort';
      if (fort) {
        // moins de défense réflexe : un fort laissé, loin du château pour un royaume en tête, une petite menace, un
        // ordre récent, ou une défense qui coûte plus que la perte (sa garnison et les hommes pour le reprendre)
        if (this.letGo.has(L.id)) continue;
        if (top && !(castle && this.road(castle, false, L) <= D.guard)) continue;
        if (att < D.minThreat) continue;
        if (this.now - (this.defendedAt.get(L.id) ?? -1e9) < D.defendEvery) continue;
        const loss = have + assaultNeed(left, true, L.kind, CONFIG.routes.bot.minSurvivors);
        if (deficit > D.defendRatio * loss) continue;
      }
      const defended = (c: Command) => { this.defendedAt.set(L.id, this.now); this.motive('défense nécessaire'); return c; };
      // 1. un pont sur sa route
      if (this.R.burn) for (const t of ts) { const c = this.bridgeOnPath(view, mine, myArmies, t.army); if (c) { this.note('pont brûlé (défense)'); this.log(`brûle le pont ${c.edge} devant l'armée ${t.army.id} (${t.army.count} h.) qui vise ${L.kind} ${L.id}`); return defended(c); } }
      // 2. château : une embuscade au premier carrefour de la route d'une grosse colonne (`routes.bot.ambush`)
      if (L.kind === 'castle') { const c = this.ambushOn(mine, myArmies, ts, L); if (c) return defended(c); }
      // 3. intercepter la plus grosse avec une armée assez grosse qui arrive avant elle (pas pour un fort, en tête)
      for (const t of [...ts].sort((p, q) => q.army.count - p.army.count)) {
        if (t.eta <= 0 || t.army.battle !== undefined || (top && L.kind === 'fort')) continue;
        const hunter = myArmies.filter((a) => a.battle === undefined && a.count >= this.R.intercept * t.army.count && !(a.target?.t === 'army' && a.target.id === t.army.id) && !(fort && committed(a)))
          .map((a) => ({ a, s: secs(this.road(a, true, L), a.count) })).filter((h) => h.s < t.eta).sort((p, q) => p.s - q.s)[0];
        if (hunter) {
          this.note('interception');
          this.log(`intercepte l'armée ${t.army.id} (${t.army.count} h.) qui vise ${L.kind} ${L.id}, avec son armée ${hunter.a.id} (${hunter.a.count} h.)`);
          return defended({ t: 'redirect', armies: [hunter.a.id], target: { t: 'army', id: t.army.id } });
        }
      }
      // 4. renfort : une armée à soi qui arrive à temps, sinon une levée d'un autre fort (ou du château)
      const arm = myArmies.filter((a) => a.battle === undefined && !(a.target?.t === 'building' && a.target.id === L.id) && !(fort && committed(a)))
        .map((a) => ({ a, s: secs(this.road(a, true, L), a.count) })).filter((h) => h.s <= eta + this.R.defendSlack).sort((p, q) => q.a.count - p.a.count)[0];
      if (arm) {
        this.note('renfort (armée)');
        this.log(`rappelle son armée ${arm.a.id} (${arm.a.count} h.) dans ${L.kind} ${L.id} menacé par ${att} h.`);
        return defended({ t: 'redirect', armies: [arm.a.id], target: { t: 'building', id: L.id } });
      }
      {
        const src = this.freeHolds(mine).filter((b) => b.id !== L.id && b.battle === undefined && b.garrison >= CONFIG.routes.minArmy)
          .map((b) => ({ b, s: secs(this.road(b, false, L), b.garrison) })).filter((h) => h.s <= eta + this.R.defendSlack).sort((p, q) => p.s - q.s)[0];
        if (src) {
          const max = this.pctOf(src.b, L.kind === 'castle');
          const pct = CONFIG.lieux.sendPercents.find((p) => p <= max && Math.floor(src.b.garrison * p / 100) >= Math.max(deficit, CONFIG.routes.minArmy)) ?? max;
          if (pct > 0 && Math.floor(src.b.garrison * pct / 100) >= CONFIG.routes.minArmy) {
            this.note('renfort (levée)');
            this.log(`renforce ${L.kind} ${L.id} (${att} h. ennemis, manque ${deficit}) depuis ${src.b.kind} ${src.b.id} (${pct} %)`);
            return defended(this.levy([src.b.id], pct, L.id));
          }
        }
      }
    }
    return null;
  }

  /** Embuscade contre la plus grosse colonne qui marche sur le château `L` : le premier carrefour de son trajet qu'une
   *  de ses armées dehors (ou une levée d'un autre fort) assez grosse atteint `lead` s avant la tête ennemie. */
  private ambushOn(mine: Lieu[], myArmies: ArmyView[], ts: Threat[], L: Lieu): Command | null {
    const A = CONFIG.routes.bot.ambush, net = this.net!;
    if (!A.enabled || myArmies.some((a) => a.ambush !== undefined)) return null;
    for (const t of [...ts].sort((p, q) => q.army.count - p.army.count)) {
      const foe = t.army, path = foe.path ?? [];
      if (foe.count < A.minFoe || foe.battle !== undefined || !path.length) continue;
      const need = Math.max(CONFIG.routes.minArmy, Math.ceil(A.share * foe.count));
      let q: Vec = foe, run = 0;
      for (const p of path) {
        run += dist(q, p); q = p;
        const n = nodeNear(net, p.x, p.y, 3);
        if (n < 0 || this.blk.has(n) || mine.some((b) => hold(b) && dist(b, net.nodes[n]) < 3)) continue;
        const tFoe = secs(run, foe.count);
        if (tFoe < A.lead) continue;
        const site = { t: 'site' as const, x: net.nodes[n].x, y: net.nodes[n].y };
        const arm = myArmies.filter((a) => a.battle === undefined && a.count >= need)
          .map((a) => ({ a, s: secs(this.fieldOf(a, true)[n], a.count) })).filter((h) => h.s + A.lead <= tFoe).sort((x, y) => x.s - y.s)[0];
        if (arm) {
          this.note('embuscade');
          this.log(`tend une embuscade au carrefour ${n} avec son armée ${arm.a.id} (${arm.a.count} h.) contre l'armée ${foe.id} (${foe.count} h.) qui marche sur ${L.kind} ${L.id}`);
          this.motive('défense nécessaire');
          return { t: 'redirect', armies: [arm.a.id], target: site, ambush: true };
        }
        const src = this.freeHolds(mine).filter((b) => b.id !== L.id && b.battle === undefined)
          .map((b) => { const pct = this.pctOf(b, true); const men = Math.floor(b.garrison * pct / 100); return { b, pct, men, s: secs(this.fieldOf(b, false)[n], men) }; })
          .filter((h) => h.men >= need && h.s + A.lead <= tFoe).sort((x, y) => x.s - y.s)[0];
        if (src) {
          this.note('embuscade');
          this.log(`tend une embuscade au carrefour ${n} avec ${src.men} h. de ${src.b.kind} ${src.b.id} contre l'armée ${foe.id} (${foe.count} h.) qui marche sur ${L.kind} ${L.id}`);
          this.motive('défense nécessaire');
          return { t: 'levy', from: [src.b.id], pct: src.pct, target: site, ambush: true };
        }
      }
    }
    return null;
  }

  /** Embuscade de garde (`routes.bot.ambush`) : une armée ennemie d'au moins `minFoe` hommes à moins de `watch` u de
   *  son château (postée ou en marche) ; sur sa route la plus courte vers le château, le carrefour le plus proche du
   *  château où une de ses armées (ou une levée) arrive `lead` s avant elle. */
  private guardAt = -1e9;
  private ambushGuard(view: WorldView, mine: Lieu[], myArmies: ArmyView[]): Command | null {
    const A = CONFIG.routes.bot.ambush, net = this.net!;
    if (!A.enabled || view.truce > 0 || this.now - this.guardAt < A.guardEvery || myArmies.some((a) => a.ambush !== undefined)) return null;
    this.guardAt = this.now;
    const castle = mine.find((b) => b.kind === 'castle');
    const cn = castle ? this.node(castle) : -1;
    if (!castle || cn < 0) return null;
    const foes = view.armies.filter((a) => a.owner !== this.id && a.owner !== NEUTRAL && !this.peace.has(a.owner) && a.battle === undefined && a.count >= A.minFoe && dist(a, castle) <= A.watch)
      .sort((p, q) => q.count - p.count);
    if (!foes.length) return null;
    const { prev } = this.dijkstraPrev([{ n: cn, d: 0 }]);
    for (const foe of foes) {
      const fe = this.fieldOf(foe, true);
      const starts = this.startsAt(foe);
      if (!starts.length) continue;
      let v = starts.sort((p, q) => p.d - q.d)[0].n;
      const route: number[] = [];
      for (let k = 0; k < net.nodes.length && v >= 0 && v !== cn; k++) { route.push(v); v = prev[v]; }
      if (v !== cn) continue;
      const need = Math.max(CONFIG.routes.minArmy, Math.ceil(A.share * foe.count));
      // du château vers l'ennemi : le premier carrefour tenable
      for (const n of route.reverse()) {
        if (this.blk.has(n) || mine.some((b) => hold(b) && dist(b, net.nodes[n]) < 3)) continue;
        const tFoe = secs(fe[n], foe.count);
        const site = { t: 'site' as const, x: net.nodes[n].x, y: net.nodes[n].y };
        const arm = myArmies.filter((a) => a.battle === undefined && a.count >= need && !this.atRally(a))
          .map((a) => ({ a, s: secs(this.fieldOf(a, true)[n], a.count) })).filter((h) => h.s + A.lead <= tFoe).sort((x, y) => x.s - y.s)[0];
        if (arm) {
          this.note('embuscade');
          this.log(`tend une embuscade au carrefour ${n} avec son armée ${arm.a.id} (${arm.a.count} h.) sur la route de l'armée ${foe.id} (${foe.count} h.) vers son château`);
          this.motive('défense nécessaire');
          return { t: 'redirect', armies: [arm.a.id], target: site, ambush: true };
        }
        const src = this.freeHolds(mine).filter((b) => b.id !== castle.id && b.battle === undefined)
          .map((b) => { const pct = this.pctOf(b, true); const men = Math.floor(b.garrison * pct / 100); return { b, pct, men, s: secs(this.fieldOf(b, false)[n], men) }; })
          .filter((h) => h.men >= need && h.s + A.lead <= tFoe).sort((x, y) => x.s - y.s)[0];
        if (src) {
          this.note('embuscade');
          this.log(`tend une embuscade au carrefour ${n} avec ${src.men} h. de ${src.b.kind} ${src.b.id} sur la route de l'armée ${foe.id} (${foe.count} h.) vers son château`);
          this.motive('défense nécessaire');
          return { t: 'levy', from: [src.b.id], pct: src.pct, target: site, ambush: true };
        }
      }
    }
    return null;
  }

  /** Un pont que l'armée `a` franchira dans moins de `burnAhead` s, dans sa vue, qu'aucune de ses armées n'emprunte, et
   *  qu'il peut brûler maintenant : l'ordre, sinon null. */
  private bridgeOnPath(view: WorldView, mine: Lieu[], myArmies: ArmyView[], a: ArmyView): { t: 'burnBridge'; edge: number } | null {
    if (!CONFIG.routes.bridges.enabled || (view.burnIn ?? 0) > 0 || !this.bridgeMids?.length) return null;
    const path = a.path ?? [];
    if (!path.length) return null;
    const busy = new Map((view.bridges ?? []).map((b) => [b.edge, b]));
    const speed = CONFIG.speed.base * sizeSpeed(a.count);
    let q: Vec = a, run = 0;
    for (const p of path) {
      run += dist(q, p);
      q = p;
      if (run / speed > CONFIG.routes.bot.burnAhead) break;
      for (const m of this.bridgeMids) {
        if (dist(m, p) > 12) continue;
        const st = busy.get(m.edge);
        if (st && (st.left > 0 || st.cool > 0)) continue;
        if (!this.sees(m, mine, myArmies)) continue;
        if (myArmies.some((o) => (o.path ?? []).some((v) => dist(v, m) < 12))) continue;
        return { t: 'burnBridge', edge: m.edge };
      }
    }
    return null;
  }

  /** Le point est-il dans sa vision (ses lieux, ses armées ; son territoire n'est pas compté) ? */
  private sees(p: Vec, mine: Lieu[], myArmies: ArmyView[]): boolean {
    return mine.some((b) => dist(b, p) <= visionOf({ kind: b.kind as never, level: 0 })) || myArmies.some((a) => dist(a, p) <= CONFIG.army.vision);
  }

  /** Brûler un pont devant une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux. */
  private burnAhead(view: WorldView, mine: Lieu[], myArmies: ArmyView[], threats: Threat[]): Command | null {
    if (!this.R.burn) return null;
    for (const t of threats) {
      if (t.army.count < CONFIG.routes.bot.burnMin || t.army.battle !== undefined) continue;
      const c = this.bridgeOnPath(view, mine, myArmies, t.army);
      if (c) {
        this.note('pont brûlé');
        this.log(`brûle le pont ${c.edge} devant l'armée ${t.army.id} (${t.army.count} h.) qui marche vers ${t.to.kind} ${t.to.id}`);
        this.motive('défense nécessaire');
        return c;
      }
    }
    return null;
  }

  /** Fort pris (`decap`) : le garder (le défendre) s'il a un fief ou s'il est près de son château ; sinon, ou s'il
   *  barrait la route du château visé, continuer avec ses hommes en n'y laissant qu'une petite garnison (et ne plus le
   *  défendre). Un ordre au plus par décision. */
  private afterCapture(view: WorldView, mine: Lieu[]): Command | null {
    const D = CONFIG.routes.bot.decap;
    if (!D.enabled) { this.captured = []; return null; }
    const fiefR = CONFIG.routes.forts.villageDistance[1] + 20;
    while (this.captured.length) {
      const c = this.captured[0], f = mine.find((b) => b.id === c.id && b.kind === 'fort');
      if (!f || this.now - c.at > 60) { this.captured.shift(); continue; }
      if (f.battle !== undefined || f.out !== undefined) return null; // on décidera quand la place sera calme
      this.captured.shift();
      const castle = mine.find((b) => b.kind === 'castle');
      const near = !!castle && this.road(castle, false, f) <= D.guard;
      const fief = view.buildings.filter((o) => o.kind === 'village' && dist(o, f) <= fiefR).length;
      const P = this.decap, idx = P ? P.route.findIndex((b) => b.id === f.id) : -1;
      // garder : un fief ou près de son château (et pas un fort de passage vers le château visé)
      if (idx < 0 && (fief >= D.keepFief || near)) {
        this.kept.add(f.id);
        this.note('fort gardé');
        this.log(`garde fort ${f.id} (${Math.round(f.garrison)} h.) : ${near ? 'près de notre château' : `fief de ${fief} villages`}`);
        continue;
      }
      // continuer : ne laisser qu'environ `leave` hommes
      this.letGo.add(f.id);
      const pct = CONFIG.lieux.sendPercents.filter((p) => f.garrison * (1 - p / 100) >= D.leave - 1e-9).pop() ?? 0;
      const men = Math.floor(f.garrison * pct / 100);
      const next = P && idx >= 0 ? (idx > 0 ? P.route[idx - 1] : P.castle) : null;
      if (men < CONFIG.routes.minArmy) { this.log(`laisse fort ${f.id} (${Math.round(f.garrison)} h.) : trop peu d'hommes pour continuer`); continue; }
      this.note('continue après une prise');
      if (next && men >= this.needFor(next)) {
        this.motive(next.kind === 'castle' ? 'château visé' : 'fort sur la route');
        this.sentTo.set(next.id, this.now);
        this.aims.set(next.id, 'take');
        this.log(`continue depuis fort ${f.id} vers ${next.kind} ${next.id} (${men} h., besoin ${this.needFor(next)}), y laisse ${Math.round(f.garrison - men)} h.`);
        return this.levy([f.id], pct, next.id);
      }
      // sinon rejoindre le rassemblement en cours, ou son fort le plus proche du château visé
      const M = this.muster;
      if (M?.at) {
        this.motive(M.motif ?? 'château visé');
        M.waves.push({ at: this.now, n: men });
        this.log(`continue depuis fort ${f.id} vers le rassemblement au carrefour ${M.at.n} (${men} h.), y laisse ${Math.round(f.garrison - men)} h.`);
        return { t: 'levy', from: [f.id], pct, target: { t: 'site', x: M.at.x, y: M.at.y } };
      }
      const aim = P?.castle;
      const to = aim ? mine.filter((b) => hold(b) && b.id !== f.id && Number.isFinite(this.road(b, false, f))).sort((p, q) => dist(p, aim) - dist(q, aim))[0] : undefined;
      if (!to || dist(to, aim!) >= dist(f, aim!)) { this.log(`laisse fort ${f.id} (${Math.round(f.garrison)} h.) : pas d'appui plus près du château visé`); continue; }
      this.motive('château visé');
      this.log(`continue depuis fort ${f.id} vers ${to.kind} ${to.id}, plus près du château ${aim!.id} (${men} h.), y laisse ${Math.round(f.garrison - men)} h.`);
      return this.levy([f.id], pct, to.id);
    }
    return null;
  }

  // ------------------------------------------------------------------ attaque

  /** Garnison estimée d'un fort ou d'un château qui n'est pas à soi. */
  private holdGarrison(b: Lieu): number {
    if (b.owner === NEUTRAL || b.garrison >= 0) return Math.max(0, b.garrison);
    return this.garrisonOf(b);
  }

  /** Hommes à envoyer pour prendre un fort ou un château (simulation de l'assaut × `margin`). */
  private needFor(b: Lieu): number {
    const B = CONFIG.routes.bot, g = this.holdGarrison(b);
    return Math.ceil(assaultNeed(g, b.owner !== NEUTRAL, b.kind, Math.max(B.minSurvivors, g * B.survivors)) * this.R.margin);
  }

  /** Lieux (hors des siens) que chaque fort ou château bloquant lui cache sur la route : valeur de « fort qui bloque ». */
  private blockers(view: WorldView, sources: Lieu[], free: Float64Array): { out: Map<number, number>; open: { d: Float64Array; prev: Int32Array } | null } {
    const out = new Map<number, number>();
    if (!sources.length) return { out, open: null };
    const net = this.net!;
    // trajets sans blocage, depuis tous ses forts et son château
    const keep = this.blk;
    this.blk = new Set();
    const open = this.dijkstraPrev(sources.map((b) => ({ n: this.node(b), d: 0 })).filter((s) => s.n >= 0));
    this.blk = keep;
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === this.id || this.peace.has(b.owner)) continue;
      const n = this.node(b);
      if (n < 0 || Number.isFinite(free[n]) || !Number.isFinite(open.d[n])) continue;
      if (open.d[n] > this.reach()) continue;
      // premier fort ou château bloquant en partant de chez soi
      let first = -1;
      for (let v = open.prev[n]; v >= 0; v = open.prev[v]) if (keep.has(v)) first = v;
      if (first >= 0) out.set(first, (out.get(first) ?? 0) + 1);
    }
    void net;
    return { out, open };
  }

  private dijkstraPrev(starts: { n: number; d: number }[]): { d: Float64Array; prev: Int32Array } {
    const net = this.net!, S = CONFIG.routes.speed;
    const d = new Float64Array(net.nodes.length).fill(Infinity), prev = new Int32Array(net.nodes.length).fill(-1);
    const heap = new Heap();
    for (const s of starts) if (s.d < d[s.n]) { d[s.n] = s.d; heap.push(s.d, s.n); }
    const done = new Uint8Array(net.nodes.length);
    while (heap.size) {
      const u = heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      for (const e of net.adj[u]) {
        if (this.shut.has(e)) continue;
        const E = net.edges[e], v = E.a === u ? E.b : E.a, nd = d[u] + E.len / S[E.kind];
        if (nd < d[v]) { d[v] = nd; prev[v] = u; heap.push(nd, v); }
      }
    }
    return { d, prev };
  }

  /** Toutes les cibles possibles, avec les hommes à envoyer, leur valeur et le temps de marche depuis ses forces. */
  private options(view: WorldView, mine: Lieu[], myArmies: ArmyView[]): Option[] {
    const B = CONFIG.routes.bot, V = B.value;
    const sources = mine.filter(hold);
    const armies = myArmies.filter((a) => a.battle === undefined);
    // temps de marche le plus court depuis ses forts, son château et ses armées
    const best = new Float64Array(this.net!.nodes.length).fill(Infinity);
    for (const s of sources) { const f = this.fieldOf(s, false); for (let i = 0; i < best.length; i++) if (f[i] < best[i]) best[i] = f[i]; }
    for (const a of armies) { const f = this.fieldOf(a, true); for (let i = 0; i < best.length; i++) if (f[i] < best[i]) best[i] = f[i]; }
    const { out: blocking, open } = this.blockers(view, sources, best);
    const D = CONFIG.routes.bot.decap;
    this.decap = D.enabled && open ? this.decapPlan(view, mine, myArmies, open) : null;
    const P = this.decap, onRoute = new Set(P ? P.route.map((b) => b.id) : []);
    const castle = mine.find((b) => b.kind === 'castle');
    const late = D.enabled && this.now >= D.from;
    const lieuxOf = new Map(view.players.map((p) => [p.id, p.lieux]));
    const fiefR = CONFIG.routes.forts.villageDistance[1] + 20;
    const out: Option[] = [];
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === this.id) continue;
      const n = this.node(b);
      if (n < 0) continue;
      const u = best[n];
      const enemy = b.owner !== NEUTRAL;
      let verdict = '';
      if (this.peace.has(b.owner)) verdict = 'en paix';
      else if (enemy && view.truce > 0) verdict = 'trêve';
      else if (enemy && b.kind === 'castle' && (view.castleTruce ?? 0) > 0) verdict = 'trêve des châteaux';
      else if ((b.burning ?? 0) > 0) verdict = 'en feu';
      else if (b.kind === 'village' && !enemy && this.allyGoing(view, b)) verdict = 'visé par un allié';
      else if (b.kind === 'village' && !enemy && b.join?.to === this.id && !b.join.paused) verdict = 'se rallie déjà';
      else if (!Number.isFinite(u)) verdict = 'pas de route';
      else if (u > this.reach() * (b.kind === 'castle' && this.finishing(view) ? CONFIG.lieux.botFinish.reachMult : 1)) verdict = 'trop loin';
      let kind: Option['kind'] = 'take', need: number, value: number;
      if (b.kind === 'village') {
        const seat = b.seat !== undefined ? view.buildings.find((o) => o.id === b.seat) : undefined;
        if (enemy && seat && seat.owner === b.owner) {
          kind = 'pillage';
          need = Math.min(B.pillageSquad, this.R.squad);
          value = V.pillage;
          if (!this.R.pillage) verdict ||= 'ne pille pas';
          else if (b.owner !== this.focusOn?.pid && b.owner !== this.leader) verdict ||= 'pas notre cible';
        } else {
          need = this.R.squad;
          value = V.village;
          // un village dans le fief d'un de ses forts vaut plus (ses recrues lui reviennent)
          if (sources.some((s) => dist(s, b) <= fiefR)) value *= 1.5;
        }
      } else if (hold(b)) {
        need = this.needFor(b);
        if (b.kind === 'fort') {
          const fief = view.buildings.filter((o) => o.kind === 'village' && o.owner !== this.id && (o.seat === b.id || (o.owner === NEUTRAL && dist(o, b) <= fiefR))).length;
          value = V.fort + V.fortVillage * fief;
        } else value = V.castle + V.castleLieu * (lieuxOf.get(b.owner) ?? 0);
        value += V.blocker * (blocking.get(n) ?? 0);
      } else continue;
      let bias = 1;
      if (enemy && b.owner === this.focusOn?.pid) bias *= 0.8;
      if (enemy && b.owner === this.leader) bias *= this.limits.leaderBias;
      // décapitation : pourquoi cette cible ; après `decap.from`, un fort hors du plan ne s'attaque plus, et un fort
      // sans valeur perdu depuis peu ne se reprend pas
      let motif = 'opportunité';
      if (b.kind === 'castle') motif = 'château visé';
      else if (b.kind === 'fort') {
        if (onRoute.has(b.id)) motif = 'fort sur la route';
        else if (castle && this.road(castle, false, b) <= D.guard) motif = 'fort qui menace notre château';
        else if (D.enabled) {
          const fief = view.buildings.filter((o) => o.kind === 'village' && dist(o, b) <= fiefR).length;
          if (late) verdict ||= 'fort hors du plan (ni sur la route du château visé, ni près du nôtre)';
          else if (this.now - (this.lostForts.get(b.id) ?? -1e9) < D.retakeWait && fief < D.keepFief) verdict ||= 'reprise sans valeur';
        }
      }
      const t = Number.isFinite(u) ? secs(u, need) : Infinity;
      out.push({ b, kind, need, value, t, score: (need * (1 + t / 60) / value) * bias, verdict, motif });
    }
    out.sort((p, q) => p.score - q.score);
    // le château visé (ou le premier fort qui barre sa route) passe devant tout s'il peut réunir de quoi le prendre ;
    // les autres forts attendent (sauf celui qui menace notre château)
    if (P?.feasible) {
      const T = P.first ?? P.castle, i = out.findIndex((o) => o.b.id === T.id);
      if (i >= 0) {
        const o = out[i];
        if (o.verdict === 'trop loin') o.verdict = '';
        out.splice(i, 1);
        out.unshift(o);
        for (const x of out) if (x !== o && x.b.kind === 'fort' && !onRoute.has(x.b.id) && x.motif !== 'fort qui menace notre château') x.verdict ||= `château ${P.castle.id} visé d’abord`;
      }
    }
    return out;
  }

  /** Décapitation : le château ennemi à portée le moins cher (hommes pour le prendre et pour les forts qui barrent sa
   *  route, × le temps de marche) ; faisable si ce qu'il peut réunir (forts et château sans armée dehors, armées libres)
   *  suffit pour le château et pour le premier fort de la route. */
  private decapPlan(view: WorldView, mine: Lieu[], myArmies: ArmyView[], open: { d: Float64Array; prev: Int32Array }): Plan | null {
    if (view.truce > 0 || (view.castleTruce ?? 0) > 0) return null;
    const byNode = new Map<number, Lieu>();
    for (const b of view.buildings) if (isLieu(b) && hold(b) && b.owner !== this.id) { const n = this.node(b); if (n >= 0) byNode.set(n, b); }
    const range = this.reach() * (this.finishing(view) ? CONFIG.lieux.botFinish.reachMult : 1);
    let best: (Omit<Plan, 'gather' | 'feasible'> & { score: number }) | null = null;
    for (const c of view.buildings) {
      if (!isLieu(c) || c.kind !== 'castle' || c.owner === this.id || c.owner === NEUTRAL || this.peace.has(c.owner)) continue;
      const n = this.node(c);
      if (n < 0 || !Number.isFinite(open.d[n]) || open.d[n] > range) continue;
      // forts et châteaux qui barrent la route, du château vers nous
      const route: Lieu[] = [];
      let barred = false;
      for (let v = open.prev[n]; v >= 0; v = open.prev[v]) { const b = byNode.get(v); if (b) { if (this.peace.has(b.owner)) barred = true; route.push(b); } }
      if (barred) continue;
      const need = this.needFor(c), cost = need + route.reduce((s, b) => s + this.needFor(b), 0);
      const score = cost * (1 + secs(open.d[n], need) / 60);
      if (!best || score < best.score) best = { castle: c, route, first: route.length ? route[route.length - 1] : null, need, cost, score };
    }
    if (!best) return null;
    const { holds, armies } = this.fieldSources(mine, myArmies);
    const gather = holds.reduce((s, h) => s + h.n, 0) + armies.reduce((s, a) => s + a.count, 0);
    const firstNeed = best.first ? this.needFor(best.first) : best.need;
    return { castle: best.castle, route: best.route, first: best.first, need: best.need, cost: best.cost, gather, feasible: gather >= Math.max(best.need, firstNeed) };
  }

  /** Plus que `botFinish.alive` royaumes : on va chercher le dernier château même loin. */
  private finishing(view: WorldView): boolean {
    return view.players.filter((p) => p.alive).length <= CONFIG.lieux.botFinish.alive;
  }

  /** La meilleure attaque possible : une armée postée assez grosse, sinon une levée, sinon un rassemblement. */
  private attackBest(view: WorldView, mine: Lieu[], myArmies: ArmyView[]): Command | null {
    // rien de faisable à la dernière recherche : on ne la refait pas aussitôt (calcul)
    if (this.now - this.lastSearch < CONFIG.routes.bot.searchEvery) return null;
    const cmd = this.searchAttack(view, mine, myArmies);
    if (!cmd) this.lastSearch = this.now;
    return cmd;
  }
  private lastSearch = -1e9;

  private searchAttack(view: WorldView, mine: Lieu[], myArmies: ArmyView[]): Command | null {
    const opts = this.options(view, mine, myArmies);
    this.lastOptions = opts;
    const slots = this.slots(mine), holds = mine.filter(hold).length, minArmy = CONFIG.routes.minArmy;
    // une armée par bâtiment militaire : seuls ses forts et son château sans armée dehors lèvent
    const sources = this.freeHolds(mine).filter((b) => b.battle === undefined && b.garrison >= minArmy && !(this.muster && b.id === this.muster.rally));
    // hommes déjà en route vers chaque cible
    const inbound = new Map<EntityId, number>();
    for (const a of myArmies) if (a.target?.t === 'building') inbound.set(a.target.id, (inbound.get(a.target.id) ?? 0) + a.count);
    let examined = 0;
    for (const o of opts) {
      if (o.verdict) continue;
      // les options sont triées : au-delà des premières, on n'en examine pas plus
      if (++examined > 15) { o.verdict = 'non examinée'; continue; }
      const need = o.need - (inbound.get(o.b.id) ?? 0);
      if (need <= 0) { o.verdict = 'assez d’hommes en route'; continue; }
      if (this.now - (this.sentTo.get(o.b.id) ?? -1e9) < 8) { o.verdict = 'ordre donné il y a moins de 8 s'; continue; }
      // une armée sans ordre (ou qui rentre) assez grosse
      const arm = myArmies.filter((a) => a.battle === undefined && a.count >= need && !this.atRally(a) && ((a.path?.length ?? 0) === 0 || (a.target?.t === 'building' && mine.some((m) => m.id === (a.target as { id: EntityId }).id))))
        .map((a) => ({ a, u: this.road(a, true, o.b) })).filter((h) => Number.isFinite(h.u) && h.u <= this.reach() * 1.5)
        // la plus petite qui suffit pour un village, la plus proche sinon
        .sort((p, q) => (o.b.kind === 'village' ? p.a.count - q.a.count : p.u - q.u))[0];
      if (arm) return this.go(o, `son armée ${arm.a.id} (${arm.a.count} h.)`, { t: 'redirect', armies: [arm.a.id], target: { t: 'building', id: o.b.id } });
      if (slots <= 0) { o.verdict = 'limite d’armées'; continue; }
      // une petite mission (village, pillage) laisse des places pour les assauts (dès deux bâtiments militaires), et
      // aucune pendant un rassemblement
      if (!hold(o.b) && ((holds > 1 && slots <= CONFIG.routes.bot.reserveSlots) || this.muster)) { o.verdict = 'places gardées pour un assaut'; continue; }
      // levée : une seule armée (attaques centralisées), depuis la source la plus proche qui suffit seule
      const near = sources.map((b) => ({ b, u: this.road(b, false, o.b) })).filter((h) => Number.isFinite(h.u) && h.u <= this.reach())
        .sort((p, q) => p.u - q.u);
      for (const { b } of near) {
        const pct = CONFIG.lieux.sendPercents.find((p) => p <= this.pctOf(b) && Math.floor(b.garrison * p / 100) >= Math.max(need, minArmy));
        if (pct) return this.go(o, `levée de ${pct} % depuis ${b.kind} ${b.id}`, this.levy([b.id], pct, o.b.id));
      }
      // fort ou château : rassembler d'abord, si tout ce qui est à portée suffit
      if (hold(o.b) && !this.muster) {
        const field = this.startField(view, mine, myArmies, o);
        if (field === 'short') { o.verdict = 'pas assez d’hommes'; continue; }
        if (field !== undefined) { if (field) return field; o.verdict = 'pas assez d’hommes'; continue; }
        // lieu de rassemblement : un rassemblement récent à portée (ses hommes y sont déjà), sinon le plus proche
        const all = mine.filter((b) => hold(b) && b.battle === undefined).map((b) => ({ b, u: this.road(b, false, o.b) })).filter((h) => Number.isFinite(h.u) && h.u <= this.reach());
        const recent = all.filter((h) => (this.rallies.get(h.b.id) ?? -1e9) > this.now).sort((p, q) => q.b.garrison - p.b.garrison)[0];
        const rally = recent?.b ?? all.sort((p, q) => p.u - q.u)[0]?.b;
        if (rally) {
          const total = mine.filter(hold).reduce((n, b) => n + Math.floor(b.garrison * this.pctOf(b) / 100), 0);
          if (total >= need) {
            this.muster = { target: o.b.id, rally: rally.id, started: this.now, until: this.now + CONFIG.routes.bot.gatherSeconds, need: o.need, waves: [], motif: o.motif };
            this.rallies.set(rally.id, this.now + CONFIG.routes.bot.rallyMemory);
            this.note('rassemblement');
            this.log(`rassemble dans ${rally.kind} ${rally.id} contre ${o.b.kind} ${o.b.id} (besoin ${o.need}, réunissables ${total})`);
            const m = this.musterStep(view, mine);
            if (m) return m;
          }
        }
      }
      o.verdict = 'pas assez d’hommes';
    }
    return null;
  }

  private go(o: Option, how: string, cmd: Command): Command {
    o.verdict = 'retenue';
    this.motive(o.motif);
    this.sentTo.set(o.b.id, this.now);
    this.aims.set(o.b.id, o.kind);
    if (o.b.owner !== NEUTRAL && (!this.focusOn || this.focusOn.pid !== o.b.owner)) {
      this.focusOn = { pid: o.b.owner, until: this.now + this.R.focus };
      this.focusWhy = `attaque ${o.b.kind} ${o.b.id}`;
    }
    this.note(o.kind === 'pillage' ? 'pillage' : `attaque ${o.b.kind}`);
    this.log(`${o.kind === 'pillage' ? 'pille' : 'attaque'} ${o.b.kind} ${o.b.id} (${o.b.owner === NEUTRAL ? 'neutre' : `royaume ${o.b.owner}`}, besoin ${o.need}, ${Math.round(o.t)} s de marche) : ${how}`);
    return cmd;
  }

  /** Rassemblement en cours : les autres forts (et le château) envoient leurs hommes au lieu de rassemblement ; quand
   *  il en a assez, il lance l'assaut (avec l'armée du lieu de rassemblement, rappelée d'abord si elle est dehors). Il se
   *  prolonge tant que des vagues arrivent (jusqu'à `gatherMax` s) ; une vague ne part jamais d'un autre lieu de
   *  rassemblement récent (`rallyMemory`). */
  private musterStep(view: WorldView, mine: Lieu[]): Command | null {
    const M = this.muster;
    if (!M) return null;
    this.motive(M.motif ?? 'opportunité');
    if (M.at) return this.fieldStep(view, mine, M as FieldMuster);
    const B = CONFIG.routes.bot, minArmy = CONFIG.routes.minArmy;
    const rally = mine.find((b) => b.id === M.rally), target = view.buildings.find((b) => b.id === M.target);
    if (!rally || !target || !isLieu(target) || this.peace.has(target.owner)) { this.muster = null; return null; }
    this.rallies.set(rally.id, this.now + B.rallyMemory);
    const need = this.needFor(target);
    const myArmies = view.armies.filter((a) => a.owner === this.id);
    const pct = this.pctOf(rally);
    // hommes en route : les armées vues qui y vont, ou les vagues décidées depuis peu (pas encore parties)
    const recent = M.waves.filter((v) => this.now - v.at < B.waveSeconds).reduce((n, v) => n + v.n, 0);
    const inbound = Math.max(this.inboundTo(rally, myArmies), recent);
    // des vagues arrivent : le rassemblement se prolonge
    if (inbound > 0) M.until = Math.min(M.started + B.gatherMax, Math.max(M.until, this.now + B.waveSeconds));
    if (rally.battle === undefined && Math.floor(rally.garrison * pct / 100) >= need) {
      // l'armée du lieu de rassemblement est dehors : on la rappelle (elle se fond dans la garnison)
      if (rally.out !== undefined) return this.freeSlot(view, mine, myArmies, M, rally);
      this.muster = null;
      this.sentTo.set(target.id, this.now);
      if (target.owner !== NEUTRAL) { this.focusOn = { pid: target.owner, until: this.now + this.R.focus }; this.focusWhy = `assaut de ${target.kind} ${target.id}`; }
      this.note(`assaut ${target.kind}`);
      this.log(`lance l'assaut de ${target.kind} ${target.id} depuis ${rally.kind} ${rally.id} (${Math.floor(rally.garrison * pct / 100)} h., besoin ${need})`);
      return this.levy([rally.id], pct, target.id);
    }
    if (Math.floor((rally.garrison + inbound) * pct / 100) >= need) return null; // assez en route : on attend
    const src = this.freeHolds(mine).filter((b) => b.id !== rally.id && b.battle === undefined && this.now - (this.sentTo.get(b.id) ?? -1e9) > 20
      && !((this.rallies.get(b.id) ?? -1e9) > this.now))
      .map((b) => ({ b, n: Math.floor(b.garrison * this.pctOf(b) / 100), u: this.road(b, false, rally) }))
      .filter((h) => h.n >= minArmy && Number.isFinite(h.u) && secs(h.u, h.n) <= B.gatherSeconds).sort((p, q) => q.n - p.n)[0];
    if (!src) return null;
    this.sentTo.set(src.b.id, this.now);
    M.waves.push({ at: this.now, n: src.n });
    this.note('vague de rassemblement');
    this.log(`envoie ${src.n} h. de ${src.b.kind} ${src.b.id} au rassemblement dans ${rally.kind} ${rally.id}`);
    return { t: 'levy', from: [src.b.id], pct: this.pctOf(src.b), target: { t: 'building', id: rally.id } };
  }

  // ------------------------------------------------------------------ rassemblement sur un carrefour

  /** Armée à soi postée (ou qui marche) au carrefour du rassemblement en cours. */
  private atRally(a: ArmyView): boolean {
    const M = this.muster;
    if (!M?.at) return false;
    const r = CONFIG.routes.bot.field.at;
    return [M.at, M.at2].some((at) => !!at && ((a.target?.t === 'site' && dist(a.target, at) <= r) || ((a.path?.length ?? 0) === 0 && dist(a, at) <= r)));
  }

  /** Ce qu'il peut amener au carrefour : ses forts et son château sans armée dehors (part envoyable), et ses armées
   *  dehors qui ne se battent pas. */
  private fieldSources(mine: Lieu[], myArmies: ArmyView[]) {
    const minArmy = CONFIG.routes.minArmy;
    const holds = this.freeHolds(mine).filter((b) => b.battle === undefined).map((b) => ({ b, n: Math.floor(b.garrison * this.pctOf(b) / 100) })).filter((h) => h.n >= minArmy);
    // ses armées dehors qui ne se battent pas (postées, qui rentrent ou en petite mission) : on peut les rappeler
    // (pas celles qui vont prendre un fort ou un château, ni celles qui rentrent défendre un lieu menacé)
    const busy = (a: ArmyView) => {
      if (a.target?.t !== 'building') return a.target?.t === 'army';
      const id = a.target.id, t = this.lastView?.buildings.find((b) => b.id === id);
      if (!t) return false;
      if (t.owner === this.id) return this.lastThreats.some((x) => x.to.id === id);
      return hold(t);
    };
    const armies = myArmies.filter((a) => a.battle === undefined && !busy(a) && a.ambush === undefined);
    return { holds, armies };
  }

  /** Carrefour de rassemblement contre `t` (`routes.bot.field`), ou null. */
  private fieldNode(view: WorldView, mine: Lieu[], t: Lieu): { n: number; x: number; y: number } | null {
    const F = CONFIG.routes.bot.field, net = this.net!;
    const ft = this.fieldOf(t, false);
    const homes = mine.filter(hold).map((b) => this.fieldOf(b, false));
    if (!homes.length) return null;
    const range = CONFIG.routes.combat.arrows.range;
    const danger = view.buildings.filter((b) => hold(b) && b.owner !== this.id && !this.peace.has(b.owner));
    const cand: { n: number; via: number; ft: number }[] = [];
    let why = 'aucun carrefour à distance';
    // les villages servent aussi (sans garnison : une armée qui y va comme à un carrefour s'y poste sans y toucher) ;
    // pas les forts ni les châteaux
    const villageNode = new Set(view.buildings.filter((b) => b.kind === 'village').map((b) => this.node(b)));
    for (const node of net.nodes) {
      if ((node.site && !villageNode.has(node.id)) || this.blk.has(node.id)) continue;
      const d = ft[node.id];
      if (!(d >= F.gap && d <= F.maxFrom)) continue;
      const fromHome = Math.min(...homes.map((h) => h[node.id]));
      if (!Number.isFinite(fromHome)) { why = 'carrefour hors de nos routes'; continue; }
      if (danger.some((b) => dist(b, node) <= (range[b.kind as LieuKind] ?? 0) + F.arrowMargin)) { why = 'carrefour sous les flèches'; continue; }
      cand.push({ n: node.id, via: fromHome + d, ft: d });
    }
    if (!cand.length) { this.note(`pas de carrefour : ${why}`); return null; }
    const best = Math.min(...cand.map((c) => c.via));
    const c = cand.filter((x) => x.via <= best * F.slack).sort((p, q) => p.ft - q.ft)[0];
    const node = net.nodes[c.n];
    this.fieldCands = cand.map((x) => ({ ...x, best }));
    return { n: c.n, x: node.x, y: node.y };
  }

  /** Assauts lancés en pince (mesures). */
  pincers = 0;
  /** Candidats du dernier `fieldNode` (pour la pince). */
  private fieldCands: { n: number; via: number; ft: number; best: number }[] = [];

  /**
   * Pince (`routes.bot.pincer`, Paul 2026-12-15) : un second carrefour de rassemblement contre `t`, dont la route vers
   * la cible y entre par une autre route que celle du premier (`at`), au plus `slack` × le meilleur détour ; null s'il
   * n'y en a pas. Les deux groupes arrivent par deux directions : la bataille a deux fronts (encerclement).
   */
  private pincerNode(t: Lieu, at: { n: number }): { n: number; x: number; y: number } | null {
    const P = CONFIG.routes.bot.pincer, net = this.net!, tn = this.node(t);
    if (tn < 0 || !this.fieldCands.length) return null;
    const { prev } = this.dijkstraPrev([{ n: tn, d: 0 }]);
    // voisin de la cible par lequel arrive le trajet depuis `n` (prev : vers la cible)
    const entry = (n: number) => { let u = n; for (let i = 0; i < net.nodes.length && u >= 0; i++) { const p = prev[u]; if (p === tn) return u; u = p; } return -1; };
    const e1 = entry(at.n);
    if (e1 < 0) return null;
    const c = this.fieldCands
      .filter((x) => x.n !== at.n && x.via <= x.best * P.slack && dist(net.nodes[x.n], net.nodes[at.n]) >= P.apart)
      .map((x) => ({ ...x, e: entry(x.n) }))
      .filter((x) => x.e >= 0 && x.e !== e1)
      .sort((p, q) => p.via - q.via)[0];
    if (!c) return null;
    const node = net.nodes[c.n];
    return { n: c.n, x: node.x, y: node.y };
  }

  /** Commence un rassemblement sur un carrefour contre `o` si ce qu'il peut amener suffit : la première vague, ou null
   *  (rien à envoyer tout de suite) ; 'short' : pas assez d'hommes ; undefined : pas de carrefour (rassemblement dans
   *  un fort, comme avant). */
  private startField(view: WorldView, mine: Lieu[], myArmies: ArmyView[], o: Option): Command | null | undefined | 'short' {
    const F = CONFIG.routes.bot.field;
    if (!F.enabled) return undefined;
    const at = this.fieldNode(view, mine, o.b);
    if (!at) return undefined;
    const { holds, armies } = this.fieldSources(mine, myArmies);
    const total = holds.reduce((n, h) => n + h.n, 0) + armies.reduce((n, a) => n + a.count, 0);
    if (total < o.need) return 'short';
    const P = CONFIG.routes.bot.pincer;
    const at2 = P.enabled && o.need >= P.minNeed ? this.pincerNode(o.b, at) ?? undefined : undefined;
    this.muster = { target: o.b.id, rally: -1, at, ...(at2 ? { at2 } : {}), started: this.now, until: this.now + CONFIG.routes.bot.gatherSeconds, need: o.need, waves: [], motif: o.motif };
    this.note(at2 ? 'rassemblement en pince' : 'rassemblement au carrefour');
    this.log(`rassemble au carrefour ${at.n}${at2 ? ` et au carrefour ${at2.n} (pince)` : ''} contre ${o.b.kind} ${o.b.id} (besoin ${o.need}, réunissables ${total})`);
    return this.fieldStep(view, mine, this.muster as FieldMuster);
  }

  /** Rassemblement sur un carrefour : quand les armées postées au carrefour suffisent, elles partent ensemble à
   *  l'assaut (même cible : elles fusionnent) ; sinon une vague de plus (un fort ou le château lève vers le carrefour,
   *  ou une de ses armées dehors y va) ; il se prolonge tant que des vagues arrivent (jusqu'à `gatherMax` s). */
  private fieldStep(view: WorldView, mine: Lieu[], M: FieldMuster): Command | null {
    const B = CONFIG.routes.bot;
    this.motive(M.motif ?? 'opportunité');
    const target = view.buildings.find((b) => b.id === M.target);
    if (!target || !isLieu(target) || this.peace.has(target.owner)) { this.muster = null; return null; }
    const need = this.needFor(target);
    const myArmies = view.armies.filter((a) => a.owner === this.id);
    const rallies = M.at2 ? [M.at, M.at2] : [M.at];
    const near = (p: Vec, at: Vec) => dist(p, at) <= B.field.at;
    const hereAt = (at: Vec) => myArmies.filter((a) => a.battle === undefined && (a.path?.length ?? 0) === 0 && near(a, at));
    const comingTo = (at: Vec) => myArmies.filter((a) => a.battle === undefined && (a.path?.length ?? 0) > 0 && a.target?.t === 'site' && near(a.target, at));
    const here = rallies.flatMap(hereAt);
    const ready = here.reduce((n, a) => n + a.count, 0);
    const coming = rallies.flatMap(comingTo);
    const recent = M.waves.filter((v) => this.now - v.at < B.waveSeconds).reduce((n, v) => n + v.n, 0);
    const inbound = Math.max(coming.reduce((n, a) => n + a.count, 0), recent);
    if (inbound > 0) M.until = Math.min(M.started + B.gatherMax, Math.max(M.until, this.now + B.waveSeconds));
    if (ready >= need && here.length) {
      this.muster = null;
      this.sentTo.set(target.id, this.now);
      this.aims.set(target.id, 'take');
      if (target.owner !== NEUTRAL) { this.focusOn = { pid: target.owner, until: this.now + this.R.focus }; this.focusWhy = `assaut de ${target.kind} ${target.id}`; }
      this.note(`assaut ${target.kind}`);
      this.log(`lance l'assaut de ${target.kind} ${target.id} depuis le carrefour ${M.at.n}${M.at2 ? ` et le carrefour ${M.at2.n} (pince)` : ''} (${ready} h. en ${here.length} armées, besoin ${need})`);
      if (M.at2 && hereAt(M.at).length && hereAt(M.at2).length) this.pincers++;
      return { t: 'redirect', armies: here.map((a) => a.id), target: { t: 'building', id: target.id } };
    }
    if (ready + inbound >= need) return null; // assez en route : on attend
    // pince : la vague va au carrefour le moins garni (postés et en route)
    const load = (at: Vec) => [...hereAt(at), ...comingTo(at)].reduce((n, a) => n + a.count, 0);
    const to = M.at2 && load(M.at2) < load(M.at) ? M.at2 : M.at;
    const site = { t: 'site' as const, x: to.x, y: to.y };
    const { holds, armies } = this.fieldSources(mine, myArmies);
    const atNode = (f: Float64Array) => f[to.n];
    const wave = [
      ...holds.filter((h) => this.now - (this.sentTo.get(h.b.id) ?? -1e9) > B.waveSeconds).map((h) => ({ n: h.n, u: atNode(this.fieldOf(h.b, false)), hold: h.b, army: null as ArmyView | null })),
      ...armies.filter((a) => !this.atRally(a)).map((a) => ({ n: a.count, u: atNode(this.fieldOf(a, true)), hold: null as Lieu | null, army: a })),
    ].filter((w) => Number.isFinite(w.u) && secs(w.u, w.n) <= B.gatherSeconds).sort((p, q) => q.n - p.n)[0];
    if (!wave) return null;
    M.waves.push({ at: this.now, n: wave.n });
    this.note('vague de rassemblement');
    if (wave.hold) {
      this.sentTo.set(wave.hold.id, this.now);
      this.log(`envoie ${wave.n} h. de ${wave.hold.kind} ${wave.hold.id} au rassemblement au carrefour ${to.n}`);
      return { t: 'levy', from: [wave.hold.id], pct: this.pctOf(wave.hold), target: site };
    }
    this.log(`envoie son armée ${wave.army!.id} (${wave.n} h.) au rassemblement au carrefour ${to.n}`);
    return { t: 'redirect', armies: [wave.army!.id], target: site };
  }

  /** L'assaut est prêt mais l'armée du lieu de rassemblement est dehors : elle rentre s'y fondre (elle n'y est pas déjà
   *  en route, et ne se bat pas). Au plus un rappel toutes les `freeEvery` s. */
  private freeSlot(view: WorldView, mine: Lieu[], myArmies: ArmyView[], M: NonNullable<RoutierBot['muster']>, rally: Lieu): Command | null {
    if (this.now - this.freedAt < CONFIG.routes.bot.freeEvery) return null;
    const a = myArmies.find((x) => x.id === rally.out) ?? myArmies.find((x) => x.home === rally.id);
    if (!a || a.battle !== undefined || (a.target?.t === 'building' && a.target.id === rally.id)) return null;
    this.freedAt = this.now;
    this.note('libère une place');
    this.log(`rappelle son armée ${a.id} (${a.count} h.) dans ${rally.kind} ${rally.id} : place pour l'assaut de ${M.target}`);
    void view; void mine;
    return { t: 'redirect', armies: [a.id], target: { t: 'building', id: rally.id } };
  }

  /** Un fort au-dessus de son plafond envoie son surplus vers son lieu le plus proche des rivaux (il déserterait). */
  private overflowRoutes(view: WorldView, mine: Lieu[]): Command | null {
    const holds = mine.filter((b) => hold(b));
    if (holds.length < 2) return null;
    const rivals = view.buildings.filter((b) => isLieu(b) && b.owner !== this.id && b.owner !== NEUTRAL && !this.peace.has(b.owner));
    if (!rivals.length) return null;
    const front = holds.map((b) => ({ b, d: Math.min(...rivals.map((r) => dist(r, b))) })).sort((p, q) => p.d - q.d)[0].b;
    for (const b of holds) {
      const cap = b.cap ?? CONFIG.lieux.kinds[b.kind].cap;
      const excess = b.garrison - cap;
      if (b.id === front.id || b.battle !== undefined || b.out !== undefined || excess < CONFIG.routes.bot.overflow) continue;
      // un lieu de rassemblement garde ses hommes
      if (this.muster?.rally === b.id || (this.rallies.get(b.id) ?? -1e9) > this.now) continue;
      if (!Number.isFinite(this.road(b, false, front))) continue;
      const pct = CONFIG.lieux.sendPercents.filter((p) => p <= this.pctOf(b) && Math.floor(b.garrison * p / 100) <= excess + cap * 0.1 && Math.floor(b.garrison * p / 100) >= CONFIG.routes.minArmy).pop();
      if (!pct) continue;
      this.note('débordement');
      this.motive('débordement');
      this.log(`${b.kind} ${b.id} déborde (${Math.round(b.garrison)} / ${cap}) : ${pct} % vers ${front.kind} ${front.id}`);
      return { t: 'levy', from: [b.id], pct, target: { t: 'building', id: front.id } };
    }
    return null;
  }

  /** Une armée postée sans ordre depuis `idleWait` s rentre au plus proche de ses forts ou à son château. */
  private sendHome(mine: Lieu[], myArmies: ArmyView[]): Command | null {
    const homes = mine.filter(hold);
    for (const a of myArmies) {
      if (this.atRally(a)) continue;
      const since = this.idleSince.get(a.id);
      if (since === undefined || this.now - since < (a.ambush ? CONFIG.routes.bot.ambush.keep : CONFIG.routes.bot.idleWait)) continue;
      const h = homes.map((b) => ({ b, u: this.road(a, true, b) })).filter((x) => Number.isFinite(x.u)).sort((p, q) => p.u - q.u)[0];
      if (!h) continue;
      this.idleSince.set(a.id, this.now); // pas deux fois de suite si l'ordre échoue
      this.note('rentre');
      this.motive('retour');
      this.log(`son armée ${a.id} (${a.count} h.) rentre dans ${h.b.kind} ${h.b.id}`);
      return { t: 'redirect', armies: [a.id], target: { t: 'building', id: h.b.id } };
    }
    return null;
  }

  // ------------------------------------------------------------------ cibles des armées en route

  /** Une armée alliée (pas à lui) dont le trajet finit sur ce lieu ? */
  private allyGoing(view: WorldView, b: Vec): boolean {
    return view.armies.some((a) => a.owner !== this.id && this.peace.has(a.owner) && (a.path?.length ?? 0) > 0 && dist(a.path![a.path!.length - 1], b) < 20);
  }

  /** Pourquoi la cible `t` d'une de ses armées n'est plus bonne, ou null. */
  private invalid(view: WorldView, t: Lieu, a: ArmyView, myArmies: ArmyView[]): string | null {
    const name = (pid: PlayerId) => view.players.find((p) => p.id === pid)?.name ?? String(pid);
    if (t.owner !== NEUTRAL && this.peace.has(t.owner)) return `en paix avec ${name(t.owner)}`;
    if (t.kind === 'village') {
      if (t.owner !== NEUTRAL) {
        const seat = t.seat !== undefined ? view.buildings.find((o) => o.id === t.seat) : undefined;
        const holds = !!seat && seat.owner === t.owner;
        const aim = this.aims.get(t.id) ?? (holds ? 'pillage' : 'take');
        if (holds && aim === 'take') return `plus prenable : fort tenu (pris par ${name(t.owner)})`;
        if (holds && (t.burning ?? 0) > 0) return 'déjà en feu';
        if (holds && !this.R.pillage) return 'plus prenable : fort tenu';
      } else {
        // pas de doublon : une autre de ses armées plus près, ou un allié
        const left = (x: ArmyView) => pathLen(x.path ?? [], x);
        if (myArmies.some((o) => o.id !== a.id && o.target?.t === 'building' && o.target.id === t.id && o.battle === undefined && left(o) < left(a))) return 'déjà visé par une autre de nos armées, plus proche';
        if (this.allyGoing(view, t)) return 'déjà visé par un allié';
      }
      return null;
    }
    if (hold(t) && t.owner !== NEUTRAL && t.garrison >= 0) {
      // fort ou château renforcé en route : avec tout ce qui y va, l'assaut échouerait
      const going = this.inboundTo(t, myArmies);
      if (assault(going, t.garrison, true, t.kind) < 0 && !(this.muster && this.muster.target === t.id)) return `garnison trop forte (${Math.round(t.garrison)} h.)`;
    }
    return null;
  }

  /** Toutes les `retargetEvery` s : chaque armée en route vers un lieu qui n'est plus une bonne cible (ou arrêtée faute
   *  de route) est réaffectée à la meilleure cible proche qu'elle peut prendre seule, sinon rentre au plus proche de ses
   *  forts ou à son château (un ordre du bot, noté au journal avec sa raison). */
  private retarget(view: WorldView, mine: Lieu[], myArmies: ArmyView[]): Command | null {
    if (this.now - this.lastRetarget < CONFIG.routes.bot.retargetEvery) return null;
    this.lastRetarget = this.now;
    const byId = new Map(view.buildings.map((b) => [b.id, b] as const));
    const seen = new Set<EntityId>();
    let cmd: Command | null = null;
    for (const a of myArmies) {
      seen.add(a.id);
      if (cmd || a.battle !== undefined) continue;
      const tb = a.target?.t === 'building' ? byId.get(a.target.id) : undefined;
      let why: string | null = null, t: Lieu | undefined;
      if (!tb) {
        // arrêtée en route : elle avait une cible, n'en a plus, n'y est pas (pont brûlé, fort qui barre la route)
        const was = this.lastTarget.get(a.id), wb = was !== undefined ? byId.get(was) : undefined;
        this.lastTarget.delete(a.id);
        if (a.target || !wb || !isLieu(wb) || wb.owner === this.id || (a.path?.length ?? 0) > 0 || dist(a, wb) <= wb.r + 30) continue;
        why = 'plus de route (pont brûlé ou fort qui barre)';
        t = wb;
      } else {
        if (!isLieu(tb) || tb.owner === this.id) { this.lastTarget.delete(a.id); continue; } // rentre chez soi
        this.lastTarget.set(a.id, tb.id);
        t = tb;
        why = this.invalid(view, tb, a, myArmies);
      }
      if (why) cmd = this.reassign(view, mine, myArmies, a, why, t);
    }
    for (const id of [...this.lastTarget.keys()]) if (!seen.has(id)) this.lastTarget.delete(id);
    return cmd;
  }

  /** Nouvelle cible pour l'armée `a` (la meilleure option qu'elle peut prendre seule, à portée), sinon le plus proche de
   *  ses forts ou son château. */
  private reassign(view: WorldView, mine: Lieu[], myArmies: ArmyView[], a: ArmyView, why: string, old?: Lieu): Command | null {
    this.note('réaffectation');
    const opts = this.options(view, mine, myArmies);
    const inbound = new Map<EntityId, number>();
    for (const o of myArmies) if (o.id !== a.id && o.target?.t === 'building') inbound.set(o.target.id, (inbound.get(o.target.id) ?? 0) + o.count);
    let best: { o: Option; s: number } | null = null;
    for (const o of opts) {
      if (o.verdict || o.b.id === old?.id || (inbound.get(o.b.id) ?? 0) >= o.need || a.count < o.need) continue;
      if (o.kind === 'pillage' && (o.b.burning ?? 0) > 0) continue;
      const u = this.road(a, true, o.b);
      if (!Number.isFinite(u) || u > this.reach()) continue;
      const s = (o.need * (1 + secs(u, a.count) / 60)) / o.value;
      if (!best || s < best.s) best = { o, s };
    }
    const what = old ? `${old.kind} ${old.id}` : 'sa cible';
    this.motive(best ? best.o.motif : 'retour');
    if (best) {
      this.sentTo.set(best.o.b.id, this.now);
      this.aims.set(best.o.b.id, best.o.kind);
      this.log(`réaffecte son armée ${a.id} (${a.count} h.) : ${what} ${why} → ${best.o.kind === 'pillage' ? 'pille' : 'attaque'} ${best.o.b.kind} ${best.o.b.id}`);
      return { t: 'redirect', armies: [a.id], target: { t: 'building', id: best.o.b.id } };
    }
    const h = mine.filter(hold).map((b) => ({ b, u: this.road(a, true, b) })).filter((x) => Number.isFinite(x.u)).sort((p, q) => p.u - q.u)[0];
    if (!h) { this.log(`son armée ${a.id} (${a.count} h.) : ${what} ${why}, et aucun de ses forts n'est joignable`); return null; }
    this.log(`réaffecte son armée ${a.id} (${a.count} h.) : ${what} ${why} → rentre dans ${h.b.kind} ${h.b.id}`);
    return { t: 'redirect', armies: [a.id], target: { t: 'building', id: h.b.id } };
  }

  // ------------------------------------------------------------------ observation et journal

  override observed() {
    return {
      ...super.observed(), reach: this.reach(),
      gather: this.muster ? { target: this.muster.target, rally: this.muster.rally, until: this.muster.until } : null,
    };
  }

  /** État d'esprit pour le journal des mesures : cible, menaces, meilleures options et rassemblement. */
  override explain(): Record<string, unknown> | null {
    const view = this.lastView;
    if (!view || !view.me.alive || view.phase !== 'play' || !this.net) return super.explain();
    const name = (pid: PlayerId) => (pid === NEUTRAL ? 'neutre' : view.players.find((p) => p.id === pid)?.name ?? String(pid));
    return {
      cible: this.focusOn ? { royaume: name(this.focusOn.pid), pourquoi: this.focusWhy, encore_s: Math.round(this.focusOn.until - this.now) } : null,
      leader: this.leader !== null ? name(this.leader) : null,
      statut: this.status() || null,
      chateau_vise: this.decap ? { id: this.decap.castle.id, royaume: name(this.decap.castle.owner), besoin: this.decap.need, forts_sur_la_route: this.decap.route.map((b) => b.id), reunissables: this.decap.gather, faisable: this.decap.feasible } : null,
      menaces: this.lastThreats.slice(0, 3).map((t) => ({ armee: t.army.id, royaume: name(t.army.owner), hommes: t.army.count, vise: `${t.to.kind} ${t.to.id}`, dans_s: Math.round(t.eta) })),
      attaques: this.lastOptions.filter((o) => o.verdict !== 'en paix' && o.verdict !== 'trêve').slice(0, 3)
        .map((o) => ({ id: o.b.id, sorte: o.b.kind, maitre: name(o.b.owner), quoi: o.kind === 'pillage' ? 'pillage' : 'prise', besoin: o.need, valeur: Math.round(o.value * 10) / 10, marche_s: Number.isFinite(o.t) ? Math.round(o.t) : null, verdict: o.verdict || 'non examinée' })),
      rassemblement: this.muster ? { cible: this.muster.target, lieu: this.muster.rally, besoin: this.muster.need, encore_s: Math.round(this.muster.until - this.now) } : null,
      ordres_en_attente: this.human.busy,
    };
  }
}
