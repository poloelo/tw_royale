// Refonte « Lieux, colonnes et châteaux », étape 4 (docs/rework.md, règle 5) : l'engin de siège, sur des petites
// situations construites à la main (terrain plat, sans neutres tirés au hasard).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, buildView, columnSpeed, type Building, type GameEvent, type PlayerId } from '../src';
import { flatTerrain, run, legacySystems } from './helpers';

legacySystems();

const E = CONFIG.lieux.engine;

function lieuxMatch() {
  const m = new Match(7, [{ id: 'p0', name: 'P0', isBot: false }, { id: 'p1', name: 'P1', isBot: false }], flatTerrain(), {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3600, y: 3600 }],
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  return m;
}
const castleOf = (m: Match, pid: PlayerId) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const errorOf = (m: Match, pid: PlayerId) => m.world.events.find((e) => e.e === 'error' && e.player === pid);
/** Avance jusqu'à ce que l'engin soit disponible. */
const toEngineTime = (m: Match) => { m.world.tick = m.world.placementEnds + E.from * CONFIG.tickRate; };
/** Joue jusqu'à un événement ; renvoie celui-ci. */
function until(m: Match, pred: (e: GameEvent) => boolean, seconds = 60): GameEvent | undefined {
  for (let i = 0; i < seconds * CONFIG.tickRate; i++) {
    m.step();
    const e = m.world.events.find(pred);
    if (e) return e;
  }
  return undefined;
}
function readyEngine(m: Match): Building {
  const c = castleOf(m, 'p0');
  c.garrison = 200;
  toEngineTime(m);
  m.queueCommand('p0', { t: 'engine', at: c.id });
  m.step();
  run(m, E.buildSeconds + 1);
  expect(c.engine).toBe(0);
  return c;
}


// Ces scénarios attaquent des villages tenus par un royaume : la règle des villages qui suivent leur seigneur
// (`lieux.rally`, testée dans lieux-ralliement) est coupée ici pour qu'ils gardent leur sens.
let rallyKinds = CONFIG.lieux.rally.kinds;
beforeAll(() => { rallyKinds = CONFIG.lieux.rally.kinds; CONFIG.lieux.rally.kinds = []; });
afterAll(() => { CONFIG.lieux.rally.kinds = rallyKinds; });

describe('engin de siège', () => {
  it('pas avant la 10e minute ; ensuite, le coût est pris dans la garnison et il faut attendre le chantier', () => {
    const m = lieuxMatch();
    const c = castleOf(m, 'p0');
    c.garrison = 200;
    m.queueCommand('p0', { t: 'engine', at: c.id });
    m.step();
    expect(errorOf(m, 'p0')).toBeDefined();
    expect(c.engine).toBeNull();
    toEngineTime(m);
    const before = c.garrison;
    m.queueCommand('p0', { t: 'engine', at: c.id });
    m.step();
    expect(errorOf(m, 'p0')).toBeUndefined();
    expect(c.garrison).toBeLessThan(before - E.cost + 1);
    expect(c.engine).toBeGreaterThan(0);
    // un seul par château à la fois
    m.queueCommand('p0', { t: 'engine', at: c.id });
    m.step();
    expect(errorOf(m, 'p0')).toBeDefined();
    const built = until(m, (e) => e.e === 'built' && e.kind === 'engine', E.buildSeconds + 2);
    expect(built).toBeDefined();
    expect(c.engine).toBe(0);
    expect(m.world.stats.engines.built).toBe(1);
  });

  it('il part avec la colonne, la ralentit, et tout le monde la voit', () => {
    const m = lieuxMatch();
    const c = readyEngine(m);
    const v = addLieu(m.world, 'p1', 'village', 1500, 600);
    m.queueCommand('p0', { t: 'levy', from: [c.id], pct: 50, target: { t: 'building', id: v.id }, engine: true });
    m.step();
    const a = [...m.world.armies.values()].find((x) => x.owner === 'p0')!;
    expect(a.engine).toBe(true);
    expect(c.engine).toBeNull();
    expect(m.world.events.some((e) => e.e === 'engineOut')).toBe(true);
    const plain = columnSpeed(m.world, { ...a, engine: false });
    expect(columnSpeed(m.world, a)).toBeCloseTo(plain * E.slow);
    // p1 la voit, même hors de sa vision, avec le point visé
    const seen = buildView(m.world, 'p1').armies.find((x) => x.id === a.id);
    expect(seen?.engine).toEqual({ tx: Math.round(v.x), ty: Math.round(v.y) });
  });

  it('à l’arrivée, il abat tous les remparts et tue 30 % de la garnison avant la bataille', () => {
    const m = lieuxMatch();
    const c = readyEngine(m);
    const v = addLieu(m.world, 'p1', 'village', 1000, 600);
    v.structures[0] = { kind: 'remparts', level: 2, next: 0, left: 0 };
    v.garrison = 60;
    m.queueCommand('p0', { t: 'levy', from: [c.id], pct: 100, target: { t: 'building', id: v.id }, engine: true });
    let g = v.garrison;
    const strike = until(m, (e) => { if (e.e !== 'engineStrike') g = v.garrison; return e.e === 'engineStrike'; });
    expect(strike).toMatchObject({ e: 'engineStrike', id: v.id, walls: 2, killed: Math.floor(g * E.kill) });
    expect(v.structures[0]).toBeNull();
    expect(m.world.stats.engines.arrived).toBe(1);
    expect([...m.world.armies.values()].some((a) => a.engine)).toBe(false);
  });

  it('il est détruit avec sa colonne', () => {
    const m = lieuxMatch();
    const c = readyEngine(m);
    const v = addLieu(m.world, 'p1', 'ville', 1000, 600);
    v.garrison = 160;
    c.garrison = 20;
    m.queueCommand('p0', { t: 'levy', from: [c.id], pct: 50, target: { t: 'building', id: v.id }, engine: true });
    // il frappe la ville, puis la colonne (10 hommes) périt : l'engin est déjà consommé
    expect(until(m, (e) => e.e === 'engineStrike')).toBeDefined();
    // une autre : interceptée en route et battue, son engin est perdu
    const m2 = lieuxMatch();
    const c2 = readyEngine(m2);
    const far = addLieu(m2.world, 'p1', 'village', 2500, 600);
    const guard = addLieu(m2.world, 'p1', 'ville', 1200, 900);
    guard.garrison = 150;
    c2.garrison = 20;
    m2.queueCommand('p0', { t: 'levy', from: [c2.id], pct: 50, target: { t: 'building', id: far.id }, engine: true });
    m2.step();
    const col = [...m2.world.armies.values()].find((a) => a.owner === 'p0')!;
    m2.queueCommand('p1', { t: 'levy', from: [guard.id], pct: 100, target: { t: 'army', id: col.id } });
    const lost = until(m2, (e) => e.e === 'engineLost', 60);
    expect(lost).toBeDefined();
    expect(m2.world.stats.engines.lost).toBe(1);
    expect(m2.world.stats.engines.arrived).toBe(0);
  });

  it('un château pris perd l’engin qui l’attendait', () => {
    const m = lieuxMatch();
    const c = readyEngine(m);
    const v = addLieu(m.world, 'p1', 'ville', 1000, 600);
    v.garrison = 160;
    c.garrison = 5;
    m.queueCommand('p1', { t: 'levy', from: [v.id], pct: 100, target: { t: 'building', id: c.id } });
    expect(until(m, (e) => e.e === 'lieuTaken' && e.id === c.id)).toBeDefined();
    expect(c.engine).toBeNull();
  });
});
