// Effets sonores (client) : limite de sons simultanés et volume de ce qui arrive ailleurs sur la carte.
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src';
import { admit, nearGain, type Voice } from '../../client/src/audio/mixer';

const S = CONFIG.sound;
const voices = (n: number, prio = 1, start = 0): Voice[] => Array.from({ length: n }, (_, i) => ({ name: `s${i}`, prio, start: start + i }));

describe('mélange des sons', () => {
  it('joue tant qu’il reste de la place', () => {
    expect(admit(voices(S.maxVoices - 1), 'neuf', 1, 1000)).toEqual({ play: true, steal: null });
  });
  it('plein : un son plus important coupe le moins important (le plus ancien à égalité)', () => {
    const v = voices(S.maxVoices, 1);
    v[3].prio = 0;
    const r = admit(v, 'cloche', 3, 1000);
    expect(r.play && r.steal).toBe(v[3]);
  });
  it('plein : un son pas plus important n’est pas joué', () => {
    expect(admit(voices(S.maxVoices, 1), 'clic', 1, 1000).play).toBe(false);
  });
  it('un même son : pas deux départs trop rapprochés, pas plus de maxSame à la fois', () => {
    expect(admit([{ name: 'a', prio: 1, start: 1000 }], 'a', 1, 1000 + S.sameGapMs - 1).play).toBe(false);
    expect(admit([{ name: 'a', prio: 1, start: 0 }], 'a', 1, 1000).play).toBe(true);
    const same = Array.from({ length: S.maxSame }, (_, i) => ({ name: 'a', prio: 1, start: i * 1000 }));
    expect(admit(same, 'a', 3, 1e6).play).toBe(false);
  });
});

describe('ce qui arrive aux autres royaumes', () => {
  const ear = { x: 1000, y: 1000, zoom: 1, w: 800, h: 600 };
  it('au centre de l’écran, de près : volume plein × othersGain', () => {
    expect(nearGain(ear, 1000, 1000)).toBeCloseTo(S.nearby.othersGain);
  });
  it('plus faible vers le bord, nul hors de l’écran (plus la marge)', () => {
    const edge = nearGain(ear, 1000 + 390, 1000);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(nearGain(ear, 1000, 1000));
    expect(nearGain(ear, 1000 + 400 + S.nearby.marginPx + 10, 1000)).toBe(0);
  });
  it('de trop loin (zoom sous minZoom) : rien', () => {
    expect(nearGain({ ...ear, zoom: S.nearby.minZoom * 0.9 }, 1000, 1000)).toBe(0);
  });
  it('dézoomé, plus faible que de près', () => {
    const z = (S.nearby.minZoom + S.nearby.fullZoom) / 2;
    expect(nearGain({ ...ear, zoom: z }, 1000, 1000)).toBeLessThan(nearGain(ear, 1000, 1000));
  });
});
