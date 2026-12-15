// P2 (Paul, 2026-12-14) : un bot mure avant de tomber, pas pendant. Face à un voisin plus gros dont les terres touchent
// sa frontière près d'une de ses villes ou de ses châteaux, quand il n'a perdu aucun lieu depuis `botWall.calmSeconds`
// s, il mure ce tronçon seulement.
import { describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, Match, SeigneurBot, addLieu, territory, type Command } from '../src';
import { flatTerrain, legacySystems } from './helpers';

legacySystems();

/** Le bot (château à 600, 600, trois villages à l'ouest) et un voisin plus gros juste à l'est (château et six villages). */
function setup() {
  const t = flatTerrain();
  const m = new Match(5, [{ id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' }, { id: 'e', name: 'Gros', isBot: false }], t, {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 1300, y: 600 }],
  });
  const w = m.world;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  for (const [x, y] of [[300, 400], [300, 800], [200, 600]]) addLieu(w, 'b', 'village', x, y);
  for (let k = 0; k < 6; k++) addLieu(w, 'e', 'village', 1600 + 150 * (k % 2), 300 + 120 * k);
  const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
  castle.garrison = 240;
  const bot = new SeigneurBot('b', t, 4, 'seigneur', 'normal');
  const cmds: Command[] = [];
  const r = new BotRunner(m, [bot]);
  r.onCommand = (_id, c) => cmds.push(c);
  return { m, r, cmds, castle, bot };
}

describe('murs des bots (P2)', () => {
  it('mure le tronçon de frontière devant son château, face au voisin plus gros', () => {
    const { m, r, cmds, castle } = setup();
    for (let i = 0; i < 45 * CONFIG.tickRate && !cmds.some((c) => c.t === 'wall'); i++) { r.tick(); m.step(); }
    const wall = cmds.find((c) => c.t === 'wall');
    expect(wall).toBeDefined();
    if (wall?.t !== 'wall') return;
    const t = territory(m.world);
    for (const c of wall.cells) {
      const x = ((c % t.n) + 0.5) * t.cell, y = (Math.floor(c / t.n) + 0.5) * t.cell;
      expect(Math.hypot(x - castle.x, y - castle.y)).toBeLessThanOrEqual(CONFIG.lieux.botWall.guard);
      expect(x).toBeGreaterThan(castle.x); // du côté du voisin
    }
  });

  it('ne mure pas juste après avoir perdu un lieu', () => {
    const { m, r, cmds, bot } = setup();
    const v = [...m.world.buildings.values()].find((b) => b.owner === 'b' && b.kind === 'village')!;
    m.world.events.push({ e: 'captured', x: v.x, y: v.y, id: v.id, from: 'b', by: 'e' });
    const calm = CONFIG.lieux.botWall.calmSeconds;
    for (let i = 0; i < (calm - 10) * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    expect((bot as unknown as { lostAt: number }).lostAt).toBeGreaterThanOrEqual(0);
    expect(cmds.some((c) => c.t === 'wall')).toBe(false);
  });

  it('ne mure pas face à un voisin qui n’est pas plus gros', () => {
    const { m, r, cmds } = setup();
    for (const b of [...m.world.buildings.values()]) if (b.owner === 'e' && b.kind === 'village') m.world.buildings.delete(b.id);
    for (let i = 0; i < 45 * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    expect(cmds.some((c) => c.t === 'wall')).toBe(false);
  });
});
