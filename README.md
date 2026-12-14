# Châteaux (.io)

Stratégie médiévale temps réel, de 4 à 30 joueurs au menu (jusqu'à 50 par l'URL `?bots=`), bots compris, sur une
grande carte libre (sans cases).
La boucle : **prends des villages, ta réserve grandit ; plus ta réserve est grande, plus tu peux attaquer de
châteaux ; détruis tous les châteaux d'un royaume pour l'éliminer.** Victoire s'il ne reste qu'un camp (un royaume,
ou une alliance de pacte), ou par **domination** : dès 12 min, un camp qui pèse 50 % de la puissance de tous les
royaumes en vie gagne (`domination.powerShare`, `domination.powerFrom`). Filet de sécurité : au score à 22 min
(`score.at`, camp le plus puissant).

## Lancer le jeu

```bash
npm install
npm run dev        # serveur (ws://localhost:8787) + client (http://localhost:5173)
```

Mesurer l'équilibrage (parties entre bots sans affichage, en parallèle) : `npm run sim`, voir
[`server/README.md`](server/README.md).

Ouvrir http://localhost:5173 : un **menu d'accueil** (une seule page) précède la partie.

| Réglage | Effet |
|---|---|
| Nom | votre nom en partie (prérempli « Seigneur ») |
| Joueurs | 4 à 30, bots compris (défaut 14) |
| Taille | curseur continu, de Petite à Très grande (`mapSize`) ; « Équilibrer » ajuste la taille au nombre de joueurs (2 × marge + √joueurs × 900 u : 3800 u à 14 joueurs, 4400 u à 20 ; un peu plus sur l'archipel), pour laisser de la place aux villes libres. Petite < 2400 u ≤ Moyenne < 4200 u ≤ Grande < 5600 u ≤ Très grande. En dessous d'un minimum, les châteaux ne tiennent plus |
| Bots | Facile / Normal / Difficile (`bots.difficulty` : qualité des décisions, seuil et heure des attaques ; `bots.human` : réaction, attention, rythme, engagement, imprécision). Facile au premier lancement, puis le dernier choix |
| Carte | Aléatoire, Continent, Archipel, Grand fleuve, Montagnes, Plaines (`maps`) |
| Aperçu | en direct : la carte générée et l'emplacement de départ de chaque château (le vôtre cerclé de blanc), avec la densité : distance moyenne entre voisins, « Serré / Équilibré / Espacé », et les **villes libres** (losanges de couleur par sorte, nombre par sorte sous la densité). La partie part exactement de cette carte, de ces emplacements (`startSpots`) et de ces villes (`townSites`) ; pendant les 30 s de placement, vous pouvez encore déplacer votre château dans un rayon de 400 u autour de votre emplacement (cercle bleu, `placement`) |
| Graine | vide = aléatoire ; « Nouvelle carte » en tire une autre ; la graine de la dernière partie est rappelée pour la rejouer |
| Mode | Jouer / Regarder (spectateur) |
| Plus d'options | vitesse de départ, compteur d'images/s, bandeau « Premiers pas » |

Les choix sont mémorisés (localStorage). Sur l'écran de fin : **Rejouer** (mêmes réglages, même carte) et **Menu**.

Types de carte :
- **Continent** : une grande terre, quelques lacs et rivières.
- **Archipel** : la mer gagne les bords, plusieurs îles reliées par des gués et des passages étroits.
- **Grand fleuve** : un fleuve majeur coupe la carte, peu de gués, rives très fertiles.
- **Montagnes** : beaucoup de reliefs et de cols, chemins obligés.
- **Plaines** : peu d'obstacles, guerre ouverte.
- **Aléatoire** : un des cinq, tiré d'après la graine (même graine → même type).

Quelle que soit la carte, la génération garantit que chaque château est relié à tous les autres (gués et cols
ajoutés au besoin, îlots trop petits interdits à la construction) : `shared/test/maps.test.ts`.

Options d'URL (elles passent le menu et lancent directement la partie) :

| Option | Effet |
|---|---|
| `?seed=123` | rejoue la même carte et la même partie |
| `?bots=N` | nombre de bots (défaut : réglage du menu, 13 bots = 14 joueurs ; max 49) |
| `?map=archipel` | type de carte : `continent`, `archipel`, `fleuve`, `montagnes`, `plaines`, `random` |
| `?size=3500` | taille de la carte en u (défaut : équilibrée pour le nombre de joueurs) |
| `?difficulty=hard` | difficulté des bots : `easy`, `normal`, `hard` (ou `facile`, `normal`, `difficile` ; défaut Normal) |
| `?spectate=1` | spectateur : aucun royaume, carte entière visible, clic sur un royaume de la liste pour centrer la carte, vitesses ×1 à ×8 (combinable avec `seed` et `bots`) |
| `?fps=1` | compteur d'images par seconde (et pire image) en bas à droite |
| `?debug=1` | affiche l'étiquette de personnalité des bots (masquée par défaut) |
| `?auto=seigneur` | un bot (personnalité au choix) joue à votre place — démonstration, captures |

La simulation tourne pour l'instant dans le navigateur (`LocalHost`) ; le serveur autoritaire arrive avec
le multijoueur réseau, sans changer le format des données du client.

### Les 10 règles

Principe : une règle n'existe que si on la comprend en la voyant à l'écran. Tous les chiffres sont dans
`shared/src/config.ts` (sections `reserve`, `villages`, `castles`, `siege`, `loot`, `castleDefense`,
`roads`, `water`, `tower`, `trade`).

1. **Réserve unique.** Chaque royaume a une seule réserve de soldats, hors carte, affichée en grand en haut
   (« Réserve 42 / 251 · +1,6/s »). Chaque château en produit une petite base, même sans village (0,6 / 0,85 / 1,1
   soldat/s selon son niveau, plafond 100 / 140 / 180). Pas de garnison : les lieux des joueurs ne gardent personne.
2. **Villages.** Chaque village ajoute de la production (+0,4/s) et relève le plafond (+60), avec des rendements
   décroissants (chaque village vaut 85 % du précédent : `villages.decay`). Les villages n'ont pas de garnison et se
   défendent mal. Au-dessus du plafond, le surplus est gardé mais la production s'arrête (« plafond atteint »).
   **Chaque soldat coûte de l'or** : 2 or au recrutement (à son entrée dans la réserve ; sans or, la réserve ne se
   remplit plus) et 0,01 or/s d'entretien, réserve et armées comprises ; trésor vide, 2 % de la réserve déserte chaque
   seconde (`economy.recruitCost`, `economy.upkeep`, `economy.desertPerSecond`). **Distance** : un village produit à plein à moins de 500 u du château le plus proche de son maître,
   puis de moins en moins jusqu'à 1500 u (10 % au plus loin, `villages.distance`) ; la production réelle s'affiche au
   survol. Le plafond ne dépend pas de la distance.
