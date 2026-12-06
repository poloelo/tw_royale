# Châteaux (.io)

Stratégie médiévale temps réel, jusqu'à 50 joueurs (humains + bots) sur une grande carte libre (sans cases).
Posez votre château où vous voulez, développez-vous, protégez-le : s'il tombe, vous devenez le **vassal**
du vainqueur (une seconde chute vous élimine). Victoire : il ne reste qu'un seul royaume (seigneur + vassaux, ou une alliance),
**ou** la Couronne (dès 15 min, tenir le centre 90 s), **ou** au score à 25 min (royaume le plus puissant).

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

La simulation tourne pour l'instant dans le navigateur (`LocalHost`) ; le serveur autoritaire arrive avec
le multijoueur réseau, sans changer le format des données du client.

### Règles en bref

- **Or** (seule ressource) : château, champs (après 45 s de pousse ; meilleurs près de l'eau, moins bons
  serrés les uns contre les autres ; chaque champ coûte 25 % de plus), sites neutres conquis, tribut des vassaux.
  **Entretien** par soldat ; caisse vide = plus de production de soldats. Survolez l'or pour le détail.
- **Pillage** : une armée ennemie qui touche un champ le détruit et vole une partie de son or récent.
- **Armées** : plus elles sont grosses, plus elles sont lentes et visibles de loin.
- **Prise de château** : le vainqueur absorbe une grosse part de l'or, les soldats, villages et bâtiments du
  vaincu ; le château devient son village. Le vaincu repart d'un petit camp comme vassal : il paie un tribut et
  ne peut pas attaquer son seigneur. Bouton **Se rebeller** pour se libérer (le seigneur est prévenu) : impossible
  les 3 premières minutes, et seulement si votre armée dépasse 60 % de celle du seigneur ; un rebelle repris est
  éliminé. Les vassaux d'un seigneur vaincu passent au nouveau seigneur ; chaque vassal allège l'entretien de son seigneur.
- **Siège** : après 15 s de siège, les engins entrent en action et l'assiégeant ignore peu à peu le bonus défensif.
- **Fin de partie** : dès 12 min, les défenses faiblissent et la production de soldats augmente (plein effet à 22 min).
  **Couronne** dès 15 min : le royaume qui domine le centre (cercle doré) pendant 90 s gagne — le compteur se fige
  si le centre est disputé et repart de zéro si un rival prend le dessus. À 25 min, victoire au score.
  La barre du haut affiche les joueurs en vie, les **royaumes restants** et l'état de la Couronne.
- **Neutres** : camps de bandits (or immédiat), hameaux (or + petit revenu), mine d'or et ville libre au centre (riches, très défendues).
- **Bots** : six personnalités — Seigneur (villages, vise le centre), Tortue (murs, tours, sort tard mais fort),
  Pillard (petits raids rapides), Rusher (attaque tôt le voisin), Avide (beaucoup de champs), Opportuniste
  (frappe les affaiblis). Ils jouent avec la même vue filtrée et les mêmes commandes qu'un humain.

### Commandes

| Action | Contrôle |
|---|---|
| Placer son château (20 premières secondes, carte entière visible) | clic gauche (re-cliquer pour le déplacer) |
| Déplacer la caméra / zoomer | glisser (clic gauche), `ZQSD`/`WASD`/flèches, molette, clic sur la minimap |
| Construire | `1`–`5` ou barre du bas, puis clic. Mur : clic début puis clic fin. Maj : enchaîner |
| Sélectionner | clic gauche sur une garnison (château, village), une armée ou un bâtiment |
| Envoyer des soldats | garnison sélectionnée → curseur / 25 / 50 / 100 % → **clic droit** sur la destination |
| Ordres d'armée | clic droit : déplacer, attaquer (bâtiment ennemi), fusionner (votre armée), rentrer (votre garnison) ; `X` diviser, `R` rappeler, `H` stop |
| Recentrer sur le château | `Espace` |
| Afficher toutes les étiquettes (sinon masquées selon le zoom et les chevauchements) | `Tab` maintenu |
| Vitesse de la partie locale | boutons ×1 / ×2 / ×4 |
| Annuler | `Échap` ou clic droit |

## Tests

```bash
npm test           # combat, pathfinding, collisions, murs, visibilité, déterminisme, économie (prix croissant,
                   # concurrence des champs, entretien, pillage), absorption, vassalité, rébellion, vitesse/taille, neutres
npm run typecheck
npm run sim -- bots=49 seed=1 minutes=60   # partie sans affichage entre bots, avec résumé
npm run sim -- bots=49 log=logs/partie.jsonl cmds=1 every=30   # + journal complet pour analyse
npm run diag -- seed=1 minutes=26 out=logs/diag/apres/1.json   # diagnostic chiffré d'une partie (JSON)
npm run diag:report -- logs/diag/avant logs/diag/apres         # rapport par tranche de 2 min, comparaison avant/après
```

Le diagnostic (`server/src/diag.ts`) suit chaque attaque de château (issue : réussie, battue au siège,
interceptée, détruite en route, rappelée…), les chutes, vassalisations, rébellions, éliminations, la taille
des armées, la défense effective des châteaux par niveau, les revenus, les temps de trajet, la Couronne et,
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
vitesses par terrain, coûts/PV/vision/zone constructible des bâtiments, production, bonus défensifs,
combat, tours, murs, sites neutres, conquête/vassalité, vitesse selon l'effectif, bots (temps de réaction,
qualité des décisions, profil de chaque personnalité). Les noms et descriptions sont dans `shared/src/defs.ts`.

## Architecture

```
shared/src/world/   terrain.ts (génération par bruit, rivières, gués) · nav.ts (A* + lissage)
shared/src/sim/     logique pure et déterministe, sans réseau ni rendu
  state.ts  build.ts (règles de construction)  buildings.ts  armies.ts  combat.ts  siege.ts
  economy.ts  visibility.ts (brouillard, index spatial)  view.ts (vue filtrée par joueur)
  commands.ts  lifecycle.ts (placement, élimination, victoire)  match.ts
  endgame.ts (engins de siège, pression de fin de partie, Couronne, score)
shared/src/bots/    strategic.ts (bot à personnalité, mémoire de ce qu'il a vu) · setup.ts · runner.ts
                    les bots ne reçoivent que leur vue filtrée et envoient des commandes normales
server/             serveur ws (à venir : simulation autoritaire, filtrage réseau, diffs) · sim.ts (partie sans affichage) · diag.ts / diagReport.ts (diagnostic)
client/src/         Vite + PixiJS : terrain en shader (parchemin, eau animée, arbres, relief), caméra, brouillard,
                    animation des armées (purement visuelle), minimap, interface
```

La grille interne (cellules de 20 unités) ne sert qu'au terrain et au pathfinding : elle n'est jamais
affichée, les positions et déplacements sont continus et les trajets sont lissés.
