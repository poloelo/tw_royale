# Audit gameplay, lisibilité et compréhension (v7)

Point de vue : un game designer qui découvre le jeu. Sources :
- **Captures réelles**, graine 7, 16 joueurs : arrivée, 1 min, 5 min, 12 min et fin. Mon siège était joué par le bot « Seigneur » : il a été vassalisé vers 5 min puis éliminé à 5:47, donc les vues de 12 min et de fin sont en spectateur.
- **Le code** (config.ts, sim/, client/).
- **Les 4 parties de diagnostic v7** : 49 bots, graines 1 à 4.

Avec 4 parties, les chiffres donnent des tendances, pas des certitudes.

Phrase de référence : *« Pose ton château, mets tes champs sur les bonnes terres, relie-les par des routes, envoie tes armées, allie-toi ou soumets les autres. »*

---

## A. Boucle de jeu

### En 5 étapes

| Temps | Ce que fait le joueur | Tension / décision | Temps mort |
|---|---|---|---|
| **0:00–0:20 Placement** | Choisit un emplacement de château | **Bonne décision** : fertilité, ressources, distance aux voisins | 20 s, c'est court pour lire la carte la première fois |
| **0:20–3 min Démarrage** | Pose 2 à 4 champs, prend les camps de départ, trace parfois une route | Où poser les champs (fertilité, exposition, distance au dépôt) | Le champ pousse 45 s, puis il faut attendre que la charrette arrive : la première minute paraît vide |
| **3–8 min Expansion et premier choc** | Villages, tours, premières attaques ; vassalisations en masse | **Pic de tension.** Le 1er château tombe à 2,5 min en moyenne et environ 13 vassalisations ont lieu entre 2 et 4 min (sur 49 joueurs) | Aucun, mais c'est brutal pour un débutant |
| **8–16 min Consolidation** | Grandes campagnes, vassaux, mercenaires (dès 10 min), hausse de production de fin de partie (dès 12 min) | Qui attaquer, quand se rebeller, à qui prêter allégeance | Modéré |
| **16–30 min Impasse** | Les gros royaumes s'observent avec des armées de milliers de soldats | Presque aucune : moins de 5 attaques de château par tranche de 2 min, contre 40 vers 4 min | **14 minutes creuses**, puis victoire au score |

Mesures v7 :
- **Royaumes restants** : 49 → 14,5 à 10 min → 8 à 15 min → 6,7 à 30 min.
- **Armée la plus grande** : de 300 à 10 min à **9 800 à 30 min**. Sur la capture de fin, Edmond garde 11 132 soldats chez lui, Sancha 8 198 et Tancrède 6 063.

**Moments forts** : premières attaques (2–6 min), batailles avec renforts, chute d'un seigneur qui entraîne ses vassaux, flèche d'une grande armée annoncée.

**Décisions vraiment intéressantes** :
- l'emplacement du château ;
- l'emplacement des champs ;
- le moment d'une attaque (quand la garnison adverse est sortie) ;
- accepter la vassalité ou se rebeller.

### Les stratégies

| Stratégie | Viable ? (v7, 4 parties) | Reconnaissable à l'écran ? | Ce qui y pousse |
|---|---|---|---|
| Rush | **Oui, dominante** : 2 victoires sur 4, 66 % des attaques réussies | Oui : flèches et attaques tôt | Voisin proche, camps de départ faciles |
| Économie | Oui : gagne au score si on survit au début | Moyen : beaucoup de champs jaunes | Rivières et terres riches |
| Défense (Tortue) | Oui : 1 victoire. Mais 93 % des tranches de 2 min sans attaque | Peu : tours et murs se voient mal de loin | Montagnes, position centrale menacée |
| Commerce | Fragile : 0 victoire en diagnostic. Edmond (Marchand) domine la partie capturée | Oui : lignes de caravanes | Marché voisin d'un allié |
| Diplomatie | Oui : 1 victoire | Peu : pactes et allégeances visibles seulement dans la liste | Voisins plus forts |
| Pillage | **Faible** : 0 victoire. Un pillage rapporte le grain stocké plus 15 or au plus | Moyen | Personnalité « Pillard » seulement |

