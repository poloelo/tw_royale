// Partie B (B3) : menu circulaire du clic droit maintenu (maquette validée par Paul, 2026-12-16). Quatre ordres en
// croix : Embuscade (haut), Aller ici (droite), Rentrer (bas), Annuler (gauche). On glisse vers un ordre et on lâche ;
// lâcher au centre annule.
import { CONFIG, type Vec } from '@tdr/shared';
import { el } from './dom';

import { ITEMS, radialPick, type RadialAct } from './radialPick';

export type { RadialAct };

export class RadialMenu {
  private root = el('div', 'hb-radial hidden');
  private center: Vec | null = null;
  /** Ordres grisés (rien de choisi pour « Rentrer », par exemple) : on peut les viser, ils ne font rien. */
  private off = new Set<RadialAct>();

  constructor() {
    const R = CONFIG.hud.radial, S = 2 * R.r + 8;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `${-S / 2} ${-S / 2} ${S} ${S}`);
    svg.setAttribute('width', String(S));
    svg.setAttribute('height', String(S));
    const pt = (r: number, a: number) => `${(r * Math.sin(a)).toFixed(1)},${(-r * Math.cos(a)).toFixed(1)}`;
    let h = `<circle r="${R.r}" class="bg"/>`;
    ITEMS.forEach((it, i) => {
      const a0 = (i - 0.5) * (Math.PI / 2), a1 = (i + 0.5) * (Math.PI / 2), am = i * (Math.PI / 2), rm = (R.r + R.inner) / 2 + 2;
      h += `<path data-act="${it.act}" class="seg" d="M${pt(R.r, a0)} A${R.r},${R.r} 0 0 1 ${pt(R.r, a1)} L${pt(R.inner, a1)} A${R.inner},${R.inner} 0 0 0 ${pt(R.inner, a0)} Z"/>`;
      const x = rm * Math.sin(am), y = -rm * Math.cos(am);
      h += `<text data-t="${it.act}" x="${x.toFixed(1)}" y="${(y - 4).toFixed(1)}" class="ic">${it.icon}</text><text data-t="${it.act}" x="${x.toFixed(1)}" y="${(y + 14).toFixed(1)}" class="lb">${it.label}</text>`;
    });
    h += `<circle r="${R.inner}" class="mid"/>`;
    svg.innerHTML = h;
    this.root.append(svg);
    document.body.append(this.root);
  }

  get open() { return this.center !== null; }

  /** Ouvre le menu au point de page (x, y). */
  show(page: Vec, off: RadialAct[] = []) {
    const S = 2 * CONFIG.hud.radial.r + 8;
    this.center = page;
    this.off = new Set(off);
    Object.assign(this.root.style, { left: `${page.x - S / 2}px`, top: `${page.y - S / 2}px` });
    this.root.classList.remove('hidden');
    document.body.classList.add('radial-open');
    this.root.querySelectorAll<SVGElement>('[data-act],[data-t]').forEach((e) => e.classList.toggle('off', this.off.has((e.dataset.act ?? e.dataset.t) as RadialAct)));
    this.hover(page);
  }

  /** Surligne l'ordre sous la souris (point de page). */
  hover(page: Vec) {
    if (!this.center) return;
    const act = radialPick(this.center, page);
    this.root.querySelectorAll<SVGElement>('[data-act]').forEach((e) => e.classList.toggle('on', act !== null && e.dataset.act === act && !this.off.has(act)));
  }

  /** Ferme le menu ; l'ordre visé (null : centre, ou ordre grisé). */
  close(page: Vec): RadialAct | null {
    if (!this.center) return null;
    const act = radialPick(this.center, page);
    this.center = null;
    this.root.classList.add('hidden');
    document.body.classList.remove('radial-open');
    return act && !this.off.has(act) ? act : null;
  }
}
