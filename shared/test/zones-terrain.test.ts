// Zones, étape 2 : l'influence suit le terrain. Une eau sans gué (lac, mer) arrête une zone, un gué la laisse passer (et
// seulement lui), pas de fuite entre deux cases d'eau qui se touchent par un coin, les cases d'eau n'ont pas de maître,
// et la grille des passages comme le territoire sont déterministes. Depuis le 2026-12-12 (Paul), les rivières
// n'arrêtent plus l'influence : les tests de blocage sont faits avec un bras de lac, le même mécanisme.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import {
  CONFIG, DIRS, T, computeTerritory, createGame, territory, territoryCosts, territoryRadius, typeAt,
  type Terrain, type TerritoryGrid, type TerritoryShape,
} from '../src';
import { flatTerrain } from './helpers';

const castle = (id: number, owner: string, x: number, y: number): TerritoryShape => ({ id, owner, kind: 'castle', x, y, level: 0 });
/** Calcul complet, sans le cache des propagations (chaque test a son terrain). */
const grid = (t: Terrain, bs: TerritoryShape[]) => computeTerritory(bs, () => true, territoryCosts(t), 0, null);
/** Terrain plat peint en coordonnées du monde : `paint(x, y)` reçoit le coin haut-gauche de chaque case de 20 u. */
const painted = (paint: (x: number, y: number) => number | undefined) => {
  const tile = flatTerrain().cell;
  return flatTerrain((i, j) => paint(i * tile, j * tile));
};
/** Cases d'un joueur, avec leur centre. */
function cellsOf(g: TerritoryGrid, p: string) {
  const o = g.ids.indexOf(p), out: { c: number; x: number; y: number }[] = [];
  for (let c = 0; c < g.n * g.n; c++) {
    if (o < 0 || g.owner[c] !== o) continue;
    const i = c % g.n, j = (c - i) / g.n;
    out.push({ c, x: (i + 0.5) * g.cell, y: (j + 0.5) * g.cell });
  }
  return out;
}
const cellAt = (g: TerritoryGrid, x: number, y: number) => Math.floor(y / g.cell) * g.n + Math.floor(x / g.cell);
const ownerAt = (g: TerritoryGrid, x: number, y: number) => g.ids[g.owner[cellAt(g, x, y)]] ?? null;

// Rivière verticale de 60 u (x de 1400 à 1460) ; château A à 200 u à l'ouest, château B à 600 u à l'est : sans la
// rivière, la frontière tomberait à x = 1600 et A tiendrait la rive est.
const RIVER = { x0: 1400, x1: 1460 }, Y = 2430;
const A = castle(1, 'a', 1200, Y), B = castle(2, 'b', 2000, Y);
const inRiver = (x: number) => x >= RIVER.x0 && x < RIVER.x1;

