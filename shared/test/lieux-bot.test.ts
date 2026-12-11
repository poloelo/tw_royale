// Refonte « Lieux », étape 1 : le bot minimal (bots/seigneur.ts). Il prend les neutres qu'il peut battre avec de la
// marge, garde une part de ses hommes dans chaque lieu et n'envoie que des levées aux pourcentages de l'interface.
import { describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, Match, NEUTRAL, SeigneurBot, addLieu, napLeft, offerNap, type Command } from '../src';
import { flatTerrain } from './helpers';

function botMatch() {
  const t = flatTerrain();
  const m = new Match(5, [{ id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' }, { id: 'e', name: 'Loin', isBot: false }], t, {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 4200, y: 4200 }],
  });
  const bot = new SeigneurBot('b', t, 4, 'seigneur', 'normal');
  const cmds: Command[] = [];
  const r = new BotRunner(m, [bot]);
  r.onCommand = (_id, c) => cmds.push(c);
  return { m, r, bot, cmds };
}

describe('bot minimal', () => {
  it('prend le neutre qu’il peut battre avec marge, pas celui qui est trop fort', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    const easy = addLieu(w, NEUTRAL, 'village', 950, 600); // 10 hommes
    const hard = addLieu(w, NEUTRAL, 'ville', 600, 950); // 50 hommes × 1,25
    castle.garrison = 60;
    for (let i = 0; i < 60 * CONFIG.tickRate; i++) {
      castle.garrison = Math.min(castle.garrison, 60); // pas de quoi prendre la ville
      r.tick();
      m.step();
    }
    expect(easy.owner).toBe('b');
    expect(hard.owner).toBe(NEUTRAL);
    expect(cmds.length).toBeGreaterThan(0);
    for (const c of cmds) {
      expect(c.t).toBe('levy');
      if (c.t === 'levy') expect(CONFIG.lieux.sendPercents).toContain(c.pct);
    }
  });

  it('garde une part de ses hommes dans le lieu d’où il lève', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    for (let k = 0; k < 6; k++) addLieu(w, NEUTRAL, 'village', 600 + 300 * Math.cos(k), 600 + 300 * Math.sin(k) + 400);
    castle.garrison = 200;
    for (let i = 0; i < 30 * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    const keep = CONFIG.lieux.bots.normal.castleKeep;
    for (const c of cmds) if (c.t === 'levy' && c.from.includes(castle.id)) expect(c.pct).toBeLessThanOrEqual((1 - keep) * 100);
    expect(cmds.length).toBeGreaterThan(0);
  });

  it('après la trêve, met des remparts au lieu du front (étape 3)', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    const enemy = addLieu(w, 'e', 'village', 1150, 600); // à moins de botWorks.front du château
    enemy.garrison = 60;
    castle.garrison = 200;
    for (let i = 0; i < (CONFIG.lieux.truce + 40) * CONFIG.tickRate; i++) { enemy.garrison = 60; r.tick(); m.step(); }
    const works = cmds.filter((c) => c.t === 'structure');
    expect(works.length).toBeGreaterThan(0);
    expect(works[0]).toMatchObject({ t: 'structure', at: castle.id, kind: 'remparts' });
    expect(castle.structures.some((s) => s?.kind === 'remparts')).toBe(true);
  });

  it('accepte la paix d’un royaume loyal, la refuse à un traître (étape 4)', () => {
    const t = flatTerrain();
    const m = new Match(5, [
      { id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' },
      { id: 'e', name: 'Loyal', isBot: false },
      { id: 'f', name: 'Traître', isBot: false },
    ], t, { neutrals: false, spots: [{ x: 600, y: 600 }, { x: 4200, y: 4200 }, { x: 600, y: 4200 }] });
    const r = new BotRunner(m, [new SeigneurBot('b', t, 4, 'seigneur', 'normal')]);
    const w = m.world;
    w.players.get('f')!.betrayals = CONFIG.lieux.botDiplo.trust;
    offerNap(w, 'e', 'b');
    offerNap(w, 'f', 'b');
    for (let i = 0; i < 20 * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    expect(napLeft(w, 'b', 'e')).toBeGreaterThan(0);
    expect(napLeft(w, 'b', 'f')).toBe(0);
    expect(w.offers.some((o) => o.from === 'f')).toBe(false); // refusée, pas laissée sans réponse
  });
});
