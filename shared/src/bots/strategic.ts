// Bot stratégique à personnalité. Il ne voit que sa vue filtrée (brouillard compris), garde en mémoire
// ce qu'il a déjà aperçu (comme un humain) et joue avec les commandes ordinaires.
import { CONFIG, type BotProfile, type Difficulty } from '../config';
import type { BuildingView, Command, TargetRef, WorldView } from '../messages';
import { Rng } from '../rng';
import { HumanLayer } from './human';
import { buildCheck } from '../sim/build';
import { distanceFactor } from '../sim/reserve';
import { siegeFullArmy } from '../sim/siege';
import { NEUTRAL, type BuildableKind, type BuildingKind, type EntityId, type Personality, type PlayerId, type TownKind } from '../types';
import { TOWN_DEFS } from '../defs';
import { T, fertilityAt, typeAt, type Terrain } from '../world/terrain';
import { territoryAt, territoryRadius } from '../sim/territory';
import type { Bot } from './bot';

interface Known {
  id: EntityId;
  kind: BuildingKind;
  owner: PlayerId;
  x: number;
  y: number;
  r: number;
  level: number;
  garrison: number;
  seen: number;
  /** Ville libre (ou ce qu'elle est devenue) : sa sorte. */
  town?: TownKind;
}

export class StrategicBot implements Bot {
  private rng: Rng;
  readonly profile: BotProfile;
  private placeTry = -1e9;
  private placeTries = 0;
  private memory = new Map<EntityId, Known>();
  /** Pertes récentes observées par joueur (pour l'opportuniste). */
  private weakness = new Map<PlayerId, number>();
  /** Dernier affrontement (s) avec chaque royaume : pas de pacte ni de commerce avec un ennemi récent. */
  private grudge = new Map<PlayerId, number>();
  private hostile(pid: PlayerId) { return this.tickSec - (this.grudge.get(pid) ?? -1e9) < 180; }
  /** Affrontements observés entre deux royaumes (« a|b » → s) : qui est en guerre contre qui. */
  private fights = new Map<string, number>();
  private atWar(a: PlayerId, b: PlayerId) { return this.tickSec - (this.fights.get(`${a}|${b}`) ?? -1e9) < 300; }
  /** Intrus récents (armée entrée sans droit de passage) : pas de nouvelle faveur pendant un moment. */
  private suspect = new Map<PlayerId, number>();
  /** Propositions refusées (« genre:royaume » → s) : pas de nouvelle demande avant `bots.offerRetry` s. */
  private refused = new Map<string, number>();
  private mayOffer(kind: string, to: PlayerId) { return this.tickSec - (this.refused.get(`${kind}:${to}`) ?? -1e9) > CONFIG.bots.offerRetry; }
  private suspicious(pid: PlayerId) { return this.hostile(pid) || this.tickSec - (this.suspect.get(pid) ?? -1e9) < 120; }
  /** Maturité (0–1) du meilleur lien commercial avec ce royaume. */
  private tradeMaturity(pid: PlayerId): number {
    let best = 0;
    for (const r of this.view.routes) if ((r.ownerA === this.id && r.ownerB === pid) || (r.ownerB === this.id && r.ownerA === pid)) best = Math.max(best, r.mature);
    return best;
  }
  private lastThink = 0;
  private scouted = 0;
  private lastScout = 0;
  private view!: WorldView;
  private tickSec = 0;
  /** Diagnostic : pourquoi le bot n'attaque pas de château (une entrée par réflexion). */
  readonly decisions: Record<string, number> = {};
  /** Diagnostic : rapport besoin / disponible quand la force manque. */
  readonly needRatios: number[] = [];
  private note(k: string) { this.decisions[k] = (this.decisions[k] ?? 0) + 1; }
  /** Journal lisible des décisions importantes (cibles, pactes) : diagnostic, partie de vérification. */
  readonly journal: { t: number; text: string }[] = [];
  private log(text: string) { if (this.journal.length < 400) this.journal.push({ t: Math.round(this.tickSec), text }); }
  private nameOf(pid: PlayerId) { return this.view.players.find((o) => o.id === pid)?.name ?? pid; }

  private quality: number;
  /** Limites humaines : attention, temps de réaction, rythme des ordres, engagement (voir human.ts). */
  readonly human: HumanLayer;
  private lastDecide = -1e9;

  constructor(readonly id: PlayerId, private terrain: Terrain, seed: number, readonly personality: Personality, difficulty: Difficulty = 'normal') {
    this.rng = new Rng(seed);
    const d = CONFIG.bots.difficulty[difficulty];
    const base = CONFIG.bots.profiles[personality];
    this.quality = d.quality;
    this.human = new HumanLayer(id, new Rng(seed ^ 0x4a11), difficulty, (p) => this.friendly(p));
    // imprécision sur le bon moment : le début des attaques varie d'un bot à l'autre
    const late = 1 + (this.rng.next() * 2 - 1) * this.human.limits.timingError;
    this.profile = { ...base, attackRatio: base.attackRatio * d.attackRatio, attackFrom: Math.max(1.5, (base.attackFrom + d.attackDelay) * late) };
    const [a, b] = CONFIG.bots.placeThink;
    this.relocateAt = Math.round((a + this.rng.next() * (b - a)) * CONFIG.tickRate);
  }

  /** Erreur d'estimation des forces (par chose observée, revue toutes les 30 s) : ± `strengthError` en moyenne. */
  private errs = new Map<string, { f: number; t: number }>();
  private misjudge(key: string, x: number): number {
    let e = this.errs.get(key);
    if (!e || this.tickSec - e.t > 30) {
      const g = (this.rng.next() + this.rng.next() + this.rng.next() - 1.5) * 2; // ~ loi normale centrée réduite
      e = { f: Math.max(0.3, 1 + g * this.human.limits.strengthError), t: this.tickSec };
      this.errs.set(key, e);
    }
    return x * e.f;
  }

  /** Appelé toutes les `perceiveInterval` s : le bot regarde (perception limitée), décide parfois, agit au plus une fois. */
  think(raw: WorldView): Command[] {
    if (raw.phase !== 'play') {
      this.human.learn(raw);
      return this.decide(raw);
    }
    if (!raw.me.alive) return [];
    const now = raw.tick / CONFIG.tickRate;
    const view = this.human.perceive(raw);
    if ((this.human.urgent || (!this.human.busy && now - this.lastDecide >= CONFIG.bots.thinkInterval))) {
      this.lastDecide = now;
      this.human.plan(this.decide(view), view);
    }
    return this.human.release(view, now);
  }

  private decide(view: WorldView): Command[] {
    this.view = view;
    this.refreshCamps();
    if (!view.me.alive || view.phase === 'over') return [];
    this.remember(view);
    if (view.phase === 'placement') {
      // château déjà posé à son emplacement de départ : on le déplace (une fois, après un temps de réflexion) vers
      // les villes libres qu'on vise
      if (view.me.castleId !== null) {
        if (this.relocated || view.tick < this.relocateAt) return [];
        this.relocated = true;
        return this.relocate(view);
      }
      // un emplacement pris au même instant par un autre est refusé : on réessaie tant qu'on n'a pas de château
      if (view.tick - this.placeTry < 3 * CONFIG.tickRate) return [];
      this.placeTry = view.tick;
      this.placeTries++;
      return this.chooseCastle(view);
    }
    const dt = (view.tick - this.lastThink) / CONFIG.tickRate;
    this.lastThink = view.tick;
    this.tickSec = view.tick / CONFIG.tickRate;
    for (const [k, v] of this.weakness) this.weakness.set(k, v * Math.exp(-dt / 60));
    // décisions approximatives : un bot moyen hésite parfois
    if (this.rng.next() > 0.6 + 0.4 * this.quality) { this.note('hesitation'); return []; }
    const cmds: Command[] = [];
    const castle = view.buildings.find((b) => b.id === view.me.castleId);
    if (!castle) return [];
    this.diplomacy(cmds, castle);
    this.castles = view.buildings.filter((b) => b.owner === this.id && b.kind === 'castle' && !b.build);
    this.economy(cmds, castle);
    this.huntCaravans(cmds, castle);
    this.military(cmds, castle);
    this.trackArmies(castle);
    return this.battleOrders(cmds);
  }

  /** Armées engagées : aucun ordre ordinaire (ce serait une retraite coûteuse) ; retraite seulement d'une bataille perdue. */
  private battleOrders(cmds: Command[]): Command[] {
    const v = this.view;
    const engaged = new Set(v.armies.filter((a) => a.owner === this.id && a.battle !== undefined).map((a) => a.id));
    if (engaged.size === 0) return cmds;
    const out = cmds.filter((c) => !(('army' in c) && (c.t === 'move' || c.t === 'recall' || c.t === 'split' || c.t === 'hold') && engaged.has(c.army)));
    for (const bt of v.battles) {
      const mineA = bt.a.owner === this.id || this.friendly(bt.a.owner);
      const [me, foe] = mineA ? [bt.a, bt.b] : [bt.b, bt.a];
      if (me.owner !== this.id && !this.friendly(me.owner)) continue;
      if (bt.since < 1.5 || me.count >= foe.count * 0.45 || this.rng.next() > this.quality) continue;
      for (const a of v.armies) {
        if (a.owner !== this.id || a.battle !== bt.id || a.count < 8) continue;
        out.push({ t: 'recall', army: a.id });
        this.note('retraite');
      }
    }
    return out;
  }

  private get minute() { return this.tickSec / 60; }

  // ---------------------------------------------------------------- camps

  /** Camp ami (alliés de pacte), recalculé une fois par décision (appelé des milliers de fois). */
  private friends = new Set<PlayerId>();

  private refreshCamps() {
    this.friends = new Set(this.view.players.find((p) => p.id === this.id)?.allies ?? []);
  }

  private friendly(pid: PlayerId): boolean {
    if (pid === this.id) return true;
    if (pid === NEUTRAL) return false;
    return this.friends.has(pid);
  }

  // ---------------------------------------------------------------- mémoire

