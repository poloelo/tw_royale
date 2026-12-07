# Châteaux (.io)

Stratégie médiévale temps réel, jusqu'à 50 joueurs (humains + bots) sur une grande carte libre (sans cases).
La boucle : **prends des villages, ta réserve grandit ; plus ta réserve est grande, plus tu peux attaquer de
châteaux ; détruis tous les châteaux d'un royaume pour l'éliminer.** Victoire par **domination** : un royaume
(seigneur + vassaux volontaires) rassemble 60 % des joueurs en vie (`domination.share` ; `lateShare` en fin de partie),
ou il ne reste qu'un royaume. Filet de sécurité : au score à 30 min (royaume le plus puissant).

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

### Les 10 règles

Principe : une règle n'existe que si on la comprend en la voyant à l'écran. Tous les chiffres sont dans
`shared/src/config.ts` (sections `reserve`, `villages`, `castles`, `pacification`, `siege`, `castleDefense`,
`roads`, `water`).

1. **Réserve unique.** Chaque royaume a une seule réserve de soldats, hors carte, affichée en grand en haut
   (« Réserve 42 / 251 · +1,6/s »). Chaque château en produit une petite base, même sans village (0,6 / 0,85 / 1,1
   soldat/s selon son niveau, plafond 100 / 140 / 180). Pas de garnison : les lieux des joueurs ne gardent personne.
2. **Villages.** Chaque village ajoute de la production (+0,4/s) et relève le plafond (+60), avec des rendements
   décroissants (chaque village vaut 85 % du précédent : `villages.decay`). Les villages n'ont pas de garnison et se
   défendent mal. Au-dessus du plafond, le surplus est gardé mais la production s'arrête (« plafond atteint »). Pas
   d'entretien.
3. **Envoyer une armée.** Clic sur un de vos châteaux, puis **clic droit** sur la cible : une armée de **X % de la
   réserve** part. X est un seul réglage global : curseur « Envoi » en haut, touches `1`–`9` (10–90 %), `0` (100 %),
   ou `Maj` + molette. Les armées partent seulement des châteaux, sans minimum. Les hommes sortent en file du château
   (effet visuel seulement). 6 armées en campagne au plus (« Armées : n/6 », mercenaires affichés à part).
4. **Châteaux supplémentaires.** On peut bâtir d'autres châteaux (`K` ou barre du bas), dans sa zone et à 500 u au
   moins de ses autres châteaux. Prix 450 or, puis ×1,8 à chaque château (`castles.growth`) ; le prix du prochain
   est affiché sur le bouton et dans « Mon royaume ».
5. **Pacification.** Un village (ou un site) pris ne produit rien pendant 75 s : anneau bleu qui se remplit et
   « ⏳ 52 s » au-dessus.
6. **Siège et pillage.** Prendre un lieu demande de rester dessus : village 20 s, château 60 s, autres 15 s. Une
   barre circulaire et un pourcentage sont visibles des deux camps. Le siège repart de zéro si l'armée est attaquée,
   repart ou meurt. Un camp ou site neutre garde sa garnison, à battre d'abord. Les **champs** ne sont jamais détruits :
   une armée ennemie posée dessus les **pille** (grain volé, plus de production, croix rouge) tant qu'elle y reste.
   Alertes cliquables qui centrent la caméra : « Ton village est assiégé », « Tes champs sont pillés ».
7. **Défense du château.** Un château tire seul sur les armées ennemies à portée (230 u) : 2 / 2,5 / 3 hommes par
   seconde selon le niveau. Portée affichée au survol ou à la sélection, tirs visibles. Il faut donc envoyer assez
   d'hommes pour tenir 60 s sous le feu, plus ce que le défenseur enverra.
8. **Routes émergentes.** Personne ne construit de route : le passage des convois, armées et caravanes trace des
   chemins (ocre) là où on passe souvent. Une route sert à tout le monde, ennemis compris (×1,4). Les caravanes entre
   royaumes tracent des routes entre royaumes. Une route délaissée pâlit puis disparaît.