3. **Envoyer une armée.** Clic sur un de vos châteaux, puis **clic droit** sur la cible : une armée de **X % de la
   réserve** part. X est un seul réglage global : curseur « Envoi » en haut, touches `1`–`9` (10–90 %), `0` (100 %),
   ou `Maj` + molette. Les armées partent seulement des châteaux, sans minimum. Les hommes sortent en file du château
   (effet visuel seulement). **Une armée en campagne par château** achevé, 4 au plus (`army.perCastle`,
   `army.maxCampaign` ; « Armées : n/m »). Clic droit sur **une de vos armées** : le renfort la rejoint et ne compte pas
   dans la limite. Un soldat en campagne coûte 4 fois plus d'entretien qu'en réserve (`economy.armyUpkeepMult`) ;
   le coût s'affiche à l'envoi (« Entretien : 0,8 or/s »).
4. **Châteaux supplémentaires.** On peut bâtir d'autres châteaux (`K` ou barre du bas), dans sa zone et à 500 u au
   moins de ses autres châteaux. Prix 450 or, puis ×1,8 à chaque château (`castles.growth`, chantiers compris) ; le prix du prochain
   est affiché sur le bouton et dans « Mon royaume ». Un château acheté est d'abord un **chantier** de 60 s
   (`castles.buildSeconds`) : visible, échafaudage et compte à rebours, il ne produit rien, ne tire pas, n'envoie pas
   d'armée et tombe en 15 s de siège (il est alors détruit).