  private remember(view: WorldView) {
    const seen = new Set<EntityId>();
    for (const b of view.buildings) {
      seen.add(b.id);
      if (b.kind === 'market' || b.kind === 'tower' && this.friendly(b.owner)) continue;
      if (b.stale) {
        // château vu de loin : propriétaire et niveau à jour
        const k = this.memory.get(b.id);
        if (k && k.kind === 'castle') { k.owner = b.owner; k.level = b.level; }
        else this.memory.set(b.id, { id: b.id, kind: b.kind, owner: b.owner, x: b.x, y: b.y, r: b.r, level: b.level, garrison: 0, seen: view.tick });
        continue;
      }
      this.memory.set(b.id, { id: b.id, kind: b.kind, owner: b.owner, x: b.x, y: b.y, r: b.r, level: b.level, garrison: b.garrison, seen: view.tick, town: b.town });
    }
    for (const e of view.events) {
      if (e.e === 'destroyed') {
        for (const [id, k] of this.memory) if (Math.abs(k.x - e.x) < 1 && Math.abs(k.y - e.y) < 1) this.memory.delete(id);
      } else if (e.e === 'castleFell') {
        for (const [id, k] of this.memory) if (k.kind === 'castle' && Math.abs(k.x - e.x) < 1 && Math.abs(k.y - e.y) < 1) this.memory.delete(id);
        this.weakness.set(e.owner, (this.weakness.get(e.owner) ?? 0) + 40);
      } else if (e.e === 'eliminated') {
        for (const k of this.memory.values()) if (k.owner === e.player) k.owner = NEUTRAL;
      } else if (e.e === 'combat') {
        if (e.a.owner !== NEUTRAL && e.b.owner !== NEUTRAL) {
          this.fights.set(`${e.a.owner}|${e.b.owner}`, this.tickSec);
          this.fights.set(`${e.b.owner}|${e.a.owner}`, this.tickSec);
        }
        if (this.friendly(e.a.owner) && !this.friendly(e.b.owner)) this.grudge.set(e.b.owner, this.tickSec);
        if (this.friendly(e.b.owner) && !this.friendly(e.a.owner)) this.grudge.set(e.a.owner, this.tickSec);
        const lost = (s: { owner: PlayerId; count: number }, other: number) => Math.min(s.count, other);
        this.weakness.set(e.a.owner, (this.weakness.get(e.a.owner) ?? 0) + lost(e.a, e.b.count));
        this.weakness.set(e.b.owner, (this.weakness.get(e.b.owner) ?? 0) + lost(e.b, e.a.count));
      } else if (e.e === 'convoyLooted' && this.friendly(e.owner)) {
        this.grudge.set(e.by, this.tickSec);
      } else if (e.e === 'siegeAlert' || e.e === 'raided') {
        this.grudge.set(e.by, this.tickSec);
      } else if (e.e === 'offerAnswer' && e.from === this.id && !e.accept) {
        this.refused.set(`${e.kind}:${e.to}`, this.tickSec); // refusé : on ne repropose pas de sitôt
      } else if (e.e === 'trespass' && e.owner === this.id) {
        this.suspect.set(e.by, this.tickSec); // entré sans droit de passage : on se méfie
      } else if (e.e === 'neutralTaken' || e.e === 'captured') {
        for (const k of this.memory.values()) {
          if (Math.abs(k.x - e.x) >= 1 || Math.abs(k.y - e.y) >= 1) continue;
          k.owner = e.by;
          if (k.kind === 'town') { k.kind = k.town === 'riche' ? 'castle' : 'village'; k.garrison = 0; }
        }
      }
    }
    if (view.phase !== 'play') return;
    // oublie ce qui a disparu d'une zone qu'on voit actuellement
    const eyes = this.eyes(view);
    for (const [id, k] of this.memory) {
      if (seen.has(id)) continue;
      if (eyes.some((c) => (c.x - k.x) ** 2 + (c.y - k.y) ** 2 < (c.r * 0.8) ** 2)) this.memory.delete(id);
    }
  }

  private eyes(view: WorldView) {
    const out: { x: number; y: number; r: number }[] = [];
    for (const b of view.buildings) {
      if (!this.friendly(b.owner)) continue;
      out.push({ x: b.x, y: b.y, r: b.kind === 'castle' ? CONFIG.castle.vision[b.level] : CONFIG.buildings[b.kind].vision });
    }
    for (const a of view.armies) if (this.friendly(a.owner)) out.push({ x: a.x, y: a.y, r: CONFIG.army.vision });
    return out;
  }

  /** Garnison estimée d'une ville libre connue (erreur selon la qualité) ; les lieux des joueurs n'en ont pas. */
  private estimate(k: Known): number {
    if (k.owner !== NEUTRAL) return 0;
    return this.misjudge(`b${k.id}`, k.garrison);
  }

  private defenseOf(k: Known): number {
    if (k.owner !== NEUTRAL) return 1;
    let d = k.town ? CONFIG.towns.kinds[k.town].defense : 1;
    if (typeAt(this.terrain, k.x, k.y) === T.mountain) d *= CONFIG.defense.mountain;
    return Math.min(d, CONFIG.defense.cap);
  }

  /** Hommes nécessaires pour tenir le siège d'un lieu : un château tue perSecond × (durée du siège + approche) soldats,
   *  avec une marge ; son maître peut envoyer une partie de ses troupes en renfort. */
  private castleNeed(k: Known): number {
    if (k.owner === NEUTRAL) return this.estimate(k) * this.defenseOf(k) + this.siegeMin(k.kind);
    if (k.kind !== 'castle') return this.siegeMin(k.kind);
    // le tir pendant le siège et l'approche, plus une petite marge (en fin de siège l'armée réduite va un peu moins
    // vite, mais les sorties du défenseur ne la font plus reculer)
    const fire = CONFIG.castleDefense.perSecond * (CONFIG.siege.seconds.castle + 10);
    return (fire + 10) * CONFIG.bots.castleMargin + this.strengthOf(k.owner) * 0.5;
  }

  /** Plus petite armée qu'un bot envoie assiéger ce type de lieu (le siège est proportionnel à l'effectif). */
  private siegeMin(kind: string) { return Math.ceil(siegeFullArmy(kind) * CONFIG.bots.siegeMinShare); }


  /** Part de la production pleine qu'un village rapporterait (distance à notre château le plus proche). */
  private villageValue(k: { x: number; y: number }) {
    let d = Infinity;
    for (const b of this.view.buildings) if (b.owner === this.id && b.kind === 'castle') d = Math.min(d, Math.hypot(b.x - k.x, b.y - k.y));
    return distanceFactor(d);
  }

  /** Soldats d'un joueur estimés (sa puissance affichée, surtout faite de soldats). */
  private strengthOf(pid: PlayerId): number {
    return this.misjudge(`p${pid}`, (this.view.players.find((o) => o.id === pid)?.power ?? 0) * 0.7);
  }

  // ---------------------------------------------------------------- placement

  private relocated = false;
  /** Moment (tick) où il regarde la carte pour déplacer son château : réflexion humaine, décalée selon le bot. */
  private relocateAt = 0;

