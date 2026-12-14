// Menaces sur mes lieux (affichage seulement) : d'après la position et le cap des colonnes ennemies vues, jamais leur
// cible (la vue ne la donne pas).
import { describe, expect, it } from 'vitest';
import { CONFIG, type ArmyView, type BuildingView, type WorldView } from '../src';
import { Headings, threatLine, threatsOn } from '../../client/src/ui/threats';

const lieu = (id: number, x: number, y: number, garrison = 20, extra: Partial<BuildingView> = {}) =>
  ({ id, kind: 'village', owner: 'me', x, y, r: 14, garrison, defense: 1, ...extra }) as unknown as BuildingView;
const col = (id: number, x: number, y: number, count: number, extra: Partial<ArmyView> = {}) =>
  ({ id, owner: 'foe', count, x, y, r: 10, holding: false, sieging: null, ...extra }) as ArmyView;
const view = (tick: number, buildings: BuildingView[], armies: ArmyView[]) => ({ tick, buildings, armies, players: [], truce: 0 }) as unknown as WorldView;
const foe = (p: string) => p === 'foe';

/** Deux états à `headingSeconds` d'écart : la colonne a avancé de (dx, dy) u/s. */
function seen(buildings: BuildingView[], armies: ArmyView[], v: { dx: number; dy: number }) {
  const h = new Headings(), dt = CONFIG.lieux.threat.headingSeconds;
  h.update(view(0, buildings, armies.map((a) => ({ ...a, x: a.x - v.dx * dt, y: a.y - v.dy * dt }))));
  const last = view(dt * CONFIG.tickRate, buildings, armies);
  h.update(last);
  return threatsOn(last, 'me', h, foe);
}

describe('menaces sur mes lieux', () => {
  it('une colonne qui marche vers un de mes lieux le menace, avec son temps d’arrivée ; le lieu derrière, non', () => {
    const a = lieu(1, 1000, 0), b = lieu(2, 2000, 0), side = lieu(3, 500, 600);
    const t = seen([a, b, side], [col(10, 0, 0, 74)], { dx: 50, dy: 0 });
    expect(t.get(1)).toMatchObject({ men: 74, eta: 20, strong: true });
    expect(t.has(2)).toBe(false);
    expect(t.has(3)).toBe(false);
  });

  it('trop loin (plus de `seconds` s de marche), qui s’éloigne, alliée : pas de menace', () => {
    const a = lieu(1, 1000, 0);
    const far = CONFIG.lieux.threat.seconds * 50 + 1100;
    expect(seen([a], [col(10, 1000 - far, 0, 50)], { dx: 50, dy: 0 }).size).toBe(0);
    expect(seen([a], [col(10, 0, 0, 50)], { dx: -50, dy: 0 }).size).toBe(0);
    expect(seen([a], [col(10, 0, 0, 50, { owner: 'ally' })], { dx: 50, dy: 0 }).size).toBe(0);
  });

  it('une colonne qui attaque mon lieu, ou arrêtée tout près, le menace ; une garnison plus forte n’est pas débordée', () => {
    const a = lieu(1, 0, 0, 100, { battle: 77 } as Partial<BuildingView>), b = lieu(2, 3000, 0, 100);
    const t = seen([a, b], [col(10, 30, 0, 40, { battle: 77 }), col(11, 3100, 0, 20)], { dx: 0, dy: 0 });
    expect(t.get(1)).toMatchObject({ men: 40, eta: 0, strong: false });
    expect(t.get(2)).toMatchObject({ men: 20, eta: null });
    expect(threatLine(t.get(1))).toContain('l’attaquent');
    expect(threatLine(undefined)).toContain('vider');
  });

  it('pendant la trêve, rien ne menace mes lieux', () => {
    const h = new Headings(), v = { ...view(0, [lieu(1, 0, 0)], [col(10, 30, 0, 40)]), truce: 30 } as WorldView;
    h.update(v);
    expect(threatsOn(v, 'me', h, foe).size).toBe(0);
  });
});
