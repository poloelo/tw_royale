# Audit du rendu, de la carte et des unités

*Relevé du 2026-12-08, branche `claude/compassionate-clarke-5vug0i`, après le commit `07893da`. Lecture seule du code : rien n'a été modifié.*

Ce document s'adresse à un lecteur **qui n'a pas le dépôt sous les yeux**. Il décrit ce qui existe et ne propose rien.
- Les valeurs citées sont celles de `shared/src/config.ts` (objet `CONFIG`) au moment de la lecture.
- Les unités : u (unités du monde), s (secondes), tick (1/10 s, `CONFIG.tickRate = 10`).
- Chaque fois qu'une affirmation est une estimation et non une mesure, c'est écrit.

Partie de référence utilisée dans les exemples : graine 1, 14 bots, `map=archipel`, Normal. La carte fait alors **4500 u** de côté :
- formule : `(2 × 200 + √14 × 900) × 1,2` ≈ 4521, arrondi à 4500 ;
- voir `worldSizeFor` et `scaleWorld` dans `config.ts`.

---

## 1. Vue d'ensemble en 10 lignes

1. `shared/` contient toute la logique. Le monde (`World`, `shared/src/sim/state.ts`) est continu : positions en flottants, aucune case visible.
2. `Match.step()` (`shared/src/sim/match.ts`) fait avancer le monde d'un tick (0,1 s), dans un ordre fixe de systèmes.
3. Le terrain est une grille interne de 20 u (`Terrain`, `shared/src/world/terrain.ts`), générée une fois à partir de la graine.
4. Le territoire est une seconde grille, de 50 u (`TerritoryGrid`, `shared/src/sim/territory.ts`), recalculée au plus une fois par seconde.
5. Pour chaque joueur, `buildView()` (`shared/src/sim/view.ts`) fabrique une **vue filtrée** (`WorldView`) qui ne contient que ce qu'il voit. Les bots reçoivent la même.
6. Dans le navigateur, `LocalHost` (`client/src/net/localHost.ts`) fait tourner la simulation et pousse une vue à chaque groupe de ticks. Il n'y a pas de réseau pour l'instant.
7. `GameClient` (`client/src/game.ts`) range les vues, lisse le mouvement des armées et appelle `WorldRenderer.render()` à chaque image.
8. `WorldRenderer` (`client/src/render/worldRenderer.ts`) dessine avec PixiJS 8 :
   - un shader pour le terrain ;
   - des `Graphics` vectoriels redessinés à chaque image pour les bâtiments et les armées ;
   - des textures de canvas pour la carte politique et le brouillard.
9. Les textes (chiffres, noms) sont posés dans un calque à l'échelle de l'écran, au-dessus du monde, avec anti-chevauchement par priorité.
10. Le client ne calcule aucune règle. Il ne fait que dessiner la vue, sauf l'aperçu de construction (`buildCheck`) et les trajets prévus (`ClientNav`).

```
 shared/ (déterministe)                                    client/ (PixiJS)
 ┌──────────────────────────────┐   viewFor(joueur)   ┌─────────────────────────────────────────────┐
 │ Terrain (grille 20 u, fixe)  │ ──────────────────► │ SnapshotBuffer (8 dernières vues)            │
 │ World : bâtiments, armées,   │    WorldView        │   ├─ interpolation des armées (+120 ms)      │
 │  batailles, routes, convois  │  (filtrée : brouil- │   └─ ArmyAnimator (ressort, cap)             │
 │ TerritoryGrid (50 u, ≤ 1/s)  │   lard, arrondis)   │ PoliticalMap (contours, 1/s) · Fog (120 ms)  │
 │ Match.step() à 10 Hz         │                     │ WorldRenderer.render() à chaque image        │
 │ BotRunner → mêmes vues,      │ ◄── Command ─────── │ Labels (écran) · Minimap · HUD (DOM)         │
 │  mêmes commandes             │                     └─────────────────────────────────────────────┘
 └──────────────────────────────┘
```

---

## 2. La carte

### 2.1 Génération

Point d'entrée : `generateTerrain(seed, mapType)` dans `shared/src/world/terrain.ts`, appelé par `createGame` (`shared/src/game.ts`).

**Taille de la carte.** `scaleWorld(players, map, size?)` écrit la taille dans `CONFIG.world.size`, une variable globale modifiée en place.
- Taille équilibrée : `(2 × mapSize.margin + √joueurs × mapSize.balancedSpacing) × worldScale`, arrondie à 100. Les valeurs sont `margin 200` et `balancedSpacing 900`.
- Bornes :
  - au plus `mapSize.max = 8000` ;
  - au moins la taille minimale calculée avec `minSpacing 600` à la place de `balancedSpacing`, et jamais sous `mapSize.min = 1200`.
- `worldScale` vaut 1,2 pour l'archipel et 1 sinon.

**Types de carte.**
- `MAP_TYPES = continent, archipel, fleuve, montagnes, plaines`.
- `random` n'est pas un type : `resolveMapType` tire l'un des cinq avec `(Math.imul(seed, 0x9e3779b1) >>> 0) % 5`. Une même graine donne donc toujours le même type.
- Chaque type remplace temporairement des réglages de `CONFIG.terrain`, `CONFIG.fertility` et `CONFIG.water` (`withMapSettings` les modifie le temps de la génération, puis les rétablit).

