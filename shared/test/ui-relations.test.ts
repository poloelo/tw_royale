// Passage UI : la relation de chaque royaume avec moi (fiche, « Mes liens », liseré sur la carte, classement). Allié et
// pacte viennent des règles ; « En guerre » est un simple repère d'affichage (attaque récente de l'un ou de l'autre).
import { describe, expect, it } from 'vitest';
import { CONFIG, type GameEvent, type WorldView } from '../src';
import { Relations, deName } from '../../client/src/ui/relations';

function view(tick: number, events: GameEvent[], players: Partial<WorldView['players'][number]>[]): WorldView {
  return { tick, events, players: players.map((p) => ({ allies: [], betrayals: 0, alive: true, lieux: 1, ...p })) } as unknown as WorldView;
}

describe('relations affichées (passage UI)', () => {
  it('allié, pacte, en guerre puis neutre quand l’attaque est oubliée', () => {
    const r = new Relations('me');
    const ps = [{ id: 'me', allies: ['a'] }, { id: 'a', allies: ['me'] }, { id: 'b', nap: 120 }, { id: 'c' }, { id: 'd' }];
    const assault = { e: 'assault', owner: 'me', by: 'c', kind: 'village', x: 0, y: 0, id: 1, count: 30 } as unknown as GameEvent;
    const mine = { e: 'lieuTaken', by: 'me', from: 'd', kind: 'village', x: 0, y: 0, id: 2, garrison: 5 } as unknown as GameEvent;
    let v = view(100, [assault, mine], ps);
    r.observe(v);
    expect(r.of(v, 'me')).toBe('me');
    expect(r.of(v, 'a')).toBe('ally');
    expect(r.of(v, 'b')).toBe('pact');
    expect(r.of(v, 'c')).toBe('war');
    expect(r.assaults('c')).toBe(1);
    expect(r.reason(v, v.players[3])).toContain('vous a attaqué 1 fois');
    expect(r.of(v, 'd')).toBe('war');
    expect(r.reason(v, v.players[4])).toContain('vous l’avez attaqué');
    // un pacte l'emporte sur le repère de guerre
    v = view(110, [], [...ps.slice(0, 3), { id: 'c', nap: 60 }, { id: 'd' }]);
    r.observe(v);
    expect(r.of(v, 'c')).toBe('pact');
    // plus d'attaque depuis warSeconds : neutre
    v = view(100 + CONFIG.lieux.ui.warSeconds * CONFIG.tickRate + 1, [], ps);
    r.observe(v);
    expect(r.of(v, 'c')).toBe('neutral');
    expect(r.of(v, 'd')).toBe('neutral');
  });

  it('élision du nom : « de Thibault », « d’Isolde »', () => {
    expect(deName('Thibault')).toBe('de Thibault');
    expect(deName('Isolde')).toBe('d’Isolde');
  });
});
