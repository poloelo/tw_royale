# Vision — le cap du projet

Ce document dit où va le jeu et ce qu'il refuse. Il décrit la direction, pas l'historique : le « pourquoi on a changé » est dans le journal du `CLAUDE.md`. Les règles sont dans [`regles.md`](regles.md), les valeurs dans [`valeurs.md`](valeurs.md).

> Validé par Paul le 2026-12-14. Les passages marqués **[ajout]** viennent du `CLAUDE.md` ou de `rework.md`, pas de sa première rédaction.

## Le pitch

« Tu es un seigneur sur une carte libre. Tu repères les faiblesses de tes voisins, tu rassembles tes troupes et tu frappes au bon moment, en choisissant avec qui faire la paix pour ne pas te battre sur tous les fronts. Le dernier royaume debout gagne. »

**[ajout]** Le format : un jeu .io de stratégie médiévale en temps réel, dans le navigateur. Une partie dure de 20 à 35 min, avec 14 à 20 joueurs, bots compris. Une seule ressource : les hommes.

## Les trois piliers

Toute mécanique doit servir au moins l'un d'eux.

1. **Lire et frapper.** Repérer une faiblesse, rassembler ses hommes, frapper au bon moment.
2. **Le terrain compte.** Rivières, gués, relief, zones riches qu'on se dispute.
3. **Choisir ses fronts.** Les pactes de non-agression couvrent un flanc pour se concentrer ailleurs.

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
| Première élimination entre 5 et 12 min | « Première élimination » dans le résumé de série |

## La lisibilité

Tout ce qui arrive au joueur doit être annoncé et expliqué : la trêve, les menaces, les villages qui changent de camp, le dernier château. Un novice ne doit jamais perdre faute d'une information cachée.

## Les directions en cours

| Direction | État |
|---|---|
| Villages-réservoirs : plus d'aménagement sur un village | fait (2026-12-12) |
| Suppression du bourg : village, ville, château | fait (2026-12-14), mesuré (`docs/mesures/sim/2026-12-14-d8c4912`) |
| Sélection par sorte et curseur d'envoi de 1 à 100 % | fait (2026-12-12) |
| Partie personnalisée pour tester | fait (2026-12-12) |
| Journal des parties jouées, téléchargeable en fin de partie et en pause | fait (2026-12-14) : bouton sur l'écran de fin et 📜 dans la barre du haut |
| Leader des bots mesuré en hommes, réaction à un rassemblement, coalition qui agit | fait (2026-12-14, propositions 2 et 3, `rework.md` sections 34 et 35) |
| Royaume tombé partagé entre ses voisins par influence | fait (2026-12-14, proposition 1, `rework.md` section 36) |
| Performances : les images par seconde chutent après 10 min | mesuré (`?perf=1`) ; lieux et frontières retracés seulement quand ils changent (2026-12-14) |
| Armées en nuée de chevaliers (gélules debout ; remplace l'amas de gélules couchées) | fait (2026-12-14) |
| Sélection de zone avec filtre par sorte, part par sorte, envoi vers 2 ou 3 cibles | fait (2026-12-14) |
| Retrait de la tour de guet | fait (règles 2026-12-12, restes du code 2026-12-14) ; le bâtiment « tour » de l'ancien jeu reste dans le code débranché |
| Bâtiment de stockage sans désertion, au plafond fini et cher | proposé (cantonnement, `rework.md` section 28), en attente de Paul |
| Murs de frontière à rendre utiles (aujourd’hui ils freinent peu) | mesuré (`rework.md` section 28) ; P1, une colonne trop petite pour percer le contourne, et P2, les bots murent avant de tomber : faits (2026-12-14) |
| Trêve courte avec château protégé | variante à tester, la règle par défaut ne change pas (voir ci-dessous) |

**Trêve courte, la variante à tester.**
- Réglages : trêve générale de 30 s, trêve des châteaux de 240 s ou de 360 s, réglables en partie personnalisée.
- Mesurée contre l'actuel (150 s + 360 s) sur :
  - la première prise entre joueurs ;
  - les royaumes qui perdent plus de la moitié de leurs lieux avant 5 min ;
  - la première élimination ;
  - les victoires dans la cible.
- Avec des alertes de fin de trêve : « vos lieux vides deviennent attaquables », « votre château est protégé encore X:XX ».

## Les questions ouvertes

- **Le dernier château fait tomber un géant d'un coup** : réglé le 2026-12-14, le royaume tombé se partage entre ses voisins par influence (à suivre en partie).
- **Le ping-pong sur les lieux du front** : seules 13 % des prises comptent (dernière série).
- **L'éclatement des royaumes** : un royaume finit en plusieurs morceaux de territoire.
- **Les blocages à 2 contre 2** en fin de partie.
- **Les alliances** : à rouvrir seulement si les pactes ne suffisent pas à créer de vrais choix diplomatiques.
- **Les villages-réservoirs sont sans risque.**
  - Vider tous ses villages à 100 % ne coûte rien, et reste toujours la meilleure stratégie.
  - Un novice ne peut rien contre un village vide.
  - Piste, non décidée : le pillage (une colonne vole des hommes à un village vide, ou y bloque la production, sans le prendre).
- **Les bots jouent mal la règle actuelle.**
  - Ils défendent des villages qu'on ne peut plus prendre.
  - Ils n'osent pas attaquer un château à moitié vide.
  - Ils devraient lancer la grosse frappe de tous leurs villages, et élever leur deuxième château avant la 15e minute.
- **Le placement montre mal la fertilité.**
  - Elle change la production, mais on ne la voit qu'au survol d'un écu (« Fertilité : recrues ×1,12 ») ; rien ne la montre sur la carte.
  - Il faut montrer la production attendue de chaque emplacement.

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
