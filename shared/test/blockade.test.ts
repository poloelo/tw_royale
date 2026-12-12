// Diagnostic « la guerre est bloquée » (lot 1, étape 4) : un attaquant envoie toute sa réserve sur un château ou un
// village défendu par un bot Normal (Tortue), hors trêve, carte plate. Ces tests figent les issues mesurées le 2026-12-08 ;
// s'ils changent, c'est qu'une règle de combat, de siège ou de défense des bots a changé (voir le rapport de l'étape 4).
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { blockade } from './blockade';
import { freeEconomy } from './helpers';

freeEconomy();

describe('blocage de la guerre : scénarios de siège', () => {
  it.skip('1. réserves égales (200 contre 200) sur le château : la défense tient, toute levée du château attaqué', () => {
    const r = blockade({ reserveA: 200, reserveB: 200 });
    expect(r.outcome).toBe('tenu');
    expect(r.leftA).toBe(0);
    expect(r.castleKills).toBeGreaterThan(0);
    expect(r.leviedB).toBeGreaterThan(0);
    expect(r.leviedNear).toBe(r.leviedB);
  });

  it.skip('2. A à 1,5× la réserve de B : le château tombe', () => {
    const r = blockade({ reserveA: 300, reserveB: 200 });
    expect(r.outcome).toBe('pris');
    expect(r.leftA).toBeGreaterThan(0);
  });

  it.skip('2b. A à 2× : le château tombe (aujourd\'hui le bot renonce à défendre, réserve < 0,6 × besoin)', () => {
    const r = blockade({ reserveA: 400, reserveB: 200 });
    expect(r.outcome).toBe('pris');
  });

  it.skip('3. village à réserves égales : il tombe', () => {
    const r = blockade({ reserveA: 200, reserveB: 200, target: 'village' });
    expect(r.outcome).toBe('pris');
    expect(r.leviedNear).toBe(r.leviedB);
  });

  it.skip('4. B a deux châteaux : la défense part entière du château attaqué', () => {
    const r = blockade({ reserveA: 200, reserveB: 200, secondCastle: true });
    expect(r.outcome).toBe('tenu');
    expect(r.leviedB).toBeGreaterThan(0);
    expect(r.leviedNear).toBe(r.leviedB);
    expect(r.levies.some((l) => l.castle === 'second château')).toBe(false);
  });
});
