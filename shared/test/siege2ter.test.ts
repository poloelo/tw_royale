// Étape 2 ter bis : bug de siège (progression qui redescendait sous les sorties du défenseur), siège proportionnel
// à l'effectif, butin.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, createBuilding, orderArmy, siegeDuration, spawnArmy, type Match } from '../src';
import { playingMatch, freeEconomy } from './helpers';

freeEconomy();

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;

function until(m: Match, cond: () => boolean, max = 200) {
  for (let i = 0; i < max * CONFIG.tickRate && !cond(); i++) m.step();
}

describe('étape 2 ter bis : siège', () => {
  it.skip('une grosse armée prend un château sous son tir, et la progression ne baisse jamais tant qu’elle est là, même sous les sorties du défenseur', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const p1 = m.world.players.get('p1')!;
    p1.reserve = 60;
    const a = spawnArmy(m.world, 'p0', 200, c.x - c.r - 60, c.y);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
    let prev = 0, sorties = 0, inBattle = 0;
    for (let i = 0; i < 80 * CONFIG.tickRate && c.owner === 'p1'; i++) {
      // le défenseur lance 3 hommes sur l'assiégeant toutes les 4 s. Un château assiégé ne fait plus sortir d'armée
      // (siege.blocksSending) : ils viennent du dehors, à côté du château
      if (c.siege && i % (4 * CONFIG.tickRate) === 0 && p1.reserve >= 3) {
        p1.reserve -= 3;
        const d = spawnArmy(m.world, 'p1', 3, c.x + c.r + 20, c.y);
        if (!orderArmy(m.world, d, a.x, a.y, { t: 'army', id: a.id })) sorties++;
      }
      m.step();
      if (a.battle !== null) inBattle++;
      if (c.siege) {
        expect(a.dead).toBe(false);
        expect(c.siege.t).toBeGreaterThanOrEqual(prev);
        prev = c.siege.t;
      }
    }
    expect(sorties).toBeGreaterThan(3);
    expect(inBattle).toBeGreaterThan(0);
    expect(c.owner).toBe('p0');
    expect(m.world.stats.castleSiegesWon).toBe(1);
  });

  it.skip('le siège va plus vite avec une grosse armée : village en 20 s avec 100 hommes, ~2 min avec 10', () => {
    expect(siegeDuration('village', CONFIG.siege.fullArmy.village)).toBeCloseTo(CONFIG.siege.seconds.village, 5);
    expect(siegeDuration('village', 10)).toBeGreaterThan(110);
    expect(siegeDuration('village', 10)).toBeLessThan(130);
    expect(siegeDuration('castle', CONFIG.siege.fullArmy.castle)).toBeCloseTo(CONFIG.siege.seconds.castle, 5);
    const took = (n: number) => {
      const m = playingMatch();
      const v = createBuilding(m.world, 'p1', 'village', 3000, 2620);
      const a = spawnArmy(m.world, 'p0', n, v.x, v.y - v.r - 10);
      m.queueCommand('p0', { t: 'move', army: a.id, x: v.x, y: v.y, target: { t: 'building', id: v.id } });
      until(m, () => v.siege !== null, 10);
      const start = m.world.tick;
      // la vue annonce la durée restante estimée
      m.step();
      const left = m.viewFor('p0').buildings.find((b) => b.id === v.id)!.siege!.left!;
      until(m, () => v.owner === 'p0', 200);
      return { secs: (m.world.tick - start) / CONFIG.tickRate, left };
    };
    const fast = took(100), slow = took(10);
    expect(fast.secs).toBeGreaterThan(19);
    expect(fast.secs).toBeLessThan(21);
    expect(fast.left).toBeLessThanOrEqual(20);
    expect(slow.secs).toBeGreaterThan(110);
    expect(slow.secs).toBeLessThan(130);
    expect(Math.abs(slow.left - slow.secs)).toBeLessThan(3);
  });
});

describe('étape 2 ter bis : butin', () => {
  /** Avance jusqu'à l'événement de butin ; renvoie l'événement et l'or du perdant juste avant. */
  function lootOf(m: Match, from: string | null) {
    const loser = from ? m.world.players.get(from)! : null;
    for (let i = 0; i < 120 * CONFIG.tickRate; i++) {
      const before = loser?.gold ?? 0;
      m.step();
      const ev = m.world.events.find((e) => e.e === 'loot' && e.from === from);
      if (ev && ev.e === 'loot') return { ev, before, after: loser?.gold ?? 0 };
    }
    throw new Error('pas de butin');
  }

  it.skip('prendre un village transfère 10 % de l’or de son propriétaire', () => {
    const m = playingMatch();
    const p0 = m.world.players.get('p0')!, p1 = m.world.players.get('p1')!;
    p1.gold = 1000;
    const v = createBuilding(m.world, 'p1', 'village', 3000, 2620);
    const a = spawnArmy(m.world, 'p0', 100, v.x, v.y - v.r - 10);
    m.queueCommand('p0', { t: 'move', army: a.id, x: v.x, y: v.y, target: { t: 'building', id: v.id } });
    const g0 = p0.gold;
    const { ev, before, after } = lootOf(m, 'p1');
    expect(v.owner).toBe('p0');
    expect(ev.to).toBe('p0');
    expect(ev.gold).toBe(Math.floor(before * CONFIG.loot.share.village));
    expect(after).toBeLessThan(before - ev.gold + 1); // transféré, pas créé
    expect(p0.gold).toBeGreaterThanOrEqual(g0 + ev.gold);
  });

  it.skip('gagner une bataille rapporte un petit butin par soldat ennemi tué', () => {
    const m = playingMatch();
    const a = spawnArmy(m.world, 'p0', 100, 1500, 1500);
    spawnArmy(m.world, 'p1', 20, 1530, 1500);
    const { ev } = lootOf(m, null);
    expect(ev.to).toBe('p0');
    expect(ev.gold).toBe(Math.round(20 * CONFIG.loot.perKill));
    expect(a.count).toBe(80);
    expect(m.world.stats.lootBattles).toBe(ev.gold);
  });
});
