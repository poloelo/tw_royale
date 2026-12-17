<!-- Fichier généré par `npm run doc` (server/src/doc.ts) : ne pas modifier. -->
# Valeurs de `CONFIG`

> **Fichier généré, ne pas modifier.** Relancer `npm run doc` après avoir changé une valeur de `shared/src/config.ts` ; le test `valeurs-doc` échoue si ce fichier n'est plus à jour.

Chaque clé avec sa valeur par défaut et son commentaire dans `config.ts`. Une carte peut changer certaines valeurs pour sa partie (`maps`), et la partie personnalisée aussi.

- **Modèle** (366 clés) : lues par la simulation, les bots, la génération de la carte ou la vue, pendant des parties réelles (inventaire `docs/mesures/config-usage.txt`, `npm run config-usage`).
- **Interface** (502 clés) : lues seulement par le client (rendu, sons, interface). Une partie de ce code appartient à l'ancien jeu débranché.
- **Non lues** (422 clés) : ni par le modèle ni par le client ; le plus souvent l'ancien jeu (or, champs, tours, vassalité…).

## Modèle

### `army`

| Clé | Valeur | Commentaire |
|---|---|---|
| `radiusBase` | 9 |  |
| `radiusPerSqrt` | 2 |  |
| `vision` | 220 |  |
| `forestRevealRange` | 110 |  |
| `visibilityPerSoldier` | 0.8 | Les grosses armées se voient de plus loin : + N unités par soldat, plafonné. |
| `visibilityMax` | 160 |  |
| `chaseRepath` | 1 |  |

### `battle`

Batailles : les armées au contact s'accrochent et perdent des soldats en continu ; deux armées égales se battent ~N s. Le résultat reste celui de la soustraction (la plus faible disparaît, la plus forte perd autant).

| Clé | Valeur | Commentaire |
|---|---|---|
| `seconds` | 5 |  |
| `minRate` | 2 | Perte minimale de force effective par seconde (les petits accrochages se règlent vite ; une garnison qui se reconstitue soldat par soldat ne tient pas indéfiniment). |
| `fordMult` | 0.75 | Une armée qui entre en bataille sur un gué s'y bat mal : sa force effective × fordMult (≈ ×1,33 pour celui qui tient la rive). Se combine avec la montagne (`defense`), sous le même plafond. |

### `bots`

| Clé | Valeur | Commentaire |
|---|---|---|
| `perceiveInterval` | 1 | Fréquence de la perception (s) : le bot regarde son écran ; il décide au plus toutes les `thinkInterval` s, ou dès qu'un événement perçu appelle une réaction. |
| `maxCount` | 49 |  |

### `bots.human`

