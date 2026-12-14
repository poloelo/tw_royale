# Refonte « Lieux, colonnes et châteaux » — plan (étape 0)

Branche `proto-lieux`, créée le 8 décembre 2026 depuis `claude/compassionate-clarke-5vug0i` (commit `4909068`, zones étape 4). Elle n'existait pas : rien n'était fait.

Ce document contient :
- la vision ;
- les décisions du `CLAUDE.md` que la refonte remplace ;
- le plan des fichiers ;
- les règles à préciser ou difficiles.

Aucune ligne de code n'a été écrite pour lui.

---

## 1. La vision

La vision est maintenue dans [`vision.md`](vision.md). La version d'origine de cette section (8 décembre 2026, avec bourgs, fortin, tour de guet et alliances) reste dans l'historique git.

---

## 2. Décisions du `CLAUDE.md` que la refonte remplace

Elles valent pour la branche `proto-lieux`. Je propose de réécrire la section « Décisions prises » du `CLAUDE.md` de la branche au premier commit de code (étape 1), avec une entrée au journal. La branche de travail actuelle garde l'ancien `CLAUDE.md`.

| Décision actuelle | Ce qui la remplace |
|---|---|
| Phrase de référence « Pose ton château, mets tes champs sur les bonnes terres, relie-les par des routes… » | « Prends des villes, fortifie tes châteaux, envoie tes troupes, fais et défais des alliances, sur une vraie carte où les rivières décident des guerres. » |
| **Réserve unique** de soldats par royaume, hors carte | Chaque lieu garde ses hommes, sur la carte. |
| **Pas de garnison chez les joueurs** | Tout lieu possédé a une garnison, qui défend et qui part en colonnes. |
| **Peu d'armées** (une par château, 4 au plus) | Une colonne par lieu source et par envoi, sans limite. |
| **Économie contre armée** (or, champs, commerce, deux grandes stratégies) | Une seule ressource, les hommes. Le choix qui reste : s'étendre (production), se fortifier (remparts, fortins) ou développer l'arrière (caserne). |
| **Diplomatie et commerce créent de vrais liens** (routes commerciales qui mûrissent) | Pas de commerce. Les liens sont les pactes et alliances, et le compteur de trahisons. |
| **Prise de château proportionnelle** (sa zone et une part du trésor selon son poids) | Prise lieu par lieu : on prend le lieu, rien d'autre. Les sous-zones des étapes 1 à 3 des zones (ce qui part avec un château, les orphelins, l'aperçu au survol) n'ont plus d'objet. |
| **Château assiégé = bloqué** (`siege.blocksSending`), sièges à durée, tir des châteaux, tours qui ralentissent | Pas de siège : une bataille contre la garnison. Les châteaux ne tirent plus. La tour de guet ne fait que voir et alerter. |
| **La boule de neige se freine par le coût des armées** (entretien en campagne, consolidation) | Plus d'entretien ni de consolidation. Restent comme freins : les plafonds, la marche, la défense des lieux et les bots qui se liguent contre le leader. Voir le point B5. |
| **Victoire** : dernier camp debout (une alliance peut gagner), domination par la puissance dès 12 min, score à 22 min | Un seul vainqueur, le dernier royaume debout. Plus de domination ni de score ; limite de 45 min pour les mesures seulement. |
| **Supprimés : murs** | Les **remparts** reviennent, comme structure payée en hommes. **Contradiction à confirmer** (point A1). |
| **Pas d'idées trop communes** | Caserne et engin de siège sont des idées très courantes. **À confirmer** (point A2). |
| **Parties de 20 à 30 min** | Repère 20 à 35 min. |
| Trêve de 120 s qui protège les châteaux | Trêve de 90 s : seuls les lieux neutres sont attaquables. |
| Placement libre de 30 s autour de l'emplacement de départ | Je propose de le supprimer (point B9). |
| Pacte = alliance (3 au plus, vision partagée), étiquette « Traître » pendant 300 s | Pactes de non-agression **et** alliances ; un compteur de trahisons permanent. |
| Envisagé plus tard : prêts avec gage | Sans or, il n'a plus d'objet. |

Inchangé :
- le monde libre ;
- le terrain (A*, gués, montagnes) ;
- les routes émergentes ;
- le brouillard ;
- pas de règle cachée ;
- pas de condition de victoire liée à un lieu ;
- pas de bonus caché pour les bots ;
- des bots qui voient la même vue et envoient les mêmes commandes ;
- tous les réglages dans `config.ts`.

---

## 3. Le plan des fichiers

### Le modèle

- **Un lieu est un `Building`.**
  - Sortes : `village`, `bourg`, `ville`, `castle`, `fortin`. On ajoute `bourg`, `ville` et `fortin` aux sortes de bâtiments.
  - Champs nouveaux : plafond, reste de production, aménagements, engin.
  - Le calcul du territoire, la vision, la vue, le rendu et le système de batailles travaillent déjà sur les bâtiments : tout cela sert tel quel.
- **Une colonne est une `Army`.**
  - Champs nouveaux : lieu de départ, engin, ordre à reprendre après une interception.
  - Déplacement, A*, routes, fusion et rendu servent tels quels.
- **Le joueur** gagne un compteur de trahisons.
- **Le monde** gagne le relevé de l'accéléré (étape 5).

### Réutilisés tels quels

- `shared` :
  - `world/terrain.ts`, `world/nav.ts` (A*), `world/spots.ts` (emplacements de départ) ;
  - `sim/passages.ts`, `sim/roads.ts`, `sim/spatial.ts`, `sim/colors.ts` ;
  - `sim/combat.ts` (effets de position) ;
  - `rng.ts`, `noise.ts`, `defs.ts` ;
  - `bots/bot.ts`, `bots/runner.ts`.
- `client` :
  - `render/terrainShader.ts`, `terrainImage.ts`, `camera.ts`, `fog.ts`, `politics.ts`, `labels.ts`, `interp.ts`, `minimap.ts`, `effects.ts`, `armyAnimator.ts` ;
  - `net/localHost.ts`, `net/clientNav.ts` ;
  - `ui/toasts.ts`, `ui/dom.ts`, `ui/menu.ts`, `settings.ts`.

### À adapter

