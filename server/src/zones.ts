// Relevé des zones (prompt « zones, influence, gués ») : temps de calcul du territoire, bâtiments séparés de leur
// château par l'eau, cases d'eau possédées. Mesure seulement : n'appelle que des fonctions pures, ne touche pas au
// cache du territoire de la partie (un appel au mauvais moment décalerait un recalcul).
// Depuis l'étape 2, « séparé » se lit avec les passages de la règle (passages.ts : ancrages, gués, pas de fuite par
// les coins), et « case d'eau » est celle de la règle (centre sur l'eau, aucun gué dans la case). Un bâtiment séparé
// l'est par l'eau (aucun chemin par la terre, quel qu'en soit le maître) ou par une terre étrangère (enclave : un
// chemin existe, mais il passe chez un autre).
import { DIRS, NEUTRAL, T, computeTerritory, isCastle, seedsOf, territoryCosts, typeAt, type Building, type PlayerId, type Spread, type TerritoryGrid, type World } from '@tdr/shared';

/** Sur la grille de 20 u : rivière, lac ou mer (le gué n'en est pas). */
const isWater = (t: number) => t === T.river || t === T.lake;

export interface ZoneSample {
  /** separated : pas de chemin par les cases du royaume (comme à l'étape 0) ; byWater : pas de chemin du tout par la
   *  terre (doit valoir 0) ; le reste est coupé par une terre étrangère. */
  min: number; separated: number; byWater: number; checked: number;
  /** Cases d'eau de la règle possédées (doit valoir 0) ; cases possédées dont le centre est sur l'eau (cases de gué). */
  waterOwned: number; centerOnWater: number;
  ownedCells: number; cells: Map<PlayerId, number>;
}