5. **Prise d'un village.** Un village (ou une ville libre) pris produit **tout de suite** pour son nouveau maître. Pas de
   période de protection : ce qui freine les reprises en boucle, c'est le siège proportionnel (une petite troupe met
   longtemps) et la production qui baisse loin du château (un village pris loin de chez soi rapporte peu).
6. **Siège et pillage.** Prendre un lieu demande de rester dessus : village 20 s (avec 100 hommes ou plus), château 40 s (80 hommes ou
   plus), autres 15 s. Le siège est **proportionnel à l'effectif** : vitesse = min(1, n / effectif plein)^0,78, donc
   ~2 min pour un village avec 10 hommes (`siege.fullArmy`, `siege.sizeExponent`). La barre affiche le temps restant
   estimé. Une
   barre circulaire et un pourcentage sont visibles des deux camps. Tant qu'une armée
   ennemie reste dessus, la progression **ne fait que monter**, même si l'armée est attaquée. Si plus aucune armée
   n'assiège (partie ou morte), elle **redescend lentement** (2 %/s, `siege.decayPerSecond`) et reprend où elle en
   était si une armée revient. Une ville libre garde sa garnison, à battre d'abord. Les **champs** ne sont jamais détruits :
   une armée ennemie posée dessus les **pille** (grain volé, plus de production, croix rouge) tant qu'elle y reste.
   Alertes cliquables qui centrent la caméra : « Ton village est assiégé », « Tes champs sont pillés ». Les alertes
   proches dans le temps (8 s) sont regroupées (« Ton château et 2 villages sont assiégés par… ») ; un siège mené par
   moins de 15 soldats donne une alerte discrète (`siege.smallAlert`, `siege.alertGroupSeconds`).
7. **Défense du château.** Un château tire seul sur les armées ennemies à portée (230 u) : 1,5 homme/s, quel que soit
   son niveau. Portée affichée au survol ou à la sélection, tirs visibles. Un siège complet de 40 s coûte donc
   **60 hommes** à l'assiégeant (prévoir 60 + 80 pour rester à pleine vitesse jusqu'au bout), plus ce que le défenseur enverra : un château est prenable.
   **Château assiégé = bloqué** (`siege.blocksSending`) : tant qu'au moins une armée ennemie l'assiège, aucune armée
   n'en sort (renforts compris). On le défend avec les armées déjà dehors ou depuis un autre château ; une armée qui
   rentre dans un château assiégé doit d'abord battre l'assiégeant. La réserve continue de se remplir et le château
   tire toujours. Signe sur la carte : cadenas devant le pourcentage de siège et quatre verrous d'encre sur l'anneau.
8. **Routes émergentes.** Personne ne construit de route : le passage des convois, armées et caravanes trace des
   chemins (terre battue, plus sombre que le sable des rives) là où on passe souvent. Une route sert à tout le monde, ennemis compris (×1,4). Les caravanes entre
   royaumes tracent des routes entre royaumes. Une route délaissée pâlit puis disparaît.
9. **Eau.** Les armées ne traversent pas l'eau. La génération de la carte place des **gués** aux passages étroits
   pour relier toutes les terres (sur la carte : eau claire peu profonde semée de pierres, bordée d'un trait d'encre,
   exactement sur les cases de gué de la règle, en mer comme sur les rivières) ; armées, convois et bots passent par là. Aucun château ne démarre
   sur une île sans gué.
10. **Prise de château et élimination.** Un château pris **passe au vainqueur avec tout ce qui en dépend** : les
    bâtiments du perdant posés sur sa **sous-zone** (villages, champs, marchés, tours ; pas les autres châteaux).
    Chaque village, tour ou chantier est rattaché au château de son maître dont l'influence est la plus forte chez
    lui ; la sous-zone d'un château, ce sont les cases gagnées par lui ou par un bâtiment rattaché (pointillé fin
    sur la carte, et éclairée au survol du château). Un bâtiment posé sur la zone d'un autre royaume suit le château le
    plus influent chez lui, comme un village. Un village pris emporte les bâtiments posés sur ses cases. Butin : le
    poids de ce château dans le royaume perdant × `conquest.lootMult` (1), pris sur son trésor. Le poids reprend la
    puissance du classement : soldats (au prorata de la production de soldats de la zone, château et villages),
    revenu en or de la zone, niveaux du château. Prendre 1 château sur 4 rapporte donc environ 35 à 40 % du trésor. Le perdant ne peut pas bâtir de château à
    moins de 800 u du château perdu pendant 3 min (`castles.rebuildBan`, disque rouge quand on place un château).
    Un joueur n'est éliminé qu'à la chute de son dernier château (achevé) : le vainqueur prend tout.

