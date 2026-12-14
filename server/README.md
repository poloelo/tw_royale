# Mesurer l'équilibrage : `npm run sim`

Des parties entre bots, sans affichage, pour vérifier une règle ou un réglage. Tout se lance depuis la racine du dépôt
(après `npm install`).

## Une partie

```bash
npm run sim -- bots=14 seed=1 map=archipel
```

Affiche le tableau de jouabilité en fin de partie. Partie de contrôle de référence : graine 1, 14 bots, archipel, Normal.
Toujours préciser `map=` pour que les chiffres restent comparables.

## Plusieurs parties en parallèle

```bash
npm run sim -- seeds=1-8 map=archipel
npm run sim -- seeds=1-4 map=archipel,fleuve jobs=3
npm run sim -- games=6 seed=10 map=montagnes difficulty=hard bots=20
```

| Réglage | Effet |
|---|---|
| `seeds=1-8` | graines jouées (`1-8`, `1,3,5`, `2-4,9`) ; ou `games=N` (graines `seed`, `seed+1`…) |
| `map=` | `archipel`, `fleuve`, `continent`, `montagnes`, `plaines`, `random` ; plusieurs séparées par des virgules (chaque carte × chaque graine) |
| `bots=14` | joueurs, bots compris (14 à 20 dans la vision) |
| `difficulty=normal` | `easy`, `normal`, `hard` |
| `minutes=45` | limite de la partie (par défaut `lieux.safetyMinutes`) |
| `jobs=` | parties en même temps (par défaut, un par cœur du processeur) |
| `every=30` | une ligne du CSV toutes les N secondes de jeu |
| `out=` | autre dossier de sortie |
| `log=full` | journal complet de chaque partie (par défaut) ; `log=off` pour s'en passer |

## Partie personnalisée

Les réglages de l'écran « Partie personnalisée » du jeu (menu, « ⚙ Partie personnalisée… ») se rejouent ici à
l'identique :

```bash
npm run sim -- preset=normal
npm run sim -- config=chemin/vers/reglages.json seeds=1-4
```

| Réglage | Effet |
|---|---|
| `preset=<nom>` | lit `presets/<nom>.json` à la racine du dépôt (`presets/normal.json` : la partie normale) |
| `config=<fichier>` | lit ce fichier : le texte du bouton « Exporter / importer » (ou le `.json` téléchargé) |

Le fichier donne les options changées (`config`), la difficulté de chaque rival, le placement imposé et, s'il a été
exporté depuis le jeu, la partie du menu (`game` : carte, graine, taille, joueurs, difficulté) : les réglages de la
ligne de commande passent avant (`map=`, `seed=`, `seeds=`, `bots=`, `difficulty=`). Une clé inconnue ou une valeur hors
bornes est signalée et ignorée. La partie est marquée : libellé `<carte>-s<graine>-perso-<nom>`, ligne « Partie
personnalisée » en tête du tableau et du résumé de série, événement `partie_personnalisee` au début du journal.
Sans aucune option changée, la partie est exactement la partie normale (test `partie-personnalisee`).

C'est le **processeur** qui travaille (un cœur par partie), pas la carte graphique. Une partie de 45 min dure de l'ordre
d'une à deux minutes de calcul. Si le PC rame pendant ce temps, baisse `jobs`.

## Ce qui est écrit

Dans `docs/mesures/sim/<date>-<commit court>/` (suffixe `-modifie` si le code n'était pas commité), pour rattacher
chaque série à un commit :

- `<carte>-s<graine>.csv` : une ligne toutes les 30 s — en vie, lieux neutres, colonnes, plus grand royaume (lieux,
  % de la terre, hommes), plus forte garnison du moment ;
- `<carte>-s<graine>.txt` : le tableau de jouabilité complet de la partie ;
- le journal complet (`log=full`, par défaut ; environ 1,5 Mo par partie) : `<carte>-s<graine>-royaumes.csv` (chaque
  royaume toutes les 10 s), `-evenements.jsonl` (levées, batailles, prises, châteaux, bans, diplomatie, éliminations,
  désertions) et `-decisions-bots.jsonl` (l'état d'esprit de chaque bot toutes les 30 s) ; chaque champ est décrit dans
  `docs/mesures/README.md`. Ces trois fichiers restent sur le disque mais git les ignore (trop lourds) : seuls les
  relevés par partie et les résumés sont versionnés ;
- `resume-<cartes>-s<graines>.txt` et `.csv` : pour chaque partie, la durée, les survivants à 10, 20, 30 et 45 min,
  chaque élimination (minute, qui, par qui), le plus grand royaume à 10, 20, 30 et 45 min, le plus long combat sur un
  même lieu (assauts à moins de 60 s d'écart), la plus forte garnison ; en tête, la cible de la boussole d'équilibrage
  (un seul survivant entre 25 et 35 min, aucun combat de plus de 5 min sur un même lieu).

Les CSV sont au format français (séparateur `;`, virgule décimale) : ils s'ouvrent directement dans Excel ou LibreOffice.
