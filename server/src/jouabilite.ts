// Tableau de jouabilité de la refonte « Lieux, colonnes et châteaux » (docs/rework.md) : relevé d'une partie sans rendu.
// - fin : un seul survivant (durée), sinon classement à `lieux.safetyMinutes` par nombre de lieux ;
// - éliminations (minute de chacune, la première surtout) et agonie (de la moitié de son maximum de lieux à l'élimination) ;
// - prises de lieux par minute ; attaques reçues par royaume (le plus attaqué est-il le leader ou un faible ?) ;
// - batailles (nombre, taille médiane), interceptions ; lieux neutres restants à 3, 6 et 10 min.
// - chantiers (étape 3) : aménagements achevés, hommes payés, assauts contre des lieux à remparts, niveaux
//   perdus à la prise, ce qui tient encore à la fin.
// - jouabilité (après le passage UI) : survivants à 25, 35 et 45 min ; sièges (un lieu attaqué au moins une fois par
//   minute : la plus longue suite, la médiane) ; lieux pris 3 fois ou plus ; part de la terre tenue par le plus grand
//   royaume à 3 min ; lieux au bord de l'eau qui ont changé de mains.
import { CONFIG, NEUTRAL, isLieu, isWater, rempartsMult, structureCost, territory, typeAt, waterDistance, type Game, type PlayerId } from '@tdr/shared';

const median = (v: number[]) => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const f1 = (v: number) => v.toFixed(1).replace('.', ',');
/** Relevé seulement (pas une règle) : minutes où l'on compte les survivants. */
const SURVIVOR_MINUTES = [25, 35, 45];
/** Relevé seulement : un siège dure tant que le lieu reçoit un assaut au moins toutes les `SIEGE_GAP` s. */
const SIEGE_GAP = 60;
/** Relevé seulement : un lieu est « au bord de l'eau » à moins de `WATERSIDE` u d'une rivière, d'un lac ou d'un gué. */
const WATERSIDE = 150;
/** Relevé seulement : minute où l'on mesure la part de terre du plus grand royaume. */
const SHARE_MINUTE = 3;

export class Jouabilite {
  private minuteTicks = 60 * CONFIG.tickRate;
  /** Prises de lieux par minute de jeu. */
  private takes: number[] = [];
  /** Assauts reçus par royaume, et rang (par lieux) de la cible au moment de chacun. */
  private assaults = new Map<PlayerId, number>();
  private assaultRanks: { rank: number; alive: number }[] = [];
  private battles: number[] = [];
  private interceptions = 0;
  private maxLieux = new Map<PlayerId, number>();
  /** Moment où le royaume est passé sous la moitié de son maximum (effacé s'il remonte). */
  private halfAt = new Map<PlayerId, number>();
  private agony = new Map<PlayerId, number>();
  private neutralsAt = new Map<number, number>();
  private counts = new Map<PlayerId, number>();
  private tickMs = 0;
  private ticks = 0;
  /** Chantiers achevés, par « sorte niveau » (remparts 1, remparts 2…). */
  private built = new Map<string, number>();
  private builtAt: number[] = [];
  /** Assauts contre un lieu à remparts actifs (id → oui), et combien de ces lieux sont tombés. */
  private walled = new Set<number>();
  private walledAssaults = 0;
  private walledTaken = 0;
  /** Châteaux pris à un royaume (minute de chaque prise). */
  private castlesTaken: number[] = [];
  /** Diplomatie (étape 4) : pactes de non-agression conclus, alliances conclues, trahisons, chute générale. */
  private diplo = { naps: 0, pacts: 0, betrayals: 0, napEnds: 0, endAt: -1 };
  /** Survivants aux minutes de `SURVIVOR_MINUTES`. */
  private survivorsAt = new Map<number, number>();
  /** Sièges : suite en cours par lieu (premier et dernier assaut, en ticks), et durées (s) des suites closes. */
  private siege = new Map<number, { from: number; last: number; n: number }>();
  private sieges: number[] = [];
  /** Prises de chaque lieu (toutes, neutres comprises) et lieux pris à un royaume (au bord de l'eau ou non). */
  private takenBy = new Map<number, number>();
  private changed = new Set<number>();
  private waterside: Set<number> | null = null;
  /** Lieux présents au départ. */
  private initial = new Set<number>();
  /** Châteaux tombés par encerclement. */
  private encircleCastles = 0;
  /** Part de la terre tenue par le plus grand royaume à `SHARE_MINUTE` min. */
  private share: { pct: number; who: PlayerId } | null = null;

