# Châteaux (.io)

Stratégie médiévale temps réel, jusqu'à 50 joueurs (humains + bots) sur une grande carte libre (sans cases).
Posez votre château où vous voulez, développez-vous, protégez-le : s'il tombe, vous devenez le **vassal**
du vainqueur (une seconde chute vous élimine). Victoire par **domination** : un royaume (seigneur + vassaux) rassemble
60 % des joueurs en vie (`domination.share` ; `lateShare` en fin de partie, voir `config.ts`), ou il ne reste qu'un royaume. Filet de sécurité : au score à 30 min (royaume le plus puissant).

## Lancer le jeu

```bash
npm install
npm run dev        # serveur (ws://localhost:8787) + client (http://localhost:5173)
```

Ouvrir http://localhost:5173. Options d'URL :

| Option | Effet |
|---|---|
| `?seed=123` | rejoue la même carte et la même partie |
| `?bots=N` | nombre de bots (défaut 15, max 49) |
| `?spectate=1` | spectateur : aucun royaume, carte entière visible, clic sur un royaume de la liste pour centrer la carte, vitesses ×1 à ×8 (combinable avec `seed` et `bots`) |
| `?fps=1` | compteur d'images par seconde (et pire image) en bas à droite |
| `?debug=1` | affiche l'étiquette de personnalité des bots (masquée par défaut) |
| `?auto=seigneur` | un bot (personnalité au choix) joue à votre place — démonstration, captures |

La simulation tourne pour l'instant dans le navigateur (`LocalHost`) ; le serveur autoritaire arrive avec
le multijoueur réseau, sans changer le format des données du client.

### Règles en bref

