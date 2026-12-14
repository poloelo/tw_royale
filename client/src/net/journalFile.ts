import { CONFIG, NEUTRAL, PERSONALITY_NAMES, type Game, type Journal } from '@tdr/shared';

/** Le journal d'une partie jouée dans le navigateur, en un seul fichier JSON : les trois fichiers du journal des mesures
 *  (`npm run sim`, champs dans docs/mesures/README.md), les phrases de chaque bot et l'accéléré. Les ordres du joueur y
 *  ont la raison « joueur ». */
export function journalFile(g: Game, journal: Journal, seed: number): { name: string; text: string } {
  const w = g.match.world;
  const t = journal.texts();
  const lines = (s: string) => s.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown);
  const r = g.match.replay.replay;
  const name = (id: string | undefined) => (!id ? null : id === NEUTRAL ? 'neutre' : w.players.get(id)?.name ?? id);
  const data = {
    format: 'chateaux-journal-1',
    partie: {
      graine: seed, carte: g.map, joueurs: g.players, minute: Math.round((Math.max(0, w.tick) / CONFIG.tickRate / 60) * 100) / 100,
      finie: w.phase === 'over', vainqueur: w.phase === 'over' ? name(w.winners[0]) : null,
      options_changees: g.changes.map((c) => ({ option: c.label, cle: c.key, valeur: c.value, normal: c.def })),
    },
    royaumes_csv: t.royaumes,
    evenements: lines(t.evenements),
    decisions_bots: lines(t.decisions),
    bots: g.bots.map((b) => ({ id: b.id, nom: name(b.id), personnalite: PERSONALITY_NAMES[b.personality] ?? b.personality, difficulte: b.difficulty, journal: b.journal })),
    replay: { ...r, frames: r.frames.map((f) => ({ t: f.t, alive: f.alive, owners: Array.from(f.owners), cells: Array.from(f.cells) })) },
  };
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  return { name: `journal-${g.map}-graine${seed}-${stamp}.json`, text: JSON.stringify(data) };
}
