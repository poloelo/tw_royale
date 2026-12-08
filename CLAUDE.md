# CLAUDE.md — mémoire permanente du projet « Châteaux (.io) »

Ce fichier est la référence pour toute décision. Lis-le au début de chaque session. Les règles détaillées du jeu tel qu'il est sont dans `docs/etat-des-lieux.md` ; les valeurs, dans `shared/src/config.ts`.

## Le jeu

Stratégie médiévale .io en temps réel dans le navigateur. Monorepo TypeScript : `shared/` (logique, simulation déterministe, bots), `client/` (Vite + PixiJS), `server/` (WebSocket, scripts de mesure). Pour l'instant, la partie tourne en local contre des bots ; le multijoueur réseau n'est pas branché.

**Phrase de référence** : « Pose ton château, mets tes champs sur les bonnes terres, relie-les par des routes, envoie tes armées, allie-toi ou soumets les autres. »

## La vision (critère de toute décision)

- **Parties de 20 à 30 min**, 14 à 20 joueurs (bots compris).
- **Monde libre et organique** : aucune case visible, déplacements libres, royaumes qui se forment d'eux-mêmes, **une carte qui change sous les yeux**. C'est le plaisir principal, y compris en spectateur.
- **Accessible mais profond** : la profondeur vient de l'interaction de quelques règles, pas de leur nombre. **Test pour toute nouvelle mécanique : un débutant peut-il l'ignorer sans être puni, et un expert peut-il s'en servir pour gagner ?**
- **La position compte autant que le nombre** : où sont les soldats, champs, routes et châteaux doit décider des parties.
- **Économie contre armée** : accumuler les soldats ou miser sur l'or et le commerce sont deux grandes stratégies qui s'affrontent.
- **Diplomatie et commerce créent de vrais liens** (pactes, routes commerciales qui mûrissent) ; la trahison a un coût.
- **Ambiance d'intrigue façon CK3 sans en être un** : pas de personnages, pas de menus, tout se joue et se voit sur la carte.
- **Pas d'idées trop communes** (merveilles, mercenaires classiques, titres…).
- Direction artistique envisagée plus tard : carte façon manuscrit / parchemin.

## Décisions prises (ne pas revenir dessus sans accord explicite)

