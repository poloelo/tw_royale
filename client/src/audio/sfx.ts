// Effets sonores (Web Audio). Fichiers : client/public/sfx (pack « sfx_chateaux » de Paul, OGG mono).
// Volume général et coupure mémorisés (localStorage) ; le son ne démarre qu'après un premier geste (règle des navigateurs).
import { CONFIG } from '@tdr/shared';
import { admit, type Voice } from './mixer';

const UI = ['ui_click', 'ui_hover', 'ui_confirm', 'ui_cancel', 'ui_error', 'ui_panel_open', 'ui_panel_close', 'ui_select_unit', 'ui_notification', 'ui_scroll_open', 'ui_coins'] as const;
const GAME = ['castle_placed', 'castle_captured', 'village_captured', 'bell_alarm', 'horn_war', 'troops_send', 'troops_arrive', 'troops_recruited',
  'sword_clash_1', 'sword_clash_2', 'sword_clash_3', 'arrow', 'arrow_volley', 'build_hammer', 'building_destroyed', 'alliance_formed',
  'alliance_broken', 'fanfare_victory', 'fanfare_defeat', 'battle_loop', 'troops_march_loop'] as const;
export type SfxName = (typeof UI)[number] | (typeof GAME)[number];
export type LoopName = 'battle_loop' | 'troops_march_loop';

const KEY = 'tdr.sound';
const url = (n: SfxName) => new URL(`sfx/${(UI as readonly string[]).includes(n) ? 'ui' : 'jeu'}/${n}.ogg`, document.baseURI).href;

interface Live extends Voice { src: AudioBufferSourceNode }
interface Loop { src: AudioBufferSourceNode | null; gain: GainNode | null; target: number }

export class Sfx {
  volume: number;
  muted: boolean;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SfxName, AudioBuffer>();
  private voices: Live[] = [];
  private loops = new Map<LoopName, Loop>();
  private listeners = new Set<() => void>();

  constructor() {
    let saved: { volume?: number; muted?: boolean } = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* réglages illisibles : défauts */ }
    this.volume = typeof saved.volume === 'number' ? Math.max(0, Math.min(1, saved.volume)) : CONFIG.sound.defaultVolume;
    this.muted = !!saved.muted;
    // le contexte audio ne peut démarrer qu'après un geste de l'utilisateur
    const unlock = () => { this.start(); if (this.ctx?.state === 'running') { window.removeEventListener('pointerdown', unlock, true); window.removeEventListener('keydown', unlock, true); } };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }

  /** Prévenu à chaque changement de volume ou de coupure (barre du haut). */
  onChange(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); if (this.volume > 0) this.muted = false; this.apply(); }
  toggleMute() { this.muted = !this.muted; this.apply(); }

  private apply() {
    localStorage.setItem(KEY, JSON.stringify({ volume: this.volume, muted: this.muted }));
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    for (const fn of this.listeners) fn();
  }

  private start() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
      for (const n of [...UI, ...GAME]) this.load(n);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private async load(n: SfxName) {
    try {
      const data = await (await fetch(url(n))).arrayBuffer();
      this.buffers.set(n, await this.ctx!.decodeAudioData(data));
      if (n === 'battle_loop' || n === 'troops_march_loop') this.refreshLoop(n);
    } catch { /* format non pris en charge ou fichier absent : ce son reste muet */ }
  }

  /** Joue un son ponctuel ; `gain` multiplie son volume de base. Refusé si trop de sons sont déjà en cours. */
  play(name: SfxName, gain = 1, prio?: number) {
    const ctx = this.ctx, buf = this.buffers.get(name);
    if (!ctx || !buf || !this.master || this.muted || gain <= 0.01 || ctx.state !== 'running') return;
    const [base, p0] = CONFIG.sound.sounds[name] ?? [0.5, 1];
    const now = performance.now();
    const ok = admit(this.voices, name, prio ?? p0, now);
    if (!ok.play) return;
    if (ok.steal) this.stop(ok.steal as Live);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * CONFIG.sound.pitchJitter;
    const g = ctx.createGain();
    g.gain.value = Math.min(1, base * gain);
    src.connect(g).connect(this.master);
    const v: Live = { name, prio: prio ?? p0, start: now, src };
    this.voices.push(v);
    src.onended = () => { this.voices = this.voices.filter((o) => o !== v); };
    src.start();
  }

  private stop(v: Live) {
    this.voices = this.voices.filter((o) => o !== v);
    try { v.src.stop(); } catch { /* déjà fini */ }
  }

  /** Volume voulu d'une boucle (0 : arrêtée), atteint en fondu. */
  loop(name: LoopName, target: number) {
    const l = this.loops.get(name) ?? { src: null, gain: null, target: 0 };
    this.loops.set(name, l);
    if (Math.abs(l.target - target) < 0.01) return;
    l.target = target;
    this.refreshLoop(name);
  }

  private refreshLoop(name: LoopName) {
    const l = this.loops.get(name), ctx = this.ctx, buf = this.buffers.get(name);
    if (!l || !ctx || !buf || !this.master) return;
    const fade = (name === 'battle_loop' ? CONFIG.sound.battleLoop.fadeMs : CONFIG.sound.marchLoop.fadeMs) / 1000;
    if (!l.src && l.target > 0) {
      l.gain = ctx.createGain();
      l.gain.gain.value = 0;
      l.src = ctx.createBufferSource();
      l.src.buffer = buf;
      l.src.loop = true;
      l.src.connect(l.gain).connect(this.master);
      l.src.start(0, Math.random() * buf.duration);
    }
    if (!l.src || !l.gain) return;
    l.gain.gain.setTargetAtTime(l.target, ctx.currentTime, fade / 3);
    if (l.target <= 0) {
      const src = l.src;
      l.src = null; l.gain = null;
      setTimeout(() => { try { src.stop(); } catch { /* déjà arrêtée */ } }, fade * 1000 + 50);
    }
  }

  /** Tout arrêter (fin de partie, retour au menu). */
  silenceLoops() { for (const n of this.loops.keys()) this.loop(n, 0); }
}

/** Un seul moteur de son pour la page (menu et parties). */
export const sfx = new Sfx();
