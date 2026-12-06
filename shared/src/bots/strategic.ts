// Bot stratégique à personnalité. Il ne voit que sa vue filtrée (brouillard compris), garde en mémoire
// ce qu'il a déjà aperçu (comme un humain) et joue avec les commandes ordinaires.
import { CONFIG, type BotProfile } from '../config';
import type { BuildingView, Command, WorldView } from '../messages';
import { Rng } from '../rng';
import { buildCheck, buildCost } from '../sim/build';
import { fieldNeighbors } from '../sim/buildings';
import { NEUTRAL, type BuildableKind, type BuildingKind, type EntityId, type Personality, type PlayerId } from '../types';
import { T, typeAt, waterDistance, type Terrain } from '../world/terrain';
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
}

const GARRISONED = new Set<BuildingKind>(['castle', 'village', 'camp', 'hamlet', 'mine', 'city']);

export class StrategicBot implements Bot {
  private rng: Rng;
  readonly profile: BotProfile;
  private placed = false;
  private memory = new Map<EntityId, Known>();
  /** Pertes récentes observées par joueur (pour l'opportuniste). */
  private weakness = new Map<PlayerId, number>();
  private lastThink = 0;
  private scouted = 0;
  private lastScout = 0;
  private wallsBuilt = 0;
  private view!: WorldView;
  private tickSec = 0;

  constructor(readonly id: PlayerId, private terrain: Terrain, seed: number, readonly personality: Personality, private quality = CONFIG.bots.quality) {
    this.rng = new Rng(seed);
    this.profile = CONFIG.bots.profiles[personality];
  }

  think(view: WorldView): Command[] {
    this.view = view;
    if (!view.me.alive || view.phase === 'over') return [];
    this.remember(view);
    if (view.phase === 'placement') return this.placed ? [] : this.chooseCastle(view);
    const dt = (view.tick - this.lastThink) / CONFIG.tickRate;
    this.lastThink = view.tick;
    this.tickSec = view.tick / CONFIG.tickRate;
    for (const [k, v] of this.weakness) this.weakness.set(k, v * Math.exp(-dt / 60));
    // décisions approximatives : un bot moyen hésite parfois
    if (this.rng.next() > 0.6 + 0.4 * this.quality) return [];
    const cmds: Command[] = [];
    const castle = view.buildings.find((b) => b.id === view.me.castleId);
    if (!castle) return [];
    this.rebellion(cmds, dt);
    this.economy(cmds, castle);
    this.military(cmds, castle);
    this.trackArmies(castle);
    return cmds;
  }

  private get minute() { return this.tickSec / 60; }

  // ---------------------------------------------------------------- camps

  private kingdom(pid: PlayerId): PlayerId {
    return this.view.players.find((p) => p.id === pid)?.overlord ?? pid;
  }

  private friendly(pid: PlayerId): boolean {
    if (pid === this.id) return true;
    if (pid === NEUTRAL) return false;
    const me = this.view.players.find((p) => p.id === this.id);
    return !!me && (me.allies.includes(pid) || this.kingdom(pid) === this.kingdom(this.id));
  }

  // ---------------------------------------------------------------- mémoire

