// Fait réfléchir les bots à intervalles réguliers (décalés entre eux) via leur vue filtrée.
import { CONFIG } from '../config';
import type { Match } from '../sim/match';
import type { Bot } from './bot';

export class BotRunner {
  private interval = Math.max(1, Math.round(CONFIG.bots.thinkInterval * CONFIG.tickRate));

  constructor(private match: Match, readonly bots: Bot[]) {}

  /** À appeler avant chaque `match.step()`. */
  tick() {
    const t = this.match.world.tick;
    this.bots.forEach((bot, i) => {
      if ((t + i * 7) % this.interval !== 0) return;
      for (const cmd of bot.think(this.match.viewFor(bot.id))) this.match.queueCommand(bot.id, cmd);
    });
  }
}
