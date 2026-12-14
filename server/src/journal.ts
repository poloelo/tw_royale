// Journal complet d'une partie de mesure : le journal lui-même est dans shared (shared/src/journal.ts, aussi téléchargeable
// depuis le jeu) ; ici, l'écriture des trois fichiers à côté du relevé de la partie.
import { writeFileSync } from 'node:fs';
import type { Journal } from '@tdr/shared';

/** Écrit `<base>-royaumes.csv`, `<base>-evenements.jsonl` et `<base>-decisions-bots.jsonl` ; renvoie leurs chemins. */
export function writeJournal(journal: Journal, base: string): string[] {
  const t = journal.texts();
  const files = [`${base}-royaumes.csv`, `${base}-evenements.jsonl`, `${base}-decisions-bots.jsonl`];
  writeFileSync(files[0], t.royaumes);
  writeFileSync(files[1], t.evenements);
  writeFileSync(files[2], t.decisions);
  return files;
}
