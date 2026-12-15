// Partie personnalisée (bac à sable, `custom.ts`) : chaque option change une clé de CONFIG pour une partie seulement ;
// par défaut, la partie est exactement la partie normale.
import { afterEach, describe, expect, it } from 'vitest';
import {
  CONFIG, CONFIG_DEFAULTS, CUSTOM_OPTIONS, Match, addLieu, applyCommand, applyCustomConfig, buildEngine, callBan, cleanCustom, createGame,
  customChanges, customFromJson, customFromUrl, customToJson, customToUrl, defaultValue, followsInfluence, getPath, markTerritoryDirty,
  offerNap, resetConfig, stepEncirclement, stepLieux, type CustomSettings, type Game,
} from '../src';
import { flatTerrain } from './helpers';

// les scénarios sur terrain plat gardent la grande carte des tests de règles (helpers)
const SIZE = CONFIG.world.size;
afterEach(() => { resetConfig(); CONFIG.world.size = SIZE; });

/** Anciennes sections de CONFIG (systèmes débranchés) : aucune option n'y touche. */
const OLD = ['economy', 'trade', 'convoys', 'carts', 'castle', 'castles', 'reserve', 'villages', 'siege', 'conquest', 'loot', 'domination', 'score',
  'pacts', 'towns', 'tower', 'castleDefense', 'diplomacy', 'truce', 'placement', 'resources', 'power', 'territory', 'buildings'];

describe('catalogue des options', () => {
  it('chaque option désigne une clé de CONFIG du bon type, avec sa valeur par défaut dans ses bornes', () => {
    const keys = new Set<string>();
    for (const o of CUSTOM_OPTIONS) {
      expect(keys.has(o.key), o.key).toBe(false);
      keys.add(o.key);
      const v = getPath(CONFIG_DEFAULTS, o.key);
      expect(v, o.key).not.toBeUndefined();
      expect(o.label.length, o.key).toBeGreaterThan(0);
      expect(o.tip.trim().endsWith('.'), `${o.key} : une phrase`).toBe(true);
      if (o.kind === 'number') {
        expect(typeof v, o.key).toBe('number');
        expect(v as number, o.key).toBeGreaterThanOrEqual(o.min!);
        expect(v as number, o.key).toBeLessThanOrEqual(o.max!);
        if (o.int) expect(Number.isInteger(v), o.key).toBe(true);
      } else if (o.kind === 'bool') expect(typeof v, o.key).toBe('boolean');
      else if (o.kind === 'choice') expect(o.choices!.map((c) => c.value), o.key).toContain(v);
      else {
        expect(Array.isArray(v), o.key).toBe(true);
        for (const x of v as string[]) expect(o.choices!.map((c) => c.value), o.key).toContain(x);
      }
    }
  });

  it('aucune option ne touche aux anciens systèmes', () => {
    for (const o of CUSTOM_OPTIONS) expect(OLD, o.key).not.toContain(o.key.split('.')[0]);
  });

  it('les réglages par défaut ne changent rien : aucune option changée', () => {
    const all: CustomSettings = { v: 1, config: Object.fromEntries(CUSTOM_OPTIONS.map((o) => [o.key, defaultValue(o.key)])) };
    expect(cleanCustom(all).custom.config).toEqual({});
    expect(customChanges(all)).toEqual([]);
  });
});

