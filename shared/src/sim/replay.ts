// L'accéléré de fin de partie (refonte « Lieux », étape 5) : toutes les `lieux.replay.every` s de jeu, on note le maître
// de chaque lieu et le territoire (une case sur `stride` dans chaque sens). À la fin, le client rejoue ces images en
// `lieux.replay.seconds` s environ. Tout est révélé : l'accéléré se regarde une fois la partie finie (ou après son
// élimination).
import { CONFIG } from '../config';
import { NEUTRAL, type EntityId, type LieuKind, type PlayerId } from '../types';
import { isLieu } from './lieux';
import type { World } from './state';
import { territory } from './territory';

export interface ReplayLieu { x: number; y: number; kind: LieuKind }
export interface ReplayFrame {
  /** Secondes de jeu. */
  t: number;
  /** Maître de chaque lieu de `Replay.lieux` : index dans `players`, −1 neutre, −2 pas encore là ou disparu. */
  owners: Int8Array;
  /** Maître de chaque case du territoire réduit (m × m) : index dans `players`, −1 personne. */
  cells: Int8Array;
  /** Royaumes encore en vie. */
  alive: number;
}
export interface Replay {
  /** Taille du monde (u). */
  size: number;
  /** Côté de la grille réduite (cases) et taille d'une case (u). */
  m: number;
  cell: number;
  players: { id: PlayerId; name: string; color: number; pattern: number }[];
  lieux: ReplayLieu[];
  frames: ReplayFrame[];
  /** Vainqueur (index dans `players`), s'il y en a un. */
  winner: number;
}

export class ReplayRecorder {
  readonly replay: Replay;
  private index = new Map<EntityId, number>();
  private pidx = new Map<PlayerId, number>();
  private done = false;

  constructor(world: World) {
    const players = [...world.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color, pattern: p.pattern }));
    players.forEach((p, i) => this.pidx.set(p.id, i));
    this.replay = { size: CONFIG.world.size, m: 0, cell: 0, players, lieux: [], frames: [], winner: -1 };
  }

  /** À chaque tick : une image toutes les `every` s, et une dernière à la fin de la partie. */
  record(world: World) {
    if (this.done) return;
    const over = world.phase === 'over';
    const every = Math.round(CONFIG.lieux.replay.every * CONFIG.tickRate);
    if (!over && world.tick % every !== 0) return;
    // les couleurs sont attribuées au départ ; on les relit à la première image (même ordre)
    if (!this.replay.frames.length) for (const p of this.replay.players) { const w = world.players.get(p.id); if (w) { p.color = w.color; p.pattern = w.pattern; } }
    for (const b of world.buildings.values()) {
      if (!isLieu(b) || this.index.has(b.id)) continue;
      this.index.set(b.id, this.replay.lieux.length);
      this.replay.lieux.push({ x: Math.round(b.x), y: Math.round(b.y), kind: b.kind as LieuKind });
    }
    const owners = new Int8Array(this.replay.lieux.length).fill(-2);
    for (const b of world.buildings.values()) {
      const k = this.index.get(b.id);
      if (k === undefined) continue;
      owners[k] = b.owner === NEUTRAL ? -1 : this.pidx.get(b.owner) ?? -1;
    }
    const t = territory(world), stride = CONFIG.lieux.replay.stride;
    const m = Math.ceil(t.n / stride);
    this.replay.m = m;
    this.replay.cell = t.cell * stride;
    const map = t.ids.map((id) => this.pidx.get(id) ?? -1);
    const cells = new Int8Array(m * m);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      const o = t.owner[Math.min(t.n - 1, y * stride) * t.n + Math.min(t.n - 1, x * stride)];
      cells[y * m + x] = o < 0 ? -1 : map[o];
    }
    const alive = [...world.players.values()].filter((p) => p.alive).length;
    this.replay.frames.push({ t: Math.round(world.tick / CONFIG.tickRate), owners, cells, alive });
    if (over) {
      this.done = true;
      const w = world.winners[0];
      this.replay.winner = w ? this.pidx.get(w) ?? -1 : -1;
    }
  }
}
