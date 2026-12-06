// Or et production de soldats.
import { CONFIG } from '../config';
import type { PlayerId } from '../types';
import { fieldIncome, garrisonCap, production } from './buildings';
import type { Building, World } from './state';

export function buildingIncome(b: Building): number {
  if (b.kind === 'castle') return CONFIG.economy.castleIncome[b.level];
  if (b.kind === 'field') return fieldIncome(b);
  return 0;
}

export function incomeOf(world: World, pid: PlayerId): number {
  let sum = 0;
  for (const b of world.buildings.values()) if (b.owner === pid) sum += buildingIncome(b);
  return sum;
}

export function stepEconomy(world: World, dt: number) {
  for (const b of world.buildings.values()) {
    const p = world.players.get(b.owner);
    if (!p || !p.alive) continue;
    p.gold += buildingIncome(b) * dt;
    const rate = production(b);
    if (rate <= 0 || b.garrison >= garrisonCap(b)) continue;
    b.prodAcc += rate * dt;
    const n = Math.floor(b.prodAcc);
    if (n > 0) {
      b.prodAcc -= n;
      b.garrison += n;
      p.stats.soldiersProduced += n;
    }
  }
}
