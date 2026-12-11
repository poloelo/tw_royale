import type { Command, PlayerId, Replay, Terrain, WorldView } from '@tdr/shared';

export interface HostInfo { seed: number; playerId: PlayerId; terrain: Terrain }

/** Source des états : simulation locale (phase 1) ou serveur (phase 2). */
export interface GameHost {
  onSnapshot: (view: WorldView) => void;
  init(): Promise<HostInfo>;
  send(cmd: Command): void;
  start(): void;
  stop(): void;
  /** L'accéléré de la partie jusqu'ici (étape 5), si la source le garde. */
  replay?(): Replay | null;
}
