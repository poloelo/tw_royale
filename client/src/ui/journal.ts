// Journal de partie côté client : ce qu'il faut pour expliquer, à la fin, pourquoi on a perdu (ou gagné).
import { CONFIG, type PlayerId, type WorldView } from '@tdr/shared';

export interface Fall { tick: number; by: PlayerId; garrison: number; attacker: number }

export class MatchJournal {
  peakSoldiers = 0;
  brokeSec = 0;
  desertSec = 0;
  raided = 0;
  raidGold = 0;
  convoysLost = 0;
  neutrals = 0;
  firstNeutralTick: number | null = null;
  castlesTaken = 0;
  falls: Fall[] = [];
  vassalOf: PlayerId | null = null;
  private lastTick = -1;
  private castleGarrison = 0;
  /** Plus grande armée annoncée vers mon château, par joueur. */
  private incoming = new Map<PlayerId, number>();

  observe(view: WorldView) {
    const me = view.me, dt = this.lastTick < 0 ? 0 : (view.tick - this.lastTick) / CONFIG.tickRate;
    this.lastTick = view.tick;
    if (view.phase === 'placement') return;
    if (me.alive && view.phase === 'play') {
      this.peakSoldiers = Math.max(this.peakSoldiers, me.soldiers);
      if (me.gold <= 0) this.brokeSec += dt;
      if (me.deserting) this.desertSec += dt;
      if (me.overlord) this.vassalOf = me.overlord;
    }
    const castle = view.buildings.find((b) => b.id === me.castleId);
    for (const ev of view.events) {
      switch (ev.e) {
        case 'raided': if (ev.owner === me.id) { this.raided++; this.raidGold += ev.gold; } break;
        case 'convoyLooted': if (ev.owner === me.id) this.convoysLost++; break;
        case 'neutralTaken': if (ev.by === me.id) { this.neutrals++; this.firstNeutralTick ??= view.tick; } break;
        case 'conquered':
          if (ev.by === me.id) this.castlesTaken++;
          if (ev.loser === me.id) this.falls.push({ tick: view.tick, by: ev.by, garrison: this.castleGarrison, attacker: this.incoming.get(ev.by) ?? 0 });
          break;
        case 'march':
          if (castle && Math.hypot(ev.tx - castle.x, ev.ty - castle.y) < 300) this.incoming.set(ev.owner, Math.max(this.incoming.get(ev.owner) ?? 0, ev.count));
          break;
      }
    }
    // garnison du château notée après les événements : à la chute, on garde celle d'avant la prise
    if (castle && castle.garrison >= 0) this.castleGarrison = castle.garrison;
  }
}
