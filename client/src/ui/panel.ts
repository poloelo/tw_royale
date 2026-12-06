// Panneau de la tourelle sélectionnée (clic droit).
import {
  CONFIG, PRIORITIES, PRIORITY_NAMES, TURRET_DEFS, type BoardView, type Command, type TurretView,
} from '@tdr/shared';

export class TurretPanel {
  private root = document.getElementById('panel')!;
  private key = '';

  constructor(private send: (cmd: Command) => void, private deselect: () => void) {
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      const id = Number(b.dataset.id);
      const action = b.dataset.action;
      if (action === 'upgrade') this.send({ t: 'upgrade', id });
      else if (action === 'sell') { this.send({ t: 'sell', id }); this.deselect(); }
      else if (action === 'prio') this.send({ t: 'priority', id, priority: b.dataset.prio as TurretView['priority'] });
    });
  }

  update(view: BoardView, selected: number | null) {
    const t = selected === null ? undefined : view.turrets.find((o) => o.id === selected);
    if (!t) {
      this.root.classList.add('hidden');
      this.key = '';
      if (selected !== null) this.deselect();
      return;
    }
    const levels = CONFIG.turrets[t.kind];
    const next = levels[t.level + 1];
    const canUp = !!next && view.gold >= next.cost;
    const key = `${t.id}|${t.level}|${t.priority}|${canUp}|${t.kills}`;
    if (key === this.key) return;
    this.key = key;
    this.root.classList.remove('hidden');
    const cur = levels[t.level];
    const invested = levels.slice(0, t.level + 1).reduce((s, l) => s + l.cost, 0);
    const refund = Math.floor(invested * CONFIG.player.sellRefund);
    const stat = (label: string, a: number | undefined, b: number | undefined, unit = '') =>
      a === undefined || a === 0 ? '' : `<div class="row"><span>${label}</span><b>${a}${unit}${b !== undefined && b !== a ? ` <span class="next">→ ${b}${unit}</span>` : ''}</b></div>`;
    const rows = t.kind === 'bank'
      ? stat(`Or / ${CONFIG.bankInterval} s`, cur.income, next?.income)
      : stat('Dégâts', cur.damage, next?.damage) + stat('Portée', cur.range, next?.range) + stat('Cadence', cur.rate, next?.rate, '/s')
        + stat('Zone', cur.splash, next?.splash) + stat('Ralentit', cur.slow && cur.slow * 100, next?.slow && next.slow * 100, '%');
    const prios = t.kind === 'bank' ? '' : `<div class="prios">${PRIORITIES.map((p) =>
      `<button data-action="prio" data-prio="${p}" data-id="${t.id}" class="${t.priority === p ? 'on' : ''}">${PRIORITY_NAMES[p]}</button>`).join('')}</div>`;
    this.root.innerHTML = `
      <h3>${TURRET_DEFS[t.kind].name} · niv. ${t.level + 1}</h3>
      <div class="row"><span>Éliminations</span><b>${t.kills}</b></div>
      ${rows}
      <div class="actions">
        <button data-action="upgrade" data-id="${t.id}" ${canUp ? '' : 'disabled'}>${next ? `Améliorer (${next.cost}) [U]` : 'Niveau max'}</button>
        <button data-action="sell" data-id="${t.id}">Vendre +${refund} [V]</button>
      </div>
      ${prios}
      <div class="hint">${t.kind === 'bank' ? '' : 'Clic gauche sur la tourelle : surcharge (cadence ×2 pendant 3 s, puis inactive 5 s).'}</div>`;
  }
}
