import type { Command, WorldView } from '../messages';
import type { PlayerId } from '../types';

/**
 * Un bot ne reçoit que sa vue filtrée (exactement ce qu'un humain voit)
 * et répond par des commandes ordinaires : aucune triche possible.
 */
export interface Bot {
  readonly id: PlayerId;
  think(view: WorldView): Command[];
}
