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
import { CONFIG, type Difficulty, type LieuBotLimits } from '../config';
import type { BattleView, BuildingView, Command, WorldView } from '../messages';
import { Rng } from '../rng';
import { NEUTRAL, type EntityId, type LieuKind, type Personality, type PlayerId } from '../types';
import type { Terrain } from '../world/terrain';
import type { Bot } from './bot';
import { HumanLayer } from './human';

type Lieu = BuildingView & { kind: LieuKind };
const LIEUX = new Set<string>(['village', 'bourg', 'ville', 'castle', 'fortin']);
const isLieu = (b: BuildingView): b is Lieu => LIEUX.has(b.kind);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

export class SeigneurBot implements Bot {
  readonly journal: { t: number; text: string }[] = [];
  readonly decisions: Record<string, number> = {};
  readonly human: HumanLayer;
  private limits: LieuBotLimits;
  private rng: Rng;
  private started = false;
  /** Dernière garnison vue de chaque lieu d'un royaume (et quand). */
  private seen = new Map<EntityId, { g: number; t: number }>();
  /** Dernière levée vers chaque cible (s) : on ne la redécide pas aussitôt. */
  private sentTo = new Map<EntityId, number>();
  private now = 0;

  constructor(readonly id: PlayerId, _terrain: Terrain, seed: number, readonly personality: Personality, difficulty: Difficulty = 'normal') {
    this.rng = new Rng(seed);
    this.limits = CONFIG.lieux.bots[difficulty];
    this.human = new HumanLayer(id, this.rng, difficulty, (p) => p === id);
  }

  private note(k: string) { this.decisions[k] = (this.decisions[k] ?? 0) + 1; }
  private log(text: string) { if (this.journal.length < 400) this.journal.push({ t: Math.round(this.now), text }); }

  think(raw: WorldView): Command[] {
    this.now = raw.tick / CONFIG.tickRate;
    if (!raw.me.alive || raw.phase !== 'play') return [];
    if (!this.started) { this.human.learn(raw); this.started = true; }
    for (const b of raw.buildings) if (b.owner !== this.id && b.owner !== NEUTRAL && b.garrison >= 0) this.seen.set(b.id, { g: b.garrison, t: this.now });
    const view = this.human.perceive(raw);
    if (!this.human.busy) this.human.plan(this.decide(view), view);
    return this.human.release(view, this.now);
  }

  // ------------------------------------------------------------------ estimations

  /** Plus grand pourcentage d'envoi qui garde la part voulue des hommes dans le lieu. */
  private maxPct(b: Lieu): number {
    const keep = b.kind === 'castle' ? this.limits.castleKeep : this.limits.keep;
    const ok = CONFIG.lieux.sendPercents.filter((p) => p <= (1 - keep) * 100 + 1e-9);
    return ok.length ? ok[ok.length - 1] : 0;
  }

  /** Garnison estimée d'un lieu : vue, ou dernière vue plus sa production depuis (au plus son plafond). */
  private garrisonOf(b: Lieu): number {
    if (b.garrison >= 0) return b.garrison;
    const s = this.seen.get(b.id), stats = CONFIG.lieux.kinds[b.kind];
    if (!s) return stats.cap * 0.6;
    return Math.min(stats.cap, s.g + stats.production * (this.now - s.t));
  }

  /** Hommes à envoyer pour prendre un lieu à `d` u : défense estimée à l'arrivée × marge. */
  private need(b: Lieu, d: number): number {
    const stats = CONFIG.lieux.kinds[b.kind];
    const travel = d / CONFIG.speed.base;
    const g = b.owner === NEUTRAL ? b.garrison : Math.min(stats.cap, this.garrisonOf(b) + stats.production * travel);
    return Math.ceil(g * (b.defense ?? stats.defense) * this.limits.margin) + 1;
  }

  // ------------------------------------------------------------------ décision

  private decide(view: WorldView): Command[] {
    const mine = view.buildings.filter((b): b is Lieu => isLieu(b) && b.owner === this.id);
    if (!mine.length) return [];
    const free = mine.filter((b) => b.battle === undefined && b.garrison >= 1);
    // hommes déjà en route vers chaque cible
    const inbound = new Map<EntityId, number>();
    for (const a of view.armies) if (a.owner === this.id && a.target?.t === 'building') inbound.set(a.target.id, (inbound.get(a.target.id) ?? 0) + a.count);

    const defend = this.defend(view, mine, free, inbound);
    if (defend) return [defend];
    const attack = this.attack(view, mine, free, inbound);
    if (attack) return [attack];
    const regroup = this.regroup(view, mine, free);
    return regroup ? [regroup] : [];
  }

