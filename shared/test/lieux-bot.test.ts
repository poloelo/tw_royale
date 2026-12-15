// Refonte « Lieux », étape 1 : le bot minimal (bots/seigneur.ts). Il prend les neutres qu'il peut battre avec de la
// marge, garde une part de ses hommes dans chaque lieu et n'envoie que des levées aux pourcentages de l'interface.
import { describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, Match, NEUTRAL, SeigneurBot, addLieu, napLeft, offerNap, spawnArmy, type Command } from '../src';
import { flatTerrain, legacySystems } from './helpers';

legacySystems();

function botMatch() {
  const t = flatTerrain();
  const m = new Match(5, [{ id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' }, { id: 'e', name: 'Loin', isBot: false }], t, {
    neutrals: false, spots: [{ x: 600, y: 600 }, { x: 4200, y: 4200 }],
  });
  const bot = new SeigneurBot('b', t, 4, 'seigneur', 'normal');
  const cmds: Command[] = [];
  const r = new BotRunner(m, [bot]);
  r.onCommand = (_id, c) => cmds.push(c);
  return { m, r, bot, cmds };
}

describe('bot minimal', () => {
  it('prend le neutre qu’il peut battre avec marge, pas celui qui est trop fort', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    const easy = addLieu(w, NEUTRAL, 'village', 950, 600); // 10 hommes
    const hard = addLieu(w, NEUTRAL, 'ville', 600, 950); // 50 hommes × 1,25
    castle.garrison = 60;
    for (let i = 0; i < 60 * CONFIG.tickRate; i++) {
      castle.garrison = Math.min(castle.garrison, 60); // pas de quoi prendre la ville
      r.tick();
      m.step();
    }
    expect(easy.owner).toBe('b');
    expect(hard.owner).toBe(NEUTRAL);
    expect(cmds.length).toBeGreaterThan(0);
    for (const c of cmds) {
      expect(c.t).toBe('levy');
      if (c.t === 'levy') expect(CONFIG.lieux.sendPercents).toContain(c.pct);
    }
  });

  it('garde une part de ses hommes dans le lieu d’où il lève', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    for (let k = 0; k < 6; k++) addLieu(w, NEUTRAL, 'village', 600 + 300 * Math.cos(k), 600 + 300 * Math.sin(k) + 400);
    castle.garrison = 200;
    for (let i = 0; i < 30 * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    const keep = CONFIG.lieux.bots.normal.castleKeep;
    for (const c of cmds) if (c.t === 'levy' && c.from.includes(castle.id)) expect(c.pct).toBeLessThanOrEqual((1 - keep) * 100);
    expect(cmds.length).toBeGreaterThan(0);
  });

  it('contre un château trop fort, rassemble ses lieux lointains près de lui puis lance tout d’un coup (changement A)', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    const L = CONFIG.lieux.bots.normal;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    castle.garrison = 60;
    const target = addLieu(w, 'e', 'castle', 2600, 700);
    // lieu de rassemblement à portée du château visé ; les autres villages sont hors de portée de lui
    const rally = addLieu(w, 'b', 'village', 1700, 700);
    rally.garrison = 30;
    const villages = Array.from({ length: 10 }, (_, k) => addLieu(w, 'b', 'village', 500 + 110 * (k % 5), 800 + 120 * Math.floor(k / 5)));
    for (const v of villages) { v.garrison = CONFIG.lieux.kinds.village.cap; expect(Math.hypot(v.x - target.x, v.y - target.y)).toBeGreaterThan(L.reach); }
    let launched = -1;
    for (let i = 0; i < 150 * CONFIG.tickRate && launched < 0; i++) {
      if (target.owner === 'e') target.garrison = 150;
      for (const v of villages) if (v.garrison > 0) v.garrison = Math.min(v.garrison, CONFIG.lieux.kinds.village.cap);
      r.tick(); m.step();
      if (cmds.some((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === target.id)) launched = i;
    }
    const toRally = cmds.filter((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === rally.id);
    expect(toRally.length).toBeGreaterThan(0);
    const sources = new Set(toRally.flatMap((c) => (c.t === 'levy' ? c.from : [])));
    expect(sources.size).toBeGreaterThan(L.sources);
    for (const c of toRally) if (c.t === 'levy') expect(c.pct).toBeLessThanOrEqual((1 - L.grandKeep) * 100);
    const go = cmds.find((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === target.id);
    expect(go).toMatchObject({ t: 'levy', from: [rally.id] });
    // une seule colonne, plus forte que la levée ordinaire n'aurait pu l'être
    const col = [...w.armies.values()].filter((a) => !a.dead && a.owner === 'b' && a.target?.t === 'building' && a.target.id === target.id);
    expect(col.length).toBe(1);
    expect(col[0].count).toBeGreaterThan(300);
  });

  it('rassemble dans une ville plutôt que dans un village un peu plus proche du château visé (2026-12-14)', () => {
    const { m, r, cmds, bot } = botMatch();
    const w = m.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    castle.garrison = 60;
    const target = addLieu(w, 'e', 'castle', 2600, 700);
    const village = addLieu(w, 'b', 'village', 1700, 700);
    const ville = addLieu(w, 'b', 'ville', 1550, 700);
    village.garrison = 30;
    ville.garrison = 60;
    expect(Math.hypot(ville.x - target.x, ville.y - target.y) - Math.hypot(village.x - target.x, village.y - target.y)).toBeLessThanOrEqual(CONFIG.lieux.botGather.cityExtra);
    const villages = Array.from({ length: 10 }, (_, k) => addLieu(w, 'b', 'village', 500 + 110 * (k % 5), 800 + 120 * Math.floor(k / 5)));
    for (const v of villages) v.garrison = CONFIG.lieux.kinds.village.cap;
    for (let i = 0; i < 60 * CONFIG.tickRate; i++) {
      if (target.owner === 'e') target.garrison = 150;
      r.tick(); m.step();
    }
    const to = (id: number) => cmds.filter((c) => c.t === 'levy' && c.target.t === 'building' && c.target.id === id).length;
    expect(to(ville.id)).toBeGreaterThan(0);
    // le rassemblement va à la ville (le village peut recevoir un regroupement ordinaire)
    const notes = (bot as unknown as { journal: { text: string }[] }).journal.map((j) => j.text).filter((t) => t.startsWith('rassemblement'));
    expect(notes.length).toBeGreaterThan(0);
    for (const t of notes) expect(t).toContain(`vers ville ${ville.id}`);
  });

  it('après la trêve, met des remparts au lieu du front (étape 3)', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    const enemy = addLieu(w, 'e', 'village', 1150, 600); // à moins de botWorks.front du château
    enemy.garrison = 60;
    castle.garrison = 200;
    for (let i = 0; i < (CONFIG.lieux.truce + 40) * CONFIG.tickRate; i++) { enemy.garrison = 60; r.tick(); m.step(); }
    const works = cmds.filter((c) => c.t === 'structure');
    expect(works.length).toBeGreaterThan(0);
    expect(works[0]).toMatchObject({ t: 'structure', at: castle.id, kind: 'remparts' });
    expect(castle.structures.some((s) => s?.kind === 'remparts')).toBe(true);
  });

  it('accepte la paix d’un royaume loyal, la refuse à un traître (étape 4)', () => {
    const t = flatTerrain();
    const m = new Match(5, [
      { id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' },
      { id: 'e', name: 'Loyal', isBot: false },
      { id: 'f', name: 'Traître', isBot: false },
    ], t, { neutrals: false, spots: [{ x: 600, y: 600 }, { x: 4200, y: 4200 }, { x: 600, y: 4200 }] });
    const r = new BotRunner(m, [new SeigneurBot('b', t, 4, 'seigneur', 'normal')]);
    const w = m.world;
    w.players.get('f')!.betrayals = CONFIG.lieux.botDiplo.trust;
    offerNap(w, 'e', 'b');
    offerNap(w, 'f', 'b');
    for (let i = 0; i < 20 * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    expect(napLeft(w, 'b', 'e')).toBeGreaterThan(0);
    expect(napLeft(w, 'b', 'f')).toBe(0);
    expect(w.offers.some((o) => o.from === 'f')).toBe(false); // refusée, pas laissée sans réponse
  });

  it('une colonne restée sans ordre part vers un lieu prenable (audit : sinon elle reste plantée)', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    const col = spawnArmy(w, 'b', 30, 900, 900);
    const v = addLieu(w, NEUTRAL, 'village', 1300, 900);
    for (let i = 0; i < 40 * CONFIG.tickRate && v.owner === NEUTRAL; i++) { castle.garrison = 0; r.tick(); m.step(); }
    expect(cmds.some((c) => c.t === 'redirect' && c.armies.includes(col.id))).toBe(true);
    expect(v.owner).toBe('b');
  });

  it('refuse la paix d’un royaume que ses colonnes vont attaquer (audit)', () => {
    const { m, r, cmds } = botMatch();
    const w = m.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    const castle = w.buildings.get(w.players.get('b')!.castleId!)!;
    castle.garrison = 0; // pas d'attaque à lui : pas de royaume cible
    const target = addLieu(w, 'e', 'village', 3000, 600);
    const col = spawnArmy(w, 'b', 40, 700, 600);
    col.target = { t: 'building', id: target.id };
    col.path = w.nav.findPath(col, target)!.slice(1);
    expect(offerNap(w, 'e', 'b')).toBeNull();
    for (let i = 0; i < 20 * CONFIG.tickRate; i++) { castle.garrison = 0; r.tick(); m.step(); }
    const ans = cmds.find((c) => c.t === 'answer' && c.kind === 'nap');
    expect(ans && ans.t === 'answer' && ans.accept).toBe(false);
    expect(napLeft(w, 'b', 'e')).toBe(0);
  });
});
