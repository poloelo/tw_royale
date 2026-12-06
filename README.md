# TD Royale

Tower defense battle royale (jusqu'à 50 joueurs/bots) façon Tetris 99. Prototype en TypeScript.

## Lancer le jeu

```bash
npm install
npm run dev        # serveur (ws://localhost:8787) + client (http://localhost:5173)
```

Ouvrir http://localhost:5173. `?seed=123` dans l'URL rejoue une partie avec la même graine.

**Phase 1 (actuelle) :** plateau solo, la simulation tourne dans le navigateur (`LocalHost`).
Le serveur autoritaire arrive en phase 2 ; le client ne changera pas de format de données.

### Commandes

| Action | Contrôle |
|---|---|
| Choisir une tourelle | `1`–`6` ou boutons du bas, puis clic sur une case libre (Maj+clic : en poser plusieurs) |
| Surcharge (cadence ×2 pendant 3 s, puis inactive 5 s) | clic gauche sur une tourelle |
| Améliorer / vendre / priorité de tir | clic droit sur une tourelle, puis `U` / `V` ou le panneau |
| Pouvoirs Bombe / Gel / Mur | touches `A` `Z` `E` (AZERTY ; = `Q` `W` `E` en QWERTY), puis clic |
| Annuler | `Échap` ou clic droit |
| Accélérer (solo uniquement) | boutons ×1 ×2 ×4 en haut à droite |

## Tests

```bash
npm test           # vitest : déplacement, dégâts, ciblage, commandes, déterminisme
npm run typecheck
```

## Modifier l'équilibrage

Tous les chiffres sont dans **`shared/src/config.ts`** : coûts et stats des 3 niveaux de chaque tourelle,
PV/vitesse/or/jauge des monstres, composition et croissance des vagues, fièvre, pouvoirs, surcharge.
Les noms, couleurs et règles qualitatives (qui touche l'air, etc.) sont dans `shared/src/defs.ts`.

## Architecture

```
shared/src/      config, définitions, carte, RNG, messages
shared/src/sim/  simulation pure et déterministe (sans réseau ni rendu)
  board.ts       état d'un plateau          step.ts     un tick de plateau
  combat.ts      dégâts, boucliers, cibles  commands.ts commandes joueur
  waves.ts       vagues de base             match.ts    une partie (horloge, vagues)
  view.ts        état → vue envoyée au client
server/          serveur ws (phase 2 : simulation autoritaire 20 ticks/s, bots)
client/src/      Vite + PixiJS
  net/           LocalHost (solo) — NetHost en phase 2, même interface
  render/        plateau, formes, effets, interpolation entre états
  ui/            HUD, panneau de tourelle, saisie, écran de fin
```
