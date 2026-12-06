import type { Command, PlayerId, Terrain, WorldView } from '@tdr/shared';

export interface HostInfo { seed: number; playerId: PlayerId; terrain: Terrain }

/** Source des états : simulation locale (phase 1) ou serveur (phase 2). */
export interface GameHost {
  onSnapshot: (view: WorldView) => void;
  init(): Promise<HostInfo>;
  send(cmd: Command): void;
  start(): void;
  stop(): void;
}
