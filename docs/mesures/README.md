# Mesures

`npm run sim` (voir `server/README.md`) écrit ses sorties dans `sim/<date>-<commit court>/` (suffixe `-modifie` si
l'arbre n'était pas commité). Les autres fichiers de ce dossier sont des relevés plus anciens, un par étape.

Pour chaque partie `<carte>-s<graine>` :

| Fichier | Contenu |
|---|---|
| `<carte>-s<graine>.txt` | tableau de jouabilité (`server/src/jouabilite.ts`) |
| `<carte>-s<graine>.csv` | relevé compact : le plus gros royaume toutes les 30 s (`server/src/releve.ts`) |
| `<carte>-s<graine>-royaumes.csv` | chaque royaume en vie, toutes les 10 s |
| `<carte>-s<graine>-evenements.jsonl` | une ligne JSON par événement |
| `<carte>-s<graine>-decisions-bots.jsonl` | l'état d'esprit de chaque bot, toutes les 30 s |

Et pour la série : `resume-<cartes>-s<graines>.txt` / `.csv`.

Les trois derniers fichiers forment le **journal complet** (`shared/src/journal.ts`, fichiers écrits par `server/src/journal.ts`). Il est écrit par défaut (`log=full`) ;
`log=off` s'en passe. Il ne change rien à la partie : même graine, même partie, avec ou sans journal. Taille : environ
1,5 Mo par partie de 45 min à 14 joueurs.
Le même journal se télécharge depuis le jeu (bouton 📜, et « Télécharger le journal » en fin de partie) : un seul
fichier JSON qui contient les trois (`royaumes_csv`, `evenements`, `decisions_bots`), plus les phrases des bots et
l'accéléré ; les ordres du joueur y ont la raison `joueur` (`docs/rework.md`, section 33).

Conventions communes : `minute` = minutes de jeu depuis la fin du placement (la trêve commence à 0), à 0,01 près.
Les royaumes sont nommés par le nom de leur seigneur ; `neutre` pour un lieu sans maître. Les lieux sont désignés par
leur numéro (`lieu`, `chateau`, `depuis`), le même d'un fichier à l'autre ; `sorte` : `village`, `bourg`, `ville`,
`castle` (château), `fortin`.

## `-royaumes.csv`

Séparateur `;`, virgule décimale. Une ligne par royaume en vie, toutes les 10 s.

| Champ | Sens |
|---|---|
| `minute` | minute de jeu |
| `royaume` | nom du royaume |
| `lieux` | lieux tenus (châteaux et fortins compris) |
| `chateaux` | châteaux tenus (un lieu qui s’élève en château ne compte qu’à la fin du chantier) |
| `hommes_garnison` | hommes dans ses lieux |
| `hommes_colonnes` | hommes dans ses colonnes en marche ou en bataille |
| `recrues_min` | recrues par minute à cet instant : production des lieux qui recrutent (pas pleins, pas en bataille, pas encerclés) |
| `allies` | alliés, séparés par `\|` |
| `pactes` | royaumes liés par un pacte de non-agression en cours, séparés par `\|` |
| `trahisons` | compteur permanent de trahisons |
| `rang` | rang parmi les royaumes en vie : par lieux, puis par hommes |

## `-evenements.jsonl`

Une ligne JSON par événement, toujours avec `minute` et `type`. Types :

