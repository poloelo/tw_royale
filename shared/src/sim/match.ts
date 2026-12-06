// Une partie : plusieurs plateaux, une horloge, des vagues communes.
// Phase 1 : un seul joueur. Les envois/ciblage arrivent en phase 2.
import { CONFIG, secToTicks } from '../config';
import type { Command } from '../messages';
import { Rng } from '../rng';
import { addGold, createBoard, enqueueSpawns, type Board } from './board';
import { applyCommand } from './commands';
import { stepBoard } from './step';
import { buildWave, firstWaveTick, waveGold, waveSpawns, type WaveSpec } from './waves';

export class Match {
  readonly seed: number;
  readonly rng: Rng;
  readonly boards = new Map<string, Board>();
  tick = 0;
  waveNumber = 0;
  nextWaveTick = firstWaveTick();
  lastWave: WaveSpec | null = null;
  private pending: { playerId: string; cmd: Command }[] = [];

  constructor(seed: number, playerIds: string[]) {
    this.seed = seed;
    this.rng = new Rng(seed);
    for (const id of playerIds) this.boards.set(id, createBoard(id));
  }

  get feverStartTick(): number {
    return secToTicks(CONFIG.waves.feverStart);
  }

  get fever(): boolean {
    return this.tick >= this.feverStartTick;
  }

  /** Les commandes sont appliquées au début du tick suivant, dans l'ordre de réception. */
  queueCommand(playerId: string, cmd: Command): void {
    this.pending.push({ playerId, cmd });
  }

  step(): void {
    this.tick++;
    for (const b of this.boards.values()) b.events = [];
    for (const { playerId, cmd } of this.pending) {
      const b = this.boards.get(playerId);
      if (!b) continue;
      const err = applyCommand(b, cmd, this.tick);
      if (err) b.events.push({ e: 'error', msg: err });
    }
    this.pending = [];
    if (this.tick >= this.nextWaveTick) this.launchWave();
    for (const b of this.boards.values()) stepBoard(b, this.tick);
  }

  private launchWave(): void {
    const n = ++this.waveNumber;
    const interval = secToTicks(CONFIG.waves.interval);
    const feverWave = this.fever ? Math.floor((this.tick - this.feverStartTick) / interval) + 1 : 0;
    const spec = buildWave(n, feverWave, this.rng);
    this.lastWave = spec;
    const gold = waveGold(n);
    for (const b of this.boards.values()) {
      if (!b.alive) continue;
      enqueueSpawns(b, waveSpawns(spec, this.tick));
      addGold(b, gold);
      b.events.push({ e: 'wave', n, fever: spec.fever, gold });
    }
    this.nextWaveTick = this.tick + interval;
  }

  get alivePlayers(): Board[] {
    return [...this.boards.values()].filter((b) => b.alive);
  }
}