Limites humaines, par difficulté (le bot ne voit et n'agit que comme un joueur derrière son écran) : - reaction : délai (s, tiré entre min et max) entre la perception d'un événement et la réaction ; - focusZones / focusRadius : zones surveillées activement à la fois (la « caméra »), et leur rayon ; - glance : durée (s) avant de déplacer son attention ailleurs ; - discovery : hors de ces zones, délai (s) avant de remarquer un événement (mini-carte, coup d'œil) ; une alerte qui le concerne (siège, pillage…) est remarquée plus vite (× alertNotice) ; - actionGap : au plus un ordre toutes les N s ; outbox : ordres prévus au plus (le reste est redécidé) ; - commit : un plan (armée en marche) est tenu N s avant d'être remis en cause, sauf menace grave ; - strengthError : erreur relative typique sur les forces adverses estimées ; - timingError : erreur relative sur le bon moment (début des attaques, attente au ralliement).

| Clé | Valeur | Commentaire |
|---|---|---|
| `easy.reaction` | [6, 12] |  |
| `easy.focusZones` | 1 |  |
| `easy.focusRadius` | 600 |  |
| `easy.glance` | [10, 18] |  |
| `easy.discovery` | [15, 40] |  |
| `easy.alertNotice` | 0.4 |  |
| `easy.actionGap` | 5 |  |
| `easy.outbox` | 3 |  |
| `easy.commit` | 60 |  |
| `normal.reaction` | [3, 8] |  |
| `normal.focusZones` | 2 |  |
| `normal.focusRadius` | 650 |  |
| `normal.glance` | [7, 14] |  |
| `normal.discovery` | [8, 25] |  |
| `normal.alertNotice` | 0.3 |  |
| `normal.actionGap` | 3 |  |
| `normal.outbox` | 4 |  |
| `normal.commit` | 40 |  |
| `hard.reaction` | [1.5, 4] |  |
| `hard.focusZones` | 2 |  |
| `hard.focusRadius` | 750 |  |
| `hard.glance` | [5, 10] |  |
| `hard.discovery` | [4, 12] |  |
| `hard.alertNotice` | 0.25 |  |
| `hard.actionGap` | 2 |  |
| `hard.outbox` | 5 |  |
| `hard.commit` | 25 |  |

### `buildings`

| Clé | Valeur | Commentaire |
|---|---|---|
| `castle.radius` | 44 |  |
| `village.radius` | 28 |  |
| `village.vision` | 320 |  |
| `fort.radius` | 34 |  |
| `fort.vision` | 400 |  |

### `castle`

| Clé | Valeur | Commentaire |
|---|---|---|
| `vision` | [460, 540, 620] |  |

### `colors`

Couleurs des joueurs : attribution selon le voisinage (fin du placement).

| Clé | Valeur | Commentaire |
|---|---|---|
| `neighborRadius` | 1700 | Deux châteaux plus proches que ce rayon comptent comme voisins. |
| `contrast` | 0.12 | Échelle d'écart perceptif (OKLab) : en dessous, deux couleurs se confondent. |
| `reusePenalty` | 0.02 | Pénalité de réutilisation d'une couleur (répartit la palette sur toute la carte). |
| `patternBelow` | 0.2 | Motif de zone si un voisin a une couleur plus proche que cet écart, ou si la couleur est déjà portée par un autre royaume, où qu'il soit (sinon zone unie). |

### `defense`

Bonus défensifs (multiplicateurs de force, combinés puis plafonnés).

| Clé | Valeur | Commentaire |
|---|---|---|
| `mountain` | 1.3 |  |
| `cap` | 1.6 |  |

### `fertility`

Fertilité du sol : riche le long des rivières et dans certaines plaines, pauvre ailleurs. Multiplie le grain des champs.

| Clé | Valeur | Commentaire |
|---|---|---|
| `cell` | 40 |  |
| `min` | 0.3 |  |
| `max` | 2 |  |
| `waterRange` | 220 | Bonus de l'eau (rivière, lac) jusqu'à N unités. |
| `noiseScale` | 700 | Échelle du bruit des plaines riches et seuils (bruit 0..1) : au-dessus de `richFrom`, la plaine devient riche. |
| `richFrom` | 0.48 |  |
| `richFull` | 0.7 |  |
| `forest` | 0.7 | Multiplicateurs par terrain. |
| `mountain` | 0.45 |  |
| `curve` | 1.1 | Courbe : fertilité = min + (max − min) × valeur^N. |
| `base` | 0.18 | Valeur plancher (0..1) avant la courbe : un sol ordinaire. |

### `fog`

Lisibilité : le macro visible, le micro caché.

| Clé | Valeur | Commentaire |
|---|---|---|
| `farExtra` | 650 | Au-delà de la vision, dans ce rayon supplémentaire, une armée est vue avec un effectif arrondi (hors forêt). |
| `buckets` | [5, 10, 20, 50, 100, 200, 500] | Tranches d'effectif affichées de loin (~20, ~50…). |

### `lieux`

Refonte « Lieux, colonnes et châteaux » (docs/rework.md). Une seule ressource : les hommes. Chaque lieu garde ses hommes, en produit tout seul jusqu'à son plafond et les envoie en colonnes ; une colonne ne se bat qu'à l'arrivée, ou contre une colonne ennemie qu'elle vise. Valeurs de départ, à régler. Le rayon (dessin, contact) et la vision de chaque sorte sont dans `buildings`.

| Clé | Valeur | Commentaire |
|---|---|---|
| `startGarrison` | 20 | Hommes du château de départ. |
| `fertilityFactor` | [0.8, 1.25] | Facteur de production selon la fertilité du sol, en ligne droite : `fertility.min` → [0], `fertility.max` → [1]. |
| `defenseCap` | 2 | Défense d'une garnison : base × remparts, au plus N. Les colonnes gardent les effets de position (`defense`, `battle.fordMult`), la garnison non. |
| `spacing` | 250 |  |
| `edge` | 150 |  |
| `passageReach` | 220 |  |
| `interceptStep` | 40 | Interception : pas (u) entre les points essayés le long de la route de la colonne visée. |
| `candidates` | 60 | Candidats tirés pour chaque lieu posé (le mieux placé l'emporte). |
| `truce` | 150 | Trêve du début (s), après le placement : seuls les lieux neutres sont attaquables. |
| `castleTruce` | 480 | Trêve des châteaux (Paul, 2026-12-11) : jusqu'à `castleTruce` s de partie, aucun château d'un royaume n'est attaquable (ni levée, ni ban, ni chute par encerclement) ; les autres lieux le sont dès la fin de `truce`. 360 → 480 s le 2026-12-16 (Paul : parties trop courtes après le ralliement des villages). |
| `sendPercents` | [25, 50, 75, 100] | Pourcentages d'envoi proposés en raccourci (touches 1 à 4 ; les bots s'en tiennent aux mêmes). Le joueur peut aussi choisir toute part de 1 à 100 % (curseur, Maj + molette). |

### `lieux.betrayal`

Trahison (Paul, 2026-12-12 : la rompre doit coûter et durer) : qui rompt un pacte de non-agression porte la marque du traître pendant `seconds` s : tous ses lieux recrutent × `recruitMult`, et chacun perd tout de suite `loss` de sa garnison. Visible de tous (garnisons grisées, marque sur le blason).

| Clé | Valeur | Commentaire |
|---|---|---|
| `seconds` | 240 |  |
| `recruitMult` | 0.5 |  |
| `loss` | 0 |  |

### `lieux.botDiplo`

Bots, étape 4 (par difficulté dans `bots` : `sources`, `focus`, `engines`, `diploEvery`, `betray`). - Une levée part des `sources` lieux libres les plus proches de la cible au plus. - Cible : le leader s'il est à portée, sinon le royaume de leur première attaque contre un royaume, devient leur cible pendant `focus` s (ses lieux : score × `focusBias`, son château × `castleBias` en plus) ; un lieu manqué `tries` fois est laissé `triesReset` s. Un royaume tombé à `finishAt` lieux ou moins après en avoir tenu le double : ses lieux × `finishBias` (on achève). - Engins (si `engines`) : bâtis dans un château à l'arrière du front quand il garde `botWorks.spare` × son plafond ; emmenés contre un lieu de défense `engineDefense` ou plus (remparts, château) quand l'engin fait gagner au moins `engineGain` × les hommes nécessaires. - Diplomatie, une décision au plus toutes les `diploEvery` s : ils refusent tout du leader et des royaumes à `trust` trahisons ou plus ; acceptent un pacte de non-agression d'un royaume qui n'est pas leur cible, et une alliance s'il y a un leader qui n'est ni eux ni l'autre ; proposent un pacte de non-agression à un voisin (lieu à moins de `napReach` u) qui n'est pas leur cible, `maxNaps` à la fois, et l'alliance au plus fort voisin du leader quand il y en a un. Plus de pacte de non-agression (ni proposé ni accepté) quand il ne reste plus que `napAlive` royaumes ou moins après des éliminations : la fin se joue. Trahison : un allié ou un partenaire devenu leader, avec `betrayAbove` × nos lieux ou plus, est trahi avec la probabilité `betray` à chaque décision. - Pactes (Paul, 2026-12-15 : trop de pactes) : `maxNaps` pacte actif au plus, en proposant comme en acceptant ; jamais avec le leader ni avec un voisin direct (lieu à moins de `napReach` u) qui a moins de lieux qu'eux ; pas de nouveau pacte avec le même royaume pendant `napCooldown` s après la fin du précédent (un pacte dure `diplomacy.napSeconds`) ; un partenaire qui masse au moins `napBreakMen` hommes devant leur château (à moins de `botThreat.radius` u, plus de `botThreat.ratio` × sa garnison) voit son pacte rompu.

| Clé | Valeur | Commentaire |
|---|---|---|
| `betrayAbove` | 1.5 |  |
| `trust` | 2 |  |
| `napReach` | 1000 |  |
| `maxNaps` | 1 |  |
| `napAlive` | 6 |  |
| `napCooldown` | 240 |  |
| `napBreakMen` | 40 |  |

### `lieux.botFinish`

Fin de partie des bots (audit du 2026-12-12) : quand il ne reste que `alive` royaumes ou moins, leur portée contre un château (grande levée et rassemblement) vaut `reachMult` × `bots.<difficulté>.reach` : ils vont chercher le dernier château d'un rival même loin (sur une autre île), au lieu d'y renoncer.

| Clé | Valeur | Commentaire |
|---|---|---|
| `alive` | 3 |  |
| `reachMult` | 3 |  |

### `lieux.botThreat`

| Clé | Valeur | Commentaire |
|---|---|---|
| `byMen` | true |  |
| `leaderAbove` | 1.3 |  |
| `columnMemory` | 60 |  |
| `radius` | 700 |  |
| `ratio` | 1.5 |  |

### `lieux.bots`

Bots (bots/seigneur.ts) : supériorité exigée (force envoyée ≥ margin × défense estimée), part des hommes gardée dans chaque lieu (`castleKeep` au château), portée d'une attaque depuis le lieu source (u), lieux du leader préférés (score × `leaderBias`, plus petit = plus prioritaire) quand il tient `leaderAbove` × la moyenne des lieux ou plus. Rythme, attention et délais de réaction : `bots.human`.

| Clé | Valeur | Commentaire |
|---|---|---|
| `easy.leaderBias` | 0.85 |  |
| `easy.diploEvery` | 60 |  |
| `easy.betray` | 0 |  |
| `normal.leaderBias` | 0.7 |  |
| `normal.diploEvery` | 30 |  |
| `normal.betray` | 0.15 |  |
| `hard.leaderBias` | 0.6 |  |
| `hard.diploEvery` | 20 |  |
| `hard.betray` | 0.3 |  |

### `lieux.castleInfluence`

Influence d'un château (jouabilité, point 1b) : `base` + `perLieu` par lieu de son maître (châteaux compris), au plus `kinds.castle.influence`. Un royaume qui s'étend voit ses châteaux couvrir plus loin.

| Clé | Valeur | Commentaire |
|---|---|---|
| `base` | 300 |  |
| `perLieu` | 20 |  |

### `lieux.desertion`

Désertion (Paul, 2026-12-11, changement 2) : hors bataille, un lieu possédé au-dessus de son plafond perd chaque seconde `perSecond` des hommes en trop (un renfort peut toujours dépasser le plafond, mais n'y reste pas).

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | true |  |

### `lieux.diplomacy`

Diplomatie (étape 4) : pacte de non-agression de `napSeconds` s (renouvelable, il expire seul), propositions valables `offerSeconds` s. Les alliances sont supprimées (Paul, 2026-12-12) : seul le pacte reste.

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | true |  |
| `napSeconds` | 300 |  |
| `offerSeconds` | 60 |  |

### `lieux.encircle`

Interrupteurs `enabled` (rallye des villages, encerclement, désertion, remparts, caserne, mur, ban, engin, diplomatie) : toujours vrais dans la partie normale ; une partie personnalisée peut couper un système. Encerclement (jouabilité 2a) : un lieu dont la zone ne touche que des terres ennemies ne recrute plus et perd un homme toutes les `lossEvery` s ; les colonnes de son maître n'y entrent plus ; vide, il passe au royaume autour.

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | false |  |

### `lieux.kinds`

Par sorte : production (hommes/s, avant le facteur de fertilité ; 0 : ne produit pas), plafond (la production s'arrête au-delà ; un renfort peut le dépasser), garnison d'un lieu neutre (fixe, ne grossit pas), défense de base de la garnison, rayon d'influence (territoire).

| Clé | Valeur | Commentaire |
|---|---|---|
| `village.production` | 0.065 |  |
| `village.cap` | 12 |  |
| `village.defense` | 1 |  |
| `village.influence` | 250 |  |
| `village.slots` | 0 |  |
| `fort.production` | 0 | (fort) Fort (rework routes) : ne produit rien, stocke (plafond, désertion au-dessus) ; ses villages le nourrissent. |
| `fort.cap` | 60 | (fort) Fort (rework routes) : ne produit rien, stocke (plafond, désertion au-dessus) ; ses villages le nourrissent. |
| `fort.neutral` | 8 | (fort) Fort (rework routes) : ne produit rien, stocke (plafond, désertion au-dessus) ; ses villages le nourrissent. |
| `fort.defense` | 1.25 | (fort) Fort (rework routes) : ne produit rien, stocke (plafond, désertion au-dessus) ; ses villages le nourrissent. |
| `fort.influence` | 400 | (fort) Fort (rework routes) : ne produit rien, stocke (plafond, désertion au-dessus) ; ses villages le nourrissent. |
| `fort.slots` | 0 | (fort) Fort (rework routes) : ne produit rien, stocke (plafond, désertion au-dessus) ; ses villages le nourrissent. |
| `castle.production` | 0.3 |  |
| `castle.cap` | 50 |  |
| `castle.defense` | 1.5 |  |
| `castle.influence` | 520 |  |
| `castle.slots` | 2 |  |

### `lieux.placement`

Placement (jouabilité, point 1) : `seconds` s avant la partie, carte entière visible, rien ne bouge. On choisit un emplacement parmi ceux de N + `extraSpots` joueurs (chacun avec ses villages de départ ; sans eux, écarté s'il en reste au moins N) ; on peut changer d'avis. À la fin, qui n'a pas choisi reçoit le meilleur emplacement restant : score = fertilité + `waterBonus` si l'eau est à moins de `waterReach` u + `lieuBonus` par lieu neutre à moins de `near` u. Les bots choisissent un à un, à un moment tiré dans `botDelay` s, le meilleur restant selon le même score plus un goût personnel (au plus `botTaste`). Infos au survol : lieux à moins de `near` u, distance à l'eau et au gué (jusqu'à `infoReach` u).

| Clé | Valeur | Commentaire |
|---|---|---|
| `seconds` | 20 |  |
| `extraSpots` | 4 |  |
| `near` | 650 |  |
| `waterReach` | 400 |  |
| `waterBonus` | 0.25 |  |
| `lieuBonus` | 0.03 |  |
| `botDelay` | [3, 15] |  |
| `botTaste` | 0.15 |  |
| `infoReach` | 1500 |  |

### `lieux.raise`

Nouveau château (Paul, 2026-12-11) : après la trêve, un lieu de `kinds` (une ville depuis le 2026-12-14) devient un château. Coût pris dans sa garnison : `cost` + `perCastle` par château déjà tenu en plus du premier ; `buildSeconds` s de chantier (le lieu reste ce qu'il est ; pris avant la fin, le chantier est perdu). Un royaume qui n'a plus de château est éliminé : protéger ses arrières a un prix. D2 (Paul, 2026-12-11 ; adouci à 20 et 90 s le même jour) : + `perLost` par château perdu depuis le début de la partie, et aucun nouveau château pendant `lostWait` s après en avoir perdu un.

| Clé | Valeur | Commentaire |
|---|---|---|
| `cost` | 120 |  |
| `perCastle` | 80 |  |
| `perLost` | 20 |  |
| `lostWait` | 90 |  |

### `lieux.rally`

Villages qui suivent leur seigneur (Paul, 2026-12-12) : un lieu de sorte `kinds` qui appartient à un royaume ne se prend plus en bataille (levée, ban et colonne refusés). Il suit le royaume dont un bourg, une ville ou un château (pas un autre village) a l'influence la plus forte sur lui, par le terrain : quand un royaume qui n'est ni son allié ni en paix avec lui le dépasse pendant `delay` s, le village passe à lui, vide, et sa garnison rentre en colonne au plus proche des lieux de son ancien maître. Un village neutre se prend encore par bataille. Pas pendant la trêve. Recalculé une fois par seconde.

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | false |  |

### `lieux.replay`

L'accéléré de fin de partie (étape 5) : une image toutes les `every` s de jeu (maître de chaque lieu, territoire avec une case sur `stride`), rejouées en `seconds` s environ.

| Clé | Valeur | Commentaire |
|---|---|---|
| `every` | 5 |  |
| `stride` | 2 |  |

### `lieux.start`

| Clé | Valeur | Commentaire |
|---|---|---|
| `villages` | 3 |  |
| `distance` | [300, 480] |  |
| `margin` | 120 |  |

### `mapSize`

Carte pour 20 joueurs : même densité de royaumes qu'avant à 49 (distance moyenne entre voisins ≈ taille / √joueurs : 3000 / √20 ≈ 671 contre 4800 / √49 ≈ 686). Neutres et ressources réduits en proportion. Taille de la carte (menu) : de `min` à `max` u. Équilibrée : 2 × marge + √joueurs × `balancedSpacing` ; au plus serré, `minSpacing` (sous lui, les châteaux ne tiennent plus). Densité affichée d'après la distance moyenne de chaque château à son plus proche voisin : « Serré » sous `tight`, « Espacé » au-delà de `loose`. Cartes agrandies pour laisser la place aux villes libres entre les royaumes (espacement 900 contre 581 avant : 3800 u à 14 joueurs sur un continent, contre 2600).

| Clé | Valeur | Commentaire |
|---|---|---|
| `min` | 1200 |  |
| `max` | 8000 |  |
| `margin` | 200 |  |
| `balancedSpacing` | 900 |  |
| `minSpacing` | 600 |  |
| `spotCandidates` | 80 | Emplacements de départ : candidats tirés pour chaque château (le plus éloigné des autres l'emporte). |

### `maps.archipel`

archipel : carte agrandie (worldScale) pour garder la même surface de terre par joueur malgré la mer.

| Clé | Valeur | Commentaire |
|---|---|---|
| `worldScale` | 1.2 |  |
| `terrain.lakeShare` | 0.4 |  |
| `terrain.mountainShare` | 0.07 |  |
| `terrain.peakShare` | 0.02 |  |
| `terrain.elevationScale` | 800 |  |
| `terrain.rivers` | 1 |  |
| `water.minRegion` | 40 |  |

### `maps.fleuve`

| Clé | Valeur | Commentaire |
|---|---|---|
| `terrain.lakeShare` | 0.07 |  |
| `terrain.mountainShare` | 0.1 |  |
| `terrain.peakShare` | 0.03 |  |
| `terrain.rivers` | 2 |  |
| `fertility.waterRange` | 480 |  |
| `fertility.max` | 2.3 |  |
| `river.halfWidth` | 75 | (river) Le grand fleuve : demi-largeur (u), amplitude des méandres (part de la carte), un gué pour `fordEvery` u de fleuve. |
| `river.meander` | 0.12 | (river) Le grand fleuve : demi-largeur (u), amplitude des méandres (part de la carte), un gué pour `fordEvery` u de fleuve. |
| `river.fordEvery` | 1000 | (river) Le grand fleuve : demi-largeur (u), amplitude des méandres (part de la carte), un gué pour `fordEvery` u de fleuve. |

### `maps.montagnes`

| Clé | Valeur | Commentaire |
|---|---|---|
| `terrain.lakeShare` | 0.06 |  |
| `terrain.mountainShare` | 0.3 |  |
| `terrain.peakShare` | 0.14 |  |
| `terrain.elevationScale` | 750 |  |
| `terrain.rivers` | 4 |  |

### `maps.plaines`

| Clé | Valeur | Commentaire |
|---|---|---|
| `terrain.lakeShare` | 0.03 |  |
| `terrain.mountainShare` | 0.03 |  |
| `terrain.peakShare` | 0.006 |  |
| `terrain.forestMoisture` | 0.68 |  |
| `terrain.rivers` | 2 |  |

### `placement`

Placement : les villes libres sont visibles ; chacun peut déplacer son château à moins de `moveRadius` de son emplacement de départ (celui de l'aperçu du menu) pour se rapprocher des villes qu'il vise.

| Clé | Valeur | Commentaire |
|---|---|---|
| `minCastleDistance` | 450 |  |

### `roads`

Routes émergentes : chaque passage (armée, convoi, caravane) laisse une trace sur la case de navigation traversée. Au-dessus de `on`, la case devient une route (visible de tous, tout le monde y va `speed` fois plus vite) ; la trace s'efface de moitié en `halfLife` s, et la route disparaît sous `off`. Personne ne les construit.

| Clé | Valeur | Commentaire |
|---|---|---|
| `speed` | 1.4 |  |
| `refresh` | 1 | Mise à jour des routes toutes les N s. |
| `smoothSlack` | 1.02 | Lissage des trajets : une ligne droite remplace un bout de trajet si elle ne coûte pas plus de ce facteur × son coût (temps de marche). Une route n'est donc coupée que si c'est plus court en temps. |

### `routes`

Rework « routes et régiments » (docs/rework-routes.md, Paul 2026-12-14). Le réseau de routes est généré avec la carte ; au-dessus de `offroadMax` hommes, une armée suit les routes (plus court chemin, en temps de marche) ; en dessous, elle peut aller hors route. Vitesses : `speed.base` × la taille (`army.speedBySize`) × le facteur de ce qu'elle foule (`speed` ci-dessous ; hors route, aussi × le terrain). Une armée par bâtiment militaire (Paul, 2026-12-15) : chaque fort et le château ont au plus une armée dehors (limite : forts + 1) ; elle porte sa bannière et libère sa place en mourant ou en entrant dans un de ses forts ou son château. Une levée envoie au moins `minArmy` hommes. Échelle des effectifs (Paul, 2026-12-15) : 1 homme vaut 5 hommes d'avant.

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | true |  |
| `offroadMax` | 16 |  |
| `minArmy` | 10 |  |
| `speed.road` | 1 |  |
| `speed.bridge` | 1 |  |
| `speed.off` | 0.55 |  |
| `speedBySize[]` | [200, 0.9] |  |
| `desertion.perSecond` | 0.1 | (desertion) Désertion d'un fort ou d'un château au-dessus de son plafond (remplace `lieux.desertion` sur le réseau) : chaque seconde, `perSecond` des hommes en trop, au moins `min` homme ; l'excédent fond en une vingtaine de secondes. |
| `desertion.min` | 0.5 | (desertion) Désertion d'un fort ou d'un château au-dessus de son plafond (remplace `lieux.desertion` sur le réseau) : chaque seconde, `perSecond` des hommes en trop, au moins `min` homme ; l'excédent fond en une vingtaine de secondes. |
| `merge.at` | 24 | (merge) Fusion (Paul 2026-12-15) : deux armées d'un même royaume qui se rejoignent (l'une a reçu l'ordre de rejoindre l'autre, ou elles sont postées à moins de `at` u l'une de l'autre, au même carrefour ou village) n'en font plus qu'une : la plus grosse garde sa bannière et sa maison ; le fort ou le château de l'autre récupère sa place. Une armée dehors ne déserte pas et n'a pas de plafond, sauf `max` hommes (sécurité : au-delà, pas de fusion). |
| `merge.max` | 2000 | (merge) Fusion (Paul 2026-12-15) : deux armées d'un même royaume qui se rejoignent (l'une a reçu l'ordre de rejoindre l'autre, ou elles sont postées à moins de `at` u l'une de l'autre, au même carrefour ou village) n'en font plus qu'une : la plus grosse garde sa bannière et sa maison ; le fort ou le château de l'autre récupère sa place. Une armée dehors ne déserte pas et n'a pas de plafond, sauf `max` hommes (sécurité : au-delà, pas de fusion). |
| `supply.enabled` | true | (supply) Ravitaillement (retour de partie de Paul, 2026-12-15, A2) : un fort ou le château envoie des renforts à une de ses armées (clic droit sur elle), même si sa propre armée est dehors ; la colonne de renfort ne compte pas comme une armée (pas de place prise), au moins `min` hommes. Elle suit l'armée (trajet recalculé), la rejoint même en bataille et fusionne avec elle ; on peut l'intercepter et la couper. Si l'armée meurt, elle rentre chez elle. |
| `supply.min` | 3 | (supply) Ravitaillement (retour de partie de Paul, 2026-12-15, A2) : un fort ou le château envoie des renforts à une de ses armées (clic droit sur elle), même si sa propre armée est dehors ; la colonne de renfort ne compte pas comme une armée (pas de place prise), au moins `min` hommes. Elle suit l'armée (trajet recalculé), la rejoint même en bataille et fusionne avec elle ; on peut l'intercepter et la couper. Si l'armée meurt, elle rentre chez elle. |
| `villageJoin.enabled` | true | (villageJoin) Ralliement des villages (retour de partie de Paul, 2026-12-15, A4 ; remplace « un village neutre le reste jusqu'à ce qu'on le prenne ») : un village neutre dont le fort ou le château le plus proche par la route (son fief) est à un royaume se rallie à lui en `seconds` s, sauf pendant qu'une armée d'un autre royaume est postée dessus (le compte s'arrête). Une armée le prend toujours aussitôt. Fort pris : ses villages redeviennent neutres, puis se rallient au nouveau maître avec ce délai. |
| `villageJoin.seconds` | 60 | (villageJoin) Ralliement des villages (retour de partie de Paul, 2026-12-15, A4 ; remplace « un village neutre le reste jusqu'à ce qu'on le prenne ») : un village neutre dont le fort ou le château le plus proche par la route (son fief) est à un royaume se rallie à lui en `seconds` s, sauf pendant qu'une armée d'un autre royaume est postée dessus (le compte s'arrête). Une armée le prend toujours aussitôt. Fort pris : ses villages redeviennent neutres, puis se rallient au nouveau maître avec ce délai. |
| `ambush.offset` | 18 | (ambush) Embuscade (Paul 2026-12-15) : une armée envoyée « en embuscade » à un carrefour s'y poste au bord de la route, à `offset` u du carrefour, du côté le plus libre. Les colonnes ennemies qui passent l'ignorent (sauf celle qui la vise) ; quand une colonne ennemie qui marche a passé le carrefour sur `frac` de sa longueur, elle charge et la coupe là (`combat.cutRows`, `cutMinMen` ; sinon elle l'attaque entière). Elle n'est plus embusquée ensuite. |
| `ambush.frac` | 0.5 | (ambush) Embuscade (Paul 2026-12-15) : une armée envoyée « en embuscade » à un carrefour s'y poste au bord de la route, à `offset` u du carrefour, du côté le plus libre. Les colonnes ennemies qui passent l'ignorent (sauf celle qui la vise) ; quand une colonne ennemie qui marche a passé le carrefour sur `frac` de sa longueur, elle charge et la coupe là (`combat.cutRows`, `cutMinMen` ; sinon elle l'attaque entière). Elle n'est plus embusquée ensuite. |
| `indexCell` | 200 | Case de l'index des tracés (u), pour trouver la route la plus proche d'un point ; une armée hors du réseau s'y raccroche au point de route le plus proche, à `snap` u au plus. |
| `snap` | 800 |  |
| `gen.cost.plain` | 1 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.cost.forest` | 1.4 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.cost.mountain` | 2.6 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.cost.bridge` | 1.2 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.reuse` | 0.35 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.loops` | 0.3 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.maxEdge` | 900 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.bridgeEvery` | 450 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.bridgeReach` | 600 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.bridgeStep` | 20 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.bridgeGap` | 80 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.bridgeRadius` | 30 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.smooth` | 2 | (gen) Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius` u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. |
| `gen.mergeBelow` | 70 | Un carrefour à moins de `mergeBelow` u (par la route) d'un autre nœud s'y fond. |
| `forts.perPlayer` | 1.75 | (forts) Forts (à la place des villes) : `perPlayer` par joueur, chacun avec `villages` villages (au plus, entre `villageDistance` u de lui). |
| `forts.villages` | [2, 3] | (forts) Forts (à la place des villes) : `perPlayer` par joueur, chacun avec `villages` villages (au plus, entre `villageDistance` u de lui). |
| `forts.villageDistance` | [130, 260] | (forts) Forts (à la place des villes) : `perPlayer` par joueur, chacun avec `villages` villages (au plus, entre `villageDistance` u de lui). |
| `body.width` | [2, 5] | (body) Corps d'un régiment, pour son dessin et (plus tard) sa coupe : `width` hommes de front (√hommes / `widthDiv`, entre `width[0]` et `width[1]`), un rang tous les `rowGap` u, une file tous les `colGap` u (docs/prototypes/routes.html), `maxRows` rangs au plus (au-delà, un rang compte plus d'hommes). |
| `body.widthDiv` | 2 | (body) Corps d'un régiment, pour son dessin et (plus tard) sa coupe : `width` hommes de front (√hommes / `widthDiv`, entre `width[0]` et `width[1]`), un rang tous les `rowGap` u, une file tous les `colGap` u (docs/prototypes/routes.html), `maxRows` rangs au plus (au-delà, un rang compte plus d'hommes). |
| `body.rowGap` | 6.2 | (body) Corps d'un régiment, pour son dessin et (plus tard) sa coupe : `width` hommes de front (√hommes / `widthDiv`, entre `width[0]` et `width[1]`), un rang tous les `rowGap` u, une file tous les `colGap` u (docs/prototypes/routes.html), `maxRows` rangs au plus (au-delà, un rang compte plus d'hommes). |
| `body.colGap` | 5.2 | (body) Corps d'un régiment, pour son dessin et (plus tard) sa coupe : `width` hommes de front (√hommes / `widthDiv`, entre `width[0]` et `width[1]`), un rang tous les `rowGap` u, une file tous les `colGap` u (docs/prototypes/routes.html), `maxRows` rangs au plus (au-delà, un rang compte plus d'hommes). |
| `body.maxRows` | 40 | (body) Corps d'un régiment, pour son dessin et (plus tard) sa coupe : `width` hommes de front (√hommes / `widthDiv`, entre `width[0]` et `width[1]`), un rang tous les `rowGap` u, une file tous les `colGap` u (docs/prototypes/routes.html), `maxRows` rangs au plus (au-delà, un rang compte plus d'hommes). |
| `combat.front` | 8 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.flank` | 0.4 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.siegeFront` | 8 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.kill` | 0.15 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.randomLoss` | true | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.garrisonMult` | 1.3 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.contact` | 8 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.pillage` | 30 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.castleBecomes` | 'fort' | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.arrows.range.fort` | 145 | (combat.arrows) Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range` u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). |
| `combat.arrows.range.castle` | 165 | (combat.arrows) Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range` u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). |
| `combat.arrows.base` | 0.3 | (combat.arrows) Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range` u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). |
| `combat.arrows.perMen` | 25 | (combat.arrows) Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range` u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). |
| `combat.arrows.max` | 1.5 | (combat.arrows) Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range` u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). |
| `combat.arrows.hit` | 0.26 | (combat.arrows) Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range` u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). |
| `combat.arrows.flight` | 0.7 | (combat.arrows) Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range` u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). |
| `combat.cutRows` | 1 | Coupe (étape 3, docs/prototypes/regiments.html) : la tête d'une armée touche une colonne ennemie qui marche à plus de `cutRows` rangs de sa tête et de sa queue (chaque morceau garde au moins `cutMinMen` hommes) : l'avant continue vers sa cible, l'arrière s'arrête et se bat ; s'il gagne, il reprend la même route. |
| `combat.cutMinMen` | 4 | (combat) Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^ `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler : `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1) × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient : pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée : la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. |
| `combat.fronts.sameAngle` | 50 | (combat.fronts) Bataille à plusieurs fronts (Paul, 2026-12-15) : chaque armée du camp qui attaque arrivée d'une autre direction (écart de plus de `sameAngle` degrés avec les fronts déjà ouverts) ouvre son front ; les armées venues du même côté se cumulent sur le même front. Le camp attaqué répartit ses hommes entre les fronts, au prorata des attaquants de chacun ; sur chaque front, hommes au contact comme d'habitude (`front`, `flank`). Attaqué par `minFronts` fronts ou plus, il est encerclé : sa force au contact × `encircled`. Devant un fort ou un château (`sieges`), chaque front a son front fixe au pied des murs (`siegeFront` de chaque côté) et la garnison se répartit de même, mais sans malus : les murs protègent de tous les côtés (`siegeEncircled`, Paul, 2026-12-16). |
| `combat.fronts.minFronts` | 2 | (combat.fronts) Bataille à plusieurs fronts (Paul, 2026-12-15) : chaque armée du camp qui attaque arrivée d'une autre direction (écart de plus de `sameAngle` degrés avec les fronts déjà ouverts) ouvre son front ; les armées venues du même côté se cumulent sur le même front. Le camp attaqué répartit ses hommes entre les fronts, au prorata des attaquants de chacun ; sur chaque front, hommes au contact comme d'habitude (`front`, `flank`). Attaqué par `minFronts` fronts ou plus, il est encerclé : sa force au contact × `encircled`. Devant un fort ou un château (`sieges`), chaque front a son front fixe au pied des murs (`siegeFront` de chaque côté) et la garnison se répartit de même, mais sans malus : les murs protègent de tous les côtés (`siegeEncircled`, Paul, 2026-12-16). |
| `combat.fronts.encircled` | 0.6 | (combat.fronts) Bataille à plusieurs fronts (Paul, 2026-12-15) : chaque armée du camp qui attaque arrivée d'une autre direction (écart de plus de `sameAngle` degrés avec les fronts déjà ouverts) ouvre son front ; les armées venues du même côté se cumulent sur le même front. Le camp attaqué répartit ses hommes entre les fronts, au prorata des attaquants de chacun ; sur chaque front, hommes au contact comme d'habitude (`front`, `flank`). Attaqué par `minFronts` fronts ou plus, il est encerclé : sa force au contact × `encircled`. Devant un fort ou un château (`sieges`), chaque front a son front fixe au pied des murs (`siegeFront` de chaque côté) et la garnison se répartit de même, mais sans malus : les murs protègent de tous les côtés (`siegeEncircled`, Paul, 2026-12-16). |
| `combat.fronts.siegeEncircled` | 1 | (combat.fronts) Bataille à plusieurs fronts (Paul, 2026-12-15) : chaque armée du camp qui attaque arrivée d'une autre direction (écart de plus de `sameAngle` degrés avec les fronts déjà ouverts) ouvre son front ; les armées venues du même côté se cumulent sur le même front. Le camp attaqué répartit ses hommes entre les fronts, au prorata des attaquants de chacun ; sur chaque front, hommes au contact comme d'habitude (`front`, `flank`). Attaqué par `minFronts` fronts ou plus, il est encerclé : sa force au contact × `encircled`. Devant un fort ou un château (`sieges`), chaque front a son front fixe au pied des murs (`siegeFront` de chaque côté) et la garnison se répartit de même, mais sans malus : les murs protègent de tous les côtés (`siegeEncircled`, Paul, 2026-12-16). |
| `combat.fronts.sieges` | true | (combat.fronts) Bataille à plusieurs fronts (Paul, 2026-12-15) : chaque armée du camp qui attaque arrivée d'une autre direction (écart de plus de `sameAngle` degrés avec les fronts déjà ouverts) ouvre son front ; les armées venues du même côté se cumulent sur le même front. Le camp attaqué répartit ses hommes entre les fronts, au prorata des attaquants de chacun ; sur chaque front, hommes au contact comme d'habitude (`front`, `flank`). Attaqué par `minFronts` fronts ou plus, il est encerclé : sa force au contact × `encircled`. Devant un fort ou un château (`sieges`), chaque front a son front fixe au pied des murs (`siegeFront` de chaque côté) et la garnison se répartit de même, mais sans malus : les murs protègent de tous les côtés (`siegeEncircled`, Paul, 2026-12-16). |
| `carts.every` | 20 | (carts) Charrettes de recrues (étape 3) : un village possédé amasse ses recrues et les envoie toutes les `every` s au fort ou au château de son seigneur le plus proche par la route, à `speed` u/s (× le pont ou le gué) ; une armée ennemie dont le corps passe à moins de `pillage` u (plus sa demi-largeur) la pille et garde ses recrues. |
| `carts.speed` | 66 | (carts) Charrettes de recrues (étape 3) : un village possédé amasse ses recrues et les envoie toutes les `every` s au fort ou au château de son seigneur le plus proche par la route, à `speed` u/s (× le pont ou le gué) ; une armée ennemie dont le corps passe à moins de `pillage` u (plus sa demi-largeur) la pille et garde ses recrues. |
| `carts.pillage` | 12 | (carts) Charrettes de recrues (étape 3) : un village possédé amasse ses recrues et les envoie toutes les `every` s au fort ou au château de son seigneur le plus proche par la route, à `speed` u/s (× le pont ou le gué) ; une armée ennemie dont le corps passe à moins de `pillage` u (plus sa demi-largeur) la pille et garde ses recrues. |
| `bridges.enabled` | false | (bridges) Ponts (étape 3) : on brûle un pont dans sa vision ; il reste fermé `burn` s, ne se rebrûle pas avant `cooldown` s (depuis l'incendie) et le joueur ne brûle plus rien pendant `playerCooldown` s. Les armées et les charrettes dont la route y passait la recalculent ; sans route, elles s'arrêtent. `enabled: false` (Paul, 2026-12-15) : on ne brûle plus les ponts (ordre refusé, bots qui ne le tentent plus). |
| `fordsAsBridges` | true | Plus de gués sur le réseau (Paul, 2026-12-15) : chaque passage à gué du tracé devient un pont, de toute la largeur de l'eau (rivières et bras de mer entre les îles : les continents restent reliés), à la vitesse d'un pont ; les pierres des gués ne sont plus dessinées. |
| `bots.easy.margin` | 1.5 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.castleKeep` | 0.5 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.fortKeep` | 0.3 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.reach` | 1400 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.squad` | 10 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.intercept` | 0.9 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.burn` | false | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.pillage` | false | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.focus` | 90 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.easy.defendSlack` | 0 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.margin` | 1.25 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.castleKeep` | 0.4 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.fortKeep` | 0.25 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.reach` | 1900 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.squad` | 10 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.intercept` | 0.6 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.burn` | true | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.pillage` | true | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.focus` | 150 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.normal.defendSlack` | 10 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.margin` | 1.12 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.castleKeep` | 0.35 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.fortKeep` | 0.2 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.reach` | 2400 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.squad` | 10 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.intercept` | 0.5 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.burn` | true | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.pillage` | true | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.focus` | 240 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bots.hard.defendSlack` | 20 | (bots) Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il envoie ce qui arrive au plus `defendSlack` s après l'ennemi. |
| `bot.burnMin` | 8 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.idleWait` | 6 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.pillageSquad` | 10 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.value.village` | 1 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.value.pillage` | 0.4 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.value.fort` | 2.5 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.value.fortVillage` | 0.6 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.value.castle` | 4 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.value.castleLieu` | 0.6 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.value.blocker` | 0.5 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.survivors` | 0.25 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.minSurvivors` | 3 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.overflow` | 6 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.gatherSeconds` | 90 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.searchEvery` | 2 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.reserveSlots` | 1 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.waveSeconds` | 20 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.gatherMax` | 180 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.retargetEvery` | 2 | (bot) Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château : plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. |
| `bot.field.enabled` | true | (bot.field) Rassemblement sur un carrefour (Paul, 2026-12-15) : les armées attendent postées (elles ne désertent pas) sur un carrefour ou un village (sans garnison, on s'y poste sans y toucher) à `gap` à `maxFrom` u de route de la cible, hors de portée des flèches de tout fort ou château qui n'est pas à soi (+ `arrowMargin` u), parmi ceux dont le détour (route depuis son fort le plus proche + route jusqu'à la cible) dépasse le meilleur de `slack` au plus ; le plus proche de la cible. Postées à `at` u du carrefour au plus, elles comptent comme arrivées. Sans tel carrefour : rassemblement dans un fort, comme avant. |
| `bot.field.gap` | 0 | (bot.field) Rassemblement sur un carrefour (Paul, 2026-12-15) : les armées attendent postées (elles ne désertent pas) sur un carrefour ou un village (sans garnison, on s'y poste sans y toucher) à `gap` à `maxFrom` u de route de la cible, hors de portée des flèches de tout fort ou château qui n'est pas à soi (+ `arrowMargin` u), parmi ceux dont le détour (route depuis son fort le plus proche + route jusqu'à la cible) dépasse le meilleur de `slack` au plus ; le plus proche de la cible. Postées à `at` u du carrefour au plus, elles comptent comme arrivées. Sans tel carrefour : rassemblement dans un fort, comme avant. |
| `bot.field.maxFrom` | 900 | (bot.field) Rassemblement sur un carrefour (Paul, 2026-12-15) : les armées attendent postées (elles ne désertent pas) sur un carrefour ou un village (sans garnison, on s'y poste sans y toucher) à `gap` à `maxFrom` u de route de la cible, hors de portée des flèches de tout fort ou château qui n'est pas à soi (+ `arrowMargin` u), parmi ceux dont le détour (route depuis son fort le plus proche + route jusqu'à la cible) dépasse le meilleur de `slack` au plus ; le plus proche de la cible. Postées à `at` u du carrefour au plus, elles comptent comme arrivées. Sans tel carrefour : rassemblement dans un fort, comme avant. |
| `bot.field.arrowMargin` | 40 | (bot.field) Rassemblement sur un carrefour (Paul, 2026-12-15) : les armées attendent postées (elles ne désertent pas) sur un carrefour ou un village (sans garnison, on s'y poste sans y toucher) à `gap` à `maxFrom` u de route de la cible, hors de portée des flèches de tout fort ou château qui n'est pas à soi (+ `arrowMargin` u), parmi ceux dont le détour (route depuis son fort le plus proche + route jusqu'à la cible) dépasse le meilleur de `slack` au plus ; le plus proche de la cible. Postées à `at` u du carrefour au plus, elles comptent comme arrivées. Sans tel carrefour : rassemblement dans un fort, comme avant. |
| `bot.field.slack` | 1.25 | (bot.field) Rassemblement sur un carrefour (Paul, 2026-12-15) : les armées attendent postées (elles ne désertent pas) sur un carrefour ou un village (sans garnison, on s'y poste sans y toucher) à `gap` à `maxFrom` u de route de la cible, hors de portée des flèches de tout fort ou château qui n'est pas à soi (+ `arrowMargin` u), parmi ceux dont le détour (route depuis son fort le plus proche + route jusqu'à la cible) dépasse le meilleur de `slack` au plus ; le plus proche de la cible. Postées à `at` u du carrefour au plus, elles comptent comme arrivées. Sans tel carrefour : rassemblement dans un fort, comme avant. |
| `bot.field.at` | 30 | (bot.field) Rassemblement sur un carrefour (Paul, 2026-12-15) : les armées attendent postées (elles ne désertent pas) sur un carrefour ou un village (sans garnison, on s'y poste sans y toucher) à `gap` à `maxFrom` u de route de la cible, hors de portée des flèches de tout fort ou château qui n'est pas à soi (+ `arrowMargin` u), parmi ceux dont le détour (route depuis son fort le plus proche + route jusqu'à la cible) dépasse le meilleur de `slack` au plus ; le plus proche de la cible. Postées à `at` u du carrefour au plus, elles comptent comme arrivées. Sans tel carrefour : rassemblement dans un fort, comme avant. |
| `bot.pincer.enabled` | true | (bot.pincer) Pince (Paul, 2026-12-15, bataille à plusieurs fronts) : contre une cible qui demande au moins `minNeed` hommes, le rassemblement sur un carrefour se fait sur deux carrefours dont les routes entrent dans la cible par deux routes différentes (le second au plus `slack` × le meilleur détour, à au moins `apart` u du premier) ; chaque vague va au moins garni ; l'assaut part des deux à la fois. |
| `bot.pincer.minNeed` | 30 | (bot.pincer) Pince (Paul, 2026-12-15, bataille à plusieurs fronts) : contre une cible qui demande au moins `minNeed` hommes, le rassemblement sur un carrefour se fait sur deux carrefours dont les routes entrent dans la cible par deux routes différentes (le second au plus `slack` × le meilleur détour, à au moins `apart` u du premier) ; chaque vague va au moins garni ; l'assaut part des deux à la fois. |
| `bot.pincer.slack` | 1.6 | (bot.pincer) Pince (Paul, 2026-12-15, bataille à plusieurs fronts) : contre une cible qui demande au moins `minNeed` hommes, le rassemblement sur un carrefour se fait sur deux carrefours dont les routes entrent dans la cible par deux routes différentes (le second au plus `slack` × le meilleur détour, à au moins `apart` u du premier) ; chaque vague va au moins garni ; l'assaut part des deux à la fois. |
| `bot.pincer.apart` | 120 | (bot.pincer) Pince (Paul, 2026-12-15, bataille à plusieurs fronts) : contre une cible qui demande au moins `minNeed` hommes, le rassemblement sur un carrefour se fait sur deux carrefours dont les routes entrent dans la cible par deux routes différentes (le second au plus `slack` × le meilleur détour, à au moins `apart` u du premier) ; chaque vague va au moins garni ; l'assaut part des deux à la fois. |
| `bot.supply.enabled` | true | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.supply.every` | 8 | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.supply.battleSec` | 10 | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.supply.maxSec` | 35 | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.supply.notLosing` | 0.7 | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.supply.share` | 0.6 | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.supply.keep` | 8 | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.supply.min` | 6 | (bot.supply) Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins `min` ; pas plus d'une colonne en route par armée. |
| `bot.ambush.enabled` | true | (bot.ambush) Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. |
| `bot.ambush.minFoe` | 30 | (bot.ambush) Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. |
| `bot.ambush.share` | 0.3 | (bot.ambush) Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. |
| `bot.ambush.lead` | 2 | (bot.ambush) Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. |
| `bot.ambush.keep` | 90 | (bot.ambush) Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. |
| `bot.ambush.watch` | 900 | (bot.ambush) Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. |
| `bot.ambush.guardEvery` | 10 | (bot.ambush) Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. |
| `bot.reachGrow.from` | 300 | (bot.reachGrow) Portée d'attaque (Paul, 2026-12-15 : « trop loin » en fin de partie) : `bots.<difficulté>.reach` u de route, × (1 + `perMin` par minute après `from` s), sans limite après `freeAt` s. |
| `bot.reachGrow.perMin` | 0.1 | (bot.reachGrow) Portée d'attaque (Paul, 2026-12-15 : « trop loin » en fin de partie) : `bots.<difficulté>.reach` u de route, × (1 + `perMin` par minute après `from` s), sans limite après `freeAt` s. |
| `bot.reachGrow.freeAt` | 900 | (bot.reachGrow) Portée d'attaque (Paul, 2026-12-15 : « trop loin » en fin de partie) : `bots.<difficulté>.reach` u de route, × (1 + `perMin` par minute après `from` s), sans limite après `freeAt` s. |
| `bot.decap.enabled` | true | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.from` | 900 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.top` | 3 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.guard` | 700 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.minThreat` | 12 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.defendRatio` | 1 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.defendEvery` | 15 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.keepFief` | 3 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.leave` | 5 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |
| `bot.decap.retakeWait` | 300 | (bot.decap) Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château visé ou s'il est à moins de `guard` u de route de son propre château. Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il ne défend que son château et ses forts à moins de `guard` u de route de lui. Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio` × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les `defendEvery` s. Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon, ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. |

### `siege`

Siège : détruire ou capturer un bâtiment prend du temps, l'armée doit rester sur place (barre de progression visible de tous). Tant qu'une armée ennemie est sur le bâtiment (même engagée dans une bataille), la progression ne fait que monter. Sans aucun assiégeant pendant `decayGrace` s, elle redescend de `decayPerSecond` (part de la durée totale) par seconde ; elle reprend où elle en est si une armée revient. Champs : pas de siège, ils sont pillés. Vitesse proportionnelle à l'effectif n des assiégeants : vitesse = min(1, n / fullArmy)^sizeExponent. Durée = seconds / vitesse. Avec fullArmy 100 et l'exposant 0,78 : village 20 s à 100 hommes ou plus, ~2 min à 10 hommes (10^0,78 ≈ 6). Château : 40 s à 80 hommes ou plus.

| Clé | Valeur | Commentaire |
|---|---|---|
| `blocksSending` | true | Château assiégé (au moins une armée ennemie en siège dessus) : aucune armée n'en sort (renforts compris), et une de nos armées qui y rentre doit d'abord battre l'assiégeant. La réserve se remplit et le château tire. |

### `speed`

Multiplicateurs de vitesse par terrain (0 = infranchissable).

| Clé | Valeur | Commentaire |
|---|---|---|
| `base` | 58 |  |
| `plain` | 1 |  |
| `forest` | 0.6 |  |
| `mountain` | 0.4 |  |
| `ford` | 0.55 |  |

### `terrain`

| Clé | Valeur | Commentaire |
|---|---|---|
| `lakeShare` | 0.11 |  |
| `mountainShare` | 0.12 |  |
| `peakShare` | 0.04 |  |
| `forestMoisture` | 0.57 |  |
| `elevationScale` | 1100 |  |
| `moistureScale` | 650 |  |
| `rivers` | 6 |  |
| `riverWidth` | 34 |  |
| `minRiverLength` | 900 |  |
| `fordEvery` | 420 |  |
| `fordRadius` | 30 |  |

### `territory`

Territoire : chaque case appartient au bâtiment le plus influent (1 − distance / rayon). Sa propre zone : on y construit et on y voit tout.

| Clé | Valeur | Commentaire |
|---|---|---|
| `cell` | 50 | Taille des cases (unités). Recalcul seulement quand le territoire change (construction, destruction, prise, niveau de château, chantier achevé, élimination). |
| `spreadCache` | 4000 | Propagations gardées en mémoire (une par bâtiment, position et rayon) avant de tout vider. |

### `territory.terrainCost`

L'influence suit le terrain : elle se propage de case en case, un pas coûtant sa longueur × le coût du terrain traversé ; influence = 1 − coût / rayon. Infinity : bloquant (lacs et mer ne se franchissent qu'aux gués). Les rivières ne bloquent plus l'influence (Paul, 2026-12-12) : elles se traversent comme la plaine ; les colonnes, elles, ne les passent toujours qu'aux gués.

| Clé | Valeur | Commentaire |
|---|---|---|
| `plain` | 1 |  |
| `forest` | 1 |  |
| `mountain` | 1.5 |  |
| `peak` | Infinity |  |
| `river` | 1 |  |
| `ford` | 1 |  |
| `lake` | Infinity |  |

### `tickRate`

| Clé | Valeur | Commentaire |
|---|---|---|
| `tickRate` | 10 |  |

### `water`

Eau : infranchissable sauf aux gués. La génération relie par un gué chaque rive ou île d'au moins `minRegion` cases au reste de la carte, au passage le plus étroit ; les terres plus petites ne sont pas constructibles.

| Clé | Valeur | Commentaire |
|---|---|---|
| `minRegion` | 60 |  |
| `fordHalfWidth` | 1 | Demi-largeur d'un gué ajouté (en cases). |

### `world`

| Clé | Valeur | Commentaire |
|---|---|---|
| `size` | 3000 |  |
| `navCell` | 20 | Taille des cellules de la grille interne invisible (terrain, pathfinding). |

## Interface

### `battle`

Batailles : les armées au contact s'accrochent et perdent des soldats en continu ; deux armées égales se battent ~N s. Le résultat reste celui de la soustraction (la plus faible disparaît, la plus forte perd autant).

| Clé | Valeur | Commentaire |
|---|---|---|
| `summarySeconds` | 4 | Bilan affiché au-dessus du lieu (s) ; caché quand la carte est vue de plus loin que ce zoom. |
| `summaryMinZoom` | 0.45 |  |

### `bots`

| Clé | Valeur | Commentaire |
|---|---|---|
| `defaultCount` | 13 | Nombre de bots par défaut en partie locale (?bots=N dans l’URL) : 14 joueurs avec vous. |
| `debugLabels` | false | Affiche la personnalité au-dessus des châteaux des bots (?debug=0 pour masquer). |

### `buildings`

| Clé | Valeur | Commentaire |
|---|---|---|
| `field.radius` | 30 |  |
| `market.radius` | 26 |  |
| `tower.radius` | 17 |  |
| `town.radius` | 30 |  |
| `bourg.radius` | 31 |  |
| `ville.radius` | 36 |  |

### `camera`

| Clé | Valeur | Commentaire |
|---|---|---|
| `minFit` | 0.6 | Dézoom maximal : la carte entière occupe cette part du plus petit côté de l'écran (le reste : hors-carte). |
| `maxZoom` | 2.2 |  |
| `edgePadPx` | 160 | Le centre de la vue peut sortir de la carte de cette marge (pixels à l'écran), pour centrer un château du bord même quand un panneau le cache. |
| `outside` | 2761240 | Hors-carte : fond (table sous le parchemin), ombre portée de la carte (pixels à l'écran, opacité) et filet d'encre sur le bord de la carte (pixels à l'écran, opacité). |
| `shadowPx` | 18 |  |
| `shadowAlpha` | 0.35 |  |
| `framePx` | 1.5 |  |
| `frameColor` | 3878176 |  |
| `frameAlpha` | 0.9 |  |

### `carts`

Charrettes : chaque champ stocke son grain ; une charrette l'apporte au château ou village le plus proche, qui le paie en or.

| Clé | Valeur | Commentaire |
|---|---|---|
| `capacity` | 20 | Charge d'une charrette (or) ; elle part dès que le champ en a stocké autant. |

### `castleDefense`

Chaque château tire sur l'armée ennemie la plus proche à portée : dégâts fixes et faibles (N soldats par seconde, quel que soit son niveau). Pendant un siège complet il en tue au plus perSecond × siege.seconds.castle (60) : une armée nettement plus grosse l'emporte.

| Clé | Valeur | Commentaire |
|---|---|---|
| `range` | 230 |  |
| `perSecond` | 1.5 |  |

### `castles`

Châteaux supplémentaires (dans sa zone) : prix du 2e château, multiplié par `growth` à chaque château de plus.

| Clé | Valeur | Commentaire |
|---|---|---|
| `buildSeconds` | 60 | Un château acheté est d'abord un chantier (visible, attaquable, ne produit rien) pendant N s. Un chantier assiégé tombe comme un bâtiment ordinaire (durée de siège `siege.seconds.other`) et il est détruit. |
| `rebuildBan.radius` | 800 | (rebuildBan) Après la perte d'un château : pas de nouveau château à moins de `radius` de lui pendant `seconds` s. |

### `crowd`

Armées en « nuée de chevaliers » (rendu, `client/src/render/crowd.ts`). Une gélule debout pour `menPerPill` hommes, au plus `maxPills` par colonne ; au-delà, la nuée s'élargit (rayon ∝ √hommes). Gélule de `widthPx` × `heightPx` pixels à l'écran, × `nearScale` à partir du zoom `bigZoom`, sans rapetisser sous le zoom `minZoom`. Style (`style`) : « gelule » (la gélule seule), « chevalier » (casque et visière), « lancier » (chevalier et lance), « banniere » (chevaliers, un fanion pour `look.pennantEvery` gélules). Places sur une spirale d'angle d'or : rayon √(rang + 0,5) × `spacingPx`, aplatie en perspective (× `flatX` en largeur, × `flatY` en hauteur). Chaque gélule rejoint sa place avec un ressort de `lagMin` à `lagMax` par image à 60 images/s ; `lagFront` : part de ce facteur donnée par la place dans la nuée (l'avant part, l'arrière suit), le reste tiré au hasard. Flottement (`floatPx`, à la fréquence `floatHz`) au repos, en marche, en bataille ; en marche et en bataille, petit saut |sin(t × `bounce.speed`)| × `bounce.px` ; inclinaison `tilt` rad dans le sens de la marche ; `ease` : vitesse des changements d'allure. Ombre d'encre (`shadow`) sous chaque gélule. Le tri en profondeur est refait toutes les `sortEvery` images. Hors de vue (troupe estimée), opacité `fogAlpha`. Sous le zoom `diskZoom`, un disque plein de `diskPxPer100` × √(hommes / 100) pixels de rayon à l'écran, au moins `diskMinPx`. Traits d'encre des morts : `fallSeconds` s.

| Clé | Valeur | Commentaire |
|---|---|---|
| `menPerPill` | 1 |  |
| `maxPills` | 400 |  |
| `style` | 'chevalier' |  |
| `widthPx` | 7 |  |
| `heightPx` | 12 |  |
| `nearScale` | 1.4 |  |
| `bigZoom` | 0.8 |  |
| `minZoom` | 0.12 |  |
| `spacingPx` | 4.8 |  |
| `flatX` | 1.15 |  |
| `flatY` | 0.62 |  |
| `lagMin` | 0.04 |  |
| `lagMax` | 0.1 |  |
| `lagFront` | 0.6 |  |
| `tilt` | 0.12 |  |
| `ease` | 6 |  |
| `sortEvery` | 1 |  |
| `fogAlpha` | 0.6 |  |
| `diskZoom` | 0.16 |  |
| `diskPxPer100` | 9 |  |
| `diskMinPx` | 2.5 |  |
| `fallSeconds` | 6 |  |

### `crowd.bounce`

| Clé | Valeur | Commentaire |
|---|---|---|
| `px` | 1.1 |  |
| `speed` | 9 |  |

### `crowd.floatHz`

| Clé | Valeur | Commentaire |
|---|---|---|
| `idle` | 0.6 |  |
| `march` | 1.2 |  |
| `fight` | 3 |  |

### `crowd.floatPx`

| Clé | Valeur | Commentaire |
|---|---|---|
| `idle` | 0.25 |  |
| `march` | 0.4 |  |
| `fight` | 1.6 |  |

### `crowd.look`

| Clé | Valeur | Commentaire |
|---|---|---|
| `shades` | 8 |  |
| `tintJitter` | 0.08 |  |
| `outline` | '#3b2d20' |  |
| `outlinePx` | 0.75 |  |
| `highlight` | 0.28 |  |
| `helmet` | 0.55 |  |
| `visor` | 0.6 |  |
| `lancePx` | 6 |  |
| `pennantPx` | 7 |  |
| `pennantEvery` | 37 |  |

### `crowd.regiment`

Apparence : `shades` nuances par couleur, clarté et saturation ± `tintJitter` ; filet d'encre (`outline`, `outlinePx` pixels à l'écran) ; opacité du reflet, du casque (encre) et de la visière ; lance et fanion (hauteur au-dessus de la gélule, pixels). Régiment sur la route (rework « routes », docs/prototypes/regiments.html) : écart entre files et entre rangs (pixels à l'écran ; les rangs s'écartent assez pour couvrir la longueur du corps, `routes.body`), ressort vers la place (par image à 60 i/s), pas cadencé (rad/s, déphasage par rang, saut en pixels), inclinaison en marche, agitation en bataille, bannière (pixels). Au gué et hors route, rangs resserrés × `slowSqueeze`.

| Clé | Valeur | Commentaire |
|---|---|---|
| `maxPills` | 1000 |  |
| `colPx` | 5 |  |
| `rowPx` | 6 |  |
| `spring` | 0.22 |  |
| `cadence` | 8 |  |
| `rowPhase` | 0.55 |  |
| `bobPx` | 1 |  |
| `lean` | 0.05 |  |
| `slowSqueeze` | 0.8 |  |
| `fightHz` | 14 |  |
| `fightBobPx` | 0.8 |  |
| `fightLeanHz` | 11 |  |
| `fightLean` | 0.15 |  |
| `flag.offsetPx` | 2 |  |
| `flag.footPx` | 8 |  |
| `flag.polePx` | 24 |  |
| `flag.widthPx` | 10 |  |
| `flag.heightPx` | 7 |  |
| `flag.waveHz` | 6 |  |
| `flag.wavePx` | 1.5 |  |
| `melee.ringGap` | 4 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.lieuRing` | 26 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.spacing` | 4.6 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.squeeze` | 0.7 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.siegeRing` | 32 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.siegeArc` | 1.4 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.siegeSqueeze` | 0.75 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.circleR` | 4 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.circleSqueeze` | 0.8 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.circleStep` | 2.2 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `melee.frontArc` | 1.6 | (melee) Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`) quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui), les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. |
| `ambush.squash` | 0.72 | (ambush) Embuscade (`routes.ambush`) : les hommes, accroupis (hauteur × `squash`), plus sombres (couleur × `shade`), en rangs serrés (× `squeeze`) le long de la route, à côté d'elle ; une icône au-dessus (`iconPx` à l'écran). |
| `ambush.shade` | 0.62 | (ambush) Embuscade (`routes.ambush`) : les hommes, accroupis (hauteur × `squash`), plus sombres (couleur × `shade`), en rangs serrés (× `squeeze`) le long de la route, à côté d'elle ; une icône au-dessus (`iconPx` à l'écran). |
| `ambush.squeeze` | 0.75 | (ambush) Embuscade (`routes.ambush`) : les hommes, accroupis (hauteur × `squash`), plus sombres (couleur × `shade`), en rangs serrés (× `squeeze`) le long de la route, à côté d'elle ; une icône au-dessus (`iconPx` à l'écran). |
| `ambush.iconPx` | 9 | (ambush) Embuscade (`routes.ambush`) : les hommes, accroupis (hauteur × `squash`), plus sombres (couleur × `shade`), en rangs serrés (× `squeeze`) le long de la route, à côté d'elle ; une icône au-dessus (`iconPx` à l'écran). |
| `ambush.iconColor` | 5139258 | (ambush) Embuscade (`routes.ambush`) : les hommes, accroupis (hauteur × `squash`), plus sombres (couleur × `shade`), en rangs serrés (× `squeeze`) le long de la route, à côté d'elle ; une icône au-dessus (`iconPx` à l'écran). |

### `crowd.shadow`

| Clé | Valeur | Commentaire |
|---|---|---|
| `alpha` | 0.22 |  |
| `widthPx` | 7 |  |
| `heightPx` | 2.6 |  |

### `domination`

Victoire par domination : à partir de `powerFrom` min de jeu, un camp (joueur seul ou alliance de pacte) qui pèse au moins `powerShare` de la puissance de tous les royaumes en vie l'emporte.

| Clé | Valeur | Commentaire |
|---|---|---|
| `powerShare` | 0.5 |  |
| `powerFrom` | 12 |  |

### `fog`

Lisibilité : le macro visible, le micro caché.

| Clé | Valeur | Commentaire |
|---|---|---|
| `shade` | 0.24 | Opacité du voile hors vision (le terrain reste lisible). |
| `washRgb` | [226, 214, 188] | Couleur du voile (vélin pâle : les terres hors de vue s'effacent comme une esquisse, sans assombrir la carte) et variation de cette couleur par taches (0 à 255). |
| `washVary` | 18 |  |

### `hud`

Interface de la partie B (maquette validée par Paul, 2026-12-16, `docs/maquettes/interface-b.html`) : écran vide par défaut, panneaux de parchemin bordés de bois.

| Clé | Valeur | Commentaire |
|---|---|---|
| `speeds` | [0, 1, 2, 4] | Barre du haut à droite : pause (0) et vitesses de la partie locale. |
| `rankTop` | 3 | Classement compact : les `rankTop` premiers (par lieux), plus moi si je n'y suis pas. |
| `ring.pcts` | [25, 50, 75, 100] | (ring) Indicateur de la quantité courante (panneau contextuel, retour de jeu de Paul du 2026-12-17 : ce n'est plus le moyen principal de la régler) : arc de la part en % autour des hommes qui partiraient, rayon `outer` px, trait de `width` px. Un clic passe à la part suivante de `pcts`, la molette au-dessus règle de `hud.gauge.pctStep`. |
| `ring.outer` | 40 | (ring) Indicateur de la quantité courante (panneau contextuel, retour de jeu de Paul du 2026-12-17 : ce n'est plus le moyen principal de la régler) : arc de la part en % autour des hommes qui partiraient, rayon `outer` px, trait de `width` px. Un clic passe à la part suivante de `pcts`, la molette au-dessus règle de `hud.gauge.pctStep`. |
| `ring.width` | 9 | (ring) Indicateur de la quantité courante (panneau contextuel, retour de jeu de Paul du 2026-12-17 : ce n'est plus le moyen principal de la régler) : arc de la part en % autour des hommes qui partiraient, rayon `outer` px, trait de `width` px. Un clic passe à la part suivante de `pcts`, la molette au-dessus règle de `hud.gauge.pctStep`. |
| `gauge.pctStep` | 5 | (gauge) Jauge d'envoi (Paul, 2026-12-17) : clic droit maintenu sur une cible avec une sélection, la molette règle la quantité de `pctStep` % en `pctStep` % (d'un homme à la fois tant qu'il en part moins de `fineBelow`), lâcher envoie ; lâcher à plus de `cancelPx` px d'écran du point d'appui annule. Clic droit rapide : la dernière quantité. Au survol d'une cible, les hommes qui partiraient s'affichent au curseur (décalés de `offsetPx`). |
| `gauge.fineBelow` | 20 | (gauge) Jauge d'envoi (Paul, 2026-12-17) : clic droit maintenu sur une cible avec une sélection, la molette règle la quantité de `pctStep` % en `pctStep` % (d'un homme à la fois tant qu'il en part moins de `fineBelow`), lâcher envoie ; lâcher à plus de `cancelPx` px d'écran du point d'appui annule. Clic droit rapide : la dernière quantité. Au survol d'une cible, les hommes qui partiraient s'affichent au curseur (décalés de `offsetPx`). |
| `gauge.cancelPx` | 40 | (gauge) Jauge d'envoi (Paul, 2026-12-17) : clic droit maintenu sur une cible avec une sélection, la molette règle la quantité de `pctStep` % en `pctStep` % (d'un homme à la fois tant qu'il en part moins de `fineBelow`), lâcher envoie ; lâcher à plus de `cancelPx` px d'écran du point d'appui annule. Clic droit rapide : la dernière quantité. Au survol d'une cible, les hommes qui partiraient s'affichent au curseur (décalés de `offsetPx`). |
| `gauge.offsetPx` | 18 | (gauge) Jauge d'envoi (Paul, 2026-12-17) : clic droit maintenu sur une cible avec une sélection, la molette règle la quantité de `pctStep` % en `pctStep` % (d'un homme à la fois tant qu'il en part moins de `fineBelow`), lâcher envoie ; lâcher à plus de `cancelPx` px d'écran du point d'appui annule. Clic droit rapide : la dernière quantité. Au survol d'une cible, les hommes qui partiraient s'affichent au curseur (décalés de `offsetPx`). |
| `feed.max` | 4 | (feed) Fil des événements (bas gauche) : `max` lignes au plus, chacune s'efface seule en `seconds` s. Les alertes (haut centre : attaques, propositions, trahisons, trêves) : `alertMax` au plus. |
| `feed.seconds` | 8 | (feed) Fil des événements (bas gauche) : `max` lignes au plus, chacune s'efface seule en `seconds` s. Les alertes (haut centre : attaques, propositions, trahisons, trêves) : `alertMax` au plus. |
| `feed.alertMax` | 3 | (feed) Fil des événements (bas gauche) : `max` lignes au plus, chacune s'efface seule en `seconds` s. Les alertes (haut centre : attaques, propositions, trahisons, trêves) : `alertMax` au plus. |
| `radial.holdMs` | 300 | (radial) B3 : clic droit maintenu `holdMs` ms sans bouger (au-delà de 6 px, c'est la caméra) ni tourner la molette (c'est la jauge d'envoi), sur un carrefour : menu circulaire de rayon `r` (px), centre `inner` (lâcher dedans : annuler). |
| `radial.r` | 100 | (radial) B3 : clic droit maintenu `holdMs` ms sans bouger (au-delà de 6 px, c'est la caméra) ni tourner la molette (c'est la jauge d'envoi), sur un carrefour : menu circulaire de rayon `r` (px), centre `inner` (lâcher dedans : annuler). |
| `radial.inner` | 30 | (radial) B3 : clic droit maintenu `holdMs` ms sans bouger (au-delà de 6 px, c'est la caméra) ni tourner la molette (c'est la jauge d'envoi), sur un carrefour : menu circulaire de rayon `r` (px), centre `inner` (lâcher dedans : annuler). |
| `edgePan.enabled` | true | (edgePan) B3 : souris à moins de `px` du bord de l'écran, la caméra défile de `speed` px par ms. |
| `edgePan.px` | 14 | (edgePan) B3 : souris à moins de `px` du bord de l'écran, la caméra défile de `speed` px par ms. |
| `edgePan.speed` | 0.9 | (edgePan) B3 : souris à moins de `px` du bord de l'écran, la caméra défile de `speed` px par ms. |
| `hit.lieuPx` | 34 | (hit) B4 : zones de clic des forts et châteaux (au moins `lieuPx` px d'écran de rayon) et des armées (au moins `armyPx` px), et au moins `pad` × leur dessin : elles grandissent quand on dézoome. Chevauchement : le plus proche du curseur gagne. Les villages gardent `lieux.pick.minRadius`. |
| `hit.armyPx` | 26 | (hit) B4 : zones de clic des forts et châteaux (au moins `lieuPx` px d'écran de rayon) et des armées (au moins `armyPx` px), et au moins `pad` × leur dessin : elles grandissent quand on dézoome. Chevauchement : le plus proche du curseur gagne. Les villages gardent `lieux.pick.minRadius`. |
| `hit.pad` | 1.5 | (hit) B4 : zones de clic des forts et châteaux (au moins `lieuPx` px d'écran de rayon) et des armées (au moins `armyPx` px), et au moins `pad` × leur dessin : elles grandissent quand on dézoome. Chevauchement : le plus proche du curseur gagne. Les villages gardent `lieux.pick.minRadius`. |
| `paths.widthPx` | 5 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.inkPx` | 3 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.alpha` | 0.7 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.chevron` | 16774108 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.chevronGap` | 26 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.chevronSpeed` | 22 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.threatPx` | 7 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.threatInkPx` | 6 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.arrowPx` | 16 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.arrowBack` | 22 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `paths.threatReach` | 40 | (paths) B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et frontière soulignée de `borderPx` px. B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`), opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ; vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée `arrowBack` px avant la cible. |
| `names.font` | '"Segoe UI", "Noto Sans", "Helvetica Neue", Arial, sans-serif' |  |
| `names.ink` | 2759952 |  |
| `names.strokePx` | 5 |  |
| `names.alpha` | 0.95 |  |
| `names.mine` | 'Mon royaume' |  |
| `names.borderPx` | 4 |  |
| `minimapMargin` | 18 | Marge de la minicarte au coin bas droite (px). |

### `interp`

Affichage des armées entre deux vues (client seulement, 2026-12-15, bug des à-coups signalé par Paul) : on interpole sur une horloge de ticks lissée, pas sur l'heure d'arrivée des vues (qui arrivent par 1 ou 2 ticks, de façon irrégulière : une armée semblait buter toutes les 2 à 3 s). L'horloge avance au rythme mesuré des ticks (sur les `rateWindow` dernières vues), affichée `delayTicks` derrière la dernière vue, rattrape doucement son écart (`correctSeconds`) et saute si elle a plus de `snapTicks` de retard ou d'avance.

| Clé | Valeur | Commentaire |
|---|---|---|
| `delayTicks` | 1.5 |  |
| `rateWindow` | 16 |  |
| `correctSeconds` | 3 |  |
| `snapTicks` | 6 |  |

### `lieux.ban`

Ban (jouabilité 2b) : toutes les `every` s (le premier à la fin de la trêve), un château libre lève une colonne de `men` hommes qui ne sortent d'aucune garnison. Elle ne vise qu'un lieu neutre ou ennemi et se disperse `afterArrival` s après son arrivée devant lui, ou `lifeMax` s après son départ ; si elle prend le lieu, ses survivants y restent en garnison. Vue de tous et annoncée.

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | false |  |
| `every` | 240 |  |
| `men` | 100 |  |
| `afterArrival` | 90 |  |
| `lifeMax` | 150 |  |

### `lieux.desertion`

Désertion (Paul, 2026-12-11, changement 2) : hors bataille, un lieu possédé au-dessus de son plafond perd chaque seconde `perSecond` des hommes en trop (un renfort peut toujours dépasser le plafond, mais n'y reste pas).

| Clé | Valeur | Commentaire |
|---|---|---|
| `perSecond` | 0.01 |  |

### `lieux.encircle`

Interrupteurs `enabled` (rallye des villages, encerclement, désertion, remparts, caserne, mur, ban, engin, diplomatie) : toujours vrais dans la partie normale ; une partie personnalisée peut couper un système. Encerclement (jouabilité 2a) : un lieu dont la zone ne touche que des terres ennemies ne recrute plus et perd un homme toutes les `lossEvery` s ; les colonnes de son maître n'y entrent plus ; vide, il passe au royaume autour.

| Clé | Valeur | Commentaire |
|---|---|---|
| `lossEvery` | 3 |  |

### `lieux.engine`

Engin de siège (étape 4) : bâti dans un château à partir de `from` s de jeu (`cost` hommes de la garnison, `buildSeconds` s), un par château à la fois. Il part avec une colonne levée depuis ce château, si on le demande, et la ralentit (× `slow`). Visible de tous. À l'arrivée sur un lieu ennemi ou neutre, il abat tous ses remparts et tue `kill` de sa garnison avant la bataille, puis il est consommé ; détruit si sa colonne périt.

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | false |  |
| `from` | 600 |  |
| `cost` | 80 |  |
| `buildSeconds` | 45 |  |
| `slow` | 0.6 |  |
| `kill` | 0.3 |  |

### `lieux.guide`

Guide du début (client) : les `count` neutres les plus faciles à moins de `reach` u du château sont mis en évidence avec la consigne, jusqu'à `count` lieux pris ou `seconds` s de jeu.

| Clé | Valeur | Commentaire |
|---|---|---|
| `count` | 3 |  |
| `reach` | 700 |  |
| `seconds` | 240 |  |

### `lieux.ink`

Lieux dessinés (images de `client/public/lieux/`, affichage seulement) : plus grande dimension de l'image en rayons du lieu, par sorte, et point d'ancrage vertical (0 en haut, 1 en bas) posé sur le centre du lieu ; halo d'encre dessous (taille, décalage vers le bas en part de l'image, opacité) pour détacher le lieu du terrain. Lieux dessinés à l'encre (client, `render/lieuInk.ts`) : épaisseurs du trait (unités), trait fin du détail (au moins 0,6 px d'écran) et son opacité, zoom à partir duquel le détail fin est tracé.

| Clé | Valeur | Commentaire |
|---|---|---|
| `line` | 2.4 |  |
| `thin` | 1.4 |  |
| `hair` | 0.8 |  |
| `hairAlpha` | 0.55 |  |
| `fineZoom` | 0.35 |  |

### `lieux.kinds`

Par sorte : production (hommes/s, avant le facteur de fertilité ; 0 : ne produit pas), plafond (la production s'arrête au-delà ; un renfort peut le dépasser), garnison d'un lieu neutre (fixe, ne grossit pas), défense de base de la garnison, rayon d'influence (territoire).

| Clé | Valeur | Commentaire |
|---|---|---|
| `village.neutral` | 2 |  |
| `bourg.production` | 0.8 |  |
| `bourg.cap` | 100 |  |
| `bourg.neutral` | 25 |  |
| `bourg.defense` | 1.1 |  |
| `bourg.influence` | 320 |  |
| `bourg.slots` | 1 |  |
| `ville.production` | 1.2 |  |
| `ville.cap` | 160 |  |
| `ville.neutral` | 40 |  |
| `ville.defense` | 1.25 |  |
| `ville.influence` | 400 |  |
| `ville.slots` | 1 |  |
| `castle.neutral` | 0 |  |

### `lieux.observe`

Observation d'une partie personnalisée (client seulement, sans effet sur la partie) : vitesses proposées (0 : pause) ; panneau Stats rafraîchi toutes les `statsEvery` ms, recrues par minute mesurées sur les `rateWindow` dernières s de partie ; calques : trait de `linePx` px d'écran, cercles d'influence à `influenceAlpha`, lavis de la portée des bots à `reachAlpha`.

| Clé | Valeur | Commentaire |
|---|---|---|
| `speeds` | [0, 1, 2, 4, 8, 16] |  |
| `statsEvery` | 500 |  |
| `rateWindow` | 60 |  |
| `linePx` | 2 |  |
| `influenceAlpha` | 0.55 |  |
| `reachAlpha` | 0.12 |  |

### `lieux.pick`

Zone de clic d'un lieu (client, pixels d'écran) : son disque, au moins `minRadius` px, plus `tolerance` px autour ; et sa pastille de garnison, dessinée dessous (± `labelHalfWidth` px, jusqu'à `labelBelow` px sous le lieu).

| Clé | Valeur | Commentaire |
|---|---|---|
| `minRadius` | 14 |  |
| `tolerance` | 8 |  |
| `labelHalfWidth` | 24 |  |
| `labelBelow` | 32 |  |

### `lieux.raise`

Nouveau château (Paul, 2026-12-11) : après la trêve, un lieu de `kinds` (une ville depuis le 2026-12-14) devient un château. Coût pris dans sa garnison : `cost` + `perCastle` par château déjà tenu en plus du premier ; `buildSeconds` s de chantier (le lieu reste ce qu'il est ; pris avant la fin, le chantier est perdu). Un royaume qui n'a plus de château est éliminé : protéger ses arrières a un prix. D2 (Paul, 2026-12-11 ; adouci à 20 et 90 s le même jour) : + `perLost` par château perdu depuis le début de la partie, et aucun nouveau château pendant `lostWait` s après en avoir perdu un.

| Clé | Valeur | Commentaire |
|---|---|---|
| `buildSeconds` | 60 |  |
| `kinds` | ['ville'] |  |

### `lieux.rally`

Villages qui suivent leur seigneur (Paul, 2026-12-12) : un lieu de sorte `kinds` qui appartient à un royaume ne se prend plus en bataille (levée, ban et colonne refusés). Il suit le royaume dont un bourg, une ville ou un château (pas un autre village) a l'influence la plus forte sur lui, par le terrain : quand un royaume qui n'est ni son allié ni en paix avec lui le dépasse pendant `delay` s, le village passe à lui, vide, et sa garnison rentre en colonne au plus proche des lieux de son ancien maître. Un village neutre se prend encore par bataille. Pas pendant la trêve. Recalculé une fois par seconde.

| Clé | Valeur | Commentaire |
|---|---|---|
| `delay` | 10 |  |

### `lieux.replay`

L'accéléré de fin de partie (étape 5) : une image toutes les `every` s de jeu (maître de chaque lieu, territoire avec une case sur `stride`), rejouées en `seconds` s environ.

| Clé | Valeur | Commentaire |
|---|---|---|
| `seconds` | 20 |  |

### `lieux.reservoir`

Réservoirs (affichage seulement) : repérer d'un coup d'œil ses lieux les plus pleins. Sous chacun de ses lieux qui a au moins `markFrom` hommes, une tache de sa couleur qui dépasse le lieu de `markPer` u par racine d'homme (au plus `markMax` u, opacité `markAlpha`) ; chiffre de garnison agrandi d'un point par `labelStep` hommes (au plus `labelMax` points de plus) ; liste « Mes réservoirs » (touche R) de `listMax` lieux au plus.

| Clé | Valeur | Commentaire |
|---|---|---|
| `markFrom` | 4 |  |
| `markPer` | 3.6 |  |
| `markMax` | 44 |  |
| `markAlpha` | 0.3 |  |
| `labelStep` | 20 |  |
| `labelMax` | 6 |  |
| `listMax` | 40 |  |

### `lieux.roadDraw`

Dessin des routes (client) : axe des bandes de route simplifié (écart toléré `simplify` cellule) puis lissé `smooth` fois (Chaikin) ; bouts de moins de `minCells` cellules non dessinés.

| Clé | Valeur | Commentaire |
|---|---|---|
| `smooth` | 3 |  |
| `minCells` | 3 |  |
| `simplify` | 0.9 |  |

### `lieux.send`

Envoi (client) : pas de Maj + molette, en points de pourcentage ; choix de tous ses lieux d'une ou plusieurs sortes (bouton ou touche ; Maj ajoute la sorte au choix, ou l'en retire si tous y sont déjà). Point 3 : une part par sorte dans le panneau « Envoi » ; jusqu'à `maxTargets` cibles (Maj + clic droit), réparties selon `split` par défaut (`shares` : parts réglables, égales au départ ; `nearest` : chaque source à la cible la plus proche).

| Clé | Valeur | Commentaire |
|---|---|---|
| `wheelStep` | 5 |  |
| `maxTargets` | 3 |  |
| `split` | 'shares' |  |
| `groups[].name` | 'Châteaux' |  |
| `groups[].key` | 'KeyB' |  |
| `groups[].kinds` | ['castle'] |  |

### `lieux.sprites`

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | false |  |
| `castle` | 3.2 |  |
| `village` | 2.6 |  |
| `bourg` | 2.8 |  |
| `ville` | 3.2 |  |
| `anchorY` | 0.6 |  |
| `haloScale` | 1.1 |  |
| `haloDrop` | 0.02 |  |
| `haloAlpha` | 0.55 |  |

### `lieux.structures`

Aménagements (étape 3), payés en hommes pris dans la garnison du lieu, actifs après `buildSeconds` s de chantier. Un par emplacement (`kinds.*.slots`), une seule fois chaque sorte par lieu ; un nouvel aménagement remplace l'ancien. Remparts : niveaux 1 puis 2 (coût et défense de chaque niveau ; la défense du lieu reste plafonnée à `defenseCap`). Caserne : production × `production` (la tour de guet a été retirée, Paul 2026-12-12). Un lieu pris perd un niveau de chaque aménagement (un chantier en cours est perdu).

| Clé | Valeur | Commentaire |
|---|---|---|
| `buildSeconds` | 20 |  |
| `remparts.enabled` | false |  |
| `remparts.cost` | [30, 60] |  |
| `remparts.defense` | [1.3, 1.6] |  |
| `caserne.enabled` | false |  |
| `caserne.cost` | 40 |  |
| `caserne.production` | 1.5 |  |

### `lieux.threat`

Interface seulement (passage UI, aucune règle) : un royaume est marqué « En guerre » avec moi si l'un de nous a attaqué l'autre depuis moins de `warSeconds` s ; liseré de relation sur la carte (pixels à l'écran : épaisseur, tiret, vide) ; annonce d'une proposition reçue affichée `offerToastSeconds` s au plus. Menaces sur mes lieux (client, affichage seulement : rien que ce qu'on voit). Une colonne ennemie vue menace un de mes lieux si elle l'attaque, ou si elle marche vers lui (cap mesuré sur `headingSeconds` s, à `coneDeg` degrés près ou en le frôlant) et l'atteint en `seconds` s au plus à son allure, ou si, arrêtée, elle est à moins de `near` u. Allure en dessous de `minSpeed` u/s : arrêtée.

| Clé | Valeur | Commentaire |
|---|---|---|
| `seconds` | 60 |  |
| `coneDeg` | 20 |  |
| `near` | 220 |  |
| `headingSeconds` | 2 |  |
| `minSpeed` | 4 |  |

### `lieux.ui`

| Clé | Valeur | Commentaire |
|---|---|---|
| `warSeconds` | 180 |  |
| `relationPx` | 4 |  |
| `relationDash` | 10 |  |
| `relationGap` | 7 |  |
| `warTickLen` | 11 |  |
| `warTickGap` | 9 |  |
| `warTickPx` | 2.2 |  |
| `offerToastSeconds` | 20 |  |

### `lieux.wall`

Mur de frontière (décision de Paul, 2026-12-12 ; remplace la palissade et la tour de guet). On le peint le long de sa frontière d'influence : des cases du territoire (50 u) à soi qui touchent par un côté une terre qui n'est pas à soi, d'un seul tenant, de `minCells` à `maxCells` cases, pas déjà murées. Prix : `menPerCell` hommes par case, pris dans ses lieux hors bataille à moins de `payReach` u du mur, du plus proche au plus lointain. `buildSeconds` s de chantier sans effet. Achevé : personne ne le franchit, ni son maître ni ses alliés (leurs chemins le contournent, une colonne sans autre chemin rentre au plus proche des siens), et l'influence des autres royaumes ne passe pas ses cases (ce qui est derrière reste à son maître). Une colonne d'un autre royaume qui l'atteint ouvre une brèche : la case touchée et ses voisines murées (`breachRadius`), chacune de solidité `solidity` × son prix ; `breachRate` points par seconde, un homme perdu par point. Les chemins des autres le comptent comme `enemyPathSeconds` s de marche (ils le contournent si c'est plus court). Son maître le rase quand il veut, gratuitement. Une case qui n'est plus à son maître s'écroule. Les cellules de navigation bloquées : celles qui touchent une case murée agrandie de `navPad` u (pas de fente en diagonale). `brush` : rayon du pinceau (u). `smallAvoid` (P1, décision de Paul du 2026-12-14) : une colonne trop petite pour percer le mur là où elle le toucherait (ses hommes ne dépassent pas les points de la brèche) le compte comme infranchissable : elle le contourne, sinon elle s'arrête à son pied et cherche de nouveau un chemin toutes les `stopRepath` s.

| Clé | Valeur | Commentaire |
|---|---|---|
| `enabled` | false |  |
| `menPerCell` | 5 |  |
| `minCells` | 2 |  |
| `maxCells` | 24 |  |
| `payReach` | 900 |  |
| `buildSeconds` | 30 |  |
| `solidity` | 4 |  |
| `breachRate` | 3 |  |
| `breachRadius` | 1 |  |
| `enemyPathSeconds` | 60 |  |
| `navPad` | 10 |  |
| `brush` | 70 |  |
| `smallAvoid` | true |  |
| `stopRepath` | 5 |  |

### `mapSize`

Carte pour 20 joueurs : même densité de royaumes qu'avant à 49 (distance moyenne entre voisins ≈ taille / √joueurs : 3000 / √20 ≈ 671 contre 4800 / √49 ≈ 686). Neutres et ressources réduits en proportion. Taille de la carte (menu) : de `min` à `max` u. Équilibrée : 2 × marge + √joueurs × `balancedSpacing` ; au plus serré, `minSpacing` (sous lui, les châteaux ne tiennent plus). Densité affichée d'après la distance moyenne de chaque château à son plus proche voisin : « Serré » sous `tight`, « Espacé » au-delà de `loose`. Cartes agrandies pour laisser la place aux villes libres entre les royaumes (espacement 900 contre 581 avant : 3800 u à 14 joueurs sur un continent, contre 2600).

| Clé | Valeur | Commentaire |
|---|---|---|
| `density.tight` | 740 |  |
| `density.loose` | 1000 |  |

### `pacts`

Pactes entre royaumes : pas d'attaque entre alliés, vision partagée.

| Clé | Valeur | Commentaire |
|---|---|---|
| `maxMembers` | 3 | Seigneurs au plus dans une même alliance. |
| `offerSeconds` | 60 | Durée de validité d'une proposition (s). |

### `placement`

Placement : les villes libres sont visibles ; chacun peut déplacer son château à moins de `moveRadius` de son emplacement de départ (celui de l'aperçu du menu) pour se rapprocher des villes qu'il vise.

| Clé | Valeur | Commentaire |
|---|---|---|
| `neutralClearance` | 260 | Distance minimale entre un château et une ville libre. |
| `moveRadius` | 400 |  |

### `politics`

Carte politique : affichage du territoire (calculé par la simulation, voir `territory`).

| Clé | Valeur | Commentaire |
|---|---|---|
| `alpha` | 0.2 | Tache d'encre de chaque royaume. Opacité du lavis au cœur de la zone (et de la bordure sur la minimap). |
| `bleedU` | 22 | Encre qui bave au-delà du trait : largeur (u), flou (pixels de texture), opacité. |
| `bleedBlur` | 3 |  |
| `bleedAlpha` | 0.3 |  |
| `bandU` | 90 | Aquarelle le long de la frontière, à l'intérieur : largeur (unités du monde), opacité cumulée au bord en `bandSteps` passes de plus en plus étroites (la couleur s'estompe vers l'intérieur) ; filet de pigment plus soutenu au bord (opacité, part de la largeur) ; motif héraldique peint sur cette part de la largeur. |
| `bandAlpha` | 0.4 |  |
| `bandSteps` | 7 |  |
| `edgeAlpha` | 0.45 |  |
| `edgePart` | 0.12 |  |
| `patternPart` | 0.45 |  |
| `grainTile` | 128 | Grain du papier qui retire du pigment (tuile en pixels de texture, opacité retirée au plus). |
| `grainAlpha` | 0.35 |  |
| `holeMaxCells` | 80 | Encre qui coule : à chaque changement du territoire, l'encre part des lieux qui ont changé de main et recouvre les cases gagnées (ou se retire des cases perdues). Vitesse du front (u/s), retard au plus (s), bord du front bruité (échelle et amplitude du bruit, u), état des cases lu à travers une déformation (échelle, amplitude, u) pour que rien ne suive la grille. Derrière le front, sur les cases gagnées, l'encre est humide : teinte du royaume assombrie (× wetDark, opacité wetAlpha), puis elle sèche en `drySeconds` (plus ou moins vite par flaques de `poolU` u) jusqu'à la tache d'encre. Filet foncé du front (largeur u, assombrissement) et trait d'encre sur le front (demi-largeur u). Opacité de la carte politique selon le zoom : pleine jusqu'à `fromZoom`, puis − `perZoom` par unité de zoom, jamais sous `min` (les taches d'encre restent lisibles de près). Trous enclavés montrés comme au royaume qui les entoure (affichage seulement) : au plus ce nombre de cases. |
| `wobbleU` | 7 | Tremblé de la plume sur les frontières : amplitude (u), échelle du bruit (u), graine. |
| `wobbleScale` | 90 |  |
| `wobbleSeed` | 1789 |  |
| `border` | 0.75 |  |
| `minimapAlpha` | 0.3 |  |
| `borderPx` | 2 | Frontières (pixels à l'écran) : liseré du royaume, trait d'encre de la frontière exacte (épaisseur, opacité). |
| `inkPx` | 1.6 |  |
| `inkAlpha` | 0.85 |  |
| `subBorderPx` | 1 | Sous-frontières entre les sous-zones de deux châteaux d'un même royaume : pointillé d'encre fin (pixels à l'écran : épaisseur, tiret, vide ; opacité), masqué sous ce zoom (vue très lointaine). |
| `subBorderDash` | 5 |  |
| `subBorderGap` | 5 |  |
| `subBorderAlpha` | 0.45 |  |
| `subBorderMinZoom` | 0.2 |  |
| `takeawayFill` | 0.16 | Survol d'un château ou d'un village : ce qui partirait avec lui (remplissage, contour, anneau des bâtiments). |
| `takeawayLine` | 0.85 |  |
| `previewEvery` | 0.05 | Aperçu de construction : cases gagnées recalculées au plus toutes les N s quand la souris bouge. |
| `nameMinPx` | 12 | Nom du royaume au centre de sa zone (pixels à l'écran), selon sa puissance relative au plus fort. |
| `nameMaxPx` | 34 |  |
| `nameHideZoom` | 0.6 | Au-delà de ce zoom (vue rapprochée), les noms de royaume s'effacent. |
| `nameFit` | [1, 0.85, 0.7] | Tailles essayées (part de la taille selon la puissance) pour qu'un nom tienne entièrement dans sa zone ; s'il ne tient à aucune, la taille où il en couvre le plus. |

### `politics.filigree`

Mon royaume : filigrane de copiste à l'intérieur de ma frontière (pixels à l'écran : retrait, épaisseur, tiret, vide ; couleurs vermillon et bleu).

| Clé | Valeur | Commentaire |
|---|---|---|
| `red` | 11022364 |  |
| `redInsetPx` | 4 |  |
| `redPx` | 1.6 |  |
| `redDashPx` | 7 |  |
| `redGapPx` | 4 |  |
| `blue` | 2964078 |  |
| `blueInsetPx` | 8.5 |  |
| `bluePx` | 2.6 |  |
| `blueGapPx` | 7 |  |

### `politics.flow`

| Clé | Valeur | Commentaire |
|---|---|---|
| `speedU` | 420 |  |
| `maxDelay` | 4 |  |
| `noiseU` | 140 |  |
| `noiseAmpU` | 160 |  |
| `warpU` | 150 |  |
| `warpAmpU` | 70 |  |
| `drySeconds` | 6 |  |
| `wetDark` | 0.55 |  |
| `wetAlpha` | 0.78 |  |
| `poolU` | 80 |  |
| `rimU` | 30 |  |
| `rimDark` | 0.35 |  |
| `lineU` | 6 |  |

### `politics.zoomFade`

| Clé | Valeur | Commentaire |
|---|---|---|
| `fromZoom` | 0.3 |  |
| `perZoom` | 1.6 |  |
| `min` | 0.65 |  |

### `resources`

Ressources spéciales : points uniques, visibles dès le départ, exploités en y posant un champ dans sa zone.

| Clé | Valeur | Commentaire |
|---|---|---|
| `perPlayers` | 3 | Une ressource pour N joueurs (au moins `min`), espacées d'au moins `spacing`. |
| `min` | 3 |  |
| `spacing` | 600 |  |
| `snap` | 40 | Un champ posé à moins de N du point l'exploite. |
| `gold.yield` | 3.5 | (gold) Filon d'or (près des montagnes) : grain fixe (or/s), indépendant de la fertilité, charrettes de N × la charge. |
| `gold.cartLoad` | 3 | (gold) Filon d'or (près des montagnes) : grain fixe (or/s), indépendant de la fertilité, charrettes de N × la charge. |
| `fish.income` | 2 | (fish) Pêcherie (rive d'un lac) : revenu continu, sans charrette, ne brûle pas. |

### `routes`

Rework « routes et régiments » (docs/rework-routes.md, Paul 2026-12-14). Le réseau de routes est généré avec la carte ; au-dessus de `offroadMax` hommes, une armée suit les routes (plus court chemin, en temps de marche) ; en dessous, elle peut aller hors route. Vitesses : `speed.base` × la taille (`army.speedBySize`) × le facteur de ce qu'elle foule (`speed` ci-dessous ; hors route, aussi × le terrain). Une armée par bâtiment militaire (Paul, 2026-12-15) : chaque fort et le château ont au plus une armée dehors (limite : forts + 1) ; elle porte sa bannière et libère sa place en mourant ou en entrant dans un de ses forts ou son château. Une levée envoie au moins `minArmy` hommes. Échelle des effectifs (Paul, 2026-12-15) : 1 homme vaut 5 hommes d'avant.

| Clé | Valeur | Commentaire |
|---|---|---|
| `speed.ford` | 0.45 |  |
| `bridges.burn` | 35 | (bridges) Ponts (étape 3) : on brûle un pont dans sa vision ; il reste fermé `burn` s, ne se rebrûle pas avant `cooldown` s (depuis l'incendie) et le joueur ne brûle plus rien pendant `playerCooldown` s. Les armées et les charrettes dont la route y passait la recalculent ; sans route, elles s'arrêtent. `enabled: false` (Paul, 2026-12-15) : on ne brûle plus les ponts (ordre refusé, bots qui ne le tentent plus). |
| `bridges.cooldown` | 60 | (bridges) Ponts (étape 3) : on brûle un pont dans sa vision ; il reste fermé `burn` s, ne se rebrûle pas avant `cooldown` s (depuis l'incendie) et le joueur ne brûle plus rien pendant `playerCooldown` s. Les armées et les charrettes dont la route y passait la recalculent ; sans route, elles s'arrêtent. `enabled: false` (Paul, 2026-12-15) : on ne brûle plus les ponts (ordre refusé, bots qui ne le tentent plus). |
| `bridges.playerCooldown` | 45 | (bridges) Ponts (étape 3) : on brûle un pont dans sa vision ; il reste fermé `burn` s, ne se rebrûle pas avant `cooldown` s (depuis l'incendie) et le joueur ne brûle plus rien pendant `playerCooldown` s. Les armées et les charrettes dont la route y passait la recalculent ; sans route, elles s'arrêtent. `enabled: false` (Paul, 2026-12-15) : on ne brûle plus les ponts (ordre refusé, bots qui ne le tentent plus). |
| `look.width` | 14 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fill` | 14075036 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.edgeWidth` | 19 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.edge` | 9071172 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.edgeAlpha` | 0.55 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.centerWidth` | 1.5 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.center` | 11901546 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.dash` | 6 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.gap` | 8 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.bridgeWidth` | 24 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.bridgeOver` | 12 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.plank` | 6 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.deck` | 9071172 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.plankLine` | 7164466 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.rail` | 5126692 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fordWidth` | 16 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fordBed` | 13154710 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.stoneEvery` | 11 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.stone` | [5, 3.2] | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.stoneColor` | 11115647 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.routeWidthPx` | 2.5 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.routeDashPx` | 4 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.routeGapPx` | 8 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.routeDotPx` | 4 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.routeAlpha` | 0.55 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.routeAlphaChosen` | 0.85 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.supplyWidth` | 0.45 | Ravitaillement : trajet d'une colonne de renfort (largeur × `supplyWidth`, tirets courts), bannière × `supplyFlag`. |
| `look.supplyDashPx` | 2 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.supplyGapPx` | 5 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.supplyFlag` | 0.7 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.previewWidthPx` | 3.5 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.previewDashPx` | 9 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.previewGapPx` | 6 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fronts.out` | 34 | (look.fronts) Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). |
| `look.fronts.in` | 1.05 | (look.fronts) Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). |
| `look.fronts.width` | 2.5 | (look.fronts) Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). |
| `look.fronts.head` | 11 | (look.fronts) Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). |
| `look.fronts.alpha` | 0.85 | (look.fronts) Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). |
| `look.fronts.pulse` | 0.06 | (look.fronts) Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). |
| `look.fronts.dust` | 0.22 | (look.fronts) Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). |
| `look.nodePickPx` | 14 | Un clic droit à moins de ce rayon (pixels à l'écran) d'un carrefour le vise ; plus loin, le point du terrain. |
| `look.bridgePickPx` | 16 | Combat (étape 2) : flèche (`arrowLen` u, partie de `arrowTop` u au-dessus du fort, arc de `arrowArc` u), flammes et fumée d'un village pillé, réticule rouge sur mes lieux visés, portée de tir et fief du fort choisi ; épaisseurs en pixels, de loin comme au zoom `minZoom`. Étape 3 : un clic droit à moins de `bridgePickPx` pixels d'un pont le vise ; pont brûlé (tablier `burnt`, flammes) ; charrette (`cart` u de long, bois `cartWood`, roues `cartWheel`, cheval `cartHorse`). |
| `look.burnt` | 4010022 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.cart` | 14 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.cartWood` | 8018486 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.cartWheel` | 3813154 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.cartHorse` | 7031342 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.army.flagScale` | 1.4 | (look.army) Une armée par fort ou château (Paul, 2026-12-15) : sa bannière flotte au faîte du donjon, à la place du fanion du dessin, × `flagScale` celle d'un régiment ; déserteurs (au plus `max` à l'écran, `speed` u/s, s'effacent en `seconds` s). |
| `look.army.desert.max` | 300 | (look.army) Une armée par fort ou château (Paul, 2026-12-15) : sa bannière flotte au faîte du donjon, à la place du fanion du dessin, × `flagScale` celle d'un régiment ; déserteurs (au plus `max` à l'écran, `speed` u/s, s'effacent en `seconds` s). |
| `look.army.desert.speed` | 26 | (look.army) Une armée par fort ou château (Paul, 2026-12-15) : sa bannière flotte au faîte du donjon, à la place du fanion du dessin, × `flagScale` celle d'un régiment ; déserteurs (au plus `max` à l'écran, `speed` u/s, s'effacent en `seconds` s). |
| `look.army.desert.seconds` | 3.5 | (look.army) Une armée par fort ou château (Paul, 2026-12-15) : sa bannière flotte au faîte du donjon, à la place du fanion du dessin, × `flagScale` celle d'un régiment ; déserteurs (au plus `max` à l'écran, `speed` u/s, s'effacent en `seconds` s). |
| `look.army.desert.color` | 10129796 | (look.army) Une armée par fort ou château (Paul, 2026-12-15) : sa bannière flotte au faîte du donjon, à la place du fanion du dessin, × `flagScale` celle d'un régiment ; déserteurs (au plus `max` à l'écran, `speed` u/s, s'effacent en `seconds` s). |
| `look.army.trace.every` | 0.3 | (look.army.trace) Traces d'une armée lente (Paul, 2026-12-15) : toutes les `every` s, au gué un rond dans l'eau (`ford`, qui s'élargit de `rippleSpeed` u/s), hors route deux empreintes (`dust`) ; elles s'effacent en `seconds` s, `max` à l'écran. Son pas y est plus court et plus lent (× la vitesse du tronçon, `routes.speed`). |
| `look.army.trace.seconds` | 3 | (look.army.trace) Traces d'une armée lente (Paul, 2026-12-15) : toutes les `every` s, au gué un rond dans l'eau (`ford`, qui s'élargit de `rippleSpeed` u/s), hors route deux empreintes (`dust`) ; elles s'effacent en `seconds` s, `max` à l'écran. Son pas y est plus court et plus lent (× la vitesse du tronçon, `routes.speed`). |
| `look.army.trace.max` | 400 | (look.army.trace) Traces d'une armée lente (Paul, 2026-12-15) : toutes les `every` s, au gué un rond dans l'eau (`ford`, qui s'élargit de `rippleSpeed` u/s), hors route deux empreintes (`dust`) ; elles s'effacent en `seconds` s, `max` à l'écran. Son pas y est plus court et plus lent (× la vitesse du tronçon, `routes.speed`). |
| `look.army.trace.rippleSpeed` | 7 | (look.army.trace) Traces d'une armée lente (Paul, 2026-12-15) : toutes les `every` s, au gué un rond dans l'eau (`ford`, qui s'élargit de `rippleSpeed` u/s), hors route deux empreintes (`dust`) ; elles s'effacent en `seconds` s, `max` à l'écran. Son pas y est plus court et plus lent (× la vitesse du tronçon, `routes.speed`). |
| `look.army.trace.ford` | 15267064 | (look.army.trace) Traces d'une armée lente (Paul, 2026-12-15) : toutes les `every` s, au gué un rond dans l'eau (`ford`, qui s'élargit de `rippleSpeed` u/s), hors route deux empreintes (`dust`) ; elles s'effacent en `seconds` s, `max` à l'écran. Son pas y est plus court et plus lent (× la vitesse du tronçon, `routes.speed`). |
| `look.army.trace.dust` | 7033398 | (look.army.trace) Traces d'une armée lente (Paul, 2026-12-15) : toutes les `every` s, au gué un rond dans l'eau (`ford`, qui s'élargit de `rippleSpeed` u/s), hors route deux empreintes (`dust`) ; elles s'effacent en `seconds` s, `max` à l'écran. Son pas y est plus court et plus lent (× la vitesse du tronçon, `routes.speed`). |
| `look.waitCart.dx` | 1.2 | (look.waitCart) Village dont le fort ou le château est plein (il ne produit rien) : dessiné en `color`, opacité `alpha`. Village à moi dont le fort ou le château est plein (A4, remplace le grisage) : une charrette arrêtée à côté de lui (`dx`, `dy` × son rayon, × `scale` une charrette), vue de moi seul. Village neutre qui se rallie : sa couleur passe du neutre à celle du royaume, et un arc fin (`joinRing` u au-delà de son rayon) se remplit. |
| `look.waitCart.dy` | 0.5 | (look.waitCart) Village dont le fort ou le château est plein (il ne produit rien) : dessiné en `color`, opacité `alpha`. Village à moi dont le fort ou le château est plein (A4, remplace le grisage) : une charrette arrêtée à côté de lui (`dx`, `dy` × son rayon, × `scale` une charrette), vue de moi seul. Village neutre qui se rallie : sa couleur passe du neutre à celle du royaume, et un arc fin (`joinRing` u au-delà de son rayon) se remplit. |
| `look.waitCart.scale` | 0.8 | (look.waitCart) Village dont le fort ou le château est plein (il ne produit rien) : dessiné en `color`, opacité `alpha`. Village à moi dont le fort ou le château est plein (A4, remplace le grisage) : une charrette arrêtée à côté de lui (`dx`, `dy` × son rayon, × `scale` une charrette), vue de moi seul. Village neutre qui se rallie : sa couleur passe du neutre à celle du royaume, et un arc fin (`joinRing` u au-delà de son rayon) se remplit. |
| `look.waitCart.alpha` | 0.85 | (look.waitCart) Village dont le fort ou le château est plein (il ne produit rien) : dessiné en `color`, opacité `alpha`. Village à moi dont le fort ou le château est plein (A4, remplace le grisage) : une charrette arrêtée à côté de lui (`dx`, `dy` × son rayon, × `scale` une charrette), vue de moi seul. Village neutre qui se rallie : sa couleur passe du neutre à celle du royaume, et un arc fin (`joinRing` u au-delà de son rayon) se remplit. |
| `look.joinRing` | 9 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.arrowLen` | 10 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.arrowTop` | 26 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.arrowArc` | 55 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.flame` | 16094760 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.smoke` | 5918792 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.reticle` | 13114910 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.range` | 2775208 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.fief` | 15910986 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |
| `look.fx.minZoom` | 0.4 | (look) Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ; pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. |

### `siege`

Siège : détruire ou capturer un bâtiment prend du temps, l'armée doit rester sur place (barre de progression visible de tous). Tant qu'une armée ennemie est sur le bâtiment (même engagée dans une bataille), la progression ne fait que monter. Sans aucun assiégeant pendant `decayGrace` s, elle redescend de `decayPerSecond` (part de la durée totale) par seconde ; elle reprend où elle en est si une armée revient. Champs : pas de siège, ils sont pillés. Vitesse proportionnelle à l'effectif n des assiégeants : vitesse = min(1, n / fullArmy)^sizeExponent. Durée = seconds / vitesse. Avec fullArmy 100 et l'exposant 0,78 : village 20 s à 100 hommes ou plus, ~2 min à 10 hommes (10^0,78 ≈ 6). Château : 40 s à 80 hommes ou plus.

| Clé | Valeur | Commentaire |
|---|---|---|
| `seconds.castle` | 40 |  |
| `seconds.village` | 20 |  |
| `fullArmy.village` | 100 |  |
| `smallAlert` | 15 | Siège mené par moins de N soldats : alerte discrète (petit message gris, sans son ni gros bandeau). |
| `alertGroupSeconds` | 8 | Les alertes de même nature arrivées à moins de N s d'intervalle sont regroupées (« 3 villages assiégés »). |

### `sound`

Puissance estimée (classement) : soldats + revenu + niveaux des châteaux, arrondie pour les autres. Effets sonores (client, fichiers dans client/public/sfx). Volume et coupure : barre du haut (touche M), mémorisés.

| Clé | Valeur | Commentaire |
|---|---|---|
| `defaultVolume` | 0.6 | Volume général au premier lancement (0 à 1). |
| `maxVoices` | 6 | Sons ponctuels joués en même temps, au plus (boucles de bataille et de marche à part). Au-delà, un son plus important coupe le moins important en cours ; sinon le nouveau n'est pas joué. |
| `maxSame` | 2 | Un même son : au plus `maxSame` exemplaires à la fois, et pas deux départs à moins de `sameGapMs` ms. |
| `sameGapMs` | 160 |  |
| `pitchJitter` | 0.07 | Vitesse de lecture tirée dans 1 ± `pitchJitter` (évite la répétition à l'identique). |
| `alarmGapSeconds` | 25 | Cloche d'alarme : au plus une fois toutes les `alarmGapSeconds` s pour un même lieu. |
| `hoverGapMs` | 120 | Survol d'un bouton : au plus un son toutes les `hoverGapMs` ms. |

### `sound.battleLoop`

Boucle de mêlée : jouée tant qu'une bataille est à portée d'oreille (mêmes règles), volume `gain` × proximité ; fondu de `fadeMs` ms. Chocs d'armes au hasard pendant ce temps, un toutes les `clashEvery` s (intervalle), dont une part `arrowShare` de flèches quand une garnison se défend.

| Clé | Valeur | Commentaire |
|---|---|---|
| `gain` | 0.32 |  |
| `fadeMs` | 500 |  |
| `clashEvery` | [0.8, 2.2] |  |
| `clashGain` | 0.55 |  |
| `arrowShare` | 0.35 |  |

### `sound.marchLoop`

Boucle de marche : tant qu'une de mes colonnes marche dans l'écran.

| Clé | Valeur | Commentaire |
|---|---|---|
| `gain` | 0.12 |  |
| `fadeMs` | 600 |  |

### `sound.nearby`

Ce qui arrive aux autres royaumes ne s'entend que dans l'écran (plus `marginPx` pixels autour) et si le zoom est d'au moins `minZoom` ; volume ×`othersGain`, de 1 au centre de l'écran à `edgeGain` au bord, réduit en dessous du zoom `fullZoom`. Ce qui me touche (mes lieux, mes colonnes, ma diplomatie) s'entend partout.

| Clé | Valeur | Commentaire |
|---|---|---|
| `marginPx` | 120 |  |
| `minZoom` | 0.22 |  |
| `fullZoom` | 0.6 |  |
| `edgeGain` | 0.35 |  |
| `othersGain` | 0.7 |  |

### `sound.sounds`

Volume de base (0 à 1) et importance (0 à 3, pour la limite de sons simultanés) de chaque son.

| Clé | Valeur | Commentaire |
|---|---|---|
| `ui_click` | [0.45, 0] |  |
| `ui_hover` | [0.15, 0] |  |
| `ui_confirm` | [0.5, 1] |  |
| `ui_cancel` | [0.45, 1] |  |
| `ui_error` | [0.5, 1] |  |
| `ui_panel_open` | [0.4, 0] |  |
| `ui_panel_close` | [0.4, 0] |  |
| `ui_select_unit` | [0.45, 1] |  |
| `ui_notification` | [0.5, 1] |  |
| `ui_scroll_open` | [0.6, 2] |  |
| `ui_coins` | [0.5, 1] |  |
| `castle_placed` | [0.7, 2] |  |
| `castle_captured` | [0.85, 3] |  |
| `village_captured` | [0.6, 2] |  |
| `bell_alarm` | [0.75, 3] |  |
| `horn_war` | [0.75, 3] |  |
| `troops_send` | [0.55, 1] |  |
| `troops_arrive` | [0.5, 1] |  |
| `troops_recruited` | [0.5, 1] |  |
| `sword_clash_1` | [0.5, 1] |  |
| `sword_clash_2` | [0.5, 1] |  |
| `sword_clash_3` | [0.5, 1] |  |
| `arrow` | [0.45, 1] |  |
| `arrow_volley` | [0.55, 1] |  |
| `build_hammer` | [0.55, 1] |  |
| `building_destroyed` | [0.7, 2] |  |
| `alliance_formed` | [0.7, 2] |  |
| `alliance_broken` | [0.75, 3] |  |
| `fanfare_victory` | [0.9, 3] |  |
| `fanfare_defeat` | [0.9, 3] |  |
| `battle_loop` | [1, 0] |  |
| `troops_march_loop` | [1, 0] |  |

### `terrainLook`

Rendu du terrain (affichage seulement). Montagnes : roche assombrie (× rockDark), ombrage par la pente (intensité, bornes), courbes de niveau et liseré à l'encre (opacités) ; relief des autres terres (intensité, bornes : faible, pour ne pas salir les plaines) ; part de la teinte du papier mêlée à tout le terrain.

| Clé | Valeur | Commentaire |
|---|---|---|
| `rockDark` | 0.74 |  |
| `rockShade` | 85 |  |
| `shadeMin` | 0.42 |  |
| `shadeMax` | 1.45 |  |
| `hillShade` | 14 |  |
| `hillMin` | 0.93 |  |
| `hillMax` | 1.07 |  |
| `contourAlpha` | 0.45 |  |
| `mountainEdgeAlpha` | 0.55 |  |
| `paperMix` | 0.05 |  |

### `towns`

Villes libres : neutres et défendues, à prendre pour s'étendre avant de se battre. Prise, une ville devient un village du joueur avec sa zone (une ville riche devient un château) et rapporte `income` or/s en plus de ce que rapporte un village ; petit butin (`loot`) seulement. Garnison tirée dans `garrison`, bonus défensif `defense`. - bourg : faible, petit revenu ; `start.perPlayer` bourgs autour de chaque emplacement de départ ; - fertile : posée sur les meilleures terres à portée (fertilité ≥ `minFertility` alentour), bon revenu en grain ; - passage : tient un gué ou un col (à moins de `reach` de lui), zone plus large (`zone`) qui couvre le passage ; - riche : beaucoup d'or, forte défense, rare. Les villes « entre » sont placées entre les royaumes (deux châteaux de départ presque à égale distance, rapport des distances ≥ `betweenRatio`, le second à moins de `betweenMax`), `perPlayer` par joueur au total, réparties selon `mix` : de vrais choix d'expansion, et des villes disputées avec ses voisins. Une ville non prise voit sa garnison grossir de `growth.perMinute` × la garnison de départ par minute, jusqu'à `growth.max` × celle-ci (l'expansion précoce paie) ; prise, elle n'a plus de garnison.

| Clé | Valeur | Commentaire |
|---|---|---|
| `kinds.bourg.garrison` | [18, 38] |  |
| `kinds.bourg.defense` | 1.1 |  |
| `kinds.bourg.income` | 0.4 |  |
| `kinds.bourg.loot` | 15 |  |
| `kinds.fertile.garrison` | [55, 100] |  |
| `kinds.fertile.defense` | 1.2 |  |
| `kinds.fertile.income` | 1.5 |  |
| `kinds.fertile.loot` | 25 |  |
| `kinds.passage.garrison` | [70, 130] |  |
| `kinds.passage.defense` | 1.35 |  |
| `kinds.passage.income` | 1 |  |
| `kinds.passage.loot` | 25 |  |
| `kinds.riche.garrison` | [170, 250] |  |
| `kinds.riche.defense` | 1.4 |  |
| `kinds.riche.income` | 3 |  |
| `kinds.riche.loot` | 60 |  |
| `passage.zone` | 400 |  |
| `growth.perMinute` | 0.04 |  |
| `growth.max` | 1.6 |  |

### `trade`

Commerce choisi : chaque marché commerce avec ses `partners` marchés les plus proches à moins de `maxDistance`, les siens ou ceux d'un royaume avec qui le commerce est ouvert des deux côtés (fermé par défaut). Des caravanes font l'aller-retour et rapportent de l'or aux deux bouts.

| Clé | Valeur | Commentaire |
|---|---|---|
| `maxDistance` | 1600 |  |
| `maxMult` | 3 | Maturité : le lien rapporte ×1 à sa création, puis jusqu'à ×maxMult après `matureSeconds` sans interruption. Remise à zéro si une caravane est pillée, si un pacte entre les deux est rompu ou s'ils se font la guerre (siège ou bataille entre eux). |
| `matureSeconds` | 480 |  |

### `villages`

Villages : chacun augmente la production et le plafond de la réserve, avec des rendements décroissants : le k-ième village (k = 0, 1, 2…) apporte production × decay^k et cap × decay^k. Pas de garnison propre.

| Clé | Valeur | Commentaire |
|---|---|---|
| `production` | 0.4 |  |
| `perCastle` | 5 | Villages au plus par château achevé (villes libres prises comprises ; une ville riche prise est un château) : au-delà, il faut un château de plus pour bâtir un village ou prendre une ville libre. Les villages pris à un autre joueur ne sont pas limités. |

### `wallLook`

Rendu des murs de frontière (`client/src/render/walls.ts`) : épaisseur `width` u (au moins `minPx` px à l'écran), pierre `stone`, un créneau toutes les `merlonEvery` épaisseurs, une tour tous les `towerEvery` u et aux bouts (rayon `towerR` épaisseurs).

| Clé | Valeur | Commentaire |
|---|---|---|
| `width` | 20 |  |
| `minPx` | 9 |  |
| `stone` | 13943968 |  |
| `merlonEvery` | 1.1 |  |
| `towerEvery` | 170 |  |
| `towerR` | 0.9 |  |

## Non lues

- `army` : `speedBySize[]`, `perCastle`, `maxCampaign`, `mergeDistance`, `marchAnnounce`, `marchAnnounceEvery`
- `battle` : `retreatGrace`, `retreatLoss`
- `bots` : `thinkInterval`, `quality`, `graveCount`, `graveRange`, `graveAlert`, `attackRange`, `attackRangePerMinute`, `minContingent`, `gatherDistance`, `gatherRadius`, `gatherWait`, `gatherAbort`, `pactRange`, `offerRetry`, `tradeEvery`, `caravanHuntRange`, `placeTownWeight`, `placeMoveGain`, `placeThink`, `resourceRange`, `villageMinValue`, `siegeMinShare`, `castleMargin`, `expandRange`, `expandDistCost`, `richCastleValue`, `passageValue`, `townYield`, `townCampaign`, `expandGrace`, `retryWindow`, `retryMax`, `retryNeedStep`, `neighborMin`, `neighborFactor`, `targetDistCost`, `neighborBonus`, `crossCost`, `crossNeed`, `crossWidth`, `farWeakShare`, `farWeakMin`, `exposedShare`
- `bots.difficulty` : `easy.quality`, `easy.attackRatio`, `easy.attackDelay`, `normal.quality`, `normal.attackRatio`, `normal.attackDelay`, `hard.quality`, `hard.attackRatio`, `hard.attackDelay`
- `bots.diplo` : `firstAt`, `firstSpread`, `cooldown`, `minInterest`, `tooStrong`
- `bots.human` : `easy.strengthError`, `easy.timingError`, `normal.strengthError`, `normal.timingError`, `hard.strengthError`, `hard.timingError`
- `bots.profiles` : `seigneur.fieldsEarly`, `seigneur.fieldsLate`, `seigneur.villages`, `seigneur.towers`, `seigneur.upgradeFrom`, `seigneur.attackFrom`, `seigneur.attackRatio`, `seigneur.neutralsFrom`, `seigneur.raidSize`, `seigneur.wantsCenter`, `seigneur.opportunist`, `seigneur.risk`, `seigneur.reserveBase`, `seigneur.reservePerMin`, `seigneur.reserveMax`, `seigneur.routes`, `seigneur.farTrade`, `seigneur.caravanHunter`, `seigneur.pacts`, `tortue.fieldsEarly`, `tortue.fieldsLate`, `tortue.villages`, `tortue.towers`, `tortue.upgradeFrom`, `tortue.attackFrom`, `tortue.attackRatio`, `tortue.neutralsFrom`, `tortue.raidSize`, `tortue.wantsCenter`, `tortue.opportunist`, `tortue.risk`, `tortue.reserveBase`, `tortue.reservePerMin`, `tortue.reserveMax`, `tortue.routes`, `tortue.farTrade`, `tortue.caravanHunter`, `tortue.pacts`, `pillard.fieldsEarly`, `pillard.fieldsLate`, `pillard.villages`, `pillard.towers`, `pillard.upgradeFrom`, `pillard.attackFrom`, `pillard.attackRatio`, `pillard.neutralsFrom`, `pillard.raidSize`, `pillard.wantsCenter`, `pillard.opportunist`, `pillard.risk`, `pillard.reserveBase`, `pillard.reservePerMin`, `pillard.reserveMax`, `pillard.routes`, `pillard.farTrade`, `pillard.caravanHunter`, `pillard.pacts`, `rusher.fieldsEarly`, `rusher.fieldsLate`, `rusher.villages`, `rusher.towers`, `rusher.upgradeFrom`, `rusher.attackFrom`, `rusher.attackRatio`, `rusher.neutralsFrom`, `rusher.raidSize`, `rusher.wantsCenter`, `rusher.opportunist`, `rusher.risk`, `rusher.reserveBase`, `rusher.reservePerMin`, `rusher.reserveMax`, `rusher.routes`, `rusher.farTrade`, `rusher.caravanHunter`, `rusher.pacts`, `avide.fieldsEarly`, `avide.fieldsLate`, `avide.villages`, `avide.towers`, `avide.upgradeFrom`, `avide.attackFrom`, `avide.attackRatio`, `avide.neutralsFrom`, `avide.raidSize`, `avide.wantsCenter`, `avide.opportunist`, `avide.risk`, `avide.reserveBase`, `avide.reservePerMin`, `avide.reserveMax`, `avide.routes`, `avide.farTrade`, `avide.caravanHunter`, `avide.pacts`, `opportuniste.fieldsEarly`, `opportuniste.fieldsLate`, `opportuniste.villages`, `opportuniste.towers`, `opportuniste.upgradeFrom`, `opportuniste.attackFrom`, `opportuniste.attackRatio`, `opportuniste.neutralsFrom`, `opportuniste.raidSize`, `opportuniste.wantsCenter`, `opportuniste.opportunist`, `opportuniste.risk`, `opportuniste.reserveBase`, `opportuniste.reservePerMin`, `opportuniste.reserveMax`, `opportuniste.routes`, `opportuniste.farTrade`, `opportuniste.caravanHunter`, `opportuniste.pacts`, `diplomate.fieldsEarly`, `diplomate.fieldsLate`, `diplomate.villages`, `diplomate.towers`, `diplomate.upgradeFrom`, `diplomate.attackFrom`, `diplomate.attackRatio`, `diplomate.neutralsFrom`, `diplomate.raidSize`, `diplomate.wantsCenter`, `diplomate.opportunist`, `diplomate.risk`, `diplomate.reserveBase`, `diplomate.reservePerMin`, `diplomate.reserveMax`, `diplomate.routes`, `diplomate.farTrade`, `diplomate.caravanHunter`, `diplomate.pacts`, `marchand.fieldsEarly`, `marchand.fieldsLate`, `marchand.villages`, `marchand.towers`, `marchand.upgradeFrom`, `marchand.attackFrom`, `marchand.attackRatio`, `marchand.neutralsFrom`, `marchand.raidSize`, `marchand.wantsCenter`, `marchand.opportunist`, `marchand.risk`, `marchand.reserveBase`, `marchand.reservePerMin`, `marchand.reserveMax`, `marchand.routes`, `marchand.farTrade`, `marchand.caravanHunter`, `marchand.pacts`
- `buildings` : `castle.cost`, `castle.vision`, `field.cost`, `field.vision`, `market.cost`, `market.vision`, `tower.cost`, `tower.vision`, `village.cost`, `town.cost`, `town.vision`, `bourg.cost`, `bourg.vision`, `ville.cost`, `ville.vision`, `fort.cost`
- `carts` : `storage`, `speed`, `respawn`, `repath`
- `castle` : `upgradeCost`
- `castles` : `extraCost`, `growth`, `minDistance`, `rebuildBan.seconds`
- `conquest` : `lootMult`, `consolidation.seconds`, `consolidation.share`
- `convoys` : `lootRadius`
- `diplomacy` : `offerSeconds`, `trespassEvery`
- `economy` : `startGold`, `castleIncome`, `fieldCost`, `fieldCostGrowth`, `fieldIncome`, `fieldGrowTime`, `demolishRefund`, `recruitCost`, `upkeep`, `armyUpkeepMult`, `desertPerSecond`, `treasuryPerCastle`
- `lieux` : `perPlayer`, `safetyMinutes`, `leaderAbove`, `regroupAt`, `regroupPct`
- `lieux.botBan` : `triedBias`
- `lieux.botCoalition` : `enabled`, `costMult`, `minColumn`, `heading`, `horizon`, `window`, `minShare`, `every`
- `lieux.botDiplo` : `focusBias`, `castleBias`, `lastCastleBias`, `finishAt`, `finishBias`, `tries`, `triesReset`, `engineDefense`, `engineGain`
- `lieux.botGather` : `step`, `wait`, `surplus`, `launch`, `cityExtra`
- `lieux.botOverflow` : `enabled`, `minExcess`, `frontGain`
- `lieux.botRaise` : `minLieux`, `perLieux`
- `lieux.botThreat` : `enabled`, `minMen`, `every`, `mark`
- `lieux.botWall` : `threat`, `calmSeconds`, `guard`, `maxCells`, `perLieu`, `keep`
- `lieux.botWorks` : `front`, `fordNear`, `back`, `spare`
- `lieux.bots` : `easy.margin`, `easy.keep`, `easy.castleKeep`, `easy.reach`, `easy.worksEvery`, `easy.sources`, `easy.focus`, `easy.engines`, `easy.gatherSeconds`, `easy.grandKeep`, `easy.grandEvery`, `normal.margin`, `normal.keep`, `normal.castleKeep`, `normal.reach`, `normal.worksEvery`, `normal.sources`, `normal.focus`, `normal.engines`, `normal.gatherSeconds`, `normal.grandKeep`, `normal.grandEvery`, `hard.margin`, `hard.keep`, `hard.castleKeep`, `hard.reach`, `hard.worksEvery`, `hard.sources`, `hard.focus`, `hard.engines`, `hard.gatherSeconds`, `hard.grandKeep`, `hard.grandEvery`
- `lieux.castleTaken` : `becomes`
- `lieux.fall` : `split`
- `lieux.mix` : `village`, `bourg`, `ville`
- `lieux.rally` : `kinds`
- `loot` : `share.village`, `share.other`, `perKill`
- `pacts` : `traitorSeconds`
- `placement` : `duration`
- `power` : `perSoldier`, `perIncome`, `perCastleLevel`, `digits`
- `reserve` : `start`, `castleProduction`, `castleCap`
- `roads` : `on`, `off`, `halfLife`
- `routes` : `gen.cost.ford`, `bot.burnAhead`, `bot.freeEvery`, `bot.rallyMemory`
- `score` : `at`, `announceFrom`
- `siege` : `seconds.other`, `fullArmy.castle`, `fullArmy.other`, `sizeExponent`, `decayPerSecond`, `decayGrace`, `alertEvery`
- `territory` : `castleLevelGrowth`, `fieldCache`
- `territory.radius` : `castle`, `village`, `tower`
- `tower` : `slowRange`, `slow`, `shotEvery`, `damage`, `spare`, `minTarget`, `alertSeconds`, `minSpacing`
- `towns` : `start.perPlayer`, `start.distance`, `perPlayer`, `mix.bourg`, `mix.fertile`, `mix.passage`, `mix.riche`, `betweenRatio`, `betweenMax`, `fromCastle`, `spacing`, `minFertility`, `passage.reach`, `richRadius`, `candidates`
- `trade` : `goldPer1000`, `exponent`, `caravanEvery`, `partners`, `repath`, `refIncome`, `econMin`, `econMax`
- `truce` : `seconds`
- `villages` : `cap`, `decay`, `distance.full`, `distance.far`, `distance.min`