- **Or** (seule ressource) : château, champs (après 45 s de pousse ; chaque champ coûte 25 % de plus), sites neutres
  conquis, pêcheries, tribut des vassaux, **commerce** (convois entre marchés).
  **Entretien** par soldat ; caisse vide = plus de production de soldats, et les soldats impayés **désertent** peu à
  peu (« ⚠ Désertion : caisse vide » en haut, à côté de l'or). Survolez l'or pour le détail.
- **Trêve** : pendant les 2 premières minutes, les châteaux sont inattaquables (compte à rebours en haut) ; camps et
  sites neutres restent attaquables. Chaque château démarre avec sa garde fixe et 30 hommes en réserve.
- **Levée locale** : châteaux et villages produisent des hommes qui remplissent d'abord leur **garde fixe** (château
  20 / 30 / 40 selon le niveau, village 10 ; elle défend, ne sort jamais), puis la **réserve du royaume** (hors carte,
  plafonnée par vos garnisons maximales, payée à l'entretien). Sélectionnez un château ou un village : **Lever une
  armée** (curseur) puis **clic droit** sur la destination. Les hommes sortent peu à peu sur place (3 s + 0,05 s par
  soldat), puis l'armée part. Capacité d'une levée : village 50, château 150 / 250 / 400. Plus aucun transfert
  automatique : une armée qui rentre dans un lieu y reste stationnée (elle compte pour sa défense) et repart en premier
  à la levée suivante. Défense d'un lieu = garde + armées stationnées.
- **Armées en campagne** : 6 au plus par joueur (mercenaires à part). Deux de vos armées qui se touchent
  **fusionnent** seules. Il faut **au moins 25 soldats** pour attaquer un bâtiment, piller un champ ou un convoi ; en
  dessous, une armée ne fait que repérer.
- **Territoire** (la zone de chaque royaume, calculée par la simulation) : on ne **construit** que dans sa zone et on
  y **voit tout**. La carte la dessine d'un contour net de la couleur du royaume (vassaux en nuance du seigneur) ;
  elle n'a pas d'autre effet sur les armées.
- **Fertilité** : sols riches le long des rivières et dans certaines plaines, pauvres ailleurs (×0,3 à ×2). Calque
  affiché avec l'outil Champ ou la touche `F` ; l'aperçu donne le rendement avant de poser.
- **Convois** (une seule règle pour le grain et le commerce) : les champs stockent leur grain ; **un seul convoi par
  groupe de champs** reliés au même dépôt (château ou village le plus proche) : quand le groupe a assez de grain, il
  part, ramasse tout le groupe, est payé en or à l'arrivée, puis revient à vide. Il suit le **réseau routier**, détour
  compris quand c'est plus rapide. Lents hors route, ×3 sur route. Visibles : une armée ennemie d'au moins 25 soldats
  au contact **vole la cargaison** (plus d'escorte). Un champ hors de sa zone ne produit plus.
- **Routes automatiques** : poser un champ, un village ou un marché trace seul une route vers votre dépôt ou votre
  réseau le plus proche (tracé et prix affichés pendant le placement, prix inclus). **Routes manuelles** : sélectionnez
  un de vos bâtiments → `T` → un autre de vos bâtiments (ou d'un allié). Visibles de tous ; convois et armées y vont
  vite. Une route très fréquentée devient **pavée** (grise, plus large, ×1,4 plus rapide). De marché à marché, c'est
  une route qui paie.
- **Ressources spéciales** (une pour trois joueurs, visibles dès le placement) : posez un **champ** dessus, dans votre
  zone. **Filon d'or** (près des montagnes) : gros revenu fixe, gros convois à protéger. **Pêcherie** (rive d'un
  lac) : revenu continu, sans charrette, ne brûle pas. **Pâturage** (plaine fertile) : +30 % de production de
  soldats pour votre château ou village le plus proche (affiché « 🐑 +30 % soldats » sous le bâtiment).
- **Pillage** : une armée ennemie qui touche un champ emporte son grain stocké et 8 % du trésor du propriétaire
  (20 à 250 or) ; le champ est détruit.
- **Feu** : désactivé pour l'instant (`fire.enabled: false` dans `config.ts`). Activé, un champ pillé prend feu et
  le feu gagne les champs voisins ; le code reste en place.
- **Armées** : plus elles sont grosses, plus elles sont lentes et visibles de loin.
- **Batailles** (environ 5 s) : des armées ennemies au contact s'accrochent et perdent des soldats en continu ; le
  résultat reste celui de la soustraction (40 contre 25 → 15). Compteurs, barre d'équilibre et poussière pendant la
  bataille, bilan au-dessus du lieu ensuite. Les **renforts** rejoignent leur camp et peuvent faire basculer la
  bataille ; un ordre de marche à une armée engagée est une **retraite** (−15 %). Les sièges affrontent la garnison de
  la même façon (pendant la bataille, la garnison ne lève plus de soldats).
- **Prise de château** : le vainqueur absorbe une grosse part de l'or, les soldats, villages et bâtiments du
  vaincu ; le château devient son village. Le vaincu repart d'un petit camp comme vassal : il paie un tribut et
  ne peut pas attaquer son seigneur. Bouton **Se rebeller** pour se libérer (le seigneur est prévenu) : impossible
  les 3 premières minutes, et seulement si votre armée dépasse 60 % de celle du seigneur ; un rebelle repris est
  éliminé. Les vassaux d'un seigneur vaincu passent au nouveau seigneur.
- **Défense** : château niveau 1 sans bonus, puis ×1,15 et ×1,3 ; montagne +30 %, derrière un mur allié +15 %, plafond ×1,6
  (détail dans l'infobulle). **Siège** : après 15 s, les engins entrent en action et l'assiégeant ignore peu à peu le
  bonus défensif — une **jauge** autour du bâtiment assiégé montre leur avancement.
- **Fin de partie** : pas d'accélération ; c'est l'entretien et la désertion qui bornent les armées.
  La barre du haut montre « Domination : n / N joueurs nécessaires » et votre rang de puissance. À 30 min, victoire au score.
- **Allégeance** : un seigneur libre peut proposer son allégeance à un autre (bouton ⚑ au survol de la liste des
  royaumes) ; s'il accepte (bandeau en haut à droite), le proposant et ses vassaux rejoignent son royaume.
  Les bots faibles menacés par un voisin bien plus fort le font d'eux-mêmes. Un seigneur est prévenu quand un vassal est attaqué.
- **Pactes** (bouton 🤝 dans le classement, bandeau pour accepter ; ✂ pour rompre) : entre seigneurs libres, 3 au plus
  par alliance. Pas d'attaque entre alliés, murs franchissables, vision partagée, routes commerciales sans accord préalable.
  Rompre ses pactes vaut l'étiquette « Traître », visible de tous, pendant 5 min. Les bots Diplomate et Marchand en
  proposent à leurs voisins ; Seigneur, Tortue et Avide acceptent.
- **Commerce** (façon voies ferrées) : sélectionnez un de vos **marchés** → « Tracer une route » (`T`) → cliquez sur un
  autre marché : le vôtre, celui d'un allié (immédiat) ou d'un autre joueur (il doit accepter ; le proposant paie).
  Même prix qu'une route simple (aperçu : longueur, coût, or par convoi). Un convoi part toutes les 12 s,
  alternativement de chaque bout ; chaque arrivée paie l'or de la route **aux deux propriétaires**. Route proche : sûre,
  peu rentable ; route lointaine : très rentable mais exposée. Routes et convois sont visibles de tous, et **toute
  armée va plus vite sur une route**. Un convoi de commerce se pille comme un convoi de grain (même règle). Le Marchand trace beaucoup de routes lointaines,
  le Pillard tend des embuscades sur les routes ennemies.
- **Couleurs** : palette très contrastée attribuée à la fin du placement pour maximiser l'écart entre voisins, plus
  un motif léger par royaume dans sa zone (rayures, points, hachures…).
- **Chute en cascade** : quand le château d'un seigneur tombe, tout son royaume passe au vainqueur.
- **Levée du ban** : les bots rassemblent leurs forces près de la cible et attaquent en bloc ; leurs vassaux se joignent
  à l'assaut. Toute grosse armée qui part attaquer est **annoncée** à tous.
- **Tours de guet** : grande vision, et une **alerte** quand une troupe ennemie passe en vue. Tir lent (1 soldat toutes
  les 2,5 s), moins loin qu'elles ne voient, et jamais sur les groupes de moins de 15 soldats. Prix fixe ;
  deux de vos tours sont à 225 u au moins l'une de l'autre (cercles affichés pendant la pose).
- **Mercenaires** (dès 10 min, très chers, 7 min entre deux achats) : choisissez une taille dans la barre du haut
  (« ⚔ Mercenaires 30 · 100 · 250 »), puis cliquez sur un château ou village ennemi. Elle apparaît au bord de carte le plus proche de la cible et marche
  dessus ; la cible est prévenue avec le délai d'arrivée. Pas de garnison, départ au bout de 3 min.
- **Murs** : bloquent les ennemis (qui doivent les abattre), laissent passer vos troupes et celles de vos alliés.
- **Lisibilité** (le macro visible, le micro caché) : le terrain de toute la carte est lisible (voile léger hors vision),
  les châteaux de tous les joueurs sont toujours visibles (couleur, niveau ; garnison inconnue hors vue), les autres
  bâtiments restent affichés une fois découverts. Hors vision, une armée proche du champ de vision (rayon élargi) est
  vue avec un effectif arrondi (~20, ~50, ~100…) ; les grandes armées en marche sont signalées à tous par une flèche.
  **Carte politique** : territoire de chaque royaume (château, villages, tours ; vassaux en nuance du seigneur), nom
  du royaume au centre, en grand pour les puissants ; minimap aux couleurs des royaumes. **Classement** des royaumes
  (puissance estimée = soldats + revenu + vassaux) en haut à gauche, panneau **Mon royaume** en bas à droite, fiche
  au survol d'un château ou d'une zone (seigneur, vassaux, alliés, puissance, niveau, Traître),
  `Tab` maintenu : lignes de vassalité et d'alliance. Côté serveur, la vue envoyée ne contient que ce que le joueur a le
  droit de voir (effectifs arrondis pour les armées lointaines, pas de garnison des châteaux hors de vue).
- **Neutres**, deux sortes : **camps** (prime en or à la prise, puis détruits ; deux petits autour de chaque château
  pour agir dès la première minute) et **sites** (revenu continu tant qu'on les tient ; deux sites riches au centre,
  très défendus).
- **Bots** : huit personnalités — Seigneur (villages, grandes campagnes), Tortue (murs, tours, sort tard mais fort),
  Pillard (petits raids rapides, embuscades sur les convois), Rusher (attaque tôt le voisin), Avide (beaucoup de champs),
  Opportuniste (frappe les affaiblis), Diplomate (pactes), Marchand (pactes, nombreuses routes lointaines, routes les plus longues). Tous
  cherchent les sols fertiles et les ressources spéciales, évitent d'entasser leurs champs et tracent des routes vers leurs champs éloignés. Ils jouent avec la même vue filtrée et les mêmes commandes qu'un humain.

### Commandes

| Action | Contrôle |
|---|---|
| Placer son château (20 premières secondes, carte entière visible) | clic gauche (re-cliquer pour le déplacer) |
| Déplacer la caméra / zoomer | glisser (clic gauche), `ZQSD`/`WASD`/flèches, molette, clic sur la minimap |
| Construire | `1`–`5` ou barre du bas, puis clic. Mur : clic début puis clic fin. Maj : enchaîner |
| Sélectionner | clic gauche sur une garnison (château, village), une armée ou un bâtiment |
| Lever une armée | château ou village sélectionné → curseur / 25 / 50 / 100 % du levable → **clic droit** sur la destination |
| Ordres d'armée | clic droit : déplacer, attaquer (bâtiment ennemi), rejoindre une de vos armées (fusion au contact), rentrer (votre château ou village) ; `X` diviser, `R` rappeler, `H` stop  |
| Mercenaires | barre du haut « ⚔ Mercenaires » → une taille, puis clic sur un château ou village ennemi |
| Allégeance / pacte | survol d'un seigneur dans la liste des royaumes → ⚑ / 🤝 (✂ rompre) ; accepter : bandeau en haut à droite |
| Route commerciale / simple | sélectionner un de vos bâtiments → `T` ou « Tracer une route » → clic sur un autre marché (commerciale) ou bâtiment (simple) |
| Calque de fertilité | `F` (aussi affiché avec l'outil Champ) |
| Recentrer sur le château | `Espace` |
| Afficher toutes les étiquettes et les lignes diplomatiques (vassalité, alliances) | `Tab` maintenu |
| Vitesse de la partie locale | boutons ×1 / ×2 / ×4 |
| Annuler | `Échap` ou clic droit |

## Tests

```bash
npm test           # combat, pathfinding, collisions, murs, visibilité, déterminisme, économie (prix croissant,
                   # entretien, pillage), absorption, vassalité, rébellion, vitesse/taille, neutres
npm run typecheck
npm run sim -- bots=49 seed=1 minutes=60   # partie sans affichage entre bots, avec résumé
npm run sim -- bots=49 log=logs/partie.jsonl cmds=1 every=30   # + journal complet pour analyse
npm run diag -- seed=1 out=logs/diag/v3/1.json   # diagnostic chiffré d'une partie (JSON)
npm run diag:report -- logs/diag/apres logs/diag/v3            # rapport par tranche de 2 min, comparaison avant/après
```

Le diagnostic (`server/src/diag.ts`) suit chaque attaque de château (issue : réussie, battue au siège,
interceptée, détruite en route, rappelée…), les chutes, vassalisations, rébellions, éliminations, la taille
des armées, la défense effective des châteaux par niveau, les revenus, les temps de trajet, les royaumes restants, allégeances, cascades, mercenaires, incendies, le type de victoire et,
pour chaque personnalité de bot, les raisons qui bloquent ses attaques. Pour 20 parties en parallèle :
`for s in $(seq 1 20); do npm run diag -- seed=$s out=logs/diag/x/$s.json & done`.

Le journal (`log=…`, dossier `logs/` ignoré par git) est au format JSON Lines, une ligne par entrée, champs
communs `t` (tick), `min` (minute de jeu), `type` :
`start` (graine, joueurs et personnalités, config complète) · `castle` (emplacement de chaque château) ·
`snap` (toutes les `every` secondes, par joueur : or, revenu détaillé, entretien, garnisons, armées, bâtiments,
niveau du château, seigneur, soldats produits/tués, châteaux pris) · `event` (combats, prises, pillages, neutres,
rébellions, éliminations…) · `cmd` et `refused` (avec `cmds=1` : chaque ordre des bots et ceux refusés) · `end` (bilan).

## Modifier l'équilibrage

Tous les chiffres sont dans **`shared/src/config.ts`** : taille du monde, génération du terrain,
vitesses par terrain, coûts/PV/vision des bâtiments, territoire (`territory`), fertilité, charrettes, routes, ressources, batailles, production, bonus défensifs,
combat, tours, murs, sites neutres, conquête/vassalité, vitesse selon l'effectif, bots (temps de réaction,
qualité des décisions, profil de chaque personnalité). Les noms et descriptions sont dans `shared/src/defs.ts`.

## Architecture

```
shared/src/world/   terrain.ts (génération par bruit, rivières, gués) · nav.ts (A* + lissage)
shared/src/sim/     logique pure et déterministe, sans réseau ni rendu
  state.ts  build.ts (règles de construction)  buildings.ts  armies.ts  combat.ts  siege.ts
  economy.ts  visibility.ts (brouillard, index spatial)  view.ts (vue filtrée par joueur)
  commands.ts  lifecycle.ts (placement, élimination, victoire)  match.ts
  endgame.ts (engins de siège, trêve, score)
  diplomacy.ts (allégeance, alerte des vassaux, domination)  pacts.ts (pactes)  trade.ts (routes, convois de commerce)  mercs.ts (mercenaires)  fire.ts (feu des champs pillés, désactivable)
shared/src/bots/    strategic.ts (bot à personnalité, mémoire de ce qu'il a vu) · setup.ts · runner.ts
                    les bots ne reçoivent que leur vue filtrée et envoient des commandes normales
server/             serveur ws (à venir : simulation autoritaire, filtrage réseau, diffs) · sim.ts (partie sans affichage) · diag.ts / diagReport.ts (diagnostic)
client/src/         Vite + PixiJS : terrain en shader (parchemin, eau animée, arbres, relief), caméra, brouillard,
                    animation des armées (purement visuelle), minimap, interface
```

La grille interne (cellules de 20 unités) ne sert qu'au terrain et au pathfinding : elle n'est jamais
affichée, les positions et déplacements sont continus et les trajets sont lissés.
