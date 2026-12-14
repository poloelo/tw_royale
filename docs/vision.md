# Vision — le cap du projet

Ce document dit où va le jeu et ce qu'il refuse. Il décrit la direction, pas l'historique : le « pourquoi on a changé » est dans le journal du `CLAUDE.md`. Les règles sont dans [`regles.md`](regles.md), les valeurs dans [`valeurs.md`](valeurs.md).

> Brouillon à valider par Paul. Les passages marqués **[ajout]** ne viennent pas de sa demande : ils sont repris du `CLAUDE.md` ou de `rework.md`, ou ce sont des précisions de ma part.

## Le pitch

« Tu es un seigneur sur une carte libre. Tu repères les faiblesses de tes voisins, tu rassembles tes troupes et tu frappes au bon moment, en choisissant tes alliés pour ne pas te battre sur tous les fronts. Le dernier royaume debout gagne. »

**[ajout]** Le format : un jeu .io de stratégie médiévale en temps réel, dans le navigateur. Une partie dure de 20 à 35 min, avec 14 à 20 joueurs, bots compris. Une seule ressource : les hommes.

## Les trois piliers

Toute mécanique doit servir au moins l'un d'eux.

1. **Lire et frapper.** Repérer une faiblesse, rassembler ses hommes, frapper au bon moment.
2. **Le terrain compte.** Rivières, gués, relief, zones riches qu'on se dispute.
3. **Choisir ses fronts.** Les alliances servent à couvrir un flanc pour se concentrer ailleurs.

**[ajout]** Le test de toute nouvelle mécanique (`CLAUDE.md`) : un débutant peut-il l'ignorer sans être puni, et un expert peut-il s'en servir pour gagner ? La profondeur vient de l'interaction de quelques règles, pas de leur nombre.

## Le cœur du jeu aujourd'hui

Les villages sont des **réservoirs à soldats**. Ils ne se prennent pas : ils suivent le seigneur dont la ville ou le château pèse le plus sur eux. On rassemble des centaines d'hommes et on les mène au front pour prendre des villes et des châteaux.

Cette façon de jouer plaît. Elle doit être renforcée.

**[ajout]** Ce qui la porte aujourd'hui :
- les villages sans aménagement ;
- le choix par sorte de lieu et le curseur d'envoi ;
- le bloc « Mes réservoirs » ;
- la grande levée et le rassemblement des bots.

## Les intouchables

- Le monde libre, sans cases visibles.
- Le terrain qui compte.
- La diplomatie.
- « Dernier royaume debout » comme fin de partie. Il n'y a pas de victoire liée à un lieu, ni au score.

**[ajout]** Le `CLAUDE.md` et `rework.md` tiennent aussi pour fixés :
- pas de règles cachées : tout effet doit être visible, ou explicable au joueur en une phrase ;
- les routes émergentes : personne ne les construit, elles naissent du passage ;
- le brouillard et le rendu manuscrit à l'encre.

## Ce que le jeu n'est pas

- **Pas un jeu d'économie** : pas d'or, de champs, de commerce ni d'entretien.
- **Pas un « petit CK3 »** : pas de menus ni d'arbres de traités, pas de personnages. Tout se joue et se voit sur la carte.
- **Pas de fronts qui avancent** comme dans OpenFront : la carte change lieu par lieu, quand des colonnes prennent des places.
- **[ajout]** Pas d'idées trop communes : merveilles, mercenaires classiques, titres.

## Qui doit gagner, qui doit perdre

**Gagne** celui qui gère le mieux sa production et envoie ses troupes au bon endroit au bon moment, pas simplement le plus gros.

**Perd** :
- **le petit mal placé** : vite, et en comprenant pourquoi. Pas de longue agonie ; l'écran de fin dit combien de temps il a tenu et qui l'a éliminé ;
- **la tortue qui empile** : elle n'est pas immortelle ;
- **le colosse étalé** : il a des points faibles.

**[ajout]** Le terrain avantage celui qui le tient (boussole du `CLAUDE.md`).

**[ajout]** La boule de neige se freine par les plafonds, la marche, la défense des lieux et les bots qui se liguent contre le leader. On ne réduit jamais la récompense d'une conquête.

## Les cibles mesurables

Mesurées avec `npm run sim` sur plusieurs graines (voir [`mesures/README.md`](mesures/README.md)) :