describe('réglages d’une partie', () => {
  it('une option change CONFIG ; la partie suivante (ou resetConfig) revient à la partie normale, objets compris', () => {
    const bots = CONFIG.lieux.bots.normal, kinds = CONFIG.lieux.rally.kinds;
    applyCustomConfig({ v: 1, config: { 'lieux.startGarrison': 77, 'lieux.bots.normal.margin': 2, 'army.speedBySize.3.1': 1.4, 'lieux.rally.kinds': ['village', 'bourg'] } });
    expect(CONFIG.lieux.startGarrison).toBe(77);
    expect(CONFIG.lieux.bots.normal.margin).toBe(2);
    expect(CONFIG.army.speedBySize[3]).toEqual([50, 1.4]);
    expect(CONFIG.lieux.rally.kinds).toEqual(['village', 'bourg']);
    expect(CONFIG.lieux.bots.normal).toBe(bots); // même objet : le bot garde sa référence
    applyCustomConfig({ v: 1, config: { 'lieux.truce': 30 } });
    expect(CONFIG.lieux.startGarrison).toBe(CONFIG_DEFAULTS.lieux.startGarrison);
    expect(CONFIG.lieux.truce).toBe(30);
    resetConfig();
    expect(CONFIG).toEqual(CONFIG_DEFAULTS);
    expect(CONFIG.lieux.bots.normal).toBe(bots);
    expect(CONFIG.lieux.rally.kinds).toEqual(kinds);
  });

  it('valeurs bornées et arrondies, clés inconnues ignorées', () => {
    const { custom, ignored } = cleanCustom({ v: 1, config: {
      'lieux.startGarrison': 99999, 'lieux.perPlayer': 4.6, 'economy.startGold': 5, 'lieux.truce': 'abc', 'lieux.castleTaken.becomes': 'castle',
      'lieux.raise.kinds': ['ville', 'rien', 'village'], 'lieux.rally.enabled': true,
    } as unknown as Record<string, number> });
    expect(custom.config).toEqual({ 'lieux.startGarrison': 500, 'lieux.perPlayer': 5, 'lieux.raise.kinds': ['village', 'ville'], 'lieux.rally.enabled': true });
    expect(ignored.sort()).toEqual(['economy.startGold', 'lieux.castleTaken.becomes', 'lieux.truce']);
  });

  it('texte et lien : on retrouve exactement les mêmes réglages', () => {
    const c: CustomSettings = { v: 1, name: 'Mes réglages « été »', config: { 'lieux.truce': 60, 'lieux.diplomacy.enabled': false, 'lieux.rally.kinds': [] },
      difficulties: ['hard', null, 'easy'], placement: false, game: { map: 'archipel', seed: 12, bots: 7, difficulty: 'normal' } };
    expect(customFromJson(customToJson(c)).custom).toEqual(c);
    const url = customToUrl(c);
    expect(url).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(customFromUrl(url).custom).toEqual(c);
    expect(() => customFromJson('pas du json')).toThrow();
  });

  it('liste des options changées, pour l’écran de fin et le journal', () => {
    const ch = customChanges({ v: 1, config: { 'lieux.kinds.ville.cap': 200, 'lieux.ban.enabled': true }, placement: false, difficulties: [null, 'hard'] });
    expect(ch.map((c) => c.label)).toEqual(['Villes · Plafond', 'Ban', 'Départ · Placement imposé', 'Bots · Difficulté du rival 2']);
    expect(ch[0]).toMatchObject({ value: '200 h', def: '160 h' });
    expect(ch[1]).toMatchObject({ value: 'oui', def: 'non' }); // branche routes : le ban est débranché
  });
});

