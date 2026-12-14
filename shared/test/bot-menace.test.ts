// Proposition 2 (Paul, 2026-12-14) : la menace se mesure aux hommes. Le leader des bots est le royaume qui a le plus
// d'hommes estimés d'après ce qu'ils voient (pas celui qui tient le plus de lieux), et un bot renforce un château près
// duquel un royaume masse ses hommes.
import { afterEach, describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, Match, SeigneurBot, addLieu, type Command, type WorldView } from '../src';
import { flatTerrain } from './helpers';

const byMen = CONFIG.lieux.botThreat.byMen;
afterEach(() => { CONFIG.lieux.botThreat.byMen = byMen; });

/** Le bot (château à 600, 600, trois villages à l'ouest), « Masse » (un château loin et une ville pleine à 400 u du
 *  château du bot) et « Étendu » (un château et six villages presque vides, au sud). */
function setup(massed: number) {
  const t = flatTerrain();
  const m = new Match(6, [
    { id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' },
    { id: 'e', name: 'Masse', isBot: false },
    { id: 'f', name: 'Étendu', isBot: false },
  ], t, { neutrals: false, spots: [{ x: 600, y: 600 }, { x: 1800, y: 600 }, { x: 600, y: 1700 }] });
  const w = m.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  for (const [x, y] of [[300, 400], [300, 800], [200, 600]]) addLieu(w, 'b', 'village', x, y).garrison = 60;
  addLieu(w, 'e', 'ville', 1000, 600).garrison = massed;
  for (let k = 0; k < 6; k++) addLieu(w, 'f', 'village', 300 + 150 * k, 2000).garrison = 10;
  const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
  castle.garrison = 100;
  const bot = new SeigneurBot('b', t, 4, 'seigneur', 'normal');
  const cmds: Command[] = [];
  const r = new BotRunner(m, [bot]);
  r.onCommand = (_id, c) => cmds.push(c);
  return { m, r, cmds, castle, bot };
}

const leaderOf = (bot: SeigneurBot, view: WorldView) => (bot as unknown as { leaderOf(v: WorldView): string | null }).leaderOf(view);

describe('menace mesurée en hommes (proposition 2)', () => {
  it('le leader est le royaume qui a le plus d’hommes, pas le plus de lieux', () => {
    const { m, bot } = setup(900);
    const view = m.viewFor('b', []);
    expect(leaderOf(bot, view)).toBe('e');
    CONFIG.lieux.botThreat.byMen = false;
    expect(leaderOf(bot, view)).toBe('f');
  });

  it('renforce un château près duquel un royaume masse ses hommes', () => {
    const { m, r, cmds, castle, bot } = setup(600);
    for (let i = 0; i < 20 * CONFIG.tickRate && !cmds.some((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === castle.id); i++) { r.tick(); m.step(); }
    const levy = cmds.find((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === castle.id);
    expect(levy).toBeDefined();
    expect(bot.why.get(levy!)).toMatch(/^menace : 600 hommes de e/);
  });

  it('ne réagit pas à un petit groupe', () => {
    const { m, r, cmds, castle, bot } = setup(CONFIG.lieux.botThreat.minMen - 20);
    for (let i = 0; i < 20 * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    expect(cmds.filter((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === castle.id && bot.why.get(c)?.startsWith('menace'))).toEqual([]);
  });
});
