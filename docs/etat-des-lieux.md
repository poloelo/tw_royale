# État des lieux du projet « Châteaux (.io) » — 8 décembre 2026

> **Archive.** Ce document décrit l'ancien jeu (or, champs, domination, score), avant la refonte « Lieux ». Le jeu actuel est décrit dans [`vision.md`](vision.md) et [`regles.md`](regles.md).

Ce document décrit le jeu tel qu'il est dans le dépôt au commit `a162349` (branche `claude/compassionate-clarke-5vug0i`).
Il s'adresse à quelqu'un qui n'a pas accès au code. Aucune ligne de code n'a été modifiée pour l'écrire.

**Comment lire les affirmations**

| Marque | Signification |
|---|---|
| *(code)* | Lu dans le code ou dans `config.ts`. C'est la règle telle qu'elle s'applique. |
| **[M]** | Mesuré : chiffre sorti d'un script ou d'un test lancé pour ce document, ou cité depuis un rapport du dépôt avec sa source. |
| **[O]** | Observé : vu dans une partie, un journal de bot ou une capture, sans mesure systématique. |
| **[A]** | Mon avis. |

Les valeurs entre parenthèses viennent de `shared/src/config.ts`. Unités :
- distances en unités monde (u) ;
- temps en secondes (s) ;
- 10 ticks par seconde (`tickRate: 10`).

---

## 1. Le jeu en 10 lignes

1. Stratégie médiévale en temps réel dans le navigateur, sur une carte continue sans cases. 4 à 30 joueurs au menu, jusqu'à 50 par l'URL. Aujourd'hui un seul humain : tous les autres sont des bots. Le multijoueur réseau n'existe pas encore.
2. Un **menu d'accueil** règle les joueurs, la taille et le type de carte, la difficulté des bots et la graine. Un aperçu montre la carte, les emplacements de départ et les villes libres.
3. **Placement (30 s)** : chaque château est déjà posé sur son emplacement de départ. On peut le déplacer dans un rayon de 400 u, vers les villes libres qu'on vise.
4. Chaque royaume a **une réserve unique de soldats**, hors carte. Les châteaux et les villages la remplissent ; chaque soldat coûte de l'or au recrutement puis en entretien.
5. **L'or** vient du château, des champs (grain livré par convois), des villes prises, des pêcheries et du commerce entre marchés.
6. On **envoie une armée** depuis un château : X % de la réserve, vers un point, une ville, un village, un château ou une armée. Une seule armée en campagne par château, 4 au plus.
7. **Début de partie** (environ 0–6 min) : on prend les **villes libres** neutres (bourgs, villes fertiles, de passage, riches). Leur garnison se bat d'abord ; une ville prise devient un village (une ville riche, un château).
8. **Ensuite, la guerre** : on assiège les villages et châteaux ennemis. Un château pris passe au vainqueur avec sa zone. Un royaume qui perd son dernier château est éliminé.
9. **Victoire**, dans cet ordre de possibilité :
   - il ne reste qu'un camp (un joueur ou une alliance de pacte) ;
   - « domination » : une alliance de 3 au plus rassemble 60 % des joueurs en vie, ou un camp pèse 50 % de la puissance totale à partir de 12 min ;
   - sinon, **victoire au score à 22 min** : le camp le plus puissant gagne.
10. **[M]** Les deux dernières parties de contrôle (14 et 20 joueurs) se sont terminées **au score à 22 min**, sans domination.

---

## 2. Les règles actuelles, complètes

### 2.1 Carte et génération

- **Taille** *(code)* :
  - Taille « équilibrée » = (2 × 200 + √joueurs × 900) u (`mapSize.margin 200`, `balancedSpacing 900`), arrondie à 100. Cela donne **3800 u à 14 joueurs** et 4400 u à 20 sur un continent.
  - L'archipel est agrandi ×1,2 (4500 u à 14 joueurs).
  - Bornes de 1200 à 8000 u. Le minimum est calculé avec un espacement de 600 u par joueur (`minSpacing`).
  - Le menu propose un curseur continu : Petite < 2400 ≤ Moyenne < 4200 ≤ Grande < 5600 ≤ Très grande.
- **Densité affichée** *(code)* : distance moyenne au plus proche voisin. « Serré » sous 740 u, « Espacé » au-delà de 1000 u (`mapSize.density`), « Équilibré » entre les deux.
- **Types de carte** *(code)*, choisis au menu ou par `?map=` :
  - **Continent** : carte de base ;
  - **Archipel** : beaucoup d'eau (lacs 40 %), une rivière, carte ×1,2 ;
  - **Grand fleuve** : un fleuve de demi-largeur 75 u, un gué tous les 1000 u, rives plus fertiles (fertilité jusqu'à ×2,3) ;
  - **Montagnes** : 30 % de montagnes, 14 % de sommets ;
  - **Plaines** : 3 % de montagnes ;
  - **Aléatoire** : un type tiré de la graine.
- **Terrain** *(code)*, généré par bruit. Types et vitesse relative des armées (`speed`, base 58 u/s) :

  | Terrain | Vitesse |
  |---|---|
  | Plaine | ×1 |
  | Forêt | ×0,6 |
  | Montagne | ×0,4 |
  | Gué | ×0,55 |
  | Sommet, eau | infranchissable |

  Continent : 11 % de lacs, 12 % de montagnes, 4 % de sommets, 6 rivières de 34 u de large. Gués : un tous les 420 u de rivière.
- **Liaison des terres** *(code)* : chaque terre d'au moins 60 cases de 20 u est reliée au reste par un gué au passage le plus étroit. Les îlots plus petits sont inconstructibles. Un test garantit que tous les châteaux sont reliés, sur les 5 types de carte.
- **Fertilité** *(code)* : de 0,3 à 2,0, sur une grille de 40 u.
  - Bonus près de l'eau jusqu'à 220 u, plaines riches par bruit.
  - Malus forêt ×0,7 et montagne ×0,45.
  - Visible avec la touche `F`.
- **Ressources spéciales** *(code)* : 1 pour 3 joueurs (3 au minimum), espacées de 600 u, visibles dès le départ. Un champ posé à moins de 40 u l'exploite :
  - **filon d'or**, près des montagnes : 3,5 or/s fixes, convois de 3 × la charge ;
  - **pêcherie**, rive de lac : 2 or/s en continu, sans convoi.
- **Emplacements de départ** *(code)* : 80 candidats par château, le plus éloigné des autres l'emporte. Ils sont identiques dans l'aperçu du menu et en partie.
- **Villes libres** *(code)*. Elles remplacent les anciens « camps de bandits » et « sites neutres ». Valeurs dans `towns` :

  | Sorte | Garnison au départ | Bonus défensif | Revenu une fois prise | Butin |
  |---|---|---|---|---|
  | Bourg | 18–38 | ×1,1 | +0,4 or/s | 15 or |
  | Ville fertile | 55–100 | ×1,2 | +1,5 or/s | 25 or |
  | Ville de passage | 70–130 | ×1,35 | +1,0 or/s | 25 or |
  | Ville riche | 170–250 | ×1,4 | +3,0 or/s | 60 or |

  - **Bourgs de départ** : 2 par joueur, à 300–500 u de leur emplacement et plus près de lui que de tout autre.
  - **Villes « entre »** : 2 par joueur au total, réparties ainsi : bourg 30 %, fertile 35 %, passage 20 %, riche 15 %, et au moins 1 riche. Elles sont placées où les deux emplacements les plus proches sont presque à égale distance :
    - rapport des distances ≥ 0,72, puis la condition est relâchée ×0,85 et ×0,7 si la carte est encombrée ;
    - second emplacement à moins de 1800 u ;
    - à 420 u au moins d'un emplacement, et à 260 u au moins d'une autre ville.
  - **Ville de passage** : à moins de 130 u d'un gué ou d'un col (passage entre deux sommets). Il n'y a pas de ponts dans le jeu. Prise, sa zone fait 400 u au lieu de 320.
  - **Ville fertile** : fertilité moyenne ≥ 1,0 à 140 u alentour.
  - **Repli** : faute de gué ou de col, une ville de passage devient fertile ; faute de bonne terre, une ville devient un bourg.
  - **[M]** Graine 1, archipel 4500 u, 14 joueurs : **56 villes** (37 bourgs, 10 fertiles, 5 de passage, 4 riches).
- **Croissance** *(code)* : une ville non prise gagne 4 % de sa garnison de départ par minute, jusqu'à ×1,6, sauf pendant un siège. Une ville prise n'a plus jamais de garnison.

### 2.2 Placement, zones, règles de construction

- **Phase de placement** *(code)* : 30 s, carte entière visible.
  - Le château est d'abord posé sur l'emplacement de départ, puis déplaçable à moins de 400 u de celui-ci (`placement.moveRadius`).
  - Il doit rester à 450 u au moins d'un autre château et à 260 u au moins d'une ville libre.
  - Les bots le déplacent une fois, entre 5 et 18 s.
- **Trêve** *(code)* : les 120 premières secondes de jeu, les châteaux des joueurs sont inattaquables. Les villes libres, les villages et les champs ne le sont pas.
- **Territoire** *(code)* : chaque case de 50 u appartient au bâtiment le plus influent chez elle, recalculé à chaque changement (bâtiment posé, pris, détruit, élimination). L'influence suit le terrain : depuis la case du bâtiment, elle avance de case en case (8 voisines) ; chaque pas coûte la distance parcourue × le coût du terrain traversé, et l'influence d'une case vaut 1 − coût / rayon (on garde la plus forte, pas de somme ; à égalité, l'ordre des bâtiments).
  - Coûts du terrain (`territory.terrainCost`) : plaine 1, forêt 1, montagne 1,5 ; sommet, rivière, lac et mer bloquants ; gué 1.
  - Passages : précalculés une fois par carte, pour chaque case vers ses 8 voisines, en lisant la grille de 20 u le long du segment entre leurs centres. Un passage qui touche l'eau est fermé, sauf s'il passe par un gué. Une diagonale n'est ouverte que si l'un des deux chemins en équerre l'est : pas de fuite entre deux coins d'eau.
  - Cases d'eau : une case dont le centre est sur une rivière, un lac ou la mer n'appartient à personne. Exception : si la case contient un gué, elle est ancrée sur lui et peut être tenue (case de gué).
  - Conséquence : on ne bâtit pas de l'autre côté d'une rivière sans gué ; une zone ne franchit l'eau qu'aux gués.

  Rayons :

  | Bâtiment | Rayon |
  |---|---|
  | Château | 520 u, +15 % par niveau |
  | Village | 320 u |
  | Village pris sur une ville de passage | 400 u |
  | Tour | 420 u |

  Champs et marchés n'ont pas de zone.
