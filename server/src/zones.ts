// Relevé des zones (prompt « zones, influence, gués ») : temps de calcul du territoire, bâtiments séparés de leur
// château par l'eau, cases d'eau possédées. Mesure seulement : n'appelle que des fonctions pures, ne touche pas au
// cache du territoire de la partie (un appel au mauvais moment décalerait un recalcul).
import { NEUTRAL, T, attachCastle, castlesOf, computeTerritory, isCastle, typeAt, type Building, type PlayerId, type TerritoryGrid, type World } from '@tdr/shared';

/** Sur la grille de 20 u : rivière, lac ou mer (le gué n'en est pas). */
const isWater = (t: number) => t === T.river || t === T.lake;

/** Passage entre les centres de deux cases de territoire voisines : bloqué s'il croise de l'eau, sauf par un gué. */
function passable(world: World, x0: number, y0: number, x1: number, y1: number): boolean {
  const terrain = world.terrain, d = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(d / (terrain.cell / 4)));
  let water = false;
  for (let k = 0; k <= steps; k++) {
    const t = typeAt(terrain, x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
    if (t === T.ford) return true;
    if (isWater(t)) water = true;
  }
  return !water;
}

/** Château dont dépend un bâtiment, selon la règle en vigueur : un village ou une tour est rattaché au château achevé
 *  le plus influent à son emplacement (`attachCastle`) ; un champ ou un marché, au château de la sous-zone de sa case. */
function homeCastle(b: Building, castles: Building[], grid: TerritoryGrid): Building | null {
  if (b.kind === 'village' || b.kind === 'tower') return attachCastle(b, castles);
  const c = Math.min(grid.n - 1, Math.floor(b.y / grid.cell)) * grid.n + Math.min(grid.n - 1, Math.floor(b.x / grid.cell));
  const s = grid.src[c], k = s < 0 ? -1 : grid.srcCastle[s];
  return castles.find((o) => o.id === k) ?? null;
}

export interface ZoneSample { min: number; separated: number; checked: number; waterOwned: number; ownedCells: number; cells: Map<PlayerId, number> }

/** Bâtiments séparés de leur château et cases d'eau possédées, sur une grille de territoire donnée. */
export function zoneSample(world: World, grid: TerritoryGrid, min: number): ZoneSample {
  const { n, cell, owner, ids } = grid;
  let waterOwned = 0, ownedCells = 0;
  const cells = new Map<PlayerId, number>();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = owner[j * n + i];
    if (o < 0) continue;
    ownedCells++;
    cells.set(ids[o], (cells.get(ids[o]) ?? 0) + 1);
    if (isWater(typeAt(world.terrain, (i + 0.5) * cell, (j + 0.5) * cell))) waterOwned++;
  }
  // cases du royaume atteignables depuis un château, sans traverser l'eau hors gué (8 voisines)
  const reach = new Map<number, Uint8Array>();
  const reachFrom = (c: Building) => {
    const cached = reach.get(c.id);
    if (cached) return cached;
    const o = ids.indexOf(c.owner), seen = new Uint8Array(n * n);
    const ci = Math.min(n - 1, Math.floor(c.x / cell)), cj = Math.min(n - 1, Math.floor(c.y / cell));
    const stack = [cj * n + ci];
    seen[stack[0]] = 1;
    while (stack.length) {
      const k = stack.pop()!, i = k % n, j = (k - i) / n;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if ((!di && !dj) || a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a;
        if (seen[q] || owner[q] !== o) continue;
        if (!passable(world, (i + 0.5) * cell, (j + 0.5) * cell, (a + 0.5) * cell, (b + 0.5) * cell)) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
    reach.set(c.id, seen);
    return seen;
  };
  let separated = 0, checked = 0;
  const castles = new Map<string, Building[]>();
  for (const b of world.buildings.values()) {
    if (b.owner === NEUTRAL || isCastle(b) || b.kind === 'castle' || b.kind === 'town' || !world.players.get(b.owner)?.alive) continue;
    let cs = castles.get(b.owner);
    if (!cs) castles.set(b.owner, (cs = castlesOf(world, b.owner)));
    const c = homeCastle(b, cs, grid);
    if (!c) continue;
    checked++;
    const k = Math.min(n - 1, Math.floor(b.y / cell)) * n + Math.min(n - 1, Math.floor(b.x / cell));
    if (!reachFrom(c)[k]) separated++;
  }
  return { min, separated, checked, waterOwned, ownedCells, cells };
}

/** Suivi pendant une partie : un relevé par minute, chronométrage de `computeTerritory` sur l'état réel. */
export class ZoneStats {
  samples: ZoneSample[] = [];
  private ms: number[] = [];
  /** Propriétaire de chaque bâtiment au tick précédent, pour compter ce qui change de main. */
  private owners = new Map<number, PlayerId>();
  /** Prises (le lieu visé) et bâtiments emportés avec elles, par chute de château et par prise de village. */
  readonly transfers = { castle: { falls: 0, with: 0 }, village: { falls: 0, with: 0 }, other: 0 };
  constructor(private world: World, private repeat = 20) {}

  /** À chaque tick : bâtiments passés d'un joueur à un autre, rangés selon la prise qui les emporte. */
  tick() {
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

  sample(min: number) {
    const w = this.world, alive = (p: string) => !!w.players.get(p)?.alive;
    const t0 = performance.now();
    let grid: TerritoryGrid | null = null;
    for (let k = 0; k < this.repeat; k++) grid = computeTerritory(w.buildings.values(), alive);
    this.ms.push((performance.now() - t0) / this.repeat);
    this.samples.push(zoneSample(w, grid!, min));
  }

  report(recomputes: number, minutes: number): string[] {
    const avg = this.ms.reduce((a, b) => a + b, 0) / Math.max(1, this.ms.length), max = Math.max(0, ...this.ms);
    const at = (m: number) => this.samples.find((s) => s.min === m);
    const last = this.samples[this.samples.length - 1];
    const line = (s: ZoneSample | undefined) => s ? `${s.separated} / ${s.checked} bâtiments séparés de leur château, ${s.waterOwned} cases d'eau possédées sur ${s.ownedCells}` : '—';
    const T2 = this.transfers;
    const surf = last ? [...last.cells].sort((a, b) => b[1] - a[1]).map(([p, c]) => `${this.world.players.get(p)?.name ?? p} ${c}`).join(', ') : '—';
    return [
      `prises : ${T2.castle.falls} châteaux (${T2.castle.with} bâtiments emportés avec eux), ${T2.village.falls} villages (${T2.village.with} bâtiments emportés avec eux)${T2.other ? `, ${T2.other} autres changements de main` : ''}`,
      `surfaces à la fin (cases de ${this.samples.length ? 'territoire' : '—'}, par royaume) : ${surf}`,
      `territoire : computeTerritory ${avg.toFixed(3)} ms en moyenne (pire relevé ${max.toFixed(3)} ms, ${this.repeat} appels par minute de jeu) ; ${recomputes} recalculs dans la partie (${(recomputes / Math.max(1, minutes)).toFixed(1)} par minute)`,
      `zones à 10 min : ${line(at(10))}`,
      `zones à la fin (${last?.min ?? '—'} min) : ${line(last)}`,
    ];
  }
}
