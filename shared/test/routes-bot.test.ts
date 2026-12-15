// Rework « routes et régiments », étape 4 (docs/rework-routes.md §7) : le bot des routes (`RoutierBot`). Simulation de
// l'assaut, prise des villages neutres au début, défense du château, pont brûlé devant une armée ennemie.
import { describe, expect, it } from 'vitest';
import { CONFIG, NEUTRAL, RoutierBot, applyCommand, assault, assaultNeed, createGame, holdNeed, roadPath, spawnArmy, type Command, type Game } from '../src';
import type { World } from '../src/sim/state';
import { bridgeMid } from '../src/sim/wagons';
import { playPlacement } from './helpers';

const game = (seed = 3): Game => {
  const g = createGame({ seed, bots: 6, map: 'fleuve' });
  playPlacement(g);
  const w = g.match.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  return g;
};

/** Fait réfléchir le seul bot `bot` (les autres se taisent) pendant `seconds` s, ou jusqu'à `until`. */
function run(g: Game, bot: RoutierBot, seconds: number, until: (c: Command) => boolean = () => false): Command[] {
  const out: Command[] = [];
  const every = Math.max(1, Math.round(CONFIG.bots.perceiveInterval * CONFIG.tickRate));
  for (let i = 0; i < seconds * CONFIG.tickRate; i++) {
    if (i % every === 0) {
      for (const c of bot.think(g.match.viewFor(bot.id, g.match.world.events))) {
        out.push(c);
        g.match.queueCommand(bot.id, c);
        if (until(c)) return out;
      }
    }
    g.match.step();
  }
  return out;
}

const castleOf = (w: World, pid: string) => w.buildings.get(w.players.get(pid)!.castleId!)!;

describe('simulation de l’assaut', () => {
  it('front limité, garnison × 1,3, flèches d’un royaume', () => {
    expect(assault(200, 40, false, 'fort')).toBeGreaterThan(0);
    expect(assault(30, 40, false, 'fort')).toBeLessThan(0);
    // les flèches d'un fort tenu coûtent des hommes en plus
    expect(assaultNeed(100, true, 'fort', 15)).toBeGreaterThan(assaultNeed(100, false, 'fort', 15));
    const need = assaultNeed(150, true, 'castle', 20);
    expect(assault(need, 150, true, 'castle')).toBeGreaterThanOrEqual(20);
    expect(assault(need - 1, 150, true, 'castle')).toBeLessThan(20);
    // la garnison qui tient contre 300 hommes
    const g = holdNeed(300, true, 'castle');
    expect(assault(300, g, true, 'castle')).toBeLessThanOrEqual(0);
    expect(assault(300, g - 1, true, 'castle')).toBeGreaterThan(0);
  });
});

