// Journal de partie côté client : ce qu'il faut pour expliquer, à la fin, pourquoi on a perdu (ou gagné).
// Refonte « Lieux » : lieux pris et perdus, plus grand royaume atteint ; les anciens champs restent à zéro.
import { NEUTRAL, type PlayerId, type WorldView } from '@tdr/shared';

export interface Fall { tick: number; by: PlayerId; garrison: number; attacker: number }

export class MatchJournal {
  peakSoldiers = 0;
  peakLieux = 0;
  /** Lieux pris (neutres et à d'autres royaumes), lieux perdus et par qui. */
  neutrals = 0;
  lieuxTaken = 0;
  lieuxLost = 0;
  lostTo = new Map<PlayerId, number>();
  firstNeutralTick: number | null = null;
  firstLossTick: number | null = null;
  /** Assauts reçus sur ses lieux. */
  assaults = 0;
  // ancien jeu (débranché) : toujours à zéro
  brokeSec = 0;
  desertSec = 0;
  raided = 0;
  raidGold = 0;
  convoysLost = 0;
  castlesTaken = 0;
  falls: Fall[] = [];

  observe(view: WorldView) {
    const me = view.me;
    if (me.alive && view.phase === 'play') {
      this.peakSoldiers = Math.max(this.peakSoldiers, me.men);
      this.peakLieux = Math.max(this.peakLieux, me.lieux);
    }
    for (const ev of view.events) {
      if (ev.e === 'lieuTaken') {
        if (ev.by === me.id) {
          if (ev.from === NEUTRAL) { this.neutrals++; this.firstNeutralTick ??= view.tick; } else this.lieuxTaken++;
          if (ev.kind === 'castle' && ev.from !== NEUTRAL) this.castlesTaken++;
        }
        if (ev.from === me.id) {
          this.lieuxLost++;
          this.firstLossTick ??= view.tick;
          this.lostTo.set(ev.by, (this.lostTo.get(ev.by) ?? 0) + 1);
        }
      } else if (ev.e === 'assault' && ev.owner === me.id) this.assaults++;
    }
  }
}
