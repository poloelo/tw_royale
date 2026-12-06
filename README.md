# Châteaux (.io)

Stratégie médiévale temps réel, jusqu'à 50 joueurs (humains + bots) sur une grande carte libre (sans cases).
Posez votre château où vous voulez, développez-vous, protégez-le : s'il tombe, vous devenez le **vassal**
du vainqueur (une seconde chute vous élimine). Victoire par **domination** : un royaume (seigneur + vassaux) rassemble
60 % des joueurs en vie (ou il ne reste qu'un royaume). Filet de sécurité : au score à 30 min (royaume le plus puissant).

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
| `?debug=0` | masque l'étiquette de personnalité au-dessus des bots |
| `?auto=seigneur` | un bot (personnalité au choix) joue à votre place — démonstration, captures |

La simulation tourne pour l'instant dans le navigateur (`LocalHost`) ; le serveur autoritaire arrive avec
le multijoueur réseau, sans changer le format des données du client.

### Règles en bref

- **Or** (seule ressource) : château, champs (après 45 s de pousse ; chaque champ coûte 25 % de plus), sites neutres
  conquis, pêcheries, tribut des vassaux, **commerce** (caravanes).
  **Entretien** par soldat ; caisse vide = plus de production de soldats. Survolez l'or pour le détail.
- **Territoire** (la zone colorée de chaque royaume, calculée par la simulation) : on ne **construit** que dans sa zone ;
  on y **voit tout** ; on y va plus vite (×1,15), et moins vite chez l'ennemi (×0,88). **Hors de sa zone (ou d'une zone
  alliée) et hors route, une armée s'use** : 0,3 % de ses soldats par seconde (sablier orange sur l'armée, ligne
  « En territoire allié / ennemi / neutre (usure) » dans l'infobulle). Les mercenaires ne s'usent pas.
- **Fertilité** : sols riches le long des rivières et dans certaines plaines, pauvres ailleurs (×0,3 à ×2). Calque
  affiché avec l'outil Champ ou la touche `F` ; l'aperçu donne le rendement avant de poser.
- **Charrettes** : un champ stocke son grain ; une charrette l'apporte au château ou village le plus proche, qui le paie
  en or à l'arrivée, puis revient à vide. Lentes hors route, ×3 sur route. Visibles : une armée ennemie (≥ 3) au contact
  **vole la cargaison** (sauf escorte : une armée alliée au moins aussi nombreuse à proximité). Un champ hors de sa zone
  ne produit plus.
- **Routes simples** : sélectionnez un de vos bâtiments → `T` → cliquez sur un autre de vos bâtiments (ou d'un allié).
  Peu chères, visibles de tous ; charrettes et armées y vont vite, sans usure. De marché à marché, c'est une route commerciale.
- **Ressources spéciales** (une pour trois joueurs, visibles dès le placement) : posez un **champ** dessus, dans votre
  zone. **Filon d'or** (près des montagnes) : gros revenu fixe, grosses charrettes à protéger. **Pêcherie** (rive d'un
  lac) : revenu continu, sans charrette, ne brûle pas. **Pâturage** (plaine fertile) : la garnison la plus proche lève
  50 % de soldats en plus.