describe('interrupteurs des systèmes', () => {
  /** Deux joueurs sur terrain plat, sans neutres ni trêve. */
  function duel() {
    const m = new Match(5, [{ id: 'p0', name: 'P0', isBot: false }, { id: 'p1', name: 'P1', isBot: false }], flatTerrain(), {
      neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3600, y: 3600 }],
    });
    m.world.truceEnds = 0;
    m.world.castleTruceEnds = 0;
    m.world.tick = 3600 * CONFIG.tickRate; // engins et ban disponibles
    return m;
  }
  const castle = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
  const off = (key: string) => applyCustomConfig({ v: 1, config: { [key]: false } });

  it('villages qui suivent leur seigneur : coupé, un village d’un royaume se prend en bataille', () => {
    // branche routes : ces systèmes sont débranchés par défaut ; on les rebranche pour vérifier l'interrupteur
    applyCustomConfig({ v: 1, config: { 'lieux.rally.enabled': true } });
    expect(followsInfluence({ kind: 'village', owner: 'p0' })).toBe(true);
    off('lieux.rally.enabled');
    expect(followsInfluence({ kind: 'village', owner: 'p0' })).toBe(false);
    const m = duel();
    const v = addLieu(m.world, 'p1', 'village', 1000, 600);
    castle(m, 'p0').garrison = 200;
    expect(applyCommand(m.world, 'p0', { t: 'levy', from: [castle(m, 'p0').id], pct: 50, target: { t: 'building', id: v.id } })).toBeNull();
  });

  it('désertion : coupée, un lieu au-dessus de son plafond garde ses hommes', () => {
    const run = () => {
      const m = duel();
      const c = castle(m, 'p0');
      c.garrison = CONFIG.lieux.kinds.castle.cap + 100;
      for (let i = 0; i < 10; i++) stepLieux(m.world, 1);
      return c.garrison;
    };
    expect(run()).toBeLessThan(CONFIG.lieux.kinds.castle.cap + 100);
    off('lieux.desertion.enabled');
    expect(run()).toBe(CONFIG.lieux.kinds.castle.cap + 100);
  });

  it('encerclement : coupé, un lieu entouré de terres ennemies n’est pas encerclé', () => {
    // branche routes : ces systèmes sont débranchés par défaut ; on les rebranche pour vérifier l'interrupteur
    applyCustomConfig({ v: 1, config: { 'lieux.encircle.enabled': true } });
    const ring = () => {
      const m = duel();
      const v = addLieu(m.world, 'p0', 'village', 2000, 2000);
      v.garrison = 50; // vide, il tomberait aussitôt
      for (let k = 0; k < 8; k++) addLieu(m.world, 'p1', 'village', 2000 + Math.cos((k / 8) * Math.PI * 2) * 350, 2000 + Math.sin((k / 8) * Math.PI * 2) * 350);
      markTerritoryDirty(m.world);
      m.world.tick = 0;
      stepEncirclement(m.world, 1 / CONFIG.tickRate);
      return v.encircled?.by ?? null;
    };
    expect(ring()).toBe('p1');
    off('lieux.encircle.enabled');
    expect(ring()).toBeNull();
  });

  it('remparts, caserne, mur, ban, engin, diplomatie : coupés, l’ordre est refusé', () => {
    // branche routes : ces systèmes sont débranchés par défaut ; on les rebranche pour vérifier l'interrupteur
    applyCustomConfig({ v: 1, config: { 'lieux.structures.remparts.enabled': true, 'lieux.structures.caserne.enabled': true, 'lieux.wall.enabled': true, 'lieux.ban.enabled': true, 'lieux.engine.enabled': true } });
    const tryAll = () => {
      const m = duel(), c = castle(m, 'p0');
      c.garrison = 250;
      return {
        remparts: applyCommand(m.world, 'p0', { t: 'structure', at: c.id, slot: 0, kind: 'remparts' }),
        caserne: applyCommand(m.world, 'p0', { t: 'structure', at: c.id, slot: 1, kind: 'caserne' }),
        wall: applyCommand(m.world, 'p0', { t: 'wall', cells: [] }),
        ban: callBan(m.world, 'p0', c.id, { t: 'building', id: castle(m, 'p1').id }),
        engine: buildEngine(m.world, 'p0', c.id),
        nap: offerNap(m.world, 'p0', 'p1'),
      };
    };
    const on = tryAll();
    expect(on.remparts).toBeNull();
    expect(on.caserne).toBeNull();
    expect(on.engine).toBeNull();
    expect(on.nap).toBeNull();
    applyCustomConfig({ v: 1, config: Object.fromEntries(['remparts', 'caserne'].map((k) => [`lieux.structures.${k}.enabled`, false])
      .concat(['wall', 'ban', 'engine', 'diplomacy'].map((k) => [`lieux.${k}.enabled`, false]))) });
    const offs = tryAll();
    expect(offs.remparts).toMatch(/pas dans cette partie/);
    expect(offs.caserne).toMatch(/pas dans cette partie/);
    expect(offs.wall).toMatch(/Pas de mur/);
    expect(offs.ban).toMatch(/Pas de ban/);
    expect(offs.engine).toMatch(/Pas d’engin/);
    expect(offs.nap).toMatch(/Pas de diplomatie/);
  });
});

