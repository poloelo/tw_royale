// Prise de château proportionnelle (zone et butin), chantiers, interdiction de reconstruire, or : recrutement,
// entretien, trésor plafonné. Économie réelle (pas de freeEconomy) : chaque test fixe l'or dont il a besoin.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, addGold, castleSubZone, castleWeight, createBuilding, incomeOf, sendArmy, spawnArmy, type Match } from '../src';
import { playingMatch, run } from './helpers';

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;
const player = (m: Match, pid: string) => m.world.players.get(pid)!;
const errors = (m: Match, pid: string) => m.world.events.filter((e) => e.e === 'error' && e.player === pid);

function until(m: Match, cond: () => boolean, max = 200) {
  for (let i = 0; i < max * CONFIG.tickRate && !cond(); i++) m.step();
}

/** p1 : deux châteaux (3000,3000) et (2200,3000), chacun avec ses villages et champs. */
function twoCastles() {
  const m = playingMatch();
  const main = castleOf(m, 'p1');
  const west = createBuilding(m.world, 'p1', 'castle', 2200, 3000);
  const vWest = createBuilding(m.world, 'p1', 'village', 2200, 2700);
  const fWest = createBuilding(m.world, 'p1', 'field', 2000, 3100);
  const vMain = createBuilding(m.world, 'p1', 'village', 3300, 3000);
  const fMain = createBuilding(m.world, 'p1', 'field', 3000, 3250);
  const fMain2 = createBuilding(m.world, 'p1', 'field', 3200, 3250);
  for (const f of [fWest, fMain, fMain2]) f.builtTick = -1e6; // champs mûrs
  for (const p of m.world.players.values()) p.gold = 500;
  return { m, main, west, vWest, fWest, vMain, fMain, fMain2 };
}

describe('prise de château proportionnelle', () => {
  it.skip('le château pris passe au vainqueur avec sa zone ; le reste du royaume ne bouge pas', () => {
    const { m, main, west, vWest, fWest, vMain, fMain } = twoCastles();
    expect(castleSubZone(m.world, west).map((b) => b.id).sort()).toEqual([vWest.id, fWest.id].sort());
    const a = spawnArmy(m.world, 'p0', 300, west.x - west.r - 40, west.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: west.x, y: west.y, target: { t: 'building', id: west.id } });
    until(m, () => west.owner === 'p0', CONFIG.siege.seconds.castle + 20);
    expect(west.owner).toBe('p0');
    expect(vWest.owner).toBe('p0');
    expect(fWest.owner).toBe('p0');
    expect(vMain.owner).toBe('p1');
    expect(fMain.owner).toBe('p1');
    expect(main.owner).toBe('p1');
    expect(player(m, 'p1').alive).toBe(true);
    const ev = m.world.events.find((e) => e.e === 'castleFell');
    expect(ev).toMatchObject({ owner: 'p1', by: 'p0', left: 1, buildings: 2 });
  });

  it.skip('butin = poids du château (puissance de sa zone) × lootMult ; un château sur deux ne vide pas le trésor', () => {
    const { m, west } = twoCastles();
    const p1 = player(m, 'p1');
    const w = castleWeight(m.world, west);
    expect(w).toBeGreaterThan(0.2);
    expect(w).toBeLessThan(0.5); // la zone ouest a 1 champ, l'autre 2 : moins de la moitié de la puissance
    const a = spawnArmy(m.world, 'p0', 300, west.x - west.r - 40, west.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: west.x, y: west.y, target: { t: 'building', id: west.id } });
    let loot: { gold: number } | undefined, before = 0;
    for (let i = 0; i < (CONFIG.siege.seconds.castle + 20) * CONFIG.tickRate && !loot; i++) {
      before = p1.gold;
      m.step();
      loot = m.world.events.find((e) => e.e === 'loot' && e.from === 'p1') as { gold: number } | undefined;
    }
    expect(loot).toBeDefined();
    // l'or du perdant a pu bouger d'un tick (revenu) : on compare à son or juste avant la chute
    expect(loot!.gold).toBeGreaterThan(before * w * CONFIG.conquest.lootMult * 0.8);
    expect(loot!.gold).toBeLessThan(before * w * CONFIG.conquest.lootMult * 1.25);
    expect(p1.gold).toBeGreaterThan(before * (1 - w * CONFIG.conquest.lootMult) * 0.8);
    expect(p1.gold).toBeGreaterThan(0);
  });

  it.skip('les villages et leur production de soldats pèsent dans le poids du château', () => {
    const { m, west } = twoCastles();
    const before = castleWeight(m.world, west);
    for (let k = 0; k < 3; k++) createBuilding(m.world, 'p1', 'village', 2000 + k * 150, 2850);
    m.world.players.get('p1')!.reserve = 150;
    expect(castleWeight(m.world, west)).toBeGreaterThan(before + 0.05);
  });

  it.skip('le dernier château pris : tout le trésor et tout le royaume, puis élimination', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const v = createBuilding(m.world, 'p1', 'village', 3300, 3000);
    player(m, 'p1').gold = 600;
    player(m, 'p0').gold = 0;
    const a = spawnArmy(m.world, 'p0', 300, c.x - c.r - 40, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    until(m, () => c.owner === 'p0', CONFIG.siege.seconds.castle + 20);
    expect(player(m, 'p1').alive).toBe(false);
    expect(v.owner).toBe('p0');
    const ev = m.world.events.find((e) => e.e === 'loot' && e.from === 'p1') as { gold: number };
    expect(ev.gold).toBeGreaterThan(500);
  });
});

