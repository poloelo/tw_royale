// Bots : après un échec (armée perdue avant de prendre la cible), ils reviennent plus nombreux, puis abandonnent.
// Valable pour toutes les cibles : villes libres, villages et châteaux ennemis (CONFIG.bots.retry*).
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { BotRunner, CONFIG, Match, StrategicBot, createBuilding } from '../src';
import { flatTerrain, freeEconomy } from './helpers';

freeEconomy();

describe('bots : renvoyer plus après un échec', () => {
  it.skip('contre un village ennemi : 2e envoi plus gros, abandon après le 3e échec', () => {
    const t = flatTerrain();
    const m = new Match(9, [{ id: 'b', name: 'Bot', isBot: true, personality: 'seigneur' }, { id: 'e', name: 'Ennemi', isBot: false }], t,
      { neutrals: false, spots: [{ x: 600, y: 600 }, { x: 4200, y: 4200 }] });
    m.world.resources = [];
    const w = m.world;
    const village = createBuilding(w, 'e', 'village', 1050, 650); // à 450 u du bot, à 4000 u de son maître
    const bot = new StrategicBot('b', t, 4, 'seigneur', 'normal');
    const r = new BotRunner(m, [bot]);
    w.truceEnds = 0;
    w.castleTruceEnds = 0;
    const sent: { id: number; count: number; at: number }[] = [];
    const end = w.placementEnds + 8 * 60 * CONFIG.tickRate;
    while (w.tick < end) {
      w.players.get('b')!.reserve = 600; // il a largement de quoi faire
      r.tick(); m.step();
      // toute armée du bot qui vise le village est perdue en route (échec)
      for (const a of [...w.armies.values()]) {
        if (a.owner !== 'b' || a.target?.t !== 'building' || a.target.id !== village.id) continue;
        sent.push({ id: a.id, count: a.count, at: (w.tick - w.placementEnds) / CONFIG.tickRate });
        w.armies.delete(a.id);
      }
    }
    expect(village.owner).toBe('e');
    // 3 essais dans la fenêtre, chacun plus gros : ×2 puis ×3 le besoin du premier (à l'arrondi près)
    const inWindow = sent.filter((s) => s.at - sent[0].at < CONFIG.bots.retryWindow);
    expect(inWindow.length).toBe(CONFIG.bots.retryMax);
    expect(inWindow[1].count).toBeGreaterThan(inWindow[0].count * 1.8);
    expect(inWindow[2].count).toBeGreaterThan(inWindow[1].count * 1.3);
    expect(bot.journal.some((j) => /essai 2 \(armée précédente perdue\)/.test(j.text))).toBe(true);
  });
});