  /** Intérêt d'un emplacement de château pour les villes libres autour : les plus proches comptent le plus (bourgs à
   *  prendre tout de suite, villes riches et fertiles à portée), les villes plus proches d'un autre château moins. */
  private townScore(view: WorldView, x: number, y: number): number {
    const B = CONFIG.bots, W = CONFIG.towns;
    const castles = view.buildings.filter((b) => b.kind === 'castle' && b.owner !== this.id);
    let s = 0;
    for (const t of view.buildings) {
      if (t.kind !== 'town' || !t.town) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d > B.expandRange) continue;
      const k = W.kinds[t.town];
      const value = k.income * 300 + (t.town === 'riche' ? B.richCastleValue : 480) + (t.town === 'passage' ? B.passageValue : 0);
      let w = value / (t.garrison * k.defense * 1.25 + 40) * 100 - d * B.expandDistCost;
      const rival = castles.reduce((m, c) => Math.min(m, Math.hypot(c.x - t.x, c.y - t.y)), Infinity);
      if (rival < d) w *= 0.5;
      if (w > 0) s += w;
    }
    return s * B.placeTownWeight;
  }

  /** Déplacement du château pendant le placement, à moins de `placement.moveRadius` de l'emplacement de départ. */
  private relocate(view: WorldView): Command[] {
    const me = view.buildings.find((b) => b.id === view.me.castleId);
    if (!me) return [];
    const home = view.me.home ?? { x: me.x, y: me.y };
    const others = view.buildings.filter((b) => b.id !== me.id);
    const R = CONFIG.placement.moveRadius;
    const here = this.siteScore(view, me.x, me.y);
    let best = { x: me.x, y: me.y, s: here };
    for (let i = 0; i < 160; i++) {
      const a = this.rng.next() * Math.PI * 2, d = Math.sqrt(this.rng.next()) * R;
      const x = Math.round(home.x + Math.cos(a) * d), y = Math.round(home.y + Math.sin(a) * d);
      if (buildCheck({ terrain: this.terrain, buildings: others, resources: view.resources }, this.id, 'castle', x, y)) continue;
      const s = this.siteScore(view, x, y);
      if (s > best.s) best = { x, y, s };
    }
    if (best.s < here + CONFIG.bots.placeMoveGain) return [];
    this.log(`déplace son château de ${Math.round(Math.hypot(best.x - me.x, best.y - me.y))} u vers les villes libres (intérêt ${Math.round(here)} → ${Math.round(best.s)})`);
    return [{ t: 'placeCastle', x: best.x, y: best.y }];
  }

  /** Intérêt d'un emplacement : villes libres, sol fertile, ressources (et préférences de personnalité). */
  private siteScore(view: WorldView, x: number, y: number): number {
    let fert = 0;
    for (let k = 0; k < 8; k++) fert += fertilityAt(this.terrain, x + Math.cos(k * 0.785) * 220, y + Math.sin(k * 0.785) * 220);
    let s = fert / 8 * 180 + this.townScore(view, x, y);
    for (const r of view.resources) {
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < CONFIG.bots.resourceRange && d > 120) s += (r.kind === 'gold' ? 260 : 180) * (1 - d / CONFIG.bots.resourceRange / 1.5);
    }
    return s;
  }

  private chooseCastle(view: WorldView): Command[] {
    const size = this.terrain.size;
    const castles = view.buildings.filter((b) => b.kind === 'castle' && b.owner !== this.id);
    let best: { x: number; y: number; s: number } | null = null;
    // carte bondée : on cherche plus largement à chaque nouvel essai
    for (let i = 0, n = 400 * Math.min(8, this.placeTries); i < n; i++) {
      const x = 150 + this.rng.next() * (size - 300), y = 150 + this.rng.next() * (size - 300);
      if (buildCheck({ terrain: this.terrain, buildings: view.buildings, resources: view.resources }, this.id, 'castle', x, y)) continue;
      const center = Math.hypot(x - size / 2, y - size / 2) / (size / 2); // 0 au centre, ~1.4 aux coins
      const nearest = castles.reduce((m, c) => Math.min(m, Math.hypot(c.x - x, c.y - y)), 2000);
      // sol fertile autour du château, et ressources spéciales à portée (disputées)
      let fert = 0;
      for (let k = 0; k < 8; k++) fert += fertilityAt(this.terrain, x + Math.cos(k * 0.785) * 220, y + Math.sin(k * 0.785) * 220);
      let s = fert / 8 * 180;
      for (const r of view.resources) {
        const d = Math.hypot(r.x - x, r.y - y);
        if (d < CONFIG.bots.resourceRange && d > 120) s += (r.kind === 'gold' ? 260 : 180) * (1 - d / CONFIG.bots.resourceRange / 1.5);
      }
      s += this.townScore(view, x, y);
      if (this.profile.wantsCenter) s -= center * 500;
      if (this.personality === 'tortue') s += nearest * 0.3 + (typeAt(this.terrain, x, y) === T.mountain ? 80 : 0);
      if (this.personality === 'rusher') s -= Math.abs(nearest - 700) * 0.4;
      if (this.personality === 'avide') s += nearest * 0.2;
      s += this.rng.next() * 250 * (1.2 - this.quality);
      if (!best || s > best.s) best = { x, y, s };
    }
    if (!best) return [];
    return [{ t: 'placeCastle', x: Math.round(best.x), y: Math.round(best.y) }];
  }

  // ---------------------------------------------------------------- économie

  private economy(cmds: Command[], castle: BuildingView) {
    const v = this.view;
    const p = this.profile;
    const mine = v.buildings.filter((b) => b.owner === this.id);
    const count = (k: BuildingKind) => mine.filter((b) => b.kind === k).length;
    const m = this.minute;
    let gold = v.me.gold;
    const threatened = this.threat(castle) > 0;
    const targetFields = Math.round(p.fieldsEarly + (p.fieldsLate - p.fieldsEarly) * Math.min(1, m / 12));
    // de l'or de côté pour l'entretien des soldats (20 s), un peu plus pour les attaquants
    const reserve = Math.max(this.personality === 'rusher' && m < p.attackFrom + 3 ? 30 : 10, Math.round(v.me.breakdown.upkeep * 20));

    const tryBuild = (kind: BuildableKind, near?: { x: number; y: number }) => {
      const cost0 = kind === 'castle' ? v.me.nextCastle : kind === 'field' ? v.me.fieldCost : CONFIG.buildings[kind].cost;
      if (gold < cost0 + reserve) return false;
      const spot = this.findSpot(kind, castle, near);
      if (!spot) return false;
      const cost = cost0;
      if (gold < cost + reserve) return false;
      gold -= cost;
      cmds.push({ t: 'build', kind, ...spot });
      return true;
    };

    // un château de plus quand on en a les moyens (point de départ et production supplémentaires)
    // un château de plus = une armée de plus en campagne : on en bâtit dès qu'on a l'or
    // trésor presque plein : l'or dort, on le dépense (châteaux, améliorations de tous les châteaux)
    const rich = gold > v.me.goldCap * 0.6;
    // limite de villages atteinte et des villes libres à prendre : un château de plus relève la limite
    const blocked = !this.villageRoomLeft() && this.freeTownsNear() > 0;
    if ((m >= 4 || blocked) && (count('castle') < 1 + Math.floor(m / 4) || rich || blocked) && gold >= v.me.nextCastle + 100 && tryBuild('castle')) { this.note('chateau_construit'); if (blocked) this.log('bâtit un château pour prendre plus de villes libres'); }
    if (rich) for (const c of mine) {
      if (c.kind !== 'castle' || c.build || c.id === castle.id || c.level >= 2) continue;
      const cost = CONFIG.castle.upgradeCost[c.level];
      if (gold < cost + reserve) break;
      cmds.push({ t: 'upgrade', id: c.id });
      gold -= cost;
      this.note('amelioration');
    }
    if (castle.level < 2 && m >= p.upgradeFrom && gold >= CONFIG.castle.upgradeCost[castle.level] + reserve && (castle.level === 0 || m >= p.upgradeFrom + 4 || gold > 900)) {
      cmds.push({ t: 'upgrade', id: castle.id });
      gold -= CONFIG.castle.upgradeCost[castle.level];
    }
    if (threatened && p.towers > 0 && count('tower') < p.towers + 1) tryBuild('tower', this.nearestThreat(castle) ?? undefined);
    // ressource spéciale libre dans notre zone : on l'exploite tout de suite
    const res = v.resources.find((r) => territoryAt(v.territory, r.x, r.y) === this.id && !v.buildings.some((b) => b.kind === 'field' && Math.hypot(b.x - r.x, b.y - r.y) <= CONFIG.resources.snap));
    if (res && gold >= v.me.fieldCost + reserve && !buildCheck({ terrain: this.terrain, buildings: v.buildings, territory: v.territory, resources: v.resources }, this.id, 'field', res.x, res.y)) {
      cmds.push({ t: 'build', kind: 'field', x: res.x, y: res.y });
      gold -= v.me.fieldCost;
      this.note('ressource_' + res.kind);
    }
    if (count('field') < targetFields) tryBuild('field');
    // commerce : un marché tôt, un deuxième pour les grands marchands, un de plus en milieu de partie
    const markets = p.routes <= 0 ? 0 : Math.min(3, (p.routes >= 3 ? 2 : 1) + (m > 8 ? 1 : 0));
    if (count('market') < markets && m >= 1.5) tryBuild('market');
    if (count('tower') < Math.min(p.towers, 1 + Math.floor(m / 3))) tryBuild('tower', this.nearestEnemyCastle(castle) ?? undefined);
    // villages bâtis : seulement s'il n'y a plus de ville libre à prendre (elles occupent les mêmes places)
    const build = this.villageRoomLeft() && this.freeTownsNear() === 0;
    if (build && count('village') < Math.min(p.villages, Math.floor(m / 2.5)) && m > 2) tryBuild('village');
    // or qui dort : plus de villages (soldiers) et de champs
    if (build && gold > 450 && count('village') < p.villages + Math.floor(gold / 500)) tryBuild('village');
    if (gold > 450 && count('field') < p.fieldsLate + 4) tryBuild('field');
    if (gold > 900 && count('tower') < p.towers + 3) tryBuild('tower', this.nearestEnemyCastle(castle) ?? undefined);
  }

  private findSpot(kind: BuildableKind, castle: BuildingView, toward?: { x: number; y: number }): { x: number; y: number } | null {
    const v = this.view;
    const zones = v.buildings.filter((b) => b.owner === this.id && territoryRadius(b) > 0);
    const ctx = { terrain: this.terrain, buildings: v.buildings, territory: v.territory, resources: v.resources, bans: v.me.castleBans };
    const depots = v.buildings.filter((b) => b.owner === this.id && (b.kind === 'castle' || b.kind === 'village'));
    const size = this.terrain.size;
    const dir = toward ? Math.atan2(toward.y - castle.y, toward.x - castle.x) : null;
    let best: { x: number; y: number; s: number } | null = null;
    const tries = Math.round(25 + 35 * this.quality);
    for (let i = 0; i < tries; i++) {
      const z = kind === 'village' || kind === 'field' || kind === 'market' || kind === 'castle' ? zones[Math.floor(this.rng.next() * zones.length)] : castle;
      const reach = territoryRadius(z) * 0.85;
      const a = dir !== null && kind !== 'field' && kind !== 'village' ? dir + (this.rng.next() - 0.5) * 1.6 : this.rng.next() * Math.PI * 2;
      const far = kind === 'village' || kind === 'castle';
      const d = (far ? 0.75 : 0.25) * reach + this.rng.next() * reach * (far ? 0.25 : 0.75);
      const x = z.x + Math.cos(a) * d, y = z.y + Math.sin(a) * d;
      if (buildCheck(ctx, this.id, kind, x, y)) continue;
      if (kind === 'castle' && v.buildings.some((b) => b.owner === this.id && b.kind === 'castle' && Math.hypot(b.x - x, b.y - y) < CONFIG.castles.minDistance)) continue;
      let s = 0;
      if (kind === 'field') {
        // sol fertile, près d'un château ou d'un village (convois)
        s = fertilityAt(this.terrain, x, y) * 300;
        const depot = depots.reduce((m, g) => Math.min(m, Math.hypot(g.x - x, g.y - y)), 1e9);
        s -= depot * 0.25;
        // loin des voisins : un champ est pillé par la première armée ennemie qui le touche
        for (const k of this.memory.values()) {
          if (this.friendly(k.owner) || k.owner === NEUTRAL) continue;
          const dd = Math.hypot(k.x - x, k.y - y);
          if (dd < 550) s -= (550 - dd) * (k.kind === 'castle' ? 1.5 : 0.6);
        }
      }
      else if (kind === 'village') {
        // assez loin pour étendre la zone, sans perdre de production (distance à nos châteaux)
        s = Math.min(Math.hypot(x - castle.x, y - castle.y), CONFIG.villages.distance.full) + this.villageValue({ x, y }) * 600;
        if (this.profile.wantsCenter) s -= Math.hypot(x - size / 2, y - size / 2) * 0.8;
        s -= v.buildings.filter((b) => b.owner === this.id && b.kind === 'village' && Math.hypot(b.x - x, b.y - y) < 300).length * 300;
      } else if (kind === 'castle') {
        // loin de nos autres châteaux, vers le centre pour ceux qui le veulent
        s = v.buildings.filter((b) => b.owner === this.id && b.kind === 'castle').reduce((mm, b) => Math.min(mm, Math.hypot(b.x - x, b.y - y)), 1e9);
        if (this.profile.wantsCenter) s -= Math.hypot(x - size / 2, y - size / 2) * 0.5;
      } else if (kind === 'tower') s = -Math.abs(Math.hypot(x - castle.x, y - castle.y) - 400); // en bord de zone : elle l'étend
      else if (kind === 'market') {
        // loin de nos autres marchés (une route entre eux doit valoir quelque chose)
        const others = v.buildings.filter((b) => b.owner === this.id && b.kind === 'market');
        s = others.length ? Math.min(...others.map((b) => Math.hypot(b.x - x, b.y - y))) : -Math.hypot(x - castle.x, y - castle.y);
      }
      s += this.rng.next() * 60 * (1.2 - this.quality);
      if (!best || s > best.s) best = { x: Math.round(x), y: Math.round(y), s };
    }
    if (!best) return null;
    const { s: _s, ...spot } = best;
    return spot;
  }

  // ---------------------------------------------------------------- menace et cibles

  /** Effectif ennemi visible près de nos garnisons. */
  private threat(castle: BuildingView): number {
    let n = 0;
    for (const a of this.view.armies) {
      if (this.friendly(a.owner)) continue;
      const d = Math.hypot(a.x - castle.x, a.y - castle.y);
      // une armée immobile chez le voisin n'est pas une menace ; une armée qui approche, si
      const prev = this.seenArmies.get(a.id);
      const approaching = prev !== undefined && d < prev - 5;
      if (d < 300 || (d < 700 && approaching && !a.holding)) n += this.misjudge(`a${a.id}`, a.count);
    }
    return n;
  }

  /** Distance des armées ennemies à notre château à la réflexion précédente. */
  private seenArmies = new Map<EntityId, number>();

  private trackArmies(castle: BuildingView) {
    const next = new Map<EntityId, number>();
    for (const a of this.view.armies) if (!this.friendly(a.owner)) next.set(a.id, Math.hypot(a.x - castle.x, a.y - castle.y));
    this.seenArmies = next;
  }

  private nearestThreat(castle: BuildingView) {
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (const a of this.view.armies) {
      if (this.friendly(a.owner)) continue;
      const d = Math.hypot(a.x - castle.x, a.y - castle.y);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  private nearestEnemyCastle(castle: BuildingView): Known | null {
    let best: Known | null = null, bd = Infinity;
    for (const k of this.memory.values()) {
      if (k.kind !== 'castle' || this.friendly(k.owner)) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }

  /** Armées à nous qui se dirigent vers (ou assiègent) une cible. */
  private committed(k: { id: EntityId; x: number; y: number; r: number }): number {
    let n = 0;
    for (const a of this.view.armies) {
      if (a.owner !== this.id) continue;
      const end = a.path?.[a.path.length - 1];
      if (a.sieging === k.id || (end && Math.hypot(end.x - k.x, end.y - k.y) < k.r + 40)) n += a.count;
    }
    return n;
  }

  // ---------------------------------------------------------------- armée

  /** Après sa décision : toute armée désœuvrée qu'aucun ordre n'a employée rentre à la réserve (l'entretien en
   *  campagne coûte `armyUpkeepMult` fois plus cher). */
  private military(cmds: Command[], castle: BuildingView) {
    this.militaryCore(cmds, castle);
    const ordered = new Set<EntityId>();
    for (const c of cmds) if ('army' in c) ordered.add(c.army);
    for (const s of this.sources) if (s.army !== undefined && s.n > 0 && !ordered.has(s.army) && !this.campaign) cmds.push({ t: 'recall', army: s.army });
  }

  private militaryCore(cmds: Command[], castle: BuildingView) {
    const v = this.view;
    const p = this.profile;
    const m = this.minute;
    const threat = this.threat(castle);
    const myArmies = v.armies.filter((a) => a.owner === this.id);
    this.castles = v.buildings.filter((b) => b.owner === this.id && b.kind === 'castle' && !b.build); // pas les chantiers
    this.slots = v.me.maxArmies - v.me.campaign;
    const homeReserve = Math.min(p.reserveMax, p.reserveBase + p.reservePerMin * m);
    this.sources = [];
    const pool = Math.floor(v.me.reserve - homeReserve);
    if (pool > 3 && this.castles.some((c) => !c.blocked)) this.sources.push({ x: castle.x, y: castle.y, n: pool, reserve: true });

    // défense : alerte de siège ou armée ennemie aux abords d'un château → on envoie de quoi la battre
    this.defend(cmds, threat, castle);

    // armées désœuvrées : raid, sinon retour à la réserve (château le plus proche)
    const keep = this.keepPoints();
    for (const a of myArmies) {
      if (!a.holding || a.sieging !== null) continue;
      if (keep.some((k) => Math.hypot(a.x - k.x, a.y - k.y) < CONFIG.bots.gatherRadius)) continue;
      if (this.hunters.has(a.id)) continue;
      // posée sur un champ ennemi : elle le pille, elle reste
      if (v.buildings.some((b) => b.kind === 'field' && b.owner !== NEUTRAL && !this.friendly(b.owner) && Math.hypot(b.x - a.x, b.y - a.y) < b.r + a.r + 10)) continue;
      if (p.raidSize > 0 && a.count >= 4 && threat === 0) {
        const f = this.raidTarget(a);
        if (f) { cmds.push({ t: 'move', army: a.id, x: f.x, y: f.y, target: { t: 'building', id: f.id } }); continue; }
      }
      if (a.count >= CONFIG.bots.minContingent) this.sources.push({ x: a.x, y: a.y, n: a.count, army: a.id });
      else cmds.push({ t: 'recall', army: a.id });
    }

    // éclaireurs : au début autour de soi, puis régulièrement vers les zones les moins connues
    const early = this.scouted < (p.raidSize > 0 ? 3 : 1);
    if (v.me.reserve >= 8 && (this.slots > 1 || (early && this.slots > 0)) && ((early && m > 0.6 + this.scouted * 2) || (!early && m > 6 && this.tickSec - this.lastScout > 75))) {
      const size = this.terrain.size;
      let best = { x: size / 2, y: size / 2, s: -Infinity };
      for (let i = 0; i < 24; i++) {
        const a = this.rng.next() * Math.PI * 2, d = early ? 700 + this.rng.next() * 500 : 600 + this.rng.next() * (1200 + m * 40);
        const x = Math.min(size - 60, Math.max(60, castle.x + Math.cos(a) * d));
        const y = Math.min(size - 60, Math.max(60, castle.y + Math.sin(a) * d));
        let near = Infinity;
        for (const k of this.memory.values()) near = Math.min(near, Math.hypot(k.x - x, k.y - y));
        const s = Math.min(near, 900) - d * 0.2;
        if (s > best.s) best = { x, y, s };
      }
      this.sendReserve(cmds, 4, Math.round(best.x), Math.round(best.y));
      this.scouted++;
      this.lastScout = this.tickSec;
    }
    if (threat > 0 && this.rng.next() < 0.7) { this.note('menace'); return; }
    const force = this.sources.reduce((s, x) => s + x.n, 0);

    this.pruneTries();
    // campagne en cours : rassemblement près de la cible, puis assaut en un bloc
    if (this.runCampaign(cmds)) return;

    // expansion : les villes libres proches d'abord (distance, valeur, défense), avant la guerre avec les voisins
    const free = this.slots >= 1 || this.sources.some((x) => x.army !== undefined);
    const exp = free && force > 5 ? this.expansion(force) : null;
    if (exp) {
      // un essai compte quand la campagne est lancée, ou quand une armée est vraiment partie
      const campaign = exp.need >= CONFIG.bots.townCampaign;
      if (campaign) this.startCampaign(cmds, exp.k, exp.need, force);
      if (campaign || this.send(cmds, exp.need, exp.k.x, exp.k.y, { t: 'building', id: exp.k.id }) > 0) { this.noteTry(exp.k.id); this.log(`prend ${exp.why}`); }
      return;
    }
    // des villes libres restent à portée : pas de guerre avant `expandGrace` min après la date d'attaque habituelle
    const patient = this.expandPending && m < p.attackFrom + CONFIG.bots.expandGrace;
    if (patient) this.note('expansion_attente');
    // attaque d'un château (ou d'un village ennemi) : cible et point de ralliement
    if (m < p.attackFrom) this.note('trop_tot');
    else if (force <= 5) this.note('pas_de_troupes');
    if (!patient && m >= p.attackFrom && force > 5 && free) {
      const target = this.castleTarget(castle, force);
      if (target) {
        this.note('attaque');
        this.log(`attaque le ${this.lastWhy}`);
        this.noteTry(target.id);
        this.startCampaign(cmds, target, this.lastNeed, force);
        return;
      }
    }
    // raids sur les champs isolés
    const pooled = this.sources.find((x) => x.reserve)?.n ?? 0;
    if (p.raidSize > 0 && pooled >= p.raidSize && this.slots > 1) {
      const f = this.raidTarget(castle);
      if (f) this.send(cmds, p.raidSize, f.x, f.y, { t: 'building', id: f.id });
    }

    // villages neutres (et villages ennemis mal tenus) : la réserve grandit avec eux
    if (m >= p.neutralsFrom) {
      const t = this.neutralTarget(castle, this.sources.reduce((s, x) => s + x.n, 0));
      if (t && this.send(cmds, t.need, t.k.x, t.k.y, { t: 'building', id: t.k.id }) > 0) {
        if (t.retry) this.log(`relance sur le ${t.k.kind === 'village' ? 'village' : 'champ'}${t.k.owner === NEUTRAL ? ' neutre' : ` de ${this.nameOf(t.k.owner)}`} : essai ${t.retry + 1} (armée précédente perdue) ; envoie ≈ ${t.need}`);
        this.noteTry(t.k.id);
      }
    }
  }

  /** Campagne : point de ralliement à `gatherDistance` de la cible, côté attaquant, puis assaut en un bloc (les troupes
   *  qui ne peuvent pas partir tout de suite rejoignent ensuite, voir runCampaign). */
  private startCampaign(cmds: Command[], target: Known, need: number, force: number) {
    const from = this.nearestCastleTo(target);
    const d = Math.hypot(from.x - target.x, from.y - target.y) || 1;
    const off = Math.min(CONFIG.bots.gatherDistance, d * 0.6);
    const rx = Math.round(target.x + ((from.x - target.x) / d) * off), ry = Math.round(target.y + ((from.y - target.y) / d) * off);
    const te = this.human.limits.timingError;
    this.campaign = { id: target.id, kind: target.kind, x: target.x, y: target.y, rx, ry, need, since: this.tickSec,
      wait: CONFIG.bots.gatherWait * (1 + (this.rng.next() * 2 - 1) * te), nerve: 1 + (this.rng.next() * 2 - 1) * te * 0.5 };
    this.send(cmds, Math.min(force, need * 1.25), rx, ry);
  }

  /** Défense : renforts vers une alerte de siège ou contre une armée ennemie près de nos châteaux. */
  private lastDefend = -1e9;
  private defend(cmds: Command[], threat: number, castle: BuildingView) {
    const v = this.view;
    if (this.tickSec - this.lastDefend < 12) return;
    const spots: { x: number; y: number }[] = [];
    for (const e of v.events) if (e.e === 'siegeAlert' && e.owner === this.id) spots.push({ x: e.x, y: e.y });
    if (threat > 0) spots.push({ x: castle.x, y: castle.y });
    for (const sp of spots) {
      let enemy: { id: EntityId; x: number; y: number } | null = null, n = 0, best = 0;
      for (const a of v.armies) {
        if (this.friendly(a.owner) || Math.hypot(a.x - sp.x, a.y - sp.y) > 320) continue;
        n += this.misjudge(`a${a.id}`, a.count);
        if (a.count > best) { best = a.count; enemy = a; }
      }
      if (!enemy) continue;
      const want = Math.ceil(n * 1.3 + 5);
      if (v.me.reserve < want * 0.6) continue; // perdu d'avance : on garde la réserve
      this.lastDefend = this.tickSec;
      this.note('defense');
      const target = { t: 'army' as const, id: enemy.id };
      // les armées déjà proches y vont d'abord
      let left = want;
      for (const a of v.armies) {
        if (a.owner !== this.id || a.sieging !== null || left <= 0 || Math.hypot(a.x - sp.x, a.y - sp.y) > 600) continue;
        cmds.push({ t: 'move', army: a.id, x: enemy.x, y: enemy.y, target });
        left -= a.count;
      }
      if (left > 3) this.sendReserve(cmds, Math.min(left, v.me.reserve), enemy.x, enemy.y, target);
      return;
    }
  }

  /** Nos châteaux et emplacements d'armée libres (recalculés à chaque réflexion). */
  private castles: BuildingView[] = [];
  private slots = 0;

  private nearestCastleTo(p: { x: number; y: number }): BuildingView {
    let best = this.castles[0], bd = Infinity;
    for (const c of this.castles) {
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** Château le plus proche de (x, y) d'où une armée peut sortir (pas un château assiégé). */
  private nearestSenderTo(p: { x: number; y: number }): BuildingView | null {
    let best: BuildingView | null = null, bd = Infinity;
    for (const c of this.castles) {
      if (c.blocked) continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** Lève `n` hommes de la réserve depuis le château libre (non assiégé) le plus proche de (x, y). */
  private sendReserve(cmds: Command[], n: number, x: number, y: number, target?: TargetRef): number {
    const k = Math.floor(Math.min(n, this.view.me.reserve));
    const joins = target?.t === 'army' && this.view.armies.some((a) => a.id === target.id && a.owner === this.id);
    if (k < 1 || (!joins && this.slots <= 0) || this.castles.length === 0) return 0;
    const c = this.nearestSenderTo({ x, y });
    if (!c) return 0;
    cmds.push({ t: 'send', from: c.id, count: k, x, y, target });
    if (!joins) this.slots--;
    return k;
  }

  /** Sources de troupes pour une campagne : la réserve (levée au château le plus proche) et les armées libres. */
  private sources: { x: number; y: number; n: number; reserve?: boolean; army?: EntityId }[] = [];
  /** Force jugée nécessaire pour la dernière cible retenue. */
  private lastNeed = 0;

  /** Distance maximale d'où l'on fait venir des troupes (au-delà, elles meurent en route). */
  private reach() { return CONFIG.bots.attackRange + this.minute * CONFIG.bots.attackRangePerMinute; }

  private srcDist(src: { x: number; y: number; reserve?: boolean }, x: number, y: number) {
    if (!src.reserve || this.castles.length === 0) return Math.hypot(src.x - x, src.y - y);
    const c = this.nearestSenderTo({ x, y });
    return c ? Math.hypot(c.x - x, c.y - y) : Infinity;
  }

  /** Soldats mobilisables à portée d'un point. */
  private forceNear(x: number, y: number) {
    const reach = this.reach();
    return this.sources.reduce((s, src) => s + (this.srcDist(src, x, y) <= reach ? src.n : 0), 0);
  }

  /** Envoie environ `n` soldats vers (x, y), en puisant d'abord dans les sources les plus proches ; rend le nombre parti. */
  private send(cmds: Command[], n: number, x: number, y: number, target?: TargetRef): number {
    let left = Math.floor(n), sent = 0;
    const reach = this.reach();
    const srcs = this.sources.filter((s) => this.srcDist(s, x, y) <= reach).sort((a, b) => this.srcDist(a, x, y) - this.srcDist(b, x, y));
    for (const s of srcs) {
      if (left <= 3) break;
      if (s.army !== undefined) { cmds.push({ t: 'move', army: s.army, x, y, target }); left -= s.n; sent += s.n; s.n = 0; }
      else if (s.reserve) {
        const k = this.sendReserve(cmds, Math.min(s.n, left), x, y, target);
        left -= k; s.n -= k; sent += k;
      }
    }
    this.sources = this.sources.filter((s) => s.n > 0);
    return sent;
  }

  /** Campagne en cours : cible, point de ralliement, force jugée nécessaire, début (s). */
  private campaign: { id: EntityId; kind: BuildingKind; x: number; y: number; rx: number; ry: number; need: number; since: number; wait: number; nerve: number } | null = null;

  /** Points où nos troupes doivent attendre (ralliement de notre campagne). */
  private keepPoints(): { x: number; y: number }[] {
    return this.campaign ? [{ x: this.campaign.rx, y: this.campaign.ry }] : [];
  }

  /** Nos armées (et celles de nos alliés) au point de ralliement, et nos renforts en route. */
  private atRally(rx: number, ry: number) {
    const R = CONFIG.bots.gatherRadius;
    let mine = 0, allies = 0, enroute = 0;
    const here: EntityId[] = [];
    for (const a of this.view.armies) {
      if (a.sieging !== null) continue;
      const d = Math.hypot(a.x - rx, a.y - ry);
      if (a.owner === this.id) {
        if (a.holding && d < R) { mine += a.count; here.push(a.id); }
        else if (!a.holding) {
          const end = a.path?.[a.path.length - 1];
          if (end && Math.hypot(end.x - rx, end.y - ry) < R) enroute += a.count;
        }
      } else if (this.friendly(a.owner) && a.holding && d < R) allies += a.count;
    }
    return { mine, allies, enroute, here };
  }

  private runCampaign(cmds: Command[]): boolean {
    const c = this.campaign;
    if (!c) return false;
    const B = CONFIG.bots, p = this.profile;
    const k = this.memory.get(c.id);
    if (!k || k.kind !== c.kind || this.friendly(k.owner) || (k.owner === NEUTRAL && k.kind !== 'town')) { this.campaign = null; this.note('campagne_annulee'); return false; }
    const r = this.atRally(c.rx, c.ry);
    const total = r.mine + r.allies;
    // la force nécessaire est réévaluée (la cible a pu être vue entre-temps)
    const need = Math.max(c.need * 0.8, this.estimate(k) * this.defenseOf(k) * p.attackRatio + 5);
    const waited = this.tickSec - c.since;
    if (r.mine > 0 && (total >= need * (1 - p.risk) * c.nerve || (waited > c.wait && total >= need * 0.7 * c.nerve))) {
      const ref = { t: 'building' as const, id: c.id };
      for (const id of r.here) cmds.push({ t: 'move', army: id, x: c.x, y: c.y, target: ref });
      this.campaign = null;
      this.note('assaut');
      return true;
    }
    if (waited > B.gatherAbort) { this.campaign = null; this.note('campagne_abandonnee'); return false; }
    const have = r.mine + r.allies + r.enroute;
    if (have < need * 1.25) {
      // une seule armée principale : les renforts rejoignent celle qui attend au ralliement
      const main = r.here.length ? this.view.armies.find((a) => a.id === r.here[0]) : undefined;
      if (main) this.send(cmds, need * 1.25 - have, Math.round(main.x), Math.round(main.y), { t: 'army', id: main.id });
      else this.send(cmds, need * 1.25 - have, c.rx, c.ry);
    }
    this.note('rassemblement');
    return true;
  }

  // ------------------------------------------------------------ diplomatie

  private diplomacy(cmds: Command[], castle: BuildingView) {
    const v = this.view;
    const power = new Map<PlayerId, number>();
    for (const o of v.players) if (o.alive) power.set(o.id, o.power);
    this.answers(cmds);
    this.pacts(cmds, castle, power);
    this.trade(cmds, castle);
  }

  /** Commerce : ouvert avec nos alliés et nos voisins en paix, fermé avec ceux qui nous font la guerre. */
  private lastTrade = -1e9;
  private trade(cmds: Command[], castle: BuildingView) {
    const v = this.view, B = CONFIG.bots, p = this.profile;
    if (this.tickSec - this.lastTrade < B.tradeEvery) return;
    this.lastTrade = this.tickSec;
    const open = new Set(v.me.tradeOpen);
    const sent = new Set(v.me.offersSent.filter((o) => o.kind === 'trade').map((o) => o.to));
    // marchands : partenaires lointains aussi ; tous : voisins et alliés
    const range = p.farTrade ? B.pactRange * 1.6 : B.pactRange;
    const neighbors = new Set<PlayerId>();
    for (const k of this.memory.values()) {
      if (k.kind === 'castle' && k.owner !== NEUTRAL && k.owner !== this.id && Math.hypot(k.x - castle.x, k.y - castle.y) <= range) neighbors.add(k.owner);
    }
    let proposed = false;
    for (const o of v.players) {
      if (o.id === this.id || !o.alive) continue;
      // un marchand garde un commerce mûr, même avec un voisin turbulent
      const keep = p.farTrade && this.tradeMaturity(o.id) > 0.5;
      const stable = !o.traitor && !this.suspicious(o.id);
      const want = (keep && !this.hostile(o.id)) || (!this.hostile(o.id) && (this.friendly(o.id) || (neighbors.has(o.id) && (stable || !p.farTrade))));
      if (!want && open.has(o.id)) { cmds.push({ t: 'trade', with: o.id, open: false }); this.note('commerce_ferme'); continue; }
      // proposer un échange (une proposition à la fois), seulement s'il n'est pas déjà ouvert des deux côtés
      // il a déjà ouvert de son côté : on ouvre le nôtre (ce n'est pas une proposition)
      if (want && o.tradeWithMe && !open.has(o.id)) { cmds.push({ t: 'trade', with: o.id, open: true }); continue; }
      if (want && !proposed && !sent.has(o.id) && !(open.has(o.id) && o.tradeWithMe) && this.mayOffer('trade', o.id) && this.mayPropose(o.id)) {
        cmds.push({ t: 'offer', kind: 'trade', to: o.id });
        proposed = true;
        this.proposed();
        this.note('echange_propose');
      }
    }
    // droit de passage : les tempéraments ouverts l'accordent à leurs partenaires commerciaux mûrs
    const passage = new Set(v.me.passageOpen);
    for (const o of v.players) {
      if (o.id === this.id || !o.alive) continue;
      const give = this.friendly(o.id) || (p.pacts === 'seek' && this.tradeMaturity(o.id) > 0.25 && !this.suspicious(o.id));
      if (give !== passage.has(o.id) && (give || !this.friendly(o.id))) {
        cmds.push({ t: 'passage', with: o.id, open: give });
        this.note(give ? 'passage_ouvert' : 'passage_ferme');
      }
      // et demandent la réciproque
      if (give && !o.passageForMe && p.pacts === 'seek' && this.mayOffer('passage', o.id) && this.mayPropose(o.id)) {
        this.proposed();
        cmds.push({ t: 'offer', kind: 'passage', to: o.id });
        this.note('passage_demande');
      }
    }
  }

  /** Intérêt d'un pacte avec `o` (et ses raisons) : voisin, ennemi commun, voisin menaçant commun, commerce. */
  private interest(o: PlayerId): { score: number; why: string[]; common: boolean } {
    const why: string[] = [];
    let score = 0, common = false;
    const nb = this.neighbors();
    if (nb.has(o)) { score += 1; why.push('voisin'); }
    // ennemi commun : nous combattons X, lui aussi
    for (const [pid] of this.grudge) {
      if (pid !== o && this.hostile(pid) && this.atWar(o, pid)) { score += 2; common = true; why.push(`ennemi commun ${this.nameOf(pid)}`); break; }
    }
    // voisin menaçant commun : un royaume plus fort que nous, voisin de nous deux
    if (!common) {
      const mine = this.view.players.find((x) => x.id === this.id)?.power ?? 0;
      const theirCastles = [...this.memory.values()].filter((k) => k.kind === 'castle' && k.owner === o);
      for (const [pid] of nb) {
        if (pid === o || this.friendly(pid)) continue;
        const pow = this.view.players.find((x) => x.id === pid)?.power ?? 0;
        if (pow < mine * 1.2) continue;
        const near = [...this.memory.values()].some((k) => k.kind === 'castle' && k.owner === pid && theirCastles.some((c) => Math.hypot(c.x - k.x, c.y - k.y) < CONFIG.bots.neighborMin * 1.3));
        if (near) { score += 2; common = true; why.push(`menace commune ${this.nameOf(pid)}`); break; }
      }
    }
    const m = this.tradeMaturity(o);
    if (m > 0 || this.view.routes.some((r) => (r.ownerA === this.id && r.ownerB === o) || (r.ownerB === this.id && r.ownerA === o))) { score += m > 0.5 ? 2 : 1; why.push('commerce'); }
    return { score, why, common };
  }

  /** Réponses aux propositions reçues (après un délai humain : voir human.ts), selon l'intérêt et le tempérament ;
   *  un refus porte une raison courte. */
  private answers(cmds: Command[]) {
    const v = this.view, p = this.profile, max = CONFIG.pacts.maxMembers, D = CONFIG.bots.diplo;
    const size = (pid: PlayerId) => 1 + (v.players.find((o) => o.id === pid)?.allies.length ?? 0);
    const mine = v.players.find((o) => o.id === this.id)?.power ?? 0;
    for (const f of v.me.offers) {
      const o = v.players.find((x) => x.id === f.from);
      if (!o) continue;
      // une seule réponse par proposition (la réponse attend son tour dans la file d'ordres)
      const key = `${f.kind}:${f.from}`;
      if (this.tickSec - (this.answered.get(key) ?? -1e9) < 25) continue;
      this.answered.set(key, this.tickSec);
      let reason = '';
      if (f.kind === 'pact') {
        const it = this.interest(f.from);
        if (p.pacts === 'never') reason = 'Je ne m’allie avec personne';
        else if (o.traitor) reason = 'Vous avez trahi vos alliés';
        else if (this.suspicious(f.from)) reason = 'Je ne vous fais pas confiance';
        else if (size(this.id) + size(f.from) > max) reason = 'Mon alliance est complète';
        else if (o.power > mine * D.tooStrong && !it.common) reason = 'Vous êtes trop puissant';
        else if (it.score + (p.pacts === 'seek' ? 1 : 0) < D.minInterest - (o.power > mine * 1.3 ? 1 : 0)) reason = 'Nous n’avons rien à y gagner';
        this.log(`${reason ? 'refuse' : 'accepte'} le pacte de ${o.name}${reason ? ` (« ${reason} »)` : ''} — intérêt ${it.score}${it.why.length ? ` : ${it.why.join(', ')}` : ''}`);
      } else if (f.kind === 'trade') {
        if (this.hostile(f.from)) reason = 'Vous nous avez attaqués';
        else if (p.pacts === 'never' && p.routes === 0) reason = 'Je ne commerce pas';
        else if (p.farTrade && o.traitor) reason = 'Vous avez trahi vos alliés';
      } else if (!this.friendly(f.from)) {
        if (p.pacts !== 'seek') reason = 'Mes terres restent fermées';
        else if (this.suspicious(f.from) || o.traitor) reason = 'Je ne vous fais pas confiance';
      }
      const yes = reason === '';
      cmds.push({ t: 'answer', kind: f.kind, from: f.from, accept: yes, ...(yes ? {} : { reason }) });
      this.note(`${f.kind}_${yes ? 'accepte' : 'refuse'}`);
    }
  }

  private answered = new Map<string, number>();

  /** Rythme diplomatique : première proposition après 2 min de jeu (+ décalage propre au bot), puis une toutes les
   *  2 à 3 min ; jamais deux propositions en attente au même royaume. */
  private nextProposal = -1;
  private mayPropose(to: PlayerId): boolean {
    const D = CONFIG.bots.diplo, v = this.view;
    const play = this.tickSec - CONFIG.placement.duration;
    if (this.nextProposal < 0) this.nextProposal = D.firstAt + this.rng.next() * D.firstSpread;
    if (play < this.nextProposal) return false;
    const me = v.players.find((o) => o.id === this.id);
    return me?.pactTo !== to && !v.me.offersSent.some((o) => o.to === to);
  }
  private proposed() {
    const [a, b] = CONFIG.bots.diplo.cooldown;
    this.nextProposal = this.tickSec - CONFIG.placement.duration + a + this.rng.next() * (b - a);
  }

  /** Pactes : les diplomates et marchands en proposent à leurs voisins ; les tempéraments pacifiques acceptent. */
  private pacts(cmds: Command[], castle: BuildingView, power: Map<PlayerId, number>) {
    const v = this.view, B = CONFIG.bots, max = CONFIG.pacts.maxMembers, mode = this.profile.pacts;
    if (mode === 'never') return;
    const size = (pid: PlayerId) => 1 + (v.players.find((o) => o.id === pid)?.allies.length ?? 0);
    // trahison de fin de partie : un seigneur ambitieux rompt quand il reste peu de royaumes et que ses alliés sont
    // nettement plus faibles (jamais un marchand avec un commerce mûr)
    const me = v.players.find((o) => o.id === this.id);
    if (this.personality === 'seigneur' && me && me.allies.length > 0 && this.minute > 10) {
      const alive = v.players.filter((o) => o.alive).length;
      const mine = power.get(this.id) ?? 0;
      const weak = me.allies.every((a) => (power.get(a) ?? 0) < mine * 0.5 && this.tradeMaturity(a) < 0.5);
      if (alive <= 6 && weak) { cmds.push({ t: 'breakPact' }); this.note('pacte_rompu'); return; }
    }
    if (mode !== 'seek' || size(this.id) >= max) return;
    if (v.players.find((o) => o.id === this.id)?.pactTo) return;
    // des partenaires qui ont un sens : voisins, partenaires commerciaux, ennemis d'un ennemi commun — pas tout le monde
    let best: PlayerId | null = null, bs = 0, bestWhy: string[] = [];
    const seen = new Set<PlayerId>();
    for (const k of this.memory.values()) {
      if (k.kind !== 'castle' || k.owner === NEUTRAL || this.friendly(k.owner) || seen.has(k.owner)) continue;
      seen.add(k.owner);
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (d > B.pactRange || this.suspicious(k.owner) || size(this.id) + size(k.owner) > max || !this.mayOffer('pact', k.owner)) continue;
      if (v.players.find((o) => o.id === k.owner)?.traitor) continue;
      const it = this.interest(k.owner);
      if (it.score < B.diplo.minInterest) continue;
      const score = it.score + (power.get(k.owner) ?? 0) / 500 - d / 3000;
      if (score > bs) { best = k.owner; bs = score; bestWhy = it.why; }
    }
    if (!best || !this.mayPropose(best)) return;
    this.proposed();
    cmds.push({ t: 'pact', to: best });
    this.note('pacte_propose');
    this.log(`propose un pacte à ${this.nameOf(best)} : ${bestWhy.join(', ')}`);
  }

  // ------------------------------------------------------------ commerce

  private lastHunt = -1e9;
  /** Embuscade sur une route : point tenu et fin de l'embuscade (s). */
  private hunt: { x: number; y: number; until: number } | null = null;
  private get hunters(): { has: (id: EntityId) => boolean } {
    const h = this.hunt, armies = this.view.armies;
    return {
      has: (id) => armies.some((a) => a.id === id && !!h && Math.hypot(a.x - h.x, a.y - h.y) < 80),
    };
  }

  /** Pillards : embuscade d'une petite troupe sur une route ennemie proche (pille caravanes et charrettes, coupe la route). */
  private huntCaravans(cmds: Command[], castle: BuildingView) {
    const v = this.view, B = CONFIG.bots;
    if (this.hunt && this.tickSec > this.hunt.until) this.hunt = null;
    if (!this.profile.caravanHunter || this.hunt || this.tickSec - this.lastHunt < 60 || this.threat(castle) > 0) return;
    let best: { x: number; y: number } | null = null, bd: number = B.caravanHuntRange;
    // caravanes ennemies en route : embuscade un peu en avant de leur position
    for (const c of v.caravans) {
      if (this.friendly(c.owner)) continue;
      const d = Math.hypot(c.x - castle.x, c.y - castle.y);
      if (d < bd) { bd = d; best = { x: c.x, y: c.y }; }
    }
    // charrettes de grain ennemies : embuscade entre la charrette et la garnison où elle livre
    for (const c of v.carts) {
      if (!c.loaded || this.friendly(c.owner)) continue;
      let depot: Known | null = null, dd = Infinity;
      for (const k of this.memory.values()) {
        if (k.owner !== c.owner || (k.kind !== 'castle' && k.kind !== 'village')) continue;
        const d = Math.hypot(k.x - c.x, k.y - c.y);
        if (d < dd) { dd = d; depot = k; }
      }
      const x = depot ? (c.x + depot.x) / 2 : c.x, y = depot ? (c.y + depot.y) / 2 : c.y;
      const d = Math.hypot(x - castle.x, y - castle.y) * 1.2; // une route vaut un peu mieux qu'une charrette
      if (d < bd) { bd = d; best = { x, y }; }
    }
    if (!best) return;
    const n = Math.min(20, Math.floor(v.me.reserve - this.profile.reserveBase));
    if (n < 8 || v.me.campaign >= v.me.maxArmies - 1 || castle.blocked) return;
    this.lastHunt = this.tickSec;
    this.hunt = { x: Math.round(best.x), y: Math.round(best.y), until: this.tickSec + 120 };
    cmds.push({ t: 'send', from: castle.id, count: n, x: this.hunt.x, y: this.hunt.y });
    this.note('embuscade_caravanes');
  }

  /** Royaumes voisins (non alliés compris) → distance de leur château connu le plus proche à l'un des nôtres. */
  private neighbors(): Map<PlayerId, number> {
    const B = CONFIG.bots;
    const mine = this.view.buildings.filter((b) => b.owner === this.id && b.kind === 'castle');
    const dist = new Map<PlayerId, number>();
    for (const k of this.memory.values()) {
      if (k.kind !== 'castle' || k.owner === NEUTRAL || k.owner === this.id) continue;
      let d = Infinity;
      for (const c of mine) d = Math.min(d, Math.hypot(c.x - k.x, c.y - k.y));
      dist.set(k.owner, Math.min(dist.get(k.owner) ?? Infinity, d));
    }
    const closest = Math.min(Infinity, ...dist.values());
    const limit = Math.max(B.neighborMin, closest * B.neighborFactor);
    for (const [pid, d] of dist) if (d > limit) dist.delete(pid);
    return dist;
  }

  /** Royaumes tiers dont il faudrait traverser les terres pour aller de `from` à `to` (moitié si passage accordé). */
  private crossing(from: { x: number; y: number }, to: Known): { cost: number; who: PlayerId[] } {
    const B = CONFIG.bots;
    const dx = to.x - from.x, dy = to.y - from.y, L2 = dx * dx + dy * dy || 1;
    const who = new Set<PlayerId>();
    for (const k of this.memory.values()) {
      if (k.kind !== 'castle' || k.owner === NEUTRAL || k.owner === to.owner || this.friendly(k.owner)) continue;
      const u = ((k.x - from.x) * dx + (k.y - from.y) * dy) / L2;
      if (u < 0.1 || u > 0.9) continue;
      if (Math.hypot(from.x + u * dx - k.x, from.y + u * dy - k.y) < B.crossWidth) who.add(k.owner);
    }
    let cost = 0;
    for (const pid of who) cost += this.view.players.find((o) => o.id === pid)?.passageForMe ? 0.5 : 1;
    return { cost, who: [...who] };
  }

  /** Raison de la dernière cible retenue (journal). */
  private lastWhy = '';

  private castleTarget(castle: BuildingView, available: number): Known | null {
    const p = this.profile;
    let best: Known | null = null, bs = -Infinity;
    // diagnostic : raison de rejet du château ennemi connu le plus proche
    let why = 'aucune_cible_connue', whyD = Infinity, ratio = 0;
    const reject = (k: Known, d: number, r: string, q = 0) => { if (k.kind === 'castle' && d < whyD) { whyD = d; why = r; ratio = q; } };
    const neighbors = new Set(this.neighbors().keys());
    const myPower = this.view.players.find((o) => o.id === this.id)?.power ?? 0;
    const hostile = [...neighbors].filter((n) => !this.friendly(n));
    const hostileNeighbors = hostile.length;
    // nos châteaux resteraient exposés : un voisin hostile assez fort pour nous frapper pendant une campagne lointaine
    const exposed = hostile.some((n) => this.strengthOf(n) > myPower * 0.7 * CONFIG.bots.exposedShare); // strengthOf : ≈ 0,7 × puissance
    for (const k of this.memory.values()) {
      if (this.friendly(k.owner) || k.owner === NEUTRAL) continue;
      if (k.kind !== 'castle' && !(k.kind === 'village' && this.personality !== 'rusher')) continue;
      // un marchand ne casse pas un commerce qui mûrit (sauf s'il l'a attaqué)
      if (this.profile.farTrade && !this.hostile(k.owner) && this.tradeMaturity(k.owner) > 0.25) { reject(k, Math.hypot(k.x - castle.x, k.y - castle.y), 'partenaire_commercial'); continue; }
      if (k.kind === 'village' && this.villageValue(k) < CONFIG.bots.villageMinValue) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (k.kind === 'castle' && this.view.truce > 0) { reject(k, d, 'treve'); continue; }
      if (this.committed(k) > 0) { reject(k, d, 'deja_engage'); continue; }
      const B = CONFIG.bots;
      if (d > B.attackRange + this.minute * B.attackRangePerMinute) { reject(k, d, 'trop_loin'); continue; }
      const weak = this.weakness.get(k.owner) ?? 0;
      // cohérence géographique : ses voisins d'abord ; une conquête lointaine doit avoir une vraie raison
      const neighbor = neighbors.has(k.owner);
      if (!neighbor) {
        if (exposed) { reject(k, d, 'chateaux_exposes'); continue; }
        const veryWeak = this.strengthOf(k.owner) < myPower * 0.7 * B.farWeakShare && weak >= B.farWeakMin;
        if (hostileNeighbors > 0 && !veryWeak) { reject(k, d, 'voisins_d_abord'); continue; }
      }
      const from = this.nearestCastleTo(k);
      const cross = this.crossing(from, k);
      const picky = p.opportunist && weak < 15 && this.strengthOf(k.owner) > 40;
      // à court d'or, l'armée coûte sans rien rapporter : on tente plus volontiers sa chance
      const broke = this.view.me.gold < 20 && this.view.me.income < 0 ? 0.85 : 1;
      // armées ennemies visibles aux abords et tours qui tireront pendant l'approche
      const guards = this.view.armies.filter((a) => !this.friendly(a.owner) && a.owner === k.owner && Math.hypot(a.x - k.x, a.y - k.y) < 400).reduce((s, a) => s + this.misjudge(`a${a.id}`, a.count), 0);
      // échecs récents sur cette cible : on revient plus nombreux, puis on la laisse
      const retry = this.retryOf(k.id);
      if (retry >= B.retryMax) { reject(k, d, 'abandon_apres_echecs'); continue; }
      const need = ((this.castleNeed(k) + guards + cross.cost * B.crossNeed) * p.attackRatio * (picky ? 1.6 : 1) * broke + 5) * this.retryMult(retry);
      if (picky && this.minute < 15) { reject(k, d, 'opportuniste_difficile'); continue; }
      // part de risque selon la personnalité (l'estimation sous brouillard est de toute façon approximative)
      const near = Math.min(available, this.forceNear(k.x, k.y));
      if (near < need * (1 - p.risk)) { reject(k, d, 'force_insuffisante', need / Math.max(1, near)); continue; }
      const dd = Math.hypot(from.x - k.x, from.y - k.y);
      let s = -dd * B.targetDistCost - cross.cost * B.crossCost + (neighbor ? B.neighborBonus : 0) + (k.kind === 'castle' ? 600 : 0) + weak * 10;
      // une ressource spéciale exploitée près de la cible vaut d'être prise
      for (const r of this.view.resources) if (Math.hypot(r.x - k.x, r.y - k.y) < 600 && [...this.memory.values()].some((f) => f.kind === 'field' && f.owner === k.owner && Math.hypot(f.x - r.x, f.y - r.y) < 45)) s += 250;
      if (this.profile.wantsCenter) s -= Math.hypot(k.x - this.terrain.size / 2, k.y - this.terrain.size / 2) * 0.3;
      if (s > bs) {
        bs = s; best = k; this.lastNeed = need;
        const kind = k.kind === 'castle' ? 'château' : 'village';
        const why = neighbor ? `voisin direct à ${Math.round(dd)} u` : hostileNeighbors === 0 ? `lointain (${Math.round(dd)} u), aucun voisin hostile` : `lointain (${Math.round(dd)} u) mais très affaibli`;
        this.lastWhy = `${kind} de ${this.nameOf(k.owner)} : ${why}${cross.who.length ? `, traverse ${cross.who.map((w) => this.nameOf(w)).join(', ')}` : ''}${weak >= 15 ? `, pertes récentes ${Math.round(weak)}` : ''}${retry ? `, essai ${retry + 1} (armée précédente perdue)` : ''} ; besoin ≈ ${Math.round(need)}, disponibles ${Math.round(near)}`;
      }
    }
    if (!best) {
      this.note(why);
      if (why === 'force_insuffisante') this.needRatios.push(ratio);
    }
    return best;
  }

  private raidTarget(from: { x: number; y: number }): Known | null {
    let best: Known | null = null, bs = -Infinity;
    for (const k of this.memory.values()) {
      if (k.kind !== 'field' || this.friendly(k.owner)) continue;
      const d = Math.hypot(k.x - from.x, k.y - from.y);
      if (d > 1500) continue;
      const guarded = [...this.memory.values()].some((t) => t.owner === k.owner && ((t.kind === 'tower' && Math.hypot(t.x - k.x, t.y - k.y) < CONFIG.tower.slowRange) || (t.kind === 'castle' && Math.hypot(t.x - k.x, t.y - k.y) < 220)));
      if (guarded) continue;
      const s = -d;
      if (s > bs) { bs = s; best = k; }
    }
    return best;
  }

  /** Reste-t-il de la place pour un village (limite par château) ? */
  private villageRoomLeft(): boolean {
    const mine = this.view.buildings.filter((b) => b.owner === this.id);
    const castles = mine.filter((b) => b.kind === 'castle' && !b.build).length;
    return mine.filter((b) => b.kind === 'village').length < castles * CONFIG.villages.perCastle;
  }

  /** Villes libres (hors riches) à portée d'expansion de nos châteaux. */
  private freeTownsNear(): number {
    let n = 0;
    for (const k of this.memory.values()) {
      if (k.kind !== 'town' || k.owner !== NEUTRAL || k.town === 'riche') continue;
      if (this.castles.some((c) => Math.hypot(c.x - k.x, c.y - k.y) <= CONFIG.bots.expandRange)) n++;
    }
    return n;
  }

  /** Une ville libre intéressante reste à portée (même si on n'a pas encore les troupes pour la prendre). */
  private expandPending = false;
  /** Essais récents par cible (ville libre, village, château) : un nouvel essai sur une cible qui n'est toujours pas à
   *  nous veut dire que l'armée précédente a échoué. Effacé quand la cible passe dans notre camp. */
  private tries = new Map<EntityId, { n: number; at: number }>();

  /** Essais précédents encore comptés (fenêtre `bots.retryWindow`). */
  private retryOf(id: EntityId): number {
    const t = this.tries.get(id);
    return t && this.tickSec - t.at < CONFIG.bots.retryWindow ? t.n : 0;
  }

  private noteTry(id: EntityId) { this.tries.set(id, { n: this.retryOf(id) + 1, at: this.tickSec }); }

  /** Facteur sur le besoin après `retry` échecs : ×2 puis ×3 avec `retryNeedStep` = 1. */
  private retryMult(retry: number) { return 1 + retry * CONFIG.bots.retryNeedStep; }

  /** Oublie les essais sur les cibles prises (ou disparues) : un succès n'est pas un échec. */
  private pruneTries() {
    for (const id of [...this.tries.keys()]) {
      const k = this.memory.get(id);
      if (!k || this.friendly(k.owner)) this.tries.delete(id);
    }
  }

  /**
   * Prochaine ville libre à prendre : la meilleure valeur (revenu de sa sorte, production du village, château pour
   * une ville riche, passage tenu) pour la force qu'elle demande, avec une forte pénalité de distance à nos châteaux
   * et à la traversée des terres d'un tiers. Une ville bien plus proche d'un autre royaume lui revient, sauf les
   * villes riches et de passage : elles se disputent.
   */
  private expansion(available: number): { k: Known; need: number; why: string } | null {
    const B = CONFIG.bots, W = CONFIG.towns;
    const room = this.villageRoomLeft();
    let best: { k: Known; need: number; why: string; s: number } | null = null;
    this.expandPending = false;
    for (const k of this.memory.values()) {
      if (k.kind !== 'town' || k.owner !== NEUTRAL || !k.town) continue;
      if (!room && k.town !== 'riche') continue;
      if (this.committed(k) > 0 || this.campaign?.id === k.id) continue;
      const from = this.nearestCastleTo(k);
      if (!from) continue;
      const d = Math.hypot(from.x - k.x, from.y - k.y);
      if (d > B.expandRange) continue;
      // château étranger plus proche : la ville est à lui, sauf si elle vaut d'être disputée
      let rival: Known | null = null, rd = Infinity;
      for (const o of this.memory.values()) {
        if (o.kind !== 'castle' || o.owner === NEUTRAL || o.owner === this.id) continue;
        const od = Math.hypot(o.x - k.x, o.y - k.y);
        if (od < rd) { rd = od; rival = o; }
      }
      const disputed = k.town === 'riche' || k.town === 'passage';
      if (rival && rd < d * B.townYield && !disputed) continue;
      const cross = this.crossing(from, k);
      const garrison = this.estimate(k) * this.defenseOf(k);
      const retry = this.retryOf(k.id);
      if (retry >= B.retryMax) continue;
      const need = Math.ceil((garrison * 1.25 + this.siegeMin('town') + cross.cost * B.crossNeed) * this.retryMult(retry));
      const kind = W.kinds[k.town];
      // valeur : revenu (or/s) sur ~5 min, production de soldats du village (selon la distance), un château pour la
      // ville riche, la zone d'une ville de passage
      let value = kind.income * 300 + (k.town === 'riche' ? B.richCastleValue : CONFIG.villages.production * distanceFactor(d) * 300 * 4);
      if (k.town === 'passage') value += B.passageValue;
      // disputée avec un voisin : la prendre avant lui
      const contested = rival && rd < d * 1.4 && disputed;
      if (contested) value *= 1.2;
      const s = value / (need + 20) * 100 - d * B.expandDistCost - cross.cost * B.crossCost;
      if (need > available) {
        if (need <= Math.max(available, this.view.me.reserveCap) + 40) this.expandPending = true;
        continue;
      }
      if (!best || s > best.s) {
        const parts = [`${d < 700 ? 'proche' : 'à'} ${Math.round(d)} u`, `défense ≈ ${Math.round(garrison)}`, `revenu ${kind.income} or/s`];
        if (k.town === 'riche') parts.push('deviendra un château');
        if (k.town === 'passage') parts.push('tient un passage');
        if (contested && rival) parts.push(`disputée avec ${this.nameOf(rival.owner)} (${Math.round(rd)} u de lui)`);
        if (cross.who.length) parts.push(`traverse ${cross.who.map((w) => this.nameOf(w)).join(', ')}`);
        if (retry) parts.push(`essai ${retry + 1} (armée précédente perdue)`);
        best = { k, need, s, why: `${TOWN_DEFS[k.town].name.toLowerCase()} (${parts.join(', ')}) ; envoie ≈ ${need}` };
      }
    }
    if (best) this.expandPending = true;
    return best;
  }

  private neutralTarget(castle: BuildingView, available: number): { k: Known; need: number; retry: number } | null {
    let best: { k: Known; need: number; retry: number } | null = null, bs = -Infinity;
    for (const k of this.memory.values()) {
      const villageLike = k.kind === 'village' || k.kind === 'field';
      if (!villageLike || this.friendly(k.owner)) continue;
      if (k.kind === 'village' && k.owner === NEUTRAL && !this.villageRoomLeft()) continue;
      if (k.owner !== NEUTRAL && k.kind !== 'village') continue; // champs ennemis : pillés par les raids
      if (this.committed(k) > 0) continue;
      // village trop loin de nos châteaux : il ne rapporterait presque rien
      const worth = k.kind === 'village' ? this.villageValue(k) : 1;
      if (worth < CONFIG.bots.villageMinValue) continue;
      // village ennemi : défendu par ce que son maître peut envoyer pendant le siège
      const backup = k.owner !== NEUTRAL ? Math.min(60, this.strengthOf(k.owner) * 0.25) : 0;
      const garrison = this.estimate(k) * this.defenseOf(k);
      const retry = this.retryOf(k.id);
      if (retry >= CONFIG.bots.retryMax) continue;
      const need = Math.ceil(Math.max(Math.ceil((garrison + backup) * 1.25 + 6), Math.ceil(garrison) + this.siegeMin(k.kind)) * this.retryMult(retry));
      if (need > available) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (d > 2000) continue;
      const value = k.kind === 'village' ? 500 * worth + (k.town ? CONFIG.towns.kinds[k.town].income * 200 : 0) : 120;
      const s = value / (need + 10) - d / 400;
      if (s > bs) { bs = s; best = { k, need, retry }; }
    }
    return best;
  }
}
