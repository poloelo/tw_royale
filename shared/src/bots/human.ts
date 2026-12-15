// Limites humaines d'un bot : il ne voit que ce qu'un joueur aurait remarqué derrière son écran, réagit avec un
// délai, donne ses ordres un par un et tient ses plans. Réglages : `CONFIG.bots.human[difficulté]`.
//
// - Attention : une ou deux zones surveillées (la « caméra »), déplacées toutes les quelques secondes vers ce qui
//   compte (châteaux, armées en marche, dernière alerte). Ce qui arrive ailleurs n'est remarqué qu'après un délai
//   de découverte (plus court pour une alerte qui le concerne), ou dès que la caméra passe dessus.
// - Réaction : entre le moment où un événement est remarqué et celui où le bot peut y réagir, un délai tiré au hasard.
//   Jusque-là, l'armée ennemie, le bâtiment découvert ou l'événement n'existent pas pour lui.
// - Rythme : au plus un ordre toutes les `actionGap` s ; les ordres décidés attendent dans une petite file triée par
//   urgence (défense d'abord), le surplus est oublié (il sera redécidé).
// - Engagement : une armée en marche garde son ordre `commit` s, sauf menace grave sur un château.
import { CONFIG, type Difficulty, type HumanLimits } from '../config';
import type { ArmyView, Command, GameEvent, WorldView } from '../messages';
import type { Rng } from '../rng';
import type { EntityId, PlayerId } from '../types';

type Stim = { appear: number; notice: number; react: number; seen: number; done: boolean };
type Pending = { e: GameEvent; appear: number; notice: number; react: number; jumped: boolean };

export class HumanLayer {
  readonly limits: HumanLimits;
  /** Diagnostic : délais de réaction (s, de l'apparition à la réaction possible), ordres donnés / oubliés / retenus. */
  readonly stats = { reactions: [] as number[], threatReactions: [] as number[], released: 0, dropped: 0, kept: 0 };
  private stim = new Map<string, Stim>();
  private known = new Set<EntityId>();
  private pending: Pending[] = [];
  private zones: { x: number; y: number }[] = [];
  private nextGlance = 0;
  private lastAlert: { x: number; y: number; t: number } | null = null;
  private outbox: Command[] = [];
  private nextAction = 0;
  private planUntil = new Map<EntityId, number>();
  private lastSiegeAlert = -1e9;
  /** Un événement qui appelle une réaction vient d'être perçu : le bot décide sans attendre sa prochaine réflexion. */
  urgent = false;

  constructor(private id: PlayerId, private rng: Rng, difficulty: Difficulty, private friendly: (p: PlayerId) => boolean) {
    this.limits = CONFIG.bots.human[difficulty];
  }

  private between([a, b]: [number, number]) { return a + this.rng.next() * (b - a); }

  /** Avant la partie (placement) : tout ce qui est visible est connu, sans délai. */
  learn(view: WorldView) {
    for (const b of view.buildings) this.known.add(b.id);
  }

  // ------------------------------------------------------------------ attention

  private glance(view: WorldView, now: number) {
    if (now < this.nextGlance && this.zones.length) return;
    const mine = view.buildings.filter((b) => b.owner === this.id && b.kind === 'castle');
    const main = view.buildings.find((b) => b.id === view.me.castleId);
    const spots: { x: number; y: number; w: number }[] = [];
    if (main) spots.push({ x: main.x, y: main.y, w: 3 });
    for (const c of mine) if (c !== main) spots.push({ x: c.x, y: c.y, w: 1.5 });
    for (const a of view.armies) if (a.owner === this.id && !a.holding) spots.push({ x: a.x, y: a.y, w: 2 });
    if (this.lastAlert && now - this.lastAlert.t < 40) spots.push({ x: this.lastAlert.x, y: this.lastAlert.y, w: 4 });
    for (const b of view.buildings) if (b.owner === this.id && b.kind === 'village') spots.push({ x: b.x, y: b.y, w: 0.4 });
    this.zones = [];
    for (let i = 0; i < this.limits.focusZones && spots.length; i++) {
      const total = spots.reduce((s, x) => s + x.w, 0);
      let r = this.rng.next() * total, k = 0;
      while (k < spots.length - 1 && (r -= spots[k].w) > 0) k++;
      this.zones.push(spots[k]);
      spots.splice(k, 1);
    }
    this.nextGlance = now + this.between(this.limits.glance);
  }

