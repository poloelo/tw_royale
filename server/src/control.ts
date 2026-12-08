// Relevés d'une partie de contrôle (tableau de la section 6 de docs/etat-des-lieux.md), utilisés par `npm run sim`.
// À appeler après chaque match.step() : `tick(dtBots, dtSim)` ; `report()` rend le texte.
import { CONFIG, MAP_NAMES, NEUTRAL, PERSONALITY_NAMES, allied, territory, type Game, type Personality } from '@tdr/shared';
import { ZoneStats } from './zones';

interface Sample { min: number; alive: number; gold: number; cap: number; reserve: number; armies: number; inCampaign: number; castles: number; villages: number; towns: number }

export class Control {
  private w; private specs;
  private castleFalls: number[] = [];
  private elims: { min: number; name: string }[] = [];
  private townsPerMin: number[] = [];
  private townsAtStart: number;
  private firstClash: string | null = null;
  private firstCastleSiege: number | null = null;
  private samples: Sample[] = [];
  private nextSample = 1;
  private seen = new Set<string>();
  /** Armées qui ont visé (au départ ou après un ralliement) un village ou un château d'un royaume non allié ; chacune compte une fois par sorte. */
  readonly launches = { village: 0, castle: 0 };
  private tBots = 0; private tSim = 0; private ticks = 0; private worst = 0;
  /** Territoire et zones : un relevé par minute (voir zones.ts). */
  readonly zones;

  constructor(private g: Game) {
    this.w = g.match.world;
    this.specs = g.specs;
    this.townsAtStart = [...this.w.buildings.values()].filter((b) => b.kind === 'town').length;
    this.zones = new ZoneStats(this.w);
  }

  /** Minutes de jeu (placement exclu). */
  min() { return (this.w.tick - this.w.placementEnds) / CONFIG.tickRate / 60; }
  private name(id: string) { return this.w.players.get(id)?.name ?? id; }

  tick(dtBots: number, dtSim: number) {
    const w = this.w;
    if (w.phase === 'placement') return;
    this.tBots += dtBots; this.tSim += dtSim; this.ticks++; this.worst = Math.max(this.worst, dtBots + dtSim);
    const m = this.min();
    this.zones.tick();
    for (const e of w.events) {
      if (e.e === 'castleFell') this.castleFalls.push(m);
      else if (e.e === 'eliminated') this.elims.push({ min: m, name: this.name(e.player) });
      else if (e.e === 'neutralTaken' && e.town) this.townsPerMin[Math.floor(m)] = (this.townsPerMin[Math.floor(m)] ?? 0) + 1;
      else if (e.e === 'combat' && !this.firstClash && e.a.owner !== NEUTRAL && e.b.owner !== NEUTRAL) this.firstClash = `${m.toFixed(1)} min (${e.a.count} contre ${e.b.count})`;
      else if (e.e === 'siegeAlert' && e.kind === 'castle' && this.firstCastleSiege === null) this.firstCastleSiege = m;
    }
    for (const a of w.armies.values()) {
      if (a.dead || a.owner === NEUTRAL || a.target?.t !== 'building') continue;
      const b = w.buildings.get(a.target.id);
      if (!b || b.owner === NEUTRAL || allied(w, a.owner, b.owner) || (b.kind !== 'village' && b.kind !== 'castle')) continue;
      const k = `${a.id}:${b.kind}`;
      if (this.seen.has(k)) continue;
      this.seen.add(k);
      this.launches[b.kind]++;
    }
    if (m >= this.nextSample) { this.sample(this.nextSample); this.zones.sample(this.nextSample); this.nextSample++; }
  }

  private sample(min: number) {
    const w = this.w, a = [...w.players.values()].filter((p) => p.alive), n = Math.max(1, a.length);
    const armies = [...w.armies.values()].filter((x) => !x.dead && x.owner !== NEUTRAL);
    const bs = [...w.buildings.values()];
    this.samples.push({
      min, alive: a.length,
      gold: a.reduce((s, p) => s + p.gold, 0) / n, cap: a.reduce((s, p) => s + p.goldCap, 0) / n, reserve: a.reduce((s, p) => s + p.reserve, 0) / n,
      armies: armies.length / n, inCampaign: armies.reduce((s, x) => s + x.count, 0) / n,
      castles: bs.filter((b) => b.kind === 'castle' && b.owner !== NEUTRAL && !(b.buildLeft > 0)).length,
      villages: bs.filter((b) => b.kind === 'village' && b.owner !== NEUTRAL).length,
      towns: bs.filter((b) => b.kind === 'town').length,
    });
  }

