# Rework « routes et régiments »

Document de cadrage du rework. Il remplace le modèle actuel (villes, colonnes libres, réassignations d'influence).
Références visuelles et de comportement : `docs/prototypes/routes.html` (le pays des routes) et `docs/prototypes/regiments.html` (régiments, flèches, coupe). **Ces prototypes font foi pour le rendu et les animations.**

## Pourquoi

- Les armées couraient partout : impossible de savoir qui allait où. Avec des routes, chaque mouvement est lisible et prévisible.
- Les routes créent de la géographie : carrefours, ponts, gués, goulots. On se bat pour des passages, pas seulement pour des points.
- Elles préparent l'économie : charrettes, péages, ponts à bloquer, butins.

## 1. Les lieux

- **Château** : un seul par joueur (château royal). Il produit des soldats. Capacité 250 ; au-dessus, désertion.
- **Forts** : placés à la génération de la carte, à la place des villes actuelles. Chaque fort est généré avec 2 à 3 villages proches (un fief lisible). Un fort ne produit rien : il stocke. Il a une capacité max ; au-dessus, les soldats en trop désertent assez vite.
- **Villages** : produisent des recrues et les envoient par charrette au fort le plus proche de leur seigneur (ou à son château s'il n'a pas de fort).
- Supprimés : villes, bourgs, remparts, murs, réserve, tour de guet actuelle, toutes les réassignations d'influence et le partage du royaume tombé.

## 2. La carte

- Un **réseau de routes** relie les lieux (graphe : nœuds = lieux et carrefours, arêtes = routes). Générer des topologies variées selon la carte : carrefours, boucles, culs-de-sac, goulots.
- **Rivières** : on ne les traverse que par un **pont** (vitesse normale) ou un **gué** (vitesse ×0,45).
- **Hors route** (champs, forêts) : seules les petites troupes y vont (voir §3).
- Variété du paysage : forêts, collines, marais qui coupent visuellement les lignes et donnent des passages aux petites troupes. Le réseau ne doit pas être une grille régulière.

## 3. Les armées

- Rendu en **régiment** : gélules en rangs alignés et serrés, largeur 2 à 6 de front selon l'effectif, qui suivent la route comme un serpent (même dans les virages). Pas cadencé (chaque rang légèrement décalé du précédent), bannière en tête, ombre, tri en profondeur. Au-delà d'un seuil, une gélule représente plusieurs hommes (perf).
- **Seuil de route** (config, ~80 hommes) : au-dessus, une armée doit suivre les routes (chemin le plus court calculé automatiquement). En dessous, elle peut aller hors route, plus lentement (×0,55) : raids, embuscades, coups par surprise.
- **Limite d'armées** en marche = nombre de forts + 2. Les hommes dans un fort ou un château ne comptent pas.
- **Aucun retour automatique** : une armée va au bout de son ordre. À l'arrivée sur un village ou un carrefour, elle reste postée et peut recevoir un nouvel ordre.
- On peut donner des ordres à une armée en marche ou postée (la sélectionner, puis cliquer une cible).

## 4. Le combat

- Combat au contact, avec un front limité (~40 hommes de chaque côté combattent en même temps).
- **Couper une colonne** : une armée qui percute une colonne en marche sur sa longueur (ni en tête ni en queue) la coupe en deux. L'avant continue vers sa cible, l'arrière s'arrête et combat. Si l'arrière gagne, il reprend la route.
- **Les forts bloquent la route** : une armée ne peut pas traverser un fort ou un château ennemi. Pour passer, il faut le prendre ou faire un détour.
- **Flèches** : forts et châteaux avec garnison tirent sur les armées ennemies à portée (cadence selon la garnison, ~65 % de touches). Flèches en arc visibles, soldats touchés qui tombent et s'effacent.
- **Prises** :
  - Fort pris : tous les villages de son fief deviennent **neutres** (aucune réassignation). Le vainqueur doit les reprendre.
  - Village ennemi dont le fort tient : on ne peut que le **piller** (il brûle 30 s, plus de charrettes).
  - Village neutre : pris directement.
  - Château pris : le joueur est éliminé et l'attaquant **hérite de tout son royaume**. Le château pris devient un fort.
- **Charrettes** : une armée ennemie qui croise une charrette la pille et récupère ses recrues.

## 5. Les ponts

- Clic droit sur un pont : il brûle 35 s (recharge 60 s, valeurs en config). Les armées et charrettes concernées recalculent leur route en direct ; sans route possible, elles s'arrêtent avant le pont.
- Plus tard (économie) : construire et réparer des ponts, péages.

## 6. Lisibilité

- Le **trajet restant de chaque armée** est affiché en pointillés à sa couleur, avec un point sur la cible.
- **Aperçu** du trajet avant de valider un ordre (et « hors route, lent » pour les petites troupes).
- **Réticule** rouge pulsé sur mes lieux visés.
- **Alerte forte** (son + bandeau) quand mon château est visé : nombre d'hommes et temps d'arrivée.
- Clic sur un fort : son fief (villages rattachés) et sa portée de tir.
- HUD : « Armées x/y », nombre de forts.

## 7. Bots

Ils doivent jouer ce modèle : routes et détours, prendre les forts qui bloquent, reprendre les villages neutres, piller, intercepter et couper les grosses colonnes qui visent leur château, brûler un pont quand une armée menace de le traverser, défendre leur château.

## 8. Mesures (sim)

Victoires, durée des parties, forts par joueur au fil du temps, villages neutres au fil du temps, armées en marche, coupures et leur résultat, pertes par flèches, ponts brûlés, charrettes pillées, taille du royaume du vainqueur après chaque prise de château.

## Étape 2 : tour de guet et brouillard

- Les **trajets ennemis ne sont plus visibles par défaut**, seulement les armées dans ma vision (forts, château, mes armées).
- **Tour de guet posable n'importe où** sur la carte. Si la ligne de trajet d'une armée ennemie (de sa position à sa cible) traverse le champ de vision d'une tour, je vois ce trajet et sa cible. Une tour bien placée sur un carrefour devient un avertisseur.

## Étape 3 : économie (plus tard)

Fermes et charrettes d'or, péages sur les ponts, construction de ponts et de routes, butins. Les améliorations éventuelles (remparts, etc.) seront payées en or, plus en hommes.

---

## Mise en œuvre (branche `routes`)

Ce qui suit note ce qui est codé ; le cadrage ci-dessus fait foi. Décisions de Paul du 2026-12-14 : section « Branche routes » de `CLAUDE.md`.

### Étape 1 : carte, routes, régiments, trajets (2026-12-14)

- **Lieux** (`CONFIG.routes.forts`, `lieux.kinds.fort`) : à la place des villes, `perPlayer` (2,5) forts par joueur, posés comme l'étaient les villes (entre les royaumes, près des passages) et seulement là où leur fief tient ; chacun avec 2 ou 3 villages à 130-260 u. Fort neutre : 40 hommes, plafond 300, défense ×1,25, ne produit rien. Les villages de départ autour de chaque château ne changent pas.
- **Réseau** (`world/roadNet.ts`, `CONFIG.routes.gen`), généré avec la carte, même graine même réseau : ponts posés le long des rivières tous les `bridgeEvery` u ; arbre couvrant entre les lieux plus quelques boucles (`loops`) ; chaque route tracée par A* sur la grille de passage, où une route déjà tracée coûte `reuse` × moins (les routes se rejoignent en carrefours) ; une rivière ne se passe que sur un pont ou un gué ; tracés lissés ; carrefours plus proches que `mergeBelow` fondus. Sur les 5 cartes (graine 1, 14 joueurs) : 0,2 à 0,3 s, 240 à 260 routes, 80 à 90 carrefours, tous les lieux reliés.
- **Marche** (`sim/roadMove.ts`) : au-dessus de `offroadMax` (80) hommes, une armée prend le plus court chemin (en temps) sur le réseau ; vitesse ×1 sur route et pont, ×0,45 sur un gué. Une petite troupe qui vise un point du terrain y va hors route (×0,55) ; une grosse est refusée (« une armée suit les routes »). Arrivée sur un carrefour ou un point : elle y reste postée ; une armée qui perd sa cible reste où elle est (pas de retour automatique). Limite d'armées : forts + 2 (`armyLimitBase`), refus à la levée.
- **Plus de ponts** (2026-12-15, demande de Paul) : on marche le long de chaque rivière par pas de `bridgeStep` (20) u et on pose un pont tous les `bridgeEvery` (450) u de rivière, à `bridgeGap` (80) u au moins d'un gué (avant, les ponts tombaient sur les gués et étaient écartés) ; chaque pont relie les deux lieux ou carrefours les plus proches de chaque rive à `bridgeReach` (600) u au plus ; le pont coûte moins cher au tracé (1,2 au lieu de 2,2) et le gué plus (2,2 au lieu de 1,6). Graine 1, 14 joueurs : fleuve 10 ponts (1 avant), continent 13 (1), montagnes 6 (0), plaines 1 (0), archipel 0 (pas de rivière).
- **Villages** : en attendant les charrettes (étape 3), les recrues d'un village possédé vont aussitôt au fort ou au château de son seigneur le plus proche par la route (son fief, recalculé chaque seconde), jusqu'au plafond de celui-ci.
- **Client** : réseau dessiné une fois (chaussée claire bordée, pointillé au milieu, ponts en planches, gués en pierres ; `routes.look`) ; régiments de gélules en rangs le long du chemin parcouru (une gélule par homme jusqu'à 150, pas cadencé, inclinaison, bannière au premier rang ; `crowd.regiment`) ; trajet restant de toute armée vue en pointillés à sa couleur, point sur la cible ; aperçu d'un ordre en pointillés blancs ; clic droit sur un carrefour (s'y poster) ou ailleurs (hors route) ; « Armées n / limite » dans la barre du haut.
- **Débranchés** (interrupteurs `enabled: false`, code gardé, tests rebranchés par `legacySystems()`) : villages qui suivent, encerclement, mur, ban, engin, remparts, caserne.

**Manque à l'étape 1** : villages encore avec une garnison et prenables en bataille (étape 2) ; forts et châteaux ne bloquent pas encore la route (une armée traverse un château ennemi) ; pas de front, de flèches, de coupe, de ponts brûlables ni de charrettes ; anciens bots (ils n'utilisent ni carrefours ni hors route).
