import type { BoardView, Command } from '@tdr/shared';

/** Source des états de jeu : simulation locale (phase 1) ou serveur (phase 2). */
export interface GameHost {
  onSnapshot: (view: BoardView) => void;
  send(cmd: Command): void;
  start(): void;
  stop(): void;
}
