import { describe, expect, it } from 'vitest';
import { CONFIG, PATH_LENGTH, applyCommand, stepBoard } from '../src';
import { boardWith } from './helpers';

const DT = 1 / CONFIG.tickRate;

describe('déplacement', () => {
  it('avance de vitesse × dt par tick', () => {
    const { board, monsters } = boardWith('basic');
    stepBoard(board, 1);
    expect(monsters[0].progress).toBeCloseTo(CONFIG.monsters.basic.speed * DT);
  });

  it('est ralenti par la Glace', () => {
    const { board, monsters } = boardWith('basic');
    monsters[0].slowFactor = 0.5;
    monsters[0].slowUntil = 100;
    stepBoard(board, 1);
    expect(monsters[0].progress).toBeCloseTo(CONFIG.monsters.basic.speed * DT * 0.5);
  });

  it('retire des PV en atteignant la sortie et note la cause', () => {
    const { board, monsters } = boardWith('tank');
    monsters[0].progress = PATH_LENGTH - 0.01;
    stepBoard(board, 1);
    expect(board.hp).toBe(CONFIG.player.startHp - CONFIG.monsters.tank.leakDamage);
    expect(board.monsters).toHaveLength(0);
    expect(board.stats.leaks[0]).toMatchObject({ kind: 'tank', source: 'wave' });
  });

  it('est arrêté par un Mur', () => {
    const { board, monsters } = boardWith('basic');
    expect(applyCommand(board, { t: 'power', power: 'wall', x: 2.5, y: 1.5 }, 1)).toBeNull();
    // la case (2,1) est à 3 cases de l'entrée ; le Mur dure 2 s = 40 ticks
    for (let t = 1; t < 40; t++) stepBoard(board, t);
    expect(monsters[0].progress).toBeCloseTo(2.6);
    for (let t = 40; t < 50; t++) stepBoard(board, t);
    expect(monsters[0].progress).toBeGreaterThan(2.6);
  });

  it('élimine le joueur à 0 PV', () => {
    const { board, monsters } = boardWith('tank');
    board.hp = 2;
    monsters[0].progress = PATH_LENGTH;
    stepBoard(board, 5);
    expect(board.alive).toBe(false);
    expect(board.eliminatedTick).toBe(5);
  });
});
