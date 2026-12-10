// Aménagements des lieux (refonte « Lieux, colonnes et châteaux », étape 3) : remparts (niveaux 1 et 2), caserne, tour
// de guet. Chaque lieu a ses emplacements (un, deux au château) ; un aménagement n'agit qu'une fois son chantier
// achevé (`level` actif). Ici, seulement leurs effets : la construction et la perte à la prise sont dans `works.ts`.
import { CONFIG } from '../config';
import type { LieuKind, StructureKind } from '../types';
import type { Building, Structure } from './state';

export const STRUCTURES = () => CONFIG.lieux.structures;

/** Emplacements d'aménagement d'une sorte de lieu. */
export const slotsFor = (kind: LieuKind): number => CONFIG.lieux.kinds[kind].slots;

/** Niveau actif d'un aménagement dans un lieu (0 : absent, ou encore en chantier). */
export function activeLevel(b: { structures?: (Pick<Structure, 'kind' | 'level'> | null)[] }, kind: StructureKind): number {
  let lv = 0;
  for (const s of b.structures ?? []) if (s && s.kind === kind) lv = Math.max(lv, s.level);
  return lv;
}

/** Multiplicateur des remparts actifs (1 sans remparts). */
export function rempartsMult(b: { structures?: (Pick<Structure, 'kind' | 'level'> | null)[] }): number {
  const lv = activeLevel(b, 'remparts');
  return lv > 0 ? STRUCTURES().remparts.defense[lv - 1] : 1;
}

/** Multiplicateur de production de la caserne active (1 sans caserne). */
export function caserneMult(b: { structures?: (Pick<Structure, 'kind' | 'level'> | null)[] }): number {
  return activeLevel(b, 'caserne') > 0 ? STRUCTURES().caserne.production : 1;
}

/** Tour de guet active ? */
export const hasTower = (b: { structures?: (Pick<Structure, 'kind' | 'level'> | null)[] }): boolean => activeLevel(b, 'tour') > 0;

/** Coût du prochain niveau d'un aménagement (remparts : niveau 1 ou 2). */
export function structureCost(kind: StructureKind, level: number): number {
  const S = STRUCTURES();
  if (kind === 'remparts') return S.remparts.cost[Math.max(0, Math.min(S.remparts.cost.length - 1, level - 1))];
  return S[kind].cost;
}

/** Niveau maximal d'un aménagement. */
export const maxLevel = (kind: StructureKind): number => (kind === 'remparts' ? STRUCTURES().remparts.cost.length : 1);

/** Fortin encore en chantier (défense ×1, pas d'influence). */
export const fortinWorks = (b: Pick<Building, 'kind' | 'buildLeft'>): boolean => b.kind === 'fortin' && b.buildLeft > 0;

/**
 * Lieu pris : chaque aménagement perd un niveau (remparts 2 → 1, les autres disparaissent) ; un chantier en cours est
 * perdu. Renvoie le nombre de niveaux perdus.
 */
export function loseLevels(b: Building): number {
  let lost = 0;
  b.structures = b.structures.map((s) => {
    if (!s) return null;
    if (s.next > 0) lost++;
    const level = s.level - 1;
    if (s.level > 0) lost++;
    return level > 0 ? { kind: s.kind, level, next: 0, left: 0 } : null;
  });
  return lost;
}
