// Relevé compact d'une partie, pour les lots de parties (`npm run sim -- seeds=1-8 …`, voir server/README.md).
// - une ligne toutes les `every` s (CSV de la partie) : en vie, lieux neutres, plus grand royaume (lieux, part de la
//   terre, hommes), plus forte garnison du moment, colonnes ;
// - éliminations (minute, qui, par qui, combien de lieux au plus) ;
// - survivants à 10, 20, 30 et 45 min ;
// - plus long combat sur un même lieu : suite d'assauts sans trou de plus de `SIEGE_GAP` s (comme le tableau de
//   jouabilité), avec le lieu ;
// - plus forte garnison d'un lieu sur toute la partie (vue chaque seconde).
// Relevé seulement : rien ici ne change une règle.
import { CONFIG, NEUTRAL, isLieu, isWater, territory, typeAt, type Game, type PlayerId } from '@tdr/shared';

/** Relevé seulement : minutes où l'on compte les survivants. */
export const RELEVE_MINUTES = [10, 20, 30, 45];
/** Relevé seulement : courbe des survivants, toutes les `CURVE_STEP` min jusqu'à `CURVE_END`. */
export const CURVE_STEP = 5;
const CURVE_END = 45;
/** Relevé seulement : un combat sur un lieu dure tant qu'il reçoit un assaut au moins toutes les `SIEGE_GAP` s. */
const SIEGE_GAP = 60;
/** Relevé seulement : minutes où l'on note l'éclatement des royaumes (morceaux de territoire). */
export const PIECES_MINUTES = [3, 5, 10, 15, 20, 25, 30];
/** Relevé seulement : « par l'eau », deux morceaux séparés par au plus tant de cases d'eau (50 u) se rejoignent
 *  (une rivière, un bras de mer étroit ; pas la mer). */
const PIECES_WATER_CELLS = 4;

/** Éclatement des royaumes en vie à une minute donnée. Un morceau : cases de terre d'un même royaume qui se touchent
 *  (8 voisines). « Par l'eau » : deux morceaux séparés seulement par une eau étroite (`PIECES_WATER_CELLS`) comptent pour un. */
export interface Pieces {
  /** Morceaux par royaume : médiane et maximum ; morceaux du plus grand royaume. */
  med: number; max: number; big: number;
  /** Part du territoire hors du plus grand morceau (%) : médiane des royaumes et plus grand royaume. */
  outMed: number; outBig: number;
  /** Mêmes comptes en reliant les morceaux par l'eau. */
  waterMed: number; waterMax: number; waterBig: number; waterOutBig: number;
}

export interface Sample {
  min: number; alive: number; neutral: number; columns: number;
  bigName: string; bigLieux: number; bigLand: number; bigMen: number;
  maxGarrison: number; maxGarrisonKind: string;
}
export interface Elimination { min: number; name: string; by: string; maxLieux: number }
export interface Resume {
  seed: number; map: string; bots: number; difficulty: string;
  minutes: number; single: boolean; winner: string;
  survivors: Record<number, number>;
  /** En vie à 0, 5, 10… 45 min (une partie finie garde son dernier compte). */
  curve: number[];
  eliminations: Elimination[];
  /** Plus grand royaume (lieux, % de la terre) aux minutes de `RELEVE_MINUTES`. */
  biggest: Record<number, { lieux: number; land: number }>;
  longestFight: { seconds: number; kind: string; assaults: number; atMin: number };
  maxGarrison: { men: number; kind: string; atMin: number };
  /** Royaumes tombés avec leur dernier château, châteaux élevés (commencés), bans partis et châteaux pris par un ban. */
  castles: { kingdomFalls: number; raised: number; demoted: number; bans: number; banCastles: number };
  /** Hommes partis par désertion (au-dessus du plafond de leur lieu). */
  deserted: number;
  /** Grandes levées des bots contre un château ; châteaux pris à un royaume après 10 min. */
  grand: number;
  castlesLate: number;
  computeSeconds: number;
  /** Éclatement des royaumes aux minutes de `PIECES_MINUTES` atteintes. */
  pieces: Record<number, Pieces>;
  /** Rework « routes » (docs/rework-routes.md §8) ; absent sans réseau de routes. */
  routes?: RoutesResume;
}

