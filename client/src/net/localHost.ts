import { BotRunner, CONFIG, Match, createGame, type Difficulty, type MapType, type Personality, type Command, type Terrain, type WorldView } from '@tdr/shared';
import type { GameHost, HostInfo } from './host';

const ME = 'me';
/** Identifiant du spectateur : hors partie, il voit toute la carte. */
const SPECTATOR = 'spectator';

/** Partie locale : la simulation tourne dans le navigateur, contre des bots à personnalités. */
export class LocalHost implements GameHost {
  onSnapshot: (view: WorldView) => void = () => {};
  speed = 1;
  private match: Match;
  private runner: BotRunner;
  private terrain: Terrain;
  private timer: number | null = null;
  private last = 0;
  private acc = 0;

  private me: string;

  /** `auto` : une personnalité de bot joue à votre place (démonstration, captures). `spectate` : pas de royaume, carte entière visible. */
  constructor(private seed: number, botCount = CONFIG.bots.defaultCount, auto: Personality | null = null, spectate = false,
    opts: { difficulty?: Difficulty; map?: MapType; name?: string; size?: number } = {}) {
    // même montage que les scripts sans rendu (createGame) : taille, type de carte, terrain, joueurs, bots
    const g = createGame({ seed, bots: botCount, map: opts.map, size: opts.size, difficulty: opts.difficulty,
      human: spectate ? null : { id: ME, name: opts.name || 'Vous', auto } });
    this.me = spectate ? SPECTATOR : ME;
    this.terrain = g.terrain;
    this.match = g.match;
    this.runner = g.runner;
  }

  async init(): Promise<HostInfo> {
    return { seed: this.seed, playerId: this.me, terrain: this.terrain };
  }

  /** L'accéléré noté par la simulation. */
  replay() { return this.match.replay.replay; }

  send(cmd: Command) {
    if (this.me === ME) this.match.queueCommand(ME, cmd);
  }

  start() {
    const tickMs = 1000 / CONFIG.tickRate;
    this.last = performance.now();
    this.timer = window.setInterval(() => {
      const now = performance.now();
      // le placement se joue toujours en temps réel : à ×4, il ne durerait que 5 s
      this.acc += (now - this.last) * (this.match.world.phase === 'placement' ? 1 : this.speed);
      this.last = now;
      let steps = 0;
      const events: WorldView['events'] = [];
      while (this.acc >= tickMs && steps < 40) {
        this.acc -= tickMs;
        steps++;
        this.runner.tick();
        this.match.step();
        for (const e of this.match.world.events) events.push(e);
      }
      if (steps >= 40) this.acc = 0;
      if (steps > 0) {
        const view = this.match.viewFor(this.me, events);
        this.onSnapshot(view);
      }
    }, tickMs / 2);
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
