// Observation d'une partie personnalisée (client seulement, sans effet sur la partie) : panneau Stats (touche K),
// chaque royaume en direct, et panneau Observation (touche O) pour allumer ou éteindre les calques en jouant.
import { CONFIG, DIFFICULTY_NAMES, NEUTRAL, isLieu, type PlayerId } from '@tdr/shared';
import { blasonSvg } from '../render/blason';
import type { ObserveSource } from '../render/observeLayer';
import { OBSERVE_OPTIONS } from './custom';
import { el } from './dom';

const KINDS: { kind: string; short: string; name: string }[] = [
  { kind: 'village', short: 'Vg', name: 'villages' },
  { kind: 'bourg', short: 'Bg', name: 'bourgs' },
  { kind: 'ville', short: 'Vl', name: 'villes' },
];

/** Tableau de chaque royaume, rafraîchi toutes les `observe.statsEvery` ms. */
export class StatsPanel {
  readonly root = el('div', 'obs-stats hidden');
  private last = -1e9;
  /** Hommes recrutés depuis le début, par royaume, une fois par seconde de partie (recrues par minute). */
  private samples: { t: number; p: Map<PlayerId, number> }[] = [];

  constructor(open: boolean) {
    this.root.classList.toggle('hidden', !open);
    document.body.appendChild(this.root);
  }

  get open() { return !this.root.classList.contains('hidden'); }
  toggle() { this.root.classList.toggle('hidden'); this.last = -1e9; }

  update(src: ObserveSource, now: number, colorOf: (p: PlayerId) => number, patternOf: (p: PlayerId) => number) {
    const w = src.world, O = CONFIG.lieux.observe;
    // échantillons : une fois par seconde de partie, gardés sur `rateWindow` s
    const t = w.tick / CONFIG.tickRate;
    if (!this.samples.length || t - this.samples[this.samples.length - 1].t >= 1) {
      this.samples.push({ t, p: new Map([...w.players.values()].map((p) => [p.id, p.stats.soldiersProduced])) });
      while (this.samples.length > 2 && t - this.samples[1].t >= O.rateWindow) this.samples.shift();
    }
    if (!this.open || now - this.last < O.statsEvery) return;
    this.last = now;
    const first = this.samples[0], span = Math.max(1, t - first.t);
    const bots = new Map(src.bots.map((b) => [b.id, b]));
    const rows = [...w.players.values()].filter((p) => p.id !== NEUTRAL).map((p) => {
      const kinds = new Map<string, number>();
      let castles = 0, garrison = 0, columns = 0;
      for (const b of w.buildings.values()) {
        if (b.owner !== p.id || !isLieu(b)) continue;
        if (b.kind === 'castle') { if (!(b.buildLeft > 0)) castles++; }
        else kinds.set(b.kind, (kinds.get(b.kind) ?? 0) + 1);
        garrison += Math.max(0, b.garrison);
      }
      for (const a of w.armies.values()) if (a.owner === p.id && !a.dead) columns += a.count;
      const lieux = castles + [...kinds.values()].reduce((n, k) => n + k, 0);
      const rate = ((p.stats.soldiersProduced - (first.p.get(p.id) ?? 0)) / span) * 60;
      const naps = [...p.naps.values()].filter((u) => u > w.tick).length;
      const tally = src.tally.get(p.id) ?? { won: 0, lost: 0 };
      const bot = p.alive ? bots.get(p.id)?.observed() : undefined;
      return { p, kinds, castles, lieux, garrison, columns, rate, naps, tally, bot };
    }).sort((a, b) => Number(b.p.alive) - Number(a.p.alive) || b.lieux - a.lieux || b.garrison + b.columns - a.garrison - a.columns);
    const name = (pid: PlayerId) => w.players.get(pid)?.name ?? pid;
    const traitor = (p: (typeof rows)[number]['p']) => p.traitorUntil > w.tick;
    this.root.innerHTML = `<div class="obs-head"><b>Stats</b> <span class="muted">· en direct · K pour fermer · recrues sur ${Math.round(span)} s</span></div>
      <table><tr class="muted"><td>Royaume</td><td title="Difficulté du bot">Bot</td><td title="Lieux : villages, bourgs, villes">Lieux</td><td title="Châteaux achevés">Ch.</td>
      <td title="Hommes dans les garnisons">Garn.</td><td title="Hommes en colonnes">Col.</td><td title="Hommes recrutés par minute (mesurés)">Rec./min</td>
      <td title="Pactes de non-agression en cours">Pactes</td><td title="Trahisons (toute la partie)">Trah.</td><td title="Lieux pris (neutres compris) / perdus">Prises</td><td title="Royaume que vise le bot">Vise</td></tr>
      ${rows.map((r) => `<tr class="${r.p.alive ? '' : 'dead'}"><td>${blasonSvg(colorOf(r.p.id), patternOf(r.p.id), 13, '', traitor(r.p))} ${r.p.name}${r.p.isBot ? '' : ' <i>(humain)</i>'}</td>
        <td>${bots.has(r.p.id) ? DIFFICULTY_NAMES[bots.get(r.p.id)!.difficulty] : '—'}</td>
        <td title="${KINDS.map((k) => `${r.kinds.get(k.kind) ?? 0} ${k.name}`).join(', ')}">${r.lieux} <span class="muted">${KINDS.map((k) => `${r.kinds.get(k.kind) ?? 0}${k.short}`).join(' ')}</span></td>
        <td>${r.castles}</td><td>${Math.round(r.garrison)}</td><td>${Math.round(r.columns)}</td><td>${r.p.alive ? r.rate.toFixed(0) : '—'}</td>
        <td>${r.naps || ''}</td><td>${r.p.betrayals || ''}${traitor(r.p) ? ' 🗡' : ''}</td><td>${r.tally.won} / ${r.tally.lost}</td>
        <td>${r.bot?.focus ? name(r.bot.focus.pid) : ''}</td></tr>`).join('')}</table>`;
  }
}

/** Calques et vision en jouant (touche O) : les mêmes options que l'onglet « Observation ». */
export class ObservePanel {
  readonly root = el('div', 'obs-panel hidden');

  constructor(state: Record<string, boolean>, onChange: (key: string, on: boolean) => void) {
    const keys = OBSERVE_OPTIONS.filter((o) => o.key !== 'speeds' && o.key !== 'stats');
    this.root.innerHTML = `<div class="obs-head"><b>Observation</b> <span class="muted">· O pour fermer</span></div>
      ${keys.map((o) => `<label title="${o.tip}"><input type="checkbox" data-k="${o.key}" ${state[o.key] ? 'checked' : ''}> ${o.label}</label>`).join('')}
      <div class="muted small">K : panneau Stats. Ouvrez la fiche d’un royaume (clic sur son nom) pour ne montrer que lui.</div>`;
    this.root.querySelectorAll<HTMLInputElement>('input').forEach((i) => {
      i.onchange = () => onChange(i.dataset.k!, i.checked);
    });
    document.body.appendChild(this.root);
  }

  toggle() { this.root.classList.toggle('hidden'); }
}
