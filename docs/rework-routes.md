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