### Le reste, en bref

- **Or** : château, champs (0,5 or/s × fertilité, après 45 s de pousse ; chaque champ coûte 25 % de plus), villes
  libres prises, pêcheries, commerce. Dépenses : soldats (recrutement, entretien), bâtiments. **Trésor plafonné** : 1000 or
  par château (1600 au niveau 2, 2400 au niveau 3 : `economy.treasuryPerCastle`) ; l'or gagné au-delà est perdu
  (« plein » en rouge en haut, total perdu dans « Mon royaume »). Survolez l'or pour le détail.
- **Butin** : prendre ou détruire un bâtiment ennemi transfère une part de l'or de son propriétaire à l'attaquant
  (village 10 %, autres 5 % : `loot.share` ; château : voir la règle 10) ; gagner une bataille rapporte 0,5 or par soldat ennemi tué
  (`loot.perKill`). Texte flottant « +N or » à l'endroit du gain.
- **Trêve** : pendant les 2 premières minutes, les châteaux sont inattaquables ; les villes libres non.
- **Fusion** : deux de vos armées qui vont au même endroit fusionnent (petit éclat blanc). Une armée qui rentre
  dans votre château retourne dans la réserve.
- **Convois de grain** : les champs stockent leur grain ; un convoi (petite caisse de bois, blé doré) l'emporte au
  château ou village le plus proche, payé en or à l'arrivée. Une armée ennemie, même petite, au contact le vole.
- **Consolidation** : une zone fraîchement conquise rend 50 % pendant 3 min (`conquest.consolidation`) : sablier ⏳
  sur la carte.
- **Diplomatie** : cliquez la zone, un château ou le nom d'un royaume : son panneau propose pacte (proposer, retirer,
  rompre — étiquette « Traître »), échange commercial et **droit de passage** (ouvrir ou fermer vos terres et vos
  routes ; ouvert aux alliés par défaut, fermé aux autres). Sans droit de passage, une armée peut entrer, mais c'est un
  acte hostile annoncé au propriétaire et elle n'y profite pas des routes. Les propositions reçues s'affichent en bas
  avec Accepter / Refuser. Les bots proposent et répondent selon leur tempérament.
- **Commerce mûrissant** : l'or d'une caravane grandit avec la distance et la taille des deux économies
  (`trade.refIncome`, `econMin`, `econMax`), et la maturité du lien passe de ×1 à ×3 en 8 min sans interruption
  (jauge dans le panneau du royaume ; lignes dorées sur la carte pour le royaume sélectionné). Elle retombe à zéro si une
  caravane est pillée, si un pacte est rompu ou en cas de guerre (siège ou bataille entre les deux).
- **Commerce choisi** : chaque joueur ouvre ou ferme le commerce avec chaque royaume (bouton ⚖ dans la liste des
  royaumes, ou « Proposer un échange » dans son panneau ; fermé par défaut). Les marchés commercent avec leurs 2 voisins les plus proches (1600 u au plus) dont le
  maître a ouvert le commerce **des deux côtés** (toujours ouvert avec soi-même). Les bots l'ouvrent avec leurs alliés
  et leurs voisins paisibles, et le ferment en guerre. Une **caravane** (grand chariot bâché blanc, losange doré) part toutes les 12 s ; chaque
  arrivée paie les deux bouts. Une armée ennemie au contact la pille.
- **Territoire** : on ne construit que dans sa zone et on y voit tout. L'influence d'un bâtiment suit le terrain :
  elle s'étend par la plaine et la forêt, plus court par la montagne (×1,5), jamais par un sommet ni par l'eau sauf
  aux gués (`territory.terrainCost`). Une case dont le centre est sur l'eau n'est à personne. On ne bâtit donc pas de
  l'autre côté d'une rivière sans gué. Pendant qu'on place un bâtiment, les cases qu'il gagnerait s'éclairent.
  **Fertilité** : touche `F`.