- **Sous-zones** *(code)* : chaque village, tour ou chantier est rattaché au château achevé de son propriétaire dont l'influence est la plus forte à son emplacement (même calcul par le terrain, prolongé au-delà du rayon ; à égalité, le plus petit id ; faute de chemin par la terre, le plus influent à vol d'oiseau). La sous-zone d'un château, ce sont les cases gagnées par lui ou par un bâtiment qui lui est rattaché ; un champ ou un marché appartient à la sous-zone de sa case. Un bâtiment posé sur une case qui n'est pas à son maître (zone d'un autre royaume ou de personne) est rattaché, comme un village, au château le plus influent. Les limites entre sous-zones d'un même royaume sont tracées en pointillé fin (zoom moyen et proche).
- **Règle de construction** *(code)* :
  - On ne bâtit que dans sa propre zone, sur un terrain constructible et relié, sans chevaucher un autre bâtiment (écart de 4 u).
  - Les emplacements de ressource sont réservés aux champs.
  - Château supplémentaire : à 500 u au moins de ses autres châteaux, à 120 u au moins du bord, hors du disque d'interdiction d'un château perdu (800 u pendant 180 s).
  - Tours : à 225 u au moins l'une de l'autre.
- **Démolition** *(code)* : tout bâtiment sauf le château, remboursé à 25 %.

### 2.3 Bâtiments

| Bâtiment | Coût | Effet *(code)* |
|---|---|---|
| **Château** | Le 1er est gratuit (placement). Les suivants : 450 or, ×1,8 à chacun (450, 810, 1458…), chantiers compris | Voir le détail ci-dessous. |
| **Champ** (`C`) | 50 or, +25 % par champ possédé (50, 63, 75…) | 0,5 grain/s × fertilité, après 45 s de pousse. Ne produit que dans sa zone ou une zone alliée. Stocke jusqu'à 4 charges de 20 or ; un convoi les livre au château ou village le plus proche, payées en or à l'arrivée. |
| **Marché** (`M`) | 120 or | Commerce par caravanes avec ses 2 marchés partenaires les plus proches (voir 2.7). |
| **Tour de guet** (`T`) | 90 or (prix fixe) | Vision 560 u, zone 420 u. Alerte « troupe ennemie en vue » (groupes ≥ 15, au plus toutes les 30 s par tour). Ralentit les ennemis à 220 u (×0,7, non cumulable). Tue 1 soldat toutes les 6 s, jamais sous 15 soldats. |
| **Village** (`V`) | 200 or | Voir le détail ci-dessous. |
| **Ville libre** | — (neutre) | Voir 2.1. Prise : devient un village, ou un château pour une ville riche. |

- **Château** *(code)* :
  - Niveaux 0, 1 et 2 ; amélioration à 200 puis 450 or.

    | Niveau | Or/s | Soldats/s | Plafond de la réserve | Plafond du trésor | Vision |
    |---|---|---|---|---|---|
    | 0 | 1,5 | 0,6 | +100 | +1000 | 460 u |
    | 1 | 2,5 | 0,85 | +140 | +1600 | 540 u |
    | 2 | 3,5 | 1,1 | +180 | +2400 | 620 u |

  - Tire sur l'ennemi le plus proche à 230 u : 1,5 soldat/s, quel que soit le niveau.
  - Seul point de départ des armées. Ne garde aucune garnison.
  - Un château acheté est d'abord un **chantier de 60 s** : il ne produit rien, ne tire pas et tombe en 15 s de siège (il est alors détruit).
- **Village** *(code)* :
  - Le k-ième village (k = 0, 1, 2…) ajoute 0,4 × 0,85^k soldat/s et 60 × 0,85^k au plafond de la réserve.
  - Production pleine jusqu'à 500 u du château le plus proche, puis décroissance linéaire jusqu'à 10 % à 1500 u. Le plafond ne dépend pas de la distance.
  - Pas de garnison.
  - **Limite** : 5 villages par château achevé, villes prises comprises. Les villages pris à un ennemi ne sont pas limités.
- Les PV des bâtiments (`hp`) n'ont plus d'usage : seul le feu, désactivé, les abîmait.

### 2.4 Économie

- **Départ** *(code)* : 140 or, réserve de 40 soldats.
- **Sources d'or** *(code)* :
  - château : 1,5 / 2,5 / 3,5 or/s ;
  - champs : grain × fertilité, payé à la livraison ;
  - villes prises : +0,4 à +3 or/s selon la sorte ;
  - pêcheries : 2 or/s ;
  - commerce : caravanes ;
  - butin : transfert d'or ;
  - victoires en bataille : 0,5 or par soldat ennemi tué.
- **Recrutement** *(code)* : **2 or par soldat** qui entre dans la réserve (`economy.recruitCost: 2`). Sans or, la réserve cesse de se remplir.
- **Entretien** *(code)* : 0,01 or/s par soldat en réserve, ×4 pour un soldat en campagne (0,04 or/s). Le coût s'affiche à l'envoi.
- **Désertion** *(code)* : entretien impayé (trésor vide), 2 % de la réserve déserte chaque seconde.
- **Trésor plafonné** *(code)* : somme sur ses châteaux de 1000 / 1600 / 2400 selon le niveau. L'or gagné au-delà est perdu et ce total est affiché.
- **Consolidation** *(code)* : un château, un village ou un champ pris à un joueur ne rapporte que 50 % (or et soldats) pendant 180 s ; un sablier ⏳ le signale. Les villes libres prises n'y sont pas soumises.
- **Puissance**, utilisée pour le classement, le score et la domination *(code)* : soldats × 1 + revenu (or/s hors entretien) × 25 + niveaux des châteaux × 40. Elle est affichée arrondie à 2 chiffres pour les autres joueurs.

### 2.5 Soldats et armées

- **Réserve** *(code)* :
  - production = somme des châteaux et des villages ;
  - plafond = somme des plafonds ;
  - au-dessus du plafond, le surplus est gardé mais la production s'arrête.
- **Envoi** *(code)* : clic sur un château, puis clic droit sur la cible. Part X % de la réserve.
  - X est un réglage global : curseur, touches 1–9 et 0, ou `Maj` + molette.
  - Pas de minimum. Seul un château achevé peut envoyer.
- **Limite d'armées** *(code)* : 1 armée en campagne par château achevé, entre 1 et 4 (`army.perCastle 1`, `maxCampaign 4`).
  - Un **renfort** envoyé sur une de ses armées ne compte pas dans la limite et fusionne à l'arrivée.
  - Deux de ses armées qui vont au même endroit (à moins de 100 u) fusionnent au contact.
- **Vitesse** *(code)* : 58 u/s × terrain × facteur d'effectif × routes (×1,4) × tour ennemie (×0,7). Facteur d'effectif, interpolé :

  | Effectif | 1 | 10 | 25 | 50 | 100 | 200 | 400 |
  |---|---|---|---|---|---|---|---|
  | Facteur | 1,7 | 1,5 | 1,2 | 1,0 | 0,72 | 0,55 | 0,45 |

- **Ordres** *(code)* :
  - clic droit : déplacer, assiéger, piller un champ, rentrer au château (l'armée retourne dans la réserve) ;
  - `X` : diviser en deux ;
  - `R` : rappeler au château le plus proche ;
  - `H` : arrêter.
- **Retraite** *(code)* : un ordre de marche donné à une armée engagée en bataille est une retraite. Elle coûte 15 % des soldats, puis 2 s pendant lesquelles l'armée ne peut pas être accrochée.
- **Pas de garnison** chez les joueurs *(code)*. Châteaux et villages sont défendus par :
  - le tir du château ;
  - les armées envoyées ;
  - les tours (presque rien).

### 2.6 Combat, siège, prise, butin, élimination

- **Bataille** *(code)* : deux armées ennemies au contact s'accrochent. Chaque camp perd la même force effective par seconde, (plus petite force / 5 s), au moins 2/s.
  - Résultat = **soustraction** des forces effectives (effectif × bonus défensif).
  - Bonus : montagne ×1,3 ; garnison de ville libre ×1,1 à ×1,4 ; plafond ×1,6.
  - **Gué** : une armée qui entre en bataille sur un gué (case de terrain de gué, passages de liaison compris) s'y bat moins bien : force ×0,75 (`battle.fordMult`), soit ≈ ×1,33 pour celui qui tient la rive. Même mécanisme que la montagne : pris à l'entrée en bataille, multiplié avec les autres bonus, sous le plafond ×1,6. Si les deux armées sont sur un gué, l'effet s'annule.
  - **Affichage** : à côté du compteur de chaque camp, au-dessus de la barre d'équilibre, une étiquette par effet actif (« ⛰ ×1,3 » en vert pâle, « ≈ ×0,75 » en rouge pâle) ; pour une garnison qui a déjà son bonus, la valeur affichée est celle qui reste sous le plafond (par exemple ⛰ ×1,19). Le survol d'une armée engagée les reprend. Dans l'estimation d'attaque (armée ou garnison sélectionnée, survol d'une cible), les effets de l'attaquant là où il touchera la cible (sur le trajet prévu, à distance de contact) et ceux de la cible, avec la force qui en résulte.
  - Les renforts rejoignent leur camp.
- **Siège** *(code)* : l'armée doit rester sur le bâtiment.
  - Durées de base :

    | Cible | Durée | Effectif plein |
    |---|---|---|
    | Château | 40 s | 80 |
    | Village | 20 s | 100 |
    | Autre (ville libre, marché, tour, chantier) | 15 s | 60 |

  - Vitesse = min(1, n / effectif plein)^0,78. Exemple : un village avec 10 soldats prend environ 2 min.
  - Tant qu'un ennemi est dessus, la progression ne fait que monter, même s'il est engagé en bataille.
  - Sans assiégeant pendant 1 s, elle redescend de 2 % par seconde.
  - Pendant un siège complet de 40 s, le tir du château tue 60 soldats.
  - Une ville libre doit d'abord perdre sa garnison au combat.
- **Prise** *(code)* :
  - **Château** : il passe au vainqueur avec sa sous-zone : les bâtiments du perdant (hors autres châteaux achevés) qui dépendent de lui, posés sur ses cases ou orphelins rattachés à lui. Les chantiers de la sous-zone sont détruits. Au survol d'un château ou d'un village, la surface et les bâtiments qui partiraient avec lui sont éclairés.
  - **Butin d'un château** : poids du château dans le royaume (même calcul que la puissance) × `lootMult` **1**, pris sur le trésor du perdant. Pour son dernier château, le perdant perd tout son trésor.
  - Le perdant ne peut pas rebâtir à moins de 800 u pendant 180 s.
  - **Village et champ** : ils changent de camp. Un village emporte aussi les bâtiments du perdant (hors châteaux) posés sur les cases qu'il gagne.
  - **Marché et tour** : détruits.
  - **Butin hors château** : 10 % du trésor pour un village, 5 % pour les autres bâtiments.
  - **Ville libre** : voir 2.1. Butin fixe de 15 à 60 or.
- **Champs** *(code)* : une armée ennemie posée dessus les **pille**. Elle emporte le grain stocké et le champ ne produit plus tant qu'elle reste.
- **Élimination** *(code)* : à la chute de son dernier château achevé.
  - Ses villages et champs deviennent neutres, sans garnison ; ses autres bâtiments sont détruits ; ses armées disparaissent.
  - Il quitte ses pactes et devient spectateur.

### 2.7 Routes, convois, commerce, pillage

- **Routes émergentes** *(code)* : chaque passage (armée, convoi, caravane) laisse une trace sur la case traversée.
  - Une route apparaît au-dessus de 6 et disparaît sous 2,5 ; la trace perd la moitié de sa valeur en 300 s.
  - ×1,4 de vitesse pour tout le monde, ennemis compris, sauf une armée sans droit de passage sur les terres d'autrui.
  - Personne ne les construit.
- **Convois de grain** *(code)* : un convoi par groupe de champs, capacité 20 or, vitesse 34 u/s.
  - Une armée ennemie à moins de 30 u le pille ; le champ repart 20 s plus tard.
- **Commerce** *(code)* :
  - Chaque marché commerce avec ses 2 marchés les plus proches à moins de 1600 u : les siens, ou ceux d'un royaume avec qui le commerce est **ouvert des deux côtés** (fermé par défaut).
  - Une caravane part toutes les 12 s, alternativement de chaque bout, et chaque arrivée paie les deux propriétaires.
  - Or par arrivée = 17 × (longueur / 1000)^1,1 × facteur d'économie × maturité.
    - Facteur d'économie : √(revenu A × revenu B) / 12, borné entre 0,5 et 1,5.
    - Maturité : passe de ×1 à ×3 en 480 s sans interruption.
  - La maturité retombe à zéro si une caravane est pillée, si un pacte est rompu ou en cas de guerre entre les deux (siège ou bataille).
  - Une armée ennemie au contact pille la caravane.

### 2.8 Diplomatie

- **Pacte** *(code)* : 3 royaumes au plus par alliance, proposition valable 60 s.
  - Effets : pas d'attaque entre alliés, vision partagée, passage ouvert.
  - Rompre un pacte vaut l'étiquette « **Traître** », visible de tous pendant 300 s.
- **Échange commercial** *(code)* : proposition (valable 60 s) ou ouverture directe dans la liste des royaumes (bouton ⚖). Il faut l'accord des deux côtés.
- **Droit de passage** *(code)* : chaque royaume ouvre ou ferme ses terres et ses routes à chaque autre. Ouvert aux alliés par défaut, fermé aux autres.
  - Entrer sans droit est possible, mais c'est un acte hostile annoncé au propriétaire (au plus toutes les 45 s par paire), et l'armée ne profite pas des routes.
- **Propositions reçues** : bandeau en bas, avec Accepter / Refuser. Les bots répondent après un délai humain, avec une raison courte en cas de refus.

### 2.9 Fin de partie et victoire

- **Dernier camp debout** *(code)* : un seul joueur, ou une seule alliance, en vie.
- **Domination par le nombre** *(code)* : une alliance rassemble ≥ 60 % des joueurs en vie (au moins 3 en vie). Une alliance compte 3 royaumes au plus, donc cela ne peut arriver qu'à **5 survivants ou moins**.
- **Domination par la puissance** *(code)* : dès 12 min de jeu, un camp qui pèse ≥ 50 % de la puissance de tous les royaumes en vie gagne.
- **Score** *(code)* : à **22 min** de jeu, le camp le plus puissant gagne. Le HUD l'annonce à partir de 17 min.
- **Durée** : la partie dure au plus 22 min de jeu, plus 30 s de placement.

### 2.10 Brouillard et vision

- **Vision** *(code)* : on voit **toute sa zone**, celle de ses alliés, et dans le rayon de vision de chaque bâtiment et armée.

  | Source | Rayon |
  |---|---|
  | Château | 460 / 540 / 620 u |
  | Champ | 150 u |
  | Marché | 180 u |
  | Tour | 560 u |
  | Village | 320 u |
  | Armée | 220 u |

- **Forêt** : une armée en forêt n'est vue qu'à 110 u (plus la moitié de son bonus de taille).
- **Grosses armées** : elles se voient de plus loin, +0,8 u par soldat, plafonné à +160 u.
- **Au-delà de la vision** : jusqu'à 650 u de plus (hors forêt), une armée apparaît avec un **effectif arrondi** par tranches (20, 50, 100, 200, 500…).
- **Marches annoncées** : une armée d'au moins 80 soldats en marche est signalée à tous par une flèche, au plus une annonce toutes les 30 s par joueur.
- **Toujours visibles** : les châteaux de tous (couleur, niveau, sans leur état) et les **villes libres avec leur garnison**. Le client affiche cette garnison arrondie (~30, ~200) et exacte au survol avec une armée sélectionnée.
- **Placement** : toute la carte est visible. Un joueur éliminé voit tout (spectateur).
- **Bots** *(code)* : ils reçoivent la même vue filtrée qu'un humain et envoient les mêmes commandes.

---

## 3. Ce qui a été supprimé ou abandonné

Les raisons viennent des messages de commit et des audits du dépôt (`docs/audit.md`, `docs/audit-v7.md`).

| Mécanique | Ce que c'était | Retirée dans | Raison connue |
|---|---|---|---|
| Vassalité, allégeance volontaire, rébellion, chute en cascade | Un royaume se soumettait à un seigneur ; les vassaux comptaient pour la domination | Étape 2 ter (`88c7e30`) | Simplification ; rendait la domination illisible |
| Allègement d'entretien par vassal | −10 % d'entretien par vassal | Lot gameplay (`b0069d2`) | Règle cachée |
| Levée du ban (bots) | Les seigneurs mobilisaient leurs vassaux | Avec la vassalité | — |
| Mercenaires | Achat de soldats à 10 or, dès 8–10 min, depuis le bord de carte | Étape 2 ter (`88c7e30`) | Simplification |
| Murs | Bâtiment bloquant le passage | Étape 2 ter (`88c7e30`) | Simplification. Le point d'appel `ExtraCost` de `nav.ts` reste, sans utilisateur |
| Pâturage | Ressource : +30 % de soldats | Étape 2 ter (`88c7e30`) | Simplification |
| Feu | Incendie volontaire, puis feu des champs pillés qui gagnait les voisins | Désactivé (`fire.enabled: false`, `098ebb0`) | Peu lisible. **Le code reste** : `fire.ts`, vue, rendu et réflexe des bots « éteindre un feu » |
| Couronne | Tenir le centre 90 s pour gagner | Désactivée (`a241846`), puis retirée (`b0069d2`) | Remplacée par la domination et le score. Un commentaire reste dans `messages.ts` |
| Coalition contre le leader | Pactes automatiques contre le premier | `b0069d2` | Remplacée par les pactes simples |
| Royaume dominant | Plus d'allégeance au-delà de 30 % de la puissance | Lot A (`537bc7e`) | — |
| Pression de fin de partie | Défenses en baisse et production en hausse dès 12 min | Lot A (`537bc7e`) | Remplacée par la désertion et le score |
| Engins de siège | Le bonus défensif d'une garnison s'effaçait après 15 s | Avec les garnisons des joueurs | Les joueurs n'ont plus de garnison |
| Garnisons des lieux des joueurs, levée locale, garde fixe, 25 soldats minimum par envoi | Chaque lieu gardait des soldats ; une levée prenait du temps | Étape 2 bis (`552d783`) | Remplacées par la réserve unique |
| Transfert automatique de soldats entre lieux | — | Étape 2 (`33fc0fe`) | Remplacé par la réserve |
| Routes construites et pavées, routes automatiques à la pose | — | Étape 2 bis | Remplacées par les routes émergentes |
| Escorte des convois et caravanes | — | Étape 2 (`33fc0fe`) | Simplification |
| Coupure de route commerciale par une armée | — | Lot A (`537bc7e`) | Simplification |
| Pacification, puis bouclier des villages pris | Un village pris était protégé un moment | Étape 2 ter bis (`7b22fb0`) | Remplacés par le siège proportionnel |
| Usure hors territoire, vitesse chez soi / chez l'ennemi | — | `5459dfd` | Illisible |
| Bonus défensif caché avant 5 min, tour offerte, bonus près d'une tour, concurrence entre champs | — | `b0069d2` | Règles cachées |
| Défense du château par niveau [1,0 ; 1,15 ; 1,3] | — | Remplacée par le tir fixe de 1,5 soldat/s (`88c7e30`) | Rendre les châteaux prenables |
| Camps de bandits (prime, puis détruits) et sites neutres (revenu ; sites riches au centre) | Neutres du début de partie | Lot « villes libres » (`a162349`) | Remplacés par les 4 sortes de villes libres |
| Limite de 6 armées | — | `cc6be85` | Remplacée par 1 armée par château, 4 au plus |
| Commerce automatique entre marchés voisins | — | Étape 2 ter (`88c7e30`) | Remplacé par le commerce choisi |

---

## 4. Les bots

### 4.1 Personnalités

Les profils sont dans `bots.profiles`. Tous ont `neutralsFrom: 0` : ils s'étendent dès le début.

| Personnalité | Champs (début → 12 min) | Villages | Tours | 1re attaque de château | Force exigée | Risque | Particularités |
|---|---|---|---|---|---|---|---|
| Seigneur | 3 → 7 | 5 | 1 | 4 min | ×1,0 | 0,25 | Préfère les cibles proches du centre. Accepte les pactes. **Seul à rompre un pacte** (≤ 6 royaumes en vie, alliés < 50 % de sa puissance) |
| Tortue | 4 → 8 | 1 | 4 | 7 min | ×1,15 | 0,10 | Garde 25 soldats, améliore son château dès 1,5 min |
| Pillard | 2 → 4 | 1 | 0 | 4 min | ×1,05 | 0,25 | Raids de 12 soldats sur les champs, chasse les caravanes, jamais de pacte |
| Rusher | 1 → 4 | 1 | 0 | 2,5 min | ×1,25 | 0,10 | Améliore son château dès 0 min. Ses campagnes de guerre visent seulement des châteaux (il prend quand même les villages ennemis mal tenus). Jamais de pacte |
| Avide | 9 → 14 | 1 | 1 | 5 min | ×1,05 | 0,15 | Économie de champs, 2 routes commerciales |
| Opportuniste | 4 → 7 | 2 | 1 | 3 min | ×1,05 | 0,30 | Exige ×1,6 si la cible n'est pas affaiblie, et pas avant 15 min dans ce cas. Chasse les caravanes, jamais de pacte |
| Diplomate | 4 → 7 | 3 | 1 | 5 min | ×1,1 | 0,15 | Cherche des pactes, accorde le passage aux partenaires commerciaux |
| Marchand | 3 → 6 | 2 | 1 | 6 min | ×1,15 | 0,10 | 5 routes, partenaires lointains, n'attaque pas un partenaire dont le commerce mûrit, cherche des pactes |

- **Répartition** *(code)* : les personnalités sont tirées à tour de rôle dans un ordre mélangé. À 14 joueurs, chacune apparaît 1 ou 2 fois.
- **Champs de profil sans effet** *(code)* : `attackShare` n'est lu nulle part.

### 4.2 Comment un bot décide (`shared/src/bots/strategic.ts`, 1306 lignes)

À chaque réflexion, au plus toutes les 2 s ou sur un événement urgent :

1. **Mémoire** : il retient ce qu'il a vu (bâtiments, garnisons, armées) et oublie ce qui a disparu d'une zone qu'il voit.
2. **Hésitation** : il saute la décision avec une probabilité de 0,4 × (1 − qualité). Par exemple 10 % en Normal (qualité 0,75).
3. **Diplomatie** :
   - réponses aux propositions, selon un score d'intérêt : voisin +1 ; ennemi commun ou voisin menaçant commun +2 ; commerce +1 ou +2 ;
   - proposition de pacte (Diplomate, Marchand) si l'intérêt est ≥ 2 ;
   - refus si l'autre est 2 fois plus puissant (sauf ennemi commun) ;
   - rythme : rien avant 2 min, plus un décalage de 0 à 90 s, puis au plus une proposition toutes les 2 à 3 min.
4. **Commerce** (toutes les 15 s) :
   - ouvre avec ses alliés et ses voisins paisibles, ferme en cas d'hostilité ;
   - le Marchand garde un lien mûr ;
   - Diplomate et Marchand accordent le passage aux partenaires dont le commerce mûrit.
5. **Économie** :
   - champs jusqu'au nombre du profil, marché après 1,5 min ;
   - tours vers l'ennemi le plus proche ;
   - amélioration du château à partir de `upgradeFrom` ;
   - château supplémentaire dès 4 min s'il a l'or, ou s'il est bloqué par la limite de villages alors que des villes libres restent ;
   - **pas de village bâti tant que des villes libres restent à portée** ;
   - garde de côté l'or de 20 s d'entretien.
6. **Militaire**, dans cet ordre :
   - **Défense** : sur une alerte de siège ou une armée ennemie près d'un château, il envoie 1,3 × l'effectif ennemi estimé + 5, sauf s'il en a moins de 60 %.
   - **Éclaireurs** : 4 soldats autour de lui au début, puis vers les zones les moins connues toutes les 75 s après 6 min.
   - **Campagne en cours** : ralliement à 450 u de la cible côté attaquant, attente au plus 50 s (×(1 ± erreur de timing)), assaut en bloc à 70 % du besoin, abandon à 120 s.
   - **Expansion** sur les villes libres à moins de 1300 u d'un de ses châteaux :
     - score = valeur / (besoin + 20) × 100 − distance × 1 − tiers traversés × 700 ;
     - valeur = revenu sur 5 min + production du village (ou 1500 pour une ville riche, +200 pour une ville de passage), ×1,2 si un voisin la convoite ;
     - besoin = garnison estimée × bonus × 1,25 + minimum de siège (35 % de l'effectif plein) + 15 par tiers traversé ;
     - une ville dont un château étranger est plus proche que 0,7 × sa propre distance revient à l'autre, sauf une ville riche ou de passage (disputées) ;
     - au-delà de 70 soldats, ralliement puis assaut ;
     - nouvel essai sur une ville encore libre : besoin ×2 puis ×3, abandon 5 min après le 3e essai.
   - **Attente** : tant qu'une ville intéressante reste, pas d'attaque de château avant `attackFrom` + 4 min.
   - **Cible de guerre** (châteaux et villages ennemis) :
     - score = −3 × distance + 800 si voisin − 700 par tiers traversé + 600 pour un château + 10 × pertes récentes de la cible ;
     - voisins d'abord (château connu à moins de max(900, 1,6 × la distance du plus proche)) ;
     - conquête lointaine seulement sans voisin hostile, ou contre une cible très affaiblie ;
     - jamais si un voisin hostile pèse plus de 50 % de sa puissance ;
     - portée de 1300 u, +40 u par minute.
   - **Taille d'armée** :
     - château : garnison supposée + tir du château pendant le siège + armées vues à moins de 400 u + 15 par tiers, × `attackRatio` × marge de 1,3 ;
     - il attaque si sa force proche ≥ besoin × (1 − risque).
   - **Raids** (Pillard) : armée de 12 vers le champ ennemi non gardé le plus proche à moins de 1500 u.
   - **Villages neutres et ennemis mal tenus** : besoin = (garnison + renfort supposé) × 1,25 + 6.
   - **Armées désœuvrées** : elles rentrent à la réserve, sauf si elles servent de source pour une campagne (≥ 20 soldats).
7. **Placement** : il déplace son château une fois, vers l'emplacement qui maximise « villes libres à portée » (valeur / défense) plus la qualité du site (eau, fertilité, ressource), si le gain dépasse 60.

### 4.3 Limites humaines (`bots.human`, `shared/src/bots/human.ts`)

| | Facile | Normal | Difficile |
|---|---|---|---|
| Qualité des décisions | 0,5 | 0,75 | 0,95 |
| Force exigée (× `attackRatio`) | ×1,2 | ×1 | ×0,92 |
| Début des attaques | +2 min | 0 | −1 min |
| Temps de réaction (s) | 6–12 | 3–8 | 1,5–4 |
| Zones surveillées (« caméra ») | 1 (600 u) | 2 (650 u) | 2 (750 u) |
| Hors caméra, remarqué après (s) | 15–40 | 8–25 | 4–12 |
| Alerte le concernant remarquée en | ×0,4 du délai | ×0,3 | ×0,25 |
| Au plus un ordre toutes les | 5 s | 3 s | 2 s |
| Ordres en attente au plus | 3 | 4 | 5 |
| Plan tenu au moins | 60 s | 40 s | 25 s |
| Erreur sur les forces adverses | ±30 % | ±15 % | ±7 % |
| Erreur sur le bon moment | ±35 % | ±20 % | ±10 % |

- **Menace grave**, qui lève l'engagement : au moins 12 ennemis à moins de 400 u d'un château, ou une alerte de siège depuis moins de 30 s.
- **Difficulté** : le menu propose Facile au premier lancement ; les parties de contrôle se jouent en Normal.

### 4.4 Incohérences connues ou observées

- **[O]** Une armée perdue en route vers une ville libre était renvoyée telle quelle (6 envois de 21 soldats vers le même bourg). Corrigé dans le dernier lot (besoin ×2 puis ×3, abandon après 3 essais). La même règle **n'existe pas** pour les villages et châteaux ennemis.
- **[M]** La guerre vise surtout les villages : dans la partie de contrôle de 22 min, **113 attaques de village** contre **14 attaques de château**. Exemple : le même bot attaque 4 fois les villages de Thibault avec un besoin fixe de 44 soldats, alors qu'il en avait 536 de disponibles.
- **[M]** Diplomatie : 17 pactes proposés, 5 acceptés, 12 refusés, 0 rupture. Les pactes existent mais ne changent pas l'issue ; la domination ne se déclenche pas.
- **[O]** En début de partie, toutes les personnalités font la même chose : prendre les villes libres proches. Les différences de profil ne jouent qu'après, d'où des débuts de partie peu différenciés.
- **[O]** Un bot vise parfois une ville dont la garnison a été battue par un autre (« défense ≈ 0 ») avec 21 soldats, et arrive après lui. C'est une conséquence de la mémoire visuelle ; elle est lisible dans le journal.
- *(code)* Le réflexe « éteindre un feu » (`fireplay`) tourne à chaque décision alors que le feu est désactivé. C'est inoffensif.
- *(code)* Le champ de profil `wantsCenter` sert encore (Seigneur) bien que les « sites riches du centre » n'existent plus.

---

## 5. L'interface

### 5.1 Menu d'avant-partie (une page, réglages mémorisés dans le navigateur)

- **Champs** :
  - Nom (« Seigneur » par défaut) ;
  - **Joueurs** 4–30 (14 par défaut) ;
  - **Taille** : curseur continu, nom Petite / Moyenne / Grande / Très grande, bouton « Équilibrer » ;
  - **Bots** : Facile, Normal ou Difficile ;
  - **Carte** : Aléatoire, Continent, Archipel, Grand fleuve, Montagnes ou Plaines ;
  - **Graine** : vide = aléatoire, bouton « Nouvelle carte », rappel de la dernière graine ;
  - **Mode** : Jouer ou Regarder ;
  - **Plus d'options** : vitesse de départ, compteur d'images/s, bandeau « Premiers pas ».
- **Aperçu en direct** :
  - la carte générée et les emplacements de départ (le vôtre cerclé de blanc) ;
  - les **villes libres** en losanges colorés par sorte ;
  - sous l'aperçu, la densité (« Serré / Équilibré / Espacé », distance moyenne) et le nombre de villes par sorte.
- Bouton **Lancer la partie**.

### 5.2 En partie

- **Barre du haut**, de gauche à droite :
  - **Or** : « OR 140 / 1000 », mention « plein » en rouge ; revenu net « +0,6/s ». Au survol : détail par source (château, champs, « Sites, pêcheries », commerce, entretien, recrutement), net, plafond, or perdu.
  - **Réserve** : « RÉSERVE 40 / 100 · +0,6/s », ou « plafond atteint ».
  - **Armées** : « Armées : n/m », en rouge si plein.
  - **Envoi** : curseur de pourcentage, puis « 50 % (20) · Entretien : 0,80 or/s ».
  - **Phase** : « Placement — 16 s (déplacez votre château dans le cercle bleu) ».
  - **Fin de partie** : « 🕊 Trêve : châteaux inattaquables encore m:ss », puis à partir de 17 min « ⌛ Victoire au score à 22 min ».
  - **Domination** : « Domination : alliance n / N joueurs nécessaires · rival : k · rang en puissance ».
  - « 14 en vie · 14 royaumes », l'horloge de jeu, « Archipel · graine 1 ».
  - Boutons de vitesse ×1, ×2, ×4 (et ×8 en spectateur).
- **À gauche, « Royaumes · N · par puissance »** :
  - les 10 premiers avec une barre de puissance (tous en spectateur) ;
  - votre ligne encadrée, couronne pour le 1er ;
  - étiquette « Traître », pastille 🤝 de pacte, bouton ⚖ pour ouvrir ou fermer le commerce ;
  - « + k autres royaumes », « Éliminés : n ».
  - Un clic sur un nom ouvre le panneau du royaume.
- **En bas à gauche, minicarte** : zones politiques, cadre de la caméra ; un clic déplace la caméra.
- **En bas, barre de construction** : Château `K` (prix du prochain), Champ `C` (prix croissant), Marché `M` 120, Tour `T` 90, Village `V` 200. Bouton grisé si on n'a pas l'or.
- **En bas à droite, « Mon royaume »** :
  - classement ;
  - réserve, plafond, production (ou « arrêtée (plafond) ») ;
  - armées n/m et soldats en campagne ;
  - châteaux et prix du prochain ;
  - trésor et plafond, or perdu ;
  - revenu net ;
  - commerce ouvert.
- **Panneau de sélection** :
  - armée : effectif, état (« en marche », « assiège », « en bataille », « tient sa position ») ;
  - bâtiment : production réelle, siège « ≈ N s » ;
  - château : boutons Améliorer et Démolir.
- **Panneau du royaume sélectionné** :
  - relation ;
  - pacte : proposer, retirer, rompre ;
  - échange commercial ;
  - droit de passage ;
  - liens commerciaux avec une jauge de maturité ×1 → ×3.
- **Propositions reçues** : bandeau en bas, « X propose un pacte… », boutons Accepter et Refuser.
- **Alertes (toasts cliquables, qui centrent la caméra)** :
  - « Ton village est assiégé », « Tes champs sont pillés » ;
  - alertes de même nature regroupées sur 8 s (« ⚠ 3 villages assiégés par… ») ;
  - alerte discrète si moins de 15 soldats assiègent (« Petite troupe (n soldats) sur … — siège lent ») ;
  - intrusions sans droit de passage, refus de commandes (« 5/5 villages : il faut un château de plus… »).
- **Bandeau « Premiers pas »**, désactivable. 4 objectifs cochés au fur et à mesure :
  1. poser 2 champs ;
  2. prendre une ville libre ;
  3. avoir 2 villages ;
  4. prendre un château ennemi.
- **Infobulles au survol** :
  - château, village, champ (rendement, trajet du convoi), tour (rayons) ;
  - ville libre : sorte, défense ~N, valeur, butin, ce qu'elle devient, croissance, limite de villages, et défense exacte avec une armée sélectionnée ;
  - zone d'un royaume.
- **Sur la carte** :
  - zones colorées : 12 teintes à au moins 0,12 d'écart OKLab entre elles, de l'encre et du parchemin (bleu réservé à l'humain ; rose 0xff6f91 et bleu canard 0x0b6e6e remplacent le gris très sombre et la lavande) ; motif si deux voisins ont des couleurs proches, et dès qu'une couleur est réutilisée, où que soient les royaumes (deux royaumes de même couleur n'ont jamais le même motif ; le premier peut rester uni) ;
  - sous-frontières en pointillé entre les châteaux d'un même royaume (cachées de très loin) ;
  - survol d'un château ou d'un village : ce qui partirait avec lui ;
  - noms de royaume dont la taille dépend de la puissance (ils s'effacent de près) : toujours entièrement dans la carte, et dans leur zone si possible (au plus près de son centre, jusqu'à 70 % de leur taille s'il le faut, `politics.nameFit`) ;
  - écussons de garnison des villes libres (« ~30 », bord droit et pointe en bas, sans hampe ni queue d'aronde : rien à voir avec une bannière d'armée) ;
  - bannières d'armée avec effectif ;
  - combats « 102 ⚔ 16 » ;
  - anneaux de siège avec pourcentage ;
  - sablier de consolidation « ⏳ Consolidation · 2:07 » ;
  - flèches des grandes marches ;
  - tirs des châteaux et des tours ;
  - routes en terre battue (0xa87a48 ; écart OKLab avec le sable des rives 0,12 à 0,23 selon l'usure, contre 0,04 avant), convois, caravanes ;
  - gués : eau claire peu profonde, petites pierres et trait d'encre, dessinés par le shader exactement sur les cases de gué de la règle ;
  - textes flottants « +N or ».
- **Pendant qu'on place un bâtiment qui a une zone** (château, village, tour) : les cases qu'il gagnerait sont éclairées et cernées de blanc (même calcul que le jeu, au plus 20 fois par seconde, `politics.previewEvery`).
- **Pendant le placement** :
  - toutes les villes étiquetées (sorte et ~garnison) ;
  - cercle bleu de déplacement autour de son emplacement ;
  - cercles d'exclusion proches ;
  - légende en bas.
- **Touches** :
  - `F` : calque de fertilité ;
  - `Tab` maintenu : toutes les étiquettes et lignes d'alliance ;
  - `Espace` : recentrer ;
  - `Échap` : annuler ;
  - `ZQSD`, `WASD` ou flèches : déplacer la caméra ; molette : zoom.
- **Écran de fin** : « Victoire ! », « Défaite » ou « Éliminé ».
  - Il dit comment la partie s'est jouée (dernier camp, domination ou score) et donne un résumé tiré du journal : châteaux perdus, plus grande armée, armée annoncée lors de la chute.
  - Boutons **Rejouer** (mêmes réglages, même carte) et **Menu**.

### 5.3 Options d'URL (elles sautent le menu)

| Option | Effet |
|---|---|
| `?seed=N` | Même carte, même partie. Déterministe entre Node et navigateur depuis le dernier lot. |
| `?bots=N` | Nombre de bots, 49 au plus. |
| `?map=` | `continent`, `archipel`, `fleuve`, `montagnes`, `plaines` ou `random`. |
| `?size=3500` | Taille de la carte en u. |
| `?difficulty=` | `easy`, `normal` ou `hard` (ou `facile`, `normal`, `difficile`). |
| `?spectate=1` | Spectateur : carte entière, clic sur un royaume pour le centrer, vitesses ×1 à ×8. |
| `?fps=1` | Compteur d'images/s et pire image. |
| `?debug=1` | Personnalité affichée au-dessus des châteaux des bots. |
| `?auto=seigneur` | Un bot joue à votre place. |

---

## 6. Les derniers chiffres

Source : partie de contrôle **[M]** lancée pour ce document avec le script `control.ts`, simulation sans rendu identique au jeu. Paramètres :

| Paramètre | Valeur |
|---|---|
| Graine | 1 |
| Joueurs | 14 bots (Normal) |
| Carte | Archipel 4500 u (équilibrée) |
| Villes libres | 56 |

**Bilan de la partie**

| Mesure | Valeur |
|---|---|
| Durée et victoire | **22 min, victoire au score**. Gagnants : Perrine (Seigneur) et Edmond (Marchand), alliés de pacte |
| Châteaux tombés | **5**, aux minutes 11 ; 16,9 ; 19,2 ; 19,5 ; 21,7. Les 5 étaient le dernier château de leur royaume, d'où **5 éliminations** |
| Sièges | 202 commencés, dont 10 sièges de château (5 réussis, 4 retombés) |
| Butin transféré | 3031 or |
| Villes libres prises | 51 sur 56. Par minute : 0, 12, 8, 7, 5, 4, 2, 2, 1, 2, 0, 1, 1, 0, 1, 1, 1, 1, 2, 0, 0, 0 |
| Premier accrochage entre joueurs | 1,9 min (30 contre 21) |
| Premier siège de château | 10,4 min |

**Évolution par minute**

| Minute | En vie | Trésor moyen / plafond moyen | Réserve moyenne | Armées par joueur (soldats en campagne) | Châteaux achevés | Villages |
|---|---|---|---|---|---|---|
| 5 | 14 | 65 / 1086 | 121 | 1,00 (42) | 14 | 32 |
| 10 | **14** | 164 / 1357 | 157 | 1,00 (62) | 15 | 43 |
| 15 | **13** | 257 / 2092 | 193 | 1,69 (114) | 21 | 48 |
| 20 | **10** | 583 / 3300 | 200 | 2,20 (227) | 24 | 53 |
| 21 | 10 | 739 / 3560 | 235 | 2,40 (229) | 26 | 53 |

**Performance**

| Mesure | Valeur |
|---|---|
| Serveur (Node, 14 bots) | **0,99 ms par tick** en moyenne (bots 0,43 + simulation 0,56) ; pire tick 29,8 ms. Budget à 10 ticks/s : 100 ms |
| Vue d'un joueur + JSON | 1,01 ms |
| Navigateur, mesuré ici | **3 img/s**, pire image 400 ms, en Chromium headless sans GPU (rendu logiciel). **Non représentatif.** |
| Navigateur, chiffre antérieur | 23 img/s à 49 bots, donné par l'utilisateur (`docs/audit.md` §4.5). Pas de mesure récente sur une vraie machine. |

**Partie de contrôle précédente** **[M]**, citée de `docs/diagnostic/controle-20-joueurs.txt`, avant les villes libres, sur une carte de 3000 u. 20 joueurs :
- en vie : 17 à 10 min, 10 à 15 min, 8 à 22 min ;
- 19 châteaux pris ;
- trésor moyen 841 à 15 min ;
- victoire au score à 22 min.

**[A]** Les villes libres ont nettement ralenti la guerre : 5 châteaux pris en 22 min contre 19 avant. La partie se termine au score, avec 10 royaumes en vie.

---

## 7. Le chantier en cours

**Dernières sessions, chacune commitée et poussée**

- `7382eea` : diplomatie accessible (panneau du royaume, propositions Accepter / Refuser), droit de passage, commerce mûrissant, domination par la puissance, score à 22 min.
- `26df9af` : menu d'accueil, 5 types de carte, difficulté.
- `c0af605` : limites humaines des bots (réaction, attention, rythme, engagement, erreurs).
- `293208d` : taille de partie et densité, bots géographiquement cohérents (voisins d'abord, coût de traversée), diplomatie des bots cohérente.
- `a162349` (dernier lot) : **villes libres**.
  - 4 sortes, placées d'après la carte ; cartes agrandies.
  - Placement avec déplacement de 400 u ; limite de 5 villages par château.
  - Bots expansionnistes avant la guerre.
  - Mélange des personnalités rendu déterministe entre Node et navigateur.
  - 8 tests de scénario.

**État des tests** **[M]** : 126 tests dans 15 fichiers, tous verts. Typecheck propre sur `shared`, `server` et `client`.

**En cours ou à moitié fini**

- **Multijoueur** : le serveur WebSocket (`server/src/index.ts`, 8 lignes) répond seulement « hello ». Toute la partie tourne dans le navigateur (`LocalHost`). Le format des vues est prêt (vue filtrée par joueur) mais rien n'est branché.
- **Scripts de mesure** : `bench.ts`, `sim.ts` et `diag.ts` n'appellent pas `scaleWorld` ni le type de carte. Ils jouent sur une carte continent de 3000 u, quel que soit le nombre de joueurs. Leurs chiffres ne correspondent plus aux parties réelles depuis l'agrandissement des cartes. `apm.ts` est à jour.
- **README** : en partie périmé (voir 8.2).
- **Non vérifié** : l'affichage de la défense exacte au survol avec une armée sélectionnée, en jeu.

---

## 8. Les problèmes connus, classés par gravité

### 8.1 Graves (jeu ou mesure faussés)

1. **[M] Les parties ne se décident pas.** Les deux dernières parties de contrôle finissent au score à 22 min.
   - Domination par le nombre : impossible avant 5 survivants (alliances de 3 au plus).
   - Domination par la puissance : jamais atteinte (le 1er pesait 29 % à 20 min dans la partie de 20 joueurs).
   - Il y a eu 5 châteaux pris en 22 min à 14 joueurs.
2. **[O] Les scripts de mesure tournent sur une carte qui n'est pas celle du jeu** (3000 u continent, voir 7). Tout rapport tiré de `bench`, `sim` ou `diag` est faux pour la taille actuelle des cartes.
3. **[A] Performance du navigateur inconnue.** La simulation et les bots tournent dans le fil principal du navigateur, avec le rendu. Aucune mesure fiable sur une vraie machine depuis l'audit (23 img/s à 49 bots).

### 8.2 Moyens (incohérences de règles, textes faux)

4. **README périmé**, *(code)* contre README :
   - « recrutement 1,5 or » : en réalité 2 ;
   - « `lootMult` 1,5 » : en réalité 1 ;
   - « au score à 30 min » et « seigneur + vassaux » dans l'introduction : en réalité 22 min, sans vassaux ;
   - « Placer son château (20 premières secondes) » : en réalité 30 s ;
   - « armées n/6 » : en réalité 4 au plus ;
   - « jusqu'à 50 joueurs » : le menu va de 4 à 30.
5. **Textes du jeu périmés** :
   - infobulle de la trêve : « Les camps de bandits et les sites neutres, si » ;
   - détail de l'or : « Sites, pêcheries » ;
   - infobulle de domination : n'évoque pas la domination par la puissance (50 % dès 12 min) ;
   - message de construction : « Trop près d'un site neutre ».
6. *(code)* Les **villages devenus neutres** après une élimination peuvent être pris sans tenir compte de la limite de 5 villages par château. La limite ne s'applique qu'aux villes libres et aux villages bâtis.
7. **[M] Guerre centrée sur les villages** : 113 attaques de village contre 14 de château. **[A]** Les châteaux restent difficiles à prendre (60 soldats tués par le tir pendant un siège, plus les renforts), et les bots préfèrent harceler.
8. **[O]** La règle « armée perdue → renvoyer plus » n'existe que pour les villes libres. Les campagnes contre les villages ennemis gardent un besoin fixe.

### 8.3 Dette technique

9. **Code mort** :
   - le feu complet (`fire.ts`, environ 144 lignes, vue, rendu, réflexe des bots) derrière `fire.enabled: false` ;
   - le point d'appel `ExtraCost` des murs dans `nav.ts` ;
   - les PV des bâtiments, que plus rien n'abîme ;
   - le commentaire sur la Couronne dans `messages.ts` ;
   - les fonctions jamais appelées listées par l'audit : `armyStrength`, `cartTripEstimate`, `roadAt`, `routeIncome`.
10. **Config jamais lue ou sans effet** :
    - `army.siegeDamagePerSoldier` ;
    - `bots.unseenCastleGuess`, `threatShare`, `recallShare`, `recallDistance`, `fogGrowthSeconds` (vérifié : lus nulle part) ;
    - `attackShare` ;
    - `domination.lateShare` égal à `share`.
11. **Commentaires périmés** : « seigneur et vassaux » (`game.ts`), « sites neutres » (`economy.ts`, `strategic.ts`, `shapes.ts`), « murs » (`fire.ts`, `nav.ts`).
12. `strategic.ts` fait 1306 lignes dans une seule classe. **[A]** C'est difficile à faire évoluer sans régression.

### 8.4 Lisibilité

13. **[O]** Captures : à zoom moyen, beaucoup d'éléments se superposent (routes, convois, champs, étiquettes de villes, bannières). L'audit jugeait déjà les convois et caravanes « trop petits et trop nombreux ».
14. ~~**[A]** Les étiquettes « ~100 » des villes libres en guerre se confondent visuellement avec les bannières d'armée (même forme de pastille).~~ Réglé (zones, étape 4) : la garnison est dans un écusson.
15. **[O]** Le classement montre les 10 premiers seulement (tous en spectateur) ; à 14 joueurs, les 4 derniers sont réduits à « + 4 autres royaumes ».

---

## 9. La structure technique

```
tw_royale/                       monorepo npm (workspaces), TypeScript
├─ shared/                       tout ce qui est logique de jeu, sans rendu ni réseau
│  ├─ src/config.ts              TOUS les chiffres d'équilibrage (809 lignes)
│  ├─ src/defs.ts                noms, descriptions, touches des bâtiments et des villes, noms des bots
│  ├─ src/types.ts               sortes de bâtiments, personnalités, sortes de villes
│  ├─ src/messages.ts            commandes (joueur → simulation) et vue filtrée (simulation → joueur)
│  ├─ src/world/                 terrain.ts (génération, gués, fertilité), nav.ts (A* + lissage),
│  │                             spots.ts (emplacements de départ), towns.ts (villes libres)
│  ├─ src/sim/                   simulation déterministe, pas fixe de 10 ticks/s
│  │    match.ts (boucle)  state.ts (état)  commands.ts (validation des commandes)
│  │    build.ts / buildings.ts (construction)  reserve.ts (réserve, envoi, limite d'armées)
│  │    armies.ts (déplacement, contacts, pillage)  battles.ts  combat.ts  siege.ts (siège, prise, butin, tirs)
│  │    economy.ts (or, entretien, puissance)  carts.ts (convois)  roads.ts  trade.ts (commerce)
│  │    territory.ts  visibility.ts  view.ts (vue filtrée)  lifecycle.ts (placement, villes, élimination, victoire)
│  │    endgame.ts (trêve, score)  diplomacy.ts  pacts.ts  colors.ts  spatial.ts  fire.ts (désactivé)
│  ├─ src/bots/                  strategic.ts (bot à personnalité), human.ts (limites humaines),
│  │                             runner.ts (fait réfléchir les bots), setup.ts (noms, personnalités), passive.ts
│  └─ test/                      15 fichiers vitest, 126 tests (règles, scénarios, cartes, bots, déterminisme)
├─ client/                       Vite + PixiJS 8
│  └─ src/main.ts (menu ou partie)  game.ts (boucle, sélection, ordres, infobulles)  settings.ts (menu, URL)
│     net/localHost.ts (la simulation tourne dans le navigateur)
│     render/ (worldRenderer, terrainShader, politics, fog, minimap, shapes, labels, effects…)
│     ui/ (hud, menu, panel, kingdom, realm, players, alerts, toasts, onboarding, gameover, tooltip, journal)
├─ server/                       index.ts (WebSocket minimal), sim.ts (partie sans rendu), diag.ts + diagReport.ts
│                                (diagnostic chiffré), bench.ts (temps par étape), apm.ts (rythme des bots)
└─ docs/                         audit.md, audit-v7.md, diagnostic/ (rapports de mesure), etat-des-lieux.md
```

**Commandes**

```bash
npm install
npm run dev                  # serveur ws :8787 + client Vite http://localhost:5173 (menu d'accueil)
npm test                     # vitest : 126 tests
npm run typecheck            # shared, server, client
npm run sim -- bots=49 seed=1 minutes=60          # partie sans rendu (carte 3000 u : voir 7)
npm run diag -- seed=1 out=logs/diag/x/1.json     # diagnostic chiffré d’une partie (carte 3000 u : voir 7)
npx tsx server/src/bench.ts seed=1 bots=49 minutes=25   # temps par étape (carte 3000 u : voir 7)
```

- **Spectateur** : `http://localhost:5173/?spectate=1&bots=14&seed=1&difficulty=normal`. La vitesse se règle avec les boutons ×1 à ×8. En script Playwright : `window.__host.speed`, et `window.__host.match.world` pour lire l'état.
- **Déterminisme** : une même graine et les mêmes réglages donnent la même partie. Un test le vérifie en Node ; depuis le dernier lot, le navigateur donne aussi les mêmes joueurs. **[O]** L'identité complète des deux parties n'a pas été prouvée.

---

## 10. Mes recommandations

Les 5 prochaines choses à faire, dans l'ordre **[A]** :

1. **Faire aboutir les parties** : une fin qui arrive avant le score à 22 min dans la plupart des parties. Par exemple : domination par la puissance plus basse ou plus tôt, châteaux un peu plus faciles à prendre, ou ville riche = condition de victoire.
2. **Remettre les outils de mesure sur les vraies cartes** (`scaleWorld` et type de carte dans `bench`, `sim`, `diag`) et relancer 5 graines × 14 joueurs, pour décider l'équilibrage sur des chiffres sûrs.
3. **Mesurer le navigateur sur une vraie machine** (`?fps=1`, 14 et 30 joueurs), puis, si besoin, déplacer la simulation et les bots dans un Web Worker.
4. **Nettoyer** : README et textes du jeu périmés, code mort du feu et des murs, config jamais lue. Appliquer la limite de villages aux villages neutres.
5. **Commencer le multijoueur réseau** : simulation autoritaire sur le serveur, vues filtrées envoyées aux clients, bots côté serveur.
