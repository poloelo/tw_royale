import { BotRunner, CONFIG, Match, StrategicBot, botSpecs, generateTerrain, makeBots, scaleWorld, type Difficulty, type MapType, type Personality, type Command, type Terrain, type WorldView } from '@tdr/shared';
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
    const n = Math.max(0, Math.min(CONFIG.bots.maxCount, Math.floor(botCount)));
    // la carte : taille choisie (sinon équilibrée pour le nombre de joueurs), neutres en proportion de la surface ;
    // les châteaux partent des emplacements de l'aperçu du menu (startSpots, mêmes arguments)
    scaleWorld(n + (spectate ? 0 : 1), opts.map ?? 'continent', opts.size);
    this.terrain = generateTerrain(seed, opts.map ?? 'continent');
    const specs = botSpecs(n, seed);
    this.me = spectate ? SPECTATOR : ME;
    this.match = new Match(seed, spectate ? specs : [{ id: ME, name: opts.name || 'Vous', isBot: false }, ...specs], this.terrain);
    const bots = makeBots(specs, this.terrain, seed, opts.difficulty ?? 'normal');
    if (auto && !spectate) bots.push(new StrategicBot(ME, this.terrain, seed * 7 + 1, auto));
    this.runner = new BotRunner(this.match, bots);
  }

  async init(): Promise<HostInfo> {
    return { seed: this.seed, playerId: this.me, terrain: this.terrain };
  }

  send(cmd: Command) {
    if (this.me === ME) this.match.queueCommand(ME, cmd);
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
