// Diplomatie cohérente des bots : réponses motivées après un délai humain, rythme des propositions, partenaires sensés.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, Match, StrategicBot, botSpecs, generateTerrain, makeBots, scaleWorld, type GameEvent, type Personality } from '../src';
import { flatTerrain } from './helpers';

/** Un humain « h » et quelques bots ; on lui propose / il propose un pacte, on suit la réponse. */
function scene(bots: { id: string; p: Personality; at: [number, number] }[], human: [number, number] = [500, 500]) {
  const t = flatTerrain();
  const players = [{ id: 'h', name: 'Humain', isBot: false }, ...bots.map((b) => ({ id: b.id, name: b.id, isBot: true, personality: b.p }))];
  const m = new Match(9, players, t, { neutrals: false, spots: [{ x: human[0], y: human[1] }, ...bots.map((b) => ({ x: b.at[0], y: b.at[1] }))] });
  m.world.resources = [];
  m.world.tick = m.world.placementEnds - 1;
  m.step();
  m.world.truceEnds = 0;
  m.world.castleTruceEnds = 0;
  const instances = bots.map((b, i) => new StrategicBot(b.id, t, 100 + i, b.p, 'normal'));
  const r = new BotRunner(m, instances);
  const events: (GameEvent & { at: number })[] = [];
  const run = (sec: number) => {
    for (let i = 0; i < sec * CONFIG.tickRate; i++) {
      r.tick(); m.step();
      for (const e of m.world.events) events.push({ ...e, at: m.world.tick / CONFIG.tickRate });
    }
  };
  // les bots découvrent la carte (mémoire des châteaux) avant qu'on leur parle
  run(20);
  return { m, run, events, instances };
}

function answerTo(s: ReturnType<typeof scene>, bot: string) {
  const t0 = s.m.world.tick / CONFIG.tickRate;
  s.m.queueCommand('h', { t: 'pact', to: bot });
  s.run(45);
  const a = s.events.find((e) => e.e === 'offerAnswer' && e.kind === 'pact' && e.from === 'h' && e.to === bot && e.at > t0) as Extract<GameEvent, { e: 'offerAnswer' }> & { at: number } | undefined;
  return a ? { accept: a.accept, reason: a.reason, delay: a.at - t0 } : null;
}

describe('diplomatie des bots', () => {
  it.skip('le joueur peut proposer un pacte à un bot ; un diplomate voisin accepte après un délai humain', () => {
    const s = scene([{ id: 'd', p: 'diplomate', at: [1100, 500] }]);
    const a = answerTo(s, 'd');
    expect(a).not.toBeNull();
    expect(a!.accept).toBe(true);
    expect(a!.delay).toBeGreaterThanOrEqual(CONFIG.bots.human.normal.reaction[0]);
    expect(a!.delay).toBeLessThan(40);
    expect(s.m.world.players.get('h')!.allies.has('d')).toBe(true);
  });

  it.skip('refus motivé : tempérament, intérêt, rapport de force', () => {
    // pillard : ne s'allie jamais
    let s = scene([{ id: 'p', p: 'pillard', at: [1100, 500] }]);
    expect(answerTo(s, 'p')).toMatchObject({ accept: false, reason: 'Je ne m’allie avec personne' });
    // seigneur lointain, sans voisinage ni commerce ni ennemi commun : rien à y gagner
    s = scene([{ id: 'n', p: 'seigneur', at: [1100, 500] }, { id: 's', p: 'seigneur', at: [2500, 2500] }]);
    expect(answerTo(s, 's')).toMatchObject({ accept: false, reason: 'Nous n’avons rien à y gagner' });
    // royaume bien plus puissant : trop puissant
    s = scene([{ id: 'v', p: 'seigneur', at: [1100, 500] }]);
    s.m.world.players.get('h')!.reserve = 600;
    expect(answerTo(s, 'v')).toMatchObject({ accept: false, reason: 'Vous êtes trop puissant' });
  });

  it.skip('rythme : rien avant 2 min, propositions étalées, une toutes les 2 à 3 min au plus par bot, partenaires sensés', () => {
    scaleWorld(14, 'continent');
    const terrain = generateTerrain(4);
    const specs = botSpecs(14, 4);
    const m = new Match(4, specs, terrain);
    const bots = makeBots(specs, terrain, 4, 'normal');
    const r = new BotRunner(m, bots);
    const props: { bot: string; to: string; t: number }[] = [];
    r.onCommand = (bot, c) => {
      const t = m.world.tick / CONFIG.tickRate - CONFIG.placement.duration;
      if ((c.t === 'pact' && c.to) || c.t === 'offer') props.push({ bot, to: (c as { to: string }).to, t });
    };
    for (let i = 0; i < (CONFIG.placement.duration + 9 * 60) * CONFIG.tickRate; i++) { r.tick(); m.step(); }
    scaleWorld(20, 'continent');
    expect(props.length).toBeGreaterThan(5);
    expect(Math.min(...props.map((p) => p.t))).toBeGreaterThanOrEqual(CONFIG.bots.diplo.firstAt);
    // pas toutes en même temps : les premières propositions s'étalent sur plus d'une minute
    const firsts = [...new Set(props.map((p) => p.bot))].map((b) => props.find((p) => p.bot === b)!.t);
    expect(Math.max(...firsts) - Math.min(...firsts)).toBeGreaterThan(60);
    for (const b of new Set(props.map((p) => p.bot))) {
      const ts = props.filter((p) => p.bot === b).map((p) => p.t);
      for (let i = 1; i < ts.length; i++) expect(ts[i] - ts[i - 1]).toBeGreaterThanOrEqual(CONFIG.bots.diplo.cooldown[0] - 1);
    }
    // chaque pacte proposé a une raison (voisin, commerce, ennemi commun…)
    const pacts = bots.flatMap((b) => b.journal.filter((j) => j.text.startsWith('propose un pacte')));
    for (const j of pacts) expect(j.text).toMatch(/voisin|commerce|ennemi commun|menace commune/);
  });
});
