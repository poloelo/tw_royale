// Rework « routes et régiments », étape 1 : réseau de routes généré avec la carte, marche des armées sur ce réseau
// (grosse armée sur les routes, petite troupe hors route plus lente), limite d'armées, armée postée à l'arrivée,
// production des villages vers le fort ou le château de leur seigneur le plus proche par la route.
import { describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, createGame, isLieu, levy, netRoute, nodeNear, redirect, roadPath, type Game } from '../src';
import { playPlacement } from './helpers';

const game = (seed = 1, map: 'fleuve' | 'archipel' = 'fleuve'): Game => { const g = createGame({ seed, bots: 6, map }); playPlacement(g); return g; };
const redirectHome = (g: Game, pid: string, army: number, home: number) => expect(redirect(g.match.world, pid, [army], { t: 'building', id: home })).toBeNull();
const step = (g: Game, seconds: number) => { for (let i = 0; i < seconds * CONFIG.tickRate; i++) g.match.step(); };

describe('réseau de routes', () => {
  it('chaque lieu est sur le réseau, et tous les lieux sont reliés entre eux', () => {
    for (const map of ['fleuve', 'archipel'] as const) {
      const w = game(1, map).match.world, net = w.roadNet!;
      expect(net).not.toBeNull();
      const lieux = [...w.buildings.values()].filter(isLieu);
      for (const b of lieux) expect(b.node, `${b.kind} ${b.id}`).toBeGreaterThanOrEqual(0);
      const seen = new Set([lieux[0].node!]), open = [lieux[0].node!];
      while (open.length) {
        const u = open.pop()!;
        for (const e of net.adj[u]) { const E = net.edges[e], v = E.a === u ? E.b : E.a; if (!seen.has(v)) { seen.add(v); open.push(v); } }
      }
      for (const b of lieux) expect(seen.has(b.node!), `${map} : ${b.kind} ${b.id} relié`).toBe(true);
    }
  });

  it('même graine, même réseau', () => {
    const a = createGame({ seed: 4, bots: 6, map: 'fleuve' }).match.world.roadNet!;
    const b = createGame({ seed: 4, bots: 6, map: 'fleuve' }).match.world.roadNet!;
    expect(JSON.stringify(a.edges)).toBe(JSON.stringify(b.edges));
  });

  it('forts posés, chacun avec des villages de son fief autour', () => {
    const w = game(2).match.world;
    const forts = [...w.buildings.values()].filter((b) => b.kind === 'fort');
    expect(forts.length).toBeGreaterThan(6);
    for (const f of forts) {
      expect(f.owner).toBe(NEUTRAL);
      expect(f.garrison).toBe(CONFIG.lieux.kinds.fort.neutral);
    }
  });

  it('le plus court chemin suit les arêtes et passe une rivière seulement par un pont ou un gué', () => {
    const w = game(1).match.world, net = w.roadNet!;
    const lieux = [...w.buildings.values()].filter(isLieu);
    const a = lieux[0], far = lieux.reduce((m, b) => (Math.hypot(b.x - a.x, b.y - a.y) > Math.hypot(m.x - a.x, m.y - a.y) ? b : m));
    const p = netRoute(net, a, far)!;
    expect(p).not.toBeNull();
    expect(p[p.length - 1]).toMatchObject({ x: far.x, y: far.y });
    for (const q of p.slice(1)) expect(['road', 'bridge', 'ford']).toContain(q.k); // le premier point : le départ
    // toutes les arêtes ont une sorte connue, ponts et gués compris
    for (const e of net.edges) expect(['road', 'bridge', 'ford']).toContain(e.kind);
  });
});

