// Qui entend quoi : relie les événements de la partie et l'état de la carte aux effets sonores.
// Ce qui me touche (mes lieux, mes colonnes, ma diplomatie) s'entend partout ; ce qui arrive aux autres royaumes,
// seulement s'il est dans l'écran (et déjà dans ma vue : la simulation filtre les événements). Réglages : CONFIG.sound.
import { CONFIG, NEUTRAL, type ArmyView, type EntityId, type GameEvent, type PlayerId, type WorldView } from '@tdr/shared';
import type { Camera } from '../render/camera';
import { nearGain, type Ear } from './mixer';
import { sfx, type SfxName } from './sfx';

const CLASHES: SfxName[] = ['sword_clash_1', 'sword_clash_2', 'sword_clash_3'];

export class SoundDirector {
  /** Dernière cloche par lieu (ms). */
  private alarms = new Map<EntityId, number>();
  /** Mes colonnes au dernier état reçu : cible et position (pour entendre l'arrivée d'un renfort). */
  private myCols = new Map<EntityId, { target: EntityId | null; battle: boolean }>();
  private truce = -1;
  private castleTruce = -1;
  private nextClash = 0;
  private ended = false;

  constructor(private me: PlayerId, private cam: Camera, private spectate: boolean) {}

  private ear(): Ear { return { x: this.cam.x, y: this.cam.y, zoom: this.cam.zoom, w: this.cam.w, h: this.cam.h }; }
  /** Volume d'un son en (x, y) : 1 s'il me concerne, sinon selon l'écran. */
  private at(mine: boolean, x: number, y: number) { return mine ? 1 : nearGain(this.ear(), x, y); }

  /** Cloche d'alarme sur un de mes lieux, au plus une fois par `alarmGapSeconds`. */
  alarm(id: EntityId) {
    const now = performance.now();
    if (now - (this.alarms.get(id) ?? -1e9) < CONFIG.sound.alarmGapSeconds * 1000) return;
    this.alarms.set(id, now);
    sfx.play('bell_alarm');
  }

  /** Un état reçu de la simulation : ses événements, la fin des trêves, mes renforts arrivés. */
  onSnapshot(view: WorldView, isFoe: (p: PlayerId) => boolean, newThreats: EntityId[]) {
    const me = this.me;
    for (const ev of view.events) this.event(view, ev, isFoe);
    for (const id of newThreats) this.alarm(id);
    // fin de la trêve, puis de la trêve des châteaux : cor de guerre
    if (view.phase === 'play') {
      if (this.truce > 0 && view.truce <= 0) sfx.play('horn_war');
      const ct = view.castleTruce ?? 0;
      if (this.castleTruce > 0 && ct <= 0 && view.truce <= 0) sfx.play('horn_war');
      this.truce = view.truce;
      this.castleTruce = ct;
    }
    // mes colonnes disparues sans bataille, qui visaient un de mes lieux : renfort arrivé
    const now = new Map<EntityId, { target: EntityId | null; battle: boolean }>();
    for (const a of view.armies) if (a.owner === me) now.set(a.id, { target: a.target?.t === 'building' ? a.target.id : null, battle: a.battle !== undefined });
    const taken = new Set(view.events.flatMap((e) => (e.e === 'lieuTaken' ? [e.id] : [])));
    for (const [id, c] of this.myCols) {
      if (now.has(id) || c.battle || c.target === null || taken.has(c.target)) continue;
      const b = view.buildings.find((o) => o.id === c.target);
      if (b && b.owner === me) { sfx.play('troops_arrive'); break; }
    }
    this.myCols = now;
  }