9. **Eau.** Les armées ne traversent pas l'eau. La génération de la carte place des **gués** (pierres de passage) aux
   passages étroits pour relier toutes les terres ; armées, convois et bots passent par là. Aucun château ne démarre
   sur une île sans gué.
10. **Élimination.** Un château pris est **détruit**. Un joueur qui perd tous ses châteaux est éliminé ; ses villages
    et ses champs deviennent neutres (à reprendre), son vainqueur reçoit une part de son or.

### Le reste, en bref

- **Or** : château, champs (après 45 s de pousse ; chaque champ coûte 25 % de plus), sites neutres, pêcheries,
  tribut des vassaux, commerce. Survolez l'or pour le détail.
- **Trêve** : pendant les 2 premières minutes, les châteaux sont inattaquables ; camps et sites neutres non.
- **Fusion** : deux de vos armées qui vont au même endroit fusionnent (petit éclat blanc). Une armée qui rentre
  dans votre château retourne dans la réserve.
- **Convois de grain** : les champs stockent leur grain ; un convoi (petite caisse de bois, blé doré) l'emporte au
  château ou village le plus proche, payé en or à l'arrivée. Une armée ennemie, même petite, au contact le vole.
- **Commerce** : automatique entre chaque marché et ses 2 marchés voisins les plus proches (1600 u au plus), quel
  que soit leur maître. Une **caravane** (grand chariot bâché blanc, losange doré) part toutes les 12 s ; chaque
  arrivée paie les deux bouts. Une armée ennemie au contact la pille.
- **Territoire** : on ne construit que dans sa zone et on y voit tout. **Fertilité** : touche `F`.
- **Ressources spéciales** : filon d'or, pêcherie, pâturage (+20 % de production de la réserve) — un champ posé dessus.
- **Batailles** (environ 5 s) : des armées ennemies au contact s'accrochent ; résultat = soustraction. Un ordre de
  marche à une armée engagée est une retraite (−15 %).
- **Vassalité volontaire** : un seigneur libre peut proposer son allégeance à un autre (⚑ dans la liste des
  royaumes) ; le vassal paie un tribut, ne peut pas attaquer son seigneur, et peut se rebeller (bouton en haut) après
  3 min si sa réserve et ses armées dépassent 60 % de celles du seigneur. **Pactes** (🤝) : pas d'attaque entre
  alliés, murs franchissables, vision partagée ; rompre vaut l'étiquette « Traître » 5 min.
- **Tours de guet** : grande vision, alerte quand une troupe ennemie passe, tir lent sur les gros groupes.
  **Murs** : bloquent les ennemis. **Mercenaires** (dès 10 min) : barre du haut, puis clic sur une cible ennemie.
- **Neutres** : **camps** (prime en or, puis détruits ; deux petits autour de chaque château) et **sites** (revenu
  continu ; deux sites riches au centre).
- **Lisibilité** : châteaux toujours visibles ; hors vision, effectifs arrondis (~20, ~50…) ; grandes marches
  signalées à tous ; classement des royaumes en haut à gauche, « Mon royaume » en bas à droite (réserve, armées n/6,
  châteaux et prix du prochain) ; `Tab` : lignes de vassalité et d'alliance.
- **Bots** : huit personnalités (Seigneur, Tortue, Pillard, Rusher, Avide, Opportuniste, Diplomate, Marchand). Ils
  envoient des armées depuis leurs châteaux selon leur réserve, prennent des villages, bâtissent un deuxième château
  quand ils en ont les moyens et défendent sur alerte de siège, avec la même vue filtrée et les mêmes commandes
  qu'un humain.

### Commandes

