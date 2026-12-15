import {
  BotRunner, CONFIG, Journal, Match, createGame, type Game, type CustomChange, type CustomSettings, type Difficulty, type MapType, type Personality, type Command,
  type PlayerId, type SeigneurBot, type Terrain, type ViewObserve, type WorldView,
} from '@tdr/shared';
import { timed } from '../perf';
import type { GameHost, HostInfo } from './host';
import { journalFile } from './journalFile';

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
  /** Partie personnalisée : options changées (vide : partie normale) ; observation demandée (vue). */
  readonly changes: CustomChange[];
  observe: ViewObserve = {};
  /** Une vue à envoyer même sans pas de simulation (observation changée pendant la pause). */
  private dirty = false;
  /** Les bots de la partie (calques d'observation). */
  readonly bots: SeigneurBot[];
  /** Lieux pris et perdus par chaque royaume depuis le début (panneau Stats ; neutres compris dans les prises). */
  readonly tally = new Map<PlayerId, { won: number; lost: number }>();
  /** Journal complet de la partie, le même que celui des mesures (`npm run sim`) : bouton « Télécharger le journal ». */
  private journal: Journal;
  private game: Game;

  /** `auto` : une personnalité de bot joue à votre place (démonstration, captures). `spectate` : pas de royaume, carte entière visible. */
  constructor(private seed: number, botCount = CONFIG.bots.defaultCount, auto: Personality | null = null, spectate = false,
    opts: { difficulty?: Difficulty; map?: MapType; name?: string; size?: number; custom?: CustomSettings | null } = {}) {
    // même montage que les scripts sans rendu (createGame) : taille, type de carte, terrain, joueurs, bots
    const g = createGame({ seed, bots: botCount, map: opts.map, size: opts.size, difficulty: opts.difficulty, custom: opts.custom ?? null,
      human: spectate ? null : { id: ME, name: opts.name || 'Vous', auto } });
    this.changes = g.changes;
    this.bots = g.bots;
    this.me = spectate ? SPECTATOR : ME;
    this.terrain = g.terrain;
    this.match = g.match;
    this.runner = g.runner;
    this.game = g;
    this.journal = new Journal(g, opts.custom?.name);
    this.runner.onCommand = (bot, cmd) => this.journal.onCommand(bot, cmd);
  }

  async init(): Promise<HostInfo> {
    return { seed: this.seed, playerId: this.me, terrain: this.terrain, roadNet: this.match.world.roadNet };
  }

  /** Change ce que montre la vue (vision totale, garnisons exactes) ; renvoie tout de suite une vue, même en pause. */
  setObserve(o: ViewObserve) { this.observe = o; this.dirty = true; }

  /** La partie elle-même (observation : panneau Stats, calques). */
  get world() { return this.match.world; }
  observed() { return { world: this.match.world, bots: this.bots, tally: this.tally }; }

  /** L'accéléré noté par la simulation. */
  replay() { return this.match.replay.replay; }

  send(cmd: Command) {
    if (this.me !== ME) return;
    this.match.queueCommand(ME, cmd);
    // l'ordre du joueur, noté « joueur » dans le journal (un royaume joué par un bot y est déjà par runner.onCommand)
    if (!this.bots.some((b) => b.id === ME)) this.journal.onCommand(ME, cmd);
  }

  /** Le journal de la partie jusqu'ici, en un fichier JSON (nom et contenu). */
  journalFile() { return journalFile(this.game, this.journal, this.seed); }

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
        timed('simulation : bots', () => this.runner.tick());
        timed('simulation : tick', () => this.match.step());
        timed('simulation : journal', () => this.journal.tick());
        for (const e of this.match.world.events) {
          events.push(e);
          if (e.e === 'lieuTaken') {
            const by = this.tally.get(e.by) ?? { won: 0, lost: 0 }, from = this.tally.get(e.from) ?? { won: 0, lost: 0 };
            by.won++; from.lost++;
            this.tally.set(e.by, by).set(e.from, from);
          }
        }
      }
      if (steps >= 40) this.acc = 0;
      if (steps > 0 || this.dirty) {
        this.dirty = false;
        const view = timed('simulation : vue', () => this.match.viewFor(this.me, events, this.observe));
        this.onSnapshot(view);
      }
    }, tickMs / 2);
  }

  /** Mesure des performances (`?perf=1`) : avance la partie de `seconds` s d'un coup, sans image, comme si elle
   *  avait tourné ; la vue suivante repart de là. */
  skip(seconds: number) {
    const n = Math.round(seconds * CONFIG.tickRate);
    for (let i = 0; i < n && this.match.world.phase !== 'over'; i++) { this.runner.tick(); this.match.step(); this.journal.tick(); }
    this.dirty = true;
  }

  stop() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