  /** La caméra saute vers une alerte remarquée (comme un joueur qui clique sur la notification). */
  private jump(x: number, y: number, now: number) {
    this.lastAlert = { x, y, t: now };
    this.zones[0] = { x, y };
    this.nextGlance = now + this.between(this.limits.glance);
  }

  private inFocus(x: number, y: number) {
    const r2 = this.limits.focusRadius ** 2;
    return this.zones.some((z) => (z.x - x) ** 2 + (z.y - y) ** 2 < r2);
  }

  /** Proche de nos possessions : un événement là appelle une réaction (sinon, simple information). */
  private concerns(view: WorldView, x: number, y: number) {
    return view.buildings.some((b) => b.owner === this.id && (b.x - x) ** 2 + (b.y - y) ** 2 < 700 * 700);
  }

  /** Suivi d'un stimulus (armée, bâtiment, proposition) : vrai quand le bot peut y réagir. */
  private track(key: string, now: number, at: { x: number; y: number } | null, alert: boolean, threat: boolean): boolean {
    let s = this.stim.get(key);
    const focus = at !== null && this.inFocus(at.x, at.y);
    if (!s) {
      const notice = focus ? now : now + this.between(this.limits.discovery) * (alert ? this.limits.alertNotice : 1);
      s = { appear: now, notice, react: notice + this.between(this.limits.reaction), seen: now, done: false };
      this.stim.set(key, s);
    } else if (now < s.notice && focus) {
      s.notice = now;
      s.react = now + this.between(this.limits.reaction);
    }
    s.seen = now;
    if (now < s.react) return false;
    if (!s.done) {
      s.done = true;
      this.stats.reactions.push(s.react - s.appear);
      if (threat) { this.stats.threatReactions.push(s.react - s.appear); this.urgent = true; }
    }
    return true;
  }

  /** Ce que le bot a remarqué et a eu le temps de prendre en compte. */
  perceive(view: WorldView): WorldView {
    const now = view.tick / CONFIG.tickRate;
    this.urgent = false;
    this.glance(view, now);
    const castles = view.buildings.filter((b) => b.owner === this.id && b.kind === 'castle');
    const armies: ArmyView[] = [];
    for (const a of view.armies) {
      if (this.friendly(a.owner)) { armies.push(a); continue; }
      const threat = castles.some((c) => (c.x - a.x) ** 2 + (c.y - a.y) ** 2 < 700 * 700);
      if (this.track(`a${a.id}`, now, a, false, threat)) armies.push(a);
    }
    const buildings = view.buildings.filter((b) => {
      if (this.friendly(b.owner) || b.stale || this.known.has(b.id)) return true;
      if (!this.track(`b${b.id}`, now, b, false, false)) return false;
      this.known.add(b.id);
      return true;
    });
    // événements : nos propres actes sont connus tout de suite, le reste suit l'attention
    const events: GameEvent[] = [];
    for (const e of view.events) {
      if (this.immediate(e)) { events.push(e); continue; }
      const alert = this.isAlert(e);
      const at = 'x' in e && 'y' in e ? { x: e.x, y: e.y } : null;
      const focus = at !== null && this.inFocus(at.x, at.y);
      const notice = focus ? now : now + this.between(this.limits.discovery) * (alert || at === null ? this.limits.alertNotice : 1);
      this.pending.push({ e, appear: now, notice, react: notice + this.between(this.limits.reaction), jumped: false });
    }
    this.pending = this.pending.filter((p) => {
      if ('x' in p.e && 'y' in p.e && !p.jumped && now >= p.notice) {
        p.jumped = true;
        if (this.isAlert(p.e)) this.jump(p.e.x, p.e.y, now);
      }
      if (now < p.react) return true;
      events.push(p.e);
      const concerns = this.isAlert(p.e) || ('x' in p.e && 'y' in p.e && this.concerns(view, p.e.x, p.e.y));
      if (concerns) {
        this.stats.reactions.push(p.react - p.appear);
        this.urgent = true;
      }
      if (p.e.e === 'siegeAlert' && p.e.owner === this.id && p.e.kind === 'castle') this.lastSiegeAlert = now;
      return false;
    });
    // propositions reçues : remarquées comme une alerte
    const offers = view.me.offers.filter((o) => this.track(`o${o.kind}${o.from}`, now, null, true, false));
    for (const [k, s] of this.stim) if (now - s.seen > 20) this.stim.delete(k);
    return { ...view, armies, buildings, events, me: { ...view.me, offers } };
  }