  private event(view: WorldView, ev: GameEvent, isFoe: (p: PlayerId) => boolean) {
    const me = this.me;
    switch (ev.e) {
      case 'error': if (ev.player === me) sfx.play('ui_error'); break;
      case 'lieuTaken': {
        const mine = ev.by === me || ev.from === me;
        sfx.play(ev.kind === 'castle' ? 'castle_captured' : 'village_captured', this.at(mine, ev.x, ev.y));
        break;
      }
      case 'kingdomFell':
        if (ev.by === me || ev.player === me) sfx.play('castle_captured');
        else if (nearGain(this.ear(), ev.x, ev.y) > 0) sfx.play('castle_captured', nearGain(this.ear(), ev.x, ev.y));
        else sfx.play('ui_notification', 0.7);
        break;
      case 'pillaged': sfx.play('building_destroyed', this.at(ev.owner === me || ev.by === me, ev.x, ev.y)); break;
      // rework « routes » (étape 3)
      case 'bridgeBurnt': sfx.play('building_destroyed', this.at(ev.by === me, ev.x, ev.y)); break;
      case 'cut': sfx.play('sword_clash_2', this.at(ev.owner === me || ev.by === me, ev.x, ev.y)); break;
      case 'cartPillaged': sfx.play('troops_recruited', this.at(ev.owner === me || ev.by === me, ev.x, ev.y)); break;
      case 'encircleFall': sfx.play('village_captured', this.at(ev.owner === me || ev.by === me, ev.x, ev.y)); break;
      case 'assault':
        if (ev.owner === me) this.alarm(ev.id);
        sfx.play('arrow_volley', this.at(ev.owner === me || ev.by === me, ev.x, ev.y));
        break;
      case 'encircled': if (ev.owner === me) this.alarm(ev.id); break;
      case 'encircleEnd': if (ev.owner === me) sfx.play('ui_notification'); break;
      case 'intercept': sfx.play(CLASHES[Math.floor(Math.random() * 3)], this.at(ev.owner === me || ev.by === me, ev.x, ev.y)); break;
      case 'levied': sfx.play('troops_send', this.at(ev.owner === me, ev.x, ev.y)); break;
      case 'merged': if (ev.owner === me) sfx.play('troops_arrive'); break;
      case 'built':
        if (ev.kind === 'castle') sfx.play('castle_placed', this.at(ev.owner === me, ev.x, ev.y));
        else if (ev.owner === me) sfx.play('build_hammer');
        break;
      case 'engineLost':
        sfx.play('building_destroyed', this.at(ev.owner === me || ('by' in ev && ev.by === me), ev.x, ev.y));
        break;
      case 'engineStrike': sfx.play('building_destroyed', this.at(ev.owner === me || ev.by === me, ev.x, ev.y)); break;
      case 'engineOut': {
        const tgt = ev.target !== null ? view.buildings.find((b) => b.id === ev.target) : undefined;
        if (ev.owner === me || tgt?.owner === me) sfx.play('horn_war'); else sfx.play('horn_war', nearGain(this.ear(), ev.x, ev.y));
        break;
      }
      case 'banOut':
        if (ev.owner === me || ev.targetOwner === me) sfx.play('horn_war'); else sfx.play('horn_war', nearGain(this.ear(), ev.x, ev.y));
        break;
      case 'offer': if (ev.to === me && ev.kind === 'nap') sfx.play('ui_scroll_open'); break;
      case 'pactOffer': if (ev.to === me) sfx.play('ui_scroll_open'); break;
      case 'offerAnswer': if (ev.from === me && !ev.accept) sfx.play('ui_cancel'); break;
      case 'nap': case 'pact': if (ev.a === me || ev.b === me) sfx.play('alliance_formed'); break;
      case 'napEnd': if (ev.a === me || ev.b === me) sfx.play('ui_notification'); break;
      case 'betrayal':
        if (ev.player === me || ev.with.includes(me)) sfx.play('alliance_broken');
        else if (!isFoe(ev.player)) sfx.play('ui_notification', 0.7);
        break;
      case 'alliancesEnd': sfx.play('alliance_broken'); break;
      case 'eliminated':
        if (ev.player !== me && !ev.cause.startsWith('Dernier château')) sfx.play('ui_notification', 0.7);
        break;
    }
  }

  /** Fin de partie (ou ma chute) : fanfare, boucles coupées. */
  gameOver(view: WorldView) {
    if (this.ended) return;
    this.ended = true;
    sfx.silenceLoops();
    const won = view.winners.includes(this.me) || (this.spectate && view.phase === 'over');
    sfx.play(won ? 'fanfare_victory' : 'fanfare_defeat');
  }

  /** À chaque image : boucle de mêlée et chocs d'armes des batailles à portée d'oreille, boucle de marche. */
  frame(view: WorldView, armies: ArmyView[]) {
    if (this.ended || view.phase !== 'play') { sfx.silenceLoops(); return; }
    const S = CONFIG.sound, ear = this.ear(), me = this.me;
    let best = 0, garrison = false;
    for (const bt of view.battles) {
      const mine = bt.a.owner === me || bt.b.owner === me;
      // ma bataille hors de l'écran : la cloche l'a annoncée, la mêlée ne s'entend que de près
      let g = nearGain(ear, bt.x, bt.y);
      if (mine && g > 0) g = Math.max(g, 0.8);
      const men = bt.a.engaged + bt.b.engaged;
      g *= Math.min(1, 0.4 + Math.sqrt(Math.max(0, men)) / 12);
      if (g > best) { best = g; garrison = bt.a.lieu !== undefined || bt.b.lieu !== undefined; }
    }
    sfx.loop('battle_loop', best * S.battleLoop.gain);
    const now = performance.now();
    if (best > 0 && now >= this.nextClash) {
      const [lo, hi] = S.battleLoop.clashEvery;
      this.nextClash = now + (lo + Math.random() * (hi - lo)) * 1000;
      const arrow = garrison && Math.random() < S.battleLoop.arrowShare;
      sfx.play(arrow ? 'arrow' : CLASHES[Math.floor(Math.random() * 3)], best * S.battleLoop.clashGain);
    }
    // marche : une de mes colonnes qui avance dans l'écran
    let march = 0;
    if (!this.spectate) for (const a of armies) {
      if (a.owner !== me || a.battle !== undefined || a.owner === NEUTRAL) continue;
      march = Math.max(march, nearGain(ear, a.x, a.y) / S.nearby.othersGain);
      if (march >= 1) break;
    }
    sfx.loop('troops_march_loop', Math.min(1, march) * S.marchLoop.gain);
  }
}