  private remember(view: WorldView) {
    const seen = new Set<EntityId>();
    for (const b of view.buildings) {
      seen.add(b.id);
      if (b.kind === 'wall' || b.kind === 'market' || b.kind === 'tower' && this.friendly(b.owner)) continue;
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
        const lost = (s: { owner: PlayerId; count: number }, other: number) => Math.min(s.count, other);
        this.weakness.set(e.a.owner, (this.weakness.get(e.a.owner) ?? 0) + lost(e.a, e.b.count));
        this.weakness.set(e.b.owner, (this.weakness.get(e.b.owner) ?? 0) + lost(e.b, e.a.count));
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
    const grown = Math.min(Math.max(cap, k.garrison), k.garrison + rate * elapsed);
    const noise = 1 + (this.rng.next() - 0.5) * 0.6 * (1 - this.quality);
    return grown * noise;
  }

  private defenseOf(k: Known): number {
    let d = 1;
    if (k.owner === NEUTRAL) d = CONFIG.neutrals.defense;
    else if (k.kind === 'castle') d = CONFIG.castle.defense[k.level];
    else if (k.kind === 'village') d = CONFIG.village.defense;
    else if (k.kind === 'hamlet' || k.kind === 'mine' || k.kind === 'city') d = CONFIG.neutrals[k.kind].defense;
    const tower = [...this.memory.values()].some((t) => t.kind === 'tower' && t.owner === k.owner && Math.hypot(t.x - k.x, t.y - k.y) < CONFIG.tower.range);
    if (tower) d *= CONFIG.defense.nearTower;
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
      if (buildCheck({ terrain: this.terrain, buildings: view.buildings }, this.id, 'castle', x, y)) continue;
      const center = Math.hypot(x - size / 2, y - size / 2) / (size / 2); // 0 au centre, ~1.4 aux coins
      const nearest = castles.reduce((m, c) => Math.min(m, Math.hypot(c.x - x, c.y - y)), 2000);
      let s = -waterDistance(this.terrain, x, y, 300) * 0.5;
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
      const cost = kind === 'field' ? v.me.fieldCost : buildCost(kind, spot.x, spot.y, spot.x2, spot.y2);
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
    if (count('field') < targetFields) tryBuild('field');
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
    const zones = v.buildings.filter((b) => b.owner === this.id && CONFIG.buildings[b.kind].buildRadius > 0);
    const ctx = { terrain: this.terrain, buildings: v.buildings };
    const size = this.terrain.size;
    const dir = toward ? Math.atan2(toward.y - castle.y, toward.x - castle.x) : null;
    let best: { x: number; y: number; x2?: number; y2?: number; s: number } | null = null;
    const tries = Math.round(25 + 35 * this.quality);
    for (let i = 0; i < tries; i++) {
      const z = kind === 'village' || kind === 'field' ? zones[Math.floor(this.rng.next() * zones.length)] : castle;
      const reach = CONFIG.buildings[z.kind].buildRadius - 25;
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
        s = -waterDistance(this.terrain, x, y, 200) - fieldNeighbors(v.buildings, x, y) * 120;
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
    for (const a of myArmies) {
      if (!a.holding || a.sieging !== null || a === rally) continue;
      const nearHome = garrisons.some((g) => Math.hypot(g.x - a.x, g.y - a.y) < g.r + a.r + 30);
      if (nearHome) continue;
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

    // défense : on garde tout le monde à la maison
    if (threat > 0) {
      for (const a of myArmies) {
        if ((!a.holding || a === rally) && a.sieging === null && Math.hypot(a.x - castle.x, a.y - castle.y) < 900 && a.count > 5) {
          cmds.push({ t: 'move', army: a.id, x: castle.x, y: castle.y, target: { t: 'building', id: castle.id } });
        }
      }
      if (threat > castle.garrison * 0.6) return;
    }

    // les villages renvoient leur surplus vers le château (ou le rassemblement)
    for (const g of garrisons) {
      if (g.kind === 'castle' || g.garrison < 25 || this.rng.next() > 0.3) continue;
      const n = Math.floor(g.garrison - 10);
      if (rally) cmds.push({ t: 'send', from: g.id, count: n, x: rally.x, y: rally.y, target: { t: 'army', id: rally.id } });
      else cmds.push({ t: 'send', from: g.id, count: n, x: castle.x, y: castle.y, target: { t: 'building', id: castle.id } });
    }

    const homeReserve = this.personality === 'rusher' && m >= p.attackFrom ? 3 : this.personality === 'tortue' ? 25 : 10 + Math.min(40, m * 2);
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

    // attaque d'un château
    if (m >= p.attackFrom && available > 5) {
      const target = this.castleTarget(castle, available);
      if (target) {
        const ref = { t: 'building' as const, id: target.id };
        if (rally) cmds.push({ t: 'move', army: rally.id, x: target.x, y: target.y, target: ref });
        const fromCastle = Math.min(Math.floor(castle.garrison) - 2, Math.floor(Math.max(available - rallyCount, castle.garrison * p.attackShare - (this.personality === 'tortue' ? 25 : 0))));
        if (fromCastle > 3) cmds.push({ t: 'send', from: castle.id, count: fromCastle, x: target.x, y: target.y, target: ref });
        return;
      }
    }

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

  private castleTarget(castle: BuildingView, available: number): Known | null {
    const p = this.profile;
    let best: Known | null = null, bs = -Infinity;
    for (const k of this.memory.values()) {
      if (this.friendly(k.owner) || k.owner === NEUTRAL) continue;
      if (k.kind !== 'castle' && !(k.kind === 'village' && this.personality !== 'rusher')) continue;
      if (this.committed(k) > 0) continue;
      const d = Math.hypot(k.x - castle.x, k.y - castle.y);
      // la portée des ambitions grandit avec le temps (fin de partie : tout le monde est une cible)
      if (d > (this.personality === 'rusher' ? 1600 : 2000) + this.minute * 120) continue;
      const weak = this.weakness.get(k.owner) ?? 0;
      const picky = p.opportunist && weak < 15 && k.garrison > 15;
      // à court d'or, l'armée coûte sans rien rapporter : on tente plus volontiers sa chance
      const broke = this.view.me.gold < 20 && this.view.me.income < 0 ? 0.85 : 1;
      const need = this.estimate(k) * this.defenseOf(k) * p.attackRatio * (picky ? 1.6 : 1) * broke + 5;
      if (picky && this.minute < 15) continue;
      // tirée par l'effectif : l'armée ralentit avec la taille, on compte la croissance pendant le trajet
      const travel = d / (CONFIG.speed.base * 0.8);
      const growth = k.kind === 'castle' ? CONFIG.castle.production[k.level] * travel : 0;
      if (available < need + growth * this.defenseOf(k)) continue;
      let s = -d + (k.kind === 'castle' ? 600 : 0) + weak * 10;
      if (this.profile.wantsCenter) s -= Math.hypot(k.x - this.terrain.size / 2, k.y - this.terrain.size / 2) * 0.3;
      if (s > bs) { bs = s; best = k; }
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
    if (this.vassalTicks < 180) return; // le temps de se refaire
    const strength = (pid: PlayerId) =>
      v.buildings.filter((b) => b.owner === pid).reduce((s, b) => s + b.garrison, 0) + v.armies.filter((a) => a.owner === pid).reduce((s, a) => s + a.count, 0);
    const mine = strength(this.id), theirs = strength(lord);
    if (mine < theirs * 1.1) return; // on ne se rebelle que contre un seigneur affaibli
    if (this.rng.next() < this.profile.rebelliousness * (dt / 60) * (mine / Math.max(1, theirs))) cmds.push({ t: 'rebel' });
  }
}
