// Bot stratégique à personnalité. Il ne voit que sa vue filtrée (brouillard compris), garde en mémoire
// ce qu'il a déjà aperçu (comme un humain) et joue avec les commandes ordinaires.
import { CONFIG, type BotProfile } from '../config';
import type { BuildingView, Command, WorldView } from '../messages';
import { Rng } from '../rng';
import { buildCheck, buildCost } from '../sim/build';
import { routeCost, routeIncome } from '../sim/trade';
import { NEUTRAL, type BuildableKind, type BuildingKind, type EntityId, type Personality, type PlayerId } from '../types';
import { T, fertilityAt, typeAt, type Terrain } from '../world/terrain';
import { territoryAt, territoryRadius } from '../sim/territory';
import { fieldNeighbors } from '../sim/fire';
import { roadCost } from '../sim/trade';
import type { Bot } from './bot';
import { WIND_DIRS } from '../sim/fire';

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
  /** Garnison supposée (château vu seulement de loin). */
  guess?: boolean;
}

const GARRISONED = new Set<BuildingKind>(['castle', 'village', 'camp', 'hamlet', 'mine', 'city']);

export class StrategicBot implements Bot {
  private rng: Rng;
  readonly profile: BotProfile;
  private placed = false;
  private memory = new Map<EntityId, Known>();
  /** Pertes récentes observées par joueur (pour l'opportuniste). */
  private weakness = new Map<PlayerId, number>();
  /** Dernier affrontement (s) avec chaque royaume : pas de pacte ni de commerce avec un ennemi récent. */
  private grudge = new Map<PlayerId, number>();
  private hostile(pid: PlayerId) { return this.tickSec - (this.grudge.get(this.kingdom(pid)) ?? -1e9) < 180; }
  private lastThink = 0;
  private scouted = 0;
  private lastScout = 0;
  private wallsBuilt = 0;
  private view!: WorldView;
  private tickSec = 0;
  /** Diagnostic : pourquoi le bot n'attaque pas de château (une entrée par réflexion). */
  readonly decisions: Record<string, number> = {};
  /** Diagnostic : rapport besoin / disponible quand la force manque. */
  readonly needRatios: number[] = [];
  private note(k: string) { this.decisions[k] = (this.decisions[k] ?? 0) + 1; }

  constructor(readonly id: PlayerId, private terrain: Terrain, seed: number, readonly personality: Personality, private quality = CONFIG.bots.quality) {
    this.rng = new Rng(seed);
    this.profile = CONFIG.bots.profiles[personality];
  }

