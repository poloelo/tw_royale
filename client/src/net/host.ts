import type { Command, PlayerId, Replay, RoadNet, Terrain, ViewObserve, WorldView } from '@tdr/shared';
import type { ObserveSource } from '../render/observeLayer';

export interface HostInfo { seed: number; playerId: PlayerId; terrain: Terrain; /** Réseau de routes (rework « routes »), fixe pour la partie. */ roadNet?: RoadNet | null }

/** Source des états : simulation locale (phase 1) ou serveur (phase 2). */
export interface GameHost {
  onSnapshot: (view: WorldView) => void;
  init(): Promise<HostInfo>;
  send(cmd: Command): void;
  start(): void;
  stop(): void;
  /** L'accéléré de la partie jusqu'ici (étape 5), si la source le garde. */
  replay?(): Replay | null;
  /** Observation d'une partie personnalisée (partie locale seulement) : ce que montre la vue, et la partie elle-même. */
  setObserve?(o: ViewObserve): void;
  observed?(): ObserveSource;
  /** Le journal complet de la partie jusqu'ici, en un fichier (partie locale seulement) : « Télécharger le journal ». */
  journalFile?(): { name: string; text: string };
}
