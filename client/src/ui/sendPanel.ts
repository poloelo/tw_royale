// Panneau « Envoi » (point 3, client seulement) : au-dessus de la barre du bas dès qu'on a choisi des lieux ou des
// colonnes. Une ligne par sorte de lieu présente dans le choix (`lieux.send.groups`) : la garder ou l'écarter en un
// clic, et sa propre part (1 à 100 %) ; le total des hommes qui partiront. Puis les cibles notées (Maj + clic droit,
// `lieux.send.maxTargets` au plus) : partage « Répartition » (une part réglable par cible, égales au départ) ou « Au plus
// proche », hommes envoyés vers chacune, Envoyer (Entrée) et Effacer (Échap).
// Les éléments sont créés une fois et seulement mis à jour : un curseur qu'on tire n'est jamais remplacé.
import { CONFIG } from '@tdr/shared';
import { el, setText } from './dom';
import type { SplitMode } from './sendPlan';

export interface SendKindRow { name: string; lieux: number; men: number; out: number; pct: number; off: boolean; fighting: number }
export interface SendTargetRow { label: string; share: number; men: number; sources: number }
export interface SendInfo {
  kinds: SendKindRow[];
  columns: { n: number; men: number };
  total: number;
  targets: SendTargetRow[];
  split: SplitMode;
  /** La levée emmène l'engin de siège. */
  engine: boolean;
}

