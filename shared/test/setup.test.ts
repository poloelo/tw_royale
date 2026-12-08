import { describe, expect, it } from 'vitest';
import { CONFIG, MAP_TYPES, createGame, gameOptionsFromArgs, resolveMapType, worldSizeFor } from '../src';

// Les scripts sans rendu (sim, diag, bench) doivent jouer la carte d'une vraie partie lancée du menu.
describe('montage de partie partagé (client / scripts)', () => {
  it('même nombre de joueurs et même type de carte : même taille et même terrain pour le script et le client', () => {
    for (const map of MAP_TYPES) {
      for (const players of [8, 14]) {
        // client : un humain + (players − 1) bots, comme LocalHost
        const client = createGame({ seed: 3, bots: players - 1, map, difficulty: 'normal', human: { id: 'me', name: 'Vous' } });
        const clientSize = CONFIG.world.size;
        // script : `bots=players map=… ` (partie entre bots, comme le spectateur)
        const script = createGame(gameOptionsFromArgs({ bots: String(players), seed: '3', map }));
        expect(CONFIG.world.size).toBe(clientSize);
        expect(script.terrain.size).toBe(client.terrain.size);
        expect(clientSize).toBe(worldSizeFor(players, map));
        expect(script.map).toBe(map);
      }
    }
  }, 60_000);

  it('arguments : carte tirée de la graine par défaut, taille imposée, alias des options d’URL', () => {
    const o = gameOptionsFromArgs({});
    expect(o).toMatchObject({ seed: 1, bots: 14, map: 'random', difficulty: 'normal', size: undefined });
    expect(gameOptionsFromArgs({ map: 'archipelago', difficulty: 'difficile', size: '3500' })).toMatchObject({ map: 'archipel', difficulty: 'hard', size: 3500 });
    expect(() => gameOptionsFromArgs({ map: 'lune' })).toThrow();
    const g = createGame({ seed: 1, bots: 6, map: 'random', size: 3000 });
    expect(g.map).toBe(resolveMapType('random', 1));
    expect(CONFIG.world.size).toBe(3000);
  }, 30_000);
});