  /** Sources les plus proches d'une cible, à sa portée ; un seul pourcentage pour toutes (une seule levée). */
  private plan(target: { x: number; y: number; id: EntityId }, need: number, free: Lieu[]): { from: EntityId[]; pct: number } | null {
    const near = free.filter((b) => b.id !== target.id && dist(b, target) <= this.limits.reach && this.maxPct(b) > 0)
      .sort((a, b) => dist(a, target) - dist(b, target)).slice(0, 3);
    for (const pct of CONFIG.lieux.sendPercents) {
      const from: EntityId[] = [];
      let sum = 0;
      for (const b of near) {
        if (pct > this.maxPct(b)) continue;
        const n = Math.floor(b.garrison * pct / 100);
        if (n < 1) continue;
        from.push(b.id);
        sum += n;
        if (sum >= need) return { from, pct };
      }
    }
    return null;
  }

  private levy(from: EntityId[], pct: number, target: EntityId): Command {
    this.sentTo.set(target, this.now);
    return { t: 'levy', from, pct, target: { t: 'building', id: target } };
  }

  /** Un de nos lieux se bat et perd : renforts des voisins. */
  private defend(view: WorldView, mine: Lieu[], free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    for (const b of mine) {
      if (b.battle === undefined || this.now - (this.sentTo.get(b.id) ?? -1e9) < 15) continue;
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

  /** Le lieu le plus prenable : besoin × distance, les lieux du leader devant. */
  private attack(view: WorldView, mine: Lieu[], free: Lieu[], inbound: Map<EntityId, number>): Command | null {
    const alive = view.players.filter((p) => p.alive);
    const mean = alive.reduce((s, p) => s + p.lieux, 0) / Math.max(1, alive.length);
    const top = alive.reduce((m, p) => (p.lieux > (m?.lieux ?? -1) ? p : m), null as (typeof alive)[number] | null);
    const leader = top && top.id !== this.id && top.lieux >= CONFIG.lieux.leaderAbove * mean ? top.id : null;
    let best: { b: Lieu; need: number; score: number; plan: { from: EntityId[]; pct: number } } | null = null;
    for (const b of view.buildings) {
      if (!isLieu(b) || b.owner === this.id) continue;
      if (b.owner !== NEUTRAL && view.truce > 0) continue;
      if (this.now - (this.sentTo.get(b.id) ?? -1e9) < 8) continue;
      let d = Infinity;
      for (const m of mine) d = Math.min(d, dist(m, b));
      if (d > this.limits.reach) continue;
      const need = this.need(b, d) - (inbound.get(b.id) ?? 0);
      if (need <= 0) continue;
      let score = need * (1 + d / 800);
      if (b.owner === leader) score *= this.limits.leaderBias;
      if (best && score >= best.score) continue;
      const plan = this.plan(b, need, free);
      if (plan) best = { b, need, score, plan };
    }
    if (!best) return null;
    this.note(best.b.owner === NEUTRAL ? 'neutre' : best.b.owner === leader ? 'leader' : 'ennemi');
    this.log(`attaque ${best.b.kind} ${best.b.id} (${best.b.owner}) avec ${best.plan.pct} % de ${best.plan.from.length} lieu(x)`);
    return this.levy(best.plan.from, best.plan.pct, best.b.id);
  }

  /** Un lieu plein sans cible envoie la moitié de ses hommes vers notre lieu le plus proche de l'ennemi. */
  private regroup(view: WorldView, mine: Lieu[], free: Lieu[]): Command | null {
    const others = view.buildings.filter((b) => isLieu(b) && b.owner !== this.id);
    if (!others.length || mine.length < 2) return null;
    const front = (m: Lieu) => { let d = Infinity; for (const o of others) d = Math.min(d, dist(m, o)); return d; };
    const head = mine.reduce((a, b) => (front(b) < front(a) ? b : a));
    const full = free.find((b) => b.id !== head.id && b.cap !== undefined && b.garrison >= CONFIG.lieux.regroupAt * b.cap && front(b) > front(head) + 100);
    if (!full || this.now - (this.sentTo.get(head.id) ?? -1e9) < 10) return null;
    this.note('regroupe');
    return this.levy([full.id], CONFIG.lieux.regroupPct, head.id);
  }
}