  constructor(private g: Game) {}

  private minute() { return Math.floor(this.g.match.world.tick / this.minuteTicks); }

  tick(ms: number) {
    const w = this.g.match.world;
    this.tickMs += ms;
    this.ticks++;
    const counts = new Map<PlayerId, number>();
    let neutrals = 0;
    for (const b of w.buildings.values()) {
      if (!isLieu(b)) continue;
      if (b.owner === NEUTRAL) neutrals++;
      else counts.set(b.owner, (counts.get(b.owner) ?? 0) + 1);
    }
    this.counts = counts;
    if (!this.waterside) {
      this.waterside = new Set();
      for (const b of w.buildings.values()) {
        if (!isLieu(b)) continue;
        this.initial.add(b.id);
        if (waterDistance(w.terrain, b.x, b.y, WATERSIDE) < WATERSIDE) this.waterside.add(b.id);
      }
    }
    for (const m of SURVIVOR_MINUTES) if (w.tick === m * this.minuteTicks) this.survivorsAt.set(m, [...w.players.values()].filter((p) => p.alive).length);
    if (w.tick === SHARE_MINUTE * this.minuteTicks) this.share = this.biggestShare();
    for (const m of [3, 6, 10]) if (w.tick === m * this.minuteTicks) this.neutralsAt.set(m, neutrals);
    for (const p of w.players.values()) {
      if (!p.alive) continue;
      const n = counts.get(p.id) ?? 0, max = Math.max(this.maxLieux.get(p.id) ?? 0, n);
      this.maxLieux.set(p.id, max);
      if (n <= max / 2 && max >= 2) { if (!this.halfAt.has(p.id)) this.halfAt.set(p.id, w.tick); }
      else this.halfAt.delete(p.id);
    }
    const ranked = [...w.players.values()].filter((p) => p.alive).map((p) => ({ id: p.id, n: counts.get(p.id) ?? 0 })).sort((a, b) => b.n - a.n);
    for (const e of w.events) {
      if (e.e === 'lieuTaken') {
        const m = this.minute(); this.takes[m] = (this.takes[m] ?? 0) + 1;
        this.takenBy.set(e.id, (this.takenBy.get(e.id) ?? 0) + 1);
        if (e.from !== NEUTRAL) this.changed.add(e.id);
        if (this.walled.delete(e.id)) this.walledTaken++;
        if (e.kind === 'castle' && e.from !== NEUTRAL) this.castlesTaken.push(w.tick / this.minuteTicks);
      } else if (e.e === 'encircleFall') {
        if (e.kind === 'castle') this.encircleCastles++;
      } else if (e.e === 'built') {
        const k = `${e.kind} ${e.level}`;
        this.built.set(k, (this.built.get(k) ?? 0) + 1);
        this.builtAt.push(w.tick / this.minuteTicks);
      }
      if (e.e === 'assault') {
        const s = this.siege.get(e.id);
        if (s && w.tick - s.last <= SIEGE_GAP * CONFIG.tickRate) { s.last = w.tick; s.n++; }
        else { if (s) this.closeSiege(s); this.siege.set(e.id, { from: w.tick, last: w.tick, n: 1 }); }
        const b = w.buildings.get(e.id);
        if (b && rempartsMult(b) > 1) { if (!this.walled.has(e.id)) this.walledAssaults++; this.walled.add(e.id); }
        else this.walled.delete(e.id);
      }
      if (e.e === 'assault' && e.owner !== NEUTRAL) {
        this.assaults.set(e.owner, (this.assaults.get(e.owner) ?? 0) + 1);
        const n = counts.get(e.owner) ?? 0;
        // rang : 1 + nombre de royaumes qui ont strictement plus de lieux (ex aequo au même rang)
        this.assaultRanks.push({ rank: 1 + ranked.filter((r) => r.n > n).length, alive: ranked.length });
      } else if (e.e === 'combat') this.battles.push(e.a.count + e.b.count);
      else if (e.e === 'intercept') this.interceptions++;
      else if (e.e === 'nap') this.diplo.naps++;
      else if (e.e === 'napEnd') this.diplo.napEnds++;
      else if (e.e === 'pact') this.diplo.pacts++;
      else if (e.e === 'betrayal') this.diplo.betrayals++;
      else if (e.e === 'alliancesEnd') this.diplo.endAt = w.tick / this.minuteTicks;
      else if (e.e === 'eliminated') {
        const h = this.halfAt.get(e.player);
        this.agony.set(e.player, h === undefined ? 0 : (w.tick - h) / CONFIG.tickRate / 60);
      }
    }
  }

