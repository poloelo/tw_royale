import { BotRunner, CONFIG, Match, PassiveBot, generateTerrain, type Command, type Terrain, type WorldView } from '@tdr/shared';
import type { GameHost, HostInfo } from './host';

const ME = 'me';

/** Phase 1 : la simulation tourne dans le navigateur, contre un bot passif. */
export class LocalHost implements GameHost {
  onSnapshot: (view: WorldView) => void = () => {};
  speed = 1;
  private match: Match;
  private runner: BotRunner;
  private terrain: Terrain;
  private timer: number | null = null;
  private last = 0;
  private acc = 0;

  constructor(private seed: number) {
    this.terrain = generateTerrain(seed);
    this.match = new Match(seed, [
      { id: ME, name: 'Vous', isBot: false },
      { id: 'bot1', name: 'Aldric (passif)', isBot: true },
    ], this.terrain);
    this.runner = new BotRunner(this.match, [new PassiveBot('bot1', this.terrain, seed + 1)]);
  }

  async init(): Promise<HostInfo> {
    return { seed: this.seed, playerId: ME, terrain: this.terrain };
  }

  send(cmd: Command) {
    this.match.queueCommand(ME, cmd);
  }

  start() {
    const tickMs = 1000 / CONFIG.tickRate;
    this.last = performance.now();
    this.timer = window.setInterval(() => {
      const now = performance.now();
      this.acc += (now - this.last) * this.speed;
      this.last = now;
      let steps = 0;
      const events: WorldView['events'] = [];
      while (this.acc >= tickMs && steps < 40) {
        this.acc -= tickMs;
        steps++;
        this.runner.tick();
        this.match.step();
        events.push(...this.match.viewFor(ME).events);
      }
      if (steps >= 40) this.acc = 0;
      if (steps > 0) {
        const view = this.match.viewFor(ME);
        view.events = events;
        this.onSnapshot(view);
      }
    }, tickMs / 2);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