describe('zones : rivières et gués', () => {
  it('une rivière sans gué n’arrête plus l’influence (Paul, 2026-12-12) : la frontière est celle d’une plaine', () => {
    const t = painted((x) => (inRiver(x) ? T.river : undefined));
    const k = territoryCosts(t), g = grid(t, [A, B]), flat = grid(flatTerrain(), [A, B]);
    for (let c = 0; c < g.n * g.n; c++) expect(k.water[c]).toBe(0);
    expect(cellsOf(g, 'a').some((q) => q.x > RIVER.x1)).toBe(true);
    expect(ownerAt(g, 1425, Y)).toBe('a'); // la case au milieu de la rivière est tenue
    expect(cellsOf(g, 'a').map((q) => q.c)).toEqual(cellsOf(flat, 'a').map((q) => q.c));
  });

  it('deux châteaux de même niveau de part et d’autre d’une rivière sans gué (bras de lac) : la frontière suit l’eau', () => {
    const flat = grid(flatTerrain(), [A, B]);
    expect(cellsOf(flat, 'a').some((q) => q.x > RIVER.x1)).toBe(true); // sans rivière, A passe la ligne

    const g = grid(painted((x) => (inRiver(x) ? T.lake : undefined)), [A, B]);
    expect(cellsOf(g, 'a').length).toBeGreaterThan(50);
    expect(cellsOf(g, 'a').filter((q) => q.x > RIVER.x0)).toEqual([]); // aucune case de A de l'autre côté
    expect(cellsOf(g, 'b').filter((q) => q.x < RIVER.x1)).toEqual([]);
    // la rive ouest est à A, la case dont le centre est dans la rivière n'est à personne, la rive est à B
    expect(ownerAt(g, 1375, Y)).toBe('a');
    expect(ownerAt(g, 1425, Y)).toBe(null);
    expect(ownerAt(g, 1525, Y)).toBe('b');
  });

  it('même situation avec un gué : l’influence passe par le gué, et seulement par lui', () => {
    const FORD = { y0: 2400, y1: 2460 };
    const g = grid(painted((x, y) => (inRiver(x) ? (y >= FORD.y0 && y < FORD.y1 ? T.ford : T.lake) : undefined)), [A, B]);
    const across = cellsOf(g, 'a').filter((q) => q.x > RIVER.x1);
    expect(across.length).toBeGreaterThan(0); // le gué laisse passer la zone de A sur la rive est
    expect(ownerAt(g, 1475, Y)).toBe('a');
    // Toute case de A sur l'autre rive coûte au moins le plus court chemin qui passe par le gué (A → point du gué →
    // case) : la zone ne traverse nulle part ailleurs. Points du gué tous les 5 u ; tolérance 5 u.
    const R = territoryRadius(A), dist = (x0: number, y0: number, x1: number, y1: number) => Math.hypot(x1 - x0, y1 - y0);
    for (const q of across) {
      let via = Infinity;
      for (let x = RIVER.x0; x <= RIVER.x1; x += 5) for (let y = FORD.y0; y <= FORD.y1; y += 5) via = Math.min(via, dist(A.x, A.y, x, y) + dist(x, y, q.x, q.y));
      expect(R * (1 - g.best[q.c])).toBeGreaterThanOrEqual(via - 5);
    }
    // une case de la rive est assez proche de A à vol d'oiseau, mais trop loin par le gué : à personne
    expect(dist(A.x, A.y, 1475, 2075)).toBeLessThan(R);
    expect(ownerAt(g, 1475, 2075)).toBe(null);
    expect(ownerAt(grid(flatTerrain(), [A, B]), 1475, 2075)).toBe('a');
  });
});

