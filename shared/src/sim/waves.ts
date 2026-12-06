// Composition des vagues de base (identiques pour tous les joueurs d'une partie).
import { CONFIG, secToTicks } from '../config';
import type { Rng } from '../rng';
import { MONSTER_KINDS, type MonsterKind } from '../types';
import type { SpawnEntry } from './board';

export interface WaveGroup { kind: MonsterKind; count: number }
export interface WaveSpec { n: number; groups: WaveGroup[]; hpMul: number; fever: boolean }

/** Construit la vague n. `feverWave` = numéro de vague depuis le début de la fièvre (0 = pas de fièvre). */
export function buildWave(n: number, feverWave: number, rng: Rng): WaveSpec {
  const w = CONFIG.waves;
  let budget = w.baseBudget + w.budgetPerWave * (n - 1);
  let hpMul = 1 + w.hpGrowthPerWave * (n - 1);
  if (feverWave > 0) {
    budget *= w.feverBudgetMul * (1 + w.feverRampPerWave * (feverWave - 1));
    hpMul *= w.feverHpMul;
  }
  const specials = MONSTER_KINDS.filter((k) => k !== 'basic' && n >= w.unlock[k]);
  const groups: WaveGroup[] = [];
  let rest = budget;
  if (specials.length > 0) {
    const theme = rng.pick(specials);
    const threat = CONFIG.monsters[theme].threat;
    const count = Math.max(1, Math.floor((budget * w.themeShare) / threat));
    rest -= count * threat;
    groups.push({ kind: theme, count });
  }
  const basics = Math.max(0, Math.round(rest / CONFIG.monsters.basic.threat));
  if (basics > 0) groups.unshift({ kind: 'basic', count: basics });
  return { n, groups, hpMul, fever: feverWave > 0 };
}

/** Transforme une vague en entrées de file d'apparition à partir du tick donné. */
export function waveSpawns(spec: WaveSpec, startTick: number, source = 'wave'): SpawnEntry[] {
  const out: SpawnEntry[] = [];
  let t = startTick;
  for (const g of spec.groups) {
    for (let i = 0; i < g.count; i++) {
      out.push({ kind: g.kind, at: Math.round(t), hpMul: spec.hpMul, source });
      t += CONFIG.monsters[g.kind].spacing * CONFIG.tickRate;
    }
  }
  return out;
}

export function waveGold(n: number): number {
  return CONFIG.waves.goldBase + CONFIG.waves.goldPerWave * n;
}

export const firstWaveTick = () => secToTicks(CONFIG.waves.firstDelay);
