import { describe, expect, it } from 'vitest';
import { CONFIG, applyCommand, createBoard, isTurretActive, sellValue } from '../src';

describe('commandes', () => {
  it('poser coûte de l’or et refuse le chemin / les cases occupées', () => {
    const b = createBoard('p');
    expect(applyCommand(b, { t: 'place', kind: 'cannon', x: 0, y: 0 }, 1)).toBeNull();
    expect(b.gold).toBe(CONFIG.player.startGold - CONFIG.turrets.cannon[0].cost);
    expect(applyCommand(b, { t: 'place', kind: 'cannon', x: 0, y: 0 }, 1)).not.toBeNull();
    expect(applyCommand(b, { t: 'place', kind: 'cannon', x: 0, y: 1 }, 1)).not.toBeNull();
  });

  it('améliorer puis vendre rembourse une part de l’investissement', () => {
    const b = createBoard('p');
    b.gold = 1000;
    applyCommand(b, { t: 'place', kind: 'laser', x: 0, y: 0 }, 1);
    const id = b.turrets[0].id;
    applyCommand(b, { t: 'upgrade', id }, 1);
    applyCommand(b, { t: 'upgrade', id }, 1);
    expect(applyCommand(b, { t: 'upgrade', id }, 1)).toBe('Niveau maximum');
    const invested = CONFIG.turrets.laser.reduce((s, l) => s + l.cost, 0);
    expect(sellValue(b.turrets[0])).toBe(Math.floor(invested * CONFIG.player.sellRefund));
    const before = b.gold;
    applyCommand(b, { t: 'sell', id }, 1);
    expect(b.gold).toBe(before + Math.floor(invested * CONFIG.player.sellRefund));
    expect(b.turrets).toHaveLength(0);
  });

  it('surcharge : active, puis inactive, puis réutilisable', () => {
    const b = createBoard('p');
    applyCommand(b, { t: 'place', kind: 'cannon', x: 0, y: 0 }, 1);
    const t = b.turrets[0];
    const oc = CONFIG.overcharge;
    expect(applyCommand(b, { t: 'overcharge', id: t.id }, 10)).toBeNull();
    const end = 10 + oc.duration * CONFIG.tickRate;
    expect(isTurretActive(t, end - 1)).toBe(true);
    expect(isTurretActive(t, end + 1)).toBe(false);
    expect(applyCommand(b, { t: 'overcharge', id: t.id }, end + 1)).not.toBeNull();
    expect(isTurretActive(t, end + oc.lockout * CONFIG.tickRate)).toBe(true);
  });

  it('les pouvoirs ont un temps de recharge', () => {
    const b = createBoard('p');
    expect(applyCommand(b, { t: 'power', power: 'bomb', x: 5, y: 5 }, 1)).toBeNull();
    expect(applyCommand(b, { t: 'power', power: 'bomb', x: 5, y: 5 }, 2)).toBe('Pouvoir en recharge');
    expect(applyCommand(b, { t: 'power', power: 'wall', x: 0.5, y: 0.5 }, 2)).not.toBeNull();
  });
});