  private immediate(e: GameEvent) {
    switch (e.e) {
      case 'levied': case 'merged': case 'loot': case 'error': case 'shot': return true;
      case 'castleBuilt': case 'march': return e.owner === this.id;
      default: return false;
    }
  }

  /** Alerte qui nous concerne (notification à l'écran) : remarquée plus vite. */
  private isAlert(e: GameEvent) {
    switch (e.e) {
      case 'siegeAlert': case 'raided': case 'towerAlert': case 'trespass': case 'convoyLooted': case 'destroyed': case 'castleFell':
        return e.owner === this.id;
      case 'captured': return e.from === this.id;
      case 'offer': case 'pactOffer': return e.to === this.id;
      case 'offerAnswer': return e.from === this.id;
      default: return false;
    }
  }

  // ------------------------------------------------------------------ ordres

  /** Menace grave : armée ennemie perçue en force près d'un de nos châteaux, ou siège annoncé. */
  private grave(view: WorldView, now: number) {
    if (now - this.lastSiegeAlert < CONFIG.bots.graveAlert) return true;
    const R2 = CONFIG.bots.graveRange ** 2;
    for (const c of view.buildings) {
      if (c.owner !== this.id || c.kind !== 'castle') continue;
      let n = 0;
      for (const a of view.armies) if (!this.friendly(a.owner) && (a.x - c.x) ** 2 + (a.y - c.y) ** 2 < R2) n += a.count;
      if (n >= CONFIG.bots.graveCount) return true;
    }
    return false;
  }

  private priority(c: Command, view: WorldView) {
    switch (c.t) {
      case 'send': case 'move': return c.target?.t === 'army' ? 0 : 1;
      case 'levy': { const t = c.target; return t.t === 'building' && view.buildings.some((b) => b.id === t.id && b.owner === this.id) ? 0 : 1; }
      case 'structure': case 'redirect': case 'engine': case 'burnBridge': return 1;
      case 'recall': return view.armies.some((a) => a.id === c.army && a.battle !== undefined) ? 0 : 1;
      case 'hold': case 'split': return 1;
      case 'answer': case 'acceptPact': case 'nap': case 'pact': case 'breakNap': case 'leaveAlliance': return 2;
      case 'build': case 'upgrade': case 'demolish': return 3;
      default: return 4;
    }
  }

  /** Les ordres décidés rejoignent la file (les plus urgents d'abord, un seul ordre par armée, file bornée). */
  plan(cmds: Command[], view: WorldView) {
    if (cmds.length === 0) return;
    const all = [...cmds, ...this.outbox].map((c, i) => ({ c, i, p: this.priority(c, view) })).sort((a, b) => a.p - b.p || a.i - b.i);
    const armies = new Set<EntityId>();
    const out: Command[] = [];
    for (const { c } of all) {
      if ('army' in c) { if (armies.has(c.army)) continue; armies.add(c.army); }
      if (out.length >= this.limits.outbox) { this.stats.dropped++; continue; }
      out.push(c);
    }
    this.outbox = out;
  }

  get busy() { return this.outbox.length > 0; }

  /** Au plus un ordre par `actionGap` s ; un ordre qui contredirait un plan en cours est abandonné. */
  release(view: WorldView, now: number): Command[] {
    for (const e of view.events) if (e.e === 'levied' && e.owner === this.id) this.planUntil.set(e.army, now + this.limits.commit);
    if (now < this.nextAction) return [];
    while (this.outbox.length) {
      const c = this.outbox.shift()!;
      if ('army' in c) {
        const a = view.armies.find((x) => x.id === c.army);
        if (!a) { this.stats.dropped++; continue; }
        const busy = !a.holding || a.sieging !== null;
        const retreat = c.t === 'recall' && a.battle !== undefined;
        if (busy && !retreat && now < (this.planUntil.get(c.army) ?? 0) && !this.grave(view, now)) { this.stats.kept++; continue; }
        if (c.t === 'move') this.planUntil.set(c.army, now + this.limits.commit);
      }
      this.stats.released++;
      this.nextAction = now + this.limits.actionGap * (0.75 + 0.5 * this.rng.next());
      return [c];
    }
    return [];
  }
}