  /** Une suite d'assauts close : on ne garde que les vrais sièges (au moins deux assauts). */
  private closeSiege(s: { from: number; last: number; n: number }) {
    if (s.n >= 2) this.sieges.push((s.last - s.from) / CONFIG.tickRate);
  }

  /** Part de la terre (cases dont le centre n'est pas sur l'eau) tenue par le plus grand royaume. */
  private biggestShare(): { pct: number; who: PlayerId } {
    const w = this.g.match.world, t = territory(w), per = new Map<number, number>();
    let land = 0;
    for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
      if (isWater(typeAt(w.terrain, (i + 0.5) * t.cell, (j + 0.5) * t.cell))) continue;
      land++;
      const o = t.owner[j * t.n + i];
      if (o >= 0) per.set(o, (per.get(o) ?? 0) + 1);
    }
    let best = -1, n = 0;
    for (const [o, v] of per) if (v > n) { n = v; best = o; }
    return { pct: (100 * n) / Math.max(1, land), who: best >= 0 ? t.ids[best] : NEUTRAL };
  }

  /** Relevés de la jouabilité : durée, sièges, lieux disputés, avance du début, bords de l'eau. */
  private playReport(): string[] {
    const w = this.g.match.world, mins = w.tick / this.minuteTicks, out: string[] = [];
    const alive = [...w.players.values()].filter((p) => p.alive).length;
    const single = w.phase === 'over' && alive <= 1 ? mins : null;
    out.push(`Survivants : ${SURVIVOR_MINUTES.map((m) => `${m} min ${this.survivorsAt.get(m) ?? (mins < m ? alive : '-')}`).join(', ')} ; survivant unique ${single === null ? 'jamais' : `à ${f1(single)} min`}`);
    const sieges = [...this.sieges];
    for (const s of this.siege.values()) if (s.n >= 2) sieges.push((s.last - s.from) / CONFIG.tickRate);
    out.push(`Sièges (assaut au moins toutes les ${SIEGE_GAP} s, 2 assauts ou plus) : ${sieges.length}, le plus long ${f1(Math.max(0, ...sieges) / 60)} min, médiane ${f1(median(sieges) / 60)} min, plus de 3 min ${sieges.filter((v) => v > 180).length}`);
    const many = [...this.takenBy.values()].filter((v) => v >= 3).length;
    out.push(`Lieux pris 3 fois ou plus : ${many} (le plus pris : ${Math.max(0, ...this.takenBy.values())} fois)`);
    out.push(`Plus grand royaume à ${SHARE_MINUTE} min : ${this.share ? `${f1(this.share.pct)} % de la terre (${w.players.get(this.share.who)?.name ?? '-'})` : '-'}`);
    const ws = this.waterside ?? new Set<number>();
    const changed = [...this.changed].filter((id) => this.initial.has(id));
    const wsChanged = changed.filter((id) => ws.has(id)).length;
    const other = this.initial.size - ws.size, otherChanged = changed.length - wsChanged;
    const pct = (a: number, b: number) => Math.round((100 * a) / Math.max(1, b));
    out.push(`Lieux au bord de l'eau (< ${WATERSIDE} u) : ${ws.size} sur ${this.initial.size} au départ ; pris à un royaume ${wsChanged} (${pct(wsChanged, ws.size)} %), ailleurs ${otherChanged} sur ${other} (${pct(otherChanged, other)} %)`);
    const st = w.stats;
    out.push(`Encerclements : ${st.encircled} commencés, ${st.encircleTaken} lieux tombés ainsi (dont ${this.encircleCastles} châteaux)`);
    out.push(`Villages ralliés (passés au royaume le plus influent, sans bataille) : ${st.rallied ?? 0}`);
    out.push(`Ban : ${st.bans} levés, ${st.banTaken} lieux pris par lui (dont ${st.banCastles} châteaux)`);
    return out;
  }

  report(): string {
    const w = this.g.match.world, mins = w.tick / this.minuteTicks;
    const name = (id: PlayerId) => w.players.get(id)?.name ?? id;
    const out: string[] = [];
    const alive = [...w.players.values()].filter((p) => p.alive);
    if (w.phase === 'over' && alive.length <= 1) out.push(`Fin : un seul survivant (${alive[0] ? name(alive[0].id) : 'personne'}) à ${f1(mins)} min`);
    else {
      out.push(`Fin : pas de survivant unique à ${f1(mins)} min (${alive.length} en vie) — classement par lieux :`);
      const rank = alive.map((p) => ({ p, n: this.counts.get(p.id) ?? 0 })).sort((a, b) => b.n - a.n);
      out.push('  ' + rank.map((r) => `${name(r.p.id)} ${r.n}`).join(', '));
    }
    const elim = [...w.players.values()].filter((p) => !p.alive && p.eliminatedTick !== null).sort((a, b) => a.eliminatedTick! - b.eliminatedTick!);
    out.push(`Éliminations (${elim.length}) : ${elim.map((p) => f1(p.eliminatedTick! / this.minuteTicks)).join(' · ') || 'aucune'} min`);
    out.push(...this.playReport());
    out.push(`Première élimination : ${elim[0] ? `${f1(elim[0].eliminatedTick! / this.minuteTicks)} min (${name(elim[0].id)})` : 'aucune'}`);
    const ag = [...this.agony.values()];
    out.push(`Agonie (moitié du max de lieux → élimination) : médiane ${f1(median(ag))} min, max ${f1(Math.max(0, ...ag))} min`);
    const full = Math.floor(mins);
    const perMin = Array.from({ length: Math.max(1, Math.ceil(mins)) }, (_, i) => this.takes[i] ?? 0);
    const takes = perMin.reduce((s, v) => s + v, 0);
    const empty = perMin.slice(0, full).filter((v) => v === 0).length;
    out.push(`Prises de lieux : ${takes} (${f1(takes / Math.max(mins, 1e-9))}/min), minutes sans prise : ${empty} sur ${full}`);
    out.push(`  par minute : ${perMin.join(' ')}`);
    const att = [...w.players.keys()].map((id) => ({ id, n: this.assaults.get(id) ?? 0 }));
    const most = att.reduce((a, b) => (b.n > a.n ? b : a), att[0]);
    const mean = att.reduce((s, a) => s + a.n, 0) / Math.max(1, att.length);
    const lead = this.assaultRanks.filter((r) => r.rank === 1).length;
    const weak = this.assaultRanks.filter((r) => r.rank > r.alive / 2).length;
    const total = Math.max(1, this.assaultRanks.length);
    out.push(`Assauts reçus par royaume : max ${most?.n ?? 0} (${most ? name(most.id) : '-'}), moyenne ${f1(mean)}`);
    out.push(`  cibles : leader du moment ${Math.round((100 * lead) / total)} %, moitié faible ${Math.round((100 * weak) / total)} % (${this.assaultRanks.length} assauts sur des royaumes)`);
    if (most) {
      const r = this.assaultRanksOf(most.id);
      out.push(`  le plus attaqué (${name(most.id)}) : ${r}`);
    }
    out.push(`Batailles : ${this.battles.length}, taille médiane ${Math.round(median(this.battles))} hommes ; interceptions : ${this.interceptions}`);
    out.push(...this.worksReport());
    out.push(`Lieux neutres restants : ${[3, 6, 10].map((m) => `${m} min ${this.neutralsAt.get(m) ?? '-'}`).join(', ')}`);
    out.push(`Calcul : ${(this.tickMs / Math.max(1, this.ticks)).toFixed(2).replace('.', ',')} ms par tick`);
    return out.join('\n');
  }

  /** Chantiers : ce qui a été bâti, payé, attaqué, perdu, et ce qui tient à la fin. */
  private worksReport(): string[] {
    const w = this.g.match.world, st = w.stats;
    const n = (k: string) => this.built.get(k) ?? 0;
    let men = st.engines.built * CONFIG.lieux.engine.cost;
    for (const [k, v] of this.built) {
      if (k.startsWith('engine') || k.startsWith('castle')) continue;
      const [kind, level] = k.split(' ');
      men += v * structureCost(kind as 'remparts', Number(level));
    }
    const out: string[] = [];
    out.push(`Chantiers achevés : remparts I ${n('remparts 1')}, remparts II ${n('remparts 2')}, caserne ${n('caserne 1')} ; hommes payés ${men}`);
    const wl = st.walls ?? { built: 0, cells: 0, breached: 0, razed: 0, lost: 0, breachMen: 0 };
    out.push(`Murs : ${wl.built} achevés (${wl.cells} cases), ${wl.breached} brèches (${wl.breachMen} hommes perdus à les ouvrir), ${wl.razed} rasés par leur maître, ${wl.lost} écroulés (terres perdues)`);
    const at = this.builtAt.sort((a, b) => a - b);
    if (at.length) out.push(`  premier achevé à ${f1(at[0])} min, médiane ${f1(median(at))} min`);
    const en = st.engines;
    const ct = this.castlesTaken;
    out.push(`Châteaux élevés : commencés ${st.raised ?? 0}, achevés ${n('castle 1')} ; royaumes tombés avec leur dernier château ${st.kingdomFalls ?? 0}`);
    out.push(`Châteaux pris : ${ct.length}${ct.length ? ` (${ct.slice(0, 12).map(f1).join(' · ')}${ct.length > 12 ? ' …' : ''} min)` : ''}`);
    out.push(`Engins de siège : bâtis ${en.built}, partis ${en.launched}, arrivés ${en.arrived}, détruits avec leur colonne ${en.lost}`);
    out.push(`Routes : flèches ${st.arrowsShot ?? 0} (tués ${st.arrowKills ?? 0}), colonnes coupées ${st.cuts ?? 0}, ponts brûlés ${st.bridgesBurnt ?? 0} ; charrettes ${st.cartsSent ?? 0} parties, ${st.cartsArrived ?? 0} arrivées, ${st.cartsPillaged ?? 0} pillées (${st.cartMenPillaged ?? 0} recrues), ${st.cartsLost ?? 0} perdues ; fusions ${st.merges ?? 0} (plus grosse armée ${st.maxArmy ?? 0}) ; embuscades ${st.ambushes ?? 0} (charges ${st.ambushCharges ?? 0}, coupes ${st.ambushCuts ?? 0}) ; batailles à plusieurs fronts ${st.multiFront ?? 0} (${st.multiFront ? ((st.multiFrontTicks ?? 0) / st.multiFront / CONFIG.tickRate).toFixed(1) : '—'} s en moyenne) ; renforts ${st.supplies ?? 0} (${st.supplyMen ?? 0} hommes, ${st.supplyJoined ?? 0} arrivés, ${st.supplyInto ?? 0} entrés dans le lieu pris, ${st.supplyLost ?? 0} rentrés)`);
    const dp = this.diplo;
    out.push(`Diplomatie : pactes de non-agression ${dp.naps} (expirés ${dp.napEnds}), alliances ${dp.pacts}, trahisons ${dp.betrayals}${dp.endAt >= 0 ? ` ; tout tombe à ${f1(dp.endAt)} min` : ''}`);
    out.push(`Assauts contre un lieu à remparts : ${this.walledAssaults}, dont tombés ${this.walledTaken} ; niveaux perdus à la prise : ${st.structuresLost}`);
    const standing = new Map<string, number>();
    let lieux = 0, equipped = 0;
    for (const b of w.buildings.values()) {
      if (!isLieu(b) || b.owner === NEUTRAL) continue;
      lieux++;
      let any = false;
      for (const s of b.structures) if (s && s.level > 0) { any = true; const k = s.kind === 'remparts' ? `remparts ${s.level === 2 ? 'II' : 'I'}` : s.kind; standing.set(k, (standing.get(k) ?? 0) + 1); }
      if (any) equipped++;
    }
    out.push(`À la fin : ${equipped} lieux aménagés sur ${lieux} (${[...standing].map(([k, v]) => `${k} ${v}`).join(', ') || 'rien'})`);
    return out;
  }

  /** Le plus attaqué : son maximum de lieux et sa place au classement des maxima. */
  private assaultRanksOf(id: PlayerId): string {
    const max = this.maxLieux.get(id) ?? 0;
    const place = 1 + [...this.maxLieux.values()].filter((v) => v > max).length;
    const n = this.maxLieux.size;
    const kind = place === 1 ? 'le leader' : place <= Math.ceil(n / 4) ? 'parmi les forts' : place > n / 2 ? 'un faible' : 'au milieu';
    return `${max} lieux au plus, ${place}e sur ${n} — ${kind}`;
  }
}
