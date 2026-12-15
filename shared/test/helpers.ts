import { afterEach, beforeEach } from 'vitest';
import { CONFIG, Match, T, addTown, generateTerrain, townRadius, type Game, type Terrain, type TownKind } from '../src';

/** Pour les tests qui ne portent pas sur l'influence des châteaux : influence fixe (`kinds.castle.influence`), comme
 *  avant le point 1b de la jouabilité. À appeler en tête de fichier ; rétablie après chaque test. */
export function fixedCastleInfluence() {
  const C = CONFIG.lieux.castleInfluence, saved = { ...C };
  beforeEach(() => { C.base = CONFIG.lieux.kinds.castle.influence; });
  afterEach(() => { Object.assign(C, saved); });
}

/** Branche `routes` : les systèmes débranchés (villages qui suivent, encerclement, mur, ban, remparts, caserne, engin)
 *  restent dans le code ; leurs tests les rebranchent, sans le réseau de routes (ancien modèle). À appeler en tête de
 *  fichier ; rétablis après chaque test. */
/** Ancienne échelle des effectifs (avant le changement d'échelle des routes, Paul 2026-12-15 : 1 homme d'aujourd'hui
 *  en vaut 5 d'avant), pour les tests de l'ancien modèle (lieux, colonnes, bot des lieux). */
export function legacyScale() {
  const K = CONFIG.lieux.kinds;
  const old = {
    village: { production: 0.5, cap: 60, neutral: 10 }, fort: { cap: 300, neutral: 40 }, castle: { production: 1.5, cap: 250 },
    startGarrison: 30, speedBySize: CONFIG.army.speedBySize, buckets: [20, 50, 100, 200, 500, 1000, 2000],
  };
  let saved: typeof old | null = null;
  beforeEach(() => {
    saved = {
      village: { production: K.village.production, cap: K.village.cap, neutral: K.village.neutral }, fort: { cap: K.fort.cap, neutral: K.fort.neutral },
      castle: { production: K.castle.production, cap: K.castle.cap }, startGarrison: CONFIG.lieux.startGarrison,
      speedBySize: CONFIG.routes.speedBySize, buckets: CONFIG.fog.buckets,
    };
    apply(old);
  });
  afterEach(() => { if (saved) apply(saved); });
  function apply(v: typeof old) {
    Object.assign(K.village, v.village); Object.assign(K.fort, v.fort); Object.assign(K.castle, v.castle);
    CONFIG.lieux.startGarrison = v.startGarrison; CONFIG.routes.speedBySize = v.speedBySize; CONFIG.fog.buckets = v.buckets;
  }
}

export function legacySystems() {
  legacyScale();
  const L = CONFIG.lieux, saved = {
    routes: CONFIG.routes.enabled, rally: L.rally.enabled, encircle: L.encircle.enabled, wall: L.wall.enabled, ban: L.ban.enabled,
    engine: L.engine.enabled, remparts: L.structures.remparts.enabled, caserne: L.structures.caserne.enabled,
  };
  const set = (on: boolean, v = saved) => {
    CONFIG.routes.enabled = on ? false : v.routes;
    L.rally.enabled = on || v.rally; L.encircle.enabled = on || v.encircle; L.wall.enabled = on || v.wall; L.ban.enabled = on || v.ban;
    L.engine.enabled = on || v.engine; L.structures.remparts.enabled = on || v.remparts; L.structures.caserne.enabled = on || v.caserne;
  };
  beforeEach(() => set(true));
  afterEach(() => set(false));
}

/** Partie montée par `createGame` : joue le placement (bots compris) jusqu'au début de la partie. */
export function playPlacement(g: Game) {
  while (g.match.world.phase === 'placement') { g.runner.tick(); g.match.step(); }
}

/**
 * Pour les tests de règles qui ne portent pas sur l'or : pas d'entretien ni de recrutement payant, trésor sans plafond
 * (les joueurs de test ont 10 000 or). À appeler en tête de fichier ; les réglages sont rétablis après chaque test.
 */
export function freeEconomy() {
  const E = CONFIG.economy;
  const saved = { upkeep: E.upkeep, recruitCost: E.recruitCost, treasuryPerCastle: E.treasuryPerCastle };
  beforeEach(() => { E.upkeep = 0; E.recruitCost = 0; E.treasuryPerCastle = [1e9, 1e9, 1e9]; });
  afterEach(() => { Object.assign(E, saved); });
}

// Les tests de règles gardent la grande carte (4800) : leurs scénarios sont posés à des coordonnées fixes.
CONFIG.world.size = 4800;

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
  const m = new Match(7, castles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), terrain, { neutrals: false, spots: castles.map(([x, y]) => ({ x, y })) });
  m.world.resources = []; // ressources spéciales : posées par chaque test qui en a besoin
  castles.forEach(([x, y], i) => m.queueCommand(`p${i}`, { t: 'placeCastle', x, y }));
  m.step();
  m.world.tick = m.world.placementEnds - 1;
  m.step();
  for (const p of m.world.players.values()) p.gold = 10000;
  m.world.truceEnds = 0; // pas de trêve dans les tests (un test dédié la vérifie)
  m.world.castleTruceEnds = 0;
  return m;
}

/** Ville libre de test (garnison donnée). */
export function testTown(m: Match, kind: TownKind, x: number, y: number, garrison: number) {
  return addTown(m.world, { x, y, kind, garrison, r: townRadius(kind) });
}

export const run = (m: Match, seconds: number) => {
  for (let i = 0; i < seconds * CONFIG.tickRate; i++) m.step();
};