describe('bot des routes', () => {
  it('sous les routes, les bots sont des RoutierBot et prennent les villages neutres au début', () => {
    const g = createGame({ seed: 3, bots: 6, map: 'fleuve' });
    expect(g.bots.every((b) => b instanceof RoutierBot)).toBe(true);
    playPlacement(g);
    const w = g.match.world;
    const neutral = () => [...w.buildings.values()].filter((b) => b.kind === 'village' && b.owner === NEUTRAL).length;
    const before = neutral();
    for (let i = 0; i < 120 * CONFIG.tickRate; i++) { g.runner.tick(); g.match.step(); }
    expect(neutral()).toBeLessThan(before);
    const villagesTaken = g.bots.filter((b) => (b.decisions['attaque village'] ?? 0) > 0).length;
    expect(villagesTaken).toBeGreaterThanOrEqual(4);
  });

  it('défend son château visé par une grosse armée (interception, renfort ou pont brûlé)', () => {
    const g = game();
    const w = g.match.world;
    const bot = g.bots[0] as RoutierBot, me = bot.id;
    const foe = [...w.players.keys()].find((p) => p !== me)!;
    const castle = castleOf(w, me);
    castle.garrison = 40;
    // un fort à lui, plein, d'où partira le renfort
    const fort = [...w.buildings.values()].filter((b) => b.kind === 'fort').sort((a, b) => Math.hypot(a.x - castle.x, a.y - castle.y) - Math.hypot(b.x - castle.x, b.y - castle.y))[0];
    fort.owner = me;
    fort.garrison = 250;
    // une armée ennemie de 260 hommes à 25 à 75 s de marche, qui marche sur le château (le bot doit la remarquer : la
    // découverte et la réaction d'un humain prennent jusqu'à une demi-minute)
    const net = w.roadNet!;
    const len = (p: { x: number; y: number }[]) => p.reduce((n, q, i) => (i ? n + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);
    const start = net.nodes.find((n) => { const p = roadPath(w, n, castle, foe); return !!p && len(p) > 1500 && len(p) < 4500; })!;
    expect(start).toBeDefined();
    const foeArmy = spawnArmy(w, foe, 260, start.x, start.y);
    expect(applyCommand(w, foe, { t: 'redirect', armies: [foeArmy.id], target: { t: 'building', id: castle.id } })).toBeNull();
    const defended = () => bot.journal.some((j) => /renforce|rappelle|intercepte|brûle/.test(j.text));
    run(g, bot, 70, defended);
    expect(defended()).toBe(true);
  });

  it('brûle un pont que va franchir une armée ennemie qui marche vers un de ses lieux', () => {
    const g = game();
    const w = g.match.world, net = w.roadNet!;
    const bot = g.bots[0] as RoutierBot, me = bot.id;
    const foe = [...w.players.keys()].find((p) => p !== me)!;
    let found = false;
    for (const e of net.edges.filter((x) => x.kind === 'bridge')) {
      const m = bridgeMid(net, e.id);
      for (const [near, far] of [[e.b, e.a], [e.a, e.b]]) {
        // un lieu du bot près du pont, côté `near` ; l'armée ennemie part de l'autre rive
        const lieu = [...w.buildings.values()].filter((b) => (b.kind === 'village' || b.kind === 'fort') && Math.hypot(b.x - m.x, b.y - m.y) < 300)
          .sort((a, b) => Math.hypot(a.x - net.nodes[near].x, a.y - net.nodes[near].y) - Math.hypot(b.x - net.nodes[near].x, b.y - net.nodes[near].y))[0];
        if (!lieu || lieu.owner !== NEUTRAL) continue;
        void far;
        // l'armée part assez loin pour que le bot la remarque avant qu'elle passe le pont (30 à 45 s de marche)
        const crosses = (p: { x: number; y: number; k?: string }[]) => p.some((q) => q.k === 'bridge' && Math.hypot(q.x - m.x, q.y - m.y) < 12);
        const len = (p: { x: number; y: number }[]) => p.reduce((n, q, i) => (i ? n + Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0), 0);
        const from = net.nodes.find((n) => { const p = roadPath(w, n, lieu, foe); return !!p && crosses(p) && len(p) > 1800 && len(p) < 2600; });
        if (!from) continue;
        lieu.owner = me;
        if (lieu.kind === 'fort') lieu.garrison = CONFIG.lieux.kinds.fort.cap;
        const a = spawnArmy(w, foe, 24, from.x, from.y);
        if (applyCommand(w, foe, { t: 'redirect', armies: [a.id], target: { t: 'building', id: lieu.id } }) !== null) { lieu.owner = NEUTRAL; continue; }
        const cmds = run(g, bot, 45, (c) => c.t === 'burnBridge');
        const burn = cmds.find((c) => c.t === 'burnBridge');
        expect(burn).toBeDefined();
        if (burn?.t === 'burnBridge') expect(burn.edge).toBe(e.id);
        found = true;
        break;
      }
      if (found) break;
    }
    expect(found).toBe(true);
  });
});