| Cible | Mesure |
|---|---|
| Victoire entre 25 et 35 min dans la majorité des parties | « Cible : un seul survivant entre 25 et 35 min » dans le résumé de série |
| Aucun combat de plus de 5 min sur un même lieu | « Plus long combat sur un même lieu » |
| Première élimination entre 5 et 12 min | Minute de la première élimination dans chaque relevé **[ajout : la ligne n'existe pas encore dans le résumé de série]** |

## La lisibilité

Tout ce qui arrive au joueur doit être annoncé et expliqué : la trêve, les menaces, les villages qui changent de camp, le dernier château. Un novice ne doit jamais perdre faute d'une information cachée.

## Les directions en cours

| Direction | État |
|---|---|
| Villages-réservoirs : plus d'aménagement sur un village | fait (2026-12-12), mesuré avec le point suivant |
| Suppression du bourg : village, ville, château | fait (2026-12-14), mesuré (`docs/mesures/sim/2026-12-14-d8c4912`) |
| Trêve courte avec château protégé | **à préciser** : il existe déjà une trêve de 150 s, puis une trêve des châteaux jusqu'à 6 min ; s'agit-il de raccourcir la première ? |
| Sélection par sorte et curseur d'envoi précis | fait (2026-12-12) |
| Partie personnalisée pour tester | fait (2026-12-12) |
| Journal des parties jouées | **à faire** : les simulations écrivent un journal complet, mais une partie jouée dans le navigateur ne garde que son écran de fin |

## Les questions ouvertes

- **Le dernier château fait tomber un géant d'un coup** : qui le prend reçoit tous les lieux du perdant.
- **Le ping-pong sur les lieux du front** : seules 13 % des prises comptent (dernière série).
- **L'éclatement des royaumes** : un royaume finit en plusieurs morceaux de territoire.
- **Les blocages à 2 contre 2** en fin de partie.

## Les pistes refusées

Ne pas y revenir sans l'accord explicite de Paul. La raison de chaque refus est dans le journal du `CLAUDE.md`.

- **Supprimés du jeu** :
  - vassalité, mercenaires, feu, pâturage ;
  - la Couronne (tenir un lieu pour gagner) ;
  - l'usure hors territoire ;
  - les bonus cachés pour aider les bots.
- **L'économie** : or, commerce, champs, réserve, entretien, consolidation.
- **Les sièges à durée et le tir des châteaux.**
- **La domination et le score** comme fins de partie.
- **Le fortin, la tour de guet et la palissade.** Le mur de frontière les remplace.
- **Les alliances.** Seul le pacte de non-agression reste (2026-12-12).
- **Les fronts qui avancent.**
- **[ajout]** Le renfort chez un allié (2026-12-11) et l'envoi d'or.

**[ajout]** Envisagé pour plus tard, une chose à la fois :
- les édits personnels (un bonus parmi trois) ;
- remodeler la carte (canaux, ponts).

## Contradictions relevées (à trancher par Paul)

1. **Alliances.** Le pitch et le pilier 3 parlent d'alliés et d'alliances. Or les alliances sont supprimées depuis le 2026-12-12 : il ne reste que le pacte de non-agression. Faut-il écrire « pactes » dans le pitch et le pilier 3, ou remettre une forme d'alliance au programme ?
2. **Phrase de référence.** Celle du `CLAUDE.md` (« Prends des villes, fortifie tes châteaux, envoie tes troupes, fais et défais des alliances… ») parle aussi d'alliances. Je propose que le pitch ci-dessus la remplace.
3. **Part envoyée.** Le `CLAUDE.md` dit qu'une levée fait partir 25, 50, 75 ou 100 % des hommes. Depuis le 2026-12-12, le joueur choisit de 1 à 100 %, et seuls les bots gardent les paliers.
4. **Remparts et caserne.** Le `CLAUDE.md` les dit « acceptés pour les étapes suivantes ». Ils sont codés depuis l'étape 3.
5. **`docs/etat-des-lieux.md` et le `README.md`** décrivent l'ancien jeu : or, domination, score à 22 min. Je propose de marquer `etat-des-lieux.md` comme archive, et de réécrire le `README.md` à l'étape 3.
6. **La section 1 de `rework.md`** (« La vision ») est périmée : bourgs, fortin, tour de guet, alliances, élimination « sans lieu ni colonne ». Je propose de la remplacer par un lien vers ce document.
