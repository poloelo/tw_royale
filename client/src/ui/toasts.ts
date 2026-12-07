import { el } from './dom';

export class Toasts {
  private root = document.getElementById('toasts')!;
  private lastMsg = '';
  private lastAt = 0;

  /** Vide les messages (l'écran de fin passe devant). */
  clear() { this.root.replaceChildren(); this.mutedUntil = performance.now() + 1500; }
  private mutedUntil = 0;

  /** `onClick` : message cliquable (alerte qui centre la caméra sur le lieu). */
  show(msg: string, cls = '', ms = 2300, onClick?: () => void) {
    const now = performance.now();
    if (now < this.mutedUntil) return;
    if (msg === this.lastMsg && now - this.lastAt < 800) return; // anti-spam
    this.lastMsg = msg;
    this.lastAt = now;
    const t = el('div', `toast ${cls}`);
    t.textContent = msg;
    if (onClick) {
      t.classList.add('link');
      t.title = 'Cliquer pour y aller';
      t.onclick = () => { onClick(); t.remove(); };
    }
    this.root.appendChild(t);
    while (this.root.children.length > 5) this.root.firstChild!.remove();
    setTimeout(() => t.remove(), ms);
  }
}
