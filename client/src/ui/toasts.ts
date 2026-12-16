import { CONFIG } from '@tdr/shared';
import { el } from './dom';

/** Partie B : une annonce qui demande d'agir (erreur, guerre, proposition, cliquable) va aux alertes du haut ; le reste
 *  au fil des événements du bas à gauche, qui s'efface seul. */
const ALERT = /\b(error|war|offer|big)\b/;
const hudB = () => document.body.classList.contains('hud-b');

export class Toasts {
  private root = document.getElementById('toasts')!;
  private lastMsg = '';
  private lastAt = 0;

  /** Vide les messages (l'écran de fin passe devant). */
  clear() { this.root.querySelectorAll('.toast').forEach((t) => t.remove()); this.feedRoot?.replaceChildren(); this.mutedUntil = performance.now() + 1500; }
  private mutedUntil = 0;

  private keyed = new Map<string, HTMLElement>();
  private feedRoot: HTMLElement | null = null;

  /** Fil des événements (partie B), créé à la première ligne. */
  private feed(): HTMLElement {
    if (!this.feedRoot) { this.feedRoot = el('div'); this.feedRoot.id = 'feed'; document.body.append(this.feedRoot); }
    return this.feedRoot;
  }

  /** Ligne du fil : plus vieille plus pâle, effacée au bout de `hud.feed.seconds`. */
  private toFeed(msg: string) {
    const F = CONFIG.hud.feed, box = this.feed();
    const t = el('div', 'hb-ev');
    t.textContent = msg;
    box.append(t);
    while (box.children.length > F.max) box.firstChild!.remove();
    const n = box.children.length;
    [...box.children].forEach((c, i) => ((c as HTMLElement).style.opacity = String(Math.min(1, 0.4 + (0.6 * (i + 1)) / n))));
    setTimeout(() => t.classList.add('out'), F.seconds * 1000);
    setTimeout(() => t.remove(), F.seconds * 1000 + 700);
  }

  /** Alertes : au plus `hud.feed.alertMax` (partie B), 5 avant. */
  private trim() {
    const max = hudB() ? CONFIG.hud.feed.alertMax : 5;
    const list = [...this.root.children].filter((c) => !c.classList.contains('hb-phase'));
    while (list.length > max) list.shift()!.remove();
  }

  /** `onClick` : message cliquable (alerte qui centre la caméra sur le lieu). `key` : remplace le message précédent
   *  de même clé (alertes regroupées). */
  show(msg: string, cls = '', ms = 2300, onClick?: () => void, key?: string) {
    const now = performance.now();
    if (now < this.mutedUntil) return;
    if (msg === this.lastMsg && now - this.lastAt < 800) return; // anti-spam
    this.lastMsg = msg;
    this.lastAt = now;
    if (hudB() && !onClick && !ALERT.test(cls)) { this.toFeed(msg); return; }
    if (key) this.keyed.get(key)?.remove();
    const t = el('div', `toast ${cls}`);
    if (key) this.keyed.set(key, t);
    t.textContent = msg;
    if (onClick) {
      t.classList.add('link');
      t.title = 'Cliquer pour y aller';
      t.onclick = () => { onClick(); t.remove(); };
    }
    this.root.appendChild(t);
    this.trim();
    setTimeout(() => t.remove(), ms);
  }

  /** Annonce importante (passage UI) : une ligne avec un blason et des boutons d'action (« Accepter », « Voir sa
   *  fiche », « Y aller »). Un bouton ferme l'annonce ; `key` remplace l'annonce précédente de même clé. */
  rich(html: string, cls: string, ms: number, actions: { label: string; fn: () => void; cls?: string; tip?: string }[], key?: string) {
    const now = performance.now();
    if (now < this.mutedUntil) return;
    if (key) this.keyed.get(key)?.remove();
    const t = el('div', `toast rich ${cls}`);
    if (key) this.keyed.set(key, t);
    t.append(el('span', 'msg', html));
    const box = el('span', 'acts');
    for (const a of actions) {
      const b = el('button', a.cls ?? '', a.label);
      if (a.tip) b.title = a.tip;
      b.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); a.fn(); t.remove(); };
      box.append(b);
    }
    const x = el('button', 'x', '×');
    x.title = 'Fermer';
    x.onpointerdown = (e) => { e.preventDefault(); t.remove(); };
    box.append(x);
    t.append(box);
    this.root.appendChild(t);
    this.trim();
    setTimeout(() => t.classList.add('out'), Math.max(0, ms - 500));
    setTimeout(() => t.remove(), ms);
  }

  /** Retire l'annonce de clé `key` (proposition à laquelle on a répondu ailleurs). */
  drop(key: string) { this.keyed.get(key)?.remove(); this.keyed.delete(key); }
}
