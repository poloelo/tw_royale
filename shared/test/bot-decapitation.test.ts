// Bot des routes, décapitation (`routes.bot.decap`) : un château faible à portée passe avant les forts et les villages,
// et chaque ordre dit pourquoi (motif du journal).
import { describe, expect, it } from 'vitest';
import { CONFIG, RoutierBot, createGame, type Command, type Game } from '../src';
import type { World } from '../src/sim/state';
import { playPlacement } from './helpers';

const castleOf = (w: World, pid: string) => w.buildings.get(w.players.get(pid)!.castleId!)!;

function run(g: Game, bot: RoutierBot, seconds: number, until = () => false): Command[] {
  const out: Command[] = [];
  const every = Math.max(1, Math.round(CONFIG.bots.perceiveInterval * CONFIG.tickRate));
  for (let i = 0; i < seconds * CONFIG.tickRate && !until(); i++) {
    if (i % every === 0) for (const c of bot.think(g.match.viewFor(bot.id, g.match.world.events))) { out.push(c); g.match.queueCommand(bot.id, c); }
    g.match.step();
  }
  return out;
}

describe('décapitation', () => {
  it('après 15 min, un château faible à portée est visé avant les forts, et l’ordre dit pourquoi', () => {
    const g = createGame({ seed: 3, bots: 6, map: 'fleuve' });
    playPlacement(g);
    const w = g.match.world;
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    w.tick = w.placementEnds + (CONFIG.routes.bot.decap.from + 60) * CONFIG.tickRate;
    const bot = g.bots[0] as RoutierBot, me = bot.id;
    const mine = castleOf(w, me);
    mine.garrison = 240;
    // le château ennemi le plus proche, presque vide
    const foes = [...w.players.keys()].filter((p) => p !== me).map((p) => castleOf(w, p));
    foes.sort((a, b) => Math.hypot(a.x - mine.x, a.y - mine.y) - Math.hypot(b.x - mine.x, b.y - mine.y));
    foes[0].garrison = 3;
    // jusqu'à la prise du château visé (après, les autres cibles redeviennent des opportunités)
    const target = foes[0].id;
    const cmds = run(g, bot, 40, () => w.buildings.get(target)?.owner === me);
    expect(bot.decap).not.toBeNull();
    expect(bot.decap!.castle.owner).not.toBe(me);
    const motifs = cmds.map((c) => bot.motifs.get(c)).filter(Boolean);
    expect(motifs.some((m) => m === 'château visé' || m === 'fort sur la route')).toBe(true);
    // aucune « opportunité » contre un fort ou un château (un village neutre près d'un fort pris reste permis)
    const forts = cmds.filter((c) => bot.motifs.get(c) === 'opportunité' && (c.t === 'levy' || c.t === 'redirect') && c.target.t === 'building' && w.buildings.get(c.target.id)?.kind !== 'village');
    expect(forts).toEqual([]);
  });
});
