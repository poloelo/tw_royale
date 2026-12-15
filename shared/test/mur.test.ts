// Mur de frontière (Paul, 2026-12-12, `lieux.wall`) : peint sur les cases de sa frontière d'influence, payé en hommes
// par ses lieux les plus proches ; achevé, personne ne passe, ni son maître ni l'ennemi, et l'influence ennemie ne le
// franchit pas ; l'ennemi y ouvre une brèche, un homme perdu par point de solidité ; son maître le rase quand il veut ;
// une case qui n'est plus à lui s'écroule.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, T, addLieu, breachAt, buildView, columnPath, frontierCell, markTerritoryDirty, terrainBlocked, territory, wallCellHp, wallCost, type PlayerId } from '../src';
import { flatTerrain, run, legacySystems } from './helpers';

legacySystems();

/** Un lac de x = 700 à 900, coupé par un passage de y = 2300 à 2500 ; p0 à l'ouest, p1 à l'est, tout près. */
function match(second = false) {
  const c = 20;
  const terrain = flatTerrain((i, j) => {
    const x = (i + 0.5) * c, y = (j + 0.5) * c;
    // `second` : un autre passage, loin au nord (y = 1000 à 1200)
    return x > 700 && x < 900 && (y < 2300 || y > 2500) && !(second && y > 1000 && y < 1200) ? T.lake : undefined;
  });
  const castles: [number, number][] = [[550, 2400], [1150, 2400], [2400, 600]];
  const m = new Match(7, castles.map((_, i) => ({ id: `p${i}`, name: `P${i}`, isBot: false })), terrain, {
    neutrals: false, spots: castles.map(([x, y]) => ({ x, y })),
  });
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  return m;
}
const castleOf = (m: Match, pid: PlayerId) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const errors = (m: Match, pid: PlayerId) => m.world.events.filter((e) => e.e === 'error' && e.player === pid).map((e) => (e as { msg: string }).msg);
const P = () => CONFIG.lieux.wall;
/** Cases de la frontière de p0 qui touchent p1 (le passage). */
function facing(m: Match): number[] {
  const t = territory(m.world), n = t.n, o1 = t.ids.indexOf('p1'), blocked = terrainBlocked(m.world.terrain);
  const out: number[] = [];
  for (let c = 0; c < n * n; c++) {
    if (!frontierCell(t, blocked, 'p0', c)) continue;
    const i = c % n, j = Math.floor(c / n);
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => t.owner[(j + dj) * n + i + di] === o1)) out.push(c);
  }
  return out;
}
/** Le mur qui ferme le passage, peint par p0 et achevé. */
function closed(second = false) {
  const m = match(second);
  const c = castleOf(m, 'p0');
  c.garrison = 200;
  run(m, 1);
  const cells = facing(m);
  m.queueCommand('p0', { t: 'wall', cells });
  m.step();
  expect(errors(m, 'p0')).toEqual([]);
  run(m, P().buildSeconds + 1);
  const w = [...m.world.walls.values()][0];
  expect(w.buildLeft).toBe(0);
  return { m, c, w, cells };
}