describe('chantier et reconstruction', () => {
  it.skip('un château acheté est un chantier : il ne produit pas, on ne lève pas d’armée dedans, il s’achève après buildSeconds', () => {
    const m = playingMatch();
    const p = player(m, 'p0');
    createBuilding(m.world, 'p0', 'village', 1000, 600);
    m.step();
    p.gold = 1000;
    m.queueCommand('p0', { t: 'build', kind: 'castle', x: 1150, y: 600 });
    m.step();
    expect(errors(m, 'p0')).toHaveLength(0);
    const site = [...m.world.buildings.values()].find((b) => b.kind === 'castle' && b.owner === 'p0' && b.x === 1150)!;
    expect(site.buildLeft).toBeGreaterThan(0);
    expect(m.viewFor('p0').buildings.find((b) => b.id === site.id)!.build).toBe(Math.ceil(site.buildLeft));
    p.reserve = 50;
    expect(sendArmy(m.world, 'p0', site, 10, 1500, 600)).toBe('Château en chantier');
    expect(incomeOf(m.world, 'p0').castle).toBeCloseTo(CONFIG.economy.castleIncome[0], 5);
    run(m, CONFIG.castles.buildSeconds + 1);
    expect(site.buildLeft).toBe(0);
    expect(incomeOf(m.world, 'p0').castle).toBeCloseTo(CONFIG.economy.castleIncome[0] * 2, 5);
    expect(sendArmy(m.world, 'p0', site, 10, 1500, 600)).toBeNull();
  });

  it.skip('un chantier assiégé tombe vite et il est détruit (pas de butin, pas de zone)', () => {
    const m = playingMatch();
    const site = createBuilding(m.world, 'p1', 'castle', 2200, 3000);
    site.buildLeft = CONFIG.castles.buildSeconds;
    const v = createBuilding(m.world, 'p1', 'village', 2200, 2750);
    const a = spawnArmy(m.world, 'p0', 100, site.x - site.r - 30, site.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: site.x, y: site.y, target: { t: 'building', id: site.id } });
    let t = 0;
    until(m, () => { t++; return !m.world.buildings.has(site.id); }, 60);
    expect(m.world.buildings.has(site.id)).toBe(false);
    expect(t / CONFIG.tickRate).toBeLessThan(CONFIG.siege.seconds.other + 10);
    expect(v.owner).toBe('p1');
    expect(m.world.events.some((e) => e.e === 'loot' && e.from === 'p1')).toBe(false);
    expect(player(m, 'p1').alive).toBe(true);
  });

  it.skip('après la perte d’un château, pas de nouveau château près de lui pendant le délai', () => {
    const { m, west } = twoCastles();
    const p1 = player(m, 'p1');
    const a = spawnArmy(m.world, 'p0', 300, west.x - west.r - 40, west.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: west.x, y: west.y, target: { t: 'building', id: west.id } });
    until(m, () => west.owner === 'p0', CONFIG.siege.seconds.castle + 20);
    a.dead = true; // le vainqueur s'en va
    expect(p1.castleBans).toHaveLength(1);
    expect(m.viewFor('p1').me.castleBans[0].left).toBeGreaterThan(CONFIG.castles.rebuildBan.seconds - 2);
    p1.gold = 900;
    // dans sa zone restante, mais à moins de rebuildBan.radius du château perdu
    createBuilding(m.world, 'p1', 'village', 2700, 3300);
    m.step();
    m.queueCommand('p1', { t: 'build', kind: 'castle', x: 2700, y: 3500 });
    m.step();
    expect(errors(m, 'p1').map((e) => (e as { msg: string }).msg)).toContain('Trop près d’un château perdu récemment');
    m.world.tick += CONFIG.castles.rebuildBan.seconds * CONFIG.tickRate;
    m.queueCommand('p1', { t: 'build', kind: 'castle', x: 2700, y: 3500 });
    m.step();
    expect(errors(m, 'p1')).toHaveLength(0);
  });
});

