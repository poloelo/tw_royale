// Refonte « Lieux » (étape 2) : guide du début. Les lieux neutres les plus faciles autour de son château sont mis en
// évidence sur la carte (`ui.guide`), avec la consigne « Prends les villages autour de toi » ; il disparaît après
// quelques prises ou au bout de `lieux.guide.seconds` s.
import { CONFIG, NEUTRAL, type EntityId, type WorldView } from '@tdr/shared';
import { el } from './dom';
import type { UiState } from './state';

export class Guide {
  private root = el('div', 'guide hidden');
  private chosen: EntityId[] | null = null;
  private done = false;

  /** `on` : réglage « Premiers pas » du menu ; sans lui, rien n'est montré. */
  constructor(private ui: UiState, on = true) {
    document.body.appendChild(this.root);
    this.done = !on;
  }

  update(view: WorldView) {
    const G = CONFIG.lieux.guide;
    if (this.done || view.spectator || !view.me.alive || view.phase !== 'play') return this.finish();
    const castle = view.buildings.find((b) => b.id === view.me.castleId);
    if (!castle) return this.finish();
    if (!this.chosen) {
      // les plus faciles : la plus petite défense (garnison × défense), puis la plus proche
      const near = view.buildings.filter((b) => b.owner === NEUTRAL && b.kind in CONFIG.lieux.kinds && Math.hypot(b.x - castle.x, b.y - castle.y) <= G.reach);
      near.sort((a, b) => a.garrison * (a.defense ?? 1) - b.garrison * (b.defense ?? 1) || Math.hypot(a.x - castle.x, a.y - castle.y) - Math.hypot(b.x - castle.x, b.y - castle.y));
      this.chosen = near.slice(0, G.count).map((b) => b.id);
    }
    const taken = this.chosen.filter((id) => view.buildings.find((b) => b.id === id)?.owner !== NEUTRAL).length;
    if (view.me.lieux > G.count || taken >= this.chosen.length || view.tick / CONFIG.tickRate > G.seconds) { this.done = true; return this.finish(); }
    this.ui.guide = this.chosen.filter((id) => view.buildings.find((b) => b.id === id)?.owner === NEUTRAL);
    const picked = this.ui.picked.includes(castle.id);
    const html = `<b>Prends les villages autour de toi</b><span class="sub">${picked ? '<b>Clic droit</b> sur un lieu entouré pour y envoyer des hommes' : 'Clic sur ton château, puis <b>clic droit</b> sur un lieu entouré'} · ${taken} / ${this.chosen.length}</span>`;
    if (this.root.innerHTML !== html) this.root.innerHTML = html;
    this.root.classList.remove('hidden');
  }

  private finish() {
    this.ui.guide = [];
    this.root.classList.add('hidden');
  }
}