describe('zones : pas de fuite', () => {
  it('un bras d’eau qui passe entre deux centres de cases arrête la zone (en ligne et en diagonale)', () => {
    // rivière de 20 u (x de 1500 à 1520) entre les centres 1475 et 1525 : aucune case n'est d'eau, aucune ne passe
    const t = painted((x) => (x >= 1500 && x < 1520 ? T.lake : undefined));
    const k = territoryCosts(t), g = grid(t, [castle(1, 'a', 1300, Y)]);
    for (let j = 0; j < g.n; j++) expect(k.water[j * g.n + 29] + k.water[j * g.n + 30]).toBe(0);
    expect(cellsOf(g, 'a').some((q) => q.x === 1475)).toBe(true);
    expect(cellsOf(g, 'a').filter((q) => q.x > 1500)).toEqual([]);
  });

  it('un bras d’eau en biais (en escalier sur la grille de 20 u) arrête la zone', () => {
    // cases de 20 u avec i − j ∈ {−40, −39} : bande en escalier, d'un seul tenant par les côtés
    const t = flatTerrain((i, j) => (i - j === -40 || i - j === -39 ? T.lake : undefined));
    const side = (q: { x: number; y: number }) => Math.floor(q.x / 20) - Math.floor(q.y / 20);
    const a = castle(1, 'a', 1200, Y); // côté i − j < −40
    expect(cellsOf(grid(flatTerrain(), [a]), 'a').some((q) => side(q) > -39)).toBe(true);
    const g = grid(t, [a]);
    expect(cellsOf(g, 'a').length).toBeGreaterThan(50);
    expect(cellsOf(g, 'a').filter((q) => side(q) >= -40)).toEqual([]);
  });

  it('deux bras d’eau qui ne se touchent que par un coin : la diagonale entre eux est fermée', () => {
    // Coin en (2000, 2400) : au nord, une rivière de x 2000 à 2060 ; au sud, une rivière de x 1940 à 2000. Elles ne se
    // touchent qu'en ce point. Le segment entre les centres (1975, 2375) et (2025, 2425) ne touche aucune eau : seule la
    // règle « pas de diagonale entre deux cases d'eau » ferme le passage.
    const X = 2000, YC = 2400;
    const t = painted((x, y) => ((y < YC && x >= X && x < X + 60) || (y >= YC && x >= X - 60 && x < X) ? T.lake : undefined));
    for (let s = -25; s <= 25; s++) expect(typeAt(t, X + s, YC + s)).toBe(T.plain);
    const k = territoryCosts(t), from = cellAt({ n: k.n, cell: k.cell } as TerritoryGrid, X - 25, YC - 25);
    expect(k.water[from]).toBe(0);
    const SE = DIRS.findIndex(([dx, dy]) => dx === 1 && dy === 1);
    expect(k.step[from * 8 + SE]).toBe(Infinity);
    const a = castle(1, 'a', X - 300, YC);
    const east = (q: { x: number; y: number }) => (q.y < YC ? q.x >= X + 60 : q.x >= X);
    expect(cellsOf(grid(flatTerrain(), [a]), 'a').some(east)).toBe(true);
    const g = grid(t, [a]);
    expect(ownerAt(g, X - 25, YC - 25)).toBe('a');
    expect(cellsOf(g, 'a').filter(east)).toEqual([]);
  });
});

describe('zones : cases d’eau', () => {
  it('une case dont le centre est sur l’eau (hors gué) n’appartient à personne', () => {
    // lac de 400 u de côté dans le rayon du château
    const t = painted((x, y) => (x >= 1300 && x < 1700 && y >= 2200 && y < 2600 ? T.lake : undefined));
    const g = grid(t, [castle(1, 'a', 1100, 2400)]);
    let lake = 0;
    for (let c = 0; c < g.n * g.n; c++) {
      const i = c % g.n, j = (c - i) / g.n;
      if (typeAt(t, (i + 0.5) * g.cell, (j + 0.5) * g.cell) !== T.lake) continue;
      lake++;
      expect(g.owner[c]).toBe(-1);
    }
    expect(lake).toBeGreaterThan(30);
    expect(ownerAt(g, 1275, 2425)).toBe('a'); // la rive est bien à lui
  });
});

describe('zones : déterminisme du terrain', () => {
  it.skip('même graine : même grille des passages, même territoire, aucune case d’eau possédée', () => {
    const size = CONFIG.world.size;
    try {
      const play = () => {
        const g = createGame({ seed: 5, bots: 8, map: 'fleuve' });
        for (let i = 0; i < 3 * 60 * CONFIG.tickRate; i++) { g.runner.tick(); g.match.step(); }
        const w = g.match.world, k = territoryCosts(w.terrain), t = territory(w);
        let waterOwned = 0;
        for (let c = 0; c < t.n * t.n; c++) if (k.water[c] && t.owner[c] >= 0) waterOwned++;
        return {
          step: [...k.step], water: [...k.water], owner: [...t.owner], best: [...t.best], ids: [...t.ids],
          homes: [...t.homes].sort((x, y) => x[0] - y[0]), waterOwned, waterCells: k.water.reduce((s, v) => s + v, 0),
        };
      };
      const a = play(), b = play();
      expect(a.waterCells).toBeGreaterThan(100); // la carte a bien des cases d'eau
      expect(a.waterOwned).toBe(0);
      expect(a.homes.length).toBeGreaterThan(10);
      expect(b).toEqual(a);
    } finally {
      CONFIG.world.size = size;
    }
  }, 120_000);
});
