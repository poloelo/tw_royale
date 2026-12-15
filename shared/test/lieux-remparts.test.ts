// Remparts : tous les chemins par lesquels un lieu perd ses remparts (analyse du 2026-12-12, docs/rework.md, section 25).
// - bataille gagnée par l'assaillant (`settleLieuBattle` → `takeLieu`) : un niveau ;
// - lieu vide pris par une colonne, sans bataille (`resolveColumns` → `takeLieu`) : un niveau ;
// - lieu encerclé vidé, qui passe sans bataille au royaume qui l'encercle (`stepEncirclement` → `takeLieu`) : un niveau ;
// - village qui suit son seigneur et passe au plus influent (`stepRally` → `takeLieu`), sans bataille : un niveau ;
// - engin de siège à l'arrivée (`engineStrike`) : tous les remparts ;
// - château pris devenu ville (`demoteCastle`) : un seul emplacement, le meilleur aménagement restant ;
// - un autre aménagement bâti à leur place (choix du maître).
// Un recalcul du territoire, ou l'encerclement tant que le lieu n'est pas vide, ne touche jamais aux remparts.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, addLieu, detectEncirclements, lieuDefense, markTerritoryDirty, type Building, type PlayerId } from '../src';
import { flatTerrain, run, legacySystems } from './helpers';

legacySystems();

const R = CONFIG.lieux.structures.remparts;

function duel() {
  const m = new Match(5, [{ id: 'p0', name: 'P0', isBot: false }, { id: 'p1', name: 'P1', isBot: false }], flatTerrain(), {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 3600, y: 3600 }],
  });
  m.world.truceEnds = 0;
  return m;
}

/** Un bourg fortifié (remparts I) de p0 au milieu de la carte, entouré de 8 bourgs de p1 (un village d'un royaume ne
 *  se prend plus en bataille : `lieux.rally`). */
function ringMatch() {
  const m = duel();
  const v = addLieu(m.world, 'p0', 'bourg', 2000, 2000);
  v.structures[0] = { kind: 'remparts', level: 1, next: 0, left: 0 };
  const around: Building[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    around.push(addLieu(m.world, 'p1', 'bourg', 2000 + Math.cos(a) * 350, 2000 + Math.sin(a) * 350));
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
    around[0].garrison = 30; // 30 contre 40 × 1,1 × 1,3 : la garnison tient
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
    expect(lieuDefense(v)).toBeCloseTo(CONFIG.lieux.kinds.bourg.defense * R.defense[0]);
  });

  // Les trois cas suivants décrivent le jeu tel qu'il est : un lieu fortifié perd un niveau de remparts sans bataille.
  // Contraire au principe posé par Paul le 2026-12-12 (« un rempart ne tombe que par une vraie bataille ou un engin ») :
  // correction proposée, pas encore décidée (docs/rework.md, section 25). Si elle est adoptée, ces attentes changent.
  it('aujourd’hui : un village fortifié dont le seigneur perd son bourg passe à l’ennemi par l’influence, sans bataille, et perd ses remparts', () => {
    const m = duel();
    // le village de p0 suit le bourg de p0 à 200 u (influence 1 − 200/320) ; le bourg de p1 est à 400 u, hors de portée
    const vil = addLieu(m.world, 'p0', 'village', 2000, 2000);
    vil.structures[0] = { kind: 'remparts', level: 1, next: 0, left: 0 };
    vil.garrison = 30;
    const b0 = addLieu(m.world, 'p0', 'bourg', 1800, 2000);
    const b1 = addLieu(m.world, 'p1', 'bourg', 2400, 2000);
    b0.garrison = 10;
    b1.garrison = 100;
    markTerritoryDirty(m.world);
    run(m, 2);
    expect(vil.heldBy).toBe(b0.id);
    // une colonne ennemie envoyée sur le village fortifié est refusée : ses remparts ne servent jamais en bataille
    send(m, 'p1', b1, 50, vil);
    run(m, 1);
    expect(m.world.armies.size).toBe(0);
    // la colonne prend le bourg qui tenait le village ; le village passe à p1 10 s plus tard, vide
    send(m, 'p1', b1, 100, b0);
    let battleAtVillage = false, rallied = false;
    for (let i = 0; i < 60 * CONFIG.tickRate && vil.owner === 'p0'; i++) {
      m.step();
      for (const bt of m.world.battles.values()) if (bt.sides.some((s) => s.garrison === vil.id)) battleAtVillage = true;
      rallied ||= m.world.events.some((e) => e.e === 'rallied' && e.id === vil.id);
    }
    expect(b0.owner).toBe('p1');
    expect(vil.owner).toBe('p1');
    expect(rallied).toBe(true);
    expect(battleAtVillage).toBe(false);
    expect(vil.garrison).toBe(0);
    expect(walls(vil)).toBe(0);
  });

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

  it('aujourd’hui : une colonne ennemie qui arrive sur un lieu fortifié vide le prend sans bataille, et il perd un niveau de remparts', () => {
    const { m, v, around } = ringMatch();
    v.garrison = 0.5; // presque vidé par l'encerclement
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