  report(): string {
    const w = this.w, s = w.stats, f1 = (x: number) => x.toFixed(1), out: string[] = [];
    const m = this.min();
    out.push(`carte ${MAP_NAMES[this.g.map]} ${CONFIG.world.size} u, ${this.g.players} joueurs, ${this.townsAtStart} villes libres`);
    out.push(`fin : ${w.phase === 'over' ? `${w.victory} à ${f1(m)} min` : `arrêt à ${f1(m)} min`}, gagnants ${w.winners.map((id) => this.name(id)).join(', ') || '—'}`);
    out.push(`châteaux tombés ${this.castleFalls.length} (minutes ${this.castleFalls.map(f1).join(', ') || '—'})`);
    out.push(`éliminations ${this.elims.length} (${this.elims.map((e) => `${e.name} ${f1(e.min)}`).join(', ') || '—'})`);
    out.push(`sièges commencés ${s.sieges}, sièges de château ${s.castleSieges} (réussis ${s.castleSiegesWon}, retombés ${s.castleSiegesLost}), butin transféré ${Math.round(s.lootTransferred)} or`);
    out.push(`premier accrochage entre joueurs : ${this.firstClash ?? '—'} ; premier siège de château : ${this.firstCastleSiege === null ? '—' : `${f1(this.firstCastleSiege)} min`}`);
    const taken = this.townsPerMin.reduce((a, b) => a + (b ?? 0), 0);
    out.push(`villes libres prises ${taken} / ${this.townsAtStart} ; par minute : ${Array.from({ length: Math.ceil(m) }, (_, i) => this.townsPerMin[i] ?? 0).join(', ')}`);
    out.push(`armées ayant visé un village ennemi ${this.launches.village}, un château ennemi ${this.launches.castle}`);
    // décisions des bots (journal) : campagnes de guerre décidées contre un village ou un château
    let dv = 0, dc = 0;
    for (const b of this.g.bots) for (const j of b.journal) { if (j.text.startsWith('attaque le village')) dv++; else if (j.text.startsWith('attaque le château')) dc++; }
    out.push(`campagnes décidées par les bots (journal) : contre un village ${dv}, contre un château ${dc}`);
    const t = Math.max(1, this.ticks);
    if (this.zones.samples[this.zones.samples.length - 1]?.min !== Math.floor(m)) this.zones.sample(Math.round(m * 10) / 10);
    out.push(...this.zones.report(territory(w).version, m));
    out.push(`temps par tick : bots ${(this.tBots / t).toFixed(2)} ms + simulation ${(this.tSim / t).toFixed(2)} ms = ${((this.tBots + this.tSim) / t).toFixed(2)} ms ; pire tick ${f1(this.worst)} ms`);
    out.push('');
    out.push('| Minute | En vie | Trésor moyen / plafond | Réserve moyenne | Armées par joueur (soldats en campagne) | Châteaux achevés | Villages | Villes libres |');
    out.push('|---|---|---|---|---|---|---|---|');
    for (const x of this.samples) out.push(`| ${x.min} | ${x.alive} | ${Math.round(x.gold)} / ${Math.round(x.cap)} | ${Math.round(x.reserve)} | ${x.armies.toFixed(2)} (${Math.round(x.inCampaign)}) | ${x.castles} | ${x.villages} | ${x.towns} |`);
    out.push('');
    const pers = new Map(this.specs.map((p) => [p.id, p.personality as Personality]));
    for (const p of w.players.values()) {
      out.push(`${p.name} (${PERSONALITY_NAMES[pers.get(p.id)!] ?? 'humain'}) : ${p.alive ? 'en vie' : 'éliminé'}, rang ${p.rank ?? '-'}, châteaux pris ${p.stats.castlesTaken}, villes prises ${p.stats.townsTaken ?? 0}`);
    }
    return out.join('\n');
  }
}