/** Mesures du rework « routes » (§8 du document) : courbes toutes les `CURVE_STEP` min (comme les survivants), coupes et
 *  leur issue, flèches, ponts, charrettes, royaume de celui qui prend chaque château. */
export interface RoutesResume {
  /** Forts tenus par royaume en vie (médiane, plus grand), forts neutres, villages neutres, armées en marche (avec un
   *  trajet) et postées, à 0, 5, 10… min. */
  curve: { min: number; fortsMed: number; fortsMax: number; fortsNeutral: number; villagesNeutral: number; marching: number; posted: number; men: number; garFort: number; garCastle: number }[];
  /** Armées (vues toutes les 10 s) : en marche par royaume en vie (moyenne, plus haut), taille (moyenne, plus grosse). */
  armies: { marchingMean: number; marchingMax: number; sizeMean: number; sizeMax: number };
  /** Plus forte garnison d'un fort et d'un château sur toute la partie. */
  garMax: { fort: number; castle: number };
  /** Morts : tous (combats, flèches), dont par les flèches. */
  deaths: { all: number; arrows: number };
  /** Assauts de château d'un royaume (une suite d'assauts sans trou de plus de 60 s) et ceux qui l'ont pris. */
  castleAssaults: { n: number; won: number };
  /** Arrivées sur une cible devenue invalide (`stats.badArrivals`), par raison. */
  badArrivals: Record<string, number>;
  /** Colonnes coupées ; issue du combat de l'arrière : il gagne (reprend la route), il est détruit, pas fini à la fin. */
  cuts: { n: number; rearWon: number; rearLost: number; open: number; rearMen: number };
  arrows: { shot: number; kills: number };
  bridgesBurnt: number;
  carts: { sent: number; arrived: number; pillaged: number; menPillaged: number; lost: number };
  /** Chaque château pris à un royaume : minute, preneur, ses lieux, ses forts et ses hommes juste après. */
  castleTakes: { min: number; by: string; lieux: number; forts: number; men: number; winner: boolean; /** Plus forte armée (hommes de l'assaillant devant le château pendant l'assaut). */ army: number }[];
  /** Fusions d'armées (`routes.merge`) et plus grosse armée vue après une fusion. */
  merges: number; maxArmy: number;
  /** Embuscades posées, charges, colonnes coupées par elles. */
  ambush: { set: number; charges: number; cuts: number };
  /** Retours de partie (A1, A2, A4) : batailles sur route, à plusieurs fronts (secondes en tout), encerclées ;
   *  renforts envoyés (hommes, rejoints, entrés dans le lieu pris, rentrés) ; villages ralliés. */
  fronts?: { battles: number; multi: number; seconds: number; encircled: number };
  supply?: { sent: number; men: number; joined: number; into: number; back: number };
  rallied?: number;
  /** Pactes de non-agression signés, rompus (trahisons). */
  pacts: { signed: number; broken: number };
  /** Décapitation (Paul, 2026-12-15) : assauts de château lancés après 20 min par le royaume qui tenait alors le plus
   *  de lieux ; forts pris par un royaume et pas repris dans les `FORT_HOLD` s ; ordres de défense des bots
   *  (interceptions, rappels et renforts) ; forts pris gardés ou laissés. */
  leaderCastleAssaults: number;
  fortTakes: { n: number; held: number };
  defense: { intercepts: number; recalls: number };
  afterTake: { kept: number; onward: number };
}

/** Relevé seulement : un fort pris « tient » s'il n'est pas repris dans les 5 min. */
const FORT_HOLD = 300;

