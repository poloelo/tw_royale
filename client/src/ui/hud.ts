// Barre du haut (or, revenus, soldats, phase) et barre de construction.
import { BUILDING_DEFS, BUILDING_KINDS, CONFIG, type BuildingKind, type WorldView } from '@tdr/shared';
import { el, formatTime, setText } from './dom';
import type { Tool, UiState } from './state';

export interface HudCallbacks {
  selectTool(tool: Tool): void;
  setSpeed?(speed: number): void;
}

const ICON: Record<BuildingKind, string> = { castle: '♜', field: '▤', market: '⛺', tower: '◉', wall: '▬', village: '⌂' };

export class Hud {
  private gold = el('b', 'gold');
  private income = el('span', 'muted');
  private soldiers = el('b');
  private phase = el('span', 'phase');
  private time = el('span', 'muted');
  private alive = el('span', 'muted');
  private buttons = new Map<BuildingKind, HTMLButtonElement>();

  constructor(private cb: HudCallbacks, seed: number) {
    const top = document.getElementById('topbar')!;
    const goldBox = el('span', 'stat', '<span class="label">Or</span> ');
    goldBox.append(this.gold, ' ', this.income);
    const solBox = el('span', 'stat', '<span class="label">Soldats</span> ');
    solBox.append(this.soldiers);
    top.append(goldBox, solBox, this.phase, el('span', 'spacer'), this.alive, this.time, el('span', 'muted', `graine ${seed}`));
    if (cb.setSpeed) {
      const btns: HTMLButtonElement[] = [];
      for (const s of [1, 2, 4]) {
        const b = el('button', s === 1 ? 'on' : '', `×${s}`);
        b.onclick = () => { cb.setSpeed!(s); btns.forEach((o) => o.classList.toggle('on', o === b)); };
        btns.push(b);
        top.appendChild(b);
      }
    }
    const bar = document.getElementById('buildbar')!;
    for (const kind of BUILDING_KINDS) {
      const def = BUILDING_DEFS[kind];
      const cost = kind === 'castle' ? 'placement' : kind === 'wall' ? `${CONFIG.wall.costPerUnit}/unité` : String(CONFIG.buildings[kind].cost);
      const b = el('button', 'btn', `<span class="key">${def.key}</span><span class="icon">${ICON[kind]}</span><span class="name">${def.name}</span><span class="cost">${cost}</span>`);
      b.title = def.description;
      b.onclick = () => this.cb.selectTool({ type: 'build', kind });
      bar.appendChild(b);
      this.buttons.set(kind, b);
    }
  }

  update(view: WorldView, ui: UiState) {
    setText(this.gold, String(view.me.gold));
    setText(this.income, `+${view.me.income}/s`);
    setText(this.soldiers, String(view.me.soldiers));
    const sec = Math.ceil(view.placementLeft / CONFIG.tickRate);
    setText(this.phase, view.phase === 'placement'
      ? (view.me.castleId === null ? `Posez votre château n'importe où — ${sec} s` : `Château posé (cliquez ailleurs pour le déplacer) — ${sec} s`)
      : view.phase === 'over' ? 'Partie terminée' : '');
    this.phase.classList.toggle('urgent', view.phase === 'placement');
    setText(this.time, formatTime(view.tick, CONFIG.tickRate));
    setText(this.alive, `${view.players.filter((p) => p.alive).length} en vie`);
    for (const [kind, b] of this.buttons) {
      const placement = view.phase === 'placement';
      const usable = kind === 'castle' ? placement : !placement;
      const affordable = kind === 'castle' || kind === 'wall' || view.me.gold >= CONFIG.buildings[kind].cost;
      b.disabled = !usable;
      b.classList.toggle('poor', !affordable);
      b.classList.toggle('active', ui.tool.type === 'build' && ui.tool.kind === kind);
    }
  }
}
