// Bilan de l'écran de fin (bug signalé par Paul, 2026-12-14) : « 1 018 lieux pris et 984 châteaux pris » sur une carte
// de 142 lieux. La partie finie, `Match.step` sortait sans vider les événements du dernier tick ; la boucle locale du
// client, qui continue d'appeler `step`, renvoyait au journal la dernière prise (le dernier château) à chaque fois.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, type GameEvent } from '../src';
import { MatchJournal } from '../../client/src/ui/journal';
import { flatTerrain } from './helpers';

describe('bilan de fin de partie', () => {
  it('compte chaque prise une seule fois, même quand la boucle continue après la victoire', () => {
    const m = new Match(3, [{ id: 'me', name: 'Moi', isBot: false }, { id: 'e', name: 'Rival', isBot: false }], flatTerrain(), {
      neutrals: false, spots: [{ x: 600, y: 600 }, { x: 1100, y: 600 }],
    });
    const w = m.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    const mine = w.buildings.get(w.players.get('me')!.castleId!)!, theirs = w.buildings.get(w.players.get('e')!.castleId!)!;
    mine.garrison = 500;
    theirs.garrison = 5;
    const journal = new MatchJournal();
    let taken = 0;
    m.queueCommand('me', { t: 'levy', from: [mine.id], pct: 100, target: { t: 'building', id: theirs.id } });
    // comme `LocalHost` : plusieurs `step` par vue, la boucle tourne encore longtemps après la fin
    for (let i = 0; i < 120 * CONFIG.tickRate; i += 4) {
      const events: GameEvent[] = [];
      for (let k = 0; k < 4; k++) {
        m.step();
        for (const e of w.events) { events.push(e); if (e.e === 'lieuTaken' && e.by === 'me') taken++; }
      }
      journal.observe(m.viewFor('me', events));
    }
    expect(w.phase).toBe('over');
    expect(taken).toBe(1);
    expect(journal.lieuxTaken).toBe(1);
    expect(journal.castlesTaken).toBe(1);
    // un pas de plus, partie finie : aucun événement
    m.step();
    expect(w.events).toEqual([]);
  });
});