export interface SendPanelCallbacks {
  setKindPct(name: string, pct: number): void;
  /** Garder seulement cette sorte (`solo`), ou la garder / l'écarter (Maj). */
  toggleKind(name: string, solo: boolean): void;
  setShare(j: number, pct: number): void;
  setSplit(mode: SplitMode): void;
  removeTarget(j: number): void;
  send(): void;
  clearTargets(): void;
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export class SendPanel {
  private root = el('div', 'send-panel hidden');
  private total = el('b', 'total');
  private kindRows = new Map<string, { row: HTMLElement; chip: HTMLButtonElement; info: HTMLElement; slider: HTMLInputElement; pct: HTMLElement; out: HTMLElement }>();
  private colsRow = el('div', 'sp-row cols');
  private tBox = el('div', 'sp-targets');
  private modeBtns: Record<SplitMode, HTMLButtonElement>;
  private tRows: { row: HTMLElement; label: HTMLElement; slider: HTMLInputElement; share: HTMLElement; men: HTMLElement }[] = [];
  private hint = el('div', 'sp-hint muted');
  private height = '';

  constructor(cb: SendPanelCallbacks) {
    document.body.appendChild(this.root);
    const head = el('div', 'sp-head');
    head.append(el('span', 'sp-title', 'Envoi'), this.total);
    this.root.append(head);
    for (const g of CONFIG.lieux.send.groups) {
      const row = el('div', 'sp-row');
      const chip = el('button', 'sp-chip', g.name);
      chip.title = `Clic : envoyer seulement depuis vos ${g.name.toLowerCase()} choisis (encore un clic : toutes les sortes). Maj + clic : garder ou écarter cette sorte.`;
      chip.onclick = (e) => cb.toggleKind(g.name, !e.shiftKey);
      const info = el('span', 'sp-info muted');
      const slider = el('input', 'sp-slider');
      slider.type = 'range'; slider.min = '1'; slider.max = '100'; slider.step = '1';
      slider.title = `Part des hommes de chacun de ces lieux qui part (1 à 100 %). Le curseur de la barre du bas, les touches 1–4 et Maj + molette règlent toutes les sortes à la fois.`;
      slider.oninput = () => cb.setKindPct(g.name, Number(slider.value));
      const pct = el('span', 'sp-pct');
      const out = el('span', 'sp-out');
      row.append(chip, info, slider, pct, out);
      this.root.append(row);
      this.kindRows.set(g.name, { row, chip, info, slider, pct, out });
    }
    this.root.append(this.colsRow);
    // cibles
    const th = el('div', 'sp-thead');
    th.append(el('span', 'sp-sub', 'Cibles'));
    const mk = (mode: SplitMode, name: string, title: string) => {
      const b = el('button', 'sp-mode', name);
      b.title = title;
      b.onclick = () => cb.setSplit(mode);
      th.append(b);
      return b;
    };
    this.modeBtns = {
      shares: mk('shares', 'Répartition', 'Les hommes envoyés se partagent entre les cibles selon les parts (égales au départ, réglables). Chaque lieu se partage entre les cibles ; une colonne ne se coupe pas : elle va à la cible à laquelle il manque le plus.'),
      nearest: mk('nearest', 'Au plus proche', 'Chaque lieu et chaque colonne va entier à la cible la plus proche de lui.'),
    };
    this.tBox.append(th);
    for (let j = 0; j < CONFIG.lieux.send.maxTargets; j++) {
      const row = el('div', 'sp-row target');
      const label = el('span', 'sp-tlabel');
      const slider = el('input', 'sp-slider');
      slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.step = '1';
      slider.title = 'Part de l’envoi pour cette cible ; les autres s’ajustent pour faire 100 %.';
      slider.oninput = () => cb.setShare(j, Number(slider.value));
      const share = el('span', 'sp-pct');
      const men = el('span', 'sp-out');
      const x = el('button', 'sp-x', '✕');
      x.title = 'Retirer cette cible';
      x.onclick = () => cb.removeTarget(j);
      row.append(label, slider, share, men, x);
      this.tBox.append(row);
      this.tRows.push({ row, label, slider, share, men });
    }
    const act = el('div', 'sp-actions');
    const go = el('button', 'sp-go', '<span class="kc">Entrée</span> Envoyer');
    go.title = 'Envoyer vers les cibles notées (touche Entrée ; un clic droit sur une autre cible l’ajoute et envoie).';
    go.onclick = () => cb.send();
    const clr = el('button', 'sp-clear', '<span class="kc">Échap</span> Effacer');
    clr.title = 'Oublier les cibles notées (touche Échap).';
    clr.onclick = () => cb.clearTargets();
    act.append(go, clr);
    this.tBox.append(act);
    this.root.append(this.tBox, this.hint);
    // un clic dans le panneau ne doit pas atteindre la carte
    // et ne laisse pas le focus sur un bouton ou un curseur (Entrée, 1–4 doivent rester des raccourcis de la carte)
    this.root.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if ((e.target as HTMLElement).closest('button')) e.preventDefault();
    });
    this.root.addEventListener('change', (e) => (e.target as HTMLElement).blur?.());
  }

  update(info: SendInfo | null) {
    this.root.classList.toggle('hidden', !info);
    // la consigne du guide (en bas, au centre) se pose au-dessus du panneau
    const h = info ? `${this.root.offsetHeight + 8}px` : '0px';
    if (h !== this.height) { this.height = h; document.documentElement.style.setProperty('--send-h', h); }
    if (!info) return;
    const k = info.targets.length;
    setText(this.total, info.total ? `${info.total} homme${info.total > 1 ? 's' : ''} partiront${info.engine ? ' · avec l’engin' : ''}` : 'personne ne part');
    this.total.classList.toggle('none', !info.total);
    const present = info.kinds.filter((r) => r.lieux > 0);
    for (const [name, r] of this.kindRows) {
      const row = info.kinds.find((o) => o.name === name);
      const show = !!row && row.lieux > 0;
      r.row.classList.toggle('hidden', !show);
      if (!row || !show) continue;
      r.row.classList.toggle('off', row.off);
      r.chip.classList.toggle('on', !row.off);
      setText(r.info, `${plural(row.lieux, 'lieu', 'lieux')} · ${row.men} h.${row.fighting ? ` · ${row.fighting} en bataille` : ''}`);
      if (document.activeElement !== r.slider && r.slider.value !== String(row.pct)) r.slider.value = String(row.pct);
      r.slider.disabled = row.off;
      setText(r.pct, row.off ? '—' : `${row.pct} %`);
      setText(r.out, row.off ? 'écartés' : `→ ${row.out}`);
    }
    // une seule sorte : pas besoin de filtre, la ligne reste pour sa part
    for (const r of this.kindRows.values()) r.chip.disabled = present.length < 2;
    this.colsRow.classList.toggle('hidden', !info.columns.n);
    setText(this.colsRow, info.columns.n ? `${plural(info.columns.n, 'colonne', 'colonnes')} choisie${info.columns.n > 1 ? 's' : ''} · ${info.columns.men} h. (elles partent entières)` : '');
    this.tBox.classList.toggle('hidden', !k);
    this.modeBtns.shares.classList.toggle('on', info.split === 'shares');
    this.modeBtns.nearest.classList.toggle('on', info.split === 'nearest');
    this.tRows.forEach((r, j) => {
      const t = info.targets[j];
      r.row.classList.toggle('hidden', !t);
      if (!t) return;
      setText(r.label, `${j + 1}. ${t.label}`);
      const shares = info.split === 'shares' && k > 1;
      r.slider.classList.toggle('hidden', !shares);
      r.share.classList.toggle('hidden', !shares);
      const v = String(Math.round(t.share));
      if (document.activeElement !== r.slider && r.slider.value !== v) r.slider.value = v;
      setText(r.share, `${v} %`);
      setText(r.men, `→ ${t.men}${t.sources ? '' : ' (aucune source)'}`);
    });
    setText(this.hint, k
      ? `Clic droit sur une autre cible : l’ajouter et envoyer · Maj + clic droit : noter ou retirer une cible (${CONFIG.lieux.send.maxTargets} au plus)`
      : `Clic droit sur une cible : envoyer · Maj + clic droit : noter une cible, pour en viser jusqu’à ${CONFIG.lieux.send.maxTargets} à la fois`);
  }
}
