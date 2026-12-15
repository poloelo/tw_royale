// « Télécharger le journal » (point 7, demande de Paul) : la partie jouée dans le navigateur garde le même journal que
// les parties de mesure (shared/src/journal.ts), avec les ordres du joueur marqués « joueur », et le donne en un fichier.
import { describe, expect, it } from 'vitest';
import { CONFIG, createGame, isLieu, Journal, NEUTRAL, type Command } from '../src';
import { journalFile } from '../../client/src/net/journalFile';

describe('journal téléchargeable', () => {
  it('note les ordres du joueur et donne un fichier JSON lisible', () => {
    const g = createGame({ seed: 2, bots: 3, map: 'archipel', human: { id: 'me', name: 'Moi', auto: null } });
    const journal = new Journal(g);
    g.runner.onCommand = (bot, cmd) => journal.onCommand(bot, cmd);
    const w = g.match.world;
    const step = () => { g.runner.tick(); g.match.step(); journal.tick(); };
    while (w.tick < 0) step();
    // un ordre du joueur, comme `LocalHost.send` : vers le neutre le plus proche de son château
    const castle = w.buildings.get(w.players.get('me')!.castleId!)!;
    const target = [...w.buildings.values()].filter((b) => isLieu(b) && b.owner === NEUTRAL)
      .sort((a, b) => Math.hypot(a.x - castle.x, a.y - castle.y) - Math.hypot(b.x - castle.x, b.y - castle.y))[0];
    castle.garrison = Math.max(castle.garrison, 2 * CONFIG.routes.minArmy); // une armée compte au moins `minArmy` hommes
    const cmd: Command = { t: 'levy', from: [castle.id], pct: 50, target: { t: 'building', id: target.id } };
    g.match.queueCommand('me', cmd);
    journal.onCommand('me', cmd);
    for (let i = 0; i < 70 * CONFIG.tickRate; i++) step();

    const f = journalFile(g, journal, 2);
    expect(f.name).toMatch(/^journal-archipel-graine2-.*\.json$/);
    const data = JSON.parse(f.text);
    expect(data.format).toBe('chateaux-journal-1');
    expect(data.partie.graine).toBe(2);
    const mine = data.evenements.filter((e: { type: string; raison?: string }) => e.type === 'levee' && e.raison === 'joueur');
    expect(mine.length).toBe(1);
    expect(mine[0].royaume).toBe('Moi');
    expect(mine[0].hommes).toBeGreaterThan(0);
    // les bots aussi, avec leurs raisons ; royaumes toutes les 10 s ; décisions toutes les 30 s ; accéléré en tableaux
    expect(data.evenements.some((e: { type: string; raison?: string }) => e.type === 'levee' && e.raison && e.raison !== 'joueur')).toBe(true);
    expect(data.royaumes_csv.split('\n')[0]).toMatch(/^minute;royaume;lieux/);
    expect(data.decisions_bots.length).toBeGreaterThan(0);
    expect(data.bots.length).toBe(3);
    expect(Array.isArray(data.replay.frames[0].owners)).toBe(true);
  });
});