- **Supprimés** : vassalité, murs, mercenaires, feu, pâturage, Couronne (tenir un lieu pour gagner), usure hors territoire, bonus cachés pour aider les bots. **Pas de condition de victoire liée à un lieu.**
- **Pas de règles cachées** : tout effet doit être visible ou explicable en une phrase au joueur.
- **La boule de neige se freine par le coût des armées** (entretien élevé en campagne, consolidation des zones conquises), jamais en réduisant la récompense d'une conquête.
- **Prise de château proportionnelle** : on gagne sa zone et une part du trésor selon son poids dans le royaume ; éliminé seulement à la chute du dernier château.
- **Peu d'armées** : environ une par château (4 au plus).
- **Réserve unique de soldats** par royaume, hors carte ; pas de garnison chez les joueurs.
- **Château assiégé = bloqué** : tant qu'une armée ennemie l'assiège, aucune armée n'en sort (renforts compris) ; on le défend avec les armées dehors ou depuis un autre château. Une armée qui y rentre doit d'abord battre l'assiégeant (`siege.blocksSending`).
- **Routes émergentes** : personne ne les construit, elles naissent du passage.
- **Bots** : cohérents (voisins d'abord), avec des limites humaines (réaction, attention, rythme) et trois niveaux de difficulté. Ils voient la même vue filtrée qu'un humain et envoient les mêmes commandes.
- **Envisagé pour plus tard, pas tout d'un coup** : édits personnels (1 bonus parmi 3), prêts avec gage, remodeler la carte (canaux, ponts).

## Méthode de travail

- **Réfléchir avant de coder** : au début d'une étape, dire ce qu'on va faire et ce qui existe déjà.
- **Un seul changement à la fois**, un commit par étape, **arrêt à la fin de chaque étape** pour test par Paul.
- **Tous les réglages dans `config.ts`.** Pas de nombre magique dans le code.
- **Vérification légère** : tests unitaires, tests de scénario (petite situation construite à la main), captures d'écran, et au maximum une partie de contrôle. Pas de longues séries de parties.
- `npm test` et `npm run typecheck` verts à chaque commit.
- **Ne jamais écraser un fichier existant** (tests compris) sans l'avoir lu ; vérifier `git diff --stat` avant de commiter.
- Si une demande contredit ce fichier, s'arrêter et le signaler au lieu de trancher.
- Ne pas modifier d'autres valeurs d'équilibrage que celles demandées : proposer, Paul décide.
- Garder ce fichier à jour quand une décision est prise (section « Journal des décisions »).

## Mesure

- `npm run sim -- bots=14 seed=1 map=archipel` : partie sans rendu, relevé de contrôle complet. **Toujours préciser `map=`** pour que les chiffres restent comparables.
- Partie de contrôle de référence : graine 1, 14 bots, archipel 4500 u, Normal.

## À faire avant le multijoueur

- `CONFIG.world.size` et les réglages modifiés en place (`scaleWorld`, `withMapSettings`) doivent devenir propres à chaque partie : aujourd'hui, deux parties de tailles ou de cartes différentes dans le même processus se marcheraient dessus.

## Journal des décisions

- 2026-12-08 : `createGame` (shared) monte la partie à l'identique pour le client et les scripts de mesure.
- 2026-12-08 : domination par le nombre supprimée (elle ne pouvait jouer qu'à 5 survivants ou moins). Victoire : dernier camp debout, domination par la puissance (50 % dès 12 min), score à 22 min. Feu, PV des bâtiments et murs retirés du code. La limite de villages vaut aussi pour les villages devenus neutres.
- 2026-12-08 : bots — après un échec (cible toujours pas à eux), ils reviennent avec un besoin ×2 puis ×3 et abandonnent après 3 essais en 5 min, pour toutes les cibles (villes libres, villages, châteaux ; `bots.retry*`).
- 2026-12-08 : lot 1 étape 5 — un château assiégé (au moins une armée ennemie en siège dessus, siège qui avance) ne fait plus sortir d'armée, renforts compris ; une armée qui y rentre combat d'abord l'assiégeant. La réserve se remplit, le tir continue, un chantier ne change pas. Les bots lèvent depuis un château libre. Partie de contrôle (graine 1, 14 bots, archipel) : 7 châteaux tombés au lieu de 3, 5 éliminations au lieu de 3, la première à 9,4 min.
- 2026-12-08 : zones, étape 0 — mesures de référence dans `docs/mesures/reference-zones.txt` (archipel et fleuve, graine 1, 14 bots) ; le relevé de `npm run sim` donne aussi le temps de `computeTerritory`, les bâtiments séparés de leur château par l'eau, les cases d'eau possédées, les prises et les surfaces par royaume (`server/src/zones.ts`).
- 2026-12-08 : zones, étape 1 — une seule définition de zone. Chaque village, tour ou chantier est rattaché au château achevé de son maître le plus influent chez lui (pas le plus proche ; à égalité, le plus petit id). Sous-zone d'un château : les cases gagnées par lui ou par un bâtiment rattaché ; champs et marchés suivent la sous-zone de leur case. Château pris : sa sous-zone part avec lui (chantiers détruits, autres châteaux exclus) ; village pris : les bâtiments du perdant posés sur ses cases. `castleZone` et le test du disque supprimés. Carte : sous-frontières en pointillé entre les châteaux d'un même royaume (cachées de très loin) ; au survol d'un château ou d'un village, ce qui partirait avec lui. Le territoire n'est recalculé qu'après un changement (`territory.refresh` supprimé) et la carte politique n'est repeinte qu'au changement de version. Mesures dans `docs/mesures/zones-etape1.txt` (archipel : 9 chutes de châteaux au lieu de 7, 280 recalculs du territoire au lieu de 1515).
- 2026-12-08 : zones, étape 1 (suite, décision de Paul) — un bâtiment posé sur une case qui n'est pas à son maître (zone d'un autre royaume ou de personne) est rattaché, comme un village, au château le plus influent chez lui, et part avec lui. Les rattachements sont calculés une fois par version du territoire (`homeCastles`) et donnés dans la vue (`BuildingView.home`) : le survol d'un château entoure aussi ces orphelins. Ils sont rares (archipel 0,8 % des bâtiments, fleuve 3,7 %).
- 2026-12-08 : zones, étape 2 — l'influence suit le terrain. Depuis chaque bâtiment, propagation bornée (Dijkstra) sur la grille de 50 u : un pas coûte la distance × le coût du terrain (`territory.terrainCost` : plaine 1, forêt 1, montagne 1,5 ; sommet, rivière, lac et mer bloquants ; gué 1) ; influence 1 − coût / rayon ; on garde le maximum, pas de somme. Les passages de chaque case vers ses 8 voisines sont précalculés une fois par carte sur la grille de 20 u (`passages.ts`) ; une diagonale n'est ouverte que si l'un des chemins en équerre l'est. Une case dont le centre est sur l'eau n'est à personne ; si elle contient un gué, elle s'ancre sur lui et peut être tenue (« case de gué », à confirmer par Paul). Le rattachement au château le plus influent suit le même calcul, prolongé au-delà du rayon (carte de coûts complète gardée par château) ; sans chemin par la terre, on prend le château le plus influent à vol d'oiseau. Aperçu de construction : les cases que le bâtiment gagnerait (même fonction, `politics.previewEvery`). Bots : rien à corriger. Mesures dans `docs/mesures/zones-etape2.txt` : 0 case d'eau possédée, 0 bâtiment séparé de son château par l'eau, `computeTerritory` 0,24 ms (archipel) et 0,37 ms (fleuve) par recalcul ; sur le fleuve, la partie va au score (22 min) au lieu d'une domination à 12-15 min.
- 2026-12-08 : zones, étape 3 — le gué comme effet de position. Une armée qui entre en bataille sur une case de gué (passages de liaison compris) a sa force × `battle.fordMult` (0,75). C'est le même mécanisme que la montagne (`positionMods` / `positionMult` dans `combat.ts`, notés à l'entrée de chaque armée) : les effets se multiplient sous le plafond ×1,6, et deux armées sur un gué s'annulent. Affichage : une étiquette par effet à côté du compteur de chaque camp (« ⛰ ×1,3 », « ≈ ×0,75 » ; pour une garnison, la valeur sous le plafond). On la retrouve au survol d'une armée engagée et dans l'estimation d'attaque, avec les effets de l'attaquant au point de contact sur le trajet prévu. Bots inchangés : ils ne comptent la montagne que pour la garnison des villes libres, qui ne sont jamais sur un gué, et ignorent le terrain entre armées (signalé à Paul). Mesures dans `docs/mesures/zones-etape3.txt` : 1 à 3 % des batailles sur un gué, aucune issue renversée, durée inchangée (score à 22 min).
- 2026-12-08 : zones, étape 4 — lisibilité (rendu seulement, plus la palette dans `shared` ; aucune règle ne change, partie de contrôle identique). Palette : rose 0xff6f91 et bleu canard 0x0b6e6e remplacent le gris très sombre 0x2a2a2a et la lavande 0xdcbeff ; toutes les teintes sont à au moins 0,12 d'écart OKLab entre elles, de l'encre 0x3b2d20 et du parchemin 0xece0c6 (test `couleurs-palette`) ; l'humain garde le bleu. Une couleur réutilisée impose un motif, quelle que soit la distance : deux royaumes de même couleur n'ont jamais le même motif (le premier peut rester uni). Garnison d'une ville libre dans un écusson (bord droit, pointe en bas, sans hampe ni queue d'aronde). Gués dessinés par le shader exactement sur les cases de gué de la règle (eau claire peu profonde, petites pierres, trait d'encre), en mer comme sur les rivières ; les pierres posées par-dessus (`fordsG`) sont supprimées. Routes en terre battue 0xa87a48 (écart avec le sable des rives 0,12 à 0,23 selon l'usure, contre 0,04). Noms de royaume toujours dans la carte, et dans leur zone si possible : au plus près de son centre, jusqu'à 70 % de leur taille (`politics.nameFit`), avec des places de repli si une étiquette occupe la première. Mesures dans `docs/mesures/zones-etape4.txt`.
