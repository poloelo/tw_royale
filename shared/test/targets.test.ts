// Cohérence géographique des bots : ils s'occupent d'abord de leurs voisins directs.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, Match, StrategicBot, type PlayerId, type WorldView } from '../src';
import { flatTerrain } from './helpers';

/** Bot « me » dans un coin, trois voisins proches, une cible faible et affaiblie au centre ; minute 10. */
function scene(opts: { allies?: boolean; strongNeighbor?: boolean } = {}) {
  const t = flatTerrain();
  const spots = { me: [450, 450], n1: [1150, 420], n2: [420, 1150], n3: [1100, 1100], far: [1600, 1600] } as Record<string, [number, number]>;
  const ids = Object.keys(spots);
  const m = new Match(5, ids.map((id) => ({ id, name: id.toUpperCase(), isBot: true })), t, { neutrals: false, spots: ids.map((id) => ({ x: spots[id][0], y: spots[id][1] })) });
  m.world.resources = [];
  const w = m.world;
  w.phase = 'play';
  w.tick = w.placementEnds + 10 * 60 * CONFIG.tickRate;
  w.truceEnds = 0;
  w.castleTruceEnds = 0;
  for (const p of w.players.values()) { p.reserve = 40; p.gold = 500; }
  w.players.get('me')!.reserve = 260;
  w.players.get('far')!.reserve = 2;
  if (opts.strongNeighbor) w.players.get('n1')!.reserve = 400;
  if (opts.allies) {
    // alliance de 3 au plus : on s'allie avec deux voisins, le troisième est neutralisé (éliminé)
    for (const [a, b] of [['me', 'n2'], ['me', 'n3'], ['n2', 'n3']]) { w.players.get(a)!.allies.add(b); w.players.get(b)!.allies.add(a); }
    w.players.get('n1')!.alive = false;
    for (const b of [...w.buildings.values()]) if (b.owner === 'n1') w.buildings.delete(b.id);
  }
  const bot = new StrategicBot('me', t, 3, 'seigneur', 'normal');
  const b = bot as unknown as { decide(v: WorldView): unknown; weakness: Map<PlayerId, number>; campaign: { id: number } | null; journal: { text: string }[] };
  const view = (): WorldView => {
    const v = m.viewFor('me');
    // il connaît tous les châteaux (déjà vus en éclairant)
    const seen = new Set(v.buildings.map((x) => x.id));
    const extra = [...w.buildings.values()].filter((x) => !seen.has(x.id)).map((x) => ({ id: x.id, kind: x.kind, owner: x.owner, x: x.x, y: x.y, r: x.r, level: x.level, garrison: x.garrison }));
    return { ...v, buildings: [...v.buildings, ...extra] as WorldView['buildings'] };
  };
  const target = () => {
    for (let i = 0; i < 30 && !b.campaign; i++) {
      b.decide(view());
      b.weakness.set('far', 120); // la cible du centre vient de subir de lourdes pertes
      w.tick += 2 * CONFIG.tickRate;
    }
    const id = b.campaign?.id;
    return id === undefined ? null : w.buildings.get(id)?.owner ?? null;
  };
  return { m, bot: b, target };
}

describe('bots géographiquement cohérents', () => {
  it.skip('bot en coin avec 3 voisins proches et une cible faible au centre : il attaque un voisin', () => {
    const { target, bot } = scene();
    const t = target();
    expect(t, JSON.stringify(bot.journal)).not.toBeNull();
    expect(['n1', 'n2', 'n3']).toContain(t);
    expect(bot.journal.at(-1)?.text).toContain('voisin direct');
  });

  it.skip('voisins tous alliés : la conquête lointaine devient possible', () => {
    const { target } = scene({ allies: true });
    expect(target()).toBe('far');
  });

  it('un voisin hostile fort : pas de campagne lointaine (châteaux exposés)', () => {
    const { target } = scene({ strongNeighbor: true });
    expect(target()).not.toBe('far');
  });
});
