// Passage UI : la relation de chaque royaume avec moi, en un mot et une couleur. Allié et pacte viennent des règles ;
// « En guerre » n'est qu'un repère d'affichage (aucune règle ne change) : lui ou moi avons attaqué l'autre (assaut,
// interception, lieu pris, frappe d'engin) depuis moins de `lieux.ui.warSeconds` s. Sinon : neutre.
import { CONFIG, NEUTRAL, type PlayerId, type PlayerView, type WorldView } from '@tdr/shared';

export type Relation = 'me' | 'ally' | 'pact' | 'war' | 'neutral';

export const REL_LABEL: Record<Relation, string> = { me: 'Vous', ally: 'Allié', pact: 'Pacte', war: 'En guerre', neutral: 'Neutre' };
export const REL_ICON: Record<Relation, string> = { me: '', ally: '🤝', pact: '🕊', war: '⚔', neutral: '' };

/** « de Thibault », « d’Isolde ». */
export const deName = (name: string) => (/^[aeiouyàâéèêëîïôöûüAEIOUYÀÂÉÈÊËÎÏÔÖÛÜ]/.test(name) ? `d’${name}` : `de ${name}`);

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Attaques notées entre moi et un autre royaume (ticks). */
interface Hostility { theirs: number[]; mine: number[]; took: number }

export class Relations {
  private log = new Map<PlayerId, Hostility>();
  private tick = 0;
  constructor(private me: PlayerId) {}

  private entry(p: PlayerId): Hostility {
    let h = this.log.get(p);
    if (!h) { h = { theirs: [], mine: [], took: 0 }; this.log.set(p, h); }
    return h;
  }

  /** Une attaque de `by` contre `target` (l'un des deux, c'est moi). */
  private note(by: PlayerId, target: PlayerId, tick: number, took = false) {
    if (by === NEUTRAL || target === NEUTRAL || by === target) return;
    if (target === this.me) { const h = this.entry(by); h.theirs.push(tick); if (took) h.took++; }
    else if (by === this.me) this.entry(target).mine.push(tick);
  }

  /** Pour les essais et les captures : une attaque de `by` contre moi. */
  noteHostile(by: PlayerId, tick: number) { this.note(by, this.me, tick); }

  observe(view: WorldView) {
    this.tick = view.tick;
    for (const ev of view.events) {
      switch (ev.e) {
        case 'assault': this.note(ev.by, ev.owner, view.tick); break;
        case 'intercept': this.note(ev.by, ev.owner, view.tick); break;
        case 'lieuTaken': this.note(ev.by, ev.from, view.tick, true); break;
        case 'engineStrike': this.note(ev.by, ev.owner, view.tick); break;
      }
    }
    // oubli des attaques trop anciennes
    const from = this.tick - CONFIG.lieux.ui.warSeconds * CONFIG.tickRate;
    for (const [p, h] of this.log) {
      h.theirs = h.theirs.filter((t) => t >= from);
      h.mine = h.mine.filter((t) => t >= from);
      if (!h.theirs.length) h.took = 0;
      if (!h.theirs.length && !h.mine.length) this.log.delete(p);
    }
  }

  /** Relation d'un royaume avec moi. */
  of(view: WorldView, p: PlayerId): Relation {
    if (p === this.me) return 'me';
    const me = view.players.find((o) => o.id === this.me);
    if (me?.allies.includes(p)) return 'ally';
    if (view.players.find((o) => o.id === p)?.nap) return 'pact';
    return this.log.has(p) ? 'war' : 'neutral';
  }

  /** Attaques de `p` contre moi (fenêtre récente). */
  assaults(p: PlayerId): number { return this.log.get(p)?.theirs.length ?? 0; }

  /** La raison de la relation, en une phrase. */
  reason(view: WorldView, o: PlayerView): string {
    const rel = this.of(view, o.id), W = Math.round(CONFIG.lieux.ui.warSeconds / 60);
    if (rel === 'ally') return 'même camp en bataille, vision partagée, pas d’attaque entre vous';
    if (rel === 'pact') return `ni lui ni vous ne pouvez attaquer l’autre encore ${mmss(o.nap ?? 0)}`;
    if (rel === 'me') return '';
    const h = this.log.get(o.id);
    if (!h) return `ne vous a pas attaqué ces ${W} dernières minutes`;
    const n = h.theirs.length;
    if (h.took) return `vous a pris ${h.took} lieu${h.took > 1 ? 'x' : ''} ces ${W} dernières minutes`;
    if (n) return `vous a attaqué ${n} fois ces ${W} dernières minutes`;
    return `vous l’avez attaqué ces ${W} dernières minutes`;
  }
}