export class Releve {
  readonly samples: Sample[] = [];
  readonly eliminations: Elimination[] = [];
  private survivors = new Map<number, number>();
  private curve: number[] = [];
  private biggest = new Map<number, { lieux: number; land: number }>();
  private maxLieux = new Map<PlayerId, number>();
  private siege = new Map<number, { from: number; last: number; n: number }>();
  private longest = { seconds: 0, kind: '-', assaults: 0, atMin: 0 };
  private maxGar = { men: 0, kind: '-', atMin: 0 };
  private castlesLate = 0;
  private pieces = new Map<number, Pieces>();
  private everyTicks: number;
  private land = 0;
  /** Routes : courbe, arrières de colonnes coupées suivis (armée → combat vu), prises de châteaux. */
  private routeCurve: RoutesResume['curve'] = [];
  private rears = new Map<number, { fought: boolean }>();
  private cutStats = { n: 0, rearWon: 0, rearLost: 0, open: 0, rearMen: 0 };
  private castleTakes: RoutesResume['castleTakes'] = [];
  private armyAcc = { marchSum: 0, marchN: 0, marchMax: 0, sizeSum: 0, sizeN: 0, sizeMax: 0 };
  private garMax = { fort: 0, castle: 0 };
  /** Assauts de château en cours : château → dernier assaut (tick) ; issues. */
  private castleRuns = new Map<number, number>();
  private castleRunStats = { n: 0, won: 0 };
  /** Assaut en cours sur un château : plus forte armée de l'assaillant devant lui. */
  private attackMax = new Map<number, number>();
  private pacts = { signed: 0, broken: 0 };
  /** Royaume qui tient le plus de lieux (chaque seconde) ; assauts de château qu'il lance après 20 min. */
  private leaderNow: PlayerId | null = null;
  private leaderAssaults = 0;
  /** Forts pris par un royaume : dernier preneur et quand (tick), prises, reprises dans les `FORT_HOLD` s. */
  private fortLast = new Map<number, number>();
  private fortStats = { n: 0, retaken: 0 };

  constructor(private g: Game, everySeconds = 30) { this.everyTicks = Math.max(1, Math.round(everySeconds * CONFIG.tickRate)); }

  private get w() { return this.g.match.world; }
  private min(tick = this.w.tick) { return tick / CONFIG.tickRate / 60; }
  private name(id: PlayerId | null) { return id ? this.w.players.get(id)?.name ?? id : '-'; }

  /** À appeler après chaque `match.step()`. */
  tick() {
    const w = this.w;
    if (w.tick < 0) return;
    for (const e of w.events) {
      if (e.e === 'assault') {
        if (e.kind === 'castle' && e.owner !== NEUTRAL) {
          const last = this.castleRuns.get(e.id);
          if (last === undefined || w.tick - last > SIEGE_GAP * CONFIG.tickRate) {
            this.castleRunStats.n++;
            if (this.min() >= 20 && e.by === this.leaderNow) this.leaderAssaults++;
          }
          this.castleRuns.set(e.id, w.tick);
        }
        const s = this.siege.get(e.id);
        if (s && w.tick - s.last <= SIEGE_GAP * CONFIG.tickRate) { s.last = w.tick; s.n++; this.closeSiege(e.id, s); }
        else this.siege.set(e.id, { from: w.tick, last: w.tick, n: 1 });
      } else if (e.e === 'lieuTaken' && e.kind === 'castle' && e.from !== NEUTRAL) {
        if (this.min() >= 10) this.castlesLate++;
        const last = this.castleRuns.get(e.id);
        if (last !== undefined && w.tick - last <= SIEGE_GAP * CONFIG.tickRate) { this.castleRunStats.won++; this.castleRuns.delete(e.id); }
        if (w.roadNet) this.castleTakes.push({ min: this.min(), by: this.name(e.by), ...this.kingdomOf(e.by), winner: false, army: this.attackMax.get(e.id) ?? 0 });
        this.attackMax.delete(e.id);
      } else if (e.e === 'lieuTaken' && e.kind === 'fort' && e.by !== NEUTRAL) {
        const last = this.fortLast.get(e.id);
        if (last !== undefined && w.tick - last <= FORT_HOLD * CONFIG.tickRate) this.fortStats.retaken++;
        this.fortStats.n++;
        this.fortLast.set(e.id, w.tick);
      } else if (e.e === 'nap') {
        this.pacts.signed++;
      } else if (e.e === 'betrayal' && e.kind === 'nap') {
        this.pacts.broken++;
      } else if (e.e === 'cut') {
        this.cutStats.n++;
        this.cutStats.rearMen += e.rear;
        if (e.rearId !== undefined) this.rears.set(e.rearId, { fought: false });
      } else if (e.e === 'eliminated') {
        this.eliminations.push({ min: this.min(), name: this.name(e.player), by: this.name(e.by), maxLieux: this.maxLieux.get(e.player) ?? 0 });
      }
    }
    if (w.roadNet) for (const bt of w.battles.values()) {
      for (const k of [0, 1] as const) {
        const g = bt.sides[k].garrison, b = g !== null ? w.buildings.get(g) : undefined;
        if (!b || b.kind !== 'castle') continue;
        const men = bt.sides[1 - k].armies.reduce((n, id) => n + (w.armies.get(id)?.count ?? 0), 0);
        if (men > (this.attackMax.get(b.id) ?? 0)) this.attackMax.set(b.id, men);
      }
    }
    if (w.tick % CONFIG.tickRate === 0) this.second();
    for (const m of RELEVE_MINUTES) if (w.tick === m * 60 * CONFIG.tickRate) this.atMinute(m);
    for (const m of PIECES_MINUTES) if (w.tick === m * 60 * CONFIG.tickRate) this.pieces.set(m, this.piecesNow());
    if (w.tick % (CURVE_STEP * 60 * CONFIG.tickRate) === 0) { this.curve.push(this.aliveCount()); if (w.roadNet) this.routePoint(); }
    if (this.rears.size) this.followRears();
    if (w.tick % this.everyTicks === 0) this.sample();
    if (w.roadNet && w.tick % (10 * CONFIG.tickRate) === 0) this.armySample();
  }