| Fichier | Ce qui change | Étape |
|---|---|---|
| `shared/src/config.ts` | Nouveau bloc `CONFIG.lieux` : toutes les valeurs du prompt et mes propositions ci-dessous. Les rayons de territoire viennent de ce bloc. | 1 |
| `shared/src/types.ts`, `messages.ts` | Nouvelles sortes de lieux et d'aménagements, nouvelles commandes et nouveaux événements, champs de la vue. Les anciens restent (voir C1). | 1 |
| `sim/state.ts` | Champs des lieux, des colonnes et des joueurs (ci-dessus). | 1 |
| `sim/match.ts` | Nouvel ordre de `step`, détaillé après ce tableau. | 1 |
| `sim/battles.ts` | Un camp « garnison » pour tout lieu, neutre ou non, avec sa défense (base × remparts, au plus ×2). Prise à la fin de la bataille. Reprise d'ordre après une interception. Plus de butin d'or ni de maturité du commerce. | 1 |
| `sim/territory.ts` | Rayons par sorte de lieu. Le rattachement aux châteaux (sous-zones) est sauté. | 1 |
| `sim/visibility.ts`, `buildings.ts` (`visionOf`) | Vision par lieu ; tour de guet à 600 u. | 1, 3 |
| `sim/view.ts` | Lieux (garnison, plafond, production, aménagements, bataille), colonnes, engins vus de tous, trahisons. | 1 |
| `sim/commands.ts` | Commandes nouvelles : envoi depuis plusieurs lieux avec un pourcentage, aménagement, fortin, engin (pactes à l'étape 4). Les anciennes commandes sont refusées. | 1, 3, 4 |
| `sim/endgame.ts` | Trêve de 90 s sur tous les lieux et colonnes des joueurs. | 1 |
| `sim/pacts.ts`, `diplomacy.ts` | Non-agression et alliance, compteur de trahisons. Plus de commerce, de passage, d'intrusion ni de domination. | 4 |
| `game.ts` (`createGame`) | Le nouveau bot ; pas de phase de placement. | 1 |
| `bots/setup.ts` | Fabrique les nouveaux bots, avec la difficulté. | 1 |
| `bots/human.ts` | Repris par le nouveau bot (attention, délai de réaction, rythme d'ordres), avec ses événements à adapter. | 1, 4 |
| `server/src/sim.ts` | Affiche le tableau de jouabilité à la place de l'ancien relevé ; arrêt à 45 min. | 1 |
| `client/src/game.ts`, `ui/input.ts` | Sélection de plusieurs lieux (clic, Maj + clic, cadre), cible, pourcentage, trait d'envoi. | 2 |
| `ui/hud.ts`, `panel.ts`, `tooltip.ts`, `players.ts`, `onboarding.ts`, `gameover.ts` | HUD minimal (lieux, hommes, classement, diplomatie), infobulles des lieux, consigne de départ, accéléré. | 2, 5 |
| `render/worldRenderer.ts`, `shapes.ts`, `memory.ts` | Lieux, gros chiffre de garnison, colonnes, échafaudages, aménagements, fortins, engins, effet de prise. | 2, 3, 4 |

**Ordre de `Match.step`** :
1. commandes ;
2. marche des colonnes (engin ×0,6, poursuites) ;
3. contacts : fusion, interception voulue, arrivée sur un lieu (renfort, ou engin puis bataille), fortin ;
4. batailles (prise à la fin) ;
5. lieux : production (arrêtée en bataille), plafonds, chantiers ;
6. routes ;
7. pactes qui expirent (étape 4) ;
8. élimination et victoire ;
9. relevé de l'accéléré (étape 5).

### À créer

| Fichier | Rôle | Étape |
|---|---|---|
| `shared/src/world/lieux.ts` | Génération des lieux. Les emplacements de départ viennent de `startSpots` (inchangé). On reprend de `towns.ts` les passages (gués, cols) et la recherche des places « entre deux royaumes ». | 1 |
| `shared/src/sim/lieux.ts` | Production, plafonds, prise, perte d'un niveau, élimination, victoire ; aménagements, fortin et engin. | 1, 3, 4 |
| `shared/src/sim/columns.ts` | Envoi, marche, contacts : croisement sans combat, interception, arrivée, renfort, fusion, reprise d'ordre. On y reprend `spawnArmy`, `armySpeed`, `setCount` et `sameDestination` de `armies.ts`. | 1 |
| `shared/src/bots/seigneur.ts` | Le nouveau bot : minimal à l'étape 1, complet à l'étape 4. | 1, 3, 4 |
| `server/src/jouabilite.ts` | Le tableau de jouabilité. | 1, 3, 4 |
| `shared/test/lieux-*.test.ts` | Les tests nouveaux. Étape 1 : production et plafond ; prise et échec ; croisement ; interception ; renfort ; élimination ; trêve ; déterminisme. | 1, 3, 4 |
| `client/src/ui/guide.ts` | Les 3 neutres mis en évidence et la consigne. | 2 |
| `client/src/ui/replay.ts` | L'accéléré et son bouton. | 5 |

### Débranchés (fichiers gardés, retirés de `Match.step` et de l'interface)

| Système | Fichiers |
|---|---|
| Or, revenus, trésor, entretien, recrutement, puissance | `sim/economy.ts` |
| Réserve unique, levée, limite d'armées, prix des châteaux | `sim/reserve.ts` |
| Charrettes de grain | `sim/carts.ts` |
| Marchés, caravanes, commerce mûrissant | `sim/trade.ts` |
| Sièges à durée, tir des châteaux, anciennes tours, prise proportionnelle, sous-zones | `sim/siege.ts` |
| Champs, consolidation, limite de villages, chantiers de château | `sim/buildings.ts` (on garde `createBuilding` et `visionOf`) |
| Construction dans sa zone | `sim/build.ts` (`buildCheck` sert encore à `startSpots`) |
| Placement, croissance des villes libres, ressources spéciales | `sim/lifecycle.ts`, `world/towns.ts` |
| Contacts des armées, pillage des champs, intrusion | `sim/armies.ts` (on garde la marche) |
| Commerce, droit de passage, intrusion, domination | `sim/diplomacy.ts` |
| Victoire au score | `sim/endgame.ts` (on garde la trêve) |
| Ancien bot | `bots/strategic.ts` (non modifié), `bots/passive.ts` |
| Anciens relevés | `server/src/control.ts`, `zones.ts`, `diag.ts`, `diagReport.ts`, `bench.ts` |
| Client : or, champs, marchés, tours, barre de construction, panneau commerce et passage | `ui/realm.ts`, parties de `ui/hud.ts` et `ui/panel.ts` |

### Les étapes

Les étapes sont celles du prompt.

| Étape | Contenu |
|---|---|
| 1 | Simulation, bot minimal, tableau, tests. C'est la plus grosse : un ou deux commits, un seul arrêt. Point d'arrêt : 3 graines sur l'archipel et 1 sur le fleuve, 14 bots. |
| 2 | Le client jouable. Point d'arrêt : lancer contre 13 bots, et 3 captures. |
| 3 | Structures et fortin. |
| 4 | Engin, diplomatie, bots complets, réglages un paramètre à la fois. |
| 5 | Blasons, vocabulaire, accéléré. |

---

## 4. Points à trancher

### A. Contradictions avec le `CLAUDE.md`

Elles demandent ton accord explicite.

1. **Remparts contre « Supprimés : murs ».** Les murs avaient été retirés. Les remparts reviennent comme aménagement payé en hommes, sans PV ni réparation : un simple multiplicateur de défense. Je les fais revenir ?
2. **« Pas d'idées trop communes ».** Caserne et engin de siège sont des classiques. Ils servent bien le jeu (la caserne est le choix « économie », l'engin débloque les fins). Je propose de les garder tels quels, et de chercher une forme plus originale plus tard si tu veux.
3. **Freins à la boule de neige.** Le `CLAUDE.md` dit qu'on freine par le coût des armées, jamais en réduisant la récompense. Il ne reste aucun coût : un grand royaume produit plus et ne paie rien. C'est voulu (la partie doit se conclure), mais seuls les plafonds, la marche et les bots liés contre le leader empêchent l'écrasement trop tôt. Le tableau dira si ça suffit.

### B. Règles à préciser

Pour chacune, une proposition par défaut, à valider ou corriger.

1. **Garnison de départ du château.** Le prompt ne la donne pas. Proposition : **30 hommes**. À 50 %, on envoie 15 contre un village de 10 et on le prend avec ≈ 5 survivants dès les premières secondes.
2. **Pacte de non-agression.** Il n'existe pas aujourd'hui : le seul « pacte » du code est une alliance (3 royaumes au plus, vision partagée, sans durée). Proposition :
   - **non-agression** de 5 min, renouvelable, qui expire seule, sans vision partagée ;
   - **alliance** : l'actuel pacte, sans durée, avec vision partagée et le même camp en bataille.
3. **Un seul vainqueur.** Si seuls des alliés restent, la partie ne finit jamais : les bots ne rompront pas. Proposition : quand il ne reste que des alliés, **les alliances tombent d'elles-mêmes**. C'est annoncé à tous et ne compte pas comme trahison.
4. **Prise par des alliés.** Le lieu va à celui qui a le plus de survivants dans le camp vainqueur. Les colonnes des autres alliés rentrent à leur lieu de départ.
5. **Troisième royaume pendant une bataille.** Le système n'a que deux camps. Proposition : il attend à côté du lieu, puis attaque le vainqueur.
6. **Un lieu en bataille peut-il envoyer des colonnes ?** Proposition : **non**, ses hommes se battent. C'est le pendant de « la production s'arrête ».
7. **Fin d'une interception.** La colonne interceptée qui gagne reprend son ordre. L'intercepteur qui gagne n'a plus de cible. Proposition : il rentre à son lieu de départ, ou au plus proche des siens si on le lui a pris.
8. **Cible qui change de main en route.**
   - Elle devient à soi : c'est un renfort.
   - Elle devient alliée, ou à un joueur pendant la trêve : la colonne rentre, avec un message.
9. **Phase de placement** (30 s aujourd'hui). Proposition : **supprimée**. Le château est posé sur son emplacement de départ et la partie commence aussitôt, pour que les 60 premières secondes soient évidentes.
10. **Fortin.**
    - Les 40 hommes sont pris sur la colonne à l'arrivée ; le reste devient sa garnison.
    - Pendant les 30 s de chantier : défense ×1, pas d'influence. Pris pendant le chantier, il est détruit.
    - Limite : `⌊lieux hors fortins / 3⌋`. Si on passe en dessous, on garde ceux qu'on a.
11. **Engin.**
    - Usage unique : consommé à l'arrivée.
    - Il ne part que si on le demande : une option « avec l'engin » à l'envoi depuis le château, la même pour les bots.
    - Il n'occupe pas d'emplacement d'aménagement.
12. **Brouillard.** Tous les lieux sont toujours visibles (place, taille, propriétaire), comme les villes libres et les châteaux aujourd'hui. La garnison exacte ne se voit qu'en vue ; ailleurs, c'est la dernière valeur vue. Celle des neutres est connue (fixe).
13. **Terrain en bataille.**
    - Garder la montagne (×1,3) et le gué (×0,75) pour les colonnes, à leur entrée en bataille, comme à l'étape 3 des zones : c'est ce qui fait que « les rivières décident des guerres ».
    - Pour la garnison : seulement la base × les remparts, au plus ×2.

    Note : avec ce plafond, les remparts de niveau 2 n'apportent au château que ×1,33 (1,5 → 2), et ceux de niveau 1 seulement ×1,3.
14. **Plafond de garnison.** La production s'arrête au plafond, mais les renforts peuvent le dépasser.
15. **Vitesse selon l'effectif.** Les petites colonnes vont plus vite (courbe actuelle, ×1,7 à ×0,45). Proposition : la garder et regarder le nombre d'interceptions.
16. **Facteur de fertilité.** Proposition : la fertilité du sol (0,3 à 2) est ramenée en ligne droite sur 0,8 à 1,25, et affichée dans l'infobulle du lieu.
17. **Répartition des neutres.**
    - Proposition : ≈ 50 % de villages, 35 % de bourgs, 15 % de villes.
    - 3 villages près de chaque départ, à distances voisines, pour un début équitable.
    - Les villes entre les royaumes et aux gués et cols.

    La place suffit [M] : à 250 u d'écart, on pose 227 lieux sur l'archipel (4500 u, 58 % de terre) et 203 sur le fleuve, pour 140 nécessaires avec 14 joueurs.
18. **Limite de 45 min** pour les mesures seulement. Dans une vraie partie, rien n'arrête un enlisement. À revoir à l'étape 4 avec les chiffres.

### C. Difficile ou cher

1. **« Débrancher sans supprimer » a un coût.**
   - Le typecheck couvre aussi les fichiers débranchés. `strategic.ts` lit l'or, la réserve, les champs dans la vue et envoie des commandes `build`, `upgrade`, `trade`…
   - Pour qu'il compile sans le modifier, les anciens champs de la vue et les anciennes commandes restent dans les types (champs à zéro, commandes refusées) jusqu'au nettoyage.
   - L'autre voie serait de sortir ces fichiers du typecheck, mais ils pourriraient sans qu'on le voie.
2. **Anciens tests.** 23 fichiers de test sur 24 font jouer l'ancien `Match` (directement ou par un utilitaire). Ceux qui testent un système débranché seront marqués ignorés (`describe.skip`, avec la raison) ; ceux qui testent du réutilisé restent actifs (terrain, A*, cartes, territoire, couleurs, effets de position). J'estime 15 à 18 fichiers ignorés en tout ou en partie. La liste exacte sera dans le commit de l'étape 1. *Fait (étape 1) : 105 tests dans 20 fichiers, marqués un par un `it.skip` (en-tête de chaque fichier) ; 10 fichiers entièrement ignorés, 10 en partie.*
3. **Sélection au cadre.** Aujourd'hui, glisser à gauche déplace la caméra. Proposition :
   - glisser à gauche trace le cadre ;
   - la caméra se déplace au clic droit ou molette enfoncés, et au clavier ;
   - clic gauche sur un de ses lieux : sélection (Maj : ajout) ;
   - clic droit sur une cible : envoi (son propre lieu : renfort) ;
   - touches 1 à 4 : 25 à 100 % ; Maj + molette fait défiler (la molette seule garde le zoom).

   Habitude à changer, décision d'étape 2.
4. **Nombre de colonnes.** Chaque lieu envoie sa colonne : il y aura bien plus d'entités en marche qu'aujourd'hui (peut-être 50 à 150), avec un A* à chaque envoi et à chaque recalcul de poursuite. Le tableau donnera le temps par tick ; on regroupera les recalculs si besoin.
5. **Ligue contre le leader.** Sans parler entre eux, chaque bot monte la priorité du leader quand il tient nettement plus de lieux que la moyenne (seuil dans `config.ts`) : la coalition émerge. La coalition diplomatique (alliances contre lui) vient à l'étape 4.
6. **Accéléré.** Peu cher si l'on n'enregistre que le propriétaire de chaque lieu toutes les 5 s (≈ 140 octets par relevé, ≈ 75 Ko pour 45 min), en recalculant le territoire à la lecture (≈ 0,3 ms par image).
7. **Territoire recalculé à chaque prise.** 0,24 à 0,37 ms par recalcul (étape 2 des zones) : négligeable, même à une prise par seconde.
8. **`CONFIG.world.size` global.** Inchangé, toujours à régler avant le multijoueur.

---

## 5. Étape 1 — fait

- Simulation : `sim/lieux.ts` (production, plafonds, prise, élimination, victoire), `sim/columns.ts` (levées, marche, contacts, interception, arrivée), `world/lieux.ts` (placement des neutres), réglages `CONFIG.lieux`. `Match.step` : commandes, colonnes, contacts, batailles, production, routes, élimination, victoire.
- Interception : la colonne marche vers le premier point de la route de sa cible qu'elle atteint avant elle (`lieux.interceptStep`), sinon droit sur elle. Une poursuite simple ne rattrapait jamais : une grosse colonne est plus lente qu'une petite.
- Génération : 109 à 117 lieux pour 126 visés (14 × 9) ; les derniers villages ne trouvent plus de place à 250 u des autres.
- Bot minimal `bots/seigneur.ts`, avec la couche humaine (`bots/human.ts`, une priorité `levy` ajoutée).
- Tableau de jouabilité : `server/src/jouabilite.ts`, dans `npm run sim`. Mesures : `docs/mesures/lieux-etape1.txt`.
- Le client compile mais n'envoie que les anciennes commandes (refusées) : il sera adapté à l'étape 2. `server/src/control.ts`, `diag.ts`, `bench.ts` restent, sans objet.


## 6. Étape 2 — fait

- Commandes à la souris :
  - clic gauche sur un de ses lieux : le choisir (Maj : l'ajouter) ;
  - glisser au clic gauche : un cadre, qui choisit ses lieux dedans ;
  - clic droit sur un lieu : envoyer (le sien : renfort) ; sur une colonne ennemie : l'intercepter ;
  - glisser au clic droit, bouton du milieu ou clavier : déplacer la carte ; molette : zoom.
- Commandes au clavier : 1 à 4 ou Maj + molette pour la part (25 à 100 %), Échap pour tout lâcher, Espace pour revenir au château, Ctrl+A pour choisir tous ses lieux.
- Barre du bas : la part, le nombre de lieux choisis et d'hommes envoyés. Panneau de droite : le lieu, la colonne ou les lieux choisis.
- Au survol de la cible :
  - les routes de chaque colonne, en pointillé ;
  - l'estimation : hommes envoyés, temps de marche, garnison prévue à l'arrivée (production comprise) × défense, et le verdict.
- Rendu sur la carte :
  - chaque lieu a sa garnison en gros ; hors de vue, la dernière valeur connue suivie de « ? » ;
  - un anneau de remplissage sur ses propres lieux, et un dessin pour le fortin.
- HUD : lieux, hommes, rang, trêve avec son compte à rebours, classement par lieux.
- Alertes : un de ses lieux attaqué. Messages : prises, pertes, interceptions, élimination, fin des alliances, victoire. Bilan de fin de partie avec les lieux.
- Guide du début (`ui/guide.ts`, réglages `lieux.guide`) : les 3 neutres les plus faciles à moins de 700 u du château sont entourés d'or, avec la consigne « Prends les villages autour de toi ». Il s'efface après 3 prises, quand on a plus de 3 lieux, ou à 4 min. L'option du menu « Montrer les premiers lieux à prendre » l'active.
- Masqués : or, constructions, commerce, panneaux royaume et diplomatie, bandeau « Premiers pas ». Les fichiers restent.
- L'aperçu du menu montre les lieux neutres.
- Partie de contrôle dans le navigateur (graine 1, archipel, 13 bots, Normal, ×4) :
  - le joueur était joué par un script, uniquement à la souris et au clavier ;
  - 25 min, 41 envois, au plus 9 lieux, 4 à la fin ;
  - 3 royaumes éliminés, 11 encore en vie, aucune erreur dans la console.
- Retouches demandées par Paul :
  - nouvel ordre pour ses colonnes (choisies au clic ou au cadre, clic droit), sauf en bataille ;
  - bilans de bataille cachés de loin ;
  - plus d'annonce des grandes marches.

## 7. Étape 3 — fait

- Aménagements (`sim/structures.ts`, `sim/works.ts`, réglages `lieux.structures`) : un emplacement par lieu, deux au château. Payés en hommes de la garnison, 20 s de chantier, effet inactif pendant le chantier. Un nouvel aménagement remplace celui de l'emplacement ; une même sorte ne va pas dans les deux emplacements du château.
  - Remparts I (30 h.) : défense ×1,3 ; remparts II (60 h.) : ×1,6. Toujours sous le plafond ×2 (château : 1,5 × 1,3 = 1,95 ; ×2 avec remparts II). Les remparts I tiennent pendant le chantier des remparts II.
  - Caserne (40 h.) : production ×1,5. Pas dans un fortin.
  - Tour de guet (15 h.) : vue à 600 u, et une alerte par colonne ennemie qui s'approche à moins de 600 u.
  - Lieu pris : chaque aménagement perd un niveau, un chantier en cours est perdu.
  - Commande `structure` (lieu, emplacement, sorte), refusée avec une raison : lieu en bataille, trop peu d'hommes, niveau maximal…
- Fortin (`lieux.fortin`) :
  - une levée ou un nouvel ordre vers un emplacement de son territoire (`{t:'site'}`), à 200 u au moins de tout lieu, sur une terre où l'on peut bâtir ;
  - la colonne qui arrive paie 40 hommes, le reste forme la garnison ; 30 s de chantier (défense ×1, pas de territoire) ;
  - pris pendant le chantier, il est détruit et ses vainqueurs repartent ;
  - une colonne de moins de 40 hommes attend les autres sur place ;
  - un fortin pour 3 lieux (hors fortins), emplacements visés compris. Une fois bâti : défense ×1,8, 80 hommes au plus, ne produit rien.
- Client :
  - panneau du lieu : ses emplacements, et un bouton par aménagement possible avec son coût (grisé, avec la raison au survol) ;
  - bouton « Fortin » (touche B) dans la barre du bas, avec le compte des fortins. L'aperçu montre l'emplacement valide ou non, la distance de 200 u et les terres que le fortin prendrait. Clic pour le poser depuis les lieux ou colonnes choisis (Maj : en poser d'autres) ;
  - dessins : enceinte octogonale (pointillés pendant le chantier, plus épaisse au niveau II), caserne, tour, avec un arc d'avancement ;
  - infobulle du lieu : défense détaillée (sorte × remparts, plafond) et aménagements. Défense de la garnison dans les batailles (« ♜ ×1,95 »). Alerte de la tour de guet.
- Bots (`bots/seigneur.ts`, réglages `lieux.botWorks` et `worksEvery` par difficulté) : un ordre de chantier au plus toutes les 30 s (Normal), après la trêve, si le lieu garde 30 % de son plafond.
  - Le fortin d'abord : près d'un gué à moins de 700 u d'un autre royaume, de son côté.
  - Sinon, des remparts aux lieux du front (un autre royaume à moins de 700 u, ou un gué à moins de 180 u), le niveau II au château seulement.
  - Une caserne au château, à la ville ou au bourg de l'arrière (aucun autre royaume à moins de 1000 u).
  - Ils ne bâtissent pas de tour de guet.
- Tableau de jouabilité : chantiers achevés par sorte, hommes payés, assauts contre des lieux à remparts, niveaux perdus, ce qui tient à la fin. Mesures : `docs/mesures/lieux-etape3.txt`.

## 8. Étape 4 — fait

Paul a demandé d'enchaîner les étapes 4 et 5 sans s'arrêter entre les deux (un commit par étape, un seul rapport à la fin).

- Engin de siège (`sim/engines.ts`, réglages `lieux.engine`) :
  - bâti dans un château à partir de la minute 10 : 80 hommes de la garnison, 45 s de chantier, un par château à la fois (bouton du panneau du château) ;
  - il part avec une levée depuis ce château si on le demande (bouton « Avec l'engin » ou touche E, puis clic droit) et ralentit sa colonne (× 0,6) ;
  - visible de tous, même dans le brouillard, avec une flèche rouge vers sa cible et une annonce ;
  - à l'arrivée sur un lieu ennemi ou neutre : tous les niveaux de remparts tombent et 30 % de la garnison meurt avant la bataille, puis l'engin est consommé ;
  - détruit si sa colonne périt (bataille perdue, interception). Un château pris perd son engin. Une colonne qui rentre dans un de ses châteaux sans engin l'y dépose ;
  - l'estimation au survol en tient compte (défense sans remparts, garnison − 30 %, marche plus lente).
- Diplomatie (`sim/treaties.ts`, réglages `lieux.diplomacy`, alliances de `pacts.ts`) :
  - pacte de non-agression de 5 min entre deux royaumes : ni lieux ni colonnes de l'autre ne peuvent être visés ; il expire seul (sans trahison), on le renouvelle en le reproposant ; une colonne déjà en route vers l'autre rentre chez elle ;
  - alliance (3 royaumes au plus) : vision partagée, même camp en bataille, pas d'attaque entre alliés ;
  - trahison : rompre un pacte de non-agression ou quitter son alliance ajoute 1 au compteur du royaume (🗡 à côté de son nom, pour toute la partie) ;
  - un seul vainqueur : quand plus personne ne peut attaquer personne, alliances et pactes tombent sans trahison ;
  - client : panneau du royaume (clic sur son nom dans le classement) avec propositions, rupture et lien du moment ; propositions reçues avec Accepter / Refuser ; 🤝 et 🕊 dans le classement.
- Bots (`bots/seigneur.ts`, réglages `lieux.bots` par difficulté et `lieux.botDiplo`) :
  - une levée part de 5 lieux au plus (Facile 3, Difficile 6) ;
  - cible : le leader s'il est à portée, sinon le royaume de leur première attaque, suivi pendant 150 s (Facile 60, Difficile 240), son château en priorité ; un royaume tombé à 3 lieux après en avoir tenu le double est achevé en priorité ; un lieu manqué 3 fois est laissé 3 min ;
  - engins (pas en Facile) : un à la fois, bâti dans un château qui garde 30 % de son plafond quand un lieu bien défendu (défense ≥ 1,25) est à portée ; emmené quand il fait économiser au moins 25 % des hommes nécessaires ;
  - diplomatie, une décision toutes les 30 s (Facile 60, Difficile 20) : refus de tout au leader et aux royaumes à 2 trahisons ou plus ; pacte de non-agression accepté d'un royaume qui n'est pas leur cible, proposé au plus fort voisin qui n'est pas leur cible (un à la fois) ; alliance proposée au plus fort voisin du leader, acceptée s'il y a un leader ; plus de pacte de non-agression quand il ne reste que 6 royaumes après des éliminations ;
  - trahison : un allié ou un partenaire devenu leader, avec 1,5 fois leurs lieux, est trahi avec une probabilité de 15 % à chaque décision (Facile jamais, Difficile 30 %).
- Tableau de jouabilité : châteaux pris, engins (bâtis, partis, arrivés, détruits), diplomatie (pactes, alliances, trahisons, chute générale).
- Réglages (un paramètre à la fois, 3 graines archipel et 1 fleuve, détail dans `docs/mesures/lieux-etape4.txt`) :
  - gardé : trêve 90 → 150 s. Première élimination entre 5 et 12 min pour 2 graines sur 4 avec les réglages finaux (contre 0 sur 4 avec les bots complets et la trêve à 90 s) ; les bots complets prennent un château de départ vide dès la fin de la trêve ;
  - essayés et annulés : plafond du château 250 → 160 (fins à peine plus proches, éliminations plus tôt), 7 neutres par joueur au lieu de 9 (fins plus lointaines), plafond de défense 2 → 1,6 (minutes sans prise) ;
  - règle de bot gardée : plus de pacte de non-agression à 6 royaumes ou moins après des éliminations (les fins se figeaient en pactes croisés).
- Repères (réglages finaux) : pas de survivant unique à 45 min (4, 7, 7, 7 en vie) ; agonie médiane 0,7 à 2,6 min ; des prises chaque minute ; le royaume le plus attaqué est au milieu ou parmi les forts, jamais le leader (2 fois sur 4 à l'étape 3). Ce qui retient la fin : des royaumes de 20 à 35 lieux qui s'échangent des villages sans fin (50 à 70 prises par minute), des châteaux à 250 hommes × 2 que seul un engin entame, et des alliances de deux qui s'équilibrent.
- Tests : `lieux-engine` (bâti à partir de la minute 10, une colonne qui l'emmène, remparts et 30 % de la garnison, détruit avec sa colonne, perdu avec son château), `lieux-diplomatie` (pacte qui protège puis expire sans trahison, rupture et départ d'alliance comptés, colonne qui rentre, tout tombe quand personne ne peut se battre), `lieux-bot` (paix acceptée d'un royaume loyal, refusée à un traître).

## 9. Étape 5 — fait

- Blasons (`client/src/render/blason.ts`) : chaque royaume a un écu de sa couleur, chargé du motif de sa zone sur la carte (plein, barré, bandé, semé, fretté, échiqueté, fascé, palé : `PATTERN_NAMES`). L'attribution des couleurs (`assignColors`) garantissait déjà qu'aucun royaume ne porte la même couleur avec le même motif ; le test `lieux-blasons` le vérifie sur trois cartes à 20 seigneurs, humain compris. L'écu est peint sur le donjon des châteaux, porté à gauche de chaque colonne, et affiché dans le classement (avec son nom héraldique au survol), le panneau de diplomatie et le tableau de fin.
- Vocabulaire : menu (« Seigneurs », « Rivaux » au lieu de joueurs et bots, descriptions des difficultés), barre du bas (« Lever »), panneau et infobulles (« Recrues » au lieu de production), fin de partie (« Seigneur », « Accueil »). Les textes des anciens systèmes débranchés n'ont pas été repris.
- L'accéléré (`sim/replay.ts`, réglages `lieux.replay`) : la simulation note toutes les 5 s le maître de chaque lieu et le territoire (une case sur deux), et une dernière image à la fin avec le vainqueur. En fin de partie (ou après son élimination), le bouton « Revoir la partie (accéléré) » montre la carte de toute la partie en 20 s environ : terres, lieux (carrés pour les châteaux et fortins), temps de jeu, royaumes debout, avec « Revoir » et « Fermer ». Mémoire : moins de 1 Mo pour 45 min. Test `lieux-accelere`.

## 10. Passage UI — fait

Interface seulement : aucune règle ne change (partie de contrôle identique, les bots ne voient rien de nouveau). Décisions de Paul sur les points qui contredisaient CLAUDE.md : pas d'« envoyer de l'or » (l'or n'existe plus) ; pas d'« envoyer des renforts » à un allié pour l'instant (ce serait une nouvelle règle, étape à part si on la veut) ; « En guerre » n'est qu'un repère d'affichage ; « Royaume de X », sans seigneur inventé ; à la place de la réserve, les hommes, le plafond avec une barre, les recrues par seconde.

- **Fiche d'un royaume** (`client/src/ui/fiche.ts`) : s'ouvre d'un clic sur son territoire (ou sur un de ses lieux, une de ses colonnes), sur son nom dans le classement, sur son blason dans « Mes liens » ou dans une annonce ; Échap ou × la ferme. Blason, « Royaume de X », rang ; la relation en gros et en couleur avec sa raison (Allié vert, Pacte bleu ciel avec le temps restant, Neutre gris, En guerre rouge) ; lieux, châteaux, hommes estimés (garnisons vues, dernières connues hors de vue, colonnes vues, « ~ » si arrondi ; rien de caché), trahisons ; ses alliés en petits blasons ; les actions : proposer un pacte (ou le renouveler), proposer l'alliance (ou retirer la proposition), accepter ou refuser ce qu'il propose, rompre le pacte, quitter l'alliance, centrer la carte. Un bouton grisé dit pourquoi, écrit dessous.
- **Relation avec moi** (`client/src/ui/relations.ts`) : allié et pacte viennent de la vue ; « En guerre » si l'un de nous a attaqué l'autre (assaut, interception, lieu pris, frappe d'engin) depuis moins de `lieux.ui.warSeconds` (180 s), sinon neutre.
- **« Mes liens »** (`client/src/ui/liens.ts`), en haut à droite, toujours là : propositions reçues (✓ Accepter / ✕ Refuser, délai et barre), alliés, pactes (temps restant, barre, « renouveler »), propositions envoyées, royaumes en guerre avec moi (nombre d'assauts). Le panneau du lieu choisi passe dessous (colonne de droite).
- **Liserés de relation sur la carte** (`worldRenderer.drawBorders`) : juste à l'intérieur du liseré du royaume, ma couleur pour un allié, rouge en tirets pour un royaume en guerre avec moi, points bleu ciel pour un pacte, rien pour un neutre (épaisseur et tirets : `lieux.ui`). Le classement garde 🤝 / 🕊 et gagne ⚔.
- **Annonces** (`Toasts.rich`) : proposition reçue (Accepter, Refuser, Sa fiche ; disparaît quand on a répondu ailleurs), trahison contre moi (Voir sa fiche), attaque d'un de mes lieux (Y aller, Sa fiche). Elles se placent entre la fiche et la colonne de droite.
- **HUD** (`client/src/ui/hud.ts`) : en haut, mon blason, « Votre royaume » et mon rang ; lieux (châteaux) ; hommes / plafond avec une barre (garnisons face à la somme des plafonds) et recrues par seconde (lieux pleins ou en bataille exclus) ; où sont les hommes. En bas, chaque bouton porte sa touche en petite case (1–4, B, E) ; le fortin dit combien sont possibles ; l'engin dit son état (dans m:ss, chantier, prêt, part avec la levée) et E explique pourquoi on ne peut pas l'emmener ; le résumé dit combien d'hommes partiront.
- **Panneau du lieu choisi** (`client/src/ui/panel.ts`) : garnison avec sa barre, calcul des recrues (sorte × caserne × terres) et de la défense (sorte × remparts, au plus ×2), chaque aménagement possible avec son coût, sa durée, son effet (« remplacerait la caserne (emplacement 2) »), ou « Grisé : … » ; deux emplacements pris par autre chose : on choisit lequel remplacer. Engin avec sa touche E et la raison s'il est grisé. Le maître d'un lieu ou d'une colonne ennemie est un lien vers sa fiche.
- **Infobulles** (`client/src/ui/tips.ts`) : tout élément de l'interface qui porte un `title` l'affiche vite, dans une bulle au style du jeu.
- L'ancien panneau de diplomatie (`ui/diplomacy.ts`) n'est plus monté (fichier gardé pour ses petites fonctions).
- Test : `shared/test/ui-relations.test.ts`. Captures avant / après : `docs/captures/avant-*.jpg`, `docs/captures/apres-*.jpg`.

## 11. Jouabilité (après le passage UI)

Demande de Paul : le choix du château, un « gros coup », puis les engins et les alliances. Chaque système proposé en 5 règles au plus, puis un point par commit, mesuré sur archipel 1, 2, 3 et fleuve 1 ; arrêt après les points 1 et 2 pour un test en jouant. Contradictions avec CLAUDE.md signalées et acceptées par Paul : la phase de placement revient, le ban est une deuxième source d'hommes, l'encerclement ressemble à l'ancienne usure hors territoire.

- **Mesures** (`server/src/jouabilite.ts`) : survivants à 25, 35 et 45 min et moment du survivant unique ; sièges (suite d'assauts sur un même lieu, au plus 60 s entre deux ; le plus long, la médiane, combien dépassent 3 min) ; lieux pris 3 fois ou plus ; part de la terre tenue par le plus grand royaume à 3 min ; lieux au bord de l'eau (à moins de 150 u) pris à un royaume, face aux autres. Référence : `docs/mesures/jouabilite-reference.txt`.
- **1a. Placement** (`shared/src/sim/placement.ts`, `lieux.placement`) :
  1. 20 s avant la partie, carte entière visible, rien ne bouge ; la trêve de 150 s commence après (la partie commence au tick 0, le placement est aux ticks négatifs).
  2. Emplacements pour N + 4 joueurs (`placementLayout`, mêmes que l'aperçu du menu), chacun avec ses villages de départ ; un emplacement qui n'a pas tous ses villages n'est pas proposé s'il en reste au moins N.
  3. Clic sur un écu vide pour le prendre (commande `pickSpot`), on peut changer d'avis ; les écus pris portent le blason de qui les a pris ; au survol, fertilité (recrues ×), lieux à moins de 650 u (cercle et traits), distance à l'eau et au gué.
  4. Les bots choisissent un à un, à un moment tiré entre 3 et 15 s, le meilleur restant : fertilité + 0,25 si l'eau est à moins de 400 u + 0,03 par lieu autour, plus un goût personnel (au plus 0,15).
  5. Qui n'a pas choisi au bout de 20 s reçoit le meilleur restant (même score, sans goût).
  
  Effet de bord : les lieux neutres sont comptés pour N joueurs mais les emplacements libres gardent leur place, il en reste moins (archipel 1 : 100 au lieu de 118 ; archipel 2 et 3, fleuve 1 : −16 à −20). Mesures : `docs/mesures/jouabilite-1a-placement.txt`. Test : `shared/test/lieux-placement.test.ts`.
- **1b. Influence du château** (`lieux.castleInfluence`, `castleReach` dans `sim/territory.ts`) : 300 u + 20 u par lieu de son maître (châteaux et fortins compris), au plus 520 u, atteint à 11 lieux ; villages 250, bourgs 320, villes 400 et fortins 200 inchangés. Le territoire est recalculé quand un lieu change de mains (déjà le cas). Panneau du château : « Influence 360 u — 300 + 20 × 3 lieux ». Comme le territoire ne compte que pour les fortins, la vue et l'affichage, l'effet mesuré est faible (plus grand royaume à 3 min : 8,6 à 10,5 % de la terre au lieu de 9,3 à 11,2 % ; le reste dans le bruit des graines). Les scénarios de fortins et deux anciens tests d'économie gardent l'influence fixe (`fixedCastleInfluence`). Mesures : `docs/mesures/jouabilite-1b-influence.txt`. Test : `lieux-regles` (« influence du château »).
- **2a. Encerclement** (`shared/src/sim/encircle.ts`, `lieux.encircle`) :
  1. Un lieu est encerclé quand sa zone ne touche que des terres ennemies : une case voisine d'eau, de personne, du bord de la carte, à son maître, à un allié ou à un royaume en paix avec lui le protège. Calculé chaque seconde sur la grille du territoire (une passe sur les cases et leurs 4 voisines).
  2. Il ne recrute plus et perd un homme toutes les 3 s ; pas pendant une bataille devant lui.
  3. Les colonnes de son maître n'y entrent plus : la levée vers lui est refusée (« Lieu encerclé »), une colonne qui arrive repart vers le plus proche de ses autres lieux (`homeward` évite les lieux encerclés).
  4. Vide, il passe sans bataille, avec 0 homme, au royaume qui tient le plus de cases autour de lui.
  5. Visible de tous : chaîne de maillons autour du lieu, étiquette « ⛓ » et temps restant (si la garnison est en vue), ligne « Encerclé par X » dans le panneau ; annonces au maître et à celui qui encercle (début, fin, chute), une par lieu et par minute. Pas pendant la trêve ; neutres (sans zone) et fortins en chantier non concernés.

  Interprétation retenue : « sa zone » est celle du lieu seul ; deux lieux voisins d'un même royaume se protègent l'un l'autre (une poche de deux lieux n'est pas encerclée). Bots : plus de renfort vers un de leurs lieux encerclés ; un lieu encerclé reste une source de levée (sortie). Mesures : 74 à 202 encerclements commencés par partie, 4 à 6 lieux tombés ainsi, aucun château ; les frontières bougent trop vite pour qu'un encerclement dure ; durée des parties inchangée (toujours 5 à 8 survivants à 45 min). Mesures : `docs/mesures/jouabilite-2a-encerclement.txt`. Test : `shared/test/lieux-encerclement.test.ts`.
- **2b. Ban** (`shared/src/sim/ban.ts`, `lieux.ban`, commande `ban`) :
  1. Un ban toutes les 240 s par royaume, le premier à la fin de la trêve ; il part d'un château libre (à soi, hors bataille, pas encerclé).
  2. Touche V (ou bouton « Ban » de la barre du bas), puis clic droit sur un lieu neutre ou ennemi : il part du château choisi s'il y en a un, sinon du plus proche ; l'infobulle donne l'estimation (100 hommes contre la garnison prévue × défense).
  3. Une colonne de 100 hommes qui ne sortent d'aucune garnison. Elle ne vise qu'un lieu : pas de renfort, pas d'interception, pas de fortin, pas de fusion avec une autre colonne ; un nouvel ordre ne peut la tourner que vers un autre lieu neutre ou ennemi.
  4. Elle se disperse 90 s après son arrivée devant le lieu ou 150 s après son départ (même en pleine bataille), ou quand elle n'a plus de cible (au lieu de rentrer) ; si elle prend le lieu, ses survivants y restent en garnison.
  5. Vue de tous, à travers le brouillard (effectif arrondi de loin), avec une bannière dorée et une flèche vers le lieu visé ; son départ est annoncé à tous (« ⚑ X lève le ban », en grand si c'est contre moi), sa dispersion à son maître.

  Les batailles durent quelques secondes : les 90 s après l'arrivée ne comptent vraiment que pour un ban qui attend devant un lieu où d'autres se battent. Bots (`lieux.botBan`) : dès qu'il est prêt, depuis leur château libre le plus proche, vers le lieu le plus prenable à leur portée que 100 hommes suffisent à prendre (colonnes en route déduites ; un lieu déjà attaqué compte double). Mesures : 80 à 94 bans par partie, 43 à 54 lieux pris par lui, aucun château ; survivants à 45 min 6 / 7 / 7 / 7 (avant : 6 / 8 / 6 / 8), sièges et lieux repris dans le bruit des graines. Mesures : `docs/mesures/jouabilite-2b-ban.txt`. Test : `shared/test/lieux-ban.test.ts`.
- **Audit des bugs** (après 2b, aucune règle ne change). Contrôle d'invariants chaque seconde sur 9 parties (archipel, fleuve, continent, montagnes, plaines ; 14 à 20 joueurs ; Facile, Normal, Difficile) : garnisons et effectifs valides, batailles cohérentes, royaumes en vie avec un lieu ou une colonne, vue qui se construit. Trouvé et corrigé :
  1. Bot sans lieu (ou dont tous les lieux sont encerclés) : sa colonne sans ordre restait plantée pour toujours, et le royaume n'était jamais éliminé. Elle part maintenant vers le lieu le plus prenable (`idleColumns`). Fleuve 1 : 3 survivants à 45 min au lieu de 8, dont 2 qui n'avaient plus de lieu.
  2. Bot qui accepte ou propose la paix à un royaume que ses colonnes vont attaquer : elles faisaient demi-tour (240 par partie, 110 après).
  3. Bot qui vise un neutre déjà en bataille avec un autre (il ne sera plus neutre à l'arrivée).
  4. Client : l'infobulle et la fiche du placement étaient placées avec les coordonnées du canevas dans celles de la page, 44 px trop haut, sur l'objet survolé.
  5. Client : le placement suivait la vitesse choisie (5 s à ×4) ; il est toujours en temps réel.
  6. Client : les bilans de bataille d'un même endroit se superposaient ; ils s'empilent.

  Remarques sans correction : pendant la trêve, la moitié des colonnes des bots visent un neutre qu'un autre prendra avant elles (ils ne voient pas où vont les colonnes des autres, comme un humain) ; les couleurs des bots sont recalculées à la fin du placement (écus vus pendant le placement d'une autre couleur). Mesures : `docs/mesures/audit-bots.txt`.


## 12. Boussole d'équilibrage (après la partie de Paul)

Les parties ne finissent pas : les colosses sont trop solides. Boussole écrite dans le `CLAUDE.md`. Ordre : outils de mesure, petits correctifs d'interface, équilibrage (règles proposées avant d'être codées), puis terrain et catapulte.

- **1. Outils de mesure** (`server/README.md`) : `npm run sim -- seeds=1-8 map=archipel` joue une série en parallèle (un processus par partie, un cœur chacun). Relevé compact (`server/src/releve.ts`) : CSV toutes les 30 s, survivants à 10/20/30/45 min, éliminations (minute, par qui), plus grand royaume, plus long combat sur un même lieu, plus forte garnison ; résumé par série avec la cible (un seul survivant entre 25 et 35 min, aucun combat de plus de 5 min sur un même lieu). Sorties dans `docs/mesures/sim/<date>-<commit court>/`. Référence au commit af4ec16 (archipel 1 à 8) : 0 partie sur 8 dans la cible ; 6,5 survivants à 45 min (médiane) ; plus long combat sur un même lieu 10,8 à 17,2 min, presque toujours un village de frontière (50 à 110 assauts) ; plus forte garnison 312 à 1453 hommes (un village de plafond 60 gonflé par les renforts).
- **2. Interface** :
  1. Classement des royaumes repliable (le premier et moi) et fermable (un bouton « 👑 Royaumes » le rouvre), gardé d'une partie à l'autre.
  2. Zone de clic d'un lieu : au moins 14 px à l'écran même de loin, plus 8 px autour, et la pastille de garnison dessinée dessous (`lieux.pick`). Avant, de loin, un village faisait 3 à 6 px et sa pastille était hors de la zone.
  3. Routes. Deux défauts de génération et un de dessin.
     - Une cellule recevait du trafic au prorata de la longueur traversée : une marche en biais qui ne fait qu'en effleurer le coin y laissait presque rien, et la route avait des trous (tirets, points isolés). Chaque entrée dans une cellule compte maintenant un passage (`noteMove`).
     - Le lissage des trajets coupait en ligne droite dès qu'une cellule du trajet était hors route, sans regarder le temps de marche : chaque paire de lieux avait sa corde droite, et les routes ne s'attiraient pas (toile d'araignée, voies parallèles). Une ligne droite ne remplace plus un bout de trajet que si elle ne coûte pas plus de temps (`roads.smoothSlack`) : les colonnes suivent les routes, qui se renforcent et se rejoignent en grands axes.
     - Dessin : on trace l'axe des bandes de route (amincissement, une cellule de large), simplifié puis lissé, au lieu de relier chaque cellule à ses voisines (`shared/src/world/roadLines.ts`, `lieux.roadDraw`) : plus de triangles, d'échelles ni de points isolés.
     - Effet sur les règles : les colonnes prennent plus souvent la route (temps de marche plus proche de l'optimal). Mesures (archipel 1 à 8, af4ec16 → fa3ca33) : survivants à 45 min 6,5 → 6,5 (médiane), plus long combat sur un même lieu 13,5 → 15,3 min, plus forte garnison 515 → 513 : dans le bruit. Fleuve 1 à 4 après : 4 survivants à 45 min, plus long combat 13,7 min.

## 13. Fin des royaumes (changement 1, décision de Paul)

Analyse de Paul sur 12 parties (commit 546ffcc) : aucun survivant unique, des lieux qui changent de main sans fin, des châteaux qui tombent avant 15 min sans que cela compte. On ne bloque pas sur la prise des lieux mais sur la fin des royaumes : il fallait tout prendre pour éliminer quelqu'un.

- **Élimination** : un royaume est éliminé quand il n'a plus de château achevé. Celui qui prend son dernier château reçoit tous ses lieux, avec leurs garnisons et leurs aménagements (pas de retour au neutre) ; ses colonnes se dispersent. Annonce à tous (« Le royaume de X tombe : ses N lieux passent à Y »). Un royaume sans château pour une autre raison (encerclement…) passe à celui qui l'a affaibli en dernier s'il est en vie, sinon ses lieux deviennent neutres. Pendant la phase de placement et la trêve, rien de cela.
- **Nouveau château** (`lieux.raise`) : après la trêve, un bourg ou une ville peut devenir un château. Il en coûte 120 hommes de sa garnison, plus 80 par château déjà tenu, et 60 s de chantier, pendant lesquelles le lieu n'est pas un château. Achevé, il a le plafond, la production, la défense et les deux emplacements d'un château. Bouton dans le panneau du lieu, compte à rebours au-dessus du lieu sur la carte, annonce à tous à l'achèvement.
- **Ban et engin** pouvaient déjà viser un château dans la simulation ; rien à changer.
- **Bots** : un château de plus à partir de 8 lieux, puis un par tranche de 10 (`lieux.botRaise`), dans le bourg ou la ville le plus loin du front qui a la garnison ; dernier château d'un rival préféré comme cible (`botDiplo.lastCastleBias`).
- **Mesure** : le résumé d'une série donne aussi la courbe des survivants toutes les 5 min, les éliminations par tranche de temps, les royaumes tombés avec leur dernier château, les châteaux élevés et les châteaux pris par un ban.

Mesures (`docs/mesures/sim/2026-12-11-fa3ca33` avant, `-a687809` après ; médianes ; « sans château élevé » : même code, `botRaise.minLieux` à 999, série hors dépôt) :

| | survivants 0-5-10-…-45 min | éliminations / partie 0-10, 10-20, 20-30, 30-45 min | plus grand à 45 min (% terre) | garnison max |
|---|---|---|---|---|
| archipel 1-8 avant | 14 13 10 9 8,5 7,5 7 6,5 6,5 6,5 | 3,8 · 1,8 · 1,4 · 0,9 | 20,1 | 512 |
| archipel 1-8 après | 14 9,5 9 7 7 7 6 6 6 6 | 5,6 · 1,5 · 0,9 · 0,5 | 25,0 | 632 |
| archipel, sans château élevé | 14 10 7 7 6 6 6 5 5 5 | 6,4 · 1,4 · 0,6 · 0,6 | 27,8 | 510 |
| fleuve 1-4 avant | 14 13,5 9,5 8,5 6,5 6,5 5,5 5 4,5 4 | 4,0 · 2,5 · 1,8 · 1,8 | 31,5 | 490 |
| fleuve 1-4 après | 14 9 7 7 6,5 6 5,5 5,5 5,5 5,5 | 6,8 · 0,8 · 1,0 · 0,2 | 20,9 | 394 |
| fleuve, sans château élevé | 14 9,5 7 6 5,5 5,5 5,5 5,5 5,5 5,5 | 6,8 · 1,8 · 0,5 · 0,0 | 23,1 | 552 |

Les petits tombent plus tôt (avant 10 min), puis tout se fige dès 15 min : chaque survivant tient 2 à 4 châteaux, surtout ceux de ses victimes (graines 1 et 3, archipel), et en perdre un ne le fait plus tomber. Aucun survivant unique, aucun combat sur un même lieu sous 5 min.

## 14. Château pris devenu ville (piste a, décision de Paul)

Après le changement 1, chaque survivant tenait 2 à 4 châteaux dès 10 min, surtout ceux de ses victimes : en perdre un ne le faisait plus tomber. Désormais un château pris devient une ville (`lieux.castleTaken`) : plafond, production et défense d'une ville, un seul emplacement, où il garde son meilleur aménagement (après la perte d'un niveau, comme toute prise). Le preneur garde la ville et sa garnison ; pour tenir un château de plus, il faut l'élever (`lieux.raise`). Annonce : « Château pris ! … ; il devient une ville ».

Mesures (`docs/mesures/sim/2026-12-11-a687809` avant, `-7d74b95` après ; médianes) :

| | survivants 0-5-10-…-45 min | éliminations / partie 0-10, 10-20, 20-30, 30-45 min | plus grand à 45 min (% terre) | garnison max | châteaux élevés / pris devenus villes |
|---|---|---|---|---|---|
| archipel 1-8, changement 1 | 14 9,5 9 7 7 7 6 6 6 6 | 5,6 · 1,5 · 0,9 · 0,5 | 25,0 | 632 | 6,6 / — |
| archipel 1-8, piste a | 14 10 8 7,5 6,5 6 6 5,5 5 5 | 5,8 · 1,4 · 0,9 · 1,0 | 28,0 | 1099 | 11,4 / 12,8 |
| fleuve 1-4, changement 1 | 14 9 7 7 6,5 6 5,5 5,5 5,5 5,5 | 6,8 · 0,8 · 1,0 · 0,2 | 20,9 | 394 | 5,3 / — |
| fleuve 1-4, piste a | 14 9 7,5 7 6 5,5 5 4,5 4,5 4,5 | 6,5 · 1,2 · 1,0 · 0,5 | 24,6 | 716 | 12,8 / 14,3 |

Un survivant de moins à 45 min, des éliminations qui reprennent après 30 min, mais toujours aucun survivant unique. Les bots élèvent leur second château dès 8 lieux (200 hommes, peu pour un royaume de 1 500 à 4 600 hommes) : à 30 min, chaque survivant tient 2 châteaux (graines 1 et 3, archipel). La plus forte garnison double (souvent un fortin) : c'est le changement 2.

## 15. Désertion au-dessus du plafond (changement 2, décision de Paul)

Les garnisons s'empilaient : plus forte garnison 1 099 hommes en médiane sur archipel après la piste a, souvent dans un fortin de plafond 80. Désormais, hors bataille, un lieu possédé au-dessus de son plafond perd chaque seconde 1 % des hommes en trop (`lieux.desertion`) : un renfort de 100 hommes au-dessus du plafond en garde 55 au bout d'une minute, 30 au bout de deux. Un renfort peut toujours dépasser le plafond ; neutres et lieux en bataille ne désertent pas. Affichage : ligne « Désertion −x/s » dans le panneau du lieu (avec le calcul), et dans l'infobulle des hommes du bandeau. Bots : le regroupement (un lieu plein envoie la moitié de ses hommes vers le front) ne vise plus qu'un lieu qui a de la place sous son plafond.

Mesures (`docs/mesures/sim/2026-12-11-7d74b95` avant, `-98dea4d` après ; médianes) :

| | survivants 0-5-10-…-45 min | éliminations / partie 0-10, 10-20, 20-30, 30-45 min | plus forte garnison (médiane, record) | plus long combat sur un lieu | hommes désertés / partie |
|---|---|---|---|---|---|
| archipel 1-8, piste a | 14 10 8 7,5 6,5 6 6 5,5 5 5 | 5,8 · 1,4 · 0,9 · 1,0 | 1 099, 2 800 | 12,2 min | — |
| archipel 1-8, désertion | 14 11,5 8,5 7,5 7 6,5 6 6 5,5 5 | 5,8 · 1,2 · 1,0 · 0,6 | 332, 374 | 13,6 min | 934 |
| fleuve 1-4, piste a | 14 9 7,5 7 6 5,5 5 4,5 4,5 4,5 | 6,5 · 1,2 · 1,0 · 0,5 | 716, 2 050 | 12,5 min | — |
| fleuve 1-4, désertion | 14 9 6,5 6,5 6,5 6,5 6,5 6,5 6,5 6,5 | 7,0 · 0,3 · 0,0 · 0,3 | 323, 365 | 16,3 min | 1 146 |

Les piles disparaissent (la plus forte garnison est maintenant un château plein, un peu au-dessus de son plafond de 250), mais la fin des parties ne change pas : toutes vont aux 45 min, archipel 5 survivants comme avant, fleuve 6,5 au lieu de 4,5 (4 graines seulement). Graine 1 (archipel) : à 30 min, les survivants ont 1 400 à 2 800 hommes en garnison, répartis sur 19 à 34 lieux, et 30 à 100 en colonnes ; bataille médiane 39 hommes. Les bots n'assemblent jamais une armée capable de prendre un château plein (250 × 1,5 × remparts, ×2 au plus : 500 hommes d'attaque et plus), sauf avec un engin.

## 16. Grande levée des bots contre un château (bots seulement)

Après la désertion, les survivants avaient 1 400 à 2 800 hommes en garnison mais 30 à 100 en colonnes, et la bataille médiane mettait 39 hommes en jeu. L'attaque ordinaire prend la cible au plus petit « besoin × distance » et lève depuis 5 lieux au plus : un château plein (500 attaquants et plus) n'était presque jamais choisi, et jamais à portée d'une levée. Désormais, avant les chantiers et l'attaque ordinaire, un bot essaie une grande levée contre un château ennemi à portée : depuis `grandSources` lieux au plus (Facile 6, Normal 12, Difficile 15), en gardant `grandKeep` des hommes hors châteaux (40 %, 25 %, 20 %), avec un engin s'il en a un de prêt et qu'il rend la prise moins chère ; au plus une toutes les `grandEvery` s (180, 90, 60). Le château le moins cher à prendre est choisi, le dernier château d'un royaume, celui du leader et celui de sa cible devant. Mêmes commandes qu'un humain (une levée à un seul pourcentage). Le relevé compte les grandes levées et les châteaux pris à un royaume après 10 min.

Mesures (`docs/mesures/sim/2026-12-11-98dea4d` avant, `-94179d4` après ; médianes ; châteaux pris : moyenne par partie) :

| | survivants 0-5-10-…-45 min | éliminations / partie 0-10, 10-20, 20-30, 30-45 min | plus grand à 45 min (% terre) | châteaux pris | plus long combat sur un lieu |
|---|---|---|---|---|---|
| archipel 1-8, désertion | 14 11,5 8,5 7,5 7 6,5 6 6 5,5 5 | 5,8 · 1,2 · 1,0 · 0,6 | 25,1 | 12,8 | 13,6 min |
| archipel 1-8, grande levée | 14 7 6 5 5 5 4 4 4 4 | 7,6 · 1,2 · 0,9 · 0,1 | 32,2 | 19,3 | 12,1 min |
| fleuve 1-4, désertion | 14 9 6,5 6,5 6,5 6,5 6,5 6,5 6,5 6,5 | 7,0 · 0,2 · 0,0 · 0,2 | 21,2 | 10,0 | 16,2 min |
| fleuve 1-4, grande levée | 14 6,5 4,5 3,5 3,5 3,5 3,5 3 3 3 | 9,2 · 1,0 · 0,2 · 0,2 | 33,5 | 19,8 | 11,4 min |

28 grandes levées par partie ; sur la graine 1 (archipel), 11 sur 15 prennent leur château, surtout avant 12 min. Les royaumes se décantent plus vite (4 survivants à 30 min sur archipel au lieu de 6, 3,5 sur fleuve au lieu de 6,5) puis se figent : 7 parties sur 8 sans élimination après 30 min (archipel). Graine 1 à 45 min : deux alliances de deux (dont un allié réduit à un château) et un royaume seul, 1 500 à 4 000 hommes chacun ; les alliances ne tombent que s'il ne reste que des alliés.

## 17. Rassemblement avant la grande levée (changement A, bots seulement)

Diagnostic (journal complet, référence `docs/mesures/sim/2026-12-11-04fd792`, décisions des bots après 15 min) : sur le château ennemi le plus proche, un bot pouvait mener 5 % (archipel) ou 4 % (fleuve) de ses hommes libres. Décomposition, en part des hommes de ses lieux libres :

| étape | archipel 1-8 | fleuve 1-8 |
|---|---|---|
| hommes libres | 100 % | 100 % |
| après la part gardée (`grandKeep`, `castleKeep`) | 70 % | 71 % |
| dans les lieux à portée du château (`reach` 1 100 u de la source au château) | 6,6 % | 5,1 % |
| à portée, après la part gardée | 4,8 % | 3,8 % |
| après la limite de sources (`grandSources` 12) | 4,7 % | 3,6 % |
| à deux portées, après la part gardée | 34 % | 29 % |

La portée fait presque tout : un royaume de 29 à 36 lieux n'en a que 2 (médiane) à 1 100 u du château visé. La limite de sources ne joue pas, la part gardée coûte 30 %.

Désormais, la grande levée se fait en deux temps. Le lieu de rassemblement est le lieu libre du bot le plus proche du château, s'il est à portée. Tous ses lieux libres à moins de `gatherSeconds` s de marche de lui (ligne droite à `speed.base` ; Facile 40, Normal 60, Difficile 75) y envoient leurs hommes, les plus proches d'abord, jusqu'au besoin × `botGather.surplus` (1,25). Ils partent en vagues (toutes les `step` = 10 s, les plus loin d'abord) pour arriver ensemble ; puis le lieu de rassemblement lance la plus petite part qui suffit (il garde `keep` × son plafond), avec son engin si c'est un château qui en a un de prêt. Abandon si le château n'est plus une cible, si le lieu de rassemblement est perdu, ou s'il manque plus de 15 % du besoin (`launch` 0,85). Pendant ce temps, le lieu de rassemblement et les sources des vagues à venir ne servent à rien d'autre. Mêmes commandes qu'un humain (levées vers un de ses lieux, puis vers le château) ; aucune règle ne change.

Première version : tout rassembler. 2 600 hommes pour un besoin de 650 ; les survivants s'entassaient dans le château pris, devenu ville, et désertaient (100 000 hommes désertés sur archipel 14). D'où le plafond `surplus` et le départ à 85 %.

Mesures (`-04fd792` avant, `-dd9e508` après ; médianes, moyennes par partie pour les comptes) :

| | survivants 0-5-10-…-45 min | survivant unique (dans la cible 25-35 min) | éliminations / partie 0-10, 10-20, 20-30, 30-45 | attaques de châteaux après 15 min (prises, contre le plus grand) | prises entre royaumes, nettes | plus long combat sur un lieu | hommes désertés | plus forte garnison |
|---|---|---|---|---|---|---|---|---|
| archipel, avant | 14 7 6 5 5 5 4 4 4 4 | 0 sur 8 (0) | 7,6 · 1,3 · 0,9 · 0,1 | 6,3 (5,8 ; 0,4) | 1 789, 6 % | 12,1 min | 1 385 | 373 |
| archipel, après | 14 7 4 3 2,5 2 2 2 1 1 | 5 sur 8 (3) | 10,0 · 1,4 · 0,8 · 0,5 | 16,1 (14,6 ; 5,3) | 1 063, 11 % | 6,2 min | 7 499 | 939 |
| fleuve, avant | 14 6,5 5 4 4 3,5 3,5 3 3 3 | 0 sur 8 (0) | 9,1 · 0,8 · 0,5 · 0,5 | 7,0 (6,0 ; 0,8) | 1 483, 7 % | 10,8 min | 946 | 325 |
| fleuve, après | 14 6 4 3 2,5 2 2 2 1,5 1 | 5 sur 8 (2) | 9,9 · 1,5 · 0,4 · 0,8 | 20,4 (19,0 ; 8,4) | 1 028, 9 % | 7,0 min | 9 872 | 957 |

« Concentration possible » (journal) : 128 % et 137 % au lieu de 7 % et 4 % (le rassemblement compte aussi le lieu de rassemblement au-delà de sa garde et la part gardée plus faible de la grande levée, d'où plus de 100 %). « Amenée » ne bouge pas (34 → 31 %, 33 → 29 %) : le bot n'amène que le besoin × 1,25, pas tout.

Les 6 parties sans survivant unique finissent à 2 royaumes (3 sur fleuve 3), sans alliance ni pacte : deux grands royaumes (50 à 110 lieux, 4 000 à 10 000 hommes) qui se prennent et se reprennent leurs châteaux (8 attaques de châteaux après 30 min sur archipel 1 et fleuve 2, presque toutes réussies). C'est le terrain du changement B (reconquête immédiate). Les désertions sont 5 à 10 fois plus nombreuses : hommes qui attendent au lieu de rassemblement (un village a un plafond de 60) et survivants dans le lieu pris.

## 18. D2 : un château perdu rend le suivant plus cher et en bloque un nouveau (décision de Paul)

Constat de Paul (journal, version A) : plus on reconstruit de châteaux après 15 min, moins la partie finit (4 reconstructions → victoire à 28 min ; 11, 16, 19 → 2 ou 3 survivants ou victoire tardive).

Règle : chaque château achevé pris à un royaume ajoute `raise.perLost` hommes au prix de ses prochains châteaux (60, valeur choisie par Claude) ; aucun nouveau château pendant `raise.lostWait` s (180) après une perte. La vue donne le prix (`me.nextCastle`), l'attente (`me.raiseIn`) et les châteaux perdus ; le panneau d'un bourg ou d'une ville les montre (raison sous le bouton grisé, calcul dans l'infobulle). Les bots attendent la fin du délai et prennent le prix de la vue.

Le résumé de série donne aussi les victoires et leur minute, les châteaux élevés après 15 min, la taille des grandes levées et les décisions « attend la prochaine grande levée ».

Mesures (archipel 1-8 et fleuve 1-8, mêmes graines ; référence `-423d71b` = version A ; variantes dans `-1cd5971-<variante>`, même code avec `perLost` et `lostWait` changés) :

| | archipel : victoires, dans 25-35 min, minute médiane | fleuve : victoires, dans 25-35 min, minute médiane |
|---|---|---|
| A (référence) | 5/8, 3/8, 32,4 | 5/8, 2/8, 37,6 |
| D2 : +60, 180 s | 7/8, 0/8, 19,0 | 8/8, 0/8, 18,5 |
| attente 180 s seule | 7/8, 2/8, 24,1 | 8/8, 1/8, 20,8 |
| +60 seul | 6/8, 2/8, 25,7 | 8/8, 0/8, 18,5 |
| +20, 90 s | 7/8, 4/8, 25,0 | 8/8, 3/8, 23,5 |
| +20, 60 s | 8/8, 3/8, 24,5 | 8/8, 3/8, 24,3 |
| +20 seul | 7/8, 2/8, 21,7 | 7/8, 2/8, 23,0 |
| attente 60 s seule | 7/8, 2/8, 25,1 | 7/8, 4/8, 25,7 |

Avec D2 tel quel, les châteaux élevés après 15 min tombent de 10,5 et 14,6 par partie à 0,9 et 0,8 ; les attaques de châteaux après 15 min de 16 et 20 à 3,6 et 3,1 (il n'y a presque plus rien à prendre après 20 min) ; les combats de plus de 5 min sur un même lieu disparaissent dans 3 et 5 parties sur 8 (0 et 2 avant).

Pourquoi le surcoût est un mur pour les bots : ils n'élèvent un château que depuis un bourg ou une ville qui a déjà les hommes, et une ville plafonne à 160. 120 + 60 = 180 dépasse le plafond dès le premier château perdu ; un humain peut renforcer la ville au-delà (la désertion ronge le surplus), un bot ne le fait pas. Avec +20, il en faut 160 après deux pertes.

Décision de Paul (2026-12-11) : D2 adoucie à +20 hommes et 90 s (`451a18a`), D1 et D1 bis pas faits pour l'instant. Mesure de confirmation (`-451a18a`) : parties identiques à la variante « +20, 90 s » à l'octet près. Archipel 7/8 victoires, 4/8 dans 25-35 min (24,1 ; 20,0 ; 27,4 ; 25,0 ; 20,2 ; 29,6 ; 32,9 ; graine 6 sans vainqueur à 45 min), médiane 25,0. Fleuve 8/8, 3/8 dans 25-35 min (22,6 ; 25,2 ; 23,5 ; 18,5 ; 17,9 ; 20,8 ; 25,8 ; 32,8), médiane 23,1. Sur les 16 parties, 9,9 éliminations en moyenne avant 10 min (la plupart entre 3 et 5 min), 1,9 de 10 à 20 min, 1,0 de 20 à 30 min. Cible (5/8 par carte dans 25-35) pas encore atteinte.

Les journaux bruts (`*-evenements.jsonl`, `*-decisions-bots.jsonl`, `*-royaumes.csv`) restent écrits sur le disque mais git les ignore depuis ce commit ; ceux des mesures précédentes ont été retirés de l'index (l'historique les garde).

## 19. Début de partie et royaumes éclatés (étude, aucune règle ne change)

Demande de Paul (2026-12-11) : regarder le début de partie, et les royaumes éclatés en morceaux qui nuisent à la lisibilité. Mesures sur `-451a18a` (journal) et `-0b2b989` (même partie à l'octet près, plus l'éclatement).

Début : 137 des 207 éliminations des 16 parties tombent avant 6 min, 95 avant 4 min (la trêve finit à 2,5 min). Le château éliminé avait une garnison médiane de 43 hommes, soit 9 % des hommes du royaume (480 en médiane, 9 lieux) ; l'assaillant venait avec 158 hommes. Après 6 min, un château qui tombe a 147 hommes (royaume de 1 930). Les bots vident leur château pour prendre les neutres pendant la trêve, puis les châteaux voisins (à environ 850 u) se prennent dans les 30 s qui suivent sa fin, et le preneur reçoit tous les lieux du vaincu.

Éclatement (relevé, `PIECES_MINUTES`) : un morceau = des cases de terre d'un même royaume qui se touchent ; « par l'eau » relie deux morceaux séparés par au plus 4 cases d'eau (200 u, une rivière). Royaume médian, par l'eau : 1 à 2 morceaux à 3-5 min, 3 à 4,5 de 10 à 30 min ; le plus éclaté 6 à 7 ; le plus grand royaume 3 à 5. Hors du morceau principal : 5 à 11 % du territoire (par l'eau). Sans relier par l'eau, 4 à 7,5 morceaux et 23 à 41 % hors du principal : une bonne part du découpage vient des rivières et des bras de mer. Ce sont donc surtout de petites enclaves autour d'un royaume d'un seul tenant.

### Trêve des châteaux (décision de Paul, `23ab434`)

Règle : jusqu'à `lieux.castleTruce` (360 s) de partie, aucun château d'un royaume n'est attaquable ; les villages, bourgs et villes le sont dès la fin de la trêve (150 s). Levée et ban vers un château refusés, colonne qui arrive sur un château (devenu château en route) renvoyée, pas de chute d'un château encerclé. Bandeau « 🏰 Trêve des châteaux » avec compte à rebours après la trêve, ligne au survol d'un château. Bots : pas d'attaque, de ban ni de grande levée contre un château avant la fin (la vue donne `castleTruce`).

Mesures (`-23ab434` contre `-0b2b989`, archipel et fleuve 1-8) :

| | archipel : victoires, dans 25-35 min, médiane | fleuve : victoires, dans 25-35 min, médiane |
|---|---|---|
| D2 +20 / 90 s | 7/8, 4/8, 25,0 | 8/8, 3/8, 23,1 |
| + trêve des châteaux 6 min | 8/8, 6/8, 28,8 | 8/8, 3/8, 27,0 |

Fleuve : 22,5 ; 22,9 ; 23,3 ; 26,2 ; 27,8 ; 32,2 ; 37,1 ; 37,6. Archipel : 22,1 ; 22,6 ; 27,3 ; 27,8 ; 29,7 ; 30,5 ; 32,6 ; 33,3.

Éliminations : aucune avant 6 min (137 avant), 61 sur 208 entre 6 et 7 min, mais de royaumes déjà réduits à 3 lieux et 69 hommes en médiane (avant : 9 lieux, 480 hommes). Éliminations par partie 0-10 min 7,5 (9,9), 10-20 min 3,4 (1,9), 20-30 min 1,7 (1,0). Châteaux pris après 10 min 16,2 par partie (9,9). Plus long combat sur un même lieu 7,4 min en médiane (5,5) : seule 1 partie sur 16 reste sous 5 min (6 avant). Éclatement un peu plus fort au milieu de partie (par l'eau, royaume médian 4,5 à 5,3 morceaux de 15 à 30 min, plus grand royaume 18 % hors du morceau principal à 15 min).


## 20. Villages qui suivent leur seigneur (décision de Paul, 2026-12-12)

Pourquoi : 69 % des prises entre royaumes étaient des villages (garnison 10, plafond 60), pris et repris sans fin ; 12 % seulement des prises tenaient (réflexion « Diplomatie, échelle et victoires »). Paul : « on fait ça pour les villages au moins ; les bourgs et villes d'influence, ça peut aider ».

Règle (`lieux.rally`, `sim/rally.ts`) :
- un village tenu par un royaume ne se prend plus en bataille : levée et ban refusés (« Ce village suit le seigneur le plus influent autour de lui… »), une colonne qui arrive sur un village passé à un autre royaume en route rentre (le ban se disperse) ;
- il appartient au royaume dont un bourg, une ville, un château ou un fortin a l'influence la plus forte sur lui, avec le calcul du territoire (propagation sur le terrain, 1 − coût / rayon ; un château a l'influence de `castleInfluence`). Les villages ne comptent pas ;
- quand un royaume qui n'est ni allié ni en paix avec son maître l'emporte strictement pendant `delay` s (10), le village passe à lui, vide (comme une prise : un niveau d'aménagement perdu) ; sa garnison rentre en colonne au plus proche des lieux de son ancien maître. Personne ne l'atteint : il reste à son maître ;
- un village neutre se prend toujours par bataille (le début de partie ne change pas). Rien pendant la trêve. Recalcul une fois par seconde ;
- l'encerclement, les rayons d'influence et le reste ne changent pas.

Affichage : sur la carte, un village qui va passer porte un anneau de la couleur du gagnant qui se remplit et l'étiquette « ⚑ Nom · 7 s » ; au survol (ou au choix) d'un bourg, d'une ville, d'un château ou d'un fortin, les villages qu'il tient sont entourés d'or (et au survol d'un village, le lieu qui le tient) ; infobulle et panneau (« ⚑ Suit son seigneur », refus expliqué) ; annonces (un de vos villages passe à X dans 10 s ; un village vous rejoint ; un des vôtres est passé, ses hommes rentrent). La vue donne `rally` et `heldBy`.

Bots : les villages d'un royaume ne sont plus des cibles (comme un château sous la trêve des châteaux). Rien d'autre.

Tests : `lieux-ralliement` (refus, passage au bout du délai et garnison qui rentre, les villages ne comptent pas, ni trêve ni paix, colonne qui rentre). Quatre anciens fichiers de tests attaquaient des villages de royaume (`lieux-ban`, `lieux-engine`, `lieux-regles`, `repli-interception`) : la règle y est coupée (`rally.kinds = []`) pour qu'ils gardent leur sens.

Mesures (archipel et fleuve 1-16, journal complet ; avant : `2026-12-12-5cd1ff6`, rejouée à l'identique ; après : `2026-12-12-90293c8`) :

| | archipel avant | archipel après | fleuve avant | fleuve après |
|---|---|---|---|---|
| Victoires | 16/16 | 14/16 (2 à 45 min) | 16/16 | 16/16 |
| Dans 25-35 min | 13/16 | 10/16 | 6/16 | 9/16 |
| Minute médiane | 27,6 | 30,3 | 24,6 | 29,0 |
| Prises entre royaumes par partie (nettes) | 1 160 (13 %) | 1 215 (12 %) | 1 085 (12 %) | 997 (14 %) |
| dont villages / bourgs / villes | 814 / 195 / 48 | 304 ralliés / 613 / 167 | 710 / 128 / 32 | 210 ralliés / 407 / 114 |
| Batailles de plus de 50 hommes / petites | 728 / 1 250 | 933 / 871 | 644 / 1 225 | 760 / 807 |
| Morceaux par royaume à 20 min (médiane) | 7,5 | 5,0 | 6,5 | 5,5 |
| Tranches de 30 s en conflit (médiane / 10 % les plus calmes) | 100 % / 98 % | 100 % / 93 % | 100 % / 97 % | 100 % / 93 % |

Lecture : les royaumes sont plus d'un seul tenant et les parties un peu plus longues (fleuve dans la cible, archipel un peu au-delà). Mais le ping-pong ne disparaît pas : il passe des villages aux bourgs et aux villes (×3), que les bots prennent et reprennent à leur tour ; les villages suivent (300 ralliements par partie). Le combat reste permanent. Ce qui fait le ping-pong est donc la reprise immédiate d'un lieu tenu par peu de survivants, quelle que soit sa sorte : à voir après les parties de Paul.

## 21. Fortin retiré (décision de Paul, 2026-12-12)

Le fortin ne servait presque à rien (un par partie de Paul, posé par un bot). Il est retiré : il n'est plus une sorte de lieu, la levée vers un emplacement (`site`) est refusée (« Ordre indisponible »), les bots n'en bâtissent plus, le bouton et la touche B disparaissent, ainsi que l'événement `fortinLost` et les statistiques des fortins. Il n'avait ni image ni son propres. Test : `lieux-structures` (« fortin (retiré) »).

Mesures (`docs/mesures/sim/2026-12-12-cd77a73`, archipel et fleuve 1-16, à comparer à `-90293c8`) :

| | archipel avant | archipel après | fleuve avant | fleuve après |
|---|---|---|---|---|
| Victoires | 14/16 | 14/16 | 16/16 | 15/16 |
| Dans 25-35 min | 10 | 5 | 9 | 7 |
| Minute médiane de victoire | 30,3 | 32,2 | 29,0 | 28,6 |
| Plus long combat sur un lieu (médiane) | 8,8 | 7,9 | 7,5 | 7,2 |

Sur archipel, plusieurs parties finissent maintenant entre 36 et 44 min : la fin s'allonge un peu, sans que le reste bouge (prises brutes, éclatement, éliminations avant 10 min dans le bruit).

## 22. Palissade de frontière, tour de guet retirée (décision de Paul, 2026-12-12)

Paul voulait des « ralentissements qui coûtent », posés sur un tronçon de sa zone d'influence, pour laisser respirer le joueur assailli. Les anciens murs (or, points de vie, portes, ×1,15 derrière ; retirés en `88c7e30`) ne reviennent pas tels quels : la palissade est un simple segment.

- **Pose** (`lieux.palisade`, `sim/palisade.ts`, commande `palisade`) : un lieu à soi, hors bataille, paie 10 hommes par 100 u (10 au moins) pour un segment de 80 à 300 u dont tous les points sont sur ses terres, à 500 u au plus de lui ; une palissade par lieu ; 30 s de chantier sans effet.
- **Effet** : une colonne qui n'est ni à son maître ni alliée et qui la franchit s'arrête à son pied 15 s, puis passe (elle repasse sans halte la dernière franchie). Une colonne marche à 58 u/s : un simple ralentissement sur l'épaisseur d'un mur n'aurait coûté qu'une demi-seconde, d'où la halte. Les chemins des autres comptent chaque palissade comme 15 s de marche (`NavGrid.findPath(…, extra)`) : ils la contournent quand le détour est plus court.
- **Chute** : si son lieu change de maître, ou si moins de la moitié de ses points restent sur les terres de son maître (vérifié chaque seconde).
- **Bots** : une palissade pour 4 lieux, en travers du chemin entre un de leurs lieux et le lieu ennemi le plus proche à moins de 900 u, 40 u en deçà de leur frontière, 240 u (`lieux.botPalisade`).
- **Client** : touche P ou bouton « Palissade », deux clics (début, fin) ; aperçu vert ou rouge avec la longueur, le coût, le lieu qui paie et la raison d'un refus ; rang de pieux sur un liseré de la couleur du royaume (pâle en chantier) ; anneau de bois qui se vide autour d'une colonne arrêtée ; annonces (achevée, tombée, colonne arrêtée).
- **Tour de guet retirée** : plus un aménagement (vision, alerte `spotted`), image du château à la tour plus utilisée.

Mesures (`docs/mesures/sim/2026-12-12-78791cf`, archipel et fleuve 1-16, à comparer à `-cd77a73`) :

| | archipel avant | archipel après | fleuve avant | fleuve après |
|---|---|---|---|---|
| Victoires | 14/16 | 14/16 | 15/16 | 14/16 |
| Dans 25-35 min | 5 | 8 | 7 | 6 |
| Minute médiane de victoire | 32,2 | 30,0 | 28,6 | 25,9 |
| Plus long combat sur un lieu (médiane) | 7,9 | 8,6 | 7,2 | 8,9 |
| Palissades achevées / tombées / colonnes arrêtées (par partie) | — | 98 / 84 / 19 | — | 87 / 74 / 21 |

Royaume pris en sandwich (deux lieux au moins perdus face à chacun de deux voisins en 2 min, avec 5 lieux ou plus, après 6,5 min ; script d'analyse du journal) : archipel 136 → 137 cas, temps tenu ensuite 6,1 → 6,5 min en médiane ; fleuve 125 → 121 cas, 5,0 → 5,2 min. Dans le bruit : chez les bots, la palissade ne sauve pas un royaume pris entre deux voisins. La plupart tombent vite (les frontières bougent sans cesse) et peu de colonnes s'y arrêtent, parce que leurs chemins la contournent. Pour un joueur, elle gagne 15 s sur un front, ou impose un détour, pas plus.

## 23. Mur de frontière peint (décision de Paul, 2026-12-12, remplace la palissade)

Paul a refusé la palissade (une halte de 15 s, sans effet mesurable) : il veut un vrai mur, peint le long de sa frontière d'influence, qui bloque tout le monde, que l'ennemi doit percer en y laissant des hommes, et qui protège son influence, donc ses villages. Coût visé : jusqu'à 50-100 hommes, un vrai investissement (un royaume recrute 6 à 14 hommes par seconde entre 5 et 20 min).

- **Pose** (`lieux.wall`, `sim/wall.ts`, commande `wall` avec des cases du territoire) : touche P, on glisse sur sa frontière ; un pinceau de 70 u ramasse les cases de frontière (à soi, un côté qui touche une terre qui n'est pas à soi), 2 à 24 cases d'un seul tenant (100 à 1 200 u), pas déjà murées. 5 hommes par case, payés par ses lieux hors bataille à moins de 900 u, du plus proche au plus lointain. 30 s de chantier.
- **Blocage** : achevé, il bloque les cellules de navigation qui touchent ses cases agrandies de 10 u (pas de fente en diagonale). Son maître et ceux qui sont en paix avec lui ne passent pas (chemin qui contourne, sinon retour au plus proche de ses lieux). Les autres le comptent comme 60 s de marche ; s'ils n'ont pas de détour plus court, ils s'arrêtent à son pied et ouvrent une brèche.
- **Brèche** : la case touchée et ses voisines murées, 20 points chacune (4 × son prix), 3 points par seconde, un homme perdu par point ; une brèche de 3 cases coûte 60 hommes et 20 s. Les cases ouvertes sortent du mur, la colonne reprend sa route.
- **Influence** : l'influence d'un royaume qui n'est pas allié du maître ne passe ni ses cases ni entre deux de ses cases voisines en diagonale (propagation du territoire avec un masque ; gardée en mémoire selon les cases murées à portée de chaque lieu).
- **Chute** : une case qui n'est plus à son maître s'écroule (le mur tombe s'il n'en reste aucune) ; son maître le rase d'un clic, gratuitement.
- **Bots** (`lieux.botWall`) : quand un voisin qui a au moins 1,2 fois leurs lieux vient de leur prendre un lieu (moins de 90 s), ils murent la frontière qui lui fait face, à partir de la case la plus proche de son lieu le plus proche, de proche en proche, 12 cases au plus, une case murée par lieu tenu, et seulement avec deux fois le prix en hommes dans les lieux qui paient.
- **Rendu** (`client/src/render/walls.ts`, `wallLook`) : muraille à l'encre posée sur la frontière tracée du royaume (mêmes lignes tremblées), pierre claire bordée d'encre, lavis de la couleur du royaume, créneaux vers l'extérieur, tours rondes aux bouts et tous les 170 u, fissures sur les cases entamées ; en chantier, pâle. Pendant la pose : la frontière où l'on peut peindre en trait clair, l'aperçu vert ou rouge, prix et raison d'un refus dans l'infobulle.

Mesures (archipel et fleuve 1-16, 14 bots ; minute médiane en comptant 45 pour une partie sans vainqueur) :

| | palissade (`78791cf`) | mur, bots dès qu'un voisin pas plus petit prend un lieu (`e11a923`) | solidité 2 (archipel) | mur retenu, voisin ×1,2 (`67b05e1`) |
|---|---|---|---|---|
| Archipel : victoires / dans 25-35 / médiane | 14 / 8 / 30,3 | 12 / 3 / 42,4 | 12 / 4 / 37,8 | 14 / 8 / 31,6 |
| Fleuve : victoires / dans 25-35 / médiane | 14 / 6 / 26,6 | 13 / 9 / 31,4 | — | 14 / 3 / 34,8 |
| Murs achevés / brèches par partie | — | 56 / 10 | — | 39 / 7,6 |

Première version (bots qui murent dès qu'un voisin plus gros les menace ou les attaque) : 115 murs par partie, archipel sans vainqueur dans 11 parties sur 16. Les murs rallongent les parties : les derniers royaumes se murent les uns contre les autres. Version retenue : 39 murs par partie, 218 cases (1 090 hommes), 7,6 brèches (430 hommes perdus à les ouvrir), 34 écroulés avec leurs terres. Royaume pris en sandwich : archipel 146 cas, tenu 5,5 min en médiane (6,5 avec la palissade), fleuve 132 cas, 5,2 min (5,2) : chez les bots, le mur ne sauve pas plus le royaume pris entre deux voisins. Sur le fleuve, les parties s'allongent (médiane 26,6 → 34,8, 3 sur 16 dans la cible au lieu de 6).


## 24. Alliances supprimées, marque du traître (décision de Paul, 2026-12-12)

Paul supprime les alliances : seul le pacte de non-agression reste. Il voulait d'abord que rompre un pacte coûte 30 % des hommes de chaque garnison ; cette perte se rattrape en 25 s à 1 min 30, et il a choisi une pénalité qui dure.

- **Alliances** : les ordres `pact`, `acceptPact`, `leaveAlliance`, `breakPact` et la réponse à une alliance sont refusés (« Les alliances n’existent plus : seul le pacte de non-agression reste ») ; le code des alliances reste, débranché. Plus de victoire d'alliance. Quand plus personne ne peut attaquer personne, les pactes tombent (inchangé).
- **Marque du traître** (`lieux.betrayal`) : rompre un pacte ajoute 1 au compteur de trahisons (inchangé) et donne la marque pendant 240 s : tous les lieux du traître recrutent ×0,5. `loss` (à 0) permettrait en plus une perte immédiate d'une part de chaque garnison.
- **Affichage** : garnisons du traître sur vélin noirci, chiffre gris ; barre noire en travers de son blason (fiche, « Mes liens », classement) ; bandeau « 🗡 Marque du traître : recrues ×0,5 encore m:ss » ; annonces à la victime et au traître ; le bouton « Rompre le pacte » dit ce qu'il coûte.
- **Bots** : plus d'alliance contre le leader ; ils refusent le pacte d'un royaume qui porte la marque (en plus de celui qui a trahi 2 fois) et ne lui en proposent pas. Ils trahissent toujours un partenaire devenu leader (1,5 fois leurs lieux).

Mesures (archipel et fleuve 1-16 ; minute médiane en comptant 45 pour une partie sans vainqueur ; trahisons : `docs/mesures/trahisons.py`) :

| | avec alliances (`67b05e1`) | sans alliances, sans malus (`bea0ef7-variante-sans-malus`) | sans alliances, marque ×0,5 4 min (`bea0ef7`) |
|---|---|---|---|
| Archipel : victoires / dans 25-35 / médiane | 14 / 8 / 31,6 | 7 / 3 / 45 | 8 / 2 / 43,6 |
| Fleuve : victoires / dans 25-35 / médiane | 14 / 3 / 34,8 | 11 / 5 / 35,3 | 10 / 5 / 35,7 |
| Survivants à 20 min (médiane) | 3 | 3 | 2 |
| Ruptures de pacte par partie | 1,7 (plus 3,4 alliances quittées) | 2,2 | 1,9 |
| Traître 3 min après : gain de lieux (médiane) / lieux pris à la victime (moyenne) | 0 / 3,4 | +1 / 4,3 | −2 / 3,1 |

- **La trahison** : les bots trahissent un voisin bien plus gros qu'eux (le traître a 8 à 9 lieux, la victime 21 à 24, vers 6-7 min). Sans malus, elle rapporte un peu (+1 lieu en 3 min) ; avec la marque, le traître perd 2 lieux en médiane. Aucune victime presque morte achevée par trahison : la « trahison rentable sur un royaume moribond » n'apparaît pas chez les bots.
- **La durée des parties** : la suppression des alliances, pas la marque, rallonge les parties. Sans alliance contre le leader, les royaumes tombent plus vite jusqu'à 2, puis le duel final s'enlise : sur archipel 1, Ingrid (96 lieux, 8 300 hommes) et Isolde (32 lieux, 3 000 hommes) s'échangent des châteaux de 20 à 45 min ; les grandes levées arrivent à 400 contre 650 nécessaires, et le perdant relève un château dès qu'il peut.

## 25. Remparts : quand ils tombent, comment les bots s'en servent (analyse, aucune règle ne change)

Demande de Paul (2026-12-12) : des remparts semblent parfois disparaître à cause d'un changement d'influence, et pas d'une
vraie prise. Principe posé par Paul : **un rempart ne tombe que par une vraie bataille (ou un engin), jamais par un simple
recalcul d'influence.** Code analysé : `ef8a716` (après les villages qui suivent leur seigneur, le fortin retiré, le mur
de frontière et D2 adoucie). Test : `shared/test/lieux-remparts.test.ts`.

### Tous les cas où des remparts perdent un niveau ou disparaissent

| Cas | Code | Effet | Avec bataille ? | Par partie (archipel / fleuve 1-16) |
|---|---|---|---|---|
| Garnison battue, lieu pris | `settleLieuBattle` → `takeLieu` → `loseLevels` | un niveau (II → I, I → rien), chantier perdu | oui | 62,4 / 59,1 |
| Engin de siège à l'arrivée | `engineStrike` | tous les remparts, chantier compris, avant la bataille | engin | 2,9 / 2,6 |
| **Village qui suit son seigneur, passé au plus influent** | `stepRally` → `rallyVillage` → `takeLieu` | un niveau | **non** | **9,4 / 8,1** (tous des villages) |
| Lieu vide pris par une colonne qui arrive | `resolveColumns` → `takeLieu` | un niveau | non | 0,1 / 0,1 |
| Lieu encerclé vidé, passé à celui qui l'encercle | `stepEncirclement` → `takeLieu` | un niveau | non | 0 / 0 |
| Château pris devenu ville | `demoteCastle` (après `takeLieu`) | un seul emplacement : le meilleur aménagement restant | comme la prise | — |
| Un autre aménagement bâti à leur place | `buildStructure` | remplacés | choix du maître | — |

Rien ne tombe : au recalcul du territoire ; pendant un encerclement tant que la garnison n'est pas vide ; quand un royaume
tombe (ses lieux passent tels quels au vainqueur) ; par le mur de frontière.

**Le cas vu par Paul** (reproduit par le test « un village fortifié dont le seigneur perd son bourg… ») : une colonne
ennemie envoyée sur un village fortifié est refusée (un village d'un royaume ne se prend pas en bataille) ; la colonne
prend le bourg qui tenait le village ; 10 s plus tard, le village passe à l'ennemi par l'influence, vide, et perd ses
remparts, sans aucune bataille devant lui. **Ce n'est pas une règle voulue** : la règle des villages qui suivent leur
seigneur (section 20) dit « il le reçoit vide », rien sur les aménagements ; elle réutilise `takeLieu`, écrit pour la
prise en bataille (« un niveau perdu à la prise », étape 3). Même chose pour le lieu vide pris sans combat et pour
l'encerclement.

**Correction proposée (pas codée)** : `takeLieu` reçoit la manière dont le lieu change de maître ; seule la prise à la fin
d'une bataille fait perdre un niveau. Passage par l'influence, encerclement et lieu vide pris sans combat : remparts,
caserne et chantiers passent tels quels au nouveau maître. L'engin et le château devenu ville ne changent pas. Les trois
tests marqués « aujourd'hui » changent d'attente. Effet attendu sur les parties : aucun mesurable (voir plus bas : des
remparts de village ne servent à rien), seulement la cohérence de ce que l'on voit.

### Les bots et les remparts (`SeigneurBot.structureOrder`, `need`, `needWithEngine`)

- **Quand** : après la trêve, un ordre d'aménagement au plus toutes les `worksEvery` s (Normal 30 s), après l'élévation
  d'un château, l'engin et le mur. Chantier médian vers 9-10 min.
- **Où** : remparts sur tout lieu à moins de `botWorks.front` (700 u) d'un lieu d'un royaume ni neutre ni en paix, ou à
  moins de `fordNear` (180 u) d'un gué ; caserne à l'arrière (plus de 1 000 u, bourg, ville ou château). Le plus gros
  lieu d'abord (plafond × 2 pour les remparts). Il faut qu'il reste `spare` (30 %) du plafond après le paiement. Le
  niveau II seulement au château. **Aucune exclusion des villages.**
- **Combien** : 122-132 chantiers par partie, 4 000 à 4 300 hommes, soit 3,6 % des 110 000 à 120 000 recrues d'une
  partie. 98 % à moins de 700 u d'un rival (médiane 365-386 u). Par sorte (chantiers / hommes par partie, archipel) :
  village 23,8 / 714, bourg 45,0 / 1 350, ville 39,2 / 1 178, château 24,4 / 1 054 (dont 10,8 niveaux II, 650 hommes).
- **En attaque** : le besoin vaut garnison estimée à l'arrivée × `defense` de la vue (remparts achevés compris, pas un
  chantier) × la marge (Normal 1,3). Avec un engin (contre une défense ≥ 1,25 : tout château, ville ou bourg fortifié),
  le besoin est compté sans remparts et avec 30 % de garnison en moins. En défense, le renfort compte la défense du lieu.
  Les bots voient donc les remparts et amènent plus d'hommes.

### Mesures (archipel et fleuve 1-16, `docs/mesures/sim/2026-12-12-ef8a716`, détail dans `remparts.txt`)

| | archipel | fleuve |
|---|---|---|
| Lieux fortifiés par partie / attaqués avec leurs remparts debout | 79,0 / 39,8 (50 %) | 71,4 / 37,6 (53 %) |
| Batailles (plus de 50 hommes) devant un bourg avec / sans remparts : part prise | 59 % / 66 % | 60 % / 63 % |
| Ville avec / sans | 54 % / 55 % | 53 % / 55 % |
| Château avec / sans | 68 % / 71 % | 70 % / 69 % |
| Assaillants par défenseur quand le lieu tombe, bourg avec / sans | 2,44 / 1,95 | 2,48 / 1,95 |
| Ville avec / sans | 2,69 / 2,20 | 2,60 / 2,19 |
| Château avec / sans | 3,50 / 2,94 | 3,39 / 2,60 |
| Remparts décisifs (la garnison tient, l'assaillant aurait gagné sans eux) | 12,5 | 10,9 |
| Remparts achevés perdus ensuite, au bout de (médiane) | 70 sur 127, 3,3 min | 66 sur 117, 3,6 min |
| Pertes par cause : bataille / influence / engin / sans combat | 62,4 / 9,4 / 2,9 / 0,1 | 59,1 / 8,1 / 2,6 / 0,1 |

- **Ils font payer plus cher, ils ne sauvent presque jamais un lieu** : la part prise est à peine plus basse avec
  remparts, parce que les bots en tiennent compte et amènent 20 à 30 % d'hommes en plus par défenseur. Ils ne décident
  de l'issue que dans 11 à 12 batailles par partie sur 93 à 101 devant un lieu fortifié. 94 % des lieux fortifiés
  attaqués finissent pris au moins une fois.
- **Près d'un tiers de la dépense ne sert à rien** :
  - remparts de village, 19 à 24 chantiers et 560 à 710 hommes par partie : un village d'un royaume ne se prend plus en
    bataille, ils ne combattent jamais (0 bataille) et tombent par l'influence ;
  - remparts II au château, environ 630 hommes par partie : le plafond ×2 les réduit à ×1,95 → ×2,00. Environ
    100 assaillants tués en plus par partie, décisifs 0,3 à 0,6 fois.
- **Là où ils servent** : bourgs et villes du front, et remparts I au château (×1,5 → ×1,95). Pour un homme payé, ils
  coûtent aux assaillants de 0,5 (bourg) à 1,2 (château) homme de plus (estimation haute : garnison × gain de défense).

### Proposition de deux changements (non codés)

1. **Pas de remparts sur un village d'un royaume** (règle) : ordre refusé, avec la raison (« ce village suit son
   seigneur : il ne se prend pas en bataille, des remparts n'y serviraient à rien ») ; les bots n'en bâtissent plus. Un
   débutant ne perd plus 30 hommes pour rien, et le cas « remparts tombés par l'influence » disparaît presque entièrement
   (tous les cas mesurés sont des villages). Attendu : 560 à 710 hommes par partie gardés par les bots, partie inchangée
   dans le bruit.
2. **Remparts II là où ils comptent** (bots et panneau, aucune règle) : les bots bâtissent le niveau II sur les bourgs et
   villes du front (bourg ×1,43 → ×1,76, ville ×1,63 → ×2,00) plutôt qu'au château (×1,95 → ×2,00). Le panneau du lieu
   donne la défense totale avant et après, plafond compris (au château : « ×1,95 → ×2,00 »), pour que le joueur le voie
   aussi. Attendu : la même dépense, mais plus de batailles où les remparts décident devant les bourgs et villes
   disputés (de 11-12 vers 15-20 par partie, à mesurer) ; durée des parties dans le bruit (3,6 % des recrues).

## 26. Partie personnalisée (bac à sable, demande de Paul, 2026-12-12 ; aucune règle de la partie normale ne change)

Depuis le menu, « ⚙ Partie personnalisée… » ouvre un écran à onglets : chaque option change **une clé de `CONFIG`
pour cette partie seulement**, sans règle dupliquée. Le menu de la partie normale (seigneurs, taille, rivaux, carte,
graine, vitesse) ne change pas ; il donne la carte, la graine et les rivaux de la partie personnalisée.

### Ce qui est réglable

Catalogue : `shared/src/custom.ts` (`CUSTOM_OPTIONS`, 277 options). Chacune a sa valeur par défaut, un curseur et un
champ bornés, une infobulle d'une phrase et un bouton ↺ ; « Réinitialiser l'onglet » et « Tout réinitialiser ».

| Onglet | Options | Blocs |
|---|---|---|
| Carte et terrain | 49 | taille de la carte (marge, espacements), terrain de base, préréglages de chaque carte, fertilité, vitesse de marche |
| Lieux | 34 | nombre et répartition, chaque sorte (production, plafond, garnison neutre, défense, influence, emplacements), plafond de défense, fertilité, influence du château, château pris |
| Départ et trêve | 13 + placement imposé | départ, placement (et « placement imposé » : pas de phase de placement), trêves |
| Combat et territoire | 25 | villages qui suivent leur seigneur, encerclement, désertion (chacun avec son interrupteur), batailles, colonnes, parts de levée, limite des mesures |
| Aménagements et outils | 38 | remparts, caserne, mur, ban, engin (chacun avec son interrupteur), chantiers, nouveau château |
| Diplomatie | 6 | interrupteur, pacte, trahison |
| Bots | 112 + difficulté de chaque rival | limites par difficulté, limites humaines par difficulté, rassemblement, cibles et diplomatie, châteaux / chantiers / murs des bots, comportement général |
| Observation | 10 | voir plus bas (client seulement, sans effet sur la partie) |

Interrupteurs ajoutés (`enabled: true` par défaut, partie normale inchangée) : `lieux.rally`, `lieux.encircle`,
`lieux.desertion`, `lieux.structures.remparts`, `lieux.structures.caserne`, `lieux.wall`, `lieux.ban`, `lieux.engine`,
`lieux.diplomacy`. Coupé, le système ne joue plus : l'ordre est refusé avec une raison (« Pas de ban dans cette
partie »…), les bots ne le tentent plus.

**Seulement des clés que le modèle actuel lit.** Inventaire par traçage des lectures de `CONFIG` pendant 5 générations
de carte et 3 parties complètes (`npm run config-usage`, `server/src/configUsage.ts`, `docs/mesures/config-usage.txt`).
Clés écartées parce que le jeu ne les lit plus : sections entières de l'ancien jeu (économie, commerce, convois,
charrettes, châteaux, réserve, villages, siège, conquête, butin, domination, score, puissance, ressources, villes
libres, ancienne trêve, ancienne diplomatie, `territory.radius`, coûts des bâtiments), `pacts.maxMembers`,
`castleDefense.*`, `tower.*`, `mapSize.density` (simple étiquette du menu), `battle.retreatLoss` et `retreatGrace` (pas
de retraite), `army.mergeDistance`, `lieux.kinds.castle.neutral`, `bots.human.*.strengthError` et `timingError`,
`bots.thinkInterval`, `bots.quality`, `bots.difficulty.*`, `bots.profiles.*` et les autres clés de l'ancien bot. Les
personnalités n'existent pas dans le bot actuel (rangées, jamais lues) : seule la difficulté distingue les rivaux.
`lieux.interceptStep` est lue mais pas proposée (détail du calcul de l'interception).

### Préréglages, export, lien, mesures

- Préréglages nommés (« Normal », « Mes réglages 1, 2… »), dans le navigateur ; les derniers réglages sont gardés
  d'une partie à l'autre ; « Rejouer » garde les réglages.
- « Exporter / importer » : le texte JSON (options changées, difficulté de chaque rival, placement, observation et la
  partie du menu), à copier, coller ou télécharger ; « Copier le lien » donne `?custom=…`, qui relance exactement la
  même partie (même carte, même graine, mêmes réglages).
- Le même fichier sert aux mesures : `npm run sim -- config=<fichier.json>` ou `preset=<nom>` (`presets/<nom>.json`,
  `presets/normal.json` fourni). Voir `server/README.md`.

### Partie marquée

Bandeau « ⚙ Perso. (n) » (les options changées dans l'infobulle) ; écran de fin : la liste des options changées
(valeur de la partie et valeur normale) et « Copier le lien de la partie » ; mesures : libellé `-perso-<nom>`, ligne
en tête du tableau et du résumé, événement `partie_personnalisee` au début du journal.

### Observation en partie (client seulement)

Réglée dans l'onglet « Observation », changeable en jouant (touche O) :

- vision totale (plus de voile hors de vue, colonnes comprises) et garnisons exactes hors de vue ;
- calques : influence de chaque lieu (cercle au rayon d'influence), portée d'un bot (lavis autour de ses lieux, pour
  le royaume dont la fiche est ouverte : tous ensemble couvrent la carte), colonnes des bots vers leur cible et
  royaume visé, rassemblements (lieu de rassemblement → château visé, temps restant), villages sur le point de passer
  partout sur la carte, étiquettes des bots (difficulté, royaume visé) ; une fiche ouverte limite les calques à ce
  royaume ;
- panneau Stats (touche K) : pour chaque royaume, en direct, lieux par sorte, châteaux, hommes en garnison et en
  colonnes, recrues par minute (mesurées sur la dernière minute), pactes, trahisons (🗡 : marque en cours), lieux pris
  et perdus, royaume visé par le bot ;
- vitesses ×8 et ×16 et pause (bouton ❚❚ ou touche Pause).

Les calques lisent la partie locale elle-même et l'état des bots par un accesseur en lecture seule
(`SeigneurBot.observed()`) ; rien ne change dans la partie (vérifié par le test).

### Vérification

- Test `shared/test/partie-personnalisee.test.ts` : catalogue (types, bornes, aucune ancienne clé), application et
  retour à la partie normale, bornes, texte et lien, libellés, chaque interrupteur, difficulté par rival et placement
  imposé, et **avec toutes les options à leur valeur par défaut, une partie personnalisée donne exactement la partie
  normale** (fleuve, graine 6, 8 bots, 7 min, état complet comparé), y compris en regardant la partie comme
  l'observation toutes les 10 s.
- Partie de contrôle (graine 1, 14 bots, archipel) : relevé identique à celui de `ef8a716`.
- Captures : `docs/captures/perso-1-ecran.jpg` (onglet « Combat et territoire », deux options changées),
  `perso-2-stats.jpg` (panneau Stats à 9 min, archipel 1), `perso-3-calques.jpg` (cibles, rassemblement, villages qui
  passent, étiquettes des bots, panneau Observation).

## 27. Sélection et envoi (point 3, client seulement ; aucune règle ne change, 2026-12-14)

Ce qui existait déjà : cadre de sélection, choix de toutes ses villages / villes / châteaux (X, C, B), curseur de 1 à
100 % avec les raccourcis 1–4 et Maj + molette, nouvel ordre des colonnes. Le moteur n'est pas touché : il ne connaît
toujours que la levée (une part pour tous ses lieux, une cible) et le nouvel ordre d'une colonne. Le client traduit un
envoi plus riche en plusieurs ordres (`client/src/ui/sendPlan.ts`).

- **Panneau « Envoi »** au-dessus de la barre du bas dès qu'on a choisi des lieux ou des colonnes
  (`client/src/ui/sendPanel.ts`) : une ligne par sorte présente dans le choix (villages, villes, châteaux), avec ses
  lieux, ses hommes et ce qui partira, et le total en gros.
- **Filtre par sorte en un clic** : clic sur une sorte = n'envoyer que depuis elle (encore un clic : toutes) ;
  Maj + clic = la garder ou l'écarter. Les lieux écartés restent choisis. Un nouveau choix remet toutes les sortes.
- **Une part par sorte** : chaque ligne a son curseur (1 à 100 %). Le curseur général, 1–4 et Maj + molette règlent
  toutes les sortes à la fois. Deux parts différentes = deux levées.
- **2 ou 3 cibles** : Maj + clic droit note une cible (ou la retire), `lieux.send.maxTargets` au plus ; anneau vermillon
  et numéro sur la carte. Entrée envoie vers les cibles notées ; un clic droit sur une autre cible l'ajoute et envoie ;
  Échap les oublie. Deux partages :
  - **Répartition** (par défaut, `lieux.send.split`) : parts égales au départ, un curseur par cible (les autres
    complètent à 100 %). Chaque lieu se partage entre les cibles (plusieurs levées de suite depuis lui, la part de
    chacune calculée sur ce qui lui reste) ; une colonne ne se coupe pas : elle va à la cible à qui il manque le plus,
    et les lieux complètent. Un lieu qui est lui-même une cible envoie aux autres.
  - **Au plus proche** : chaque lieu, chaque colonne va entier à la cible la plus proche.
- Les infobulles, les trajets prévus et l'estimation de chaque cible suivent le plan (hommes vers cette cible, sources,
  marche). L'engin de siège part une fois, avec la première levée de son château vers un lieu.

Test : `ui-envoi` (les ordres produits, joués comme la levée du moteur, donnent les hommes annoncés). Captures :
`docs/captures/envoi-*.jpg`.

## 28. Points 5 et 6 : stockage (proposé, pas codé) et murs mesurés (2026-12-14 ; aucune règle ne change)

Série : archipel et fleuve 1-8, 14 bots, Normal (`docs/mesures/sim/2026-12-14-86891a4`, mêmes résultats que la série
`d8c4912` : la partie n'a pas changé depuis). Analyse : `python3 docs/mesures/murs.py <dossier> [perso=<nom>]`.
Correction du journal : une colonne morte devant un mur était notée sans royaume (`"royaume": null`) ; le royaume est
maintenant celui du début de la brèche.

### Murs de frontière

| par partie (archipel / fleuve) | valeur |
|---|---|
| chantiers (hommes payés) | 77 (2 175 h.) / 60 (1 820 h.) ; 5 cases par mur en médiane |
| achevés | 58 % / 58 % ; les autres tombent en chantier (32 / 25 murs, environ 800 / 630 hommes perdus) |
| cause de chute | ses terres changent de main : 72 / 56 ; brèche : 2,4 / 0,6 |
| vie d'un mur achevé | 2 min 09 / 2 min 07 en médiane (quartiles 48 s - 4 min 30) |
| brèches | 21,5 / 18,2 : ouvertes 8,5 / 4,5, colonne morte 12,4 / 12,9, interrompues 0,6 / 0,9 |
| hommes perdus devant les murs | 448 / 298 ; une colonne qui meurt a 13 hommes en médiane (5 sur 202 avaient 60 hommes ou plus) |
| royaume qui mure | éliminé ensuite pour 90 % / 88 % des murs, 4,3 / 3,1 min après la pose en médiane |

Ce que cela dit :

1. **Les murs des bots sont des murs de panique.** Ils murent quand un voisin plus gros vient de leur prendre un lieu,
   c'est-à-dire quand ils sont déjà en train de tomber : 4 murs sur 10 s'écroulent avant d'être finis, les autres
   tiennent 2 min, et 9 sur 10 appartiennent à un royaume éliminé ensuite. Presque aucun ne tombe par une brèche :
   l'ennemi prend les lieux qui sont derrière par un autre côté et le mur s'écroule avec ses terres.
2. **De petites colonnes meurent contre les murs.** Une brèche de 3 cases coûte 60 hommes ; les colonnes qui s'y
   jettent sont surtout les petites colonnes des levées à plusieurs lieux (une par lieu), dont le chemin compte le mur
   comme 60 s de marche. 12 à 13 par partie y laissent tous leurs hommes (plus de la moitié des hommes perdus devant
   les murs). Un joueur peut tomber dans le même piège sans le voir.

Deux réglages essayés (préréglages de partie personnalisée, même série) :

| | normal | chantier 15 s (`wall.buildSeconds` 30 → 15) | réserve × 4 (`botWall.keep` 2 → 4) |
|---|---|---|---|
| archipel : victoires / dans 25-35 / médiane | 7 / 3 / 35,2 | 6 / 3 / 32,7 | 7 / 4 / 32,7 |
| fleuve : victoires / dans 25-35 / médiane | 8 / 3 / 25,3 | 7 / 1 / 24,0 | 8 / 3 / 25,0 |
| murs achevés (archipel / fleuve) | 58 % / 58 % | 74 % / 77 % | 57 % / 63 % |
| colonnes mortes devant un mur | 12,4 / 12,9 | 18,6 / 16,5 | 12,5 / 12,0 |

Ni l'un ni l'autre ne règle le problème : un chantier plus court donne plus de murs finis, donc plus de petites
colonnes mortes et une victoire de moins par carte ; une réserve plus grande ne change presque rien (les bots qui
murent ont les hommes). Le mur n'est pas ce qui fait la durée des parties. **Les deux changements proposés** :

- **P1 (règle) : une colonne ne se jette pas dans une brèche qu'elle ne peut pas ouvrir.** Si ses hommes ne
  suffisent pas aux points de la brèche (cases touchées × solidité × prix), son chemin compte le mur comme
  infranchissable : elle le contourne, sinon elle s'arrête à son pied. L'estimation d'attaque et l'infobulle disent
  « mur : brèche de 60 hommes ». Effet attendu : environ 200 hommes par partie qui ne meurent plus pour rien, et pas
  de piège invisible pour le joueur. Une phrase pour le joueur : « Une colonne trop petite pour percer un mur le
  contourne. »
- **P2 (bots) : murer avant de tomber, pas pendant.** Au lieu de « un voisin plus gros vient de me prendre un lieu »,
  un bot mure la frontière face à un voisin plus gros (× 1,2) qui borde une de ses villes ou un de ses châteaux, quand
  il n'a perdu aucun lieu depuis 60 s, et seulement le tronçon devant ce lieu. Effet attendu : moins de murs perdus en
  chantier (800 / 630 hommes par partie aujourd'hui), des murs là où ils protègent un lieu qui compte. À mesurer sur
  la même série : durée des parties, murs achevés, vie des murs, part des murs dont le royaume tient encore 5 min.

### Désertion (pour le point 5)

5 040 hommes par partie désertent (archipel 6 130, fleuve 3 950), environ 4 % des recrues ; 64 % dans des villages,
31 % dans des villes, 5 % dans des châteaux ; presque rien avant 5 min. **84 % au lieu de rassemblement d'un bot** :
la grande levée rassemble sur son lieu le plus proche du château visé, souvent un village (plafond 60), et les hommes
en trop désertent pendant l'attente (1 % par seconde de l'excès : 400 hommes en trop en perdent 4 par seconde). Les
10 % de lieux qui désertent le plus font la moitié des pertes (un village : jusqu'à 1 000 hommes dans la partie).

### Point 5 : bâtiment de stockage (proposition, pas codé)

Ligne de `vision.md` : « Bâtiment de stockage sans désertion, au plafond fini et cher ».

- **Cantonnement** (nom proposé ; un lieu où les troupes sont logées) : un aménagement de **ville** (il prend son seul
  emplacement : une ville cantonnée n'a ni remparts ni caserne). Pas sur un château, pour ne pas faire une tortue
  (château + remparts II + stock = défense × 2 sur 550 hommes) ; variante : château aussi, sur un de ses deux
  emplacements.
- **Prix** : 80 hommes de la garnison, 30 s de chantier (caserne 40, remparts II 60, nouveau château 120).
- **Effet** : pas de désertion jusqu'à plafond + 300 hommes ; au-delà, la désertion habituelle sur ce qui dépasse. Le
  lieu ne recrute toujours pas au-dessus de son plafond (le stock vient seulement des renforts).
- **Les hommes du stock défendent** comme la garnison (une seule règle, rien de caché) ; c'est l'emplacement pris
  (pas de remparts) qui empêche la tortue. Pris, la ville perd le cantonnement (un niveau perdu à la prise, comme
  les autres aménagements) et les hommes au-dessus du plafond désertent de nouveau.
- **Visible** : sur la carte, la garnison affiche « 320 / 160 + 300 » et une petite tente ; panneau et infobulle :
  « Cantonnement : 160 hommes logés sur 300, aucun ne déserte ».
- **Test de la vision** : un débutant peut l'ignorer (la désertion reste lente, 1 % par seconde de l'excès) ; un
  expert s'en sert pour rassembler derrière son front avant une grande attaque ou avant la fin d'un pacte.
- **Bots** : rassembler sur une ville ou un château plutôt que sur un village quand il y en a un à portée (changement
  de bots seul, utile même sans cantonnement : il supprime l'essentiel des 4 250 hommes perdus par partie aux lieux de
  rassemblement) ; bâtir un cantonnement sur la ville de rassemblement qui a servi deux fois.
- **À mesurer** après le code : désertion par partie, durée des parties, taille des grandes levées, garnison la plus
  forte (la tortue).

## 29. P1 : une colonne trop petite pour percer un mur le contourne (règle, décision de Paul, 2026-12-14)

Une phrase pour le joueur : « Une colonne trop petite pour percer un mur le contourne. »

- **Points de la brèche** : là où la colonne toucherait le mur, la case touchée et ses voisines murées
  (`breachRadius`), chacune avec sa solidité restante (20 points par case neuve, donc 40 à 60 en général). Il faut à la
  colonne plus d'hommes que ces points (au moins un survivant). Même fonction pour la simulation et le client
  (`breachAt`, `canBreach` dans `sim/wall.ts`).
- **Chemin** : pour une colonne de N hommes, une cellule d'un mur ennemi dont la brèche coûte N points ou plus est
  infranchissable ; les autres comptent toujours `enemyPathSeconds` (60 s) de marche. S'il n'y a pas d'autre chemin,
  la colonne part quand même vers le mur.
- **Au mur** : trop petite pour la brèche à cet endroit, elle cherche un chemin qui évite ce mur ; sinon elle
  **s'arrête à son pied**, sans perte. Toutes les `stopRepath` (5) s, elle cherche de nouveau : elle repart si le mur
  tombe ou si un chemin s'ouvre ; grossie par un renfort, elle reprend sa route et ouvre la brèche. Un nouvel ordre
  la fait repartir.
- **Interface** : estimation d'attaque, « 🧱 Mur de X : brèche de 60 hommes », avec une ligne si vos colonnes n'y
  suffisent pas (le trajet tracé ne voit pas encore les murs) ; infobulle d'un mur achevé, « brèche de N hommes
  ici » ; infobulle d'une colonne arrêtée ; annonce « Votre colonne s'arrête au pied du mur de X ». Bouton du mur :
  la phrase du joueur.
- **Bots** : une de leurs colonnes arrêtée au pied d'un mur rentre au plus proche de leurs lieux (une fois par
  colonne).
- **Réglages** : `lieux.wall.smallAvoid` (décoché en partie personnalisée : l'ancien comportement),
  `lieux.wall.stopRepath`. Journal : événement `mur_arret` (colonne, royaume, mur de, hommes, brèche).
- **Tests** (`mur.test.ts`) : la petite colonne s'arrête sans perte, puis repart quand le mur est rasé ; avec un
  autre passage, elle le prend, alors qu'une grosse colonne passe par le mur si le détour est plus long ; réglage
  décoché, elle meurt contre le mur.
- **Partie de contrôle** (archipel 1) : 2 colonnes arrêtées par un mur, 0 morte devant un mur (17 avant, même
  graine) ; survivant unique à 27,0 min ; 0,77 ms par tick.

## 30. P2 : les bots murent avant de tomber, pas pendant (bots seulement, décision de Paul, 2026-12-14)

- **Avant** : un bot murait la frontière face à un voisin d'au moins 1,2 fois ses lieux qui venait de lui prendre un
  lieu (90 s), au plus près du lieu de ce voisin : des murs de panique, posés pendant la chute, perdus avec leurs
  terres (section 28).
- **Maintenant** (`lieux.botWall`) : quand il n'a perdu aucun lieu depuis `calmSeconds` (60) s, face à un voisin qui a
  au moins `threat` (1,2) fois ses lieux et dont les terres touchent sa frontière à moins de `guard` (400) u d'une de
  ses villes ou d'un de ses châteaux. Il mure ce tronçon seulement, à partir de la case la plus proche du lieu ; le
  château d'abord, puis le lieu le plus proche de l'ennemi. Longueur, cases par lieu tenu et réserve inchangées
  (`maxCells` 12, `perLieu` 1, `keep` 2). `attackedSeconds` est retiré.
- **Test** : `bot-mur.test.ts` (tronçon devant le château, du côté du voisin ; rien juste après une perte ; rien face
  à un voisin qui n'est pas plus gros).
- **Partie de contrôle** (archipel 1, avec P1) : 34 chantiers au lieu de 77, 76 % achevés au lieu de 58 %, vie
  médiane d'un mur achevé 101 s ; 94 % des royaumes qui murent sont éliminés ensuite (la frontière d'un royaume qui
  perd ses terres emporte toujours ses murs). Survivant unique à 25,1 min.

## 31. Rassemblement des bots dans une ville ou un château (bots seulement, demande de Paul, 2026-12-14)

- **Avant** : la grande levée rassemblait sur le lieu libre du bot le plus proche du château visé, souvent un village
  (plafond 60) ; 84 % de la désertion venait de ces lieux de rassemblement (section 28).
- **Maintenant** : la ville ou le château libre le plus proche du château visé, s'il est au plus
  `botGather.cityExtra` (600) u plus loin que le lieu le plus proche ; sinon ce lieu (`gatherPlan`). Un château de
  rassemblement emmène son engin s'il en a un de prêt.
- **Test** : `lieux-bot.test.ts` (le rassemblement va à la ville, pas au village un peu plus proche).
- **Partie de contrôle** (archipel 1, avec P1 et P2) : rassemblements vers une ville 89, un château 24, un village 13 ;
  désertion 5 380 hommes (4 079 sans ce changement), dont villes 3 047, villages 1 424, châteaux 909. Sur cette
  graine, la désertion se déplace vers les villes sans baisser : le bot rassemble le besoin × 1,25, souvent au-delà de
  160. À confirmer sur la série.

## 32. P1, P2 et rassemblement dans une ville : la série (2026-12-14)

Archipel et fleuve, graines 1 à 8, 14 bots, Normal (`docs/mesures/sim/2026-12-14-60c84a5`), contre la référence
`86891a4` ; murs et désertion par `docs/mesures/murs.py`.

| | avant (86891a4) | après (60c84a5) |
|---|---|---|
| victoires | 15 / 16 | 16 / 16 |
| dans 25-35 min | 6 | 7 |
| durée médiane, archipel / fleuve | 35,2 / 25,3 min (une partie à 45) | 24,5 / 25,1 min |
| plus courte, plus longue | 15,4 / 45 min | 19,3 / 34,5 min |
| combats de plus de 5 min sur un même lieu | 15 parties sur 16 | 15 sur 16 |
| chantiers de murs par partie (archipel / fleuve) | 77 / 60 | 26 / 23 |
| hommes payés pour les murs | 2 175 / 1 820 | 690 / 643 |
| murs achevés | 58 % / 58 % | 76 % / 80 % |
| vie médiane d'un mur achevé | 129 / 127 s | 201 / 216 s |
| colonnes mortes devant un mur | 12,4 / 12,9 | 0,5 / 0,2 |
| hommes perdus devant les murs | 448 / 298 | 132 / 87 |
| colonnes arrêtées au pied d'un mur (en tout) | — | 9 |
| royaume qui mure éliminé ensuite | 90 % / 88 % | 97 % / 90 % |
| désertion par partie | 6 131 / 3 953 | 4 081 / 3 369 |
| dont villages / villes / châteaux (archipel) | 3 933 / 1 886 / 312 | 1 125 / 2 630 / 326 |

- **P1** fait ce qu'on attendait : presque plus de petites colonnes mortes contre un mur ; les brèches ouvertes le
  sont par des colonnes de 100 hommes en médiane (28 et 15 avant).
- **P2** : trois fois moins de murs, plus souvent achevés, qui vivent plus longtemps, pour un tiers des hommes. Mais
  le royaume qui mure tombe quand même (90 à 97 %) : le mur suit la frontière, et ses cases s'écroulent dès que ses
  terres changent de main, même sans brèche (98 à 99 % des chutes de murs). Le mur ne sauve pas un royaume que l'on
  prend par ailleurs.
- **Rassemblement dans une ville** : la désertion baisse d'un tiers sur l'archipel (6 131 → 4 081) et de 15 % sur le
  fleuve ; elle passe des villages aux villes (le bot rassemble le besoin × 1,25, souvent plus que le plafond d'une
  ville, 160).
- **Durée** : plus de partie au-delà de 35 min ni avant 19 min ; la médiane de l'archipel passe de 35 à 24,5 min,
  sous la cible (25-35). L'effet combiné ne se sépare pas sans trois séries de plus.

## 33. Télécharger le journal (point 7, demande de Paul, 2026-12-14 ; aucune règle ne change)

Le journal complet des parties de mesure (`npm run sim`, champs dans `docs/mesures/README.md`) passe de `server` à
`shared/src/journal.ts`, sans accès aux fichiers : `texts()` donne les trois textes, `server/src/journal.ts` les écrit
(mêmes fichiers qu'avant). Dans le navigateur, `LocalHost` tient le même journal : branché sur les ordres des bots
(`runner.onCommand`, avec leur raison) et sur ceux du joueur (raison « joueur »), mis à jour après chaque pas.

- Bouton « 📜 Télécharger le journal » sur l'écran de fin, et bouton 📜 dans la barre du haut pendant la partie (il
  n'y a pas de menu de pause dans une partie normale ; le journal est alors celui de la partie jusqu'ici).
- Fichier `journal-<carte>-graine<N>-<date>.json` : `partie` (graine, carte, joueurs, minute, finie, vainqueur,
  options changées), `royaumes_csv` (le CSV des royaumes toutes les 10 s), `evenements` et `decisions_bots` (les
  lignes des deux fichiers JSONL, en tableaux), `bots` (personnalité, difficulté, phrases de chaque bot) et `replay`
  (l'accéléré, cases en tableaux).
- Test : `journal-telechargeable.test.ts` (ordre du joueur noté « joueur » avec ses hommes, levées des bots avec leur
  raison, fichier lisible). Vérifié dans le navigateur : le bouton télécharge le fichier, aucune erreur.

## 34. Proposition 2 : la menace se mesure aux hommes (bots seulement, accord de Paul, 2026-12-14)

Constat (parties de Paul, série `bdc279a`) : le leader des bots était le royaume qui tient le plus de lieux ; dans les
cas nets (le plus fort a 1,3 fois les hommes du deuxième), il n'était le plus fort en hommes que 55 % du temps.

- **Leader en hommes** (`lieux.botThreat.byMen`) : chaque bot estime les hommes de chaque royaume d'après ce qu'il
  voit, sans rien de caché : garnisons vues ; sinon la dernière vue plus la production (une garnison vue au-dessus du
  plafond, un rassemblement, le reste) ; un lieu jamais vu, ce qu'il a pu recruter depuis le début, au plus son
  plafond ; et les colonnes vues depuis moins de `columnMemory` (60) s, oubliées tout de suite si elles disparaissent
  sous ses yeux (entrées dans un lieu ou mortes : sinon elles comptaient deux fois). Leader : le plus d'hommes estimés,
  au moins `botThreat.leaderAbove` (1,3) × la moyenne des royaumes en vie (les hommes sont moins inégaux que les lieux ;
  `lieux.leaderAbove`, 1,5, reste pour les lieux quand `byMen` est coupé).
- **Réaction à un rassemblement** : un château (hors trêve des châteaux) est menacé quand les hommes vus d'un royaume ni
  allié ni en paix à moins de `radius` (700) u, colonnes et garnisons, sont au moins `minMen` (200) et dépassent
  `ratio` (1,5) × sa garnison × sa défense. Au plus une fois toutes les `every` (30) s par château : renforts depuis
  ses lieux libres jusqu'à égaler ces hommes (raison « menace : … » dans le journal), ce royaume marqué comme menace
  `mark` (150) s (ses lieux visés comme ceux du leader : `leaderBias`), et la paix cherchée avec un autre voisin (comme
  quand le bot a une cible).
- Journal des bots : `menace` (royaume, quoi, secondes restantes) dans les décisions.
- Tests : `bot-menace.test.ts` (leader en hommes plutôt qu'en lieux ; renfort d'un château devant 600 hommes massés ;
  rien devant un petit groupe). Mesures : `docs/mesures/leader.py`.
- Premier essai sans `minMen` : 180 réactions par partie, dès qu'un château presque vide voyait une ville voisine ;
  partie de contrôle bloquée (45 min). Avec `minMen` 200 : environ 60 réactions par partie.

Série archipel et fleuve 1-16 (`docs/mesures/sim/2026-12-14-7ba5c91`, contre `2026-12-14-bdc279a` ; `leader.py`) :

| | avant (bdc279a) | après (7ba5c91) |
|---|---|---|
| victoires, archipel / fleuve | 16 / 16 | 13 / 16 (3 parties à 45 min) |
| dans 25-35 min (sur 32) | 12 | 13 |
| durée médiane, archipel / fleuve | 24,3 / 23,1 min | 26,6 / 29,9 min |
| leader désigné juste, cas nets (le plus fort a 1,3 × les hommes du deuxième) | 66 % / 54 % | 75 % / 84 % |
| levées contre le plus fort, par partie | 155 / 145 | 210 / 194 |
| prises sur le plus fort, par partie | 113 / 107 | 153 / 140 |
| châteaux perdus par le plus fort, par partie | 3,8 / 3,2 | 3,3 / 4,2 |
| réactions à une menace, par partie | — | 64 / 57 (5 500 hommes) |
| attaques de châteaux après 15 min, par partie | 8,7 | 14,3 |

Le leader est mieux désigné et plus attaqué ; les parties s'allongent (le petit se défend mieux), trois sur
l'archipel n'ont plus de vainqueur à 45 min.

## 35. Proposition 3 : une coalition qui agit (bots seulement, accord de Paul, 2026-12-14)

Constat (parties de Paul) : les bots prenaient le joueur en tête pour cible (94 fois dans la partie facile) mais ne
l'attaquaient presque jamais à ses châteaux (1 attaque sur 22, 2 grandes levées). Tant qu'un bot cible le leader
(`focusOn`, leader en hommes depuis la section 34), `lieux.botCoalition` :

- **grandes levées** : les châteaux du leader à portée passent avant tous les autres (raison « … coalition contre le
  leader » dans le journal) ;
- **attaques ordinaires** : le lieu du leader le moins cher (hommes à envoyer) est pris tant qu'il coûte au plus
  `costMult` (2) × la meilleure autre cible (raison « …, coalition : le leader d'abord ») ;
- **coordination, d'après ce que l'on voit seulement** : le bot garde la position précédente des colonnes vues (leur
  cap) ; la colonne d'un tiers d'au moins `minColumn` (100) hommes dont le cap mène sur un château du leader (cosinus
  ≥ `heading`, 0,95), qu'elle atteint en moins de `horizon` (180) s, entraîne une levée depuis tous ses lieux qui
  arrivent à `window` (60) s près en même temps qu'elle (part gardée `grandKeep`), assez pour prendre le château après
  elle (au moins `minShare`, 0,3, du besoin seul) ; une fois par château toutes les `every` (60) s (raison
  « coalition : la colonne de … »).
- Premier essai de la coordination avec les sources et la part gardée d'une attaque ordinaire (5 lieux, 30 %
  gardés) : jamais assez d'hommes (146 cas sur 151 dans la partie de contrôle) ; d'où tous les lieux au bon moment
  et la part gardée d'une grande levée.
- Tests : `bot-coalition.test.ts` (le lieu du leader plutôt qu'un neutre moins cher, à coût au plus double ; levée qui
  suit la marche d'un tiers sur un château du leader ; les deux échouent sans la coalition).

Série archipel et fleuve 1-16 (`docs/mesures/sim/2026-12-14-a0aa517`, contre `7ba5c91`, proposition 2 seule, et
`bdc279a`, avant les deux) :

| | avant (bdc279a) | proposition 2 (7ba5c91) | + proposition 3 (a0aa517) |
|---|---|---|---|
| victoires, archipel / fleuve | 16 / 16 | 13 / 16 | 14 / 16 |
| dans 25-35 min (sur 32) | 12 | 13 | **17** |
| durée médiane, archipel / fleuve | 24,3 / 23,1 min | 26,6 / 29,9 min | 31,4 / 29,9 min |
| levées contre les châteaux du plus fort, par partie | 7,1 / 6,7 | 8,4 / 9,7 | 13,1 / 12,2 |
| grandes levées contre le plus fort | 5,3 / 4,8 | 6,9 / 7,3 | 8,3 / 7,6 |
| levées de coalition (dont après la colonne d'un tiers) | — | — | 35 (4,6) / 32 (3,4) |
| châteaux perdus par le plus fort | 3,8 / 3,2 | 3,3 / 4,2 | 3,8 / 4,4 |
| attaques de châteaux après 15 min (dont contre le plus grand) | 8,7 (3,1) | 14,3 (4,5) | 14,6 (5,8) |
| leader désigné juste (cas nets) | 66 % / 54 % | 75 % / 84 % | 71 % / 84 % |

Le leader est bien plus visé à ses châteaux, sans les perdre beaucoup plus souvent : la coalition le freine plus
qu'elle ne l'abat. La coordination sur la marche d'un tiers reste rare (3 à 5 par partie) : il faut la voir, et que
des lieux arrivent au même moment. Deux parties de l'archipel n'ont pas de vainqueur à 45 min (blocage à deux : le
dernier château du petit, renforcé contre la menace, tient ; c'est la question « blocages à 2 » de `vision.md`).

## 36. Proposition 1 : un royaume tombé se partage (règle, accord de Paul, 2026-12-14)

Remplace « celui qui prend le dernier château reçoit tous ses lieux » (CLAUDE.md, « Fin », et l'exception à « jamais en
réduisant la récompense d'une conquête »). Phrase pour le joueur : « Un royaume tombé se partage entre ses voisins,
chacun prend ce qu'il tient déjà sous son influence. »

- Le château pris va à son preneur, comme avant (il devient une ville, `castleTaken`).
- Les autres lieux du perdant (`fallKingdom`, `lieux.fall.split`) : chaque ville ou château va au royaume dont une
  ville ou un château a l'influence la plus forte sur lui (le calcul des villages qui suivent leur seigneur,
  `influenceOn`, sans le royaume tombé ; le château qui vient d'être pris compte pour son preneur) ; puis chaque
  village, à qui le tient (villes partagées comprises). Sans influence, le lieu redevient neutre.
- Un lieu qui passe à un royaume garde sa garnison et ses aménagements ; un lieu redevenu neutre prend la garnison d'un
  neutre de sa sorte (village 10, ville 40), le reste se disperse. Les colonnes du perdant se dispersent, comme avant.
- Événement `kingdomFell` : `toBy`, `neutral`, `shares` (lieux par royaume) ; cause d'élimination « Dernier château
  pris par X : ses lieux se partagent (X 3, Y 1, 2 neutres) » ; annonce dans le jeu (« …, N lieux pour vous ») ;
  journal : `au_vainqueur`, `neutres`, `partage` dans l'élimination. Partie personnalisée : « Royaume tombé partagé »
  (décoché : l'ancienne règle).
- Tests : `lieux-regles.test.ts` (ancienne règle quand `split` est coupé ; partage : ville sous l'influence d'un
  tiers, village tenu par le château pris, village loin de tout redevenu neutre avec 10 hommes).

Mesures (archipel et fleuve 1-16, `docs/mesures/sim/2026-12-14-aff1f2e`, contre `a0aa517`, proposition 3) :

| | archipel avant | archipel après | fleuve avant | fleuve après |
|---|---|---|---|---|
| victoires | 14 / 16 | 16 / 16 | 16 / 16 | 16 / 16 |
| dans 25-35 min | 7 | 10 | 10 | 7 |
| durée médiane (min) | 31,4 | 27,7 | 29,9 | 27,7 |
| durée la plus longue (min) | 45 (2 parties) | 45,0 (fin à 45 min) | 37,8 | 39,5 |
| lieux des royaumes tombés : au preneur | 171 | 42 | 163 | 46 |
| aux autres royaumes | 0 | 26 | 0 | 26 |
| redevenus neutres | 0 | 115 | 0 | 102 |
| leader des bots juste (cas nets) | 71 % | 62 % | 84 % | 77 % |

En tout : 17 parties sur 32 dans 25-35 min (17), 32 victoires (30), plus aucune partie à la limite des 45 min ; plus
long combat sur un même lieu 6,8 min en médiane (7,2). Les deux blocages à deux royaumes de l'archipel disparaissent.
À noter : six lieux sur dix d'un royaume tombé redeviennent neutres (ses villages loin de toute ville ou château
voisin) ; le preneur n'en reçoit plus qu'un quart. Le leader désigné par les bots est un peu moins souvent le plus fort
en hommes : les écarts entre royaumes se creusent moins vite, les cas nets sont plus serrés.