- **Pillage** : une armée ennemie qui touche un champ le détruit et emporte son grain stocké.
- **Feu et champs** : un champ en feu enflamme en 1,5 s tous les champs à moins de 110, quel que soit le vent.
  L'infobulle donne le **risque d'incendie** du groupe ; l'entassement se paie.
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
- **Fin de partie** : dès 12 min, la production de soldats augmente (jusqu'à ×2 à 22 min), affiché en haut.
  La barre du haut montre le **plus grand royaume** et le seuil de domination (« 9 / 12 »). À 30 min, victoire au score.
- **Allégeance** : un seigneur libre peut proposer son allégeance à un autre (bouton ⚑ au survol de la liste des
  royaumes) ; s'il accepte (bandeau en haut à droite), le proposant et ses vassaux rejoignent son royaume.
  Les bots faibles menacés par un voisin bien plus fort le font d'eux-mêmes. Un seigneur est prévenu quand un vassal est attaqué.
- **Royaume dominant** : au-delà de 30 % de la puissance totale estimée (dès 4 min), un royaume devient dominant
  (annoncé, 👑 dans le classement et en haut) : plus personne ne peut lui prêter allégeance. Statut perdu sous 25 %.
- **Pactes** (bouton 🤝 dans le classement, bandeau pour accepter ; ✂ pour rompre) : entre seigneurs libres, 3 au plus
  par alliance. Pas d'attaque entre alliés, portes ouvertes, vision partagée, routes commerciales sans accord préalable.
  Rompre ses pactes vaut l'étiquette « Traître », visible de tous, pendant 5 min. Les bots Diplomate et Marchand en
  proposent à leurs voisins ; Seigneur, Tortue et Avide acceptent.
- **Commerce** (façon voies ferrées) : sélectionnez un de vos **marchés** → « Tracer une route » (`T`) → cliquez sur un
  autre marché : le vôtre, celui d'un allié (immédiat) ou d'un autre joueur (il doit accepter ; le proposant paie).
  Prix selon la longueur du trajet (aperçu : longueur, coût, or par caravane). Une caravane part toutes les 12 s,
  alternativement de chaque bout ; chaque arrivée paie l'or de la route **aux deux propriétaires**. Route proche : sûre,
  peu rentable ; route lointaine : très rentable mais exposée. Routes et caravanes sont visibles de tous, et **toute
  armée va plus vite sur une route**. Une armée ennemie (≥ 5) au contact d'une caravane la **pille** ; arrêtée sur la
  route (≥ 10), elle la **coupe** (plus aucun départ, route en rouge). Le Marchand trace beaucoup de routes lointaines,
  le Pillard tend des embuscades sur les routes ennemies.
- **Couleurs** : palette très contrastée attribuée à la fin du placement pour maximiser l'écart entre voisins, plus
  un motif léger par royaume dans sa zone (rayures, points, hachures…).
- **Chute en cascade** : quand le château d'un seigneur tombe, tout son royaume passe au vainqueur.
- **Levée du ban** : les bots rassemblent leurs forces près de la cible et attaquent en bloc ; leurs vassaux se joignent
  à l'assaut. Toute grosse armée qui part attaquer est **annoncée** à tous.
- **Tours de guet** : grande vision, et une **alerte** quand une troupe ennemie passe en vue. Tir lent (1 soldat toutes
  les 2,5 s), moins loin qu'elles ne voient, et jamais sur les groupes de moins de 15 soldats. Chaque tour coûte 60 % de plus,
  et deux de vos tours sont à 225 u au moins l'une de l'autre (cercles affichés pendant la pose).
- **Mercenaires** (dès 10 min, très chers, 7 min entre deux achats) : sélectionnez un château ou village ennemi et
  achetez une compagnie (taille selon le prix). Elle apparaît au bord de carte le plus proche de la cible et marche
  dessus ; la cible est prévenue avec le délai d'arrivée. Pas de garnison, départ au bout de 3 min.
- **Feu** (sans hasard) : **Incendier** (armée sélectionnée, sur forêt ou champ ; 200 or, puis 7 min d'attente) ; le feu avance à vitesse fixe dans le
  sens du **vent** (girouette en haut, changements annoncés à l'avance), dans les forêts, champs et bâtiments.
  Rivières, lacs, gués, murs et clairières l'arrêtent ; une armée au contact l'éteint ; **Coupe-feu** abat la forêt
  autour d'une armée. Il s'éteint après une surface ou une durée maximales, la forêt repousse lentement. L'incendiaire
  porte l'étiquette « Incendiaire » un moment ; le feu peut toucher alliés et incendiaire. La fumée se voit à travers le brouillard.
- **Lisibilité** (le macro visible, le micro caché) : le terrain de toute la carte est lisible (voile léger hors vision),
  les châteaux de tous les joueurs sont toujours visibles (couleur, niveau ; garnison inconnue hors vue), les autres
  bâtiments restent affichés une fois découverts. Hors vision, une armée proche du champ de vision (rayon élargi) est
  vue avec un effectif arrondi (~20, ~50, ~100…) ; les grandes armées en marche sont signalées à tous par une flèche.
  **Carte politique** : territoire de chaque royaume (château, villages, tours ; vassaux en nuance du seigneur), nom
  du royaume au centre, en grand pour les puissants ; minimap aux couleurs des royaumes. **Classement** des royaumes
  (puissance estimée = soldats + revenu + vassaux) en haut à gauche, panneau **Mon royaume** en bas à droite, fiche
  au survol d'un château ou d'une zone (seigneur, vassaux, alliés, puissance, niveau, Traître / Incendiaire),
  `Tab` maintenu : lignes de vassalité et d'alliance. Côté serveur, la vue envoyée ne contient que ce que le joueur a le
  droit de voir (effectifs arrondis pour les armées lointaines, pas de garnison des châteaux hors de vue).
- **Neutres** : deux petits camps autour de chaque château (action dès la première minute), camps de bandits (or
  immédiat), hameaux (or + petit revenu), mine d'or et ville libre au centre (riches, très défendues).
- **Bots** : huit personnalités — Seigneur (villages, grandes campagnes), Tortue (murs, tours, sort tard mais fort),
  Pillard (petits raids rapides, embuscades sur les routes et les charrettes), Rusher (attaque tôt le voisin), Avide (beaucoup de champs),
  Opportuniste (frappe les affaiblis), Diplomate (pactes), Marchand (pactes, nombreuses routes lointaines, escorte la plus longue). Tous
  cherchent les sols fertiles et les ressources spéciales, évitent d'entasser leurs champs et tracent des routes vers leurs champs éloignés. Ils jouent avec la même vue filtrée et les mêmes commandes qu'un humain.

### Commandes

| Action | Contrôle |
|---|---|
| Placer son château (20 premières secondes, carte entière visible) | clic gauche (re-cliquer pour le déplacer) |
| Déplacer la caméra / zoomer | glisser (clic gauche), `ZQSD`/`WASD`/flèches, molette, clic sur la minimap |
| Construire | `1`–`5` ou barre du bas, puis clic. Mur : clic début puis clic fin. Maj : enchaîner |
| Sélectionner | clic gauche sur une garnison (château, village), une armée ou un bâtiment |
| Envoyer des soldats | garnison sélectionnée → curseur / 25 / 50 / 100 % → **clic droit** sur la destination |
| Ordres d'armée | clic droit : déplacer, attaquer (bâtiment ennemi), fusionner (votre armée), rentrer (votre garnison) ; `X` diviser, `R` rappeler, `H` stop ; boutons Incendier / Coupe-feu |
| Mercenaires | sélectionner un château ou village ennemi → boutons « merc. » |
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
  endgame.ts (engins de siège, hausse de production en fin de partie, score)
  diplomacy.ts (allégeance, alerte des vassaux, domination)  pacts.ts (pactes, royaume dominant)  trade.ts (routes, caravanes)  mercs.ts (mercenaires)  fire.ts (feu, vent)
shared/src/bots/    strategic.ts (bot à personnalité, mémoire de ce qu'il a vu) · setup.ts · runner.ts
                    les bots ne reçoivent que leur vue filtrée et envoient des commandes normales
server/             serveur ws (à venir : simulation autoritaire, filtrage réseau, diffs) · sim.ts (partie sans affichage) · diag.ts / diagReport.ts (diagnostic)
client/src/         Vite + PixiJS : terrain en shader (parchemin, eau animée, arbres, relief), caméra, brouillard,
                    animation des armées (purement visuelle), minimap, interface
```

La grille interne (cellules de 20 unités) ne sert qu'au terrain et au pathfinding : elle n'est jamais
affichée, les positions et déplacements sont continus et les trajets sont lissés.