  /** Routes, toutes les 10 s : armées en marche par royaume en vie, taille des armées, plus fortes garnisons. */
  private armySample() {
    const w = this.w, per = new Map<PlayerId, number>(), A = this.armyAcc;
    for (const p of w.players.values()) if (p.alive) per.set(p.id, 0);
    for (const a of w.armies.values()) {
      if (a.dead || a.count < 1) continue;
      A.sizeSum += a.count; A.sizeN++; A.sizeMax = Math.max(A.sizeMax, a.count);
      if ((a.path.length || a.target?.t === 'army') && per.has(a.owner)) per.set(a.owner, per.get(a.owner)! + 1);
    }
    for (const n of per.values()) { A.marchSum += n; A.marchN++; A.marchMax = Math.max(A.marchMax, n); }
    for (const b of w.buildings.values()) {
      if (b.owner === NEUTRAL) continue;
      if (b.kind === 'fort') this.garMax.fort = Math.max(this.garMax.fort, Math.floor(b.garrison));
      else if (b.kind === 'castle') this.garMax.castle = Math.max(this.garMax.castle, Math.floor(b.garrison));
    }
  }

  /** Fin de partie (victoire ou limite) : dernier relevé et minutes pas encore atteintes. */
  finish() {
    if (this.samples[this.samples.length - 1]?.min !== this.min()) this.sample();
    const alive = this.aliveCount();
    for (const m of RELEVE_MINUTES) if (!this.survivors.has(m) && this.w.phase === 'over') this.survivors.set(m, alive);
    if (this.w.phase === 'over') while (this.curve.length <= CURVE_END / CURVE_STEP) this.curve.push(alive);
  }

  /** Lieux, forts et hommes (garnisons et armées) d'un royaume. */
  private kingdomOf(pid: PlayerId): { lieux: number; forts: number; men: number } {
    let lieux = 0, forts = 0, men = 0;
    for (const b of this.w.buildings.values()) if (isLieu(b) && b.owner === pid) { lieux++; if (b.kind === 'fort') forts++; men += Math.floor(b.garrison); }
    for (const a of this.w.armies.values()) if (!a.dead && a.owner === pid) men += a.count;
    return { lieux, forts, men };
  }