describe('mur de frontière', () => {
  it('se peint sur sa frontière, payé par ses lieux proches, vu de tous', () => {
    const m = match();
    const c = castleOf(m, 'p0');
    c.garrison = 200;
    run(m, 1);
    const t = territory(m.world);
    const inside = Math.floor(2400 / t.cell) * t.n + Math.floor(550 / t.cell);
    m.queueCommand('p0', { t: 'wall', cells: [inside, inside + 1] });
    m.step();
    expect(errors(m, 'p0')).toContain('Un mur se pose sur votre frontière');
    const cells = facing(m);
    expect(cells.length).toBeGreaterThanOrEqual(3);
    const g = c.garrison;
    m.queueCommand('p0', { t: 'wall', cells });
    m.step();
    expect(m.world.walls.size).toBe(1);
    expect(Math.round(g - c.garrison)).toBe(wallCost(cells.length));
    m.queueCommand('p0', { t: 'wall', cells });
    m.step();
    expect(errors(m, 'p0')).toContain('Cette frontière est déjà murée');
    const v = buildView(m.world, 'p1').walls[0];
    expect(v.cells).toEqual(cells);
    expect(v.hp.every((h) => h === wallCellHp())).toBe(true);
  });

  it('achevé, il bloque son maître ; rasé, on repasse', () => {
    const { m, c, w } = closed();
    const b = addLieu(m.world, 'p0', 'bourg', 1500, 2400);
    markTerritoryDirty(m.world);
    m.queueCommand('p0', { t: 'levy', from: [c.id], pct: 25, target: { t: 'building', id: b.id } });
    m.step();
    expect(errors(m, 'p0')).toContain('Cible inaccessible');
    m.queueCommand('p0', { t: 'razeWall', id: w.id });
    m.step();
    expect(m.world.walls.size).toBe(0);
    m.queueCommand('p0', { t: 'levy', from: [c.id], pct: 25, target: { t: 'building', id: b.id } });
    m.step();
    expect([...m.world.armies.values()].some((a) => !a.dead && a.owner === 'p0')).toBe(true);
    expect(m.world.stats.walls?.razed).toBe(1);
  });

  it('une colonne ennemie y ouvre une brèche : un homme par point, puis passe', () => {
    const { m, c } = closed();
    const e = castleOf(m, 'p1');
    e.garrison = 400;
    c.garrison = 5;
    m.queueCommand('p1', { t: 'levy', from: [e.id], pct: 100, target: { t: 'building', id: c.id } });
    m.step();
    const a = [...m.world.armies.values()].find((o) => !o.dead && o.owner === 'p1')!;
    const sent = a.count;
    let breached = false, after = 0;
    for (let k = 0; k < 200 * CONFIG.tickRate && !(m.world.stats.walls?.breached); k++) {
      m.step();
      if (a.breach) { breached = true; after = a.count; }
    }
    expect(breached).toBe(true);
    expect(m.world.stats.walls?.breached).toBe(1);
    const lost = sent - a.count;
    expect(lost).toBeGreaterThanOrEqual(wallCellHp() - 1);
    expect(lost).toBeLessThanOrEqual(wallCellHp() * 3 + 1);
    expect(after).toBeLessThan(sent);
    run(m, 30);
    expect(c.owner).toBe('p1');
  });

  it('l’influence ennemie ne le franchit pas', () => {
    const control = match();
    run(control, 1);
    addLieu(control.world, 'p1', 'ville', 950, 2400);
    markTerritoryDirty(control.world);
    const behind = (mm: Match) => {
      const t = territory(mm.world);
      return t.ids[t.owner[Math.floor(2400 / t.cell) * t.n + Math.floor(760 / t.cell)]];
    };
    expect(behind(control)).toBe('p1');
    const { m } = closed();
    addLieu(m.world, 'p1', 'ville', 950, 2400);
    markTerritoryDirty(m.world);
    expect(behind(m)).toBe('p0');
  });

  it('s’écroule quand ses terres ne sont plus à son maître', () => {
    const { m, c } = closed();
    c.owner = 'p2';
    markTerritoryDirty(m.world);
    run(m, 1);
    expect(m.world.walls.size).toBe(0);
    expect(m.world.stats.walls?.lost).toBe(1);
  });

  // P1 (Paul, 2026-12-14) : une colonne trop petite pour percer le mur ne s'y jette pas
  it('une colonne trop petite pour la brèche s’arrête à son pied, sans perte, et repart quand le mur tombe', () => {
    const { m, c, w } = closed();
    const e = castleOf(m, 'p1');
    const need = breachAt(territory(m.world), w, 800, 2400).need;
    expect(need).toBeGreaterThan(wallCellHp());
    e.garrison = need - 5;
    c.garrison = 5;
    m.queueCommand('p1', { t: 'levy', from: [e.id], pct: 100, target: { t: 'building', id: c.id } });
    m.step();
    expect(errors(m, 'p1')).toEqual([]);
    const a = [...m.world.armies.values()].find((o) => !o.dead && o.owner === 'p1')!;
    const sent = a.count;
    run(m, 40);
    expect(a.dead).toBe(false);
    expect(a.count).toBe(sent);
    expect(a.breach ?? null).toBeNull();
    expect(a.wallStop?.need).toBeGreaterThanOrEqual(sent);
    expect(a.path.length).toBe(0);
    expect(buildView(m.world, 'p1').armies.find((o) => o.id === a.id)?.wallStop).toBe(a.wallStop!.need);
    // le mur rasé, elle reprend sa route et prend le château
    const x0 = a.x;
    m.queueCommand('p0', { t: 'razeWall', id: w.id });
    run(m, 20);
    expect(a.wallStop ?? null).toBeNull();
    expect(a.battle !== null || a.dead || a.x < x0 - 150).toBe(true);
    expect(m.world.battles.size + (a.dead ? 1 : 0)).toBeGreaterThan(0);
  });

  it('une colonne trop petite prend un autre passage ; une grosse passe par le mur', () => {
    const { m, c, w } = closed(true);
    const e = castleOf(m, 'p1');
    // le trajet passe-t-il par le passage du sud (celui du mur) ?
    const crosses = (p: { x: number; y: number }[] | null) => {
      if (!p) return false;
      for (let k = 1; k < p.length; k++) for (let s = 0; s <= 20; s++) {
        const x = p[k - 1].x + ((p[k].x - p[k - 1].x) * s) / 20, y = p[k - 1].y + ((p[k].y - p[k - 1].y) * s) / 20;
        if (x > 700 && x < 900 && y > 2200) return true;
      }
      return false;
    };
    const need = breachAt(territory(m.world), w, 800, 2400).need;
    expect(crosses(columnPath(m.world, 'p1', e, c, need - 1))).toBe(false);
    // un détour plus court que `enemyPathSeconds` de marche : la grosse colonne aussi le prendrait ; sans détour, elle perce
    const save = P().enemyPathSeconds;
    (CONFIG.lieux.wall as { enemyPathSeconds: number }).enemyPathSeconds = 1;
    try { expect(crosses(columnPath(m.world, 'p1', e, c, 1000))).toBe(true); } finally { (CONFIG.lieux.wall as { enemyPathSeconds: number }).enemyPathSeconds = save; }
    // en jeu : la petite colonne contourne, sans perte
    e.garrison = need - 5;
    m.queueCommand('p1', { t: 'levy', from: [e.id], pct: 100, target: { t: 'building', id: c.id } });
    m.step();
    const a = [...m.world.armies.values()].find((o) => !o.dead && o.owner === 'p1')!;
    let hit = false;
    for (let k = 0; k < 30 * CONFIG.tickRate; k++) { m.step(); if (a.breach || a.wallStop) hit = true; }
    expect(hit).toBe(false);
    expect(crosses([a, ...a.path])).toBe(false);
  });

  it('réglage décoché : la petite colonne se jette sur le mur', () => {
    const save = P().smallAvoid;
    (CONFIG.lieux.wall as { smallAvoid: boolean }).smallAvoid = false;
    try {
      const { m, c } = closed();
      const e = castleOf(m, 'p1');
      e.garrison = 30;
      c.garrison = 5;
      m.queueCommand('p1', { t: 'levy', from: [e.id], pct: 100, target: { t: 'building', id: c.id } });
      m.step();
      const a = [...m.world.armies.values()].find((o) => !o.dead && o.owner === 'p1')!;
      run(m, 40);
      expect(a.dead).toBe(true);
    } finally {
      (CONFIG.lieux.wall as { smallAvoid: boolean }).smallAvoid = save;
    }
  });
});