| Action | Contrôle |
|---|---|
| Placer son château (20 premières secondes, carte entière visible) | clic gauche (re-cliquer pour le déplacer) |
| Déplacer la caméra / zoomer | glisser (clic gauche), `ZQSD`/`WASD`/flèches, molette, clic sur la minimap |
| Construire | barre du bas ou `C` champ, `M` marché, `T` tour, `B` mur, `V` village, `K` château ; puis clic. Mur : clic début puis clic fin. Maj : enchaîner |
| Sélectionner | clic gauche sur un château, une armée ou un bâtiment |
| Envoyer une armée | clic sur un de vos châteaux → **clic droit** sur la destination (X % de la réserve) |
| Régler X % | curseur « Envoi » en haut, `1`–`9` = 10–90 %, `0` = 100 %, `Maj` + molette |
| Ordres d'armée | clic droit : déplacer, assiéger (lieu ennemi), piller (champ ennemi), rentrer (votre château) ; `X` diviser, `R` rappeler, `H` stop |
| Alerte (siège, pillage) | clic sur le message : la caméra va sur le lieu |
| Mercenaires | barre du haut « ⚔ Mercenaires » → une taille, puis clic sur un château ou village ennemi |
| Allégeance / pacte | survol d'un seigneur dans la liste des royaumes → ⚑ / 🤝 (✂ rompre) ; accepter : bandeau en haut à droite |
| Calque de fertilité | `F` (aussi affiché avec l'outil Champ) |
| Recentrer sur le château | `Espace` |
| Afficher toutes les étiquettes et les lignes diplomatiques (vassalité, alliances) | `Tab` maintenu |
| Vitesse de la partie locale | boutons ×1 / ×2 / ×4 |
| Annuler | `Échap` ou clic droit |

## Tests

```bash
npm test           # combat, pathfinding, collisions, murs, visibilité, déterminisme, économie, vassalité,
                   # et shared/test/rules.test.ts : un scénario par règle de l'étape 2 bis
npm run typecheck
npm run sim -- bots=49 seed=1 minutes=60   # partie sans affichage entre bots, avec résumé
npm run sim -- bots=49 log=logs/partie.jsonl cmds=1 every=30   # + journal complet pour analyse
npm run diag -- seed=1 out=logs/diag/v3/1.json   # diagnostic chiffré d'une partie (JSON)
npm run diag:report -- logs/diag/apres logs/diag/v3            # rapport par tranche de 2 min, comparaison avant/après
npx tsx server/src/bench.ts seed=1 bots=49 minutes=25           # banc : temps par tick, armées, villages, routes, éliminations
```

Le diagnostic (`server/src/diag.ts`) suit chaque attaque de château (issue : réussie, battue au siège,
interceptée, détruite en route, rappelée…), les chutes, vassalisations, rébellions, éliminations, la taille
des armées, la défense effective des châteaux par niveau, les revenus, les temps de trajet, les royaumes restants, allégeances, cascades, mercenaires, incendies, le type de victoire et,
pour chaque personnalité de bot, les raisons qui bloquent ses attaques. Pour 20 parties en parallèle :
`for s in $(seq 1 20); do npm run diag -- seed=$s out=logs/diag/x/$s.json & done`.

Le journal (`log=…`, dossier `logs/` ignoré par git) est au format JSON Lines, une ligne par entrée, champs
communs `t` (tick), `min` (minute de jeu), `type` :
`start` (graine, joueurs et personnalités, config complète) · `castle` (emplacement de chaque château) ·
`snap` (toutes les `every` secondes, par joueur : or, revenu détaillé, réserve, armées, bâtiments,
niveau du château, seigneur, soldats produits/tués, châteaux pris) · `event` (combats, prises, pillages, neutres,
rébellions, éliminations…) · `cmd` et `refused` (avec `cmds=1` : chaque ordre des bots et ceux refusés) · `end` (bilan).

## Modifier l'équilibrage

Tous les chiffres sont dans **`shared/src/config.ts`** : taille du monde, génération du terrain,
vitesses par terrain, coûts/PV/vision des bâtiments, territoire (`territory`), fertilité, charrettes, réserve, villages, châteaux, pacification, siège, défense du château, routes, eau, ressources, batailles, bonus défensifs,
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