/** Bâtiments séparés de leur château et cases d'eau possédées, sur une grille de territoire donnée. */
export function zoneSample(world: World, grid: TerritoryGrid, min: number): ZoneSample {
  const { n, cell, owner, ids } = grid;
  const costs = territoryCosts(world.terrain);
  let waterOwned = 0, centerOnWater = 0, ownedCells = 0;
  const cells = new Map<PlayerId, number>();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = owner[j * n + i];
    if (o < 0) continue;
    ownedCells++;
    cells.set(ids[o], (cells.get(ids[o]) ?? 0) + 1);
    if (costs.water[j * n + i]) waterOwned++;
    if (isWater(typeAt(world.terrain, (i + 0.5) * cell, (j + 0.5) * cell))) centerOnWater++;
  }
  // cases du royaume atteignables depuis un château par les passages de la règle (8 voisines)
  // cases atteignables depuis un château par les passages de la règle (8 voisines) : celles du royaume, ou toutes
  const reach = new Map<string, Uint8Array>();
  const reachFrom = (c: Building, mine: boolean) => {
    const key = `${c.id}:${mine}`, cached = reach.get(key);
    if (cached) return cached;
    const o = ids.indexOf(c.owner), seen = new Uint8Array(n * n);
    // départ : les premières cases du château (sa case, ou ses voisines s'il est au bord de l'eau)
    const stack = seedsOf(costs, c.x, c.y).cells.filter((q) => !mine || owner[q] === o);
    for (const q of stack) seen[q] = 1;
    while (stack.length) {
      const k = stack.pop()!, i = k % n, j = (k - i) / n;
      for (let e = 0; e < 8; e++) {
        const a = i + DIRS[e][0], b = j + DIRS[e][1];
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a;
        if (seen[q] || (mine && owner[q] !== o) || !(costs.step[k * 8 + e] < Infinity)) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    reach.set(key, seen);
    return seen;
  };
  let separated = 0, byWater = 0, checked = 0;
  // château dont dépend chaque bâtiment, selon la règle en vigueur (territory.ts), sur la grille donnée
  const homes = grid.homes;
  for (const b of world.buildings.values()) {
    if (b.owner === NEUTRAL || isCastle(b) || b.kind === 'castle' || b.kind === 'town' || !world.players.get(b.owner)?.alive) continue;
    const c = world.buildings.get(homes.get(b.id) ?? -1);
    if (!c) continue;
    checked++;
    const k = Math.min(n - 1, Math.floor(b.y / cell)) * n + Math.min(n - 1, Math.floor(b.x / cell));
    if (reachFrom(c, true)[k]) continue;
    separated++;
    if (!reachFrom(c, false)[k]) byWater++;
  }
  return { min, separated, byWater, checked, waterOwned, centerOnWater, ownedCells, cells };
}

/** Suivi pendant une partie : un relevé par minute, chronométrage de `computeTerritory` sur l'état réel. */
export class ZoneStats {
  samples: ZoneSample[] = [];
  /** Temps d'un calcul complet (toutes les propagations refaites) et d'un recalcul en cours de partie (propagations
   *  déjà faites reprises : seules les nouvelles sont calculées), en ms. */
  private ms: number[] = [];
  private cold: number[] = [];
  /** Propriétaire de chaque bâtiment au tick précédent, pour compter ce qui change de main. */
  private owners = new Map<number, PlayerId>();
  /** Prises (le lieu visé) et bâtiments emportés avec elles, par chute de château et par prise de village. */
  readonly transfers = { castle: { falls: 0, with: 0 }, village: { falls: 0, with: 0 }, other: 0 };
  /** Batailles en cours : position (celle du bilan « combat »), camps, et si un camp a eu une armée entrée sur un gué. */
  private battles = new Map<number, { x: number; y: number; owners: [PlayerId, PlayerId]; ford: [boolean, boolean] }>();
  /** Batailles finies : toutes ; sur un gué (un seul camp : gagnées par la rive, par le gué, sans vainqueur ; les deux
   *  camps) ; perdues par le camp du gué alors qu'il avait engagé plus de soldats (le gué a pu les faire basculer). */
  readonly fords = { battles: 0, one: 0, bank: 0, ford: 0, none: 0, both: 0, flipped: 0, soldiers: 0 };
  constructor(private world: World, private repeat = 20) {}

  /** À chaque tick : bâtiments passés d'un joueur à un autre, rangés selon la prise qui les emporte. */
  tick() {
    this.tickBattles();
    const w = this.world;
    const fell = w.events.filter((e) => e.e === 'castleFell');
    const caught = w.events.filter((e) => e.e === 'captured');
    for (const e of fell) if (e.e === 'castleFell') this.transfers.castle.falls++;
    for (const e of caught) if (e.e === 'captured') this.transfers.village.falls++;
    for (const b of w.buildings.values()) {
      const prev = this.owners.get(b.id);
      this.owners.set(b.id, b.owner);
      if (prev === undefined || prev === b.owner || prev === NEUTRAL || b.owner === NEUTRAL) continue;
      const isTarget = fell.some((e) => e.e === 'castleFell' && Math.hypot(e.x - b.x, e.y - b.y) < 1) || caught.some((e) => e.e === 'captured' && e.id === b.id);
      if (isTarget) continue;
      if (fell.some((e) => e.e === 'castleFell' && e.owner === prev && e.by === b.owner)) this.transfers.castle.with++;
      else if (caught.some((e) => e.e === 'captured' && e.from === prev && e.by === b.owner)) this.transfers.village.with++;
      else this.transfers.other++;
    }
  }

  /** Batailles sur un gué : relevées pendant qu'elles durent (effets notés à l'entrée de chaque armée), issue lue
   *  dans le bilan « combat » de leur fin. */
  private tickBattles() {
    const w = this.world, F = this.fords;
    for (const bt of w.battles.values()) {
      let r = this.battles.get(bt.id);
      if (!r) this.battles.set(bt.id, (r = { x: bt.x, y: bt.y, owners: [bt.sides[0].owner, bt.sides[1].owner], ford: [false, false] }));
      for (const k of [0, 1] as const) if (Object.values(bt.sides[k].mods).some((m) => m.includes('ford'))) r.ford[k] = true;
    }
    for (const [id, r] of this.battles) {
      if (w.battles.has(id)) continue;
      this.battles.delete(id);
      const ev = w.events.find((e) => e.e === 'combat' && e.x === r.x && e.y === r.y);
      if (!ev || ev.e !== 'combat') continue;
      F.battles++;
      if (!r.ford[0] && !r.ford[1]) continue;
      F.soldiers += ev.a.count + ev.b.count;
      if (r.ford[0] && r.ford[1]) { F.both++; continue; }
      F.one++;
      const f = r.ford[0] ? 0 : 1, engaged = [ev.a.count, ev.b.count];
      if (ev.winner === r.owners[f]) F.ford++;
      else if (ev.winner === r.owners[1 - f]) { F.bank++; if (engaged[f] > engaged[1 - f]) F.flipped++; }
      else F.none++;
    }
  }

  sample(min: number) {
    const w = this.world, alive = (p: string) => !!w.players.get(p)?.alive, costs = territoryCosts(w.terrain);
    const local = new Map<string, Spread>(); // cache propre au relevé : celui de la partie n'est pas touché
    let t0 = performance.now();
    const coldRuns = Math.max(1, Math.round(this.repeat / 4));
    for (let k = 0; k < coldRuns; k++) computeTerritory(w.buildings.values(), alive, costs, 0, null);
    this.cold.push((performance.now() - t0) / coldRuns);
    let grid = computeTerritory(w.buildings.values(), alive, costs, 0, local);
    t0 = performance.now();
    for (let k = 0; k < this.repeat; k++) grid = computeTerritory(w.buildings.values(), alive, costs, 0, local);
    this.ms.push((performance.now() - t0) / this.repeat);
    this.samples.push(zoneSample(w, grid, min));
  }

  report(recomputes: number, minutes: number): string[] {
    const avg = this.ms.reduce((a, b) => a + b, 0) / Math.max(1, this.ms.length), max = Math.max(0, ...this.ms);
    const cAvg = this.cold.reduce((a, b) => a + b, 0) / Math.max(1, this.cold.length), cMax = Math.max(0, ...this.cold);
    const at = (m: number) => this.samples.find((s) => s.min === m);
    const last = this.samples[this.samples.length - 1];
    const line = (s: ZoneSample | undefined) => s ? `${s.separated} / ${s.checked} bâtiments séparés de leur château (${s.byWater} par l'eau, ${s.separated - s.byWater} par une terre étrangère), ${s.waterOwned} cases d'eau possédées sur ${s.ownedCells} (${s.centerOnWater} cases possédées dont le centre est sur l'eau : cases de gué)` : '—';
    const T2 = this.transfers;
    const surf = last ? [...last.cells].sort((a, b) => b[1] - a[1]).map(([p, c]) => `${this.world.players.get(p)?.name ?? p} ${c}`).join(', ') : '—';
    const F = this.fords;
    return [
      `batailles sur un gué : ${F.one + F.both} sur ${F.battles} (${F.soldiers} soldats engagés) ; un seul camp sur le gué : ${F.one} (gagnées par la rive ${F.bank}, par le camp du gué ${F.ford}, sans vainqueur ${F.none} ; perdues par le camp du gué avec plus de soldats engagés : ${F.flipped}) ; les deux camps : ${F.both}`,
      `prises : ${T2.castle.falls} châteaux (${T2.castle.with} bâtiments emportés avec eux), ${T2.village.falls} villages (${T2.village.with} bâtiments emportés avec eux)${T2.other ? `, ${T2.other} autres changements de main` : ''}`,
      `surfaces à la fin (cases de ${this.samples.length ? 'territoire' : '—'}, par royaume) : ${surf}`,
      `territoire : computeTerritory ${avg.toFixed(3)} ms en moyenne par recalcul (pire relevé ${max.toFixed(3)} ms, propagations déjà faites reprises) ; calcul complet ${cAvg.toFixed(3)} ms (pire ${cMax.toFixed(3)} ms) ; ${recomputes} recalculs dans la partie (${(recomputes / Math.max(1, minutes)).toFixed(1)} par minute)`,
      `zones à 10 min : ${line(at(10))}`,
      `zones à la fin (${last?.min ?? '—'} min) : ${line(last)}`,
    ];
  }
}
