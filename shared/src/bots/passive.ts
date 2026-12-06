// Bot passif (phase 1) : s'installe près de l'eau, construit quelques champs et une tour, n'attaque jamais.
import { CONFIG } from '../config';
import type { Command, WorldView } from '../messages';
import { Rng } from '../rng';
import { buildCheck } from '../sim/build';
import type { BuildableKind, PlayerId } from '../types';
import { fertilityAt, type Terrain } from '../world/terrain';
import type { Bot } from './bot';

export class PassiveBot implements Bot {
  private rng: Rng;
  private placed = false;

  constructor(readonly id: PlayerId, private terrain: Terrain, seed: number) {
    this.rng = new Rng(seed);
  }

  think(view: WorldView): Command[] {
    if (!view.me.alive) return [];
    if (view.phase === 'placement') return this.placed ? [] : this.chooseCastle(view);
    const castle = view.buildings.find((b) => b.id === view.me.castleId);
    if (!castle) return [];
    const mine = view.buildings.filter((b) => b.owner === this.id);
    const count = (k: string) => mine.filter((b) => b.kind === k).length;
    if (count('field') < 4 && view.me.gold >= CONFIG.buildings.field.cost) return this.buildNear(view, castle, 'field');
    if (count('tower') < 1 && view.me.gold >= CONFIG.buildings.tower.cost) return this.buildNear(view, castle, 'tower');
    if (castle.level < 2 && view.me.gold >= CONFIG.castle.upgradeCost[castle.level] + 50) return [{ t: 'upgrade', id: castle.id }];
    return [];
  }

  private chooseCastle(view: WorldView): Command[] {
    let best: { x: number; y: number; s: number } | null = null;
    for (let i = 0; i < 300; i++) {
      const x = this.rng.next() * this.terrain.size, y = this.rng.next() * this.terrain.size;
      if (buildCheck({ terrain: this.terrain, buildings: view.buildings, resources: view.resources }, this.id, 'castle', x, y)) continue;
      const s = fertilityAt(this.terrain, x, y) * 100 + this.rng.next() * 120;
      if (!best || s > best.s) best = { x, y, s };
    }
    if (!best) return [];
    this.placed = true;
    return [{ t: 'placeCastle', x: Math.round(best.x), y: Math.round(best.y) }];
  }

  private buildNear(view: WorldView, castle: { x: number; y: number }, kind: BuildableKind): Command[] {
    const reach = CONFIG.territory.radius.castle * 0.8;
    let best: { x: number; y: number; s: number } | null = null;
    for (let i = 0; i < 60; i++) {
      const a = this.rng.next() * Math.PI * 2, d = 90 + this.rng.next() * (reach - 90);
      const x = castle.x + Math.cos(a) * d, y = castle.y + Math.sin(a) * d;
      if (buildCheck({ terrain: this.terrain, buildings: view.buildings, territory: view.territory, resources: view.resources }, this.id, kind, x, y)) continue;
      const s = kind === 'field' ? fertilityAt(this.terrain, x, y) : -Math.abs(d - 200);
      if (!best || s > best.s) best = { x, y, s };
    }
    return best ? [{ t: 'build', kind, x: Math.round(best.x), y: Math.round(best.y) }] : [];
  }
}
