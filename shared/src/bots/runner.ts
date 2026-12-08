// Fait réfléchir les bots à intervalles réguliers (décalés entre eux) via leur vue filtrée.
import { CONFIG } from '../config';
import type { Command, GameEvent } from '../messages';
import type { PlayerId } from '../types';
import type { Match } from '../sim/match';
import type { Bot } from './bot';

export class BotRunner {
  private interval = Math.max(1, Math.round(CONFIG.bots.perceiveInterval * CONFIG.tickRate));
  /** Événements depuis la dernière réflexion de chaque bot (filtrés par sa vision au moment de réfléchir). */
  private buffer: GameEvent[][] = [];

  /** Optionnel : appelé pour chaque commande envoyée par un bot (journal d'analyse). */
  onCommand: ((bot: PlayerId, cmd: Command) => void) | null = null;

  constructor(private match: Match, readonly bots: Bot[]) {
    this.buffer = bots.map(() => []);
  }

  /** À appeler avant chaque `match.step()`. */
  tick() {
    const w = this.match.world;
    const t = w.tick;
    this.bots.forEach((bot, i) => {
      const buf = this.buffer[i];
      for (const e of w.events) if (e.e !== 'shot' && e.e !== 'error') buf.push(e);
      if ((t + i * 7) % this.interval !== 0) return;
      this.buffer[i] = [];
      for (const cmd of bot.think(this.match.viewFor(bot.id, buf))) {
        this.onCommand?.(bot.id, cmd);
        this.match.queueCommand(bot.id, cmd);
      }
    });
  }
}