- **Ressources spéciales** : filon d'or, pêcherie — un champ posé dessus.
- **Batailles** (environ 5 s) : des armées ennemies au contact s'accrochent ; résultat = soustraction. Un ordre de
  marche à une armée engagée est une retraite (−15 %). Effets de position, pris à l'entrée en bataille : en montagne
  on se bat mieux (×1,3), sur un gué moins bien (×0,75, `battle.fordMult`) ; ils se multiplient, plafond ×1,6. Ils
  s'affichent à côté du compteur de chaque camp (« ⛰ ×1,3 », « ≈ ×0,75 ») et dans l'estimation d'attaque.
- **Pactes** (🤝, 3 royaumes au plus) : pas d'attaque entre alliés, vision partagée ; rompre vaut l'étiquette
  « Traître » 5 min. La puissance d'une alliance s'additionne pour la **domination** : dès 12 min, un camp qui pèse 50 % de la puissance de tous gagne (`domination.powerShare`) ; sinon victoire au score à 22 min (`score.at`).
- **Tours de guet** : bâtiment d'information. Grande vision, alerte quand une troupe ennemie passe, et **ralentit les
  ennemis** à 220 u (−30 %, non cumulable entre tours). Presque aucune défense : 1 homme toutes les 6 s, jamais
  sous 15 hommes (une tour seule ne détruit jamais une armée de 20). Rayons de vision et de ralentissement au survol.
- **Villes libres** (`towns`) : le monde neutre sur lequel chacun s'étend avant de se battre. Quatre sortes :
  **bourg** (garnison 18–38, +0,4 or/s), **ville fertile** (55–100, +1,5 or/s, sur de bonnes terres), **ville de
  passage** (70–130, +1 or/s, à un gué ou un col, zone élargie à 400 u), **ville riche** (170–250, +3 or/s, rare).
  Deux bourgs à 300–500 u de chaque emplacement de départ ; les autres (2 par joueur, `towns.mix`) **entre** deux
  royaumes, à distance presque égale des deux : ce sont les points de conflit. Défense affichée arrondie (~30, ~200),
  exacte au survol avec une armée sélectionnée. Prise : elle devient un **village** du joueur (une ville riche devient
  un **château**), avec sa zone et son revenu ; petit butin (15 à 60 or). Une ville prise ne reprend jamais de
  garnison ; une ville non prise grossit de 4 %/min jusqu'à ×1,6 (`towns.growth`).
