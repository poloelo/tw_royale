// Lot 1, étape 5 : un château assiégé ne peut plus faire sortir d'armée (siege.blocksSending). On le défend avec les
// armées déjà dehors ou depuis un autre château ; une armée qui y rentre doit d'abord battre l'assiégeant.
// Refonte « Lieux, colonnes et châteaux », étape 1 (docs/rework.md) : les tests marqués `it.skip` portent sur des
// systèmes débranchés (or, réserve, sièges à durée, villes libres, zones rattachées, diplomatie, ancien bot…). Gardés, pas supprimés.
import { describe, expect, it } from 'vitest';
import { CONFIG, SENDING_BLOCKED_MSG, createBuilding, spawnArmy, type Building, type Match } from '../src';
import { freeEconomy, playingMatch } from './helpers';

freeEconomy();

const castleOf = (m: Match, pid: string) => m.world.buildings.get(m.world.players.get(pid)!.castleId!)!;

function until(m: Match, cond: () => boolean, seconds = 60) {
  for (let i = 0; i < seconds * CONFIG.tickRate && !cond(); i++) m.step();
}

/** Une armée de p0 (`n` soldats) vient assiéger le château `c` de p1 par l'ouest ; rend l'armée une fois le siège lancé. */
function besiege(m: Match, c: Building, n = 80) {
  const a = spawnArmy(m.world, 'p0', n, c.x - c.r - 80, c.y);
  m.queueCommand('p0', { t: 'move', army: a.id, x: c.x, y: c.y, target: { t: 'building', id: c.id } });
  until(m, () => !!c.siege && c.siege.n > 0, 20);
  expect(c.siege?.n).toBeGreaterThan(0);
  return a;
}

/** Envoie une commande `send` de p1 et rend l'erreur éventuelle (null : acceptée). */
function send(m: Match, from: Building, count: number, x: number, y: number, target?: { t: 'army'; id: number }) {
  m.queueCommand('p1', { t: 'send', from: from.id, count, x, y, target });
  m.step();
  for (const e of m.world.events) if (e.e === 'error' && e.player === 'p1') return e.msg;
  return null;
}

describe('lot 1 étape 5 : château assiégé = bloqué', () => {
  it.skip('envoi refusé depuis un château assiégé (renfort compris), et le blocage est visible des deux camps', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const p1 = m.world.players.get('p1')!;
    p1.reserve = 100;
    besiege(m, c);
    const before = Math.floor(p1.reserve);
    expect(send(m, c, 30, c.x + 400, c.y)).toBe(SENDING_BLOCKED_MSG);
    // renfort vers une armée déjà dehors : bloqué aussi
    const out = spawnArmy(m.world, 'p1', 20, c.x + 600, c.y);
    expect(send(m, c, 30, out.x, out.y, { t: 'army', id: out.id })).toBe(SENDING_BLOCKED_MSG);
    expect(Math.floor(p1.reserve)).toBeGreaterThanOrEqual(before); // la réserve continue de se remplir
    expect(m.viewFor('p1').buildings.find((b) => b.id === c.id)?.blocked).toBe(true);
    expect(m.viewFor('p0').buildings.find((b) => b.id === c.id)?.blocked).toBe(true);
  });

  it.skip('sans la règle (siege.blocksSending = false), le même envoi part', () => {
    const S = CONFIG.siege;
    S.blocksSending = false;
    try {
      const m = playingMatch();
      const c = castleOf(m, 'p1');
      m.world.players.get('p1')!.reserve = 100;
      besiege(m, c);
      expect(send(m, c, 30, c.x + 400, c.y)).toBeNull();
      expect(m.viewFor('p1').buildings.find((b) => b.id === c.id)?.blocked).toBeUndefined();
    } finally {
      S.blocksSending = true;
    }
  });

  it.skip('un autre château du même royaume envoie normalement', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const c2 = createBuilding(m.world, 'p1', 'castle', 3000, 2000);
    m.world.players.get('p1')!.reserve = 100;
    const a = besiege(m, c);
    const n = m.world.armies.size;
    expect(send(m, c2, 40, a.x, a.y, undefined)).toBeNull();
    expect(m.world.armies.size).toBe(n + 1);
  });

  it.skip('le siège levé (l’assiégeant repart), l’envoi est de nouveau possible', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    m.world.players.get('p1')!.reserve = 100;
    const a = besiege(m, c);
    expect(send(m, c, 10, c.x + 400, c.y)).toBe(SENDING_BLOCKED_MSG);
    m.queueCommand('p0', { t: 'move', army: a.id, x: c.x - 900, y: c.y });
    m.step(); m.step();
    expect(c.siege?.n ?? 0).toBe(0); // le siège arrêté redescend : plus de blocage
    expect(send(m, c, 10, c.x + 400, c.y)).toBeNull();
  });

  it.skip('un royaume à un seul château est sauvé par une armée déjà dehors', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const p1 = m.world.players.get('p1')!;
    p1.reserve = 200; // inutilisable pendant le siège
    const a = besiege(m, c, 70);
    expect(send(m, c, 150, a.x, a.y, { t: 'army', id: a.id })).toBe(SENDING_BLOCKED_MSG);
    const out = spawnArmy(m.world, 'p1', 120, c.x + 500, c.y + 300);
    m.queueCommand('p1', { t: 'move', army: out.id, x: a.x, y: a.y, target: { t: 'army', id: a.id } });
    until(m, () => a.dead || c.owner !== 'p1', 120);
    expect(c.owner).toBe('p1');
    expect(a.dead).toBe(true);
    m.step(); // le siège voit au tick suivant qu'il n'a plus d'assiégeant
    expect(c.siege?.n ?? 0).toBe(0);
    expect(m.viewFor('p1').buildings.find((b) => b.id === c.id)?.blocked).toBeUndefined();
  });

  it.skip('une armée qui rentre dans son château assiégé combat d’abord l’assiégeant, puis rentre dans la réserve', () => {
    const m = playingMatch();
    const c = castleOf(m, 'p1');
    const p1 = m.world.players.get('p1')!;
    p1.reserve = 0;
    const a = besiege(m, c, 40); // à l'ouest
    // retour par l'est : les deux armées ne se touchent pas avant d'atteindre le château
    const home = spawnArmy(m.world, 'p1', 100, c.x + c.r + 120, c.y);
    m.queueCommand('p1', { t: 'recall', army: home.id });
    until(m, () => home.battle !== null || home.dead, 30);
    expect(home.dead).toBe(false);
    expect(home.battle).not.toBeNull();
    expect(p1.reserve).toBeLessThan(50); // pas avalée par la réserve
    until(m, () => home.dead, 120);
    expect(a.dead).toBe(true);
    expect(p1.reserve).toBeGreaterThan(40); // les survivants sont rentrés une fois le siège levé
  });
});