  think(view: WorldView): Command[] {
    this.view = view;
    this.refreshCamps();
    if (!view.me.alive || view.phase === 'over') return [];
    this.remember(view);
    if (view.phase === 'placement') return this.placed ? [] : this.chooseCastle(view);
    const dt = (view.tick - this.lastThink) / CONFIG.tickRate;
    this.lastThink = view.tick;
    this.tickSec = view.tick / CONFIG.tickRate;
    for (const [k, v] of this.weakness) this.weakness.set(k, v * Math.exp(-dt / 60));
    // décisions approximatives : un bot moyen hésite parfois
    if (this.rng.next() > 0.6 + 0.4 * this.quality) { this.note('hesitation'); return []; }
    const cmds: Command[] = [];
    const castle = view.buildings.find((b) => b.id === view.me.castleId);
    if (!castle) return [];
    this.rebellion(cmds, dt);
    this.diplomacy(cmds, castle, dt);
    this.fireplay(cmds, castle);
    this.economy(cmds, castle);
    this.trade(cmds);
    this.huntCaravans(cmds, castle);
    this.military(cmds, castle);
    this.trackArmies(castle);
    this.roads(cmds);
    this.escort(cmds, castle);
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

  /** Routes simples : relie à sa garnison la plus proche un champ éloigné (charrettes plus rapides). */
  private lastRoad = -1e9;
  private roads(cmds: Command[]) {
    const v = this.view, B = CONFIG.bots;
    if (this.tickSec - this.lastRoad < B.tradeEvery) return;
    this.lastRoad = this.tickSec;
    const mine = v.buildings.filter((b) => b.owner === this.id);
    const myRoads = v.routes.filter((r) => r.kind === 'road' && (r.ownerA === this.id || r.ownerB === this.id));
    if (myRoads.length >= B.roadsMax) return;
    const depots = mine.filter((b) => b.kind === 'castle' || b.kind === 'village');
    let best: { f: BuildingView; d: BuildingView; s: number } | null = null;
    for (const f of mine) {
      if (f.kind !== 'field' || f.resource === 'fish' || f.resource === 'pasture' || f.growth < 0.5) continue;
      if (v.routes.some((r) => r.a === f.id || r.b === f.id)) continue;
      const d = depots.reduce<BuildingView | null>((m, g) => (!m || Math.hypot(g.x - f.x, g.y - f.y) < Math.hypot(m.x - f.x, m.y - f.y) ? g : m), null);
      if (!d) continue;
      const dist = Math.hypot(d.x - f.x, d.y - f.y);
      if (dist < B.roadFrom) continue;
      const s = dist * (f.resource === 'gold' ? 3 : 1) * (f.fertility ?? 1);
      if (!best || s > best.s) best = { f, d, s };
    }
    if (!best) return;
    const cost = roadCost(Math.hypot(best.d.x - best.f.x, best.d.y - best.f.y) * 1.2);
    if (v.me.gold < cost + 60) return;
    cmds.push({ t: 'route', from: best.f.id, to: best.d.id });
    this.note('route_simple');
  }

  /** Marchands : une petite troupe tient le milieu de leur plus longue route commerciale (escorte des caravanes). */
  private escortPoint: { x: number; y: number } | null = null;
  private lastEscort = -1e9;
  private escort(cmds: Command[], castle: BuildingView) {
    const v = this.view;
    if (!this.profile.farTrade || this.tickSec - this.lastEscort < 30) return;
    this.lastEscort = this.tickSec;
    const r = v.routes.filter((x) => x.kind === 'trade' && (x.ownerA === this.id || x.ownerB === this.id)).sort((a, b) => b.length - a.length)[0];
    if (!r || r.length < CONFIG.trade.nearLength) { this.escortPoint = null; return; }
    const mid = r.path[Math.floor(r.path.length / 2)];
    this.escortPoint = { x: mid.x, y: mid.y };
    const there = v.armies.some((a) => a.owner === this.id && Math.hypot(a.x - mid.x, a.y - mid.y) < CONFIG.escort.radius);
    const n = Math.min(30, Math.floor(castle.garrison - this.profile.reserveBase - 10));
    if (there || n < 15 || this.threat(castle) > 0) return;
    cmds.push({ t: 'send', from: castle.id, count: n, x: mid.x, y: mid.y });
    this.note('escorte');
  }

  private get minute() { return this.tickSec / 60; }

  // ---------------------------------------------------------------- camps

  /** Seigneur de chaque joueur et camp ami, recalculés une fois par décision (appelés des milliers de fois). */
  private lordOf = new Map<PlayerId, PlayerId>();
  private friends = new Set<PlayerId>();

  private refreshCamps() {
    const v = this.view;
    this.lordOf = new Map(v.players.map((p) => [p.id, p.overlord ?? p.id]));
    const myK = this.kingdom(this.id);
    const me = v.players.find((p) => p.id === this.id);
    const lord = v.players.find((p) => p.id === myK);
    this.friends = new Set();
    for (const p of v.players) {
      const k = this.kingdom(p.id);
      // même royaume, allié direct, ou pacte conclu par notre seigneur avec son royaume
      if (k === myK || me?.allies.includes(p.id) || lord?.allies.includes(k)) this.friends.add(p.id);
    }
  }

  private kingdom(pid: PlayerId): PlayerId {
    return this.lordOf.get(pid) ?? pid;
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
      if (b.kind === 'wall' || b.kind === 'market' || b.kind === 'tower' && this.friendly(b.owner)) continue;
      if (b.stale) {
        // château vu de loin : propriétaire et niveau à jour, garnison = dernière observation (ou supposée)
        const k = this.memory.get(b.id);
        if (k && k.kind === 'castle') { k.owner = b.owner; k.level = b.level; }
        else this.memory.set(b.id, { id: b.id, kind: b.kind, owner: b.owner, x: b.x, y: b.y, r: b.r, level: b.level, garrison: CONFIG.castle.garrisonCap[b.level] * CONFIG.bots.unseenCastleGuess, seen: view.tick, guess: true });
        continue;
      }
      this.memory.set(b.id, { id: b.id, kind: b.kind, owner: b.owner, x: b.x, y: b.y, r: b.r, level: b.level, garrison: b.garrison, seen: view.tick });
    }
    for (const e of view.events) {
      if (e.e === 'destroyed') {
        for (const [id, k] of this.memory) if (Math.abs(k.x - e.x) < 1 && Math.abs(k.y - e.y) < 1) this.memory.delete(id);
      } else if (e.e === 'conquered') {
        for (const k of this.memory.values()) {
          if (k.owner === e.loser) k.owner = e.by;
          if (k.kind === 'castle' && Math.abs(k.x - e.x) < 1 && Math.abs(k.y - e.y) < 1) { k.kind = 'village'; k.garrison = e.soldiers; k.level = 0; }
        }
        this.weakness.set(e.by, (this.weakness.get(e.by) ?? 0) + 20);
      } else if (e.e === 'combat') {
        if (this.friendly(e.a.owner) && !this.friendly(e.b.owner)) this.grudge.set(this.kingdom(e.b.owner), this.tickSec);
        if (this.friendly(e.b.owner) && !this.friendly(e.a.owner)) this.grudge.set(this.kingdom(e.a.owner), this.tickSec);
        const lost = (s: { owner: PlayerId; count: number }, other: number) => Math.min(s.count, other);
        this.weakness.set(e.a.owner, (this.weakness.get(e.a.owner) ?? 0) + lost(e.a, e.b.count));
        this.weakness.set(e.b.owner, (this.weakness.get(e.b.owner) ?? 0) + lost(e.b, e.a.count));
      } else if (e.e === 'caravanLooted' && this.friendly(e.owner)) {
        this.grudge.set(this.kingdom(e.by), this.tickSec);
      } else if (e.e === 'neutralTaken' || e.e === 'captured') {
        for (const k of this.memory.values()) if (Math.abs(k.x - e.x) < 1 && Math.abs(k.y - e.y) < 1) k.owner = e.by;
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
      if (!this.friendly(b.owner) || b.kind === 'wall') continue;
      out.push({ x: b.x, y: b.y, r: b.kind === 'castle' ? CONFIG.castle.vision[b.level] : CONFIG.buildings[b.kind].vision });
    }
    for (const a of view.armies) if (this.friendly(a.owner)) out.push({ x: a.x, y: a.y, r: CONFIG.army.vision });
    return out;
  }

  /** Garnison estimée d'un bâtiment ennemi connu (croissance depuis la dernière observation, erreur selon la qualité). */
  private estimate(k: Known): number {
    const elapsed = (this.view.tick - k.seen) / CONFIG.tickRate;
    let rate = 0, cap = k.garrison;
    if (k.owner !== NEUTRAL) {
      if (k.kind === 'castle') { rate = CONFIG.castle.production[k.level]; cap = CONFIG.castle.garrisonCap[k.level]; }
      else if (k.kind === 'village') { rate = CONFIG.village.production; cap = CONFIG.village.garrisonCap; }
      else if (k.kind === 'city') { rate = CONFIG.neutrals.city.production; cap = CONFIG.neutrals.city.garrisonCap; }
    }
    // sous le brouillard, on suppose une croissance limitée : l'adversaire aussi dépense ses troupes
    const grown = Math.min(Math.max(cap, k.garrison), k.garrison + rate * Math.min(elapsed, CONFIG.bots.fogGrowthSeconds));
    const noise = 1 + (this.rng.next() - 0.5) * 0.6 * (1 - this.quality);
    return grown * noise;
  }

  private defenseOf(k: Known): number {
    let d = 1;
    if (k.owner === NEUTRAL) d = CONFIG.neutrals.defense;
    else if (k.kind === 'castle') d = CONFIG.castle.defense[k.level];
    else if (k.kind === 'village') d = CONFIG.village.defense;
    else if (k.kind === 'hamlet' || k.kind === 'mine' || k.kind === 'city') d = CONFIG.neutrals[k.kind].defense;
    if (typeAt(this.terrain, k.x, k.y) === T.mountain) d *= CONFIG.defense.mountain;
    return Math.min(d, CONFIG.defense.cap);
  }

  // ---------------------------------------------------------------- placement

  private chooseCastle(view: WorldView): Command[] {
    const size = this.terrain.size;
    const castles = view.buildings.filter((b) => b.kind === 'castle' && b.owner !== this.id);
    let best: { x: number; y: number; s: number } | null = null;
    for (let i = 0; i < 400; i++) {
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
      if (this.profile.wantsCenter) s -= center * 500;
      if (this.personality === 'tortue') s += nearest * 0.3 + (typeAt(this.terrain, x, y) === T.mountain ? 80 : 0);
      if (this.personality === 'rusher') s -= Math.abs(nearest - 700) * 0.4;
      if (this.personality === 'avide') s += nearest * 0.2;
      s += this.rng.next() * 250 * (1.2 - this.quality);
      if (!best || s > best.s) best = { x, y, s };
    }
    if (!best) return [];
    this.placed = true;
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
    // les attaquants gardent de l'or pour l'entretien
    const reserve = this.personality === 'rusher' && m < p.attackFrom + 3 ? 30 : 10;

    const tryBuild = (kind: BuildableKind, near?: { x: number; y: number }) => {
      const spot = this.findSpot(kind, castle, near);
      if (!spot) return false;
      const cost = kind === 'field' ? v.me.fieldCost : kind === 'tower' ? v.me.towerCost : buildCost(kind, spot.x, spot.y, spot.x2, spot.y2);
      if (gold < cost + reserve) return false;
      gold -= cost;
      cmds.push({ t: 'build', kind, ...spot });
      return true;
    };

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
    if (count('village') < Math.min(p.villages, Math.floor(m / 2.5)) && m > 2) tryBuild('village');
    if (p.walls && this.wallsBuilt < 4 && m > 3 && count('tower') >= 2) {
      if (tryBuild('wall', this.nearestEnemyCastle(castle) ?? undefined)) this.wallsBuilt++;
    }
    // or qui dort : plus de villages (soldiers) et de champs
    if (gold > 450 && count('village') < p.villages + Math.floor(gold / 500)) tryBuild('village');
    if (gold > 450 && count('field') < p.fieldsLate + 4) tryBuild('field');
    if (gold > 900 && count('tower') < p.towers + 3) tryBuild('tower', this.nearestEnemyCastle(castle) ?? undefined);
  }

  private findSpot(kind: BuildableKind, castle: BuildingView, toward?: { x: number; y: number }): { x: number; y: number; x2?: number; y2?: number } | null {
    const v = this.view;
    const zones = v.buildings.filter((b) => b.owner === this.id && territoryRadius(b) > 0);
    const ctx = { terrain: this.terrain, buildings: v.buildings, territory: v.territory, resources: v.resources };
    const myFields = v.buildings.filter((b) => b.owner === this.id && b.kind === 'field');
    const depots = v.buildings.filter((b) => b.owner === this.id && (b.kind === 'castle' || b.kind === 'village'));
    const size = this.terrain.size;
    const dir = toward ? Math.atan2(toward.y - castle.y, toward.x - castle.x) : null;
    let best: { x: number; y: number; x2?: number; y2?: number; s: number } | null = null;
    const tries = Math.round(25 + 35 * this.quality);
    for (let i = 0; i < tries; i++) {
      const z = kind === 'village' || kind === 'field' || kind === 'market' ? zones[Math.floor(this.rng.next() * zones.length)] : castle;
      const reach = territoryRadius(z) * 0.85;
      const a = dir !== null && kind !== 'field' && kind !== 'village' ? dir + (this.rng.next() - 0.5) * 1.6 : this.rng.next() * Math.PI * 2;
      const d = kind === 'wall' ? 140 + this.rng.next() * 60 : (kind === 'village' ? 0.75 : 0.25) * reach + this.rng.next() * reach * (kind === 'village' ? 0.25 : 0.75);
      const x = z.x + Math.cos(a) * d, y = z.y + Math.sin(a) * d;
      let x2: number | undefined, y2: number | undefined;
      if (kind === 'wall') {
        const half = 55 + this.rng.next() * 30;
        x2 = x + Math.cos(a + Math.PI / 2) * half; y2 = y + Math.sin(a + Math.PI / 2) * half;
        const x1 = x - Math.cos(a + Math.PI / 2) * half, y1 = y - Math.sin(a + Math.PI / 2) * half;
        if (buildCheck(ctx, this.id, 'wall', x1, y1, x2, y2)) continue;
        best = { x: Math.round(x1), y: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), s: 0 };
        break;
      }
      if (buildCheck(ctx, this.id, kind, x, y)) continue;
      let s = 0;
      if (kind === 'field') {
        // sol fertile, près d'une garnison (charrettes), pas entassé (le feu passe d'un champ à l'autre)
        s = fertilityAt(this.terrain, x, y) * 300;
        const depot = depots.reduce((m, g) => Math.min(m, Math.hypot(g.x - x, g.y - y)), 1e9);
        s -= depot * 0.25;
        const nb = fieldNeighbors(myFields, x, y);
        if (nb > CONFIG.bots.fieldCluster) s -= (nb - CONFIG.bots.fieldCluster) * 120;
        // loin des voisins : un champ est pillé par la première armée ennemie qui le touche
        for (const k of this.memory.values()) {
          if (this.friendly(k.owner) || k.owner === NEUTRAL && k.kind !== 'camp') continue;
          const dd = Math.hypot(k.x - x, k.y - y);
          if (dd < 550) s -= (550 - dd) * (k.kind === 'castle' || k.kind === 'camp' ? 1.5 : 0.6);
        }
      }
      else if (kind === 'village') {
        s = Math.hypot(x - castle.x, y - castle.y);
        if (this.profile.wantsCenter) s -= Math.hypot(x - size / 2, y - size / 2) * 0.8;
        s -= v.buildings.filter((b) => b.owner === this.id && b.kind === 'village' && Math.hypot(b.x - x, b.y - y) < 300).length * 300;
      } else if (kind === 'tower') s = -Math.abs(Math.hypot(x - castle.x, y - castle.y) - 180);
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
      if (d < 300 || (d < 700 && approaching && !a.holding)) n += a.count;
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

  private military(cmds: Command[], castle: BuildingView) {
    const v = this.view;
    const p = this.profile;
    const m = this.minute;
    const threat = this.threat(castle);
    const myArmies = v.armies.filter((a) => a.owner === this.id);
    const garrisons = v.buildings.filter((b) => b.owner === this.id && b.garrison > 0 && (b.kind === 'castle' || b.kind === 'village' || b.kind === 'hamlet' || b.kind === 'mine' || b.kind === 'city'));

    // armée de rassemblement : elle attend près du château (au-delà du plafond de garnison)
    const rally = myArmies.filter((a) => a.holding && a.sieging === null && Math.hypot(a.x - castle.x, a.y - castle.y) < 320)
      .sort((a, b) => b.count - a.count)[0] ?? null;

    // armées désœuvrées : nouveau raid (pillard), fusion avec le rassemblement, ou retour à la garnison la plus proche
    const keep = this.keepPoints();
    for (const a of myArmies) {
      if (!a.holding || a.sieging !== null || a === rally || a.merc) continue;
      // troupes au point de ralliement d'une campagne (la nôtre ou celle du seigneur) : elles attendent
      if (keep.some((k) => Math.hypot(a.x - k.x, a.y - k.y) < CONFIG.bots.gatherRadius)) continue;
      const nearHome = garrisons.some((g) => Math.hypot(g.x - a.x, g.y - a.y) < g.r + a.r + 30);
      if (nearHome) continue;
      // embuscade sur une route commerciale : elle reste en place
      if (this.hunters.has(a.id)) continue;
      if (rally && Math.hypot(a.x - castle.x, a.y - castle.y) < 320) {
        cmds.push({ t: 'move', army: a.id, x: rally.x, y: rally.y, target: { t: 'army', id: rally.id } });
        continue;
      }
      if (p.raidSize > 0 && a.count >= 4 && threat === 0) {
        const f = this.raidTarget(a);
        if (f) { cmds.push({ t: 'move', army: a.id, x: f.x, y: f.y, target: { t: 'building', id: f.id } }); continue; }
      }
      cmds.push({ t: 'recall', army: a.id });
    }

    // défense : seulement contre une menace sérieuse au regard de la défense du château ; les armées
    // en campagne ne font demi-tour que si le château risque vraiment de tomber et qu'elles sont proches
    const B = CONFIG.bots;
    // les troupes encore aux abords du château le défendent aussi (une armée qui vient de partir n'est pas un trou)
    const nearby = myArmies.filter((a) => Math.hypot(a.x - castle.x, a.y - castle.y) < 300).reduce((s, a) => s + a.count, 0);
    const castleDef = (castle.garrison + nearby) * CONFIG.castle.defense[castle.level];
    if (threat > castleDef * B.threatShare) {
      const danger = threat > castleDef * B.recallShare;
      for (const a of myArmies) {
        if (a.sieging !== null || a.count <= 5 || a.merc) continue;
        const d = Math.hypot(a.x - castle.x, a.y - castle.y);
        const back = a === rally ? d < 900 : !a.holding && danger && d < B.recallDistance;
        if (!back) continue;
        if (!a.holding) this.note('armee_rappelee_defense');
        cmds.push({ t: 'move', army: a.id, x: castle.x, y: castle.y, target: { t: 'building', id: castle.id } });
      }
      if (danger) { this.note('menace'); return; }
    }

    // les villages renvoient leur surplus vers le château (ou le rassemblement)
    for (const g of garrisons) {
      if (g.kind === 'castle' || g.garrison < 25 || this.rng.next() > 0.3) continue;
      const n = Math.floor(g.garrison - 10);
      if (rally) cmds.push({ t: 'send', from: g.id, count: n, x: rally.x, y: rally.y, target: { t: 'army', id: rally.id } });
      else cmds.push({ t: 'send', from: g.id, count: n, x: castle.x, y: castle.y, target: { t: 'building', id: castle.id } });
    }

    const homeReserve = Math.min(p.reserveMax, p.reserveBase + p.reservePerMin * m);
    const rallyCount = rally?.count ?? 0;
    let available = Math.floor(castle.garrison - homeReserve) + rallyCount;

    // éclaireurs : au début autour de soi, puis régulièrement vers les zones les moins connues
    const early = this.scouted < (p.raidSize > 0 ? 3 : 1);
    if (castle.garrison >= 8 && ((early && m > 0.6 + this.scouted * 2) || (!early && m > 6 && this.tickSec - this.lastScout > 75))) {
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
      cmds.push({ t: 'send', from: castle.id, count: 4, x: Math.round(best.x), y: Math.round(best.y) });
      this.scouted++;
      this.lastScout = this.tickSec;
      available -= 4;
    }

    // forces mobilisables pour une campagne : château (moins la réserve), armées stationnées, surplus des villages
    this.sources = [];
    const castleN = Math.floor(castle.garrison - homeReserve) - (cmds.some((c) => c.t === 'send' && c.from === castle.id) ? 4 : 0);
    if (castleN > 3) this.sources.push({ x: castle.x, y: castle.y, n: castleN, from: castle.id });
    for (const a of myArmies) {
      if (!a.holding || a.sieging !== null || a.count < B.minContingent || a.merc) continue;
      if (keep.some((k) => Math.hypot(a.x - k.x, a.y - k.y) < B.gatherRadius)) continue;
      if (this.hunters.has(a.id)) continue;
      this.sources.push({ x: a.x, y: a.y, n: a.count, army: a.id });
    }
    for (const g of garrisons) if (g.kind !== 'castle' && g.garrison - 15 >= B.minContingent) this.sources.push({ x: g.x, y: g.y, n: Math.floor(g.garrison - 15), from: g.id });
    const force = this.sources.reduce((s, x) => s + x.n, 0);

    // coordination : un vassal rejoint la cible marquée par son seigneur
    if (this.joinLord(cmds, force)) return;

    // le seigneur vient en aide au vassal attaqué
    this.helpVassal(cmds);

    // campagne en cours : rassemblement près de la cible, puis assaut en un bloc
    if (this.runCampaign(cmds)) { this.hireMercs(cmds); return; }

    // attaque d'un château : on choisit une cible et on fixe un point de ralliement
    if (m < p.attackFrom) this.note('trop_tot');
    else if (force <= 5) this.note('pas_de_troupes');
    if (m >= p.attackFrom && force > 5) {
      const target = this.castleTarget(castle, force);
      if (target) {
        this.note('attaque');
        const d = Math.hypot(castle.x - target.x, castle.y - target.y) || 1;
        const off = Math.min(B.gatherDistance, d * 0.6);
        const rx = Math.round(target.x + ((castle.x - target.x) / d) * off), ry = Math.round(target.y + ((castle.y - target.y) / d) * off);
        this.campaign = { id: target.id, kind: target.kind, x: target.x, y: target.y, rx, ry, need: this.lastNeed, since: this.tickSec };
        // levée du ban : le seigneur marque sa cible et le point de ralliement pour ses vassaux
        if (!v.me.overlord && v.players.some((o) => o.alive && o.overlord === this.id)) cmds.push({ t: 'mark', id: target.id, rx, ry, go: false });
        this.send(cmds, Math.min(force, this.lastNeed * 1.25), rx, ry);
        return;
      }
    }
    this.hireMercs(cmds);

    available -= rallyCount; // raids et sites neutres partent du château
    // raids sur les champs isolés
    if (p.raidSize > 0 && available >= p.raidSize && myArmies.length < 3) {
      const f = this.raidTarget(castle);
      if (f) {
        cmds.push({ t: 'send', from: castle.id, count: p.raidSize, x: f.x, y: f.y, target: { t: 'building', id: f.id } });
        available -= p.raidSize;
      }
    }

    // sites neutres
    if (m >= p.neutralsFrom && available + rallyCount > 8) {
      const t = this.neutralTarget(castle, available + rallyCount);
      if (t) {
        const ref = { t: 'building' as const, id: t.k.id };
        if (rally && rallyCount >= t.need) cmds.push({ t: 'move', army: rally.id, x: t.k.x, y: t.k.y, target: ref });
        else if (available >= t.need) cmds.push({ t: 'send', from: castle.id, count: t.need, x: t.k.x, y: t.k.y, target: ref });
      }
    }

    // garnison pleine : le surplus sort se rassembler devant le château (la production continue)
    const cap = CONFIG.castle.garrisonCap[castle.level];
    if (castle.garrison >= cap - 3 && m >= Math.min(p.attackFrom, p.neutralsFrom) - 1 && threat === 0) {
      const n = Math.floor(castle.garrison - homeReserve - 5);
      if (cmds.some((c) => c.t === 'send' && c.from === castle.id)) return;
      if (n > 5) {
        if (rally) cmds.push({ t: 'send', from: castle.id, count: n, x: rally.x, y: rally.y, target: { t: 'army', id: rally.id } });
        else {
          const toward = this.nearestEnemyCastle(castle) ?? { x: this.terrain.size / 2, y: this.terrain.size / 2 };
          const a = Math.atan2(toward.y - castle.y, toward.x - castle.x);
          cmds.push({ t: 'send', from: castle.id, count: n, x: Math.round(castle.x + Math.cos(a) * 150), y: Math.round(castle.y + Math.sin(a) * 150) });
        }
      }
    }

  }


  /** Sources de troupes pour une campagne (recalculées à chaque réflexion). */
  private sources: { x: number; y: number; n: number; from?: EntityId; army?: EntityId }[] = [];
  /** Force jugée nécessaire pour la dernière cible retenue. */
  private lastNeed = 0;

  /** Distance maximale d'où l'on fait venir des troupes (au-delà, elles meurent en route). */
  private reach() { return CONFIG.bots.attackRange + this.minute * CONFIG.bots.attackRangePerMinute; }

  /** Soldats mobilisables à portée d'un point. */
  private forceNear(x: number, y: number) {
    const reach = this.reach();
    return this.sources.reduce((s, src) => s + (Math.hypot(src.x - x, src.y - y) <= reach ? src.n : 0), 0);
  }

  /** Envoie environ `n` soldats vers (x, y), en puisant d'abord dans les sources les plus proches. */
  private send(cmds: Command[], n: number, x: number, y: number, target?: { t: 'building'; id: EntityId }) {
    let left = Math.floor(n);
    const reach = this.reach();
    const srcs = this.sources.filter((s) => Math.hypot(s.x - x, s.y - y) <= reach).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    for (const s of srcs) {
      if (left <= 3) break;
      if (s.army !== undefined) { cmds.push({ t: 'move', army: s.army, x, y, target }); left -= s.n; }
      else if (s.from !== undefined) {
        const k = Math.min(s.n, left);
        if (k > 3) { cmds.push({ t: 'send', from: s.from, count: k, x, y, target }); left -= k; }
      }
      s.n = 0;
    }
    this.sources = this.sources.filter((s) => s.n > 0);
  }

  /** Campagne en cours : cible, point de ralliement, force jugée nécessaire, début (s). */
  private campaign: { id: EntityId; kind: BuildingKind; x: number; y: number; rx: number; ry: number; need: number; since: number } | null = null;

  /** Marque valable du seigneur (cible toujours ennemie). */
  private lordMark() {
    const v = this.view;
    if (!v.me.overlord) return null;
    const mark = v.players.find((o) => o.id === v.me.overlord)?.mark;
    if (!mark) return null;
    const owner = this.memory.get(mark.id)?.owner ?? v.buildings.find((b) => b.id === mark.id)?.owner;
    if (!owner || this.friendly(owner) || owner === NEUTRAL) return null;
    return mark;
  }

  /** Points où nos troupes doivent attendre (ralliement de notre campagne ou de celle du seigneur). */
  private keepPoints(): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    if (this.campaign) out.push({ x: this.campaign.rx, y: this.campaign.ry });
    const m = this.lordMark();
    if (m && !m.go) out.push({ x: m.rx, y: m.ry });
    return out;
  }

  /** Nos armées (et celles du royaume) au point de ralliement, et nos renforts en route. */
  private atRally(rx: number, ry: number) {
    const R = CONFIG.bots.gatherRadius;
    let mine = 0, allies = 0, enroute = 0;
    const here: EntityId[] = [];
    for (const a of this.view.armies) {
      if (a.merc || a.sieging !== null) continue;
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
    if (!k || k.kind !== c.kind || this.friendly(k.owner) || k.owner === NEUTRAL) { this.campaign = null; this.note('campagne_annulee'); return false; }
    const r = this.atRally(c.rx, c.ry);
    const total = r.mine + r.allies;
    // la force nécessaire est réévaluée (la cible a pu être vue entre-temps)
    const need = Math.max(c.need * 0.8, this.estimate(k) * this.defenseOf(k) * p.attackRatio + 5);
    const waited = this.tickSec - c.since;
    if (r.mine > 0 && (total >= need * (1 - p.risk) || (waited > B.gatherWait && total >= need * 0.7))) {
      const ref = { t: 'building' as const, id: c.id };
      for (const id of r.here) cmds.push({ t: 'move', army: id, x: c.x, y: c.y, target: ref });
      if (!this.view.me.overlord && this.view.players.some((o) => o.alive && o.overlord === this.id)) cmds.push({ t: 'mark', id: c.id, rx: c.rx, ry: c.ry, go: true });
      this.campaign = null;
      this.note('assaut');
      return true;
    }
    if (waited > B.gatherAbort) { this.campaign = null; this.note('campagne_abandonnee'); return false; }
    const have = r.mine + r.allies + r.enroute;
    if (have < need * 1.25) this.send(cmds, need * 1.25 - have, c.rx, c.ry);
    this.note('rassemblement');
    return true;
  }

  /** Vassal : levée du ban, il rejoint le ralliement de son seigneur puis part à l'assaut avec lui. */
  private joinLord(cmds: Command[], available: number): boolean {
    const mark = this.lordMark();
    if (!mark) return false;
    const r = this.atRally(mark.rx, mark.ry);
    if (mark.go) {
      if (r.here.length === 0) return false;
      for (const id of r.here) cmds.push({ t: 'move', army: id, x: mark.x, y: mark.y, target: { t: 'building', id: mark.id } });
      this.note('ban_assaut');
      return true;
    }
    if (r.mine + r.enroute > 0) return true; // déjà au ralliement ou en route
    available = this.forceNear(mark.rx, mark.ry);
    if (available < CONFIG.bots.joinLordMin) return false;
    this.note('rejoint_seigneur');
    this.send(cmds, available * this.profile.attackShare, mark.rx, mark.ry);
    return true;
  }

  /** Le seigneur envoie des renforts au vassal dont le château est assiégé. */
  private lastHelp = -1e9;
  private helpVassal(cmds: Command[]) {
    if (this.campaign || this.tickSec - this.lastHelp < 30) return;
    const e = this.view.events.find((x) => x.e === 'vassalAttacked' && x.lord === this.id);
    if (!e || e.e !== 'vassalAttacked') return;
    const n = this.forceNear(e.x, e.y);
    if (n < 30) return;
    this.lastHelp = this.tickSec;
    this.note('aide_vassal');
    this.send(cmds, n * 0.6, e.x, e.y);
  }

  // ------------------------------------------------------------ mercenaires

  private hireMercs(cmds: Command[]) {
    const v = this.view, c = CONFIG.mercs, B = CONFIG.bots;
    // seuls les seigneurs libres paient des mercenaires (un vassal garde son or pour le tribut et sa défense)
    if (v.mercsIn !== 0 || v.me.overlord || this.tickSec - this.lastMercs < B.mercsEvery) return;
    const afford = Math.min(c.maxSoldiers, Math.floor((v.me.gold - B.mercsReserve) / c.costPerSoldier));
    if (afford < c.minSoldiers) return;
    const castle = v.buildings.find((b) => b.id === v.me.castleId);
    if (!castle) return;
    // casser une défense trop solide : appoint à la campagne en cours
    if (this.campaign) {
      const k = this.memory.get(this.campaign.id);
      const r = this.atRally(this.campaign.rx, this.campaign.ry);
      const missing = this.campaign.need - r.mine - r.allies - r.enroute;
      if (k && !k.guess && missing > c.minSoldiers && afford >= missing * B.mercsMargin && this.tickSec - (k.seen / CONFIG.tickRate) < B.mercsFresh) {
        this.lastMercs = this.tickSec;
        this.note('mercenaires_appoint');
        cmds.push({ t: 'mercs', target: k.id, gold: Math.min(afford, Math.ceil(missing)) * c.costPerSoldier });
      }
      return;
    }
    // frapper un royaume éloigné (hors de portée de nos troupes) qu'on peut emporter avec ce qu'on paie
    let best: Known | null = null, bn = Infinity;
    for (const k of this.memory.values()) {
      if (k.kind !== 'castle' || this.friendly(k.owner) || k.owner === NEUTRAL) continue;
      // seulement une cible observée de près récemment (pas de garnison supposée)
      if (k.guess || this.tickSec - k.seen / CONFIG.tickRate > B.mercsFresh) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      // la cible produit pendant le rassemblement et la marche depuis le bord de la carte
      const edge = Math.min(k.x, k.y, this.terrain.size - k.x, this.terrain.size - k.y);
      const eta = c.muster + edge / (CONFIG.speed.base * 0.7);
      const need = (this.estimate(k) + CONFIG.castle.production[k.level] * eta) * this.defenseOf(k) * 1.3 + 10;
      if (d <= this.reach() && need <= this.forceNear(k.x, k.y)) continue; // nos troupes suffisent
      if (need * B.mercsMargin > afford || need >= bn) continue;
      best = k; bn = need;
    }
    if (!best) return;
    this.lastMercs = this.tickSec;
    this.note('mercenaires');
    cmds.push({ t: 'mercs', target: best.id, gold: Math.min(afford, Math.ceil(bn * B.mercsMargin)) * c.costPerSoldier });
  }

  // ------------------------------------------------------------ diplomatie

  private diplomacy(cmds: Command[], castle: BuildingView, dt: number) {
    const v = this.view, B = CONFIG.bots;
    // un seigneur accepte toujours une allégeance (tribut, soldats, territoire)
    for (const o of v.players) if (o.alive && o.fealtyTo === this.id) { cmds.push({ t: 'acceptFealty', from: o.id }); this.note('allegeance_acceptee'); }
    if (v.me.overlord) return;
    const leader = v.dominant.lord;
    const sizes = new Map<PlayerId, number>();
    for (const o of v.players) if (o.alive) sizes.set(this.kingdom(o.id), (sizes.get(this.kingdom(o.id)) ?? 0) + 1);
    const mine = sizes.get(this.id) ?? 1;
    const power = new Map<PlayerId, number>();
    for (const o of v.players) if (o.alive) power.set(this.kingdom(o.id), (power.get(this.kingdom(o.id)) ?? 0) + o.power);
    const myPower = Math.max(1, power.get(this.kingdom(this.id)) ?? 1);
    this.pacts(cmds, castle, power);
    if (this.minute < B.fealtyFrom) return;
    if (v.players.find((o) => o.id === this.id)?.fealtyTo) return;
    // 1) menacé par une armée bien plus forte que toute notre force : on se soumet à son seigneur
    const def = (v.buildings.filter((b) => b.owner === this.id).reduce((s, b) => s + b.garrison, 0) + v.armies.filter((a) => a.owner === this.id).reduce((s, a) => s + a.count, 0)) * CONFIG.castle.defense[castle.level];
    let worst: { owner: PlayerId; n: number } | null = null;
    const byKingdom = new Map<PlayerId, number>();
    for (const a of v.armies) {
      if (this.friendly(a.owner) || Math.hypot(a.x - castle.x, a.y - castle.y) > 700) continue;
      const k = this.kingdom(a.owner);
      byKingdom.set(k, (byKingdom.get(k) ?? 0) + a.count);
    }
    for (const [k, n] of byKingdom) if (!worst || n > worst.n) worst = { owner: k, n };
    // le royaume dominant ne reçoit plus d'allégeance (règle du jeu)
    if (worst && worst.owner !== leader && worst.n > def * B.fealtyThreat && (sizes.get(worst.owner) ?? 1) >= mine && this.rng.next() < this.profile.fealty * (dt / 60) * 4) {
      cmds.push({ t: 'fealty', to: worst.owner });
      this.note('allegeance_menace');
      return;
    }
    // 2) un voisin bien plus puissant (puissance estimée, pas seulement le nombre de membres) : on prête
    //    allégeance au plus fort à proximité, pondéré par la distance (selon le tempérament)
    let big: PlayerId | null = null, bs = 0;
    for (const k of this.memory.values()) {
      if (k.kind !== 'castle' || this.friendly(k.owner) || k.owner === NEUTRAL) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (d > B.fealtyNeighbor) continue;
      const kk = this.kingdom(k.owner), pw = power.get(kk) ?? 0;
      if (kk === leader) continue;
      if ((sizes.get(kk) ?? 1) < mine || pw < myPower * B.fealtyDwarf) continue;
      const score = pw / Math.max(300, d);
      if (score > bs) { big = kk; bs = score; }
    }
    if (big && this.rng.next() < this.profile.fealty * (dt / 60)) {
      cmds.push({ t: 'fealty', to: big });
      this.note('allegeance_voisin');
    }
  }

  /** Pactes : les diplomates et marchands en proposent à leurs voisins ; les tempéraments pacifiques acceptent. */
  private pacts(cmds: Command[], castle: BuildingView, power: Map<PlayerId, number>) {
    const v = this.view, B = CONFIG.bots, max = CONFIG.pacts.maxMembers, mode = this.profile.pacts;
    if (mode === 'never') return;
    const size = (pid: PlayerId) => 1 + (v.players.find((o) => o.id === pid)?.allies.length ?? 0);
    for (const o of v.players) {
      if (!o.alive || o.pactTo !== this.id || this.hostile(o.id) || size(this.id) + size(o.id) > max) continue;
      cmds.push({ t: 'acceptPact', from: o.id });
      this.note('pacte_accepte');
      return;
    }
    if (mode !== 'seek' || size(this.id) >= max || this.tickSec - this.lastPact < B.pactEvery) return;
    if (v.players.find((o) => o.id === this.id)?.pactTo) return;
    let best: PlayerId | null = null, bs = 0;
    for (const k of this.memory.values()) {
      if (k.kind !== 'castle' || k.owner === NEUTRAL || this.friendly(k.owner) || this.kingdom(k.owner) !== k.owner) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (d > B.pactRange || this.hostile(k.owner) || k.owner === v.dominant.lord || size(this.id) + size(k.owner) > max) continue;
      const score = (power.get(k.owner) ?? 0) / Math.max(300, d);
      if (score > bs) { best = k.owner; bs = score; }
    }
    if (!best) return;
    this.lastPact = this.tickSec;
    cmds.push({ t: 'pact', to: best });
    this.note('pacte_propose');
  }

  // ------------------------------------------------------------ commerce

  private lastTrade = -1e9;
  private lastHunt = -1e9;
  /** Embuscade sur une route : point tenu et fin de l'embuscade (s). */
  private hunt: { x: number; y: number; until: number } | null = null;
  private get hunters(): { has: (id: EntityId) => boolean } {
    const h = this.hunt, e = this.escortPoint, armies = this.view.armies;
    return {
      has: (id) => armies.some((a) => a.id === id && ((!!h && Math.hypot(a.x - h.x, a.y - h.y) < 80) || (!!e && Math.hypot(a.x - e.x, a.y - e.y) < CONFIG.escort.radius))),
    };
  }

  private trade(cmds: Command[]) {
    const v = this.view, T = CONFIG.trade, B = CONFIG.bots, p = this.profile;
    // propositions reçues : le commerce rapporte aux deux, on accepte sauf d'un ennemi récent
    for (const o of v.players) {
      if (!o.alive || o.routeOffer?.to !== this.id) continue;
      if (p.routes > 0 && !this.hostile(o.id)) { cmds.push({ t: 'acceptRoute', from: o.id }); this.note('route_acceptee'); }
    }
    if (p.routes <= 0 || this.tickSec - this.lastTrade < B.tradeEvery) return;
    this.lastTrade = this.tickSec;
    const mineRoutes = v.routes.filter((r) => r.ownerA === this.id || r.ownerB === this.id).length;
    if (mineRoutes >= p.routes || v.players.find((o) => o.id === this.id)?.routeOffer) return;
    const used = (id: EntityId) => v.routes.filter((r) => r.a === id || r.b === id).length;
    const from = v.buildings.find((b) => b.owner === this.id && b.kind === 'market' && used(b.id) < T.maxPerMarket);
    if (!from) return;
    let best: BuildingView | null = null, bs = -Infinity;
    for (const m of v.buildings) {
      if (m.kind !== 'market' || m.id === from.id || used(m.id) >= T.maxPerMarket) continue;
      if (v.routes.some((r) => (r.a === from.id && r.b === m.id) || (r.a === m.id && r.b === from.id))) continue;
      const est = Math.hypot(m.x - from.x, m.y - from.y) * 1.25;
      if (est > T.maxLength * 0.95 || this.hostile(m.owner)) continue;
      const cost = routeCost(est);
      if (v.me.gold < cost + 40) continue;
      // revenu pour nous rapporté au prix ; le marchand vise loin, les autres restent près de chez eux
      let s = routeIncome(est) / cost;
      if (p.farTrade) s *= 1 + est / 1000;
      else s /= 1 + Math.max(0, est - T.nearLength) / 400;
      if (m.owner !== this.id) s *= 1.3; // une route avec un autre joueur rapporte aux deux bouts
      if (s > bs) { bs = s; best = m; }
    }
    if (!best) return;
    cmds.push({ t: 'route', from: from.id, to: best.id });
    this.note(best.owner === this.id || this.friendly(best.owner) ? 'route' : 'route_proposee');
  }

  /** Pillards : embuscade d'une petite troupe sur une route ennemie proche (pille caravanes et charrettes, coupe la route). */
  private huntCaravans(cmds: Command[], castle: BuildingView) {
    const v = this.view, T = CONFIG.trade, B = CONFIG.bots;
    if (this.hunt && this.tickSec > this.hunt.until) this.hunt = null;
    if (!this.profile.caravanHunter || this.hunt || this.tickSec - this.lastHunt < 60 || this.threat(castle) > 0) return;
    let best: { x: number; y: number } | null = null, bd: number = B.caravanHuntRange;
    for (const r of v.routes) {
      if (this.friendly(r.ownerA) || this.friendly(r.ownerB)) continue;
      for (let i = 1; i < r.path.length; i++) {
        const u = r.path[i - 1], w = r.path[i], n = Math.max(1, Math.ceil(Math.hypot(w.x - u.x, w.y - u.y) / 100));
        for (let k = 0; k <= n; k++) {
          const x = u.x + ((w.x - u.x) * k) / n, y = u.y + ((w.y - u.y) * k) / n, d = Math.hypot(x - castle.x, y - castle.y);
          if (d < bd) { bd = d; best = { x, y }; }
        }
      }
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
    const n = Math.min(25, Math.floor(castle.garrison - this.profile.reserveBase - 5));
    if (n < Math.max(T.cutMin, T.lootMin) + 3) return;
    this.lastHunt = this.tickSec;
    this.hunt = { x: Math.round(best.x), y: Math.round(best.y), until: this.tickSec + 120 };
    cmds.push({ t: 'send', from: castle.id, count: n, x: this.hunt.x, y: this.hunt.y });
    this.note('embuscade_caravanes');
  }

  // ------------------------------------------------------------ feu

  private lastArson = -1e9;
  private lastMercs = -1e9;
  private lastPact = -1e9;
  private lastPrep = -1e9;
  private lastDouse = -1e9;

  private fireplay(cmds: Command[], castle: BuildingView) {
    const v = this.view, B = CONFIG.bots, fc = CONFIG.fire.cell, n = Math.ceil(this.terrain.size / fc);
    const center = (k: number) => ({ x: ((k % n) + 0.5) * fc, y: (Math.floor(k / n) + 0.5) * fc });
    // éteindre un feu qui menace nos bâtiments
    if (this.tickSec - this.lastDouse > 15 && castle.garrison > 20) {
      const mineB = v.buildings.filter((b) => b.owner === this.id && b.kind !== 'wall');
      for (const k of v.fire.burning) {
        const p = center(k);
        if (!mineB.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < 220)) continue;
        cmds.push({ t: 'send', from: castle.id, count: 8, x: Math.round(p.x), y: Math.round(p.y) });
        this.lastDouse = this.tickSec;
        this.note('eteint_feu');
        break;
      }
    }
    if (!this.profile.arsonist || this.minute < 5 || this.tickSec - this.lastArson < B.arsonCooldown) return;
    if (v.fireIn > 0 || v.me.gold < CONFIG.fire.cost + 60) return;
    const [dx, dy] = WIND_DIRS[v.wind.dir];
    const wl = Math.hypot(dx, dy), ux = dx / wl, uy = dy / wl;
    const downwind = (fx: number, fy: number, x: number, y: number, range: number) => {
      const rx = x - fx, ry = y - fy, along = rx * ux + ry * uy, across = Math.abs(rx * uy - ry * ux);
      return along > 0 && along < range && across < along * 0.6 + 60;
    };
    const known = [...this.memory.values()].filter((k) => k.kind !== 'wall');
    for (const a of v.armies) {
      if (a.owner !== this.id || a.merc || a.sieging !== null || a.count < 4) continue;
      if (typeAt(this.terrain, a.x, a.y) !== T.forest) continue;
      // cible vraiment exposée : plusieurs bâtiments ennemis et beaucoup de combustible sous le vent
      const prey = known.filter((k) => !this.friendly(k.owner) && k.owner !== NEUTRAL && k.kind !== 'tower' && downwind(a.x, a.y, k.x, k.y, B.arsonRange)).length;
      const risk = known.some((k) => this.friendly(k.owner) && downwind(a.x, a.y, k.x, k.y, B.arsonSafe))
        || v.armies.some((o) => o.id !== a.id && this.friendly(o.owner) && downwind(a.x, a.y, o.x, o.y, B.arsonSafe));
      if (prey < B.arsonMinTargets || risk) continue;
      let fuel = 0;
      for (let d = fc; d <= B.arsonRange; d += fc) {
        const t = typeAt(this.terrain, a.x + ux * d, a.y + uy * d);
        if (t === T.forest) fuel++;
        else if (t === T.river || t === T.lake || t === T.ford) break;
      }
      fuel += known.filter((k) => k.kind === 'field' && !this.friendly(k.owner) && downwind(a.x, a.y, k.x, k.y, B.arsonRange)).length;
      if (fuel < B.arsonMinFuel) continue;
      cmds.push({ t: 'ignite', army: a.id });
      this.lastArson = this.tickSec;
      this.note('incendie');
      return;
    }
    // préparer un incendie : une petite troupe gagne une forêt au vent d'un ennemi
    if (castle.garrison < 25 || this.tickSec - this.lastPrep < 120) return;
    for (const k of known) {
      if (this.friendly(k.owner) || k.owner === NEUTRAL || (k.kind !== 'field' && k.kind !== 'castle' && k.kind !== 'village')) continue;
      if (Math.hypot(k.x - castle.x, k.y - castle.y) > 1400) continue;
      const px = k.x - ux * 220, py = k.y - uy * 220;
      if (typeAt(this.terrain, px, py) !== T.forest) continue;
      if (known.some((o) => this.friendly(o.owner) && downwind(px, py, o.x, o.y, B.arsonSafe))) continue;
      cmds.push({ t: 'send', from: castle.id, count: 6, x: Math.round(px), y: Math.round(py) });
      this.lastPrep = this.tickSec;
      this.note('prepare_incendie');
      return;
    }
  }

  private castleTarget(castle: BuildingView, available: number): Known | null {
    const p = this.profile;
    let best: Known | null = null, bs = -Infinity;
    // diagnostic : raison de rejet du château ennemi connu le plus proche
    let why = 'aucune_cible_connue', whyD = Infinity, ratio = 0;
    const reject = (k: Known, d: number, r: string, q = 0) => { if (k.kind === 'castle' && d < whyD) { whyD = d; why = r; ratio = q; } };
    for (const k of this.memory.values()) {
      if (this.friendly(k.owner) || k.owner === NEUTRAL) continue;
      if (k.kind !== 'castle' && !(k.kind === 'village' && this.personality !== 'rusher')) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (this.committed(k) > 0) { reject(k, d, 'deja_engage'); continue; }
      // la portée des ambitions grandit avec le temps (fin de partie : tout le monde est une cible)
      // traverser les terres des autres coûte cher (tours, armées croisées) : on frappe plutôt ses voisins
      const B = CONFIG.bots;
      if (d > B.attackRange + this.minute * B.attackRangePerMinute) { reject(k, d, 'trop_loin'); continue; }
      const weak = this.weakness.get(k.owner) ?? 0;
      const picky = p.opportunist && weak < 15 && k.garrison > 15;
      // à court d'or, l'armée coûte sans rien rapporter : on tente plus volontiers sa chance
      const broke = this.view.me.gold < 20 && this.view.me.income < 0 ? 0.85 : 1;
      // armées ennemies visibles aux abords et tours qui tireront pendant l'approche
      const guards = this.view.armies.filter((a) => !this.friendly(a.owner) && this.kingdom(a.owner) === this.kingdom(k.owner) && Math.hypot(a.x - k.x, a.y - k.y) < 400).reduce((s, a) => s + a.count, 0);
      const towers = [...this.memory.values()].filter((t) => t.kind === 'tower' && t.owner === k.owner && Math.hypot(t.x - k.x, t.y - k.y) < CONFIG.tower.range + 60).length;
      const need = (this.estimate(k) * this.defenseOf(k) + guards + towers * (CONFIG.tower.damage / CONFIG.tower.shotEvery) * CONFIG.bots.towerExposure) * p.attackRatio * (picky ? 1.6 : 1) * broke + 5;
      if (picky && this.minute < 15) { reject(k, d, 'opportuniste_difficile'); continue; }
      // tirée par l'effectif : l'armée ralentit avec la taille, on compte la croissance pendant le trajet
      const travel = d / (CONFIG.speed.base * 0.8);
      const growth = k.kind === 'castle' ? CONFIG.castle.production[k.level] * travel : 0;
      // part de risque selon la personnalité (l'estimation sous brouillard est de toute façon approximative)
      const near = Math.min(available, this.forceNear(k.x, k.y));
      if (near < (need + growth * this.defenseOf(k)) * (1 - p.risk)) { reject(k, d, 'force_insuffisante', (need + growth * this.defenseOf(k)) / Math.max(1, near)); continue; }
      let s = -d * 1.5 + (k.kind === 'castle' ? 600 : 0) + weak * 10;
      // une ressource spéciale exploitée près de la cible vaut d'être prise
      for (const r of this.view.resources) if (Math.hypot(r.x - k.x, r.y - k.y) < 600 && [...this.memory.values()].some((f) => f.kind === 'field' && f.owner === k.owner && Math.hypot(f.x - r.x, f.y - r.y) < 45)) s += 250;
      if (this.profile.wantsCenter) s -= Math.hypot(k.x - this.terrain.size / 2, k.y - this.terrain.size / 2) * 0.3;
      if (s > bs) { bs = s; best = k; this.lastNeed = need + growth * this.defenseOf(k); }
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
      const guarded = [...this.memory.values()].some((t) => t.owner === k.owner && ((t.kind === 'tower' && Math.hypot(t.x - k.x, t.y - k.y) < CONFIG.tower.range + 30) || (t.kind === 'castle' && Math.hypot(t.x - k.x, t.y - k.y) < 220)));
      if (guarded) continue;
      const s = -d;
      if (s > bs) { bs = s; best = k; }
    }
    return best;
  }

  private neutralTarget(castle: BuildingView, available: number): { k: Known; need: number } | null {
    let best: { k: Known; need: number } | null = null, bs = -Infinity;
    for (const k of this.memory.values()) {
      if (k.owner !== NEUTRAL || !GARRISONED.has(k.kind)) continue;
      if (this.committed(k) > 0) continue;
      const need = Math.ceil(this.estimate(k) * this.defenseOf(k) * 1.25 + 6);
      if (need > available) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      if (d > 2000 && !(this.profile.wantsCenter && (k.kind === 'mine' || k.kind === 'city'))) continue;
      const value = k.kind === 'camp' ? CONFIG.neutrals.camp.reward : k.kind === 'hamlet' ? 260 : 900;
      const s = value / (need + 10) - d / 400;
      if (s > bs) { bs = s; best = { k, need }; }
    }
    return best;
  }

  // ---------------------------------------------------------------- vassalité

  private vassalTicks = 0;

  private rebellion(cmds: Command[], dt: number) {
    const v = this.view;
    const lord = v.me.overlord;
    if (!lord) { this.vassalTicks = 0; return; }
    this.vassalTicks += dt;
    if (this.vassalTicks < CONFIG.rebellion.lockSeconds) return; // impossible au début de la vassalité
    const strength = (pid: PlayerId) =>
      v.buildings.filter((b) => b.owner === pid).reduce((s, b) => s + b.garrison, 0) + v.armies.filter((a) => a.owner === pid).reduce((s, a) => s + a.count, 0);
    const mine = strength(this.id), theirs = strength(lord);
    if (mine < theirs * Math.max(1.1, CONFIG.rebellion.minArmyShare)) return; // seulement contre un seigneur affaibli
    if (this.rng.next() < this.profile.rebelliousness * (dt / 60) * (mine / Math.max(1, theirs))) cmds.push({ t: 'rebel' });
  }
}
