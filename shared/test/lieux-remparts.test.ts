// Remparts : tous les chemins par lesquels un lieu perd ses remparts (analyse du 2026-12-12, docs/rework.md, section 19).
// - bataille gagnée par l'assaillant (`settleLieuBattle` → `takeLieu`) : un niveau ;
// - lieu vide pris par une colonne, sans bataille (`resolveColumns` → `takeLieu`) : un niveau ;
// - lieu encerclé vidé, qui passe sans bataille au royaume qui l'encercle (`stepEncirclement` → `takeLieu`) : un niveau ;
// - engin de siège à l'arrivée (`engineStrike`) : tous les remparts ;
// - château pris devenu ville (`demoteCastle`) : un seul emplacement, le meilleur aménagement restant.
// Un recalcul du territoire, ou l'encerclement tant que le lieu n'est pas vide, ne touche jamais aux remparts.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, detectEncirclements, lieuDefense, markTerritoryDirty, type Building, type PlayerId } from '../src';
import { flatTerrain, run } from './helpers';

const R = CONFIG.lieux.structures.remparts;

/** p0 et p1 loin l'un de l'autre ; un village fortifié (remparts I) de p0 au milieu, entouré de 8 villages de p1. */
function ringMatch() {
  const m = new Match(5, [{ id: 'p0', name: 'P0', isBot: false }, { id: 'p1', name: 'P1', isBot: false }], flatTerrain(), {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3600, y: 3600 }],
  });
  m.world.truceEnds = 0;
  const v = addLieu(m.world, 'p0', 'village', 2000, 2000);
  v.structures[0] = { kind: 'remparts', level: 1, next: 0, left: 0 };
  const around: Building[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    around.push(addLieu(m.world, 'p1', 'village', 2000 + Math.cos(a) * 350, 2000 + Math.sin(a) * 350));
  }
  markTerritoryDirty(m.world);
  return { m, v, around };
}
const walls = (b: Building) => b.structures.find((s) => s?.kind === 'remparts')?.level ?? 0;
const send = (m: Match, pid: PlayerId, from: Building, pct: number, to: Building) =>
  m.queueCommand(pid, { t: 'levy', from: [from.id], pct, target: { t: 'building', id: to.id } });

describe('remparts : quand ils tombent', () => {
  it('une garnison qui gagne sa bataille garde ses remparts ; une garnison battue en perd un niveau', () => {
    const { m, v, around } = ringMatch();
    v.garrison = 40;
    around[0].garrison = 30; // 30 contre 40 × 1,3 : la garnison tient
    send(m, 'p1', around[0], 100, v);
    let fought = false;
    for (let i = 0; i < 60 * CONFIG.tickRate; i++) {
      m.step();
      fought ||= m.world.battles.size > 0;
      if (fought && m.world.battles.size === 0) break;
    }
    expect(fought).toBe(true);
    expect(v.owner).toBe('p0');
    expect(walls(v)).toBe(1);
    // une vraie bataille perdue : un niveau
    around[1].garrison = 200;
    v.garrison = Math.min(v.garrison, 20);
    send(m, 'p1', around[1], 100, v);
    for (let i = 0; i < 60 * CONFIG.tickRate && v.owner === 'p0'; i++) m.step();
    expect(v.owner).toBe('p1');
    expect(walls(v)).toBe(0);
  });

  it('un recalcul du territoire, et l’encerclement tant que le lieu tient, ne touchent pas aux remparts', () => {
    const { m, v } = ringMatch();
    expect(detectEncirclements(m.world).get(v.id)).toBe('p1');
    v.garrison = 30;
    for (let k = 0; k < 10; k++) { markTerritoryDirty(m.world); run(m, 1); }
    expect(v.encircled?.by).toBe('p1');
    expect(v.owner).toBe('p0');
    expect(walls(v)).toBe(1);
    expect(lieuDefense(v)).toBeCloseTo(CONFIG.lieux.kinds.village.defense * R.defense[0]);
  });

  // Les deux cas suivants décrivent le jeu tel qu'il est : un lieu fortifié perd un niveau de remparts sans bataille.
  // Contraire au principe posé par Paul le 2026-12-12 (« un rempart ne tombe que par une vraie bataille ou un engin ») :
  // correction proposée, pas encore décidée (docs/rework.md, section 19). Si elle est adoptée, ces attentes changent.
  it('aujourd’hui : un lieu fortifié encerclé et vidé passe sans bataille à celui qui l’encercle, et perd un niveau de remparts', () => {
    const { m, v } = ringMatch();
    v.garrison = 2;
    let fell = false;
    for (let i = 0; i < 30 * CONFIG.tickRate && v.owner === 'p0'; i++) {
      m.step();
      if (m.world.events.some((e) => e.e === 'encircleFall' && e.id === v.id)) fell = true;
    }
    expect(fell).toBe(true);
    expect(v.owner).toBe('p1');
    expect(m.world.battles.size).toBe(0);
    expect(walls(v)).toBe(0);
  });

  it('aujourd’hui : une colonne ennemie qui arrive sur un lieu fortifié vidé par l’encerclement le prend sans bataille, et il perd un niveau de remparts', () => {
    const { m, v, around } = ringMatch();
    v.garrison = 0.5; // presque vidé par l'encerclement : il tombera dans 1,5 s
    v.encircled = { by: 'p1' };
    around[0].garrison = 40;
    send(m, 'p1', around[0], 25, v); // 350 u : la colonne arrive en 6 s environ
    // on suspend la perte d'hommes de l'encerclement le temps que la colonne arrive : c'est elle qui le prend
    let battle = false;
    for (let i = 0; i < 20 * CONFIG.tickRate && v.owner === 'p0'; i++) {
      v.garrison = 0.5;
      m.step();
      if (m.world.battles.size) battle = true;
    }
    expect(v.owner).toBe('p1');
    expect(battle).toBe(false);
    expect(walls(v)).toBe(0);
  });

  it('un engin abat tous les remparts à l’arrivée de sa colonne, avant la bataille', () => {
    const { m, v } = ringMatch();
    v.structures[0] = { kind: 'remparts', level: 2, next: 0, left: 0 };
    const c = addLieu(m.world, 'p1', 'castle', 2600, 2000);
    c.engine = 0;
    c.garrison = 300;
    v.garrison = 10;
    m.queueCommand('p1', { t: 'levy', from: [c.id], pct: 50, target: { t: 'building', id: v.id }, engine: true });
    let struck = false;
    for (let i = 0; i < 60 * CONFIG.tickRate && !struck; i++) {
      m.step();
      struck = m.world.events.some((e) => e.e === 'engineStrike' && e.id === v.id);
    }
    expect(struck).toBe(true);
    expect(walls(v)).toBe(0);
  });
});
