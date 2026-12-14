// « Mes réservoirs » (touche R) : mes lieux triés par nombre d'hommes, pour voir d'un coup d'œil où sont mes soldats.
// Clic : centrer la carte sur le lieu et le choisir ; Maj + clic : l'ajouter au choix (ou l'en retirer).
// Case « plein » : signaler sur la carte les lieux au plafond (ils ne recrutent plus).
import { CONFIG, type EntityId, type WorldView } from '@tdr/shared';
import type { UiState } from './state';

const FOLD_KEY = 'chateaux.reservoirs.fold';
const FULL_KEY = 'chateaux.reservoirs.full';
const KIND_NAMES: Record<string, string> = { village: 'Village', bourg: 'Bourg', ville: 'Ville', castle: 'Château' };

export class ReservoirsBlock {
  private root = document.getElementById('reservoirs')!;
  private folded = localStorage.getItem(FOLD_KEY) !== 'open';
  private html = '';

  constructor(private ui: UiState, private pick: (id: EntityId, add: boolean) => void) {
    this.ui.showFull = localStorage.getItem(FULL_KEY) !== 'off';
    // au pointerdown : le bloc se redessine à chaque vue, un clic pourrait tomber entre deux
    this.root.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const t = e.target as HTMLElement;
      if (t.closest('[data-act="full"]')) {
        e.preventDefault();
        this.ui.showFull = !this.ui.showFull;
        localStorage.setItem(FULL_KEY, this.ui.showFull ? 'on' : 'off');
        this.html = '';
        return;
      }
      if (t.closest('[data-act="fold"]')) { e.preventDefault(); this.toggle(); return; }
      const row = t.closest<HTMLElement>('[data-id]');
      if (row?.dataset.id) { e.preventDefault(); this.pick(Number(row.dataset.id), e.shiftKey); }
    });
  }

  toggle() {
    this.folded = !this.folded;
    localStorage.setItem(FOLD_KEY, this.folded ? 'folded' : 'open');
    this.html = '';
  }

  update(view: WorldView) {
    if (!view.me.alive || view.phase !== 'play' || view.spectator) return this.show('');
    const mine = view.buildings.filter((b) => b.owner === view.me.id && b.cap && b.garrison >= 0);
    const total = mine.reduce((n, b) => n + b.garrison, 0);
    const full = mine.filter((b) => b.garrison >= (b.cap ?? Infinity)).length;
    const picked = new Set(this.ui.picked);
    let h = `<div class="lt" data-act="fold" title="Mes lieux triés par nombre d’hommes (touche R pour ouvrir ou replier). Clic : centrer et choisir ; Maj + clic : ajouter au choix.">`
      + `<span>${this.folded ? '▸' : '▾'} Mes réservoirs</span><span class="muted">${total} h. · ${mine.length} lieux${full ? ` · ${full} plein${full > 1 ? 's' : ''}` : ''}</span></div>`;
    if (!this.folded) {
      h += `<label class="full" data-act="full" title="Marquer « plein » sur la carte les lieux dont la garnison a atteint le plafond : ils ne recrutent plus, il faut les vider.">`
        + `<input type="checkbox" ${this.ui.showFull ? 'checked' : ''} tabindex="-1"> Signaler les lieux pleins</label>`;
      const rows = [...mine].sort((a, b) => b.garrison - a.garrison || a.id - b.id).slice(0, CONFIG.lieux.reservoir.listMax);
      for (const b of rows) {
        const cap = b.cap ?? 1, f = Math.min(1, b.garrison / cap), isFull = b.garrison >= cap;
        h += `<div class="rv${picked.has(b.id) ? ' on' : ''}" data-id="${b.id}" title="${KIND_NAMES[b.kind] ?? b.kind} : ${b.garrison} hommes pour un plafond de ${cap}${isFull ? ' — plein, il ne recrute plus' : ''}${b.battle !== undefined ? ' — bataille devant lui, il ne lève pas' : ''}. Clic : centrer et choisir ; Maj + clic : ajouter au choix.">`
          + `<span class="k">${KIND_NAMES[b.kind] ?? b.kind}${b.battle !== undefined ? ' ⚔' : ''}</span>`
          + `<span class="n">${b.garrison}</span><span class="cap muted">/ ${cap}</span>`
          + (isFull ? `<span class="tag">plein</span>` : '')
          + `<div class="tbar"><i class="${isFull ? 'full' : ''}" style="width:${(100 * f).toFixed(0)}%"></i></div></div>`;
      }
      if (mine.length > rows.length) h += `<div class="muted small">… et ${mine.length - rows.length} autres</div>`;
    }
    this.show(h);
  }

  private show(html: string) {
    if (html === this.html) return;
    this.html = html;
    this.root.innerHTML = html;
    this.root.classList.toggle('hidden', !html);
  }
}