  /** Routes : un point des courbes (forts, villages neutres, armées). */
  private routePoint() {
    const w = this.w, forts = new Map<PlayerId, number>();
    let fortsNeutral = 0, villagesNeutral = 0, marching = 0, posted = 0, men = 0, garFort = 0, garCastle = 0;
    for (const p of w.players.values()) if (p.alive) forts.set(p.id, 0);
    for (const b of w.buildings.values()) {
      if (b.kind === 'fort') { if (b.owner === NEUTRAL) fortsNeutral++; else if (forts.has(b.owner)) forts.set(b.owner, forts.get(b.owner)! + 1); }
      else if (b.kind === 'village' && b.owner === NEUTRAL) villagesNeutral++;
      if (b.owner !== NEUTRAL && isLieu(b)) {
        men += Math.floor(b.garrison);
        if (b.kind === 'fort') garFort = Math.max(garFort, Math.floor(b.garrison));
        if (b.kind === 'castle') garCastle = Math.max(garCastle, Math.floor(b.garrison));
      }
    }
    for (const a of w.armies.values()) if (!a.dead) { men += a.count; if (a.path.length) marching++; else posted++; }
    const v = [...forts.values()].sort((a, b) => a - b), m = v.length >> 1;
    const med = !v.length ? 0 : v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
    this.routeCurve.push({ min: Math.round(this.min()), fortsMed: med, fortsMax: Math.max(0, ...v), fortsNeutral, villagesNeutral, marching, posted, men, garFort, garCastle });
  }

  /** Issue du combat de l'arrière de chaque colonne coupée : mort, ou sorti de bataille vivant. */
  private followRears() {
    for (const [id, r] of this.rears) {
      const a = this.w.armies.get(id);
      if (!a || a.dead) { this.cutStats.rearLost++; this.rears.delete(id); continue; }
      if (a.battle !== null) r.fought = true;
      else if (r.fought) { this.cutStats.rearWon++; this.rears.delete(id); }
    }
  }

  private aliveCount() { return [...this.w.players.values()].filter((p) => p.alive).length; }

  private closeSiege(id: number, s: { from: number; last: number; n: number }) {
    const sec = (s.last - s.from) / CONFIG.tickRate;
    if (sec > this.longest.seconds) {
      this.longest = { seconds: sec, kind: this.w.buildings.get(id)?.kind ?? '?', assaults: s.n, atMin: this.min(s.from) };
    }
  }

  /** Chaque seconde : plus forte garnison, maximum de lieux par royaume. */
  private second() {
    const counts = new Map<PlayerId, number>();
    // un assaut de château dure tant que sa bataille dure (front limité : souvent plus que l'écart d'une minute)
    for (const bt of this.w.battles.values()) for (const side of bt.sides) if (side.garrison !== null && this.castleRuns.has(side.garrison)) this.castleRuns.set(side.garrison, this.w.tick);
    for (const b of this.w.buildings.values()) {
      // un assaut de château dure tant que sa bataille dure (front limité : souvent plus que l'écart d'une minute)
      if (!isLieu(b) || b.owner === NEUTRAL) continue;
      counts.set(b.owner, (counts.get(b.owner) ?? 0) + 1);
      if (b.garrison > this.maxGar.men) this.maxGar = { men: Math.floor(b.garrison), kind: b.kind, atMin: this.min() };
    }
    for (const [id, n] of counts) if (n > (this.maxLieux.get(id) ?? 0)) this.maxLieux.set(id, n);
    let top: PlayerId | null = null;
    for (const [id, n] of counts) if (top === null || n > (counts.get(top) ?? 0)) top = id;
    this.leaderNow = top;
  }

  private atMinute(m: number) {
    this.survivors.set(m, this.aliveCount());
    const s = this.sample(false);
    this.biggest.set(m, { lieux: s.bigLieux, land: s.bigLand });
  }

  /** Cases de terre (centre hors de l'eau) : calculées une fois, l'eau ne bouge pas. */
  private landMask: Uint8Array | null = null;