- **Limite de villages** : 5 villages par château achevé (`villages.perCastle`), villes prises et villages neutres pris
  compris ; au-delà, il faut un château de plus (la ville riche, qui devient un château, n'est pas limitée).
- **Lisibilité** : châteaux toujours visibles ; hors vision, effectifs arrondis (~20, ~50…) ; grandes marches
  signalées à tous ; classement des royaumes en haut à gauche, « Mon royaume » en bas à droite (réserve, armées n/m, 4 au plus,
  châteaux et prix du prochain) ; `Tab` : lignes d'alliance.
- **Bots** : huit personnalités (Seigneur, Tortue, Pillard, Rusher, Avide, Opportuniste, Diplomate, Marchand). Ils
  placent leur château vers les villes libres pendant le placement, s'étendent d'abord sur les villes libres proches
  (valeur, défense, distance ; les villes riches et de passage entre deux royaumes se disputent) avant la guerre,
  envoient des armées depuis leurs châteaux selon leur réserve, prennent des villages, bâtissent un deuxième château
  quand ils en ont les moyens et défendent sur alerte de siège, avec la même vue filtrée et les mêmes commandes
  qu'un humain.
- **Cohérence géographique** : un bot s'occupe d'abord de ses voisins directs (royaumes à moins de
  max(900, 1,6 × la distance du plus proche)). Score d'une cible : −3 × distance, +800 pour un voisin, −700 par
  royaume tiers dont il faudrait traverser les terres (moitié avec droit de passage, et 15 soldats de plus au
  besoin). Conquête lointaine seulement si aucun voisin n'est hostile, ou si la cible est très faible et vient de
  subir de lourdes pertes ; jamais si un voisin hostile pèse plus de la moitié de sa puissance (`bots.neighbor*`,
  `cross*`, `far*`, `exposedShare`).
- **Diplomatie des bots** (`bots.diplo`) : aucune proposition (pacte, échange, passage) avant 2 min de jeu, un
  décalage propre à chaque bot, puis au plus une toutes les 2 à 3 min, jamais deux en attente au même royaume. Un
  pacte n'est proposé qu'avec un intérêt réel : voisin (+1), ennemi commun ou voisin menaçant commun (+2), commerce
  (+1 ou +2). Ils répondent aux vôtres après un délai humain (perception + réaction), selon cet intérêt, le
  rapport de force et leur tempérament ; un refus porte une raison courte (« Je ne vous fais pas confiance »,
  « Vous êtes trop puissant », « Nous n'avons rien à y gagner », « Je ne m'allie avec personne »…).
- **Limites humaines des bots** (`bots.human`, par difficulté ; code : `shared/src/bots/human.ts`) :

  | | Facile | Normal | Difficile |
  |---|---|---|---|
  | Temps de réaction (s) | 6–12 | 3–8 | 1,5–4 |
  | Zones surveillées (« caméra ») | 1 | 2 | 2 |
  | Hors caméra, remarqué après (s) | 15–40 | 8–25 | 4–12 |
  | Au plus un ordre toutes les | 5 s | 3 s | 2 s |
  | Plan tenu au moins | 60 s | 40 s | 25 s |
  | Erreur sur les forces adverses | ±30 % | ±15 % | ±7 % |
  | Erreur sur le bon moment | ±35 % | ±20 % | ±10 % |

  Une armée ennemie, un bâtiment découvert ou un événement n'existent pour le bot qu'une fois remarqués (dans sa
  zone d'attention, ou plus tard ailleurs ; une alerte qui le concerne est vue plus vite) puis le temps de réaction
  écoulé. Ses ordres passent un par un, les plus urgents d'abord. Une armée en marche garde son ordre le temps de
  l'engagement, sauf menace grave (`graveCount` ennemis près d'un château, ou alerte de siège).

### Commandes

| Action | Contrôle |
|---|---|
| Placer son château (30 premières secondes, carte entière visible, à moins de 400 u de son emplacement) | clic gauche (re-cliquer pour le déplacer) |
| Déplacer la caméra / zoomer | glisser (clic gauche), `ZQSD`/`WASD`/flèches, molette, clic sur la minimap |
| Construire | barre du bas ou `C` champ, `M` marché, `T` tour, `V` village, `K` château ; puis clic. Maj : enchaîner |
| Sélectionner | clic gauche sur un château, une armée ou un bâtiment |
| Envoyer une armée | clic sur un de vos châteaux → **clic droit** sur la destination (X % de la réserve) |
| Régler X % | curseur « Envoi » en haut, `1`–`9` = 10–90 %, `0` = 100 %, `Maj` + molette |
| Ordres d'armée | clic droit : déplacer, assiéger (lieu ennemi), piller (champ ennemi), rentrer (votre château) ; `X` diviser, `R` rappeler, `H` stop |
| Alerte (siège, pillage) | clic sur le message : la caméra va sur le lieu |
| Diplomatie | clic sur une zone, un château ou un nom du classement : panneau du royaume (pacte, échange, passage) ; propositions reçues : bandeau en bas, Accepter / Refuser ; `Échap` ferme |
| Calque de fertilité | `F` (aussi affiché avec l'outil Champ) |
| Recentrer sur le château | `Espace` |
| Afficher toutes les étiquettes et les lignes diplomatiques (alliances) | `Tab` maintenu |
| Vitesse de la partie locale | boutons ×1 / ×2 / ×4 |
| Annuler | `Échap` ou clic droit |

## Tests

```bash
npm test           # combat, pathfinding, collisions, visibilité, déterminisme, économie, pactes,
                   # et shared/test/rules.test.ts : un scénario par règle des étapes 2 bis et 2 ter
                   # et shared/test/siege2ter.test.ts : siège, siège proportionnel, butin
                   # et shared/test/siege-block.test.ts : château assiégé = bloqué
npm run typecheck
npm run sim -- bots=14 seed=1 map=archipel difficulty=normal   # partie de contrôle sans affichage : relevé (chutes, sièges, villes prises, tableau par minute)
npm run sim -- bots=14 trace=logs/partie.jsonl cmds=1 every=30   # + trace brute (le journal complet est écrit par défaut : docs/mesures/README.md)
npm run diag -- seed=1 out=logs/diag/v3/1.json   # diagnostic chiffré d'une partie (JSON)
npm run diag:report -- logs/diag/apres logs/diag/v3            # rapport par tranche de 2 min, comparaison avant/après
npx tsx server/src/bench.ts seed=1 bots=14 minutes=25           # banc : temps par tick, armées, villages, routes, éliminations, sièges de château, commerce, butin
```

`sim`, `diag` et `bench` montent la partie exactement comme le menu (`createGame`, `shared/src/game.ts`) et
acceptent `bots=` (14 par défaut), `seed=` (1), `map=` (mêmes valeurs que `?map=`, `random` par défaut : type tiré
de la graine), `size=` (sinon taille équilibrée) et `difficulty=` (`normal` par défaut).

Le diagnostic (`server/src/diag.ts`) suit chaque attaque de château (issue : réussie, battue au siège,
interceptée, détruite en route, rappelée…), les chutes, éliminations, la taille
des armées, la défense effective des châteaux par niveau, les revenus, les temps de trajet, les royaumes restants, le type de victoire et,
pour chaque personnalité de bot, les raisons qui bloquent ses attaques. Pour 20 parties en parallèle :
`for s in $(seq 1 20); do npm run diag -- seed=$s out=logs/diag/x/$s.json & done`.

La trace brute (`trace=…`, dossier `logs/` ignoré par git ; le journal complet, `log=full`, est décrit dans `docs/mesures/README.md`) est au format JSON Lines, une ligne par entrée, champs
communs `t` (tick), `min` (minute de jeu), `type` :
`start` (graine, joueurs et personnalités, config complète) · `castle` (emplacement de chaque château) ·
`snap` (toutes les `every` secondes, par joueur : or, revenu détaillé, réserve, armées, bâtiments,
niveau du château, soldats produits/tués, châteaux pris) · `event` (combats, prises, pillages, neutres,
éliminations, commerce…) · `cmd` et `refused` (avec `cmds=1` : chaque ordre des bots et ceux refusés) · `end` (bilan).

## Modifier l'équilibrage

Tous les chiffres sont dans **`shared/src/config.ts`** : taille du monde, génération du terrain,
vitesses par terrain, coûts et vision des bâtiments, territoire (`territory`), fertilité, charrettes, réserve, villages, châteaux, siège, butin, défense du château, routes, eau, ressources, batailles, bonus défensifs,
combat, tours, villes libres, conquête, commerce, vitesse selon l'effectif, bots (temps de réaction,
qualité des décisions, profil de chaque personnalité). Les noms et descriptions sont dans `shared/src/defs.ts`.

## Architecture

```
shared/src/world/   terrain.ts (génération par bruit, rivières, gués) · nav.ts (A* + lissage)
shared/src/sim/     logique pure et déterministe, sans réseau ni rendu
  state.ts  build.ts (règles de construction)  buildings.ts  armies.ts  combat.ts  siege.ts
  economy.ts  visibility.ts (brouillard, index spatial)  view.ts (vue filtrée par joueur)
  commands.ts  lifecycle.ts (placement, élimination, victoire)  match.ts
  endgame.ts (trêve, score)
  diplomacy.ts (commerce ouvert/fermé, droit de passage, domination)  pacts.ts (pactes)  trade.ts (routes, convois de commerce)
shared/src/bots/    strategic.ts (bot à personnalité, mémoire de ce qu'il a vu) · setup.ts · runner.ts
                    les bots ne reçoivent que leur vue filtrée et envoient des commandes normales
server/             serveur ws (à venir : simulation autoritaire, filtrage réseau, diffs) · sim.ts (partie sans affichage) · diag.ts / diagReport.ts (diagnostic)
client/src/         Vite + PixiJS : terrain en shader (parchemin, eau animée, arbres, relief), caméra, brouillard,
                    animation des armées (purement visuelle), minimap, interface
```

Deux grilles internes, jamais affichées : celle de 20 unités sert au terrain, au pathfinding et aux routes (trace du
passage) ; celle de 50 unités, au territoire (`territory.cell`). Pour le territoire, on précalcule une fois par
carte les passages de chaque case de 50 u vers ses 8 voisines, en lisant la grille de 20 u le long du segment
(`shared/src/sim/passages.ts`). Les positions et déplacements sont continus et les
trajets sont lissés.
