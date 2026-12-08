// Bandeau de démarrage : quatre objectifs, cochés au fur et à mesure ; désactivable (souvenu d'une partie à l'autre).
import { CONFIG, type WorldView } from '@tdr/shared';
import { el } from './dom';
import type { MatchJournal } from './journal';

const KEY = 'tdr.onboarding';

interface Goal { id: string; text: string; hint: string; done: (v: WorldView, j: MatchJournal) => boolean }

const GOALS: Goal[] = [
  { id: 'fields', text: 'Poser 2 champs', hint: 'Touche C, dans votre zone. Touche F : fertilité des sols. Des convois livrent le grain en or au château.', done: (v) => v.buildings.filter((b) => b.kind === 'field' && b.owner === v.me.id).length >= 2 },
  { id: 'neutral', text: 'Prendre une ville libre (un bourg pour commencer)', hint: 'Cliquez votre château, réglez le % de la réserve (touches 1–9), puis clic droit sur la cible.', done: (_v, j) => j.neutrals >= 1 },
  { id: 'village', text: 'Avoir 2 villages', hint: 'Touche V pour en bâtir, ou prenez-en : chaque village fait grandir votre réserve.', done: (v) => v.buildings.filter((b) => b.kind === 'village' && b.owner === v.me.id).length >= 2 },
  { id: 'castle', text: 'Prendre un château ennemi', hint: `Après la trêve : ${CONFIG.siege.seconds.castle} s de siège sous son feu. Tant que vous l’assiégez, il ne peut plus faire sortir d’armée. Il devient le vôtre avec les villages et champs qui en dépendent. Prenez tous les châteaux d’un royaume pour l’éliminer.`, done: (_v, j) => j.castlesTaken >= 1 },
];

export class Onboarding {
  private root = el('div', 'onboarding hidden');
  private done = new Set<string>();
  private key = '';
  private off = localStorage.getItem(KEY) === 'off';
  private finishedAt = 0;

  constructor() {
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('[data-close]')) return;
      this.off = true;
      localStorage.setItem(KEY, 'off');
      this.root.classList.add('hidden');
    });
  }

  update(view: WorldView, journal: MatchJournal) {
    if (this.off || view.phase !== 'play' || !view.me.alive) { this.root.classList.add('hidden'); return; }
    for (const g of GOALS) if (!this.done.has(g.id) && g.done(view, journal)) this.done.add(g.id);
    const all = this.done.size === GOALS.length;
    if (all && !this.finishedAt) this.finishedAt = performance.now();
    if (all && performance.now() - this.finishedAt > 8000) { this.root.classList.add('hidden'); return; }
    const next = GOALS.find((g) => !this.done.has(g.id));
    const key = [...this.done].join() + '|' + all;
    this.root.classList.remove('hidden');
    if (key === this.key) return;
    this.key = key;
    this.root.innerHTML = `<div class="ob-title">Premiers pas ${all ? '— bravo, à vous de jouer !' : `· ${this.done.size} / ${GOALS.length}`}<button data-close title="Masquer ce bandeau (il ne reviendra pas)">✕</button></div>`
      + `<ol>${GOALS.map((g) => `<li class="${this.done.has(g.id) ? 'done' : g === next ? 'next' : ''}"><span class="box">${this.done.has(g.id) ? '✔' : ''}</span>${g.text}</li>`).join('')}</ol>`
      + (next ? `<div class="ob-hint">${next.hint}</div>` : '');
  }
}