describe('or : recrutement, entretien, trésor plafonné', () => {
  it.skip('chaque soldat recruté coûte de l’or ; sans or, la réserve ne se remplit plus', () => {
    const m = playingMatch();
    const p = player(m, 'p0');
    p.reserve = 0;
    p.gold = 100;
    const before = p.gold;
    run(m, 10);
    const recruited = p.stats.goldRecruit;
    expect(recruited).toBeGreaterThan(0);
    expect(recruited).toBeCloseTo(p.reserve * CONFIG.economy.recruitCost, 0);
    expect(p.gold).toBeLessThan(before + incomeOf(m.world, 'p0').castle * 10);
    // trésor vide (et pas de revenu) : la production s'arrête
    p.gold = 0;
    const r0 = p.reserve;
    const saved = CONFIG.economy.castleIncome;
    CONFIG.economy.castleIncome = [0, 0, 0];
    try { run(m, 5); } finally { CONFIG.economy.castleIncome = saved; }
    expect(p.reserve).toBeLessThanOrEqual(r0);
  });

  it.skip('entretien : chaque soldat coûte de l’or par seconde, ×armyUpkeepMult en campagne ; impayé, la réserve déserte', () => {
    const m = playingMatch();
    const p = player(m, 'p0');
    p.reserve = 200; // au-dessus du plafond : pas de recrutement
    spawnArmy(m.world, 'p0', 100, 1500, 600);
    m.step();
    const inc = incomeOf(m.world, 'p0');
    expect(inc.upkeep).toBeCloseTo((200 + 100 * CONFIG.economy.armyUpkeepMult) * CONFIG.economy.upkeep, 3);
    expect(m.viewFor('p0').me.income).toBeCloseTo(inc.castle - inc.upkeep - inc.recruit, 1);
    const saved = CONFIG.economy.castleIncome;
    CONFIG.economy.castleIncome = [0, 0, 0];
    try {
      p.gold = 0;
      run(m, 10);
    } finally { CONFIG.economy.castleIncome = saved; }
    expect(p.reserve).toBeLessThan(200 * Math.pow(1 - CONFIG.economy.desertPerSecond, 10) + 2);
    expect(p.stats.soldiersDeserted).toBeGreaterThan(30);
  });

  it.skip('le trésor est plafonné selon les châteaux : l’or en trop est perdu et compté', () => {
    const m = playingMatch();
    const p = player(m, 'p0');
    m.step();
    expect(p.goldCap).toBe(CONFIG.economy.treasuryPerCastle[0]);
    p.gold = p.goldCap - 10;
    addGold(m.world, 'p0', 100); // une prise, un butin… au-delà du plafond
    m.step();
    expect(p.gold).toBeLessThanOrEqual(p.goldCap);
    expect(p.stats.goldOverflow).toBeGreaterThan(50);
    expect(m.viewFor('p0').me.goldLost).toBe(Math.floor(p.stats.goldOverflow));
    // un château amélioré relève le plafond
    castleOf(m, 'p0').level = 1;
    m.step();
    expect(p.goldCap).toBe(CONFIG.economy.treasuryPerCastle[1]);
  });
});
