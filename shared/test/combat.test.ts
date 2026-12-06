import { describe, expect, it } from 'vitest';
import { CONFIG, applyCommand, damageMonster, findTarget, stepBoard } from '../src';
import { boardWith, placeAt } from './helpers';

describe('dégâts et ciblage', () => {
  it('le Bouclier réduit les dégâts des voisins mais pas les siens', () => {
    const { board, monsters } = boardWith('basic', 'shield');
    const [basic, shield] = monsters;
    placeAt(basic, 5, 5.5, 1.5);
    placeAt(shield, 6, 6.5, 1.5);
    damageMonster(board, basic, 10, 'cannon');
    damageMonster(board, shield, 10, 'cannon');
    expect(basic.hp).toBeCloseTo(basic.maxHp - 10 * (1 - CONFIG.monsters.shield.shieldReduction!));
    expect(shield.hp).toBe(shield.maxHp - 10);
  });

  it('la mort rapporte or et jauge', () => {
    const { board, monsters } = boardWith('basic');
    const gold = board.gold;
    expect(damageMonster(board, monsters[0], 999, 'laser')).toBe(true);
    expect(board.gold).toBe(gold + CONFIG.monsters.basic.gold);
    expect(board.gauge).toBe(CONFIG.monsters.basic.gauge);
  });

  it('priorité « premier » vise le plus avancé, « fort » le plus de PV', () => {
    const { board, monsters } = boardWith('basic', 'tank');
    placeAt(monsters[0], 6, 5.5, 1.5);
    placeAt(monsters[1], 4, 3.5, 1.5);
    applyCommand(board, { t: 'place', kind: 'cannon', x: 4, y: 2 }, 0);
    const t = board.turrets[0];
    expect(findTarget(board, t, 3)?.kind).toBe('basic');
    t.priority = 'strong';
    expect(findTarget(board, t, 3)?.kind).toBe('tank');
  });

  it('le Mortier ignore les volants, l’Anti-air ignore le sol', () => {
    const { board, monsters } = boardWith('flyer', 'basic');
    placeAt(monsters[0], 5, 5.5, 1.5);
    placeAt(monsters[1], 5, 5.5, 1.5);
    board.gold = 1000;
    applyCommand(board, { t: 'place', kind: 'mortar', x: 5, y: 2 }, 0);
    applyCommand(board, { t: 'place', kind: 'antiair', x: 5, y: 0 }, 0);
    const [mortar, aa] = board.turrets;
    expect(findTarget(board, mortar, 3)?.kind).toBe('basic');
    expect(findTarget(board, aa, 3)?.kind).toBe('flyer');
  });

  it('le Mortier inflige des dégâts de zone', () => {
    const { board, monsters } = boardWith('basic', 'basic', 'basic');
    placeAt(monsters[0], 5, 5.5, 1.5);
    placeAt(monsters[1], 5.4, 5.9, 1.5);
    placeAt(monsters[2], 12, 12.5, 1.5);
    board.gold = 1000;
    applyCommand(board, { t: 'place', kind: 'mortar', x: 5, y: 3 }, 0);
    monsters.forEach((m) => (m.slowUntil = 1e9, m.slowFactor = 1)); // immobiles
    stepBoard(board, 1);
    const dmg = CONFIG.turrets.mortar[0].damage;
    expect(monsters[0].hp).toBe(monsters[0].maxHp - dmg);
    expect(monsters[1].hp).toBe(monsters[1].maxHp - dmg);
    expect(monsters[2].hp).toBe(monsters[2].maxHp);
  });

  it('le Saboteur désactive la tourelle la plus proche', () => {
    const { board, monsters } = boardWith('saboteur');
    placeAt(monsters[0], 5, 5.5, 1.5);
    board.gold = 1000;
    applyCommand(board, { t: 'place', kind: 'cannon', x: 5, y: 2 }, 0);
    applyCommand(board, { t: 'place', kind: 'cannon', x: 9, y: 2 }, 0);
    stepBoard(board, 1);
    expect(board.turrets[0].disabledUntil).toBeGreaterThan(1);
    expect(board.turrets[1].disabledUntil).toBe(0);
  });
});
