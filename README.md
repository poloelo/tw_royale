# Châteaux (.io)

Stratégie médiévale temps réel, jusqu'à 50 joueurs (humains + bots) sur une grande carte libre (sans cases).
Posez votre château où vous voulez, développez-vous, protégez-le : s'il tombe, vous êtes éliminé.

## Lancer le jeu

```bash
npm install
npm run dev        # serveur (ws://localhost:8787) + client (http://localhost:5173)
```

Ouvrir http://localhost:5173. `?seed=123` dans l'URL rejoue la même carte et la même partie.

**Phase 1 (actuelle)** : partie solo contre un bot passif ; la simulation tourne dans le navigateur
(`LocalHost`). Le serveur autoritaire arrive en phase 2, sans changer le format des données du client.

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
| Annuler | `Échap` ou clic droit |

## Tests

```bash
npm test           # combat, pathfinding (lissage, contournement, gués), collisions, murs, visibilité, déterminisme
npm run typecheck
```

## Modifier l'équilibrage

Tous les chiffres sont dans **`shared/src/config.ts`** : taille du monde, génération du terrain,
vitesses par terrain, coûts/PV/vision/zone constructible des bâtiments, production, bonus défensifs,
combat, tours, murs, bots. Les noms et descriptions sont dans `shared/src/defs.ts`.

## Architecture

```
shared/src/world/   terrain.ts (génération par bruit, rivières, gués) · nav.ts (A* + lissage)
shared/src/sim/     logique pure et déterministe, sans réseau ni rendu
  state.ts  build.ts (règles de construction)  buildings.ts  armies.ts  combat.ts  siege.ts
  economy.ts  visibility.ts (brouillard, index spatial)  view.ts (vue filtrée par joueur)
  commands.ts  lifecycle.ts (placement, élimination, victoire)  match.ts
shared/src/bots/    les bots ne reçoivent que leur vue filtrée et envoient des commandes normales
server/             serveur ws (phase 2 : simulation autoritaire, filtrage réseau, diffs)
client/src/         Vite + PixiJS : terrain, caméra, brouillard, minimap, interface
```

La grille interne (cellules de 20 unités) ne sert qu'au terrain et au pathfinding : elle n'est jamais
affichée, les positions et déplacements sont continus et les trajets sont lissés.