**`partie_personnalisee`** : en tête du journal (minute 0), seulement pour une partie lancée avec `preset=` ou `config=`.
- `nom` : nom du préréglage (ou `null`) ; `options` : chaque option changée, `{option, cle, valeur, normal}` (libellé de l'écran, clé de `CONFIG`, valeur de la partie, valeur de la partie normale). Liste vide : aucune option changée, la partie normale.

**`levee`** : une levée décidée (par un bot), écrite au pas où elle part.
- `royaume` ; `depuis` : lieux de départ ; `colonnes` : colonnes réellement parties ; `part` : pourcentage levé ; `hommes` : hommes partis.
- `cible` : `{lieu, sorte, maitre}` (maître au moment de l'ordre) ; `{colonne}` pour une interception ; `{site}` pour un fortin.
- `engin` : présent et vrai si un engin de siège part avec la colonne.
- `raison` : la phrase du bot qui l'a décidée.
- `refusee` : présent si la levée n'est pas partie, avec le message du jeu (par exemple, cible devenue un royaume pendant la trêve).

**`bataille`** : une bataille terminée, si plus de 50 hommes s'y sont engagés en tout, ou devant un lieu dont les remparts sont debout au début (quelle que soit sa taille). Les autres sont comptées dans `petites_batailles`.
- `lieu` et `sorte` : le lieu défendu ; `sorte: "colonnes"` et `lieu: null` pour deux colonnes qui se battent hors d'un lieu.
- `debut` (minute), `duree_s`.
- `attaquant`, `defenseur` : le défenseur est le camp de la garnison.
- `hommes_attaquant`, `hommes_defenseur` : `{avant, apres}`.
  - `avant` : plus fort effectif vu dans la bataille (renforts compris).
  - `apres` : survivants (bilan du jeu pour le vainqueur, 0 pour le vaincu ; sans vainqueur, dernier effectif vu).
- `remparts` : niveau des remparts au début (0, 1 ou 2).
- `engin` : un engin a frappé le lieu au début de la bataille.
- `gagnant` : royaume, ou `aucun` (bataille arrêtée par un traité ou faute de combattants).
- `pris` : le lieu a changé de maître à la fin de la bataille.

**`petites_batailles`** : par minute, les batailles de 50 hommes ou moins (hors châteaux et lieux fortifiés).
- `de_la_minute`, `nombre`, `hommes` (engagés en tout), `seuil`.

**`chateau_attaque`** : toute bataille devant un château, quelle que soit sa taille. Mêmes champs que `bataille`, plus :
- `chateau`, `maitre`.
- `garnison` : défenseurs au plus fort.
- `assaillant`, `hommes_engages` : attaquants au plus fort.
- `resultat` : `pris`, `tenu` ou `sans issue`.

**`prise`** : un lieu change de maître.
- `lieu`, `sorte`, `ancien_maitre`, `nouveau_maitre`.
- `garnison` : hommes qui le tiennent.
- `par: "encerclement"` s'il est tombé ainsi.
- Les lieux qui passent au vainqueur quand un royaume tombe ne sont pas listés un par un : voir `elimination`.

**`chateau_construit`** : un bourg ou une ville est devenu château (fin du chantier). Champs : `chateau`, `royaume`.

**`chateau_perdu`** : un château pris à un royaume. Champs : `chateau`, `ancien_maitre`, `nouveau_maitre`, `devient` (la sorte qu'il prend : `ville`).

**`ban`** : un ban terminé.
- `royaume`, `depart` (minute).
- `cible` : `{lieu, sorte, maitre}`.
- `resultat` : `pris` si la cible est au royaume quand le ban se disperse ou meurt, sinon `echec`.

**`diplomatie`** : champ `action`, avec `qui` et `avec`.
- Propositions et réponses, avec la `raison` du bot :
  - `propose_pacte`, `propose_alliance` : proposition envoyée.
  - `accepte_pacte`, `accepte_alliance`.
  - `refus` : `proposition` (`pacte` ou `alliance`) et `raison` (celle donnée au demandeur).
  - `rupture` : `traite` (`pacte` ou `alliance`) ; `avec` : la liste des alliés quittés.
- Ce que le jeu constate :
  - `pacte` : conclu, avec `duree_s`.
  - `alliance` : conclue.
  - `fin_pacte` : expiré.
  - `trahison` : compteur augmenté ; `traite`, et `avec` en liste.
  - `fin_alliances` : toutes les alliances tombent, avec `qui` en liste.

**`elimination`** :
- `royaume`, `par` (ou `null`), `cause` (texte du jeu).
- `lieux`, `hommes` : ce qu'il avait à la seconde d'avant (garnisons et colonnes).
- `lieux_passes` : lieux passés au vainqueur avec le dernier château.

**`remparts_chantier`** : un chantier de remparts commence. Champs : `lieu`, `sorte`, `royaume`, `niveau` (celui
qu'il construit), `cout` (hommes pris à la garnison), `ennemi_le_plus_proche_u` (distance au lieu le plus proche d'un
autre royaume, `null` s'il n'y en a pas).

**`remparts_construits`** : un chantier de remparts est achevé. Champs : `lieu`, `sorte`, `royaume`, `niveau`.

**`remparts_perdus`** : un lieu perd un niveau de remparts ou son chantier de remparts.
- `lieu`, `sorte`, `maitre`, `nouveau_maitre` (si le lieu a changé de maître), `niveau_avant`, `niveau_apres`,
  `chantier_perdu` (présent si un chantier est perdu).
- `cause` : `bataille` (lieu pris à la fin d'une bataille), `sans_combat` (lieu vide pris par une colonne qui
  arrive), `encerclement` (lieu encerclé vidé, passé à celui qui l'encercle), `influence` (village qui suit son
  seigneur, passé au royaume le plus influent : `lieux.rally`), `engin` (frappe d'un engin), `remplace` (le maître a
  construit autre chose à sa place), `lieu_detruit` (lieu disparu), `autre`.

**`desertion`** : par lieu et par minute, les hommes partis au-dessus du plafond (seulement si au moins 1). Champs : `de_la_minute`, `lieu`, `sorte`, `maitre`, `hommes`.

## `-decisions-bots.jsonl`

Toutes les 30 s, une ligne par bot en vie. Ce qu'il pense d'après la dernière vue qu'il a perçue (sa vision, ses délais), calculé sans rien changer à ses décisions (`SeigneurBot.explain`).

| Champ | Sens |
|---|---|
| `minute`, `royaume` | |
| `cible` | royaume visé en priorité : `{royaume, pourquoi, encore_s}`, ou `null` |
| `leader` | royaume que le bot considère comme leader (nettement plus de lieux que la moyenne), ou `null` |
| `hommes_en_garnison` | hommes dans ses lieux |
| `hommes_reunissables` | ce que ses lieux libres pourraient lever en gardant leur part de défense |
| `ordres_en_attente` | `true` s'il a encore des ordres à envoyer (il ne réfléchit pas à nouveau avant) |
| `attaques` | les 3 meilleures attaques envisagées (voir ci-dessous) |
| `chateau` | le château ennemi le plus proche (voir ci-dessous) |

Les **3 meilleures attaques** sont classées comme le bot les classe : le plus petit `score` (besoin × distance, cibles préférées devant). Elles excluent les lieux en paix, la trêve et les lieux vers lesquels assez d'hommes sont déjà en route. Champs :
- `id`, `sorte`, `maitre`, `distance`.
- `besoin` : hommes à envoyer, défense et marge comprises, moins ceux déjà en route.
- `reunissables` : ce qu'une levée ordinaire pourrait réunir (ses 5 lieux les plus proches, en Normal).
- `score`.
- `verdict` :
  - `retenue (meilleur score)` ;
  - `moins bonne que <sorte> <id>` ;
  - `pas assez d’hommes` ;
  - `levée envoyée il y a moins de 8 s` ;
  - `abandonnée après N essais` ;
  - `neutre déjà attaqué par un autre`.

Le **château ennemi le plus proche** est celui d'un royaume qui n'est pas en paix avec le bot, s'il y en a un. Champs :
- `id`, `maitre`, `distance`.
- `garnison` (estimée), `defense`, `force` (garnison × défense).
- `besoin`, et `besoin_avec_engin` (`null` sans engin prêt à portée).
- `reunissables` : ce qu'une grande levée pourrait réunir (depuis le changement A : par rassemblement).
- `en_route` : hommes déjà en marche vers lui.
- `dernier_chateau` : c'est le dernier château de son maître.
- `decision` :
  - `attaque possible (rassemblement puis grande levée)` ;
  - `rassemblement en cours contre lui` (ou contre un autre château) ;
  - `attend la prochaine grande levée (N s)` ;
  - `renonce : …`, avec la raison : paix, trêve, hors de portée, pas assez d'hommes, essais récents sans succès.
- `detail` : d'où viennent les `reunissables`, étape par étape (lieux libres du bot, sauf le château visé) :
  - `lieux_libres`, `hommes_libres` : tous ses lieux hors bataille, et leurs hommes ;
  - `apres_part_gardee` : ce qu'ils peuvent envoyer en gardant la part de la grande levée (`grandKeep`, châteaux `castleKeep`) ;
  - `lieux_a_portee`, `hommes_a_portee`, `a_portee_apres_part_gardee` : la même chose pour les lieux à moins de `reach` u du château ;
  - `a_2_portees_apres_part_gardee` : ce que donnerait une portée double ;
  - `rassemblables` : ce que le rassemblement (changement A) pourrait lancer : le lieu de rassemblement au-delà de sa
    garde, plus tous les lieux libres à moins de `gatherSeconds` s de marche de lui (c'est `reunissables`).
- `rassemblement` : le lieu de rassemblement (`lieu`, `sorte`) et le nombre de lieux qui pourraient y venir (`sources`).

## Dans le résumé d'une série

Trois lignes viennent du journal (`server/src/journalStats.ts`) :
- **Concentration** : `possible` = médiane, après 15 min, de `chateau.reunissables` / `hommes_reunissables` ;
  `amenée` = médiane, sur les attaques de châteaux, des hommes amenés (toutes les vagues d'un même assaillant devant un
  même château à moins d'une minute d'écart) / ses `hommes_reunissables` à la dernière ligne de décision avant l'attaque.
- **Attaques de châteaux après 15 min** (vagues regroupées), dont prises, dont contre le royaume de rang 1 du moment.
- **Prises entre royaumes** (neutres exclus) : brutes, et nettes = somme sur chaque paire de |prises de A sur B − prises
  de B sur A|. La part nette dit combien de prises « comptent » ; le reste s'annule en allers-retours.
- **Victoires** (survivant unique) et leur minute ; **châteaux élevés après 15 min** (`chateau_construit`) ; **grandes
  levées** : nombre, taille médiane et plus grande (levées dont la raison commence par « grande levée », c'est-à-dire
  la levée lancée contre le château, pas les vagues du rassemblement) ; **« attend la prochaine grande levée »** :
  nombre de lignes de décision où le bot pourrait attaquer le château ennemi le plus proche mais attend `grandEvery`.
- **Remparts** : chantiers commencés, hommes payés, part à moins de 700 u d'un lieu d'un autre royaume (le seuil
  `botWorks.front` des bots), remparts achevés par niveau ; lieux fortifiés attaqués (attaqués au moins une fois avec
  des remparts debout) et part prise dans ces batailles ; batailles devant un lieu fortifié hors châteaux (toutes, et
  plus de 50 hommes) et part prise, à comparer aux batailles de plus de 50 hommes devant un lieu d'un royaume sans
  remparts ; batailles devant un château avec et sans remparts ; pertes de remparts par cause.
