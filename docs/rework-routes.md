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

### Étape 2 : combat (2026-12-15)

- **Front** (`CONFIG.routes.combat`, `battles.ts`) : dans une bataille, chaque camp ne fait combattre que `front` (40) hommes à la fois, la garnison d'abord puis les armées ; chacun tue `kill` (0,06) homme par seconde, × `garrisonMult` (1,3) pour une garnison, × le terrain pour une armée (montagne, gué : comme avant). Les pertes se partagent entre tous les hommes du camp. Une bataille de 400 contre 100 coûte donc 2,4 hommes par seconde à chaque camp, quel que soit l'écart.
- **Contact sur la route** (`roadContacts`) : la tête d'une armée qui marche (ou qui en chasse une autre) arrive à `contact` (8) u plus la demi-largeur du corps d'une armée ennemie : bataille. Une armée postée ne charge pas, elle peut être chargée ; deux armées postées côte à côte ne se battent pas. Pas pendant la trêve ni entre royaumes en paix. La coupe d'une colonne prise sur sa longueur est pour l'étape 3 : pour l'instant, la colonne percutée entière se bat.
- **Forts et châteaux bloquent la route** (`blockedNodes`, `netRoute(…, isBlocked)`) : un trajet ne traverse aucun fort ni château qui n'est pas à son armée, neutres compris ; il peut y aller (on l'attaque). Quand l'un d'eux change de maître (`world.blockVersion`), les armées en marche recalculent leur route ; sans route, elles s'arrêtent (annonce). L'aperçu du client suit la même règle.
- **Flèches** (`sim/arrows.ts`) : un fort (145 u) ou un château (165 u) d'un royaume, avec une garnison, tire min(4, 1 + garnison / 50) flèches par seconde sur un homme tiré au sort parmi ceux des armées ennemies à portée (un point par rang du corps) ; la flèche vole 0,7 s et tue si elle touche (65 %). Tirage avec le générateur de la partie (déterministe). Pas pendant la trêve, ni sur un royaume en paix ; un fort neutre ne tire pas.
- **Villages sans garnison** : neutre, il est pris à l'arrivée et l'armée y reste postée ; ennemi dont le fort (ou château) de son fief tient, il est pillé : il brûle 30 s (`pillage`) et ne produit rien ; ennemi sans fort qui tienne, il est pris. Un village sans fief, ou dont le fort se bat, ne produit rien.
- **Fort pris** : les villages dont il était le fief redeviennent neutres (événement `fiefFreed`).
- **Château pris** : il devient un fort (`castleBecomes`) ; le joueur est éliminé et le vainqueur hérite de tous ses lieux, garnisons comprises, et de ses armées (choix du prototype : elles changent de camp et gardent leur ordre, sauf celles qui visaient une armée du vainqueur ; une bataille entre eux s'arrête). Remplace, sur cette branche, le partage du royaume tombé.
- **Client** : flèches en arc de la tour au soldat visé, qui le suit ; flammes et fumée sur un village pillé ; réticule rouge pulsé sur mes lieux visés par une armée ennemie vue ; fort ou château choisi : sa portée de tir en pointillés et les villages de son fief entourés d'or ; plus de garnison affichée sur les villages ; annonces (village pris ou pillé, fort perdu et son fief, château devenu fort). Réglages : `routes.look.fx`. Capture : `docs/captures/routes-combat.jpg` (siège d'un fort : flèches, armée réduite de 180 à 29, village en feu en bas).
- **Anciens bots** (en attendant l'étape 4) : ils ne visent que ce qu'ils peuvent atteindre par la route (composantes du réseau privé des forts et châteaux des autres) et ne retournent pas sur un village en feu ; sinon ils restaient bloqués (« Cible inaccessible » 1 700 fois en 4 min, ou une armée qui repillait le même village).

**Écarts et points à trancher** :
- Les forts neutres bloquent aussi la route : au début, un village d'un fief neutre ne mène souvent qu'à son fort. C'est ce que dit « un fort ennemi » si l'on compte les neutres ; à confirmer.
- Armées du vaincu qui passent au vainqueur : repris du prototype (le document dit « hérite de tout son royaume »).
- Durée des batailles : avec le front, deux armées de 1 000 se battent environ 7 min ; la cible « aucun combat de plus de 5 min sur le même lieu » sera à mesurer avec les nouveaux bots.
- Les défenses de sorte (`lieux.kinds.*.defense`) ne servent plus sous les routes : la garnison d'un fort ou d'un château vaut × 1,3 (prototype), plus les flèches.


### Étape 3 : coupe, ponts brûlés, charrettes (2026-12-15)

- **Coupe** (`cutColumn`, `routes.combat.cutRows`, `cutMinMen`) : la tête d'une armée touche une colonne ennemie qui marche à plus de `cutRows` (1) rang de sa tête et de sa queue, et chaque morceau garde au moins `cutMinMen` (10) hommes. La colonne est coupée au rang touché (docs/prototypes/regiments.html) : l'avant, avec les rangs de tête, continue vers sa cible ; l'arrière devient une nouvelle armée au point de coupe, avec la même route et la même cible, et se bat contre l'assaillant. S'il gagne, il reprend la route. Touchée en tête ou en queue, ou à l'arrêt, toute la colonne se bat (comme à l'étape 2). L'arrière ne compte pas dans la limite d'armées pour être créé.
- **Ponts brûlés** (`sim/wagons.ts`, `routes.bridges`, commande `burnBridge`) : on brûle un pont dans sa vision ; il reste fermé `burn` (35) s, ne se rebrûle pas avant `cooldown` (60) s depuis l'incendie, et le joueur ne brûle plus rien pendant `playerCooldown` (45) s (valeur proposée, à confirmer). Armées et charrettes dont la route y passait la recalculent tout de suite, et de nouveau quand il se rouvre (`world.blockVersion`) ; sans route, une armée s'arrête là où elle est (avant le pont), une charrette se perd. Les fiefs des villages suivent (un pont brûlé peut couper un village de son fort). Pas de refus pendant la trêve : brûler un pont n'est pas une attaque.
- **Charrettes** (`stepWagons`, `routes.carts`) : un village possédé amasse ses recrues (même production qu'avant) et les envoie toutes les `every` (10) s, en une charrette, au fort ou au château de son seigneur le plus proche par la route ; elle roule à `speed` (66) u/s (un peu plus vite qu'une armée, × le gué) et verse ses recrues dans la garnison à l'arrivée. Fort perdu en route : elle va au nouveau fief de son village, sinon elle se perd. Une armée ennemie (ni alliée ni en paix, après la trêve) dont le corps passe à moins de `pillage` (12) u de la charrette la pille et garde ses recrues, qu'elle marche ou qu'elle soit postée. Village pillé ou pris : plus de charrette ; ses recrues en attente sont perdues s'il change de maître. Un fort plein n'en reçoit plus (le village ne produit pas).
- **Client** : clic droit sur un pont sans rien de choisi, ou F maintenue + clic droit (F ne montre plus la fertilité quand il y a des routes) ; infobulle du pont (comment le brûler, en feu, recharge) ; pont en feu : tablier noirci, flammes et secondes restantes ; aperçu des trajets sans les ponts brûlés ; charrettes dessinées (caisse, bande à la couleur du seigneur, roues, cheval ; docs/prototypes/routes.html), interpolées ; annonces et sons (coupe, pont brûlé, charrette pillée). Réglages : `routes.look` (`bridgePickPx`, `burnt`, `cart*`). Captures : `docs/captures/routes-pont-brule.jpg`, `docs/captures/routes-charrette.jpg`.
- **Mesure** : le tableau de `npm run sim` donne une ligne « Routes » (flèches, coupes, ponts brûlés, charrettes parties, arrivées, pillées, perdues). Parties de contrôle (graine 1, 14 bots, anciens bots) : fleuve 48 coupes, 10 032 charrettes dont 3 415 pillées (34 %, 11 190 recrues), 0,95 ms par tick ; archipel 36 coupes, 8 155 charrettes dont 1 946 pillées (24 %), 0,91 ms par tick. Les pillages viennent surtout d'armées en marche qui croisent une charrette (1 195 sur 1 435 dans les 15 premières minutes du fleuve), pas d'armées postées sur les villages. Les anciens bots ne brûlent aucun pont (étape 4).

**Écarts et points à trancher** :
- Recharge par joueur : 45 s, valeur que j'ai choisie (le document ne la chiffre pas).
- Pillage des charrettes fréquent (un quart à un tiers des recrues des villages) avec les anciens bots, qui laissent beaucoup d'armées sur les routes. Si c'est trop, pistes : seules les armées qui marchent pillent, une charrette attend qu'une armée ennemie s'écarte de sa route, ou une charrette plus rapide.
- Touche F : sur cette branche, F + clic droit brûle un pont ; le calque de fertilité n'a plus de touche quand il y a des routes.

### Étape 4 : bot des routes (2026-12-15)

- **Nouveau bot** (`bots/routier.ts`, `RoutierBot`) : il prend la suite de `SeigneurBot` dont il garde les limites humaines (attention, découverte, réaction, un ordre à la fois : `HumanLayer`), le placement, la diplomatie et le journal ; il remplace la décision. Même vue filtrée et mêmes commandes qu'un humain (levée, nouvel ordre, pont brûlé, pactes). Il joue partout où le réseau de routes est en service (`makeBot`) ; sans routes, c'est l'ancien bot.
- **Trajets** : il calcule ses temps de marche comme les armées les suivent (forts et châteaux des autres visés mais pas traversés, ponts brûlés fermés, gué × 1 / 0,45) : un détour compte, un lieu sans route n'est pas visé.
- **Coût d'un assaut** (`assault`, `assaultNeed`, `holdNeed`) : simulation du front limité, de la garnison × 1,3 et des flèches (approche comprise) ; il envoie `margin` × les hommes qui prennent le lieu en gardant `survivors` de sa garnison (`routes.bots`, `routes.bot`).
- **Décision**, un ordre à la fois, dans cet ordre :
  1. **défendre** un fort ou le château qui tomberait devant les armées ennemies qui le visent (d'après leur trajet, vu de tous à cette étape) : brûler un pont qu'elles franchiront, sinon **intercepter** la plus grosse avec une de ses armées d'au moins `intercept` × ses hommes qui arrive avant elle (la coupe si elle la touche sur sa longueur), sinon y rappeler une armée ou y lever des renforts depuis un autre fort, s'ils arrivent au plus `defendSlack` s après l'ennemi ;
  2. **brûler un pont** que franchira dans moins de `burnAhead` (40) s une armée ennemie d'au moins `burnMin` (40) hommes qui marche vers un de ses lieux, s'il le voit et qu'aucune de ses armées ne l'emprunte ;
  3. **rassemblement** en cours : les autres forts envoient leurs hommes dans son lieu le plus proche de la cible, puis l'assaut part de là ;
  4. **attaquer** le meilleur rapport valeur / (hommes × marche) à portée (`reach` u de route) : village neutre (une troupe de `squad` hommes ; il vaut plus dans le fief d'un de ses forts), fort (plus chaque village de son fief, plus chaque lieu qu'il lui cache sur la route : « fort qui bloque »), **pillage** d'un village dont le fort tient (seulement chez son royaume cible ou le leader), château après la trêve des châteaux (plus chaque lieu de son maître). Avec une armée postée qui suffit, sinon une levée (limite d'armées : forts + 2), sinon un rassemblement si tout ce qu'il a suffit ;
  5. un fort au-dessus de son plafond envoie son surplus vers son lieu le plus proche des rivaux ;
  6. une armée postée sans ordre depuis `idleWait` (6) s rentre au plus proche de ses forts ou à son château.
- **Difficultés** (`routes.bots`) : facile (marge 1,5, portée 1 400 u, n'intercepte qu'avec 0,9 × l'ennemi, ne brûle pas de pont, ne pille pas), normal (1,25 ; 1 900 u ; 0,6), difficile (1,12 ; 2 400 u ; 0,5).
- **Journal** : `explain` donne la cible, les menaces (armée, hommes, lieu visé, temps d'arrivée), les trois meilleures attaques (besoin, valeur, marche, verdict) et le rassemblement. Phrases des décisions : « intercepte… », « brûle le pont… », « renforce… », « rassemble… », « lance l'assaut… », « pille… », « rentre… ».
- **Mesures** (graine 1, 14 bots, Normal ; avant : anciens bots) : fleuve 5 éliminations (2), 9 en vie à 45 min (12), 64 coupes, 74 ponts brûlés, plus long combat sur un lieu 4,1 min ; archipel 5 éliminations (0), 9 en vie à 45 min (14), 58 coupes, 0 pont (pas de rivière), plus long combat 3,0 min. Sur 30 min de fleuve, décisions de tous les bots : 1 042 pillages, 497 attaques de forts, 327 de villages, 319 renforts par une armée et 47 par une levée, 96 interceptions, 50 ponts brûlés, 91 rassemblements, 37 assauts de forts et 5 de châteaux après rassemblement. Calcul : 1,5 ms par tick (0,95 avec les anciens bots, parties plus calmes).
- Test : `routes-bot.test.ts` (simulation de l'assaut ; villages neutres pris au début ; défense du château ; pont brûlé devant une armée ennemie).

**Écarts et points à trancher** :
- Toujours pas de survivant unique à 45 min (9 en vie sur les deux cartes) : réglage pour l'étape 5 (mesures).
- Le bot se fie aux trajets ennemis qu'il voit : quand l'étape 2 du document (brouillard des trajets) sera faite, sa défense devra s'appuyer sur la position et le cap.
- Pillage très fréquent (un quart des décisions) : il gêne les charrettes et les recrues du rival, mais occupe beaucoup d'armées ; à régler (`value.pillage`) selon les mesures.
- Un rassemblement envoie parfois plus de vagues qu'il ne faut (une vague est décidée avant que la précédente parte) ; le surplus déserte au-dessus du plafond du fort.
- Interception : c'est la simulation qui choisit le point de rencontre (devant la colonne) ; une coupe n'arrive que si la rencontre se fait sur sa longueur. Le bot ne cherche pas exprès le flanc.

### Étape 5 : mesures (2026-12-15)

- **Relevé** (`server/src/releve.ts`, résumé de série `server/src/lot.ts`), mesure seulement : toutes les 5 min, forts par royaume en vie (médiane, plus grand), forts et villages neutres, armées en marche et postées ; colonnes coupées et issue du combat de l'arrière (il gagne, il est détruit) ; flèches et tués ; ponts brûlés ; charrettes parties, arrivées, pillées (et recrues), perdues ; pour chaque château pris, lieux, forts et hommes du preneur juste après (le futur vainqueur est marqué). L'événement de coupe donne l'armée de l'arrière (`rearId`). Victoires, durée et survivants : comme avant.
- **Série de référence** (archipel et fleuve, graines 1 à 8, 14 bots, Normal ; `docs/mesures/sim/2026-12-15-c13cd1e`) :
  - aucune victoire sur 16 (cible : un seul survivant entre 25 et 35 min) ; en vie à 45 min : 9 en médiane (archipel 5 à 11, fleuve 7 à 14) ; 5,2 royaumes tombés par partie, première élimination à 9,3 min en médiane ;
  - combats courts : plus long combat sur un même lieu 2,8 min en médiane, jamais plus de 5 min (16 sur 16 dans la cible) ;
  - expansion rapide : forts et villages neutres tous pris avant 10 min ; ensuite 2 forts par royaume en médiane, jusqu'à 11 pour le plus grand ; 47 armées en marche en permanence (la limite, forts + 2, est presque toujours pleine), 2 à 3 postées ;
  - par partie : 54 colonnes coupées (arrière de 80 hommes, qui gagne 46 % du temps), 20 500 flèches qui tuent 13 100 hommes, 26 ponts brûlés, 19 300 charrettes dont 17 % pillées (13 300 recrues), 5 800 hommes désertés.
- **Diagnostic** (journaux) : après 15 min, une attaque de château par un bot est arrêtée 1 335 fois par la limite d'armées, contre 258 fois faute d'hommes : les petites missions (pillages, villages) prennent les places ; un rassemblement prêt ne pouvait pas partir, il expirait et recommençait (6 864 levées de rassemblement, près d'un million d'hommes déplacés, pour 79 assauts de châteaux), et les hommes entassés désertaient.
- **Correctif du bot** (bots seulement, aucune règle ne change ; `routes.bot.reserveSlots`, `waveSeconds`, `freeEvery`) : une petite mission ne part pas en levée s'il ne reste qu'une place d'armée, ni pendant un rassemblement ; une vague décidée compte comme en route 20 s (plus de vagues en double) ; l'assaut prêt sans place libre rappelle la plus petite armée. Même série (`docs/mesures/sim/2026-12-15-f091a3d`) : toujours aucune victoire ; en vie à 45 min 8 en médiane (archipel 3 à 10, fleuve 5 à 13) ; 5,5 royaumes tombés par partie, 4,9 châteaux pris après 10 min (4,3) ; plus long combat 3,4 min ; désertion 5 300 (5 800). Châteaux pris : le preneur a alors 33 lieux, 7 forts et 2 200 hommes en médiane.

**Ce qui empêche la fin** (à trancher, rien n'est changé) :
- Un château coûte cher : garnison × 1,3 et flèches, sans plafond utile (une garnison de château ou de fort monte à 700-950 hommes : renforts et armées qui y rentrent ; la désertion n'enlève que 1 % de l'excédent par seconde). Un assaut sur 234 hommes en a engagé 701 et en a perdu 489.
- Les rassemblements se défont : un nouveau rassemblement vide le précédent (hommes promenés de fort en fort), et le fort de rassemblement déserte au-dessus de 300.
- Pistes, par ordre de simplicité : (1) désertion plus forte au-dessus du plafond pour les forts et le château (moins de garnisons géantes) ; (2) flèches qui ne montent plus avec la garnison au-delà de 150 hommes (`arrows.max` 4 → 3) ; (3) garnison × 1,3 seulement jusqu'au plafond du lieu ; (4) côté bot, un rassemblement qui ne vide jamais un autre lieu de rassemblement et qui se prolonge tant que des vagues arrivent. Chaque piste se mesure seule avec la même série.
- Décision de Paul (2026-12-15) : le correctif du bot est gardé ; les pistes ne sont pas mesurées, parce que l'échelle des effectifs et la règle des armées changent juste après (ces mesures deviendraient caduques). Les pistes 1 et 3 seront intégrées dans ce changement.

### Échelle 1/5, une armée par bâtiment militaire, garnisons bornées (2026-12-15, demande de Paul)

- **Mesures ajoutées** (relevé et résumé de série, mesure seulement) : effectif total, plus forte garnison de fort et de château, armées en marche par royaume (moyenne, plus haut), taille des armées (moyenne, plus grosse), morts et part des flèches, assauts de château et part réussie (une suite d'attaques d'un château à moins de 60 s d'intervalle ; réussi si le château tombe pendant), arrivées sur une cible qui n'est plus valable, par raison (`Army.aim`, `stats.badArrivals`). Série « avant » : `docs/mesures/sim/2026-12-15-8e23dee`.
- **Échelle** : 100 soldats = 500 hommes d'avant ; un homme = une gélule, régiment de 2 à 5 de front. Garnisons, plafonds, seuils et tailles divisés par 5 environ (`lieux.kinds`, `startGarrison`, `routes.offroadMax` 80 → 16, `cutMinMen`, `routes.bot`, `routes.bots.*.squad`), vitesse selon la taille sur la nouvelle échelle (`routes.speedBySize`), front 40 → 8 par camp (pertes par homme inchangées), flèches recalibrées (au plus 0,39 mort par seconde, atteint dès 30 hommes de garnison).
- **Moins de recrues** : un village produit 0,065 homme/s (0,5 / 5 = 0,1, puis −35 %) ; une charrette part toutes les 20 s (10). Le château reste la vraie source (0,3/s).
- **Une armée par fort ou château** (remplace « forts + 2 ») : seuls un fort ou le château lèvent ; chacun a au plus une armée dehors (limite = forts + château) ; au moins `routes.minArmy` (10) hommes. On redonne un ordre à l'armée dehors (au client, un ordre donné au fort va à son armée). La place se libère quand l'armée meurt ou entre dans un fort ou château à son maître (elle fusionne). Si sa maison tombe, l'armée reste et obéit, sans maison (bannière grise déchirée). Colonne coupée : la partie qui porte l'étendard le garde, l'autre compte toujours pour la même maison. Forts à la génération : 1,75 par joueur (2,5).
- **Garnisons géantes** : au-dessus du plafond, les forts et le château perdent 10 % de l'excédent par seconde (au moins 0,5 homme/s) ; la garnison × 1,3 ne vaut que jusqu'au plafond, au-delà le bonus se dilue (1 + 0,3 × plafond / garnison) ; flèches plafonnées.
- **Bot** : sources = forts et château libres ; un rassemblement ne vide jamais un rassemblement récent (`rallyMemory`), se prolonge tant que des vagues arrivent (jusqu'à `gatherMax`), rappelle l'armée de son lieu de rassemblement ; cibles revalidées toutes les `retargetEvery` (2) s : en paix, fort qui tient, déjà en feu, déjà visée par une autre de ses armées plus proche ou par un allié, garnison trop forte, plus de route → réaffectée à la meilleure cible proche ou rentrée au fort le plus proche (phrase « réaffecte son armée … » dans le journal).
- **Client** : bannière qui flotte au mât du fort ou du château quand son armée est à la maison, mât vide sinon ; la même bannière en tête du régiment ; armée choisie : sa maison entourée d'or et reliée en pointillés (et l'inverse) ; désertion visible (petits hommes gris qui quittent le lieu, étiquette « désertion −n/s ») ; réglages `routes.look.army`.
- **Série après** (`docs/mesures/sim/2026-12-15-f0a79a9`, contre `8e23dee`) : aucune victoire (0), 13 en vie à 45 min (8), 1,2 royaume tombé par partie (5,5) ; armées en marche par royaume 1,8 en moyenne (4,1), au plus 7 (14,5) ; taille moyenne 18 (86), plus grosse 82 (747) ; effectif total vers 2 000 (13 900) ; garnison max fort 106 (792), château 74 (496) ; morts dont flèches 9 % (14 %) ; 2 530 hommes désertés par partie (5 270), dont 70 % dans un lieu de rassemblement ; assauts de château 2,4 par partie (12,5), réussis 33 % (26 %) ; arrivées sur cible invalide 13,3 (71,6). Ce qui bloque : `rework-routes.md`, à trancher par Paul. Le journal écrit maintenant les ordres aux armées dehors (`ordre_armee`, avec la raison : réaffectations des bots).

### Rassemblement sur un carrefour (2026-12-15, piste A choisie par Paul ; bots seulement, aucune règle ne change)

- **Pourquoi** : 70 % des désertions avaient lieu dans le fort de rassemblement (plafond 60) ; la plus grosse armée faisait 82 hommes, un château plein en vaut environ 98.
- **Quoi** (`routes.bot.field`) : contre un fort ou un château, le bot choisit un carrefour ou un village (sans garnison : on s'y poste sans y toucher) à moins de `maxFrom` (900) u de route de la cible, hors de portée des flèches de tout fort ou château qui n'est pas à lui (+ `arrowMargin` 40 u), le plus proche de la cible parmi ceux dont le détour ne dépasse pas le meilleur de 25 %. Ses forts et son château lèvent vers ce carrefour, et ses armées dehors qui ne se battent pas y vont aussi (pas celles qui attaquent un fort ou un château, ni celles qui rentrent défendre un lieu menacé). Postées, elles ne désertent pas. Quand elles suffisent, elles partent ensemble (même cible : elles fusionnent en route). Le rassemblement se prolonge tant que des vagues arrivent (`gatherMax`). Sans carrefour atteignable, rassemblement dans un fort comme avant.
- **Comment on l'a trouvé** : avec seulement les carrefours à plus de 260 u, presque aucun ne convenait (les carrefours sont rares près des lieux) ; puis le rassemblement reprenait l'armée d'assaut qui venait de partir. Corrigés avant la série.
- **Contrôle** (archipel 1) : 9 royaumes en vie à 45 min (13), 8 assauts de château dont 6 réussis, armées d'assaut de 70 à 150 hommes, désertion 1 263 (environ 2 500).
- Test : `routes-bot.test.ts` (carrefour hors des flèches, vagues, départ commun).
- **Série** archipel et fleuve 1-8 (`docs/mesures/sim/2026-12-15-a62a788`, contre `f0a79a9`) : toujours aucune victoire ; en vie à 20 / 30 / 45 min 13 / 12 / 10 (14 / 13 / 13), entre 6 et 13 selon la partie ; 4 royaumes tombés par partie (1,2), première élimination à 16,0 min (18,3) ; plus grosse armée 150 hommes (82,5) ; désertion 1 039 hommes par partie (2 533) ; plus long combat sur un même lieu 3,8 min (3,4). Assauts de château, recomptés dans les journaux : 7,9 par partie dont 4,1 réussis, 51 % (2,7 et 1,2, 44 %).
- **Correction du relevé** (mesure seulement) : un assaut de château restait « en cours » seulement si une attaque était notée dans les 60 s ; une bataille plus longue le coupait en deux et le comptait raté (« réussis 14 % » dans le résumé de la série). Il reste maintenant en cours tant que sa bataille dure.
- **Ce qui bloque encore** (verdicts des bots sur un château après 15 min) : pas assez d'hommes 3 280, limite d'armées 2 838, trop loin 2 443. Les petits royaumes tiennent longtemps sur un château et 2 ou 3 lieux (40 à 50 hommes), souvent sous pacte (59 pactes conclus par partie).

### Le nombre compte (2026-12-15, bug signalé par Paul)

- **Diagnostic** (`npm run duels -w server`, duels construits à la main sans bots : plaine, route, colonnes en marche, colonne coupée, assaut d'un fort ; relevés `docs/mesures/combat-duels-avant.txt` et `-apres.txt`) : avec 8 hommes au front par camp, 50 contre 10 durait 16 à 21 s et coûtait 6 hommes aux 50 ; 20 contre 20 durait 54 à 70 s et finissait à 0 contre 0 ; dans une vraie partie, le camp trois fois plus nombreux perdait 0,88 à 1,12 fois les pertes de l'autre. Deux bugs : un renfort posté au contact d'une bataille de son camp n'y entrait jamais ; un tiers (ennemi des deux camps) se rangeait dans le camp de celui qu'il ne touchait pas. Pas de bouchon dans la règle (aucune place dans la bataille) ; à l'écran, les rangs attendaient en file. Pas de combat sans fin : les batailles longues (jusqu'à 4,5 min) étaient nourries par des renforts.
- **Règle** (`routes.combat`) : hommes au contact = min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`), soit 8 à égalité, 40 pour 50 contre 10 ; chacun tue `kill` (0,3) homme par seconde ; chaque mort tombe quand les pertes dues atteignent un seuil tiré au sort entre 0 et 1 (`randomLoss` : même rythme moyen, deux camps égaux ne s'annulent plus). Garnison d'un fort ou d'un château × `garrisonMult` jusqu'à son plafond, seul bonus défensif. Une armée postée au contact d'une bataille où se bat un camp allié le rejoint ; un tiers s'arrête et attend que la bataille finisse (comme devant un lieu). Phrase : « Le plus nombreux déborde : plus tu as d'hommes que l'ennemi, plus tu en engages à la fois. »
- **Duels après** : 50 contre 10 en 0,3 à 0,6 s, 1 à 2 pertes pour les 50 ; 20 contre 20 en 8 à 14 s, 1 à 3 survivants, chaque camp gagne selon le tirage ; 30 contre 15 en 1,5 à 2 s, 26 survivants ; fort : 20 attaquants contre 20 en garnison, le fort tient ; 30 contre 15, il tombe avec 22 survivants.
- **Rendu** (`crowd.regiment.melee`) : en bataille, les hommes au contact (même formule) sortent du rang et se placent en arc autour de l'ennemi, de face puis sur les côtés jusqu'à l'encercler ; les autres resserrent leurs rangs derrière ; le camp le moins nombreux se serre ; après la bataille, le ressort les ramène en régiment.
- **Bot des routes** : sa simulation d'assaut (`assault`) suit la même règle.
- Tests : `combat-duels.test.ts` (durées et pertes dans des plages, renfort posté, tiers qui attend), `routes-combat.test.ts`.
- **Série** archipel et fleuve 1-8 (`docs/mesures/sim/2026-12-15-c04cc96`, contre `a62a788`) : 7 victoires sur 16 (0), dont 4 entre 25 et 35 min (médiane 26,9 min) ; en vie à 10 / 20 / 30 / 45 min 10,5 / 5 / 4 / 2 (14 / 13 / 12 / 10) ; première élimination à 7,4 min en médiane, de 6,3 à 8,8 (16,0) ; 11,6 royaumes tombés par partie (4,1) ; assauts de château 13,8 par partie dont 11,6 réussis (7,9 et 4,1) ; plus grosse armée 102 hommes (150) ; désertion 483 hommes par partie (1 039) ; part des morts par les flèches 3 % (11 %) ; plus long combat sur un même lieu 4,9 min en médiane (3,8), parties sans combat de plus de 5 min 8 sur 16 (13). Batailles d'une partie (graine 1, 30 min) : durée médiane 2 à 3 s (27 à 29 s), 9 sur 10 en moins de 6 s (75 s) ; quand un camp a trois fois l'autre, le gros perd 0,2 fois ce que perd le petit (0,9 à 1,1).
- Captures : `docs/captures/combat-melee-contact.png`, `combat-melee-encerclement.png` (40 contre 20).

### Durée des combats et assaut au pied des murs (2026-12-15, demande de Paul)

- **Règle** (`routes.combat`) : mortalité `kill` 0,3 → 0,15 (Paul). Pour que 50 contre 10 dure 2 à 4 s avec 0,15, le débordement est adouci : `flank` 1 → 0,4 (8 au contact à égalité, 15 pour 50 contre 10, 11 pour 30 contre 15 ; avec `flank` 1, 50 contre 10 durait 0,9 à 1,2 s, avec 0,5, 1,8 à 2,4 s). Devant un fort ou un château (bataille contre une garnison), les murs empêchent d'encercler : pas de débordement, `siegeFront` (8) hommes au plus de chaque côté ; le surnombre attend au pied des murs et remplace les morts. Garnison × `garrisonMult` (1,3) jusqu'au plafond, seul bonus défensif. Phrase : « En rase campagne, le plus nombreux déborde ; devant des murs, on se bat à 8 contre 8 et les autres attendent leur tour. »
- **Duels** (`npm run duels -w server`, `docs/mesures/combat-duels-assaut.txt`, 6 graines) : 50 contre 10 en 2,2 à 3,1 s, 2 à 3 pertes ; 20 contre 20 en 16,6 à 29,2 s (≈ 23 s), 1 à 2 survivants, chaque camp peut gagner ; 30 contre 15 en 5,5 à 7,2 s, 22 à 23 survivants ; fort de 20 : 20 attaquants échouent (10 à 11 s), 40 et 80 le prennent en 15,7 s tous les deux avec 23 à 25 pertes (16 et 56 survivants) ; château plein (50) : 60 échouent (29 à 33 s), 100 le prennent en 40,7 s avec 71 à 77 pertes. Flèches : 6 à 7 % des morts devant un fort, 10 à 17 % devant un château (l'approche sous les flèches non comprise : l'attaquant part au pied du mur).
- **Bot des routes** : sa simulation d'assaut (`assault`) suit le front fixe.
- **Rendu** (`crowd.regiment.melee`) : devant un fort ou un château, le premier rang (hommes au contact) se range sur un arc de `siegeArc` radians au pied des murs (`siegeRing` u du centre), les autres attendent en file sur la route, en rangs serrés (`siegeSqueeze`). En rase campagne, l'encerclement ne change pas. Capture : `docs/captures/combat-assaut-file.png` (60 contre un fort de 20).
- Tests : `combat-duels.test.ts` (50 contre 10 en 2 à 4 s ; 20 contre 20 en 15 à 30 s, moyenne 18 à 27 ; fort de 20 contre 40 et 80 en 15 à 25 s, jamais plus de `siegeFront` au contact ; château plein : 60 échouent, 100 le prennent en 30 à 45 s, flèches 8 à 17 % des morts).
- **Série** archipel et fleuve 1-8 (`docs/mesures/sim/2026-12-15-9a276d3`, contre `c04cc96` puis `a62a788`) : victoires 1 sur 16 à 30,2 min (7 sur 16 ; 0) ; en vie à 10 / 20 / 30 / 45 min 13 / 8 / 6 / 4 (10,5 / 5 / 4 / 2 ; 14 / 13 / 12 / 10) ; première élimination 8,6 min en médiane, de 6,7 à 10,6 (7,4 ; 16,0) ; éliminations avant 10 min 1,2 par partie (3,5 ; 0) ; royaumes tombés 9,8 par partie (11,6 ; 4,1) ; assauts de château 11,6 dont 9,8 réussis (13,8 et 11,6 ; 7,9 et 1,1) ; morts par les flèches 6 % (3 % ; 11 %) ; plus grosse armée 128 (102 ; 150) ; désertion 676 (483 ; 1 039) ; parties sans combat de plus de 5 min sur un même lieu 10 sur 16 (8 ; 13). Batailles des parties de contrôle (graine 1, 30 min, archipel / fleuve) : armée contre armée 7 s en médiane, 15 s pour 90 % (2 s et 6 s avec `c04cc96`) ; contre une garnison 6 à 7 s, 15 à 17 s pour 90 %, 48 à 60 s au plus ; à 3 contre 1 en rase campagne, le gros perd 0,35 à 0,47 fois ce que perd le petit (0,2), devant une garnison 0,87 à 0,96 (0,29).
- **Coupe de colonne** (question de Paul, aucune règle ne change ; `docs/mesures/combat-coupes.txt`) : voir le rapport du même jour. En bref : la coupe ne dépend ni de la taille ni d'une cible ; il faut que la tête d'une armée qui marche touche le corps d'une colonne ennemie qui marche, à plus d'un rang de sa tête et de sa queue. Une petite troupe hors route coupe où elle touche ; une grosse armée ne coupe qu'à un carrefour, si elle y arrive pendant que le corps passe (fenêtre d'environ 2 s pour 40 hommes) ; deux colonnes face à face sur la même route se heurtent tête contre tête, jamais de coupe ; une armée qui rattrape une colonne par derrière touche son dernier rang, pas de coupe.

### Fusion, embuscade, pactes, portée, signes visuels (2026-12-15, demande de Paul)

- **Fusion** (`routes.merge`) : deux armées d'un même royaume fusionnent quand l'une rejoint l'autre (clic droit sur sa propre armée) ou quand elles sont postées au même carrefour ou village ; la plus grosse garde sa bannière et sa maison, l'autre maison retrouve sa place d'armée. Test : `fusion.test.ts`.
- **Embuscade** (`routes.ambush`, `routes.bot.ambush`) : G + clic droit sur un carrefour ; l'armée se poste au bord de la route, charge la colonne ennemie qui a passé le carrefour sur la moitié de sa longueur et la coupe là. Test : `embuscade.test.ts`.
- **Pactes des bots** (`botDiplo`) : mesurés avant le changement à 38,8 signés et 5,2 rompus par partie (série `b8a36d0`, Paul estimait 65). Un pacte actif au plus, jamais avec le leader ni avec un voisin direct plus faible, `napCooldown` (240 s) avant d'en refaire un avec le même royaume, durée `diplomacy.napSeconds` (300 s), rompu si le partenaire masse au moins `napBreakMen` (40) hommes devant le château. Après : 13,3 signés et 1,6 rompus par partie.
- **Portée des bots** (`routes.bot.reachGrow`) : × (1 + 0,1 par minute après 5 min), sans limite après 15 min.
- **Signes visuels** : pas plus court, rangs tassés et traces (ronds dans l'eau, empreintes) au gué et hors route (`ArmyView.slow`, `routes.look.army.trace`) ; village grisé, « fort plein », sans charrette quand son fort est plein (`BuildingView.idle`, `routes.look.idle`) ; désertion visible de tous, même hors de vue ; bannière du fort au faîte du donjon. Test : `signes.test.ts`.
- **Série** archipel et fleuve 1-8, même tableau :

  | | fusion seule `b8a36d0` | tout `cb017ac` | + garnison ×1,15 `cb017ac-garnison115` |
  |---|---|---|---|
  | survivant unique entre 25 et 35 min | 0 / 16 | 0 / 16 | 0 / 16 |
  | victoires (minutes) | 1 (37,0) | 2 (41,1 ; 42,3) | 3 (39,0 ; 40,0 ; 43,8) |
  | en vie à 10 / 20 / 30 / 45 min | 13 / 8 / 6 / 4 | 13 / 11 / 9 / 7 | 13 / 9 / 8 / 6 |
  | première élimination | 9,3 min | 8,5 min | 8,8 min |
  | assauts de château (réussis) | 12,0 (9,0) | 10,9 (7,3) | 13,9 (8,9) |
  | fusions ; plus grosse armée (médiane / plus haut) | 94,5 ; 122 / 237 | 96,9 ; 120 / 182 | 89,4 ; 106 / 144 |
  | armée qui prend un château (médiane, étendue) | 58 (18 à 172) | 63 (17 à 140) | 60 (15 à 151) |
  | embuscades posées, charges, coupes | — | 66,7 ; 12,1 ; 11,4 | 55,4 ; 9,4 ; 8,9 |
  | pactes signés, rompus | 38,8 ; 5,2 | 13,3 ; 1,6 | 11,2 ; 0,9 |

  La série `b8a36d0` n'avait ni l'embuscade des bots ni les règles de pactes. Garnison ×1,15 mesurée seulement, la règle reste ×1,3 (Paul décide).
- **Ce qui bloque encore** (journal d'archipel 1, le leader Isolde après 20 min) : ses ordres vont à la défense de ses forts (143 interceptions et rappels), aux forts ennemis bon marché (8 à 50 hommes) et aux villages neutres ; il ne vise un château que 4 fois. Ses décisions ne le désignent pas comme leader. Les forts changent de main sans cesse (22 % des prises entre royaumes comptent). Un royaume ne tombe qu'avec son château, et le leader n'en attaque presque pas ; à 45 min, 6 à 7 royaumes de quelques lieux restent en vie.

### Décapitation (2026-12-15, demande de Paul ; bots seulement, aucune règle ne change)

- **Château visé** (`routes.bot.decap`) : à chaque recherche de cible, le château ennemi à portée le moins cher — (hommes pour le prendre + hommes pour les forts qui barrent sa route) × (1 + minutes de marche) — est le château visé (un château derrière un royaume en paix est écarté). S'il peut réunir de quoi le prendre (`fieldSources`, fusion au rassemblement), ce château, ou le premier fort qui barre la route, passe avant toute autre cible ; un rassemblement contre un autre fort est abandonné.
- **Après `from` (15 min)**, un fort n'est attaqué que s'il est sur la route du château visé ou à moins de `guard` (700) u de route de son château.
- **Rang** : dans les `top` (3) premiers par lieux, posture offensive : pas d'interception pour défendre un fort, défense limitée au château et aux forts à moins de `guard` u de lui ; les armées engagées pour le plan ne sont pas rappelées.
- **Défense d'un fort** : contre au moins `minThreat` (12) hommes, si ce qui manque coûte au plus `defendRatio` (1) × (sa garnison + les hommes pour le reprendre), un ordre par fort toutes les `defendEvery` (15) s.
- **Fort pris** : gardé (défendu) s'il a au moins `keepFief` (3) villages ou est près du château ; sinon, ou s'il barrait la route du château visé, l'armée continue (prochain fort de la route, rassemblement, ou son lieu le plus proche du château visé) en n'y laissant que `leave` (5) hommes, et il n'est plus défendu. Un fort sans valeur perdu depuis moins de `retakeWait` (300) s n'est pas repris. Essai rapide (graines 1-2) : `keepFief` 2 → 3 victoires sur 4, 27 % des forts pris tiennent 5 min ; 3 → 4 victoires sur 4, 30 %.
- **Journal** : `motif` sur chaque levée et `ordre_armee` (château visé, fort sur la route, fort qui menace notre château, défense nécessaire, opportunité, débordement, retour, continue après une prise…), `statut` (leader, 2e, 3e) ; dans les décisions, `statut` et `chateau_vise` (besoin, forts sur la route, réunissables, faisable).
- **Résumé de série** : assauts de château du leader (le plus de lieux à cet instant) lancés après 20 min, forts pris qui tiennent 5 min, interceptions, rappels et renforts, forts gardés ou laissés.
- Test : `bot-decapitation.test.ts`.
- **Série** archipel et fleuve 1-8 (`docs/mesures/sim/2026-12-15-680581e`, contre `cb017ac`) :

  | | avant `cb017ac` | décapitation `680581e` |
  |---|---|---|
  | survivant unique entre 25 et 35 min | 0 / 16 | 9 / 16 (archipel 6, fleuve 3) |
  | victoires (médiane) | 2 / 16 (41,7) | 15 / 16 (33,4 ; de 28,6 à 41,4) |
  | en vie à 10 / 20 / 30 / 45 min | 13 / 11 / 9 / 7 | 12 / 5 / 2,5 / 1 |
  | aucun combat de plus de 5 min | 9 / 16 | 13 / 16 |
  | première élimination | 8,5 min | 7,9 min |
  | assauts de château (réussis) | 10,9 (67 %) | 16,9 (76 %) |
  | assauts de château du leader après 20 min | — | 3,8 |
  | prises entre royaumes, part nette | 234,2 ; 22 % | 107,3 ; 41 % |
  | forts pris, qui tiennent 5 min | — | 118,8 ; 31 % |
  | interceptions ; rappels et renforts | 143 (leader d'archipel 1) | 17,3 ; 90,7 |
  | forts pris gardés ; laissés | — | 90,1 ; 6,5 |

- **Ce que fait le leader dans les parties trop longues** (fleuve 1, 3, 5, 6 à 37-41 min ; archipel 7, 4 en vie à 45 min) : il vise bien les châteaux (la moitié de ses ordres après 20 min : « château visé » ; le reste surtout des villages « opportunité »), mais (1) il hésite entre deux châteaux : le château visé est recalculé à chaque recherche et bascule quand une garnison bouge (fleuve 1, Sigurd : Ingrid ↔ Odile toutes les 30 à 60 s de 24 à 38 min, le rassemblement changeant de cible à chaque fois) ; (2) il lance au besoin estimé (~100 hommes) alors qu'il pourrait en réunir 430 à 690 ; (3) il arrive en vagues : sur 169 assauts de château après 20 min, 57 engagent moins d'hommes que la garnison (7 à 16 contre 50), et le défenseur renforce son château au-dessus du plafond (102, 136, 171 hommes), si bien que des assauts de 115 à 349 hommes échouent. Archipel 7, Daria : 8 assauts sur Godric de 74, 59, 54, 13, 16, 14, 12 puis 123 hommes avant de le prendre.

### Plus de gués ni de ponts brûlés (2026-12-15, décision de Paul)

Chaque passage à gué du réseau devient un pont sur toute la largeur de l'eau (`routes.fordsAsBridges`) : le tracé et les liaisons ne changent pas, seule la vitesse (route au lieu de gué × 0,45) et le dessin (tablier au lieu de pierres ; l'eau des gués est dessinée comme de l'eau). Les ponts ne brûlent plus (`routes.bridges.enabled: false`) : ordre refusé, bot et client ne le proposent plus. Connexité vérifiée (archipel 1 à 5, fleuve, continent, montagnes, graine 1) : mêmes composantes qu'avant ; les ponts en mer vont jusqu'à 340 u et sont droits. Reste à décider : les petites troupes hors route traversent encore l'eau sur les anciennes cases de gué.

### Bataille à plusieurs fronts (2026-12-15, retour de partie de Paul, A1)

**Diagnostic du bouchon.** Trois armées par trois routes contre une armée postée sur un carrefour ou un village : chacune « arrive » à environ 45 u du lieu visé (rayon du lieu + rayon de l'armée), le prend ou le pille et s'y poste. Une armée postée ne charge jamais, l'ennemi posté au centre non plus : personne ne se bat, et deux de mes armées postées au même endroit fusionnent. Reproduit : 90 s sans combat. Deuxième cause : le front de contact était compté une fois par camp, donc l'encerclement ne rapportait rien (3 × 30 contre 60 : 36 s par trois routes comme par une seule).

**Règle.**
- Une armée qui arrive sur un lieu où une armée ennemie (ni pacte ni alliance) est postée l'attaque au lieu de se poster ; si cette armée se bat déjà contre un tiers, elle attend.
- Sur route, chaque attaquant venu par une direction écartée de plus de `fronts.sameAngle` (50°) ouvre son front ; venus du même côté, ils se cumulent.
- Le défenseur répartit ses hommes entre les fronts au prorata des attaquants ; sur chaque front, contact = même formule qu'avant (8 × rapport ^ 0,4, ou 8 contre 8 devant les murs).
- Dès `minFronts` (2) fronts, le défenseur est encerclé : ses coups × `encircled` (0,6). Valeur proposée ; vaut aussi devant un fort ou un château (`sieges: true`, à valider).
- Pas de fusion pendant une bataille (déjà le cas, vérifié).

**Malus mesuré** (A par trois routes contre A par une seule route, survivants de A) :

| Malus | 15×3 contre 35 | 30×3 contre 60 |
|---|---|---|
| × 1 | 23 contre 20 | 52 contre 50 (15 s contre 36 s) |
| × 0,8 | 27 contre 20 | 59 contre 50 |
| **× 0,6** | 32 contre 20 | 67 contre 50 |
| × 0,5 | 34 contre 20 | 70 contre 50 |

**Bots.** Contre une cible qui demande au moins `bot.pincer.minNeed` (30) hommes, le rassemblement se fait sur deux carrefours qui abordent la cible par des routes différentes (au plus `slack` × le meilleur temps, à `apart` u l'un de l'autre) ; les vagues vont au moins chargé, l'assaut part des deux.

**Rendu.** Chaque attaquant se range en arc de son côté, le défenseur se serre en cercle, une flèche discrète par front à la couleur de l'attaquant (`look.fronts`), poussière plus légère. Capture : `docs/captures/fronts-1.jpg`.

**Contrôle** (graine 1, 14 bots) : fleuve 354 batailles sur route dont 5 à plusieurs fronts (9,5 s en moyenne), 4 pinces, survivant unique à 29,4 min ; archipel 380 dont 9, 6 pinces, 4 en vie à 29,7 min.

### Ravitaillement (2026-12-15, retour de partie de Paul, A2)

- Ordre : choisir un fort ou le château, clic droit sur une de ses armées. La levée est un renfort (`Army.supply`) même si l'armée du fort est dehors ; elle ne prend pas de place (`armyOut` et la limite d'armées l'ignorent). Au moins `routes.supply.min` (3) hommes.
- Trajet recalculé vers l'armée toutes les `army.chaseRepath` s (comme une interception de sa propre armée) ; pointillé fin (`look.supplyWidth`, `supplyDashPx`, `supplyGapPx`), petite bannière (`look.supplyFlag`).
- Au contact du corps de l'armée, il fusionne avec elle, même si elle se bat (seule exception à « pas de fusion pendant une bataille ») ; l'armée garde sa bannière et sa maison.
- C'est une colonne comme une autre : interceptable, coupable (l'arrière reste un renfort).
- L'armée entre dans le lieu qu'elle visait (prise, renfort) : le renfort l'y suit. Elle meurt : il rentre à son fort ou château (ou reste posté si celui-ci est tombé).
- Bots (`routes.bot.supply`) : toutes les 8 s, une armée qui assiège un fort ou un château, ou se bat depuis 10 s, si son camp a au moins 0,7 × les hommes d'en face (défense comprise) ; le fort ou château le plus proche à moins de 35 s de marche envoie 60 % de son excédent au-dessus de 8 hommes (palier), au moins 6 ; un renfort en route par armée.
- Premier essai (bataille de 10 s, 70 s de marche, sans condition de rapport de force) : 15 % des renforts arrivaient. Après réglage et la règle « il suit dans le lieu pris » : environ 75 % utiles.
- Contrôle (graine 1, 14 bots) : fleuve 94 renforts (1 008 hommes) : 31 rejoints, 38 entrés dans le lieu pris, 15 rentrés ; survivant unique à 31,8 min. Archipel 87 : 21, 36, 19 ; à 37,8 min.

### Vitesses (2026-12-15, retour de partie de Paul, A3)

`routes.speedBySize` (multiplicateurs de `speed.base` = 58 u/s, inchangé) : [[1, 1,7], [2, 1,5], [5, 1,2], [10, 1], [20, 0,72], [40, 0,55], [80, 0,45]] → [[1, 1,3], [10, 1,15], [20, 1,08], [50, 1], [100, 0,95], [200, 0,9]].

| Hommes | Route avant → après | Gué (× 0,45) | Hors route (× 0,55) |
|---|---|---|---|
| 10 | 58 → 67 | 26 → 30 | 32 → 37 |
| 50 | 30 → 58 | 14 → 26 | (17 → 32, interdit au-dessus de 16 h.) |
| 100 | 26 → 55 | 12 → 25 | (14 → 30) |
| 200 | 26 → 52 | 12 → 23 | (14 → 29) |

Il n'y a plus de gué sur les routes (tous devenus des ponts) ; une petite troupe hors route qui passe une ancienne case de gué va à × 0,55 × 0,55 (10 hommes : 18 → 20 u/s). Les charrettes restent à 66 u/s.

Contrôle (graine 1, 14 bots) : fleuve, survivant unique à 26,5 min (31,8 avec A2 seul) ; archipel 29,3 (37,8) ; première élimination 6,8 et 6,7 min. Tests ajustés : le pont que brûle le bot (armée à 30 à 45 s de marche à sa vitesse) ; la décapitation (le château est pris avant 40 s, l'assertion ne regarde que les forts).

### Villages : fort plein et ralliement (2026-12-15, retour de partie de Paul, A4)

- **Fort plein** : le village garde la couleur de son royaume. À côté de lui, une charrette arrêtée sans cheval, vue de son maître seul (`BuildingView.waiting`, `look.waitCart`). Infobulle : « Son fort est plein : il ne produit plus, sa charrette attend ».
- **Fief** : chaque village a pour fief le fort ou le château le plus proche par la route, quel que soit son maître, neutre compris (`Building.fief`). Recalculé chaque seconde avec `seat`.
- **Ralliement** (`routes.villageJoin`) : un village neutre dont le fief est à un royaume se rallie à lui en `seconds` (25) s.
  - Le compte s'arrête tant qu'une armée d'un autre royaume y est postée (immobile, à son contact).
  - Il repart de zéro si le fief change de maître.
  - Une armée prend toujours le village aussitôt, comme avant.
  - Fort pris : ses villages redeviennent neutres, puis se rallient au preneur avec ce délai.
  - Événement `villageJoined`, `stats.rallied`.
- **Rendu** : la couleur du village passe du neutre à celle du royaume (`join.f`) ; un arc fin se remplit, en pointillé s'il est arrêté.
- **Bot des routes** : il ne vise plus un village neutre qui se rallie déjà à lui (verdict « se rallie déjà »).
- **Contrôle** (graine 1, 14 bots) :
  - lieux neutres : fleuve 14, 17, puis 0 à 15 min ; archipel 12, puis 0 dès 10 min ;
  - survivant unique : fleuve 25,1 min, archipel 19,1 min. Archipel passe sous la cible de 25 à 35 min ; la série A5 le dira.

### Série A5 (2026-12-16, après A1 à A4)

Archipel et fleuve 1-8, 14 bots, Normal (`docs/mesures/sim/2026-12-16-9cb0a30`, contre `2026-12-15-680581e`, la série d'après la décapitation).

| | avant (`680581e`) | après A1-A4 (`9cb0a30`) |
|---|---|---|
| survivant unique | 15 sur 16, médiane 33,4 min | 16 sur 16, médiane 22,8 min |
| dans la cible 25-35 min | 9 | 5 |
| survivants à 10 / 15 / 20 / 25 min | 12 / 9 / 5 / 3 | 8 / 4 / 2 / 1 |
| première élimination | 7,9 min | 7,0 min |
| plus long combat sur un même lieu | 4,2 min | 3,5 min |
| villages neutres à 5 / 10 / 15 / 20 min | 37 / 37,5 / 26 / 3 | 11 / 4,5 / 0 / 0 |
| assauts de château (réussis) | 16,9 (76 %) | 16,3 (80 %) |

- Victoires : archipel 17,7 à 30,2 min (médiane 22,8), fleuve 16,2 à 27,4 min (médiane 21,4). Plus aucune partie au-delà de 35 min, mais 11 sur 16 sous 25 min.
- Batailles à plusieurs fronts : 11,6 par partie sur 330 batailles sur route, 20 s en moyenne.
- Renforts : 117 par partie (1 282 hommes) ; 26 rejoignent leur armée, 52 entrent dans le lieu pris avec elle, 28 rentrent.
- Villages ralliés : 197 par partie ; plus aucun village neutre dès 15 min (cible « presque 0 en milieu de partie » atteinte).
- L'équilibre ne s'effondre pas (toujours un vainqueur, des combats courts, des assauts de château réussis à 80 %), mais les parties finissent trop tôt : le milieu de partie (10-20 min) élimine 6,3 royaumes par partie. Causes probables : le ralliement donne tous les villages en 10 min (le plus gros grossit sans se battre), les armées vont presque deux fois plus vite, les renforts suivent l'assaut.
- Pistes proposées, non codées (Paul décide) : ralliement plus lent (`villageJoin.seconds` 25 → 60) ; pénalité de taille plus forte au-dessus de 100 hommes (`speedBySize` 200 → 0,75) ; trêve des châteaux plus longue.

### A6 : siège sans malus, ralliement 60 s, trêve des châteaux 8 min (2026-12-16, décisions de Paul)

- **Siège à plusieurs fronts** : devant un fort ou un château, chaque attaquant venu par une autre route ouvre son front de siège (8 contre 8 au pied des murs), mais la garnison ne subit pas le malus d'encerclement : les murs protègent de tous les côtés (`routes.combat.fronts.siegeEncircled` 1). En rase campagne, × 0,6 reste.
  - Duel (`runSiegeFronts`) : 2 × 25 contre un fort de 25 par deux routes, pris en 9,9 s, 22 morts chez l'attaquant (13 avec le malus) ; par une seule route, 19,8 s et 32 morts.
- **Ralliement** des villages neutres : 25 → 60 s (`routes.villageJoin.seconds`).
- **Séries** (archipel et fleuve 1-8, 14 bots) :

| | A5 (`9cb0a30`) | ralliement 60 s (`5078911`) | + trêve châteaux 420 s | + trêve châteaux 480 s (gardé) |
|---|---|---|---|---|
| victoires | 16/16 | 16/16 | 15/16 | 16/16 |
| médiane | 22,8 min | 23,6 | 24,4 | **25,9** |
| dans 25-35 min | 5 | 5 | 6 | **8** |
| survivants à 10 / 15 / 20 min | 8 / 4 / 2 | 9 / 4,5 / 2 | 10 / 5 / 3 | 11,5 / 5,5 / 2 |
| première élimination | 7,0 min | 7,1 | 7,9 | 9,0 |
| villages neutres à 10 / 15 min | 4,5 / 0 | 9,5 / 3 | | |

- Vitesses inchangées (Paul). La trêve des châteaux passe à 480 s (`lieux.castleTruce`).

### Partie B : interface (2026-12-16, maquette validée par Paul : `docs/maquettes/interface-b.html`)

**B2, HUD** (client seulement, aucune règle ne change ; `client/src/ui/hudB.ts`, réglages `hud`). Écran vide par défaut ; les anciennes barres (haut, bas), le classement, « Mes réservoirs », « Mes liens », le panneau de sélection et le panneau « Envoi » sont cachés (code gardé). Panneaux de parchemin bordés de bois, coins arrondis, ombre douce, une police sans empattement :
- haut gauche : carte du royaume (blason : caméra sur le château ; nom, rang, hommes, forts, villages, recrues, pactes avec leur temps, clic : fiche) et mâts, un par fort ou château (bannière : armée à la maison avec la garnison ; mât vide et jeton : armée dehors ; clic : caméra sur l'armée et la choisir, sinon sur le lieu) ;
- haut droite : horloge, pause et vitesses, son (volume au survol), journal, menu ☰ (carte, graine, quitter) ; classement compact repliable, les `hud.rankTop` (3) premiers par lieux et moi, leader en or, clic : fiche ;
- haut centre : alertes — trêve, trêve des châteaux, marque du traître (permanentes tant qu'elles durent), puis menaces, erreurs, guerre, propositions (au plus `hud.feed.alertMax`, 3) ; une alerte cliquable centre la caméra ;
- bas centre, seulement avec une sélection : anneau 25/50/75/100 % cliquable (molette : ± 5), hommes qui partiront au centre, titre, consigne, grosses actions (Embuscade : le prochain clic droit sur un carrefour ; Rentrer ; Voir son armée ; Lâcher) ;
- bas gauche : fil des événements, `hud.feed.max` (4) lignes, la plus vieille plus pâle, effacées après `hud.feed.seconds` (8 s) ;
- bas droite : minicarte (marge `hud.minimapMargin`).
La dernière part choisie est gardée d'une partie à l'autre. La fiche d'un royaume s'ouvre à droite de la carte du royaume. Captures : `docs/captures/b2-vide.jpg`, `b2-choix.jpg` (1920 × 1080).

**B3, tout à la souris** (client seulement ; `client/src/ui/input.ts`, `radial.ts`, réglages `hud.radial`, `hud.edgePan`). Clic gauche : choisir ; glissé au clic gauche : cadre. Clic droit : envoyer (sur une de mes armées : la renforcer depuis un fort ou le château, ou la rejoindre avec une armée). Clic droit maintenu `hud.radial.holdMs` (300 ms) sans bouger, avec quelque chose de choisi : menu circulaire (Embuscade en haut, Aller ici à droite, Rentrer en bas, Annuler à gauche ; on glisse vers l'ordre et on lâche, au centre rien ne part ; « Rentrer » grisé sans armée choisie) ; bouger avant : la caméra suit, comme avant. Molette : zoom ; souris à moins de `hud.edgePan.px` (14 px) du bord de l'écran : la caméra défile ; ZQSD (WASD sur un clavier anglais) et flèches toujours. Au survol d'une cible avec une sélection : trajet prévu en pointillé et hommes qui partiront (infobulle, anneau du panneau). L'anneau du panneau contextuel règle la part (clic, molette) ; elle est gardée d'une partie à l'autre. Plusieurs cibles (Maj + clic droit, Entrée) restent au clavier. Test : `ui-radial.test.ts`. Captures : `docs/captures/b3-survol.jpg`, `b3-menu.jpg`.

**B4, zones de clic** (client seulement ; `GameClient.pick`, réglages `hud.hit`). Forts et châteaux se saisissent dans un cercle d'au moins `lieuPx` (34) px d'écran et 1,5 × leur dessin, armées dans une ellipse d'au moins `armyPx` (26) px et 1,5 × leur nuée, plus la tolérance de `lieux.pick` ; en pixels d'écran, ces zones gardent leur taille quand on dézoome, donc grandissent sur la carte. Les villages gardent leur zone (14 px et la pastille). Quand des zones se chevauchent, le plus proche du curseur gagne (avant, une armée passait toujours devant le lieu où elle se tenait). Captures (zones en tirets, calque de démonstration ajouté par le script) : `docs/captures/b4-zones-pres.jpg`, `b4-zones-loin.jpg`.

**B5, royaumes lisibles** (client seulement ; réglages `hud.names`). Noms de royaume sur la carte en blanc cerné d'encre, police sans empattement, « Royaume de X » (« d’X » devant une voyelle) et « Mon royaume » pour le mien, toujours placés dans leur zone et triés par puissance comme avant ; le nom du seigneur au-dessus de son château passe aussi en blanc cerné d'encre (il était à sa couleur, illisible sur certaines teintes). Survol d'un territoire (rien d'autre dessous) : infobulle avec blason, nom, nombre de forts, hommes connus (garnisons vues ou dernière valeur vue, armées en vue ; « ~ » chez les autres), relation et « clic : sa fiche » ; sa frontière est soulignée de blanc cerné d'encre (`hud.names.borderPx`). Le blason sur le château existait déjà (donjon). Captures : `docs/captures/b5-noms.jpg`, `b5-survol.jpg`.

**B6, trajets lisibles** (client seulement ; `drawPaths`, réglages `hud.paths`). Le trajet restant de chaque armée vue est un trait plein à la couleur de son seigneur (`widthPx` 5 px d'écran), cerné d'encre, avec des chevrons clairs qui avancent vers la cible (`chevronGap` 26 px, `chevronSpeed` 22 px/s) et un point au bout. Quand il finit sur un de mes lieux (la vue ne donne pas la cible des armées des autres, seulement leur trajet : le bout du trajet à moins de `threatReach` (40) u du lieu), il est plus épais (`threatPx` 7), cerné d'une encre plus large et plus sombre, et finit en pointe de flèche : plusieurs armées qui convergent sur lui se lisent en étoile ; le réticule et l'étiquette de menace restent. Un renfort (ravitaillement) garde son pointillé fin. Captures : `docs/captures/b6-menace.jpg` (rivaux forcés vers mon château par le script), `b6-menace-zoom.jpg`.

**B7, quantité au clic droit maintenu + molette** (retour de jeu de Paul du 2026-12-17 : personne ne clique sur l'anneau ; client seulement, aucune règle ne change ; `client/src/ui/input.ts`, `gauge.ts`, `gaugeStep.ts`, réglages `hud.gauge`, `hud.radial`, `hud.ring`). Gestes de la souris :

| Geste | Effet |
|---|---|
| Clic gauche / glissé au clic gauche | Choisir / cadre de sélection |
| Clic droit rapide sur une cible | Envoyer la dernière quantité utilisée (gardée d'une partie à l'autre) |
| Clic droit maintenu sur une cible + molette | Jauge au curseur (« 40 hommes · 80 % ») : la molette règle de `pctStep` (5) % en 5 %, d'un homme à la fois tant qu'il en part moins de `fineBelow` (20) ; relâcher envoie et la quantité devient la dernière utilisée ; relâcher à plus de `cancelPx` (40) px d'écran du point d'appui annule (la jauge passe en tirets, « Relâcher : annulé ») |
| Clic droit maintenu `hud.radial.holdMs` (300 ms) sans bouger ni tourner la molette, sur un carrefour (ni lieu ni armée dessus) | Menu circulaire (Embuscade, Aller ici, Rentrer, Annuler) ; ailleurs, rien ne s'ouvre et le lâcher envoie comme un clic rapide |
| Clic droit glissé | Caméra |
| Molette sans bouton | Zoom |
| Souris au bord de l'écran | La caméra défile |
| Survol d'une cible avec une sélection | Hommes qui partiraient, au-dessus à droite du curseur (lieu, armée, carrefour ; pas le terrain nu) ; l'infobulle détaillée reste en dessous |

Au clavier, toujours : Maj + clic droit (plusieurs cibles), Entrée, Échap, 1–4 et Maj + molette (part). Le panneau du bas n'a plus l'anneau à quatre parts : un indicateur rond (arc de la part, hommes au centre, « 50 % » dessous) ; un clic passe à la part suivante de `hud.ring.pcts` (25, 50, 75, 100), la molette au-dessus la règle. Les ponts ne brûlent plus (décision du 2026-12-15) : le menu circulaire ne s'ouvre donc pas sur un pont. Test : `ui-jauge.test.ts`. Captures : `docs/captures/b7-survol.jpg`, `b7-jauge.jpg`.