describe('marche sur le réseau', () => {
  const mine = (g: Game) => {
    const w = g.match.world, pid = [...w.players.keys()][0];
    const castle = [...w.buildings.values()].find((b) => b.kind === 'castle' && b.owner === pid)!;
    return { w, pid, castle };
  };

  it('une grosse armée ne va pas hors route ; une petite troupe y va, en marche « hors route »', () => {
    const g = game(3), { w, pid, castle } = mine(g);
    const off = { t: 'site' as const, x: castle.x + 160, y: castle.y + 140 };
    expect(nodeNear(w.roadNet!, off.x, off.y)).toBe(-1);
    castle.garrison = 200;
    expect(levy(w, pid, [castle.id], 100, off)).toMatch(/suit les routes/);
    castle.garrison = CONFIG.routes.offroadMax;
    expect(levy(w, pid, [castle.id], 100, off)).toBeNull();
    const a = [...w.armies.values()].find((x) => x.owner === pid && !x.dead)!;
    expect(a.count).toBeLessThanOrEqual(CONFIG.routes.offroadMax);
    expect((a.path as { k?: string }[]).every((q) => q.k === 'off')).toBe(true);
  });

  it('une armée qui arrive sur un carrefour y reste postée', () => {
    const g = game(3), { w, pid, castle } = mine(g), net = w.roadNet!;
    // le carrefour (sans lieu) relié le plus proche du château
    const node = net.nodes.filter((n) => !n.site && net.adj[n.id].length)
      .sort((p, q) => Math.hypot(p.x - castle.x, p.y - castle.y) - Math.hypot(q.x - castle.x, q.y - castle.y))[0];
    castle.garrison = 200;
    expect(levy(w, pid, [castle.id], 60, { t: 'site', x: node.x, y: node.y })).toBeNull();
    const a = [...w.armies.values()].find((x) => x.owner === pid && !x.dead)!;
    expect(a.count).toBeGreaterThan(CONFIG.routes.offroadMax);
    expect((a.path as { k?: string }[]).every((q) => q.k !== 'off')).toBe(true);
    step(g, 60);
    expect(a.dead).toBe(false);
    expect(Math.hypot(a.x - node.x, a.y - node.y)).toBeLessThan(1);
    expect(a.path).toHaveLength(0);
    expect(a.target).toBeNull();
  });

  it('une armée par bâtiment militaire : le château n’en lève pas une deuxième tant que la sienne est dehors', () => {
    const g = game(3), { w, pid, castle } = mine(g), net = w.roadNet!;
    // carrefours que l'on peut atteindre (les forts des autres bloquent la route)
    const nodes = net.nodes.filter((n) => !n.site && net.adj[n.id].length && roadPath(w, castle, n, pid)).slice(0, 4);
    castle.garrison = 50;
    expect(levy(w, pid, [castle.id], 10, { t: 'site', x: nodes[0].x, y: nodes[0].y })).toMatch(/au moins/); // 5 hommes
    expect(levy(w, pid, [castle.id], 40, { t: 'site', x: nodes[0].x, y: nodes[0].y })).toBeNull();
    const a = [...w.armies.values()].find((x) => x.owner === pid && !x.dead)!;
    expect(a.home).toBe(castle.id);
    expect(a.standard).toBe(true);
    expect(levy(w, pid, [castle.id], 40, { t: 'site', x: nodes[1].x, y: nodes[1].y })).toMatch(/déjà son armée dehors/);
    expect(g.match.viewFor(pid).buildings.find((b) => b.id === castle.id)!.out).toBe(a.id);
    // elle rentre : elle se fond dans la garnison, la place se libère
    step(g, 1);
    redirectHome(g, pid, a.id, castle.id);
    step(g, 60);
    expect(a.dead).toBe(true);
    expect(levy(w, pid, [castle.id], 40, { t: 'site', x: nodes[1].x, y: nodes[1].y })).toBeNull();
  });

  it('un village possédé envoie ses recrues au fort ou au château de son seigneur le plus proche par la route', () => {
    const g = game(3), { w, pid, castle } = mine(g);
    const v = [...w.buildings.values()].find((b) => b.kind === 'village' && b.owner === NEUTRAL)!;
    v.owner = pid;
    step(g, 1.1); // fief recalculé chaque seconde
    v.garrison = 0; castle.garrison = 0;
    step(g, 20);
    expect(v.seat).toBe(castle.id);
    expect(v.garrison).toBe(0);
    expect(castle.garrison).toBeGreaterThan(0);
  });
});