Les styles sont surtout reconnaissables… parce que l'étiquette de personnalité des bots est écrite sous leur nom (« Pillard », « Tortue »). Pour le joueur, rien dans le jeu ne présente ces voies ni ne lui fait choisir l'une plutôt que l'autre. C'est la géographie et ses voisins qui décident pour lui.

---

## B. Mécaniques

Colonnes :
- **Phr.** : tient dans la phrase de référence ?
- **Vis.** : visible à l'écran ?
- **Comp.** : compréhensible sans tutoriel ?
- **Doub.** : fait doublon avec une autre mécanique ?
- **Déc.** : apporte une vraie décision ?

✔ oui, ~ en partie, ✘ non.

| # | Mécanique (une ligne) | Phr. | Vis. | Comp. | Doub. | Déc. | Reco |
|---|---|---|---|---|---|---|---|
| 1 | Placement du château (20 s, distances minimales, zones interdites) | ✔ | ✔ | ~ (disques rouges inexpliqués) | | ✔ | **Garder** |
| 2 | Amélioration du château (3 niveaux : revenu, production, garnison, défense, vision, zone) | ✔ | ✔ | ✔ | | ✔ | **Garder** |
| 3 | Production de soldats en garnison, avec plafond | ✔ | ✔ | ✔ | | ~ | **Garder** |
| 4 | Entretien par soldat (caisse vide = plus de production) | ✘ | ~ (survol de l'or) | ✘ | | ✘ (n'empêche pas les armées géantes) | **Simplifier** : désertion quand la caisse est vide |
| 5 | Champs : coût +25 % par champ, pousse 45 s, grain × fertilité | ✔ | ✔ | ✔ | | ✔ | **Garder** |
| 6 | Fertilité (×0,3 à ×2, calque F, aperçu du rendement) | ✔ | ✔ | ✔ | | ✔ | **Garder** |
| 7 | Charrettes : grain → or à l'arrivée, interceptables, escorte | ✔ | ✔ | ~ | **Oui, avec les caravanes** | ✔ | **Simplifier** : un seul « convoi » |
| 8 | Routes simples (T) : convois et armées plus rapides | ✔ | ✔ | ~ (outil caché derrière T) | ~ | ✔ | **Garder** |
| 9 | Marchés, routes commerciales et caravanes (propositions entre joueurs, coupure, pillage) | ~ | ✔ | ✘ (règles différentes des charrettes) | **Oui** | ~ | **Simplifier** : la route entre deux marchés n'est qu'une route qui rapporte |
| 10 | Ressources spéciales (filon d'or, pêcherie, pâturage) | ✔ | ~ (icônes minuscules au placement) | ~ (le pâturage est invisible) | | ✔ | **Garder** filon et pêcherie ; **simplifier** le pâturage |
| 11 | Tours : vision, alerte, tir lent, coût +60 %, espacement | ~ | ✔ | ~ (4 rôles) | | ~ | **Simplifier** : vision + alerte + tir, retirer la hausse de coût ou l'espacement |
| 12 | Murs, portes, bonus derrière un mur | ✘ | ✔ | ~ | ~ (avec les bonus de défense) | ~ | **Simplifier** : retirer les portes |
| 13 | Villages (mini-château, dépôt de grain, étendent la zone) | ✔ | ✔ | ✔ | | ✔ | **Garder** |
| 14 | Sites neutres : camp de bandits, hameau, mine, ville libre, camps de départ | ✔ | ✔ | ~ (5 sortes) | | ✔ | **Simplifier** à 2 sortes : « camp » (prime) et « site » (revenu) |
| 15 | Territoire : construction et vision dans sa zone, zone dessinée | ✔ | ✔ | ✔ | | ✔ | **Garder** (version v7) |
| 16 | Armées : envoi d'un % de la garnison, diviser, rappeler, stop ; vitesse selon effectif et terrain | ✔ | ✔ | ~ (raccourcis X/R/H inconnus) | | ✔ | **Garder** |
| 17 | Batailles progressives (~5 s, renforts, retraite coûteuse) | ✔ | ✔ | ✔ | | ✔ | **Garder** |
| 18 | Sièges et engins (le bonus de défense s'efface après 15 s + 30 s) | ✔ | ~ | ✘ | | ✔ (expert) | **Garder**, mieux l'afficher |
| 19 | Bonus défensifs (niveau du château, montagne, mur ; plafond ×1,6) | ~ | ✘ | ✘ | ~ | ~ | **Simplifier** : afficher la force estimée de la cible |
| 20 | Pillage des champs | ✔ | ✔ | ✔ | ~ (avec le vol de charrettes) | ~ | **Garder**, rendre plus rentable |
| 21 | Conquête → vassalité (tribut 30 %, nouveau départ ; 2e prise = élimination) | ✔ | ✔ | ✔ | | ✔ | **Garder** (excellent : on reste en jeu) |
| 22 | Rébellion (verrou 180 s, armée ≥ 60 % de celle du seigneur) | ✔ | ✔ (bouton) | ~ (conditions cachées) | | ✔ | **Garder**, afficher les conditions |
| 23 | Allégeance volontaire | ✔ | ✔ | ✔ | ~ | ✔ | **Garder** |
| 24 | Pactes (3 seigneurs au plus, marque « Traître ») | ✔ | ~ | ~ | ~ (avec l'allégeance) | ✔ | **Garder** |
| 25 | Royaume dominant (≥ 30 % de la puissance → plus d'allégeance possible) | ✘ | ✔ (bandeau) | ✘ | ✔ | ✘ | **Supprimer** |
| 26 | Mercenaires (dès 10 min, très chers, 180 s de vie) | ~ | ✔ | ✔ | | ~ | **Garder**, comme outil anti-impasse |
| 27 | Incendie volontaire (200 or, recharge 7 min), coupe-feu, extinction | ✘ | ✔ | ~ | | ✘ (0,3 incendie par partie) | **Supprimer** |
| 28 | Vent (8 directions, annoncé) | ✘ | ✔ (HUD) | ✘ | | ✘ (ne sert qu'à l'incendie) | **Supprimer** |
| 29 | Feu entre champs entassés | ✔ | ✔ | ✔ | | ✔ | **Garder**, déclenché par un pillage |
| 30 | Brouillard, effectifs approximatifs (~20), la forêt cache les armées | ✔ | ✔ | ~ (le « ~ » n'est pas expliqué) | | ✔ | **Garder** |
| 31 | Annonce des grandes armées (≥ 80 soldats) par des flèches | ✔ | ✔ | ✔ | | ✔ | **Garder** |
| 32 | Hausse de production de fin de partie (×2 entre 12 et 22 min) | ✘ | ✔ (HUD) | ~ | | ✘ | **Supprimer** : elle nourrit l'impasse |
| 33 | Victoire : domination (60 % des joueurs) ou score à 30 min | ✔ | ~ | ✘ (« 2 / 10 » cryptique) | | ✔ | **Garder**, clarifier |
| 34 | Démolition (25 % remboursés) | | ✔ | ✔ | | ~ | **Garder** |

**Bilan** : 34 mécaniques, dont une dizaine hors de la phrase de référence. Les gros doublons :
- caravanes et charrettes ;
- quatre systèmes diplomatiques (allégeance, pactes, dominant, rébellion) ;
- feu volontaire et vent.

---

## C. Lisibilité

| Élément | < 3 s ? | Distinct ? | Problème vu sur les captures |
|---|---|---|---|
| Carte (relief, eau, forêt) | ✔ | ✔ | Très belle. Halos clairs **crénelés** autour des rivières (bords en escalier), qui ressemblent à du brouillard levé |
| Royaumes (v7) | ✔ de loin | ~ | Contours nets et continus. Mais avec 16 joueurs, couleurs voisines : **2 jaunes** (Pépin, Edmond), **2 violets** (Aldric, Sigurd), **2 rouges** (Clovis, Daria), **2 bleus** (Ximena, Urraca). En fin de partie, les vassaux forment des enclaves éparpillées et les motifs (rayures, points, damiers) chargent la carte |
| Ma couleur | ✘ | ✘ | **Je suis bleu au placement, puis vert sombre ensuite** (couleurs réattribuées par voisinage). Le vert sombre est presque la couleur de l'encre |
| Armées | ✔ | ~ | Pastille de soldats et nombre. De loin, on ne distingue pas une armée d'une garnison |
| Effectifs | ~ | ✘ | Partout des nombres de même police : garnisons (pastille), armées (nombre seul), approximations (~20), batailles (7 ⚔ 84). Les noms de royaume chevauchent les chiffres (« EDM16ND », « CLOVI958 ») |
| Bâtiments | ✔ de près | ~ | De loin, les villages forment un semis de petites maisons avec chacune un nombre. Champs bien visibles |
| Routes | ✔ | ~ | Routes simples et routes commerciales se ressemblent de loin |
| Charrettes / caravanes | ✘ de loin | ✘ | Points minuscules. Charrette et caravane presque identiques |
| Batailles | ✔ | ✔ | « X ⚔ Y », barre, poussière : très lisible |
| Feu | ✔ | ✔ | Rare |
| Alertes | ✔ | ✔ | Bandeaux et notifications clairs, parfois longs (« Edmond domine (30 % de la puissance) : plus d'allégeance possible ») |
| Panneaux | ~ | ✔ | À 5 min, le panneau « Village de Daria » d'un **autre joueur** propose des boutons mercenaires (grisés) qui ne le concernent pas |
| Classement | ✔ | ~ | **Contradiction** : en haut « Plus grand royaume : Aldric 1 / 4 » (en membres), dans la liste Edmond 1er avec une couronne (en puissance). Vassal, on voit « Classement 1 / 13 » (le rang du royaume du seigneur) |
| Écran de fin | ~ | ✔ | La cause est claire (« Château pris une seconde fois par Magnus »). Mais le tableau aligne 15 lignes « … en vie », sans rang ni vainqueur |

**En 3 secondes à 5 min** (carte entière) : on voit 13 zones colorées, leurs noms et quelques grosses flèches. On ne voit pas qui est fort, ni où l'on est soi-même (vert sombre, petit). La minimap aide.

**En 3 secondes à 12 min** : une mosaïque de 8 royaumes morcelés et très hachurés, couverte de nombres. On repère les gros royaumes grâce à leur nom en grand. On ne comprend pas qui menace qui.

---

## D. Un nouveau joueur, minute par minute

| Moment | Il sait quoi faire ? | Ce qu'il comprend / rate |
|---|---|---|
| **Arrivée (placement, 20 s)** | ~ | Le bandeau dit « Posez votre château n'importe où — 13 s », mais une bonne part de la carte est couverte de **disques rouges** jamais expliqués (zones interdites, de la même teinte que le joueur rouge). Au survol, l'infobulle répond (« Trop près d'un site neutre », fertilité ×0,69, touche F). Les ressources spéciales sont des icônes minuscules. Il pose son château vite, sans exploiter la fertilité |
| **0:20** | ✔ | La caméra recentre sur son château, notification « Le brouillard tombe ! ». Sa couleur a changé : il cherche un instant où il est |
| **0:30–1:30** | ~ | Il voit la barre de 5 bâtiments, construit un champ… qui ne rapporte rien pendant 45 s, puis une charrette part. Le lien champ → charrette → or se comprend seulement au survol |
| **1:30–2:30** | ✘ | **Comment envoyer des soldats ?** Rien ne dit qu'il faut cliquer son château, régler le %, puis cliquer une cible. Les camps de bandits (primes faciles) passent souvent inaperçus |
| **2:30–5:00** | ✘ | Un voisin attaque (1er château pris à 2,5 min en moyenne). Il devient **vassal** : bandeau « Vassal de Ximena (tribut 30 %) » et bouton « Se rebeller ». Il comprend qu'il a perdu quelque chose, pas comment s'en sortir (verrou de 180 s, seuil de 60 % non affichés) |

**Quand il perd** : la cause est écrite (« Château pris une seconde fois par Magnus »). Mais il ne sait pas **pourquoi** : garnison sortie, bonus défensif adverse, attaque à deux. Le tableau ne lui apprend rien.

### Les 10 questions d'un débutant

| Question | Le jeu répond ? |
|---|---|
| 1. Pourquoi ces disques rouges au départ ? | ~ au survol seulement |
| 2. Quelle est ma couleur ? | ✘ elle change après le placement |
| 3. Comment j'envoie mes soldats ? | ✘ |
| 4. Pourquoi mon champ ne rapporte rien ? | ~ le panneau du champ montre la pousse et le grain |
| 5. C'est quoi ces petits points qui bougent sur les lignes ? | ~ au survol |
| 6. Pourquoi je ne peux pas construire ici ? | ✔ « Hors de votre zone constructible » et contour de la zone |
| 7. Ce nombre, c'est une armée ou une garnison ? Et « ~50 » ? | ✘ |
| 8. Je suis vassal : je perds quoi, je peux faire quoi ? | ~ le tribut est indiqué, pas les conditions de rébellion |
| 9. Comment on gagne ? | ✘ « Plus grand royaume : X — 2 / 10 » est cryptique ; « score à 30 min » apparaît à 12 min |
| 10. Pourquoi j'ai perdu avec plus de soldats ? | ✘ la force défensive (garnison × bonus) n'est jamais montrée avant l'attaque |

---

## E. Profondeur pour un joueur expérimenté

Ce qu'un expert exploite et que le débutant ignore :
- le placement sur les terres riches et les ressources ;
- espacer ses champs (feu) et les relier par des routes ;
- intercepter charrettes et caravanes, escorter les siennes ;
- attaquer quand la garnison est sortie (alertes des tours) ;
- tenir un siège 45 s pour effacer le bonus défensif ;
- renforcer une bataille en cours, ou battre en retraite tôt ;
- vivre en vassal (le tribut ne prend que 30 %) et choisir le moment de la rébellion ;
- jouer des pactes contre le leader ;
- utiliser les mercenaires dès 10 min.

**Verdict** : la maîtrise possible est **largement suffisante, voire trop cachée**. Une bonne part de l'avantage expert vient de nombres invisibles : bonus défensifs, délai des engins, seuils de rébellion. C'est de la connaissance, pas de la lecture du jeu. À l'inverse, la **fin de partie manque de décisions** : une fois les armées géantes constituées, il n'y a plus rien à maîtriser.

---

## F. Synthèse

### Les 10 problèmes les plus importants, classés par impact

| # | Problème | Domaine | Solution simple |
|---|---|---|---|
| 1 | **Impasse de 16 à 30 min** : armées de milliers, presque plus d'attaques, victoire au score dans 3 parties sur 4 | Gameplay | Supprimer la hausse de production de fin de partie (`endgame.productionBoost` → 0) ; quand la caisse est vide, les soldats désertent au lieu de seulement cesser d'être produits |
| 2 | **Début trop brutal** : 1er château pris à 2,5 min, environ 13 vassalisations entre 2 et 4 min. Un débutant est soumis avant d'avoir compris | Gameplay / compréhension | Trêve de 3 min : pas d'attaque de château, camps et sites neutres autorisés. Ou garnison de départ plus forte |
| 3 | **Aucune prise en main** : envoyer des soldats, but du jeu | Compréhension | 4 objectifs en bandeau, cochés au fur et à mesure : « Posez votre château sur une terre verte », « Posez 2 champs », « Cliquez votre château puis un camp de bandits », « Tracez une route (T) » |
| 4 | **Couleurs** : royaumes voisins de teintes proches, et la couleur du joueur change après le placement | Lisibilité | Couleur du joueur fixe dès l'arrivée, vive et réservée (avec un liseré blanc) ; palette de 12 teintes très distinctes, nuances réservées aux vassaux |
| 5 | **Trop de nombres** de même apparence (garnisons, armées, approximations), qui chevauchent les noms de royaume | Lisibilité | De loin, n'afficher que châteaux et armées importantes ; garnisons des villages et hameaux au zoom proche ; garnison = pastille, armée = bannière ; masquer un nom de royaume là où il touche une étiquette |
| 6 | **Doublons** : caravanes et charrettes (règles de pillage différentes), quatre systèmes diplomatiques | Gameplay / compréhension | Un seul « convoi » avec les mêmes règles ; supprimer la règle du royaume dominant |
| 7 | **Feu volontaire et vent** : beaucoup de règles pour 0,3 incendie par partie | Gameplay | Supprimer l'incendie volontaire, le vent et le coupe-feu ; un champ pillé prend feu (le feu entre champs entassés garde son sens) |
| 8 | **Informations contradictoires** : « plus grand royaume » en membres contre classement en puissance ; « Classement 1 / 13 » quand on est vassal ; tableau de fin « … en vie » | Compréhension | Une seule notion (la puissance) ; barre séparée « Domination : 4 / 6 joueurs » ; vassal : « Votre seigneur est 1er » ; écran de fin avec vainqueur et rang final |
| 9 | **Carte de fin chargée** : motifs partout, royaumes morcelés en enclaves de vassaux | Lisibilité | Motif seulement entre deux voisins de couleurs proches ; enclaves des vassaux remplies à la couleur du seigneur, frontière interne seulement au zoom proche |
| 10 | **Forces cachées** : 26 % des attaques échouent au siège (effectif à 0,6 fois la défense réelle en médiane) sans que le joueur sache pourquoi | Compréhension | Avec une armée sélectionnée, le survol d'une cible affiche « Défense ≈ 180 (garnison 120 × bonus 1,5) → risquée » |

Petits défauts, à corriger au passage :
- halos crénelés autour des rivières ;
- disques interdits du placement en rouge (confusion avec un joueur) ;
- icônes de ressources trop petites au placement ;
- boutons mercenaires sur le panneau d'un bâtiment adverse ;
- étiquettes de personnalité des bots écrites sur la carte, qui laissent croire que c'est une information de jeu.

### Ce qui marche déjà bien, à ne pas toucher

- **Le style visuel** : carte dessinée, courbes de niveau, rivières, châteaux et champs lisibles de près.
- **Les batailles progressives** : « X ⚔ Y », barre et poussière se lisent immédiatement ; le résumé « → N survivants » est clair.
- **Les flèches des grandes armées** : on voit la menace venir.
- **La vassalité** : perdre son château n'élimine pas, on continue en vassal. C'est la meilleure idée du jeu pour garder les joueurs.
- **La fertilité et l'aperçu de champ** : rendement, trajet de la charrette et risque d'incendie avant de poser.
- **Les nouvelles frontières** : on voit d'un coup d'œil où commence et finit chaque royaume, et deux voisins se lisent côte à côte.
- **Les infobulles riches**, la minimap politique, et la cause de la défaite écrite en toutes lettres.
