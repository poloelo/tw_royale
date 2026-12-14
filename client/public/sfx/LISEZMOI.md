# Pack SFX — jeu de châteaux

Les 35 sons ont été synthétisés de zéro, sans aucun sample externe : tu peux les utiliser, les modifier et les publier sans contrainte de licence.
Format : OGG Vorbis, 44,1 kHz, mono, normalisés à environ -1 dB.

## ui/
| Fichier | Usage suggéré |
|---|---|
| ui_click | clic bouton |
| ui_hover | survol (très discret) |
| ui_confirm | validation |
| ui_cancel | annuler / retour |
| ui_error | action impossible |
| ui_panel_open / ui_panel_close | ouverture/fermeture d'un panneau |
| ui_select_unit | sélection d'un lieu / d'une armée |
| ui_notification | notification générale |
| ui_coins | or reçu / envoyé |
| ui_scroll_open | message diplomatique / parchemin |

## jeu/
| Fichier | Usage suggéré |
|---|---|
| castle_placed | pose du château en début de partie |
| castle_captured | château pris (grosse cloche) |
| village_captured | village conquis |
| bell_alarm | un de tes lieux est attaqué |
| horn_war | déclaration de guerre / attaque lancée |
| troops_send | envoi d'une colonne |
| troops_arrive | arrivée d'une colonne |
| troops_recruited | production de troupes |
| troops_march_loop | boucle de marche (2 s) |
| battle_loop | boucle de mêlée (environ 4 s) |
| sword_clash_1..3 | chocs d'épées (à varier au hasard) |
| arrow / arrow_volley | flèche seule / volée |
| build_hammer | construction |
| building_destroyed | bâtiment détruit |
| alliance_formed / alliance_broken | alliance conclue / rompue |
| fanfare_victory / fanfare_defeat | fin de partie |

## Exemple avec @pixi/sound
```ts
import { sound } from '@pixi/sound';

sound.add('click', '/sfx/ui/ui_click.ogg');
sound.add('battle', { url: '/sfx/jeu/battle_loop.ogg', loop: true });
sound.add('clash1', '/sfx/jeu/sword_clash_1.ogg');

sound.play('click', { volume: 0.6 });
sound.play('battle', { volume: 0.3 });
// petite variation pour éviter la répétition
sound.play('clash1', { speed: 0.9 + Math.random() * 0.2 });
```
