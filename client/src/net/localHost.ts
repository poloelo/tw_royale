import { CONFIG, Match, toBoardView, type BoardView, type Command } from '@tdr/shared';
import type { GameHost } from './host';

const PLAYER = 'me';

/** Fait tourner la simulation dans le navigateur, au même rythme que le futur serveur. */
export class LocalHost implements GameHost {
  onSnapshot: (view: BoardView) => void = () => {};
  /** Accélération (tests uniquement en local). */
  speed = 1;
  readonly match: Match;
  private timer: number | null = null;
  private last = 0;
  private acc = 0;

  constructor(seed: number) {
    this.match = new Match(seed, [PLAYER]);
  }

  send(cmd: Command): void {
    this.match.queueCommand(PLAYER, cmd);
  }

  start(): void {
    const tickMs = 1000 / CONFIG.tickRate;
    this.last = performance.now();
    this.timer = window.setInterval(() => {
      const now = performance.now();
      this.acc += (now - this.last) * this.speed;
      this.last = now;
      // En accéléré, plusieurs ticks par appel : on n'envoie que le dernier état,
      // mais avec les événements de tous les ticks.
      let steps = 0;
      const events: BoardView['events'] = [];
      while (this.acc >= tickMs && steps < 40) {
        this.acc -= tickMs;
        steps++;
        this.match.step();
        events.push(...this.match.boards.get(PLAYER)!.events);
      }
      if (steps >= 40) this.acc = 0;
      if (steps > 0) {
        const view = toBoardView(this.match.boards.get(PLAYER)!, this.match);
        view.events = events;
        this.onSnapshot(view);
      }
    }, tickMs / 2);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
