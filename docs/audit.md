# Audit complet — TW Royale

> **La phrase de référence** : « Prends des villages, ta réserve grandit ; plus ta réserve est grande, plus tu peux attaquer de châteaux ; détruis tous les châteaux d'un royaume pour l'éliminer. »
>
> Aucune ligne de code, de config ou de test n'a été modifiée pendant cet audit. J'ai seulement lu le code et lancé des parties de mesure.

**Sources des mesures**

| Mesure | Réglages | Fichier |
|---|---|---|
| Analyse d'une partie de bots | seed 1, 49 bots, 25 min | scratchpad `audit/analyze49.txt` |
| Profil CPU du serveur | 49 bots, 15 min | scratchpad `audit/prof` |
| Partie vue côté joueur | navigateur headless, seed 3, 14 bots | — |

Les captures d'écran sont dans `docs/diagnostic/audit/`. Elles sont ignorées par git.

---

## 1. Inventaire des mécaniques

**Légende**

| Colonne | Valeurs |
|---|---|
| Lisible (à l'écran) | ✅ oui · ½ à moitié · ❌ non |
| Lien (avec la phrase) | **E** essentielle · **U** utile · **S** superflue |
| Reco (recommandation) | **G** garder · **Si** simplifier · **X** supprimer |

### 1.1 Simulation (`shared/src/sim`)

| Mécanique | Ce qu'elle fait | Où | Lisible | Lien | Reco |
|---|---|---|---|---|---|
| Réserve | Soldats disponibles. Châteaux et villages la remplissent jusqu'à un plafond. | reserve.ts | ✅ | E | G |
| Villages | Ajoutent de la production à la réserve. L'apport décroît (×0,85 par village) et baisse avec la distance au château. | reserve.ts, villageDistanceFactor | ½ (malus distance invisible) | E | Si (une règle simple) |
| Châteaux | Produisent, fixent le plafond. Un château en plus coûte 450 × 1,8ⁿ. | reserve.ts, commands.ts | ✅ | E | G |
| Amélioration de château (200 / 450) | Plus de production et de plafond | commands.ts | ½ | U | Si |
| Siège proportionnel | Vitesse = (n / armée pleine)^0,78. Décroît de 2 %/s une fois le bâtiment libre. | siege.ts | ✅ (anneau + durée) | E | G |
| Tir du château | 1,5 homme/s dans un rayon de 230 | castleFire | ❌ (pertes non montrées) | U | Si (montrer ou retirer) |
| Tours | Vision 420, ralentissement ×0,7 à 220, dégâts infimes, alerte | towers | ½ | U (vision) | Si (vision seule) |
| Batailles | Durent environ 5 s. Les effectifs se soustraient ; le vaincu recule avec −15 %. | battles | ✅ | E | G |
| Fusion d'armées, max 6 armées | — | armies.ts | ✅ | U | G |
| Vitesse selon la taille | Une grosse armée va plus lentement | armies.ts | ❌ | U | G (à afficher) |
| Terrain : forêt, eau, gués | Modifie la vitesse ; l'eau bloque | nav.ts | ½ | U | G |
| Routes émergentes (×1,4) | Les passages répétés créent une route | roads.ts | ½ | S | X |
| Champs : fertilité, pousse 45 s, coût +25 % par champ | Le grain est stocké sur place, puis livré | fields / carts.ts | ½ | S | Si |
| Charrettes / convois de grain | Livrent le grain au dépôt le plus proche. On peut les piller. | carts.ts | ❌ (trop petits et trop nombreux) | S | X |
| Pillage de champs | Une armée vole le grain stocké | carts.ts | ½ | S | X |
| Ressources spéciales : filon d'or, pêcherie | Revenu en plus | world gen | ½ | S | X |
| Marchés, commerce ouvert, caravanes | Revenu de commerce entre royaumes, caravanes chassables | trade.ts | ❌ | S | X |
| Pactes (max 3), étiquette « traître » | Alliances | diplomacy | ½ | U | Si |
| Neutres : camps, sites, sites riches au centre | Butin ou revenu ; premier objectif | neutrals | ✅ | U | Si (camps = villages neutres) |
| Trêve de 2 min | Les châteaux sont inattaquables au début | game.ts | ✅ | U | G |
| Brouillard, effectifs arrondis par paliers | — | visibility.ts | ✅ | U | G |
| Territoire (zone où l'on peut bâtir) | Recalculé après chaque prise | territory | ✅ | U | Si (coût CPU) |
| Butin de prise (village 10 %, château 30 %, autres 5 %) | Transfert d'or | siege.ts | ✅ (texte « +N or ») | U | Si (voir §4) |
| Victoire au score (30 min) | — | checkScoreVictory | ½ | U | G |
| Domination (alliance) | Exige une alliance d'au plus 3 membres ; ne se déclenche presque jamais | checkDomination | ½ (bandeau confus) | S | X |
| Annonce de marche, alertes regroupées | — | client + sim | ✅ | U | G |
| Feu | Tout le système tourne avec `enabled: false` | fire.ts, fireView, rendu du feu, bot fireplay | ❌ | S | X (code mort) |

### 1.2 Bots (`shared/src/bots`)

| Mécanique | Ce qu'elle fait | Lien | Reco |
|---|---|---|---|
| BotRunner : réflexion toutes les 2 s sur une vue filtrée et une mémoire | — | E | G |
| Économie : champs, villages, marchés, tours | Construit en masse : 27 villages par bot | U | Si |
| Défense, armées inactives, éclaireurs | — | E | G |
| Campagne et cible château, raids, cibles neutres | — | E | G |
| Chasse aux caravanes, fireplay (feu désactivé) | — | S | X |
| Diplomatie | — | U | Si |
| Hésitation selon la qualité, profils de personnalité | — | U | G |

### 1.3 Client (`client/src`)

| Élément | Lisible | Lien | Reco |
|---|---|---|---|
| Barre du haut : or, réserve, armées, curseur d'envoi | ✅ | E | G |
| Classement par puissance | ✅ | U | G |
| Panneau « Mon royaume » : revenu, commerce, alliance | ½ | U | Si |
| Barre de construction : château, champ, marché, tour, village | ✅ | ½ | Si (château et village seulement) |
| Objectifs « Premiers pas » | ✅ | U | G (ne garder que les étapes de la phrase) |
| Carte de fertilité (touche F), étiquettes (Tab), routes, caravanes, charrettes | ❌ (bruit) | S | X |
| Minicarte, spectateur, journal | ✅ | U | G |
| Barres de vie (HP) des bâtiments | ❌ (jamais affichées) | S | X |

### 1.4 Code mort et config inutilisée

| Type | Éléments |
|---|---|
| Config jamais lue | `army.siegeDamagePerSoldier` ; `bots.unseenCastleGuess`, `threatShare`, `recallShare`, `recallDistance`, `fogGrowthSeconds` ; champs de profil `attackShare`, `farTrade` |
| Config sans effet | `domination.lateKingdoms/lateShare` : lateShare vaut share |
| Fonctions jamais appelées | `armyStrength` (lifecycle.ts), `cartTripEstimate` (carts.ts), `burningAt` (fire.ts), `roadAt` (roads.ts), `routeIncome` (trade.ts), `secToTicks` (config.ts), `RES_NAMES` (worldRenderer.ts), `NEUTRAL_COLOR` (defs.ts) |
| Systèmes morts | Feu complet (environ 144 lignes, plus la vue, le rendu et le bot). `hp` des bâtiments : seul le feu l'abîme, donc les barres de vie ne s'affichent jamais. Hook `ExtraCost` de nav.ts (murs) sans utilisateur. |
| Commentaires périmés | « murs » : fire.ts:2, nav.ts. « seigneur / vassaux » : politics.ts:1 et 250, game.ts:111 et 421, armies.ts:54. « levée » : strategic.ts:551. |

---

## 2. Ressources et économie

| Ressource | Source | À quoi elle sert | Utile toute la partie ? |
|---|---|---|---|
| **Soldats (réserve)** | Châteaux et villages, **gratuitement** | Tout : sièges, batailles, défense | ✅ |
| **Or** | Grain livré (31 %), revenu des châteaux et des sites, commerce (5 %), pillages (6 %), butin transféré | Seulement des bâtiments et les améliorations de château | ❌ |
| **Grain** | Champs | Converti en or à la livraison | ❌ (simple intermédiaire) |

**L'or s'accumule** (49 bots, médianes par bot)

| Minute | Or en caisse | Or gagné | Réserve |
|---|---|---|---|
| 2 | 71 | 259 | 96 |
| 8 | 1 712 | 4 872 | 46 |
| 16 | 6 839 | 17 070 | 52 |
| 24 | 14 252 | 36 061 | 81 |

**Pourquoi les bots thésaurisent.** L'or n'achète jamais de soldats. Une fois les bâtiments utiles posés, il n'a plus d'usage :
- un nouveau château coûte de plus en plus cher (450 × 1,8ⁿ) ;
- un nouveau village rapporte de moins en moins (×0,85 chacun).

La réserve, la vraie ressource, plafonne bas (36 à 81 de médiane) car les soldats repartent aussitôt en siège.

**Champs, marchés, convois, caravanes : ont-ils une raison d'être ?** Non. Ils produisent tous de l'or, et l'or ne sert pas la phrase. Ils coûtent :
- 28 % du temps de tick (les charrettes) ;
- des centaines de petits objets à l'écran ;
- 541 champs et 81 marchés posés par les bots, sans effet sur la conquête.

---

## 3. Expérience joueur (seed 3, 14 bots)

Le royaume « Vous » était joué par le bot `seigneur`, pour avoir une partie reproductible. **Il est éliminé à 6 min 16 s** par Jorund. À ce moment il ne possède aucun village. Il avait bâti 1 château, 5 champs, 1 marché, 2 tours et 3 villages.

| Moment | Capture | Où suis-je ? | Qu'est-ce qui me menace ? | Que dois-je faire ? |
|---|---|---|---|---|
| **Début (1:34)** | p14-1-debut | ✅ Château au centre, « Vous », frontière bleue | ½ La trêve est affichée. On voit les camps (7, 8, 10) mais pas les voisins. | ½ « Premiers pas » guide bien. Mais 5 boutons (dont Champ et Marché), « Commerce ouvert 6/6 » et « Domination : all… » brouillent la priorité. |
| **Crise (3:18)** | p14-3-crise | ✅ | ❌ Une armée de 34 arrive au sud. Rien ne dit qu'elle vient pour moi, ni de qui elle est. Le toast « Ygraine ferme son commerce » prend la place d'une alerte. | ❌ Réserve 15/160, 35 soldats en campagne loin. Aucun indice « rappelle tes armées ». Le siège en haut (« ⚔ 9 % · 193 s ») ne dit pas si c'est moi qui assiège ou si on m'assiège. |
| **Milieu (≈ 7 min)** | p14-2-milieu | — | Le joueur est déjà éliminé. Pas de « milieu de partie » à 14 bots sur ce seed. | — |

**Les moments confus**
1. **Bruit visuel.** Charrettes, caravanes, routes et champs sont plus nombreux que les armées. L'œil ne trouve pas les menaces.
2. **Messages hors sujet.** Les messages de commerce et de domination concurrencent les alertes militaires.
3. **Mort trop rapide.** Moins de 7 min, sans avoir vu venir la défaite. La perte des villages est en continu ; on ne sait pas qui les prend.
4. **Fluidité.** 4 img/s en headless, pire image 270 à 400 ms. Le logiciel de rendu (SwiftShader) fausse cette mesure (voir §4).

---

## 4. Explications (sans correctif)

### 4.1 Environ 88 sièges par minute

Mesure : 85,4 sièges/min sur 49 bots, soit environ **1,7 siège/min par bot**.

**Cibles**

| Cible | Part |
|---|---|
| Villages de joueurs | 71 % |
| Camps neutres | 10 % |
| Champs neutres | 7 % |
| Villages neutres | 7 % |
| Sites (joueurs et neutres) | 5 % |
| Châteaux | **1 %** |

**Issues**

| Issue | Part |
|---|---|
| Pris | 59 % |
| Retombé à zéro (abandon médian au bout de 34 s) | 27 % |
| Remplacé par un autre assiégeant | 15 % |

**Causes**
- Les bots ont bâti **1 347 villages**, soit environ 27 par bot. Il y a donc des cibles partout, sur toutes les frontières.
- Attaquer ne coûte rien : les soldats sont gratuits et reviennent seuls.
- Les bots ne visent les châteaux que tard (1 % des sièges). La phrase dit pourtant « attaquer des châteaux ».

### 4.2 Environ 700 k d'or de butin

- 923 prises de villages ont rapporté 668 k, soit 10 % de l'or du perdant à chaque fois. Le perdant avait en moyenne **7 241 or** au moment de la prise.
- Le butin est gros parce que les caisses sont pleines (voir §2), pas parce que le taux est trop haut.
- Les 21 prises de châteaux n'ont rapporté que 28,8 k.
- **Conséquence** : le butin se calcule sur un stock inutile. Il récompense le fait de piller un hamster, pas de conquérir.

### 4.3 Les 57 reprises en moins de 60 s

- 57 villages ont été repris dans la minute, sur 923 prises. Dans 40 cas, c'est l'ancien propriétaire qui reprend.
- Les villages repris sont à une distance médiane de 351 du château qui reprend et de 381 du château qui perd. Pour toutes les prises, c'est 390 et 347. Les deux châteaux sont donc à moins de 500, la distance où la production est encore pleine.
- La règle de distance ne départage donc rien. Le siège proportionnel ne freine pas non plus : l'armée médiane d'une reprise compte 81 hommes, une armée pleine pour un village.
- **Cause** : les villages sont posés **sur des frontières serrées** (14 à 49 royaumes) et deux armées voisines y ont la même force.

### 4.4 Temps de tick

Le jeu tourne à 10 ticks/s, soit un **budget de 100 ms** par tick.

| Mesure (49 bots) | Valeur |
|---|---|
| Tick moyen | 22 ms |
| p99 | 78 ms |
| Pire tick | 116 à 167 ms (dépasse le budget) |

**Où part le temps.** Deux mesures sont croisées : les compteurs du bench et un profil CPU de Node (`--cpu-prof`, 15 min).

| Poste | Part | Cause |
|---|---|---|
| Charrettes (`stepCarts`) | 22 à 28 % | À chaque tick, boucle sur **tous les champs**. Pour chacun : `fieldSupplied` (territoire), puis `depotFor`, qui **parcourt tous les bâtiments**. Coût O(champs × bâtiments), plus un parcours complet à chaque vol. |
| Vues des bots, vision | 45 % (bench) | `reserveInfo(world, pid)` recalcule **tous les joueurs** à chaque vue de bot (view.ts:121). `castlesOf` recopie et filtre tous les bâtiments (view.ts:138, nextCastleCost). |
| Sérialisation réseau | 14 % | — |
| Territoire | 5 % | Recalcul complet après chaque prise, environ 40 par minute |
| Ramasse-miettes (GC) | 6 % | Tableaux temporaires (spread, filter) |
| Bots (décision) | 6 % | Raisonnable |

**Racine** : le nombre de bâtiments (1 347 villages et 541 champs) multiplie des boucles quadratiques.

### 4.5 Les 23 img/s

- En jeu local, la **simulation et tous les bots tournent dans le fil principal du navigateur**, en même temps que le rendu PixiJS. À 49 bots, un tick moyen de 22 ms avec des pointes à 78–160 ms vole directement le temps des images.
- **Rendu** : `worldRenderer` redessine à chaque image beaucoup d'objets Graphics. Couches redessinées : zone, fantômes, bâtiments, routes, caravanes, ressources, feu, armées, batailles, chemins, survol, aperçu, étiquettes, noms, frontières. Dans le profil, la triangulation Pixi (buildLine, triangulate) pèse environ 9 %, les frontières (politics.ts) environ 0,5 %.
- **Ce que je n'ai pas pu mesurer** : le coût de chaque couche sur un vrai GPU. En headless, le rendu passe par SwiftShader : 85 à 88 % du temps est du code natif. La mesure n'a donc aucun sens.
- **Outil qui manque** (décrit, pas ajouté) : un chronomètre par couche dans `worldRenderer`, avec `performance.now()` avant et après chaque `draw*`, une moyenne glissante, et un affichage avec `?fps=1`. À compléter par l'onglet Performance de Chrome sur ta machine.
- **Il me faut ton chiffre** : dans quelles conditions as-tu vu 23 img/s ? Nombre de bots, navigateur, GPU.

---

## 5. Bots

**Comment ils décident.** Toutes les 2 s, chaque bot reçoit `viewFor(bot)` : une vue filtrée par le brouillard, plus une mémoire de ce qu'il a déjà vu. Il enchaîne ensuite :

| Ordre | Étape |
|---|---|
| 1 | Diplomatie |
| 2 | Feu (désactivé) |
| 3 | Économie |
| 4 | Caravanes |
| 5 | Militaire : défense, armées inactives, éclaireurs, campagne ou château, raids, neutres |
| 6 | Suivi des armées |
| 7 | Ordres de bataille |

Il hésite avec une probabilité de 1 − (0,6 + 0,4 × qualité).

**Ont-ils plus qu'un humain ?**

| Point | Avantage ? | Détail |
|---|---|---|
| Information | Non | Même brouillard. La mémoire n'est pas plus forte que celle d'un joueur attentif. |
| Vitesse de décision | Oui, en volume | Une décision toutes les 2 s, mais pour 6 armées et toute l'économie, **sans fatigue ni coût d'attention**. Un humain ne gère pas 27 villages et 11 champs à la main. |
| Coordination | Oui | Ils réagissent à toutes les alertes en même temps, sans délai d'écran. |

**Rendent-ils le jeu illisible ?** Oui, surtout par le **volume** :
- environ 1 800 bâtiments posés, dont 1 347 villages ;
- 85 sièges/min ;
- un flot de charrettes et de caravanes.

Le joueur humain ne peut ni suivre ce rythme ni le voir.

---

## 6. Synthèse (5 min)

### Les 5 pires problèmes

| # | Problème | Cause racine |
|---|---|---|
| 1 | L'or ne sert à rien en milieu de partie : thésaurisation, butin énorme | Les soldats sont gratuits. L'or n'achète que des bâtiments, et ceux-ci rapportent de moins en moins. |
| 2 | Trop de villages et trop de sièges, du ping-pong, des châteaux rarement attaqués | Les villages sont bon marché, illimités et posables partout. Les bots en mettent sur toutes les frontières. Attaquer ne coûte rien. |
| 3 | Écran illisible, menace invisible, mort en moins de 7 min | Charrettes, caravanes, routes et champs noient les armées. Les alertes ne disent pas « qui vient vers moi ». |
| 4 | Ticks au-delà du budget à 49 bots, peu d'img/s en local | Boucles O(champs × bâtiments). Recalcul de la réserve de tous les joueurs à chaque vue de bot. La simulation tourne dans le fil du rendu. |
| 5 | Mécaniques mortes ou superflues : feu, HP, domination, commerce, routes, ressources spéciales | Couches ajoutées sans être retirées. Une vingtaine de symboles morts. |

### Jeu minimal (10 règles)

1. Chaque royaume commence avec 1 château et une réserve de soldats.
2. Les châteaux et les villages produisent des soldats dans la réserve, jusqu'à un plafond.
3. Envoyer des soldats crée une armée qui marche vers une cible. Grosse armée = armée lente.
4. Une armée sur un bâtiment ennemi l'assiège. Plus elle est grosse, plus le siège va vite. Partie, le siège retombe.
5. Un village pris passe au vainqueur et produit pour lui.
6. Deux armées ennemies qui se croisent se battent. Les effectifs se soustraient ; le vaincu recule.
7. L'or vient des villages et des châteaux. Il sert à bâtir des villages, des châteaux, et **à recruter des soldats en plus** (à trancher, voir plus bas).
8. Le nombre de villages par château est limité, et les villages se bâtissent seulement près d'un château.
9. Un château pris est détruit, ou change de main. Un royaume qui n'a plus de château est éliminé.
10. Trêve de 2 min au début. Victoire au dernier royaume, ou au score à 30 min.

**Supprimés** : feu, HP, routes, champs, charrettes, grain, marchés, caravanes, ressources spéciales, domination. Les tours sont à trancher.

### Plan proposé (à valider ensemble)

| Étape | Objectif | Changements | Critère mesurable |
|---|---|---|---|
| **1. Nettoyage** | Retirer le mort | Supprimer feu, HP, symboles et config inutilisés, commentaires périmés | Tests verts. Aucun export inutilisé. Bench identique à ±5 %. |
| **2. Économie à une boucle** | L'or redevient utile | Supprimer champs, charrettes, grain, marchés, caravanes, routes, ressources spéciales. L'or vient des villages et des châteaux. Il recrute ou il bâtit. | Or médian en caisse < 1 000 à 16 min. Butin total < 100 k. Tick moyen < 12 ms à 49 bots. |
| **3. Villages comptés** | Moins de sièges, de vraies cibles | Plafond de villages par château, rayon de construction autour du château. Bots : priorité aux châteaux une fois la réserve haute. | Villages au total < 400 (49 bots). Sièges < 40/min. Sièges de château ≥ 10 % des sièges. Reprises < 60 s : moins de 2 % des prises. |
| **4. Lisibilité** | Voir la menace | Moins de couches. Flèche et alerte « armée de X (N) marche vers toi ». Le jeton de siège dit qui assiège. | Sur seed 3 / 14 bots : survie > 10 min avec le bot seigneur. Les 3 questions (où, quoi, que faire) ont une réponse sur chaque capture. |
| **5. Performance** | Tenir le budget | Calculs mis en cache par tick (`reserveInfos`, `castlesOf`). Simulation locale dans un Web Worker. Chronomètres par couche de rendu. | p99 < 40 ms à 49 bots. ≥ 50 img/s sur ta machine. |

### Décisions de design à prendre

| Question | Options | Ma recommandation |
|---|---|---|
| À quoi sert l'or ? | a) recruter des soldats · b) bâtiments seulement · c) supprimer l'or | **a** : c'est le seul moyen de rendre l'or utile toute la partie et de relier économie et attaque. |
| Que devient un château pris ? | Détruit · capturé | **Capturé** : il compte pour éliminer le royaume, et le vainqueur grandit (cela suit la phrase). |
| Limite de villages ? | Par château · globale · aucune | **Par château** (par exemple 6) : c'est la seule qui pousse à prendre des châteaux. |
| Champs, commerce, caravanes ? | Garder · supprimer | **Supprimer** : aucun lien avec la phrase, 28 % du CPU. |
| Tours ? | Garder (vision seule) · supprimer | **Vision seule**, ou supprimer si l'étape 4 suffit. |
| Diplomatie et pactes ? | Garder · simplifier · supprimer | **Simplifier** : un pacte de non-agression, sans domination. |
| Nombre de bots par défaut ? | 14 · 49 | **14 à 20**, pour une partie lisible et un vrai milieu de partie. |