describe('montage de la partie', () => {
  it('difficulté de chaque bot et placement imposé', () => {
    const g = createGame({ seed: 4, bots: 4, map: 'continent', difficulty: 'normal',
      custom: { v: 1, config: { 'lieux.startGarrison': 55 }, difficulties: ['hard', null, 'easy'], placement: false } });
    expect(g.bots.map((b) => b.difficulty)).toEqual(['hard', 'normal', 'easy', 'normal']);
    expect(g.match.world.phase).toBe('play'); // pas de phase de placement : chacun a déjà son château
    for (const p of g.match.world.players.values()) expect(g.match.world.buildings.get(p.castleId!)!.garrison).toBe(55);
    expect(g.changes.map((c) => c.key)).toEqual(['lieux.startGarrison', 'placement', 'difficulties.0', 'difficulties.2']);
  });

  it('avec les réglages par défaut, une partie personnalisée donne exactement la partie normale (même graine)', () => {
    /** Tout l'état qui compte, après 7 min de partie : lieux, colonnes, batailles, royaumes, statistiques.
     *  `observe` : on regarde la partie toutes les 10 s comme l'observation du client (vision totale, garnisons
     *  exactes, état d'esprit des bots), ce qui ne doit rien y changer. */
    const play = (g: Game, observe = false) => {
      const w = g.match.world;
      while (w.tick < 7 * 60 * CONFIG.tickRate && w.phase !== 'over') {
        g.runner.tick(); g.match.step();
        if (observe && w.tick % (10 * CONFIG.tickRate) === 0) {
          for (const b of g.bots) { g.match.viewFor(b.id, [], { reveal: true, exact: true }); b.observed(); }
        }
      }
      return JSON.stringify({
        tick: w.tick, size: CONFIG.world.size,
        lieux: [...w.buildings.values()].map((b) => [b.id, b.kind, b.owner, b.garrison, b.structures]),
        armies: [...w.armies.values()].map((a) => [a.id, a.owner, a.count, a.x, a.y]),
        battles: [...w.battles.keys()],
        players: [...w.players.values()].map((p) => [p.id, p.alive, p.betrayals, [...p.naps]]),
        walls: [...w.walls.values()].map((x) => [x.id, x.owner, x.cells]),
        stats: w.stats,
      });
    };
    const opts = { seed: 6, bots: 8, map: 'fleuve' as const, difficulty: 'normal' as const };
    const normal = play(createGame(opts));
    const all: CustomSettings = { v: 1, config: Object.fromEntries(CUSTOM_OPTIONS.map((o) => [o.key, defaultValue(o.key)])),
      difficulties: Array(8).fill('normal'), placement: true };
    const g = createGame({ ...opts, custom: all });
    expect(g.changes).toEqual([]);
    expect(play(g, true)).toBe(normal);
    // observation : hors de vue, la garnison d'un lieu d'un royaume est inconnue, sauf avec « garnisons exactes »
    // un bot encore en vie (un royaume éliminé voit toute la carte)
    const id = g.bots.find((b) => g.match.world.players.get(b.id)?.alive)!.id;
    expect(g.match.viewFor(id).buildings.some((b) => b.stale)).toBe(true);
    expect(g.match.viewFor(id, [], { exact: true }).buildings.some((b) => b.stale)).toBe(false);
  }, 120_000);
});
