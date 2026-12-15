// Proposition 3 (Paul, 2026-12-14) : une coalition qui agit. Un bot qui cible le leader prend son lieu le moins cher tant
// qu'il coûte au plus `costMult` × la meilleure autre cible, et suit, d'après ce qu'il voit, la colonne d'un tiers qui
// marche sur un château du leader.
import { afterEach, describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, Match, NEUTRAL, SeigneurBot, addLieu, type Command, type WorldView } from '../src';
import { flatTerrain, legacyScale } from './helpers';

legacyScale();

const N = CONFIG.lieux.bots.normal, keep = { leaderBias: N.leaderBias, focus: CONFIG.lieux.botDiplo.focusBias, on: CONFIG.lieux.botCoalition.enabled };
afterEach(() => { N.leaderBias = keep.leaderBias; CONFIG.lieux.botDiplo.focusBias = keep.focus; CONFIG.lieux.botCoalition.enabled = keep.on; });

type Priv = { leader: string | null; focusOn: { pid: string; until: number } | null; attack(v: WorldView, mine: unknown[], free: unknown[], inbound: Map<number, number>): Command | null };

describe('coalition contre le leader (proposition 3)', () => {
  it('un lieu du leader plutôt qu’un neutre moins cher, tant qu’il coûte au plus 2 fois plus', () => {
    // sans les préférences habituelles, pour ne voir que la règle de la coalition
    N.leaderBias = 1;
    CONFIG.lieux.botDiplo.focusBias = 1;
    const t = flatTerrain();
    const m = new Match(7, [{ id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' }, { id: 'e', name: 'Leader', isBot: false }], t, {
      neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3000, y: 3000 }],
    });
    const w = m.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    w.buildings.get(w.players.get('b')!.castleId!)!.garrison = 200;
    addLieu(w, 'b', 'village', 1300, 600).garrison = 50;
    const neutral = addLieu(w, NEUTRAL, 'village', 750, 600);
    const ville = addLieu(w, 'e', 'ville', 1500, 600);
    ville.garrison = 10;
    const bot = new SeigneurBot('b', t, 4, 'seigneur', 'normal');
    const p = bot as unknown as Priv;
    const pick = () => {
      const view = m.viewFor('b', []);
      const mine = view.buildings.filter((b) => b.owner === 'b');
      p.leader = 'e';
      p.focusOn = { pid: 'e', until: 1e9 };
      const c = p.attack(view, mine, mine, new Map());
      return c?.t === 'levy' && c.target.t === 'building' ? c.target.id : null;
    };
    CONFIG.lieux.botCoalition.enabled = false;
    expect(pick()).toBe(neutral.id);
    CONFIG.lieux.botCoalition.enabled = true;
    expect(pick()).toBe(ville.id);
  });

  it('suit la colonne d’un tiers qui marche sur un château du leader', () => {
    const t = flatTerrain();
    const m = new Match(8, [
      { id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' },
      { id: 'e', name: 'Leader', isBot: false },
      { id: 'f', name: 'Tiers', isBot: false },
    ], t, { neutrals: false, spots: [{ x: 600, y: 600 }, { x: 1700, y: 600 }, { x: 1700, y: 1900 }] });
    const w = m.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    const bc = w.buildings.get(w.players.get('b')!.castleId!)!, ec = w.buildings.get(w.players.get('e')!.castleId!)!, fc = w.buildings.get(w.players.get('f')!.castleId!)!;
    bc.garrison = 400;
    ec.garrison = 120;
    fc.garrison = 300;
    // le leader : beaucoup d'hommes, vus du bot (une ville pleine près de lui)
    addLieu(w, 'e', 'ville', 1100, 900).garrison = 1500;
    // le bot voit la marche du tiers (un village près de son chemin)
    addLieu(w, 'b', 'village', 1500, 1200).garrison = 40;
    const bot = new SeigneurBot('b', t, 4, 'seigneur', 'normal');
    const cmds: Command[] = [];
    const r = new BotRunner(m, [bot]);
    r.onCommand = (_id, c) => cmds.push(c);
    m.queueCommand('f', { t: 'levy', from: [fc.id], pct: 100, target: { t: 'building', id: ec.id } });
    const joined = () => cmds.find((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === ec.id && bot.why.get(c)?.startsWith('coalition : la colonne'));
    for (let i = 0; i < 30 * CONFIG.tickRate && !joined(); i++) { r.tick(); m.step(); }
    expect(joined()).toBeDefined();
  });
});
