import { CONFIG, Match, T, generateTerrain, type Terrain } from '../src';

/** Terrain entièrement en plaine, éventuellement modifié par `paint(i, j)`. */
export function flatTerrain(paint?: (i: number, j: number) => number | undefined): Terrain {
  const t = generateTerrain(1);
  t.rivers = [];
  t.fords = [];
  t.reach.fill(1);
  for (let j = 0; j < t.h; j++) {
    for (let i = 0; i < t.w; i++) t.types[j * t.w + i] = paint?.(i, j) ?? T.plain;
  }
  return t;
}

/** Partie à deux joueurs sur terrain plat, châteaux posés, phase de jeu lancée. */
export function playingMatch(terrain = flatTerrain(), castles: [number, number][] = [[600, 600], [3000, 3000]]) {
  const m = new Match(7, castles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), terrain, { neutrals: false });
  m.world.resources = []; // ressources spéciales : posées par chaque test qui en a besoin
  castles.forEach(([x, y], i) => m.queueCommand(`p${i}`, { t: 'placeCastle', x, y }));
  m.step();
  m.world.tick = m.world.placementEnds - 1;
  m.step();
  for (const p of m.world.players.values()) p.gold = 10000;
  m.world.truceEnds = 0; // pas de trêve dans les tests (un test dédié la vérifie)
  return m;
}

export const run = (m: Match, seconds: number) => {
  for (let i = 0; i < seconds * CONFIG.tickRate; i++) m.step();
};
