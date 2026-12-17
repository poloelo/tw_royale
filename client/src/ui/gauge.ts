// Jauge d'envoi au curseur (Paul, 2026-12-17). Au survol d'une cible avec une sélection : les hommes qui partiraient
// (petit) ; clic droit maintenu + molette : « 40 hommes · 80 % » avec une barre, relâcher envoie, s'éloigner annule.
import { CONFIG, type Vec } from '@tdr/shared';
import { el } from './dom';

export class SendGauge {
  private root = el('div', 'hb-gauge hidden');
  private text = el('div', 'hb-gauge-t');
  private bar = el('div', 'hb-gauge-bar');
  private fill = el('div', 'hb-gauge-fill');
  private sub = el('div', 'hb-gauge-s');

  constructor() {
    this.bar.append(this.fill);
    this.root.append(this.text, this.bar, this.sub);
    document.body.append(this.root);
  }

  /** Point de page ; `active` : réglage en cours (barre et consigne) ; `cancel` : on s'est éloigné. */
  show(page: Vec, men: number, pct: number, active: boolean, cancel = false) {
    const o = CONFIG.hud.gauge.offsetPx;
    // au-dessus à droite du curseur : l'infobulle est en dessous ; pendant le réglage, elle se cache
    Object.assign(this.root.style, { left: `${page.x + o}px`, top: `${page.y - o}px` });
    document.body.classList.toggle('gauge-open', active);
    this.root.classList.remove('hidden');
    this.root.classList.toggle('active', active);
    this.root.classList.toggle('cancel', cancel);
    this.text.textContent = `${men} homme${men > 1 ? 's' : ''}${active ? ` · ${pct} %` : ''}`;
    this.fill.style.width = `${pct}%`;
    this.sub.textContent = cancel ? 'Relâcher : annulé' : 'Molette : régler · relâcher : envoyer';
  }

  hide() { this.root.classList.add('hidden'); document.body.classList.remove('gauge-open'); }
}