  private landShare(): Map<PlayerId, number> {
    const w = this.w, t = territory(w), per = new Map<PlayerId, number>();
    if (!this.landMask) {
      this.landMask = new Uint8Array(t.n * t.n);
      for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
        if (!isWater(typeAt(w.terrain, (i + 0.5) * t.cell, (j + 0.5) * t.cell))) { this.landMask[j * t.n + i] = 1; this.land++; }
      }
    }
    for (let k = 0; k < t.n * t.n; k++) {
      const o = t.owner[k];
      if (o >= 0 && this.landMask[k]) per.set(t.ids[o], (per.get(t.ids[o]) ?? 0) + 1);
    }
    for (const [k, v] of per) per.set(k, (100 * v) / Math.max(1, this.land));
    return per;
  }

  /** Morceaux de territoire de chaque royaume en vie (voir `Pieces`). */
  private piecesNow(): Pieces {
    const w = this.w, t = territory(w), n = t.n;
    this.landShare();
    const mask = this.landMask!;
    const comp = (own: number, viaWater: boolean) => {
      // run[k] : cases d'eau traversées d'affilée pour l'atteindre (255 : pas vue) ; une terre à soi remet à 0.
      const run = new Uint8Array(n * n).fill(255), sizes: number[] = [];
      for (let k0 = 0; k0 < n * n; k0++) {
        if (run[k0] !== 255 || t.owner[k0] !== own || !mask[k0]) continue;
        let size = 0; const stack = [k0]; run[k0] = 0;
        while (stack.length) {
          const k = stack.pop()!, i = k % n, j = (k - i) / n;
          if (mask[k]) size++;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const a = i + di, b = j + dj, q = b * n + a;
            if (!(di || dj) || a < 0 || b < 0 || a >= n || b >= n) continue;
            const r = t.owner[q] === own && mask[q] ? 0 : viaWater && !mask[q] && t.owner[q] < 0 ? run[k] + 1 : 255;
            if (r <= PIECES_WATER_CELLS && r < run[q]) { run[q] = r; stack.push(q); }
          }
        }
        sizes.push(size);
      }
      const total = sizes.reduce((x, y) => x + y, 0);
      return { count: sizes.length, out: total ? (100 * (total - Math.max(...sizes))) / total : 0, total };
    };
    const strict: { count: number; out: number; total: number }[] = [], water: typeof strict = [];
    t.ids.forEach((id, o) => {
      if (!w.players.get(id)?.alive) return;
      const s = comp(o, false);
      if (!s.count) return;
      strict.push(s); water.push(comp(o, true));
    });
    const big = strict.reduce((bi, s, i) => (s.total > (strict[bi]?.total ?? -1) ? i : bi), 0);
    const med = (v: number[]) => { if (!v.length) return 0; const a = [...v].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
    return {
      med: med(strict.map((s) => s.count)), max: Math.max(0, ...strict.map((s) => s.count)), big: strict[big]?.count ?? 0,
      outMed: med(strict.map((s) => s.out)), outBig: strict[big]?.out ?? 0,
      waterMed: med(water.map((s) => s.count)), waterMax: Math.max(0, ...water.map((s) => s.count)), waterBig: water[big]?.count ?? 0, waterOutBig: water[big]?.out ?? 0,
    };
  }

  private sample(keep = true): Sample {
    const w = this.w;
    const lieux = new Map<PlayerId, number>(), men = new Map<PlayerId, number>();
    let neutral = 0, maxGarrison = 0, maxGarrisonKind = '-', columns = 0;
    for (const b of w.buildings.values()) {
      if (!isLieu(b)) continue;
      if (b.owner === NEUTRAL) { neutral++; continue; }
      lieux.set(b.owner, (lieux.get(b.owner) ?? 0) + 1);
      men.set(b.owner, (men.get(b.owner) ?? 0) + Math.floor(b.garrison));
      if (b.garrison > maxGarrison) { maxGarrison = Math.floor(b.garrison); maxGarrisonKind = b.kind; }
    }
    for (const a of w.armies.values()) {
      if (a.dead) continue;
      columns++;
      men.set(a.owner, (men.get(a.owner) ?? 0) + a.count);
    }
    let big: PlayerId | null = null, bigLieux = 0;
    for (const [id, n] of lieux) if (n > bigLieux) { bigLieux = n; big = id; }
    const share = this.landShare();
    const s: Sample = {
      min: this.min(), alive: this.aliveCount(), neutral, columns,
      bigName: this.name(big), bigLieux, bigLand: big ? share.get(big) ?? 0 : 0, bigMen: big ? men.get(big) ?? 0 : 0,
      maxGarrison, maxGarrisonKind,
    };
    if (keep) this.samples.push(s);
    return s;
  }

  csv(): string {
    const head = 'minute;en_vie;lieux_neutres;colonnes;plus_grand;ses_lieux;sa_terre_pct;ses_hommes;plus_forte_garnison;sorte';
    const r = (v: number) => v.toFixed(1).replace('.', ',');
    return [head, ...this.samples.map((s) => [r(s.min), s.alive, s.neutral, s.columns, s.bigName, s.bigLieux, r(s.bigLand), s.bigMen, s.maxGarrison, s.maxGarrisonKind].join(';'))].join('\n') + '\n';
  }

  resume(meta: { seed: number; map: string; bots: number; difficulty: string; computeSeconds: number }): Resume {
    const w = this.w, alive = [...w.players.values()].filter((p) => p.alive);
    for (const [id, s] of this.siege) if (s.n >= 2) this.closeSiege(id, s);
    const single = w.phase === 'over' && alive.length <= 1;
    return {
      ...meta, minutes: this.min(), single, winner: single && alive[0] ? alive[0].name : '-',
      survivors: Object.fromEntries(this.survivors), curve: this.curve, eliminations: this.eliminations,
      biggest: Object.fromEntries(this.biggest), longestFight: this.longest, maxGarrison: this.maxGar,
      castles: { kingdomFalls: w.stats.kingdomFalls ?? 0, raised: w.stats.raised ?? 0, demoted: w.stats.castlesDemoted ?? 0, bans: w.stats.bans, banCastles: w.stats.banCastles },
      deserted: Math.round(w.stats.deserted ?? 0),
      grand: this.g.bots.reduce((n, b) => n + (b.decisions['grande levée'] ?? 0), 0),
      castlesLate: this.castlesLate,
      pieces: Object.fromEntries(this.pieces),
      ...(w.roadNet ? { routes: this.routesResume(single ? alive[0]?.name ?? null : null) } : {}),
    };
  }

  private botCount(k: string) { return this.g.bots.reduce((n, b) => n + (b.decisions[k] ?? 0), 0); }

  private routesResume(winner: string | null): RoutesResume {
    const st = this.w.stats, A = this.armyAcc;
    return {
      curve: this.routeCurve,
      cuts: { ...this.cutStats, open: this.rears.size },
      arrows: { shot: st.arrowsShot ?? 0, kills: st.arrowKills ?? 0 },
      bridgesBurnt: st.bridgesBurnt ?? 0,
      carts: { sent: st.cartsSent ?? 0, arrived: st.cartsArrived ?? 0, pillaged: st.cartsPillaged ?? 0, menPillaged: st.cartMenPillaged ?? 0, lost: st.cartsLost ?? 0 },
      castleTakes: this.castleTakes.map((c) => ({ ...c, winner: c.by === winner })),
      armies: { marchingMean: A.marchN ? A.marchSum / A.marchN : 0, marchingMax: A.marchMax, sizeMean: A.sizeN ? A.sizeSum / A.sizeN : 0, sizeMax: A.sizeMax },
      garMax: { ...this.garMax },
      deaths: { all: [...this.w.players.values()].reduce((n, p) => n + p.stats.soldiersKilled, 0), arrows: st.arrowKills ?? 0 },
      castleAssaults: { ...this.castleRunStats },
      badArrivals: { ...(st.badArrivals ?? {}) },
      merges: st.merges ?? 0, maxArmy: Math.max(st.maxArmy ?? 0, A.sizeMax),
      ambush: { set: st.ambushes ?? 0, charges: st.ambushCharges ?? 0, cuts: st.ambushCuts ?? 0 },
      fronts: { battles: st.frontBattles ?? 0, multi: st.multiFront ?? 0, seconds: (st.multiFrontTicks ?? 0) / CONFIG.tickRate, encircled: st.encircledBattles ?? 0 },
      supply: { sent: st.supplies ?? 0, men: st.supplyMen ?? 0, joined: st.supplyJoined ?? 0, into: st.supplyInto ?? 0, back: st.supplyLost ?? 0 },
      rallied: st.rallied ?? 0,
      pacts: { ...this.pacts },
      leaderCastleAssaults: this.leaderAssaults,
      fortTakes: { n: this.fortStats.n, held: this.fortStats.n - this.fortStats.retaken },
      defense: { intercepts: this.botCount('interception'), recalls: this.botCount('renfort (armée)') + this.botCount('renfort (levée)') },
      afterTake: { kept: this.botCount('fort gardé'), onward: this.botCount('continue après une prise') },
    };
  }
}
