// Barre du bas (or, PV, tourelles, pouvoirs) et barre du haut (vague, temps).
import {
  CONFIG, POWER_DEFS, POWER_KINDS, TURRET_DEFS, TURRET_KINDS, type BoardView, type PowerKind, type TurretKind,
} from '@tdr/shared';
import { el, formatTime, hex, setText } from './dom';
import type { Tool, UiState } from './state';

export interface HudCallbacks {
  selectTool(tool: Tool): void;
  setSpeed?(speed: number): void;
}

export class Hud {
  private hp = el('span', 'value');
  private gold = el('span', 'value');
  private turretBtns = new Map<TurretKind, HTMLButtonElement>();
  private powerBtns = new Map<PowerKind, { btn: HTMLButtonElement; cd: HTMLElement; text: HTMLElement }>();
  private wave = el('span', 'wave');
  private next = el('span');
  private time = el('span', 'muted');
  private fever = el('span', 'fever hidden', '🔥 FIÈVRE');

  constructor(private cb: HudCallbacks, seed: number) {
    this.buildBottom();
    this.buildTop(seed);
  }

  private buildBottom() {
    const hud = document.getElementById('hud')!;
    const hpBox = el('div', 'stat hp', '<span class="label">PV</span>');
    hpBox.appendChild(this.hp);
    const goldBox = el('div', 'stat gold', '<span class="label">Or</span>');
    goldBox.appendChild(this.gold);
    hud.append(hpBox, goldBox, el('div', 'sep'));

    const turrets = el('div', 'group');
    TURRET_KINDS.forEach((kind, i) => {
      const def = TURRET_DEFS[kind];
      const b = el('button', 'btn');
      b.title = `${def.name} — ${def.description}`;
      b.innerHTML = `<span class="key">${i + 1}</span><span class="swatch" style="background:${hex(def.color)};border-radius:${kind === 'bank' ? '50%' : '3px'}"></span><span class="name">${def.name}</span><span class="cost">${CONFIG.turrets[kind][0].cost}</span>`;
      b.onclick = () => this.cb.selectTool({ type: 'build', kind });
      turrets.appendChild(b);
      this.turretBtns.set(kind, b);
    });
    hud.append(turrets, el('div', 'sep'));

    const powers = el('div', 'group');
    for (const p of POWER_KINDS) {
      const def = POWER_DEFS[p];
      const b = el('button', 'btn');
      b.title = `${def.name} — ${def.description}`;
      b.innerHTML = `<span class="key">${def.key}</span><span class="swatch" style="background:${hex(def.color)};border-radius:50%"></span><span class="name">${def.name}</span>`;
      const cd = el('div', 'cd');
      const text = el('div', 'cdtext');
      b.append(cd, text);
      b.onclick = () => this.cb.selectTool({ type: 'power', power: p });
      powers.appendChild(b);
      this.powerBtns.set(p, { btn: b, cd, text });
    }
    hud.appendChild(powers);
    hud.appendChild(el('div', 'help', 'Clic gauche tourelle : <b>surcharge</b><br>Clic droit tourelle : améliorer / vendre<br>Maj+clic : poser plusieurs · Échap : annuler'));
  }

  private buildTop(seed: number) {
    const top = document.getElementById('topbar')!;
    top.append(this.wave, this.next, this.fever, el('span', 'spacer'), this.time, el('span', 'muted', `graine ${seed}`));
    if (this.cb.setSpeed) {
      const btns: HTMLButtonElement[] = [];
      for (const s of [1, 2, 4]) {
        const b = el('button', s === 1 ? 'on' : '', `×${s}`);
        b.onclick = () => {
          this.cb.setSpeed!(s);
          btns.forEach((o) => o.classList.toggle('on', o === b));
        };
        btns.push(b);
        top.appendChild(b);
      }
    }
  }

  update(view: BoardView, ui: UiState) {
    setText(this.hp, String(view.hp));
    setText(this.gold, String(view.gold));
    for (const [kind, b] of this.turretBtns) {
      b.classList.toggle('poor', view.gold < CONFIG.turrets[kind][0].cost);
      b.classList.toggle('active', ui.tool.type === 'build' && ui.tool.kind === kind);
    }
    for (const [p, { btn, cd, text }] of this.powerBtns) {
      const left = view.powers[p];
      const total = CONFIG.powers[p].cooldown * CONFIG.tickRate;
      cd.style.height = `${(left / total) * 100}%`;
      setText(text, left > 0 ? String(Math.ceil(left / CONFIG.tickRate)) : '');
      btn.classList.toggle('active', ui.tool.type === 'power' && ui.tool.power === p);
    }
    setText(this.wave, view.wave.number > 0 ? `Vague ${view.wave.number}` : 'Préparez-vous');
    setText(this.next, `prochaine dans ${Math.ceil(view.wave.nextIn / CONFIG.tickRate)} s`);
    this.fever.classList.toggle('hidden', !view.wave.fever);
    setText(this.time, formatTime(view.tick, CONFIG.tickRate));
  }
}