| Réglage (`CONFIG.terrain` sauf mention) | continent (base) | archipel | fleuve | montagnes | plaines |
|---|---|---|---|---|---|
| `lakeShare` (part d'eau stagnante) | 0,11 | **0,40** | 0,07 | 0,06 | 0,03 |
| `mountainShare` | 0,12 | 0,07 | 0,10 | 0,30 | 0,03 |
| `peakShare` | 0,04 | 0,02 | 0,03 | 0,14 | 0,006 |
| `forestMoisture` (seuil d'humidité) | 0,57 | 0,57 | 0,57 | 0,57 | 0,68 |
| `elevationScale` (u) | 1100 | 800 | 1100 | 750 | 1100 |
| `moistureScale` (u) | 650 | 650 | 650 | 650 | 650 |
| `rivers` (rivières tentées) | 6 | 1 | 2 | 4 | 2 |
| `riverWidth` (u) | 34 | 34 | 34 | 34 | 34 |
| `minRiverLength` (u) | 900 | 900 | 900 | 900 | 900 |
| `fordEvery` (u entre deux gués) | 420 | 420 | 420 | 420 | 420 |
| `fordRadius` (u) | 30 | 30 | 30 | 30 | 30 |
| `water.minRegion` (cases) | 60 | **40** | 60 | 60 | 60 |
| autre | — | mer vers les bords | grand fleuve (`halfWidth 75`, `meander 0,12`, un gué tous les 1000 u) ; `fertility.waterRange 480`, `fertility.max 2,3` | — | — |

Les étapes de `buildTerrain` :

1. **Champs de bruit** (`createFields`).
   - Altitude : `elev = 0,5 + 0,5 × fbm(bruit, x/elevationScale, y/elevationScale, 5 octaves)`.
   - Humidité : `0,5 + 0,5 × fbm(…, x/moistureScale, …, 4 octaves)`.
   - Bruit 2D : `makeNoise2D(seed)` dans `shared/src/noise.ts`.
   - Archipel : l'altitude baisse près des bords, `elev − 0,25 × max(0, 1 − dBord / (0,18 × taille))`. Résultat : la mer au bord, des îles au milieu.
   - Fleuve : une vallée creusée le long d'un tracé sinueux (`greatRiver`) d'un bord à l'autre.
2. **Seuils par quantiles.**
   - Lac : les `lakeShare` % de cases les plus basses.
   - Montagne : au-dessus du quantile `1 − mountainShare`.
   - Sommet : au-dessus du quantile `1 − peakShare`.
   - Forêt : humidité au-dessus de `forestMoisture`.
   - Fonction : `classifyNatural`. La part de chaque terrain est donc garantie, quelle que soit la graine.
3. **Rivières** (`carveRivers`, `traceRiver`).
   - Départ juste sous la montagne. Pas de 20 u avec une forte inertie, la pente vers le bas et un léger tremblement.
   - Arrêt dans un lac, dans une autre rivière, au bord de la carte, ou au bout de 500 pas.
   - Rejet si le tracé fait moins de `minRiverLength`.
   - La rivière est tracée sur la grille sur `riverWidth / 2` de chaque côté.
   - Un gué est posé tous les `fordEvery` u le long de la rivière.
4. **Liaison des régions** (`connectRegions`).
   - Chaque région praticable (4-connexité) d'au moins `water.minRegion` cases est reliée au reste par le plus court passage à travers l'eau ou les sommets (parcours en largeur).
   - Ce passage devient une bande de gué de 3 cases de large (`water.fordHalfWidth = 1`). Les sommets traversés deviennent montagne.
   - Sur l'archipel, **les îles sont reliées par des gués qui traversent la mer**.
   - Les terres plus petites restent isolées : `reach = 0`, non constructibles.
5. **Fertilité** (`computeFertility`), grille de `fertility.cell = 40` u :
   - `v = base + (1 − base) × max(eau, plaine riche)`, avec :
     - `base = 0,18` ;
     - `eau = 1 − distance à l'eau / waterRange (220)` ;
     - plaine riche = un bruit lissé entre `richFrom 0,48` et `richFull 0,7`.
   - Puis forêt ×0,7, montagne et sommet ×0,45.
   - Puis `fertilité = min + (max − min) × v^curve`, avec `min 0,3`, `max 2,0`, `curve 1,1`.

Ensuite, hors terrain (`Match`, `shared/src/sim/lifecycle.ts`) :
- **Emplacements de départ** (`startSpots`, `shared/src/world/spots.ts`) :
  - `mapSize.spotCandidates = 80` candidats par château ;
  - on garde le plus éloigné des autres et des bords, avec un petit bonus de fertilité.
- **Villes libres** (`townSites`, `shared/src/world/towns.ts`) :
  - `towns.start.perPlayer = 2` bourgs à 300–500 u de chaque départ ;
  - `towns.perPlayer = 2` villes « entre » deux royaumes, réparties selon `mix` : bourg 30 %, fertile 35 %, passage 20 %, riche 15 %.
- **Ressources spéciales** (filon d'or, pêcherie) : une pour 3 joueurs, au moins 3, espacées de 600 u.

### 2.2 Représentation en mémoire

Il y a **quatre grilles invisibles de tailles différentes**, plus des listes hors grille.

| Grille | Où | Taille de case | Archipel 4500 u | Contenu par case |
|---|---|---|---|---|
| Terrain et navigation | `Terrain` (`terrain.ts`) et `NavGrid` (`world/nav.ts`) | `world.navCell = 20` u | 225 × 225 = 50 625 cases | `types[k]` : type de terrain (Uint8). `reach[k]` : 1 si relié au reste. `nav.base[k]` : coût = 1 / vitesse du terrain, ∞ si infranchissable. `nav.road[k]` : multiplicateur de route (1, ou 1,4). `world.traffic[k]` : trace de passage (Float32). `world.roadOn[k]` : route active (0/1). |
| Fertilité | `Terrain.fertility` | `fertility.cell = 40` u | 113 × 113 | multiplicateur du grain (0,3 à 2,0). Lu par interpolation bilinéaire (`fertilityAt`). |
| Territoire | `TerritoryGrid` (`sim/territory.ts`) | `territory.cell = 50` u | 90 × 90 = 8100 cases | `owner[k]` : index du propriétaire dans `ids`, −1 si personne. **La valeur d'influence n'est pas gardée**, seul le gagnant l'est. |
| Index spatial | `SpatialHash` (`sim/spatial.ts`) | 200 à 300 u | reconstruit à chaque usage | listes d'armées ou de cercles de vision, pour les contacts, les tirs et la vision. |

**Hors grille :**
- `Terrain.rivers` : polylignes (pas de 20 u) ;
- `Terrain.fords` : points ; un seul point par gué de liaison, au milieu du passage ;
- `Terrain.fields` : fonctions `elev(x, y)` et `moist(x, y)`, gardées pour le rendu ;
- `Terrain.thresholds` : les seuils du §2.1.
- Dans `World` :
  - `buildings`, `armies`, `battles`, `carts`, `caravans`, `routes` : des `Map` d'objets à coordonnées flottantes ;
  - `resources` : des points.
- Les bâtiments sont des **cercles** (`x`, `y`, `r`) ; les armées aussi (`r = 9 + 2√effectif`).

### 2.3 Types de terrain

Constante `T` dans `terrain.ts` : `plain 0, forest 1, mountain 2, peak 3, river 4, ford 5, lake 6`.

| Terrain | Vitesse (`CONFIG.speed`, × `speed.base = 58` u/s) | Construction | Fertilité | Combat et vision | Rendu (shader principal) |
|---|---|---|---|---|---|
| Plaine | ×1 | oui | base (bonus eau ou plaine riche) | — | vert-jaune pâle, deux teintes mêlées par bruit |
| Forêt | ×0,6 | oui | ×0,7 | une armée en forêt n'est vue qu'à `army.forestRevealRange = 110` u (+ la moitié du bonus de taille) ; **pas de bonus de combat** | sol vert, arbres stylisés (un par cellule de 19 px monde, ombre portée, trait d'encre) |
| Montagne | ×0,4 | oui | ×0,45 | défense ×1,3 (`defense.mountain`, plafond `defense.cap = 1,6`) | roche ombrée, courbes de niveau à l'encre, liseré |
| Sommet | infranchissable | non | ×0,45 | — | roche claire |
| Rivière | infranchissable | non | — | — | eau animée, rive sableuse, trait d'encre |
| Gué | ×0,55 | non | — | — | eau claire et pierres de passage |
| Lac (et mer) | infranchissable | non | — | — | eau, dégradé de profondeur, reflets animés |

Remarques :
- Une armée posée sur une case d'eau prend la vitesse du gué : dans `armySpeed`, `terrainSpeed(...) || CONFIG.speed.ford`.
- La vitesse se lit sur la case où se trouve l'armée à chaque tick, pas sur le segment parcouru.

### 2.4 Dessin de la carte

**Terrain principal : `TerrainMesh` (`client/src/render/terrainShader.ts`).** C'est un shader de fragment GLSL sur un seul quadrilatère de la taille de la carte.
- Données envoyées une fois à la carte graphique, dans deux textures RGBA de 1024 × 1024 :
  - altitude en 16 bits et humidité ;
  - distance à la rivière (jusqu'à 90 u) et proximité d'un gué (jusqu'à 40 u autour des points `t.fords`).
- Le shader recalcule par pixel :
  - les mêmes seuils que la logique ;
  - un anticrénelage par `fwidth` : contours nets à tous les zooms ;
  - les arbres, l'ombrage du relief et les courbes de niveau ;
  - le grain du papier ;
  - l'eau animée, par l'uniforme `uTime` mis à jour à chaque image.
- Le terrain du shader **ne lit pas la grille de 20 u** : il repart des champs continus.
  - Les contours affichés sont donc lisses, mais pas exactement ceux de la logique, à une case près.
  - Les rivières sont dessinées d'après les polylignes, pas d'après les cases rivière.
- Le terrain ne change jamais en cours de partie. Rien n'est redessiné, sauf l'animation de l'eau dans le shader.

**Gués** : `fordsG`, un `Graphics` construit une fois dans le constructeur de `WorldRenderer`. Il pose trois pierres sur **chaque case** de type gué.

**Minimap** : `renderTerrain` (`client/src/render/terrainImage.ts`) est un **second moteur de rendu du terrain**, en CPU, sur un canvas de 400 px.
- Il recalcule ses propres couleurs (mêmes seuils, palette proche) et son relief ombré.
- Il trace les rivières en courbes quadratiques et les gués en disques.
- Il est calculé une fois.

**Calque de fertilité** : `fertilitySprite` (`client/src/render/fertility.ts`), une texture de 113 × 113 px étirée.
- Couleurs : ocre, puis paille, puis vert, à l'opacité 150/255.
- Visible avec l'outil Champ ou la touche F.

**Ce qui change en cours de partie et se redessine** :
- routes (au plus une fois par seconde) ;
- carte politique et frontières (une fois par seconde) ;
- brouillard (toutes les 120 ms) ;
- bâtiments, armées, convois, batailles, étiquettes (à chaque image).

---

## 3. Le territoire et l'influence

### 3.1 Le calcul

`computeTerritory(buildings, alive)` dans `shared/src/sim/territory.ts`.

- Seuls comptent les bâtiments ayant un rayon d'influence, appartenant à un joueur (pas `neutral`) **en vie** (`territoryRadius`) :

  | Bâtiment | Rayon R (`territory.radius`) |
  |---|---|
  | Château | 520 u × (1 + 0,15 × niveau) : **520, 598, 676** |
  | Village | 320 u |
  | Village issu d'une ville de passage | 400 u (`towns.passage.zone`) |
  | Tour | 420 u |
  | Champ, marché, ville libre non prise | 0 (aucune zone) |

- Pour chaque case de 50 u dans le carré englobant le disque, l'influence vaut :

  ```ts
  const v = 1 - Math.hypot((i + 0.5) * cell - b.x, (j + 0.5) * cell - b.y) / R;
  if (v > 0 && v > best[c]) { best[c] = v; owner[c] = o; }
  ```

- **La case va au bâtiment dont l'influence est la plus forte.** C'est un maximum, pas une somme :
  - deux villages d'un même joueur ne renforcent pas une case ;
  - un bâtiment n'a de poids qu'au travers de son rayon.
- En pratique, la frontière entre deux bâtiments rivaux est une **distance pondérée par les rayons** :
  - la case va à A si `dA / RA < dB / RB` ;
  - c'est un diagramme de Voronoï multiplicativement pondéré, discrétisé à 50 u.
- Égalité stricte : la case reste au premier bâtiment parcouru (ordre d'insertion de la `Map`, donc par id croissant). C'est déterministe.
- **Le terrain n'intervient pas du tout.** Un disque traverse l'eau, les sommets et les rivières.
- Un village posé chez le voisin prend des cases dans sa zone s'il est le plus influent localement.
- Le territoire est **par joueur, pas par camp**. Les alliés gardent chacun leur zone. La vision, elle, fusionne les zones alliées (`Vision.setTerritory`).

**À quoi sert le territoire en jeu :**
- **construire** : on ne bâtit que sur une case dont on est le propriétaire (`inBuildZone`, `shared/src/sim/build.ts`) ;
- **voir** : toute sa zone et celles des alliés sont visibles (`Vision.inTerritory`) ;
- **produire** : un champ hors de sa zone (ou d'une zone alliée) ne produit rien (`fieldSupplied`) ;
- **droit de passage** : une armée sur la zone d'un royaume qui ne lui a pas ouvert ses terres est une intruse (`trespassing`, `sim/diplomacy.ts`). L'intrusion est annoncée au propriétaire au plus une fois toutes les 45 s par paire, et l'intruse n'a pas le bonus des routes.

### 3.2 Quand le calcul tourne

`territory(world)` est **paresseux et mis en cache** par monde (`WeakMap`). Il recalcule la grille au premier accès si :
- le cache est marqué sale (`markTerritoryDirty`) : création ou destruction de bâtiment, capture, prise de château ou de ville, chantier achevé, élimination ;
- **ou** si plus de `territory.refresh = 1` s s'est écoulée depuis le dernier calcul, **même si rien n'a changé**.

Le calcul est complet à chaque fois, sans morceaux. Il est appelé à chaque tick par plusieurs systèmes (convois, intrusion, vues), donc il tourne en fait **une fois par seconde**, plus à chaque changement. `version` augmente à chaque recalcul.

Exception : l'amélioration d'un château (`commands.ts`, `upgrade`) agrandit son rayon sans marquer le cache. Le changement apparaît au recalcul suivant, moins d'une seconde après.

### 3.3 Contact, frontières, changement de main

- **Contact entre deux royaumes** : aucune règle propre. La frontière est l'égalité des influences `1 − d/R`. Il n'y a ni case disputée, ni pression, ni usure à la frontière.
  - L'usure hors territoire et les vitesses « chez soi / chez l'ennemi » ont existé, puis ont été retirées par le commit `5459dfd`, « illisible » selon `docs/etat-des-lieux.md`.
  - Le territoire ne bouge **que si des bâtiments changent** : construction, destruction, capture, niveau.
- **Prise d'un village** (`capture`, `sim/siege.ts`) :
  - le village change de propriétaire ;
  - les bâtiments du perdant (hors châteaux) situés dans son rayon et qu'aucun autre bâtiment du perdant ne couvre (test de disque `d ≤ R`) passent aussi au preneur ;
  - la zone se recalcule ensuite d'après les bâtiments.
- **Prise d'un château** (`castleFalls`, `sim/siege.ts`, règle proportionnelle) :
  - le château passe au vainqueur avec **sa zone**, définie par `castleZone` : tous les bâtiments du perdant (hors châteaux) dont ce château est **le château achevé le plus proche, à vol d'oiseau** ;
  - les chantiers de cette zone sont détruits ;
  - butin : `poids × lootMult (1)` du trésor du perdant, où `castleWeight` = puissance de la zone / puissance du royaume (soldats au prorata de la production, or/s × 25, niveaux × 40) ;
  - le château et sa zone ne rendent que 50 % pendant 180 s (consolidation) ;
  - le perdant ne peut pas rebâtir de château à moins de 800 u pendant 180 s ;
  - dernier château : élimination. Ses villages et champs deviennent neutres, sans zone ; le reste est détruit.
- **Trois définitions de « zone » cohabitent**, et peuvent diverger :
  1. la grille d'influence (`computeTerritory`) : construction, vision, intrusion ;
  2. le château le plus proche (`castleZone`) : ce qui part avec un château ;
  3. le disque du rayon (`capture`) : ce qui part avec un village.

### 3.4 Dessin des frontières

Côté client, `PoliticalMap.update()` (`client/src/render/politics.ts`) est appelé **une fois par seconde, de force** (`force = true` dans `game.ts`), avec la grille du territoire de la vue.

1. Contours par royaume :
   - **marching squares** sur la grille de 50 u, avec des sommets au milieu des arêtes entre centres de cases (`contours`) ;
   - puis **deux passes de lissage de Chaikin**.
   - Les deux côtés d'une frontière commune ont le même tracé.
   - Les enclaves (`hole`) sont détectées par un test de côté sur un champ bilinéaire.
2. Remplissage :
   - canvas de `n × 8` px de côté (720 × 720 sur l'archipel), peint le long des contours lissés (règle pair-impair) ;
   - couleur du royaume à l'opacité `politics.alpha = 0,16` ;
   - motif optionnel par joueur : tuile de 180 px, assombrie à 55 %, opacité 70/255.
   - Sprite affiché à l'opacité 1 quand le zoom est sous 0,3, puis `max(0,3 ; 1 − (zoom − 0,3) × 1,6)`.
3. Traits, dans `WorldRenderer.drawBorders` :
   - liseré de la couleur du royaume : `politics.borderPx = 3,5` px écran, du côté intérieur ;
   - trait d'encre `inkPx = 1` px (opacité 0,55) sur la frontière exacte ;
   - pour son propre royaume, un liseré blanc de 1,4 px à l'intérieur.
   - Les épaisseurs sont en pixels écran. Le `Graphics` est reconstruit quand la version de la carte politique change (donc chaque seconde) ou quand le zoom change de palier (paliers de 2^(1/6)).
4. Minimap : une version non lissée de la grille (`flatTexture`, 90 × 90 px). Cases de bord à l'opacité 0,75, intérieur à 0,3.
5. Noms de royaume (`drawNames`) :
   - au centre de gravité des cases, en italique, en majuscules ;
   - taille de 12 à 34 px selon la puissance relative ;
   - masqués au-delà du zoom 0,6, ou s'ils touchent une étiquette.
6. Sa propre zone constructible (`ownZone`) : même tracé, crème, visible seulement avec un outil de construction.

### 3.5 Routes émergentes

Fichier `shared/src/sim/roads.ts`.

- **Naissance** : chaque déplacement d'une armée (`moveArmies`), d'un convoi de grain (`stepCarts`) ou d'une caravane (`stepTrade`) appelle `noteMove`. La case de 20 u traversée reçoit `pas / 20`, soit environ 1 par traversée complète.
- Toutes les `roads.refresh = 1` s (`stepRoads`) :
  - chaque trace est multipliée par `0,5^(1/300)` (demi-vie `halfLife = 300` s) ;
  - au-dessus de `on = 6`, la case devient route (`nav.road[k] = 1,4`) ;
  - sous `off = 2,5`, elle redevient normale.
- **Stockage** :
  - `world.traffic` (Float32, une valeur par case de 20 u) et `world.roadOn` (Uint8) ;
  - `nav.road` (multiplicateur lu par le pathfinding et par la vitesse).
- **Ce qu'elles changent** : tout le monde y va 1,4 fois plus vite, ennemis compris, sauf les intrus sans droit de passage, qui n'en profitent pas (`moveArmies`). Le coût A* d'une case de route est divisé par 1,4.
  - Les trajets des armées ne sont **pas** recalculés quand une route naît. Seules les armées qui poursuivent une autre armée sont recalculées, toutes les secondes.
  - Les convois et les caravanes recalculent leur trajet toutes les 60 s.
- **Vue** : `roadsView` donne la liste `case × 4 + niveau`, avec niveau 3 si la trace est ≥ 12, 2 si elle est ≥ 6, 1 sinon (route qui s'efface). C'est la même pour tous et elle n'est pas filtrée par le brouillard.
- **Tracé** (`WorldRenderer.drawRoutes`) :
  - pour chaque case de route, un **segment droit** vers chaque case de route voisine (droite, bas, deux diagonales), ou un point si elle est isolée ;
  - pas de courbe : le lissage vient de l'extrémité ronde des traits et de la finesse de la grille ;
  - largeur 0,38, 0,5 ou 0,62 × 20 u selon le niveau ; couleur `0xd9c08a` ; opacité 0,5, 0,8 ou 0,95 ;
  - reconstruit seulement quand la liste change, au plus une fois par seconde.

---

## 4. Les unités et les armées

### 4.1 Structure d'une armée

Interface `Army`, `shared/src/sim/state.ts` :

| Champ | Rôle |
|---|---|
| `id`, `owner` | identité, propriétaire |
| `count` | effectif (entier) |
| `x`, `y`, `r` | position continue ; rayon `r = army.radiusBase 9 + radiusPerSqrt 2 × √count` (100 soldats : 29 u ; 400 : 49 u) |
| `path` | points restants à atteindre (trajet A* lissé) |
| `target` | `{t:'point', x, y}`, `{t:'building', id}` ou `{t:'army', id}` |
| `sieging` | id du bâtiment assiégé, ou null |
| `lossAcc` | pertes fractionnaires en bataille |
| `battle` | id de la bataille en cours (l'armée est alors immobile) |
| `retreatUntil` | fin de la protection après une retraite (tick) |
| `repathAt` | prochain recalcul de poursuite |
| `dead` | à retirer en fin de tick |
| `reinforce` | renfort en route vers une de ses armées, hors limite |

Une armée est **un seul disque**. Il n'y a ni unités individuelles, ni types d'unités, ni formation dans la simulation.

Dans la vue, `ArmyView` ajoute :
- `holding`, si l'armée n'a pas de trajet ;
- `path`, seulement pour les siennes ;
- `battle` ;
- `approx`, si l'effectif est arrondi.

### 4.2 Création

- Toujours **depuis la réserve unique, et seulement depuis un château achevé** (`sendArmy`, `sim/reserve.ts`, commande `send`).
- L'armée naît au bord du château, côté cible, à `r + 6` u.
- La réserve perd `n` soldats, avec `n = min(demandé, réserve)`. L'événement `levied` déclenche côté client l'effet visuel `fx.file`, des hommes qui sortent en file.
- **Limite** : `armyLimit` vaut `army.perCastle (1)` armée en campagne par château achevé, entre 1 et `army.maxCampaign (4)`.
  - Un **renfort** (envoi ou marche vers une de ses armées) ne compte pas dans la limite.
  - `split` (diviser une armée en deux) compte dans la limite.
- **Plafond de la réserve** (pas des armées) :
  - château `reserve.castleCap` 100, 140 ou 180 selon le niveau ;
  - plus 60 par village, avec rendement décroissant ×0,85^k.
  - Au-dessus du plafond, le surplus est gardé mais la production s'arrête.
- **Retour** : une armée qui touche un de ses châteaux rentre dans la réserve (`resolveContacts`).

### 4.3 Déplacement

- **Pathfinding** : A* par armée (`NavGrid.findPath`, `shared/src/world/nav.ts`) sur la grille de 20 u.
  - 8 voisins, sans couper les coins entre deux cases bloquées.
  - Coût d'une case = `1 / vitesse du terrain / multiplicateur de route`.
  - Heuristique octile × `1/1,4`, ce qui reste admissible avec les routes.
  - Départ et arrivée ramenés à la case franchissable la plus proche : 6 anneaux au départ, 25 à l'arrivée.
- **Lissage** (`smooth`) : *string pulling* glouton. Depuis chaque point, on file en ligne droite le plus loin possible, sans traverser de case plus chère que celles du trajet (`lineClear`, avec une marge latérale de 0,4 case). Il n'y a pas de champ de directions partagé.
  - Calcul unique à l'ordre (`orderArmy`), puis toutes les 1 s pour une poursuite d'armée (`army.chaseRepath`).
  - Les bots et le client (aperçu du trajet, `ClientNav`) utilisent le même A*.
- **Vitesse** (`armySpeed`, `moveArmies`) : `58 × terrain × route × sizeSpeed(effectif)`, ×0,7 sous une tour ennemie (rayon 220, non cumulable).

  `sizeSpeed` est une interpolation linéaire sur `army.speedBySize` :

  | Effectif | 1 | 10 | 25 | 50 | 100 | 200 | 400+ |
  |---|---|---|---|---|---|---|---|
  | Multiplicateur | 1,7 | 1,5 | 1,2 | 1,0 | 0,72 | 0,55 | 0,45 |

  Exemple : 200 soldats en plaine hors route vont à 58 × 0,55 ≈ 32 u/s.
- **Pas d'évitement** entre armées. Elles se superposent librement, sauf au contact ennemi, qui déclenche une bataille.
- **Fusion** (`resolveContacts`) : deux armées du même joueur au contact fusionnent seulement si elles ont la même destination :
  - même bâtiment visé ;
  - ou l'une vise l'autre ;
  - ou deux points à moins de `army.mergeDistance = 100` u.
- **Division** : commande `split`. La moitié s'arrête à côté, sans destination, et compte dans la limite.

### 4.4 Combat

- **Déclenchement** : deux armées ennemies dont les disques se touchent (`distance ≤ ra + rb`), testées par hachage spatial chaque tick. Un renfort allié qui touche une armée engagée rejoint son camp.
- **Résolution** (`stepBattles`, `sim/battles.ts`) : chaque camp a une force effective, `Σ effectif × bonus défensif`.
  - Bonus : `defenseMult` = ×1,3 si l'armée est sur une case de montagne au moment où elle entre dans la bataille, plafonné à ×1,6. C'est **le seul effet de position**.
  - Garnison d'une ville libre : bonus de sa sorte, de ×1,1 à ×1,4.

  ```ts
  b.rate = Math.max(B.minRate /*2*/, Math.min(effA, effB) / B.seconds /*5*/);
  // chaque seconde, chaque camp perd `rate` de force effective, répartie à parts égales entre ses soldats
  ```

  Le résultat est la soustraction des forces. Deux armées égales s'annulent en environ 5 s. Avec 200 contre 100, la bataille dure 5 s et il reste environ 100.
- **Ce qui compte** :
  - le nombre ;
  - la montagne ;
  - la garnison des villes ;
  - le tir des châteaux, en dehors de la bataille (1,5 soldat/s sur l'armée ennemie la plus proche à 230 u, mesuré au bord de l'armée) ;
  - les tours (1 soldat toutes les 6 s, jamais sous 15).
  - La forêt cache, mais ne protège pas.
  - Il n'y a ni flanc ni encerclement, et pas de bonus de défense chez soi.
- **Retraite** : un ordre de marche pendant une bataille fait perdre 15 % de l'effectif ; l'armée n'est ensuite plus accrochable pendant 2 s.
- **Fin** : le vainqueur gagne 0,5 or par ennemi tué. Les deux camps voient un bilan à l'écran pendant 4 s.

### 4.5 Prise et destruction des bâtiments

Voir aussi le §3.3. Le siège est dans `sim/siege.ts`.

- **Début** : une armée qui touche un bâtiment ennemi qu'elle visait l'assiège (`sieging`). Pour une ville libre, il faut d'abord battre sa garnison (bataille), et le siège ne commence qu'après.
- **Vitesse du siège** : `min(1, n / fullArmy)^0,78`. Durée de base, et effectif à partir duquel le siège va à pleine vitesse :

  | Cible | Durée de base | Pleine vitesse à |
  |---|---|---|
  | Château | 40 s | 80 soldats |
  | Village | 20 s | 100 soldats |
  | Autre bâtiment, ou chantier de château | 15 s | 60 soldats |

- Tous les assiégeants du camp comptent, même ceux qui sont engagés dans une bataille.
- **Sans assiégeant** : après `decayGrace = 1` s, la progression redescend de 2 % de la durée par seconde (50 s pour retomber de 100 % à 0).
- **Ce que gagne l'attaquant** :
  - **château** : sa zone et une part du trésor (§3.3) ;
  - **village** : le village, plus 10 % de l'or du perdant ;
  - **autre bâtiment** (tour, marché, chantier) : détruit, plus 5 % de l'or du perdant ;
  - **ville libre** : elle devient un village (château pour une ville riche), avec un butin de 15 à 60 or.
- **Champs** : jamais assiégés. Une armée ennemie dessus le **pille** : elle prend le grain stocké, et le champ ne produit plus tant qu'elle reste.
- **Trêve** : châteaux inattaquables pendant les 120 premières secondes de jeu.

### 4.6 Entretien et coûts

Les valeurs sont dans `CONFIG.economy`, le code dans `sim/economy.ts`.

| Coût | Formule |
|---|---|
| Recrutement | 2 or par soldat qui entre dans la réserve. Sans or, la production s'arrête. |
| Entretien en réserve | 0,01 or/s par soldat |
| Entretien en campagne | 0,01 × `armyUpkeepMult 4` = **0,04 or/s par soldat** sur la carte |
| Impayé | trésor vide : la réserve déserte à 2 %/s |
| Plafond du trésor | 1000, 1600 ou 2400 or par château selon son niveau ; l'or gagné au-delà est perdu |

Exemple : une armée de 200 soldats en campagne coûte 8 or/s, soit plus de 5 fois le revenu d'un château de niveau 0 (1,5 or/s).

### 4.7 Rendu des armées

- **Disque** (`drawArmy`, `client/src/render/shapes.ts`, en coordonnées monde, donc il grossit avec le zoom) :
  - halo crème de rayon `r + 3` ;
  - disque de la couleur du joueur à 18 % d'opacité, cerclé d'encre ;
  - des **points-soldats** :
    - nombre : `clamp(round(√count × 1,8), 1, 32)` ;
    - rayon : `max(2,6 ; 0,16 r)` ;
    - disposés en tournesol, étirés dans le sens de la marche, avec un léger flottement animé ;
  - une petite pointe de flèche d'encre quand l'armée avance.
- Ses propres armées ont un cercle blanc. Une armée qui assiège a un anneau rouge pulsant. Une armée sélectionnée a un double anneau.
- **Chiffre** : une **bannière** (hampe et drapeau à queue d'aronde) en pixels écran.
  - Couleur du joueur assombrie ; texte blanc de 13 px, ou 15 px à partir de 100 soldats ; `~N` si l'effectif est arrondi.
  - Placée au-dessus de l'armée, dans le calque `Labels`.
- **Animation** : purement visuelle.
  - `SnapshotBuffer` interpole entre les deux dernières vues, avec 120 ms de retard.
  - `ArmyAnimator` ajoute un ressort critique (raideur 38) et un cap lissé. Il recale l'armée d'un coup si l'écart dépasse 140 u.
- **Flèches d'intention** :
  - toute armée d'au moins `army.marchAnnounce = 80` soldats en marche, non alliée, est montrée **à tous** par une grande flèche de sa couleur, de sa position au bout de son trajet. La flèche est dessinée **au-dessus du brouillard** (`marches` dans la vue, calque `overG`) ;
  - ses propres armées montrent leur trajet en trait d'encre fin, et l'armée sélectionnée en trait plus marqué ;
  - l'ordre en préparation est tracé en pointillé rouge sombre.
- **Bataille** (`drawBattles`) : nuage de poussière animé, petites croix qui tombent aux couleurs des deux camps, **barre d'équilibre** bicolore et compteurs `A ⚔ B`.

---

## 5. Les bâtiments

Rayons de collision, coûts et vision : `CONFIG.buildings`. Dessins procéduraux dans `drawBuilding` (`client/src/render/shapes.ts`), en coordonnées monde, avec ombre portée, trait d'encre et couleur du propriétaire sur les toits et les bannières.

| Type | Rôle en jeu | Données propres | Zone (rayon) | Production | Rendu |
|---|---|---|---|---|---|
| **Château** (`castle`) | point de départ des armées ; tire (1,5/s à 230 u) ; relève le plafond de réserve et de trésor ; sa chute emporte sa zone ; le dernier tombé élimine | `level` (0 à 2, amélioration 200 puis 450 or), `buildLeft` (chantier de 60 s pour les suivants, prix 450 × 1,8^(n−1)), `siege`, `consolidUntil` | 520 / 598 / 676 | 1,5, 2,5 ou 3,5 or/s ; 0,6, 0,85 ou 1,1 soldat/s ; plafond de réserve 100, 140 ou 180 | enceinte, donjon, 4 tourelles aux toits colorés, bannière, une étoile par niveau ; chantier : anneau en pointillé et arc d'avancement ; vision 460, 540 ou 620 |
| **Village** (`village`) | production et plafond de la réserve ; reçoit le grain ; sans garnison ; au plus 5 par château | `town` s'il vient d'une ville libre | 320 (400 si ville de passage) | +0,4 soldat/s × 0,85^k × facteur de distance (plein jusqu'à 500 u du château, 10 % à 1500 u) ; +60 de plafond × 0,85^k | trois maisons au toit coloré, bannière ; vision 320 |
| **Champ** (`field`), 50 or (+25 % par champ possédé) | grain selon la fertilité, apporté en or par des convois au château ou village le plus proche ; pillable | `fertility`, `resource`, `grain` (stock, jusqu'à 80), `builtTick` (pousse de 45 s), `raidedBy` | 0 | 0,5 × fertilité or/s ; filon d'or 3,5 or/s ; pêcherie 2 or/s sans convoi | rectangle de blé, bordure de la couleur du joueur, jauge de pousse ; croix rouge clignotante si pillé |
| **Marché** (`market`), 120 or | commerce avec les 2 marchés les plus proches (≤ 1600 u, commerce ouvert des deux côtés) : caravanes qui mûrissent jusqu'à ×3 en 8 min | — | 0 | or par caravane : 17 × (longueur / 1000)^1,1, aux deux bouts | échoppe à auvent rayé ; liens visibles seulement quand un royaume est sélectionné |
| **Tour** (`tower`), 90 or | vision 560 ; alerte au passage ennemi ; ralentit les ennemis à 220 u (×0,7) ; tire 1 soldat toutes les 6 s ; espacement de 225 u entre ses tours | `shotAcc`, `alertAt` | **420** | — | tour de pierre, bandeau et bannière ; cercles de vision et de ralentissement au survol |
| **Ville libre** (`town`, neutre) | garnison à battre, puis siège ; devient village (riche : château) | `town` (bourg, fertile, passage, riche), `garrison`, `garrison0` (grossit de 4 %/min jusqu'à ×1,6) | 0 tant qu'elle est neutre | après prise : +0,4, +1,5, +1 ou +3 or/s selon la sorte | dessin propre à chaque sorte (puits, parcelles, porte fortifiée, remparts) ; de loin (zoom ≤ 0,3), losange coloré (bourg beige, fertile vert, passage brun, riche or) ; garnison en pastille `~N` |
| Village neutre (ancien village d'un éliminé) | à reprendre par siège, sans garnison | — | 0 | — | dessin de village, couleur neutre `0x8c8070` |

Ressources spéciales (`world.resources`) : un disque coloré (or ou bleu) et un pictogramme, visibles de tous dès le départ. Le disque pâlit quand un champ l'exploite.

---

## 6. Le vocabulaire visuel

### 6.1 Tableau des éléments affichés

« Zoom » signifie que l'élément change de taille, d'opacité ou de présence selon le zoom. Les couches sont listées au §6.3.

| Élément | Ce qu'il représente | Forme / couleur / taille | Varie avec le zoom ? | Couche | Fichier |
|---|---|---|---|---|---|
| Terrain | plaine, forêt, montagne, eau, gués | shader parchemin, aquarelle, arbres, courbes de niveau | non (toujours net) | 1 terrain | `render/terrainShader.ts` |
| Pierres de gué | cases de gué franchissables | 3 disques crème cerclés par case de 20 u | non (taille monde) | 7 `fordsG` | `render/worldRenderer.ts` |
| Calque de fertilité | fertilité du sol | dégradé ocre → paille → vert, opacité 0,59 | non | 2 | `render/fertility.ts` |
| Remplissage de zone | territoire de chaque royaume | couleur à 16 %, motif optionnel (8 motifs) | oui : opaque sous 0,3, s'efface jusqu'à 30 % en se rapprochant | 3 | `render/politics.ts` |
| Frontière | limite de zone | liseré couleur 3,5 px + trait d'encre 1 px ; liseré blanc 1,4 px chez soi | épaisseur fixe à l'écran | 4 `bordersG` | `render/worldRenderer.ts` |
| Disques d'interdiction | placement : abords des autres châteaux et villes ; châteaux perdus récemment | disques gris ou rouges translucides | trait fixe à l'écran | 5 `zone` | idem |
| Zone constructible | sa propre zone | aplat crème 10 % + trait 4 u | non | 6 `ownZone` | idem |
| Routes émergentes | cases devenues routes | segments ocre `0xd9c08a`, 3 niveaux d'épaisseur et d'opacité | non (taille monde) | 8 `routesG` | idem |
| Ressource spéciale | filon d'or, pêcherie | disque coloré + pictogramme | oui : agrandie de loin (jusqu'à ×3) | 9 `resourcesG` | idem |
| Losange de ville libre | sorte de ville, de loin | losange coloré 4,5 à 7 px écran | visible seulement à zoom ≤ 0,3 | 9 | idem |
| Bâtiment fantôme | bâtiment vu plus tôt, hors vision | même dessin, couleur assombrie, opacité 0,5 | non | 10 `ghostsG` | idem + `render/memory.ts` |
| Bâtiments | château, village, champ, marché, tour, villes | dessins procéduraux (§5) | non (taille monde) | 11 `buildingsG` | `render/shapes.ts` |
| Anneau blanc | « à moi » (sauf champs) | disque blanc 28 % + cercle | trait fixe à l'écran | 11 | `render/worldRenderer.ts` |
| Barre de siège | progression du siège | arc autour du bâtiment, rouge chez soi, orange sinon | trait fixe à l'écran | 11 | idem |
| Croix de pillage | champ occupé par l'ennemi | croix rouge clignotante | trait fixe à l'écran | 11 | idem |
| Portée de tir | 230 u autour d'un château | disque rouge 5 %, au survol ou à la sélection | non | 11 | idem |
| Cercles de tour | vision 560, ralentissement 220 | crème et bleu, au survol | non | 11 | idem |
| Trajets | trajet de ses armées ; ordre en préparation | trait d'encre 3 px (25 %, ou 75 % si sélectionnée) ; pointillé rouge sombre | épaisseur fixe à l'écran | 12 `pathsG` | idem |
| Liens commerciaux | routes de commerce du royaume sélectionné | lignes dorées, plus larges et plus vives en mûrissant | oui | 13 `caravansG` | idem |
| Caravanes | or des marchés en chemin | chariot bâché blanc, bande de couleur, losange doré | oui : au moins 7 px écran | 13 | idem |
| Convois de grain | grain vers le dépôt | caisse en bois, tas de blé si chargée, roues de couleur | oui : au moins 4 px écran | 13 | idem |
| Armées | troupes en campagne | disque translucide + points-soldats (§4.7) ; opacité 0,55 si l'effectif est arrondi | non (taille monde) | 14 `armiesG` | `render/shapes.ts` |
| Batailles | combat en cours | poussière, croix, barre d'équilibre bicolore | barre : au moins 70 × 7 px écran | 15 `battlesG` | `render/worldRenderer.ts` |
| Effets | tir (trait jaune 180 ms), anneaux de combat, prise, destruction, sortie en file | traits et anneaux éphémères | — | 16 `fxG` | `render/effects.ts` |
| Brouillard | hors vision | lavis d'encre sépia à environ 30 %, bords doux | non | 17 | `render/fog.ts` |
| Flèches de marche | armées ≥ 80 en marche (visibles de tous) | flèche épaisse de la couleur du joueur, pointe | épaisseur fixe à l'écran | 18 `overG` | `render/worldRenderer.ts` |
| Lignes diplomatiques | alliances (Tab maintenu) | pointillés crème entre châteaux | fixe à l'écran | 18 | idem |
| Aperçu de construction | bâtiment à poser | dessin à 65 % + cercle vert ou rouge + rayon de zone | trait fixe à l'écran | 19 `previewG` | idem |
| Noms de royaume | royaume, taille selon puissance | italique, majuscules, 12 à 34 px, couleur éclaircie | masqués au-delà du zoom 0,6 | écran, sous les étiquettes | idem `drawNames` |
| Bannière d'armée | effectif | drapeau à queue d'aronde, 13 ou 15 px | seuils (§6.4) | écran | `render/labels.ts` |
| Pastille de garnison | garnison d'une ville libre `~N` | pastille arrondie, 11 ou 13 px | seuils | écran | idem |
| Étiquettes de château | nom du seigneur, « Traître », personnalité (débogage) | texte détouré, 13 px | masquées très loin | écran | `render/worldRenderer.ts` `drawLabels` |
| Étiquettes d'état | `⚔ 45 % · 12 s`, `Chantier · 40 s`, `⏳ Consolidation` | pastilles colorées, 11 ou 12 px | seuils | écran | idem |
| Compteur de bataille | `A ⚔ B` en direct | texte 15 px | toujours | écran | idem |
| Textes d'effet | bilan de combat, « Convoi pillé », « détruit » | texte 14 à 16 px, quelques secondes | — | écran | `render/effects.ts` |
| Minimap | carte entière | terrain CPU, zones, brouillard, carrés (bâtiments), points (armées), cadre de caméra | — | écran, au-dessus | `render/minimap.ts` |
| HUD, panneaux, infobulles, alertes | or, réserve, classement, diplomatie… | HTML et CSS | — | DOM, au-dessus du canvas | `client/src/ui/*` |

### 6.2 Couleurs des joueurs

- **Palette** : `PLAYER_COLORS` (`shared/src/defs.ts`), 12 teintes.

  `0x2f6fe0` bleu, `0xd62828` rouge, `0x1e9e4a` vert, `0xf3c300` jaune, `0x7b3fb8` violet, `0x00b8c8` cyan, `0xf38400` orange, `0xf032e6` magenta, `0x882d17` brun-rouge, `0xdcbeff` lavande, `0x2a2a2a` gris très sombre, `0x8db600` vert pomme.

  Neutre : `0x8c8070`.
- **Attribution** (`assignColors`, `shared/src/sim/colors.ts`), une fois à la fin du placement :
  - l'humain garde la première teinte libre, le bleu, dès son arrivée ; elle est retirée de la palette des bots ;
  - les bots sont servis des plus entourés aux moins entourés (voisins à moins de `colors.neighborRadius = 1700` u) ;
  - chacun prend la couleur qui minimise une pénalité :

    ```
    Σ_voisins servis à d < 1700 : (1 − d/1700)² × exp(−écartOKLab / 0,12)  +  0,02 × réutilisations
    ```

  - un **motif** (rayures, points, hachures, damier…, 8 en tout, 0 = uni) n'est donné que si un voisin a une couleur à moins de 0,2 d'écart OKLab.
- **Risques de ressemblance** :
  - à 14 bots en spectateur, 12 teintes pour 14 royaumes : **au moins deux couleurs sont forcément réutilisées**. Sur la capture 1, il y en a même trois de réutilisées :
    - jaune pour Tancrède et Jorund ;
    - magenta pour Thibault et Sancha ;
    - gris sombre pour Odile et Daria.

    Brun-rouge (Ingrid) et rouge (Mathilde) sont aussi proches. Ces royaumes ne sont pas frontaliers, mais à 1200 u environ l'un de l'autre. Les motifs (hachures) départagent les voisins proches ;
  - la pénalité ne joue qu'à moins de 1700 u ; deux royaumes plus éloignés peuvent avoir exactement la même couleur ;
  - le gris très sombre `0x2a2a2a` est proche de l'encre `INK 0x3b2d20` des frontières et des contours (observation sur les codes de couleur, pas une mesure de contraste à l'écran) ;
  - la lavande `0xdcbeff` est très claire sur le parchemin.
- La vue donne `color` et `pattern` par joueur. Le client les prend tels quels (`displayColors`, `client/src/ui/colors.ts`).

### 6.3 Ordre des couches PixiJS (du fond vers le dessus)

Dans `WorldRenderer.world`, qui est zoomé et déplacé par la caméra :

1. `terrain.mesh` : shader du terrain
2. `fertility` : calque de fertilité, masqué par défaut
3. `politicsSprite` : remplissage des zones
4. `bordersG` : frontières
5. `zone` : disques d'interdiction, espacement des tours
6. `ownZone` : zone constructible
7. `fordsG` : pierres de gué
8. `routesG` : routes émergentes
9. `resourcesG` : ressources, losanges des villes libres
10. `ghostsG` : bâtiments mémorisés
11. `buildingsG` : bâtiments, sièges, pillages, portées
12. `pathsG` : trajets
13. `caravansG` : liens commerciaux, caravanes, convois
14. `armiesG` : armées
15. `battlesG` : batailles
16. `fxG` : effets
17. `fog.sprite` : brouillard
18. `overG` : flèches de marche, lignes diplomatiques
19. `previewG` : aperçu de construction

Puis, sur la scène (en pixels écran) : le monde, `labels.root` (les noms de royaume, les pastilles et bannières, les textes, les textes d'effet), et `minimap.root`. Le HUD HTML est au-dessus du canvas.

Conséquences :
- les **étiquettes** (chiffres, noms) passent **au-dessus du brouillard**, et les **flèches de marche** aussi ;
- les **armées et bâtiments** sont **sous** le brouillard, voilés mais visibles s'ils sont dans la vue.

### 6.4 Caméra et zoom

Fichier `client/src/render/camera.ts`.
- Zoom (pixels écran par unité monde) :
  - **minimum** : `min(largeur, hauteur) / taille × 0,9`. Toute la carte tient à l'écran. Sur 1600 × 900 et 4500 u, c'est 0,18 ;
  - **maximum** : 2,2 ;
  - au départ, 0,7, centré sur son château.
- Molette (`exp(−deltaY × 0,0015)` centré sur la souris), glisser, clavier, clic sur la minimap.
- Paliers de détail :

  | Zoom | Ce qui change |
  |---|---|
  | < 0,12 | noms de royaume de moins de 15 px masqués |
  | < 0,2 (« très loin ») | étiquettes : châteaux, villes riches et de passage seulement ; armées de moins de 30 (les miennes) ou de moins de 100 (les autres) sans chiffre ; pas de nom de château |
  | < 0,3 | carte politique pleinement opaque ; losanges de ville libre ; caravanes et convois grossis |
  | < 0,4 (« moyen ») | pas de garnison sur les villages et les villes ordinaires ; armées arrondies de moins de 50 sans chiffre |
  | ≥ 0,6 | noms de royaume masqués (fondu entre 0,45 et 0,6) |
  | > 0,3 | la carte politique s'efface progressivement, jusqu'à 30 % d'opacité |

- Tab maintenu : toutes les étiquettes, sans anti-chevauchement, et les lignes d'alliance.

### 6.5 Brouillard de guerre

Il existe, en deux étages.

1. **Simulation : ce qui est envoyé** (`computeVision`, `sim/visibility.ts`, et `buildView`).
   - Tout est vu dans sa zone et celles de ses alliés.
   - Sont vus aussi les cercles de vision :
     - bâtiments : château 460, 540 ou 620 ; champ 150 ; marché 180 ; tour 560 ; village et ville 320 ;
     - armées alliées : 220.
   - Une armée ennemie est visible si un cercle l'atteint, en comptant son rayon et un bonus de taille de `min(160, 0,8 × effectif)`. En forêt, seulement à 110 u plus la moitié du bonus.
   - Au-delà, jusqu'à 650 u de plus (hors forêt), elle est envoyée avec position arrondie à 10 u et effectif arrondi à la tranche `fog.buckets` la plus proche (20, 50, 100, 200, 500…).
   - Toujours envoyés :
     - tous les châteaux, sans garnison ni siège ;
     - toutes les villes libres, avec leur garnison ;
     - les grandes marches (≥ 80) ;
     - les routes émergentes.
   - Pendant le placement, et pour un éliminé ou un spectateur, tout est visible.
2. **Client : ce qui est dessiné** (`Fog`, `render/fog.ts`).
   - Une texture de 720 × 720 px étirée sur la carte : un lavis d'encre sépia en bruit multi-échelle, à environ 30 % d'opacité (`fog.shade = 0,3`).
   - Elle est percée par les cercles de vision (dégradés radiaux) et par le masque flouté de son territoire.
   - Recalculée toutes les **120 ms**.
   - Une mémoire « explorée » est tenue, mais elle ne sert qu'à l'infobulle : le voile est le même partout hors vision.
   - Les bâtiments vus puis perdus de vue restent affichés en fantômes (`BuildingMemory`) jusqu'à ce qu'on revoie leur emplacement vide.

### 6.6 Superpositions

**Déjà connues** (`docs/etat-des-lieux.md` §8.4) :
- les pastilles `~100` des villes libres se confondent avec les bannières d'armée : même couleur assombrie du propriétaire, texte blanc de même taille ;
- à zoom moyen, routes, convois, champs, étiquettes de ville et bannières se superposent ;
- les convois et caravanes sont jugés trop petits et trop nombreux.

**Repérées dans le code et les captures** (constats de lecture, non vérifiés à l'écran sauf mention) :
1. **La bannière d'une armée qui assiège tombe sur le dessin du château.** L'armée est posée sur le bâtiment et sa bannière se place juste au-dessus d'elle. L'étiquette de siège (`⚔ 86 % · 6 s`) est sous le bâtiment, donc les deux restent lisibles. Vérifié sur la capture 2 : château de Daria, bannière « 116 » sur le donjon.
   - Si plusieurs étiquettes se recouvrent malgré tout, l'anti-chevauchement masque la moins prioritaire : siège 96 si l'on est impliqué, 55 sinon ; armée 80 à 99, 110 si elle est sélectionnée.
2. **Le disque d'une grosse armée** (rayon jusqu'à 50 u et plus) **recouvre le bâtiment assiégé** (château : rayon 44). L'armée est dessinée au-dessus des bâtiments.
3. **Les flèches de marche** sont au-dessus du brouillard et de tout le monde. Leur pointe tombe sur la cible, c'est-à-dire le château ou village visé, qu'elle recouvre.
4. **La barre d'équilibre et le compteur d'une bataille près d'un château** recouvrent le nom du château et la barre de siège. Le compteur a la priorité 105.
5. **Le bilan de combat** (texte d'effet, 4 s) s'affiche au même endroit que le compteur de bataille qui vient de disparaître. Les textes d'effet n'entrent pas dans l'anti-chevauchement.
6. **Routes et rives** : la couleur des routes `0xd9c08a` est proche du sable des rives du shader (≈ `0xdecc9e`). Une route qui longe une rive se lit mal (estimation d'après les codes de couleur).
7. **Pierres de gué** : le `fordsG` dessine des pierres sur chaque case de gué, à 20 u près, par-dessus le gué lisse du shader. Les gués de liaison de l'archipel, qui traversent la mer, sont des bandes de 3 cases que le shader ne montre pas comme gué, sauf à moins de 40 u de leur point milieu. À l'écran : de l'eau profonde semée de pierres. **Vérifié sur la capture 1** : en haut de la carte, des lignes droites de points clairs traversent la mer (sous le nom THIBAULT et vers la ville riche du nord).
9. **Nom de royaume coupé par le bord de la carte** : le nom se place au centre de gravité de la zone, sans contrainte de bord. Vu sur la capture 1 : « TANCRÈDE » déborde du bord gauche de la carte.
10. **Bataille contre la garnison d'une ville** : la barre d'équilibre, le compteur `77 ⚔ 15`, la bannière de l'armée et le nom de la ville s'empilent sur moins de 100 px. Vu sur la capture 2, à droite (« Ville fertile », Mathilde).
8. **L'anneau blanc** de ses propres bâtiments (`r + 4`) et l'anneau de sélection (`r + 8`) chevauchent la barre de siège (`r + 16/zoom`) quand on dézoome (zoom < 0,4, où `16/zoom` est plafonné).

---

## 7. Ce que le joueur voit, et ce qu'il ne voit pas

« Carte » = lisible en regardant la carte, sans lire de texte. Infobulle et HUD = texte.

| Règle | Visible à l'écran ? Comment | Compréhensible sur la carte seule ? | Ce qui manque à l'écran |
|---|---|---|---|
| Territoire (qui possède une case) | oui : zones colorées et frontières | oui | — |
| Formule d'influence (max de 1 − d/R, rayons par bâtiment) | partiellement : l'aperçu de construction trace le cercle du rayon | non : on ne sait pas pourquoi la frontière passe là, ni qu'une tour pousse plus loin qu'un village | la force d'influence (seul le gagnant de chaque case est transmis) ; le rayon des bâtiments existants |
| Le territoire ignore l'eau et le relief | oui, de fait : les zones traversent lacs et montagnes | oui (on le constate) | — |
| Construction seulement dans sa zone | oui : zone constructible en surbrillance avec un outil | oui | — |
| Vision totale dans sa zone | oui : le brouillard s'ouvre sur la zone | oui | — |
| Champ hors zone : ne produit rien | non sur la carte ; infobulle « Hors de votre zone » | non | un signe sur le champ |
| Ce qui part avec un château (château le plus proche) | non (seulement le nombre de bâtiments, dans l'événement) | non : la carte montre des zones d'influence, pas des zones de château | le rattachement de chaque bâtiment à son château |
| Ce qui part avec un village (disque non couvert) | non | non | idem |
| Butin d'un château (poids dans le royaume) | non, hors texte de fin d'événement | non | — |
| Consolidation (50 % pendant 180 s) | oui : étiquette ⏳ sur le château, sablier sur les lieux | partiellement (le sablier se voit, l'effet non) | — |
| Combat par soustraction | partiellement : barre d'équilibre et compteurs en direct, bilan | oui pour l'issue | — |
| Bonus de montagne (×1,3) | infobulle du terrain et de l'estimation d'attaque | non | aucun signe sur l'armée ou la bataille |
| Forêt : cache les armées | non (on ne voit pas ce qu'on ne voit pas) ; infobulle du terrain | non | — |
| Bonus de visibilité des grosses armées, vue de loin (650 u) | partiellement : `~N` et armée pâle | partiellement | le rayon de vue « de loin » n'est pas dessiné |
| Tir du château (1,5/s à 230 u) | trait jaune à chaque tir ; portée au survol | partiellement | la portée hors survol |
| Tours : ralentissement et tir | cercles au survol ; trait de tir | partiellement | — |
| Siège (durée selon l'effectif, redescente) | oui : arc de progression, `⚔ % · s`, `↓` si arrêté | oui pour la progression ; non pour le lien avec l'effectif | — |
| Vitesse selon l'effectif | non | non (se constate en regardant bouger) | — |
| Vitesse selon le terrain | non (se constate) | partiellement | — |
| Routes : ×1,4 pour tous | oui : routes tracées (3 intensités) | partiellement : on voit la route, pas son effet | — |
| Routes : pas pour les intrus | non | non | — |
| Routes : naissance et effacement | oui : elles apparaissent et pâlissent | oui | — |
| Entretien (×4 en campagne) | HUD (revenu net, détail des dépenses) | non | aucun coût visible sur l'armée elle-même |
| Recrutement payant, plafond du trésor | HUD | non | — |
| Production de soldats (château, villages, distance) | HUD ; infobulle du village (facteur de distance) | non | — |
| Limite d'armées (1 par château, 4 au plus) | HUD (`n/n armées`) ; message d'erreur | non | — |
| Fusion au contact (même destination) | non (l'armée disparaît dans l'autre) | non | — |
| Retraite (−15 %) | infobulle de bataille | non | — |
| Grain, convois, pillage | oui : convois chargés ou vides, croix de pillage, « Convoi pillé » | oui | — |
| Commerce, maturité | liens dorés seulement quand un royaume est sélectionné | partiellement | les liens hors sélection |
| Droit de passage, intrusion | panneau du royaume ; alerte d'intrusion | non | rien sur la frontière |
| Trêve | infobulle et HUD | non | — |
| Grandes marches (≥ 80) annoncées à tous | oui : flèche de couleur | oui | — |
| Châteaux de tous visibles, sans garnison | oui | oui | — |

---

## 8. Les choix techniques et leurs raisons

« Raison documentée » = écrite dans le code, un commit, le `README` ou le `CLAUDE.md`. Sinon, c'est écrit.

| Choix | Raison documentée | Coût en performances |
|---|---|---|
| **Monde continu sur grille invisible (20 u)** | Commit `fbe8630` (« Pivot ») : « Remplace la logique TD Royale par un monde 2D continu… pathfinding A* lissé ». `terrain.ts` : « Le monde est continu ; la grille n'est qu'un échantillonnage interne ». `README` : grille « jamais affichée ». `CLAUDE.md` : « aucune case visible, déplacements libres ». | Génération : non mesurée. Mémoire : environ 50 000 cases × quelques octets, négligeable. |
| **Influence = max de (1 − d/R), grille de 50 u** | Origine : commit `d5aa39d` (« Géographie stratégique : territoire… »). Le choix du maximum plutôt que d'une somme, et l'absence de terrain, ne sont **pas justifiés** dans le code ni les commits. | Estimation : environ 440 cases par château, 160 par village, 280 par tour, soit environ 15 000 à 30 000 opérations par recalcul pour 14 joueurs, une fois par seconde : négligeable (< 1 ms). Pas de mesure isolée. |
| **Pathfinding A* par armée, lissage glouton** | Commit `fbe8630`. `nav.ts` : lissage qui « ne raccourcit jamais à travers un terrain plus coûteux ». | Mesuré (ancienne version, 49 bots, `docs/diagnostic/perf-reference.txt`) : 17,9 % du temps de simulation, 0,87 ms par tick, 19 appels par seconde de jeu. Pas de mesure à 14 joueurs. |
| **Frontières en marching squares lissés (Chaikin)** | Commit `5459dfd` : « contours vectoriels continus… frontières nettes », en même temps que le retrait de l'usure. `politics.ts` : « plus de créneaux le long des rivières ». | Non mesuré. Estimation : contours d'environ 8100 cases × nombre de royaumes (14 parcours de grille), canvas de 720² repeint et `Graphics` des frontières reconstruit, **chaque seconde même sans changement**. Quelques ms par seconde. |
| **Brouillard en canvas 2D (720 px)** | Commit `cd3f203` (« brouillard allégé… le terrain reste lisible »). | Non mesuré. Estimation : composition de 720² px, flou CSS du masque, un dégradé par cercle de vision, toutes les 120 ms, sur le fil principal. Probablement le calque CPU le plus cher côté client. |
| **Armées en `Graphics` redessinés à chaque image** | Pas de raison écrite ; c'est le style de tout le rendu (dessin procédural « carte dessinée », `shapes.ts`). | Non mesuré. Coût proportionnel au nombre d'entités visibles (bâtiments, armées, convois, étiquettes), sans mise en cache. Ancienne mesure en rendu logiciel sans carte graphique (non représentative) : 50 ms de rendu PixiJS par image à 49 bots. |
| **Terrain en shader** | `terrainShader.ts` : « contours nets à tous les zooms (anticrénelage par fwidth) ». Direction « parchemin » voulue par le `CLAUDE.md`. | Coût sur la carte graphique, par pixel, arbres compris (9 tests par pixel en forêt). Non mesuré. |
| **Simulation dans le fil du navigateur** | Pas de réseau pour l'instant (`CLAUDE.md`). | Mesuré aujourd'hui (graine 1, 14 bots, archipel, `npm run sim`) : 0,43 ms de simulation + 0,33 ms de bots par tick en moyenne, pire tick 11,4 ms. Ancienne mesure à 49 bots : 4,89 ms par tick en moyenne. |
| **Vue filtrée identique pour les bots** | `CLAUDE.md` : les bots « voient la même vue filtrée qu'un humain et envoient les mêmes commandes ». | Mesuré (ancienne version, 49 bots) : vues des bots 16,8 % du temps. |

---

## 9. Ce qui serait facile ou difficile à changer

| Axe | Difficulté | Pourquoi (fichiers, risques) |
|---|---|---|
| **Changer la formule d'influence** (portée, poids, propagation) | **Facile** pour la formule, **moyen** pour ses suites | Une seule fonction pure, `computeTerritory`, avec `territoryRadius` (`shared/src/sim/territory.ts`), lue par tous : construction, vision, intrusion, ravitaillement des champs, aperçu du client (`build.ts`), carte politique. La sortie (`owner` par case) ne change pas de forme, donc le rendu suit sans retouche. Le déterminisme est garanti si la fonction reste pure. **Mais** les deux autres définitions de zone (`castleZone` : château le plus proche ; `capture` : disque) ne suivront pas : il faudrait les aligner ou accepter l'écart. Les tests de zone et de construction, et les bots qui raisonnent en distances (`strategic.ts`), seraient touchés. Pour ajouter une somme d'influences, il faut garder la valeur par case (champ absent de `TerritoryGrid`). |
| **Faire dépendre l'influence du terrain** (eau, rivières, relief) | **Moyen** | `computeTerritory(buildings, alive)` ne reçoit pas le terrain : il faut l'ajouter aux appelants (`territory`, `inBuildZone`). Une propagation (inondation à coût, Dijkstra) remplacerait les disques. Elle coûterait plus cher qu'un disque, à recalculer chaque seconde. La grille du territoire (50 u) et celle du terrain (20 u) n'ont pas la même maille. Le test de disque de `capture` et `castleZone` à vol d'oiseau resteraient purement géométriques. |
| **Changer la façon dont les armées se déplacent ou se battent** | **Moyen** | Systèmes séparés : `moveArmies`, `resolveContacts` (`armies.ts`), `stepBattles` (`battles.ts`), `stepSieges` et `stepCastleFire` (`siege.ts`). Ordre fixe dans `Match.step`. Mais une armée est **un seul disque partout** : simulation, vue (`ArmyView`), rendu, bots (estimations de force, `castleNeed`, `forceNear`), tests de scénario (`blockade.test.ts`, `battles`, `retry`…). Changer la règle de combat (formule) est local ; changer la **nature** d'une armée (formation, plusieurs unités, front) toucherait tout. Les bots sont le point le plus fragile : `strategic.ts` fait plus de 1300 lignes dans une seule classe. |
| **Rendre visible une règle aujourd'hui invisible** | **Facile** si l'information est déjà dans la vue ; **moyen** sinon | Le client ne fait que dessiner la `WorldView`. Déjà disponibles : portées, rayons, routes, maturité du commerce, `consolid`, `distanceFactor`, `supplied`. Il suffit d'un calque dans `worldRenderer.ts`. Absents de la vue, donc à ajouter dans `buildView` (et à filtrer par le brouillard) : rattachement des bâtiments à leur château, force d'influence par case, effet du terrain sur la vitesse, intrus privés de routes. Le seul risque pour la simulation est la taille de la vue. |
| **Refaire la direction artistique sans toucher à la logique** | **Facile à moyen** | Le rendu est entièrement dans `client/src/render/` et ne modifie jamais la simulation. Le terrain est déjà un shader « parchemin » (`terrainShader.ts`). Les bâtiments et armées sont des fonctions de dessin isolées (`shapes.ts`). **Mais** : (1) il existe **deux** rendus du terrain à garder d'accord, le shader et `terrainImage.ts` pour la minimap ; (2) les seuils de zoom, les tailles minimales à l'écran et les priorités d'étiquettes sont écrits en dur dans `worldRenderer.ts` (pas dans `config.ts`) ; (3) les couleurs des joueurs sont choisies dans `shared` (`defs.ts`, `colors.ts`) contre le fond parchemin : changer le fond oblige à revoir la palette et ses écarts OKLab. |

---

## 10. Zones floues

**Non confirmé :**
- La raison du **maximum** d'influence (plutôt qu'une somme) et de l'absence de terrain dans le territoire : rien dans le code ni les messages de commit.
- Les coûts du rendu côté client à 14 joueurs : aucune mesure sur une vraie carte graphique. La seule mesure (`perf-reference.txt`) est ancienne (avec mercenaires et feu), à 49 bots, en rendu logiciel.
- Le contraste réel à l'écran des couleurs `0x2a2a2a` et `0xdcbeff` : jugé d'après les codes de couleur seulement.

**Code mort ou à moitié branché :**
- `fight()` (`shared/src/sim/combat.ts`) : l'ancienne résolution instantanée, appelée nulle part. Les batailles passent par `battles.ts`.
- `Building.lastHitBy`, `lastHitCount` : initialisés, jamais lus.
- `Building.prodAcc` : remis à zéro à la capture, jamais incrémenté.
- `Building.garrison` : toujours 0 hors villes libres non prises.
- `RES_COLORS.pasture` (`worldRenderer.ts`) : couleur d'une ressource supprimée.
- Commentaire « cendres sous les bâtiments, flammes au-dessus ; la fumée… » (`worldRenderer.ts`, constructeur) : le feu a été retiré.
- `PoliticalMap` (`politics.ts`) :
  - l'en-tête dit les zones « fusionnées par camp (joueur et alliés de pacte) », mais le code fait une zone **par joueur** ;
  - `best` vaut toujours 1, donc `fade` et le centre « pondéré par l'influence » ne pondèrent rien : ce sont des restes d'une version où l'influence était transmise ;
  - le tableau `owner` est rempli mais pas lu.
- `Fog.explored` : tenu à jour toutes les 120 ms, mais il ne sert qu'à `explored01`, utilisé par l'infobulle. Aucun effet visuel.
- Le territoire est recalculé chaque seconde même sans changement, avec un nouveau numéro de version. Côté client, `politics.update(..., force = true)` repeint tout chaque seconde.

**Incohérences :**
- `README` : la grille de 20 u « ne sert qu'au terrain et au pathfinding ». Elle porte aussi les routes émergentes (`traffic`, `roadOn`), et le territoire a sa propre grille de 50 u, non mentionnée à cet endroit.
- Valeurs par défaut de la carte :
  - `createGame` prend `continent` si `map` est absent ;
  - `gameOptionsFromArgs` (scripts) prend `random`.
  - Le `CLAUDE.md` demande de toujours préciser `map=`, ce qui évite l'écart dans les mesures.
- `CONFIG.world.size` est un réglage global **modifié en cours de route** :
  - `scaleWorld` l'écrit avant chaque partie ;
  - `shared/test/helpers.ts` le force à 4800 pour les tests ;
  - `withMapSettings` modifie temporairement `CONFIG.terrain`, `fertility` et `water`.
  - `PoliticalMap`, `Fog`, `Camera` et `Minimap` lisent la taille à leur construction.
  - Cela fonctionne tant qu'une seule partie existe à la fois.
- Le `CLAUDE.md` interdit les règles cachées. Plusieurs règles ne sont visibles qu'en texte (infobulle, HUD) ou pas du tout (§7) : fusion au contact, routes refusées aux intrus, rattachement des bâtiments à un château. Ce n'est pas une contradiction de code, mais un écart avec la règle.
- L'amélioration d'un château ne marque pas le territoire comme changé. Le rayon agrandi apparaît au recalcul suivant (moins d'une seconde) : invisible en pratique.

**Captures** : voir `docs/captures/` (graine 1, 14 bots, archipel, spectateur, minute 9) :
- `1-vue-ensemble-zoom-min.png` ;
- `2-frontiere-zoom-moyen.png` : milieu des deux châteaux rivaux les plus proches, zoom 0,45 ;
- `3-armee-en-marche-zoom-max.png` : la plus grosse armée en marche, zoom 2,2.

Elles sont prises en rendu logiciel (navigateur sans carte graphique) : les couleurs et la géométrie sont fidèles, la fluidité ne l'est pas.
