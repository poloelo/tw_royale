import type { Difficulty } from '../config';
// Composition d'une partie avec bots : noms, personnalités (réparties équitablement), instances.
import { BOT_NAMES } from '../defs';
import { Rng } from '../rng';
import type { PlayerSpec } from '../sim/match';
import { PERSONALITIES, type Personality } from '../types';
import type { Terrain } from '../world/terrain';
import { CONFIG } from '../config';
import { RoutierBot } from './routier';
import { SeigneurBot } from './seigneur';

/** `n` joueurs bots, chaque personnalité représentée à tour de rôle dans un ordre mélangé. */
export function botSpecs(n: number, seed: number): (PlayerSpec & { personality: Personality })[] {
  const rng = new Rng(seed ^ 0x5eed);
  const names = [...BOT_NAMES];
  const out: (PlayerSpec & { personality: Personality })[] = [];
  let pool: Personality[] = [];
  for (let i = 0; i < n; i++) {
    if (pool.length === 0) {
      // mélange de Fisher-Yates : le même ordre partout (un tri au comparateur aléatoire dépend du moteur JS)
      pool = [...PERSONALITIES];
      for (let j = pool.length - 1; j > 0; j--) { const k = Math.floor(rng.next() * (j + 1)); [pool[j], pool[k]] = [pool[k], pool[j]]; }
    }
    const personality = pool.pop()!;
    const name = names.splice(Math.floor(rng.next() * names.length), 1)[0] ?? `Bot ${i + 1}`;
    out.push({ id: `bot${i + 1}`, name, isBot: true, personality });
  }
  return out;
}

export function makeBots(specs: (PlayerSpec & { personality: Personality })[], terrain: Terrain, seed: number, difficulty: Difficulty = 'normal',
  each?: (Difficulty | null)[]): SeigneurBot[] {
  // refonte « Lieux » : le bot minimal remplace l'ancien bot (`strategic.ts`, débranché) ; `each` : difficulté de chaque
  // bot (partie personnalisée), sinon `difficulty`
  return specs.map((s, i) => makeBot(s.id, terrain, seed * 31 + i * 977, s.personality, each?.[i] ?? difficulty));
}

/** Un bot : celui des routes (`RoutierBot`, étape 4 du rework) quand le réseau de routes est en service, sinon celui
 *  des lieux. */
export function makeBot(id: string, terrain: Terrain, seed: number, personality: Personality, difficulty: Difficulty): SeigneurBot {
  return CONFIG.routes.enabled ? new RoutierBot(id, terrain, seed, personality, difficulty) : new SeigneurBot(id, terrain, seed, personality, difficulty);
}
