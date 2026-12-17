// ============================================================================
//  Jeu de châteaux — TOUS les chiffres d'équilibrage sont ici.
//  Unités : distances en unités monde, temps en secondes, vitesses en unités/s.
// ============================================================================
import type { BuildingKind, LieuKind, Personality, TownKind } from './types';

/** Réglages d'une sorte de lieu (voir `lieux.kinds`). */
/** `slots` : emplacements d'aménagement (remparts, caserne). */
export interface LieuStats { production: number; cap: number; neutral: number; defense: number; influence: number; slots: number }
/** Réglages des bots selon la difficulté (voir `lieux.bots`). */
/** Bot du rework « routes » (`routes.bots`, par difficulté). */
export interface RouteBotLimits { margin: number; castleKeep: number; fortKeep: number; reach: number; squad: number; intercept: number; burn: boolean; pillage: boolean; focus: number; defendSlack: number }

export interface LieuBotLimits { margin: number; keep: number; castleKeep: number; reach: number; leaderBias: number; worksEvery: number; sources: number; focus: number; engines: boolean; diploEvery: number; betray: number; gatherSeconds: number; grandKeep: number; grandEvery: number }

export interface BuildingStats {
  cost: number;
  /** Rayon de collision. */
  radius: number;
  vision: number;
}

/** Comportement d'une personnalité de bot (minutes de jeu pour les dates). */
export interface BotProfile {
  /** Nombre de champs visé (début → fin de partie). */
  fieldsEarly: number;
  fieldsLate: number;
  villages: number;
  towers: number;
  /** Minute à partir de laquelle il améliore son château. */
  upgradeFrom: number;
  /** Minute de la première attaque contre un château. */
  attackFrom: number;
  /** Supériorité estimée exigée avant d'attaquer un château. */
  attackRatio: number;
  /** Minute à partir de laquelle il prend les villages neutres ou ennemis mal tenus (les villes libres : dès le début). */
  neutralsFrom: number;
  /** Taille des raids contre les champs (0 = pas de raids). */
  raidSize: number;
  /** Préférence pour les sites riches du centre. */
  wantsCenter: boolean;
  /** Attend qu'un voisin soit affaibli pour frapper. */
  opportunist: boolean;
  /** Prise de risque : attaque même avec (1 − risk) × la force jugée nécessaire. */
  risk: number;
  /** Soldats gardés au château quand il attaque : base + par minute, plafonnée. */
  reserveBase: number;
  reservePerMin: number;
  reserveMax: number;
  /** Commerce : nombre de routes visé, et préférence pour les routes lointaines (vers d'autres royaumes). */
  routes: number;
  farTrade: boolean;
  /** Chasse les caravanes des autres. */
  caravanHunter: boolean;
  /** Pactes : en propose à ses voisins (seek), accepte ceux qu'on lui propose (accept), ou jamais (never). */
  pacts: 'seek' | 'accept' | 'never';
}

export const CONFIG = {
  tickRate: 10,

  /** Carte pour 20 joueurs : même densité de royaumes qu'avant à 49 (distance moyenne entre voisins ≈ taille / √joueurs :
   *  3000 / √20 ≈ 671 contre 4800 / √49 ≈ 686). Neutres et ressources réduits en proportion. */
  /** Taille de la carte (menu) : de `min` à `max` u. Équilibrée : 2 × marge + √joueurs × `balancedSpacing` ; au plus
   *  serré, `minSpacing` (sous lui, les châteaux ne tiennent plus). Densité affichée d'après la distance moyenne de
   *  chaque château à son plus proche voisin : « Serré » sous `tight`, « Espacé » au-delà de `loose`. */
  /** Cartes agrandies pour laisser la place aux villes libres entre les royaumes (espacement 900 contre 581 avant :
   *  3800 u à 14 joueurs sur un continent, contre 2600). */
  mapSize: {
    min: 1200,
    max: 8000,
    margin: 200,
    balancedSpacing: 900,
    minSpacing: 600,
    density: { tight: 740, loose: 1000 },
    /** Emplacements de départ : candidats tirés pour chaque château (le plus éloigné des autres l'emporte). */
    spotCandidates: 80,
  },
  world: {
    size: 3000,
    /** Taille des cellules de la grille interne invisible (terrain, pathfinding). */
    navCell: 20,
  },

  terrain: {
    lakeShare: 0.11,
    mountainShare: 0.12,
    peakShare: 0.04,
    forestMoisture: 0.57,
    elevationScale: 1100,
    moistureScale: 650,
    rivers: 6,
    riverWidth: 34,
    minRiverLength: 900,
    fordEvery: 420,
    fordRadius: 30,
  },

  /** Types de carte (menu, ?map=) : réglages de `terrain`, `fertility` et `water` remplacés pendant la génération.
   *  continent = la carte de base. */
  maps: {
    continent: {},
    /** archipel : carte agrandie (worldScale) pour garder la même surface de terre par joueur malgré la mer. */
    archipel: { worldScale: 1.2, terrain: { lakeShare: 0.4, mountainShare: 0.07, peakShare: 0.02, elevationScale: 800, rivers: 1 }, water: { minRegion: 40 } },
    fleuve: { terrain: { lakeShare: 0.07, mountainShare: 0.1, peakShare: 0.03, rivers: 2 }, fertility: { waterRange: 480, max: 2.3 },
      /** Le grand fleuve : demi-largeur (u), amplitude des méandres (part de la carte), un gué pour `fordEvery` u de fleuve. */
      river: { halfWidth: 75, meander: 0.12, fordEvery: 1000 } },
    montagnes: { terrain: { lakeShare: 0.06, mountainShare: 0.3, peakShare: 0.14, elevationScale: 750, rivers: 4 } },
    plaines: { terrain: { lakeShare: 0.03, mountainShare: 0.03, peakShare: 0.006, forestMoisture: 0.68, rivers: 2 } },
  } as Record<MapType, { terrain?: Partial<Record<string, number>>; fertility?: Partial<Record<string, number>>; water?: Partial<Record<string, number>>; river?: { halfWidth: number; meander: number; fordEvery: number }; routes?: Partial<{ loops: number; maxEdge: number; bridgeEvery: number }> }>,

  /** Multiplicateurs de vitesse par terrain (0 = infranchissable). */
  speed: {
    base: 58,
    plain: 1,
    forest: 0.6,
    mountain: 0.4,
    ford: 0.55,
  },

  /** Trêve du début : les châteaux des joueurs sont inattaquables pendant N s de jeu (les villes libres, oui). */
  truce: {
    seconds: 120,
  },
  /** Placement : les villes libres sont visibles ; chacun peut déplacer son château à moins de `moveRadius` de son
   *  emplacement de départ (celui de l'aperçu du menu) pour se rapprocher des villes qu'il vise. */
  placement: {
    duration: 30,
    minCastleDistance: 450,
    /** Distance minimale entre un château et une ville libre. */
    neutralClearance: 260,
    moveRadius: 400,
  },

  economy: {
    startGold: 140,
    /** Or par seconde produit par le château, selon son niveau. */
    castleIncome: [1.5, 2.5, 3.5],
    fieldCost: 50,
    /** Chaque champ possédé augmente le prix du suivant (+25 %). */
    fieldCostGrowth: 0.25,
    /** Grain produit par seconde par un champ de fertilité 1 (multiplié par la fertilité du sol). */
    fieldIncome: 0.5,
    /** Un champ neuf ne produit qu'après ce délai. */
    fieldGrowTime: 45,
    demolishRefund: 0.25,
    /** Or payé pour chaque soldat qui entre dans la réserve (recrutement) : sans or, la production s'arrête. */
    recruitCost: 2,
    /** Entretien : or par seconde et par soldat de la réserve ; un soldat en campagne (armée sur la carte) coûte
     *  `armyUpkeepMult` fois plus : on ne sort une armée que pour agir, et on la ramène ensuite. */
    upkeep: 0.01,
    armyUpkeepMult: 4,
    /** Trésor vide et entretien impayé : part de la réserve qui déserte chaque seconde. */
    desertPerSecond: 0.02,
    /** Trésor plafonné : chaque château (selon son niveau) relève le plafond ; l'or gagné au-delà est perdu. */
    treasuryPerCastle: [1000, 1600, 2400],
  },

  castle: {
    upgradeCost: [200, 450],
    vision: [460, 540, 620],
  },

  /** Réserve unique du royaume (hors carte) : chaque château produit une petite base de soldats par seconde et relève
   *  le plafond. Au-dessus du plafond, le surplus est gardé mais la production s'arrête. Recrutement et entretien en or : voir `economy`. */
  reserve: {
    /** Réserve à la pose du premier château. */
    start: 40,
    /** Soldats par seconde et plafond apportés par un château, selon son niveau. */
    castleProduction: [0.6, 0.85, 1.1],
    castleCap: [100, 140, 180],
  },

  /** Villages : chacun augmente la production et le plafond de la réserve, avec des rendements décroissants : le
   *  k-ième village (k = 0, 1, 2…) apporte production × decay^k et cap × decay^k. Pas de garnison propre. */
  villages: {
    production: 0.4,
    cap: 60,
    decay: 0.85,
    /** Production selon la distance au château le plus proche du propriétaire : pleine jusqu'à `full`, puis baisse
     *  linéaire jusqu'à `min` (part) à `far` et au-delà. Le plafond, lui, ne dépend pas de la distance. */
    distance: { full: 500, far: 1500, min: 0.1 },
    /** Villages au plus par château achevé (villes libres prises comprises ; une ville riche prise est un château) :
     *  au-delà, il faut un château de plus pour bâtir un village ou prendre une ville libre. Les villages pris à un
     *  autre joueur ne sont pas limités. */
    perCastle: 5,
  },

  /** Châteaux supplémentaires (dans sa zone) : prix du 2e château, multiplié par `growth` à chaque château de plus. */
  castles: {
    extraCost: 450,
    growth: 1.8,
    /** Distance minimale entre deux de ses châteaux. */
    minDistance: 500,
    /** Un château acheté est d'abord un chantier (visible, attaquable, ne produit rien) pendant N s. Un chantier
     *  assiégé tombe comme un bâtiment ordinaire (durée de siège `siege.seconds.other`) et il est détruit. */
    buildSeconds: 60,
    /** Après la perte d'un château : pas de nouveau château à moins de `radius` de lui pendant `seconds` s. */
    rebuildBan: { seconds: 180, radius: 800 },
  },

  /** Siège : détruire ou capturer un bâtiment prend du temps, l'armée doit rester sur place (barre de progression
   *  visible de tous). Tant qu'une armée ennemie est sur le bâtiment (même engagée dans une bataille), la progression
   *  ne fait que monter. Sans aucun assiégeant pendant `decayGrace` s, elle redescend de `decayPerSecond` (part de la
   *  durée totale) par seconde ; elle reprend où elle en est si une armée revient. Champs : pas de siège, ils sont
   *  pillés.
   *  Vitesse proportionnelle à l'effectif n des assiégeants : vitesse = min(1, n / fullArmy)^sizeExponent.
   *  Durée = seconds / vitesse. Avec fullArmy 100 et l'exposant 0,78 : village 20 s à 100 hommes ou plus,
   *  ~2 min à 10 hommes (10^0,78 ≈ 6). Château : 40 s à 80 hommes ou plus. */
  siege: {
    seconds: { castle: 40, village: 20, other: 15 } as Record<string, number>,
    fullArmy: { castle: 80, village: 100, other: 60 } as Record<string, number>,
    sizeExponent: 0.78,
    decayPerSecond: 0.02,
    decayGrace: 1,
    /** Alerte au propriétaire au début du siège, puis au plus toutes les N s. */
    alertEvery: 20,
    /** Siège mené par moins de N soldats : alerte discrète (petit message gris, sans son ni gros bandeau). */
    smallAlert: 15,
    /** Les alertes de même nature arrivées à moins de N s d'intervalle sont regroupées (« 3 villages assiégés »). */
    alertGroupSeconds: 8,
    /** Château assiégé (au moins une armée ennemie en siège dessus) : aucune armée n'en sort (renforts compris), et
     *  une de nos armées qui y rentre doit d'abord battre l'assiégeant. La réserve se remplit et le château tire. */
    blocksSending: true,
  },

  /** Chaque château tire sur l'armée ennemie la plus proche à portée : dégâts fixes et faibles (N soldats par
   *  seconde, quel que soit son niveau). Pendant un siège complet il en tue au plus perSecond × siege.seconds.castle
   *  (60) : une armée nettement plus grosse l'emporte. */
  castleDefense: {
    range: 230,
    perSecond: 1.5,
  },

  /** Ancien jeu (débranché ; la tour de guet est retirée de la refonte, Paul 2026-12-12). Tours de guet : étendent la zone (`territory.radius.tower`, on peut bâtir au-delà) et voient loin
   *  (`buildings.tower.vision`) ; alerte quand une troupe
   *  ennemie passe, et ralentit les armées ennemies dans `slowRange` (une seule fois, même sous plusieurs tours).
   *  Dégâts presque nuls : jamais en dessous de `spare` soldats. */
  tower: {
    /** Rayon de ralentissement et multiplicateur de vitesse des ennemis dedans (−30 %). */
    slowRange: 220,
    slow: 0.7,
    /** Un tir toutes les N s, qui tue `damage` soldat, seulement sur les armées de plus de `spare` soldats (et jamais
     *  en dessous) : une tour seule n'élimine jamais une armée. */
    shotEvery: 6,
    damage: 1,
    spare: 15,
    /** Les groupes de moins de N soldats ne sont pas signalés. */
    minTarget: 15,
    /** Alerte « troupe ennemie en vue » au propriétaire, au plus une fois toutes les N s par tour. */
    alertSeconds: 30,
    /** Distance minimale entre deux tours d'un même joueur. */
    minSpacing: 225,
  },

  buildings: {
    castle: { cost: 0, radius: 44, vision: 460 },
    field: { cost: 50, radius: 30, vision: 150 },
    market: { cost: 120, radius: 26, vision: 180 },
    tower: { cost: 90, radius: 17, vision: 560 },
    village: { cost: 200, radius: 28, vision: 320 },
    town: { cost: 0, radius: 30, vision: 320 },
    bourg: { cost: 0, radius: 31, vision: 340 },
    ville: { cost: 0, radius: 36, vision: 380 },
    fort: { cost: 0, radius: 34, vision: 400 },
  } as Record<BuildingKind, BuildingStats>,

  /** Villes libres : neutres et défendues, à prendre pour s'étendre avant de se battre. Prise, une ville devient un
   *  village du joueur avec sa zone (une ville riche devient un château) et rapporte `income` or/s en plus de ce que
   *  rapporte un village ; petit butin (`loot`) seulement. Garnison tirée dans `garrison`, bonus défensif `defense`.
   *  - bourg : faible, petit revenu ; `start.perPlayer` bourgs autour de chaque emplacement de départ ;
   *  - fertile : posée sur les meilleures terres à portée (fertilité ≥ `minFertility` alentour), bon revenu en grain ;
   *  - passage : tient un gué ou un col (à moins de `reach` de lui), zone plus large (`zone`) qui couvre le passage ;
   *  - riche : beaucoup d'or, forte défense, rare.
   *  Les villes « entre » sont placées entre les royaumes (deux châteaux de départ presque à égale distance, rapport
   *  des distances ≥ `betweenRatio`, le second à moins de `betweenMax`), `perPlayer` par joueur au total, réparties
   *  selon `mix` : de vrais choix d'expansion, et des villes disputées avec ses voisins.
   *  Une ville non prise voit sa garnison grossir de `growth.perMinute` × la garnison de départ par minute, jusqu'à
   *  `growth.max` × celle-ci (l'expansion précoce paie) ; prise, elle n'a plus de garnison. */
  towns: {
    kinds: {
      bourg: { garrison: [18, 38], defense: 1.1, income: 0.4, loot: 15 },
      fertile: { garrison: [55, 100], defense: 1.2, income: 1.5, loot: 25 },
      passage: { garrison: [70, 130], defense: 1.35, income: 1.0, loot: 25 },
      riche: { garrison: [170, 250], defense: 1.4, income: 3.0, loot: 60 },
    } as Record<TownKind, { garrison: [number, number]; defense: number; income: number; loot: number }>,
    start: { perPlayer: 2, distance: [300, 500] as [number, number] },
    perPlayer: 2,
    mix: { bourg: 0.3, fertile: 0.35, passage: 0.2, riche: 0.15 } as Record<TownKind, number>,
    betweenRatio: 0.72,
    betweenMax: 1800,
    /** Distance minimale d'une ville « entre » à un emplacement de départ, et entre deux villes. */
    fromCastle: 420,
    spacing: 260,
    minFertility: 1.0,
    passage: { reach: 130, zone: 400 },
    /** Rayon (collision, dessin) d'une ville riche ; zone d'une ville riche prise : celle d'un château. */
    richRadius: 38,
    growth: { perMinute: 0.04, max: 1.6 },
    /** Candidats tirés pour chaque ville placée. */
    candidates: 400,
  },

  /** Prise d'un château : il passe au vainqueur avec tout ce qui en dépend (les bâtiments du perdant dont c'est le
   *  château le plus proche : villages, champs, marchés, tours, sites). Butin : le poids du château dans le royaume
   *  perdant (sa zone comprise, même puissance que le classement : soldats au prorata de la production de soldats,
   *  revenu en or, niveaux) × `lootMult`, prise sur son trésor (au plus tout) ; le dernier château : tout le trésor. */
  conquest: {
    lootMult: 1,
    /** Consolidation : un lieu pris (château et sa zone, village, site) ne rapporte que `share` (or et soldats) pendant
     *  `seconds` s. */
    consolidation: { seconds: 180, share: 0.5 },
  },

  /** Butin (hors châteaux, voir `conquest`). Prendre ou détruire un bâtiment ennemi transfère une part de l'or de son propriétaire à l'attaquant
   *  (transfert : l'or n'est pas créé). Gagner une bataille rapporte `perKill` or par soldat ennemi tué (créé,
   *  volontairement faible). */
  loot: {
    share: { village: 0.1, other: 0.05 } as Record<string, number>,
    perKill: 0.5,
  },

  /** Victoire par domination : à partir de `powerFrom` min de jeu, un camp (joueur seul ou alliance de pacte) qui pèse
   *  au moins `powerShare` de la puissance de tous les royaumes en vie l'emporte. */
  domination: {
    powerShare: 0.5,
    powerFrom: 12,
  },

  /** Filet de sécurité : à cette minute, le royaume le plus puissant (même puissance que le classement) l'emporte. */
  score: {
    at: 22,
    /** Le HUD annonce la victoire au score à partir de cette minute. */
    announceFrom: 17,
  },

  army: {
    radiusBase: 9,
    radiusPerSqrt: 2.0,
    /** Vitesse selon l'effectif : [effectif, multiplicateur], interpolé linéairement. */
    speedBySize: [[1, 1.7], [10, 1.5], [25, 1.2], [50, 1.0], [100, 0.72], [200, 0.55], [400, 0.45]] as [number, number][],
    /** Armées en campagne : `perCastle` par château achevé, `maxCampaign` au plus (et au moins 1). Deux armées du même
     *  joueur qui vont au même endroit fusionnent au contact. Envoyer des soldats vers une de ses armées la renforce :
     *  ce renfort ne compte pas dans la limite et se fond dans l'armée à son arrivée. */
    perCastle: 1,
    maxCampaign: 4,
    /** Deux destinations (points) plus proches que N comptent comme la même (fusion). */
    mergeDistance: 100,
    vision: 220,
    forestRevealRange: 110,
    /** Les grosses armées se voient de plus loin : + N unités par soldat, plafonné. */
    visibilityPerSoldier: 0.8,
    visibilityMax: 160,
    /** Une armée d'au moins N soldats en marche est signalée à tous (flèche), et annoncée si elle vise un bâtiment ennemi… */
    marchAnnounce: 80,
    /** …au plus une fois toutes les N s par joueur. */
    marchAnnounceEvery: 30,
    chaseRepath: 1,
  },

  /** Pactes entre royaumes : pas d'attaque entre alliés, vision partagée. */
  pacts: {
    /** Seigneurs au plus dans une même alliance. */
    maxMembers: 3,
    /** Durée de validité d'une proposition (s). */
    offerSeconds: 60,
    /** Étiquette « Traître » visible par tous après la rupture d'un pacte (s). */
    traitorSeconds: 300,
  },

  /** Diplomatie : propositions (pacte, échange commercial, droit de passage) et droit de passage. Chacun ouvre ou ferme
   *  ses terres (et ses routes) à chaque royaume : ouvert aux alliés par défaut, fermé aux autres. Une armée qui entre
   *  sans droit de passage le peut, mais c'est un acte hostile annoncé au propriétaire, et elle n'y profite pas des routes. */
  diplomacy: {
    /** Validité d'une proposition d'échange ou de passage (s). */
    offerSeconds: 60,
    /** Une annonce d'intrusion au plus toutes les N s par paire de royaumes. */
    trespassEvery: 45,
  },

  /** Commerce choisi : chaque marché commerce avec ses `partners` marchés les plus proches à moins de `maxDistance`,
   *  les siens ou ceux d'un royaume avec qui le commerce est ouvert des deux côtés (fermé par défaut). Des caravanes
   *  font l'aller-retour et rapportent de l'or aux deux bouts. */
  trade: {
    /** Or apporté par une caravane à chaque arrivée : N × (longueur / 1000)^exposant, à chaque propriétaire. */
    goldPer1000: 17,
    exponent: 1.1,
    /** Un départ toutes les N s, alternativement de chaque marché. */
    caravanEvery: 12,
    partners: 2,
    maxDistance: 1600,
    /** Trajets recalculés toutes les N s (ils suivent les routes nées entre-temps). */
    repath: 60,
    /** Taille des économies : l'or d'une caravane est multiplié par √(revenu A × revenu B) / refIncome (revenus hors
     *  commerce, or/s), borné entre econMin et econMax. */
    refIncome: 12,
    econMin: 0.5,
    econMax: 1.5,
    /** Maturité : le lien rapporte ×1 à sa création, puis jusqu'à ×maxMult après `matureSeconds` sans interruption.
     *  Remise à zéro si une caravane est pillée, si un pacte entre les deux est rompu ou s'ils se font la guerre
     *  (siège ou bataille entre eux). */
    maxMult: 3,
    matureSeconds: 480,
  },


  /** Lisibilité : le macro visible, le micro caché. */
  fog: {
    /** Au-delà de la vision, dans ce rayon supplémentaire, une armée est vue avec un effectif arrondi (hors forêt). */
    farExtra: 650,
    /** Tranches d'effectif affichées de loin (~20, ~50…). */
    buckets: [5, 10, 20, 50, 100, 200, 500],
    /** Opacité du voile hors vision (le terrain reste lisible). */
    shade: 0.24,
    /** Couleur du voile (vélin pâle : les terres hors de vue s'effacent comme une esquisse, sans assombrir la carte)
     *  et variation de cette couleur par taches (0 à 255). */
    washRgb: [226, 214, 188] as [number, number, number],
    washVary: 18,
  },

  /** Rendu du terrain (affichage seulement). Montagnes : roche assombrie (× rockDark), ombrage par la pente
   *  (intensité, bornes), courbes de niveau et liseré à l'encre (opacités) ; relief des autres terres (intensité, bornes : faible, pour ne pas salir les plaines) ;
   *  part de la teinte du papier mêlée à tout le terrain. */
  terrainLook: { rockDark: 0.74, rockShade: 85, shadeMin: 0.42, shadeMax: 1.45, hillShade: 14, hillMin: 0.93, hillMax: 1.07, contourAlpha: 0.45, mountainEdgeAlpha: 0.55, paperMix: 0.05 },

  /** Couleurs des joueurs : attribution selon le voisinage (fin du placement). */
  colors: {
    /** Deux châteaux plus proches que ce rayon comptent comme voisins. */
    neighborRadius: 1700,
    /** Échelle d'écart perceptif (OKLab) : en dessous, deux couleurs se confondent. */
    contrast: 0.12,
    /** Pénalité de réutilisation d'une couleur (répartit la palette sur toute la carte). */
    reusePenalty: 0.02,
    /** Motif de zone si un voisin a une couleur plus proche que cet écart, ou si la couleur est déjà portée par un autre
     *  royaume, où qu'il soit (sinon zone unie). */
    patternBelow: 0.2,
  },

  /** Territoire : chaque case appartient au bâtiment le plus influent (1 − distance / rayon).
   *  Sa propre zone : on y construit et on y voit tout. */
  territory: {
    radius: { castle: 520, village: 320, tower: 420 } as Record<string, number>,
    /** Le rayon du château grandit de N par niveau (×). */
    castleLevelGrowth: 0.15,
    /** Taille des cases (unités). Recalcul seulement quand le territoire change (construction, destruction, prise,
     *  niveau de château, chantier achevé, élimination). */
    cell: 50,
    /** L'influence suit le terrain : elle se propage de case en case, un pas coûtant sa longueur × le coût du terrain
     *  traversé ; influence = 1 − coût / rayon. Infinity : bloquant (lacs et mer ne se franchissent qu'aux gués). Les
     *  rivières ne bloquent plus l'influence (Paul, 2026-12-12) : elles se traversent comme la plaine ; les colonnes,
     *  elles, ne les passent toujours qu'aux gués. */
    terrainCost: { plain: 1, forest: 1, mountain: 1.5, peak: Infinity, river: 1, ford: 1, lake: Infinity },
    /** Propagations gardées en mémoire (une par bâtiment, position et rayon) avant de tout vider. */
    spreadCache: 4000,
    /** Coûts sans limite depuis un château (rattachement hors de portée), gardés en mémoire avant de tout vider. */
    fieldCache: 256,
  },

  /** Fertilité du sol : riche le long des rivières et dans certaines plaines, pauvre ailleurs. Multiplie le grain des champs. */
  fertility: {
    cell: 40,
    min: 0.3,
    max: 2.0,
    /** Bonus de l'eau (rivière, lac) jusqu'à N unités. */
    waterRange: 220,
    /** Échelle du bruit des plaines riches et seuils (bruit 0..1) : au-dessus de `richFrom`, la plaine devient riche. */
    noiseScale: 700,
    richFrom: 0.48,
    richFull: 0.7,
    /** Multiplicateurs par terrain. */
    forest: 0.7,
    mountain: 0.45,
    /** Courbe : fertilité = min + (max − min) × valeur^N. */
    curve: 1.1,
    /** Valeur plancher (0..1) avant la courbe : un sol ordinaire. */
    base: 0.18,
  },

  /** Charrettes : chaque champ stocke son grain ; une charrette l'apporte au château ou village le plus proche, qui le paie en or. */
  carts: {
    /** Charge d'une charrette (or) ; elle part dès que le champ en a stocké autant. */
    capacity: 20,
    /** Stock maximal d'un champ (× la charge) : au-delà, le grain est perdu (un seul convoi par groupe de champs). */
    storage: 4,
    /** Vitesse (× terrain, × routes). */
    speed: 34,
    /** Convoi de grain pillé : nouveau départ du champ après N s. */
    respawn: 20,
    /** Trajet recalculé toutes les N s (routes neuves). */
    repath: 60,
  },

  /** Routes émergentes : chaque passage (armée, convoi, caravane) laisse une trace sur la case de navigation traversée.
   *  Au-dessus de `on`, la case devient une route (visible de tous, tout le monde y va `speed` fois plus vite) ; la
   *  trace s'efface de moitié en `halfLife` s, et la route disparaît sous `off`. Personne ne les construit. */
  roads: {
    on: 6,
    off: 2.5,
    halfLife: 300,
    speed: 1.4,
    /** Mise à jour des routes toutes les N s. */
    refresh: 1,
    /** Lissage des trajets : une ligne droite remplace un bout de trajet si elle ne coûte pas plus de ce facteur × son
     *  coût (temps de marche). Une route n'est donc coupée que si c'est plus court en temps. */
    smoothSlack: 1.02,
  },

  /** Convois (grain des champs, caravanes des marchés) : une armée ennemie à moins de N du convoi le pille. */
  convoys: {
    lootRadius: 30,
  },

  /** Eau : infranchissable sauf aux gués. La génération relie par un gué chaque rive ou île d'au moins `minRegion`
   *  cases au reste de la carte, au passage le plus étroit ; les terres plus petites ne sont pas constructibles. */
  water: {
    minRegion: 60,
    /** Demi-largeur d'un gué ajouté (en cases). */
    fordHalfWidth: 1,
  },

  /** Ressources spéciales : points uniques, visibles dès le départ, exploités en y posant un champ dans sa zone. */
  resources: {
    /** Une ressource pour N joueurs (au moins `min`), espacées d'au moins `spacing`. */
    perPlayers: 3,
    min: 3,
    spacing: 600,
    /** Un champ posé à moins de N du point l'exploite. */
    snap: 40,
    /** Filon d'or (près des montagnes) : grain fixe (or/s), indépendant de la fertilité, charrettes de N × la charge. */
    gold: { yield: 3.5, cartLoad: 3 },
    /** Pêcherie (rive d'un lac) : revenu continu, sans charrette, ne brûle pas. */
    fish: { income: 2.0 },
  },

  /** Batailles : les armées au contact s'accrochent et perdent des soldats en continu ; deux armées égales se battent ~N s.
   *  Le résultat reste celui de la soustraction (la plus faible disparaît, la plus forte perd autant). */
  battle: {
    seconds: 5,
    /** Perte minimale de force effective par seconde (les petits accrochages se règlent vite ; une garnison qui se
     *  reconstitue soldat par soldat ne tient pas indéfiniment). */
    minRate: 2,
    /** Une armée qui bat en retraite ne peut pas être accrochée de nouveau pendant N s. */
    retreatGrace: 2,
    /** Retraite d'une armée engagée : elle perd cette part de ses soldats. */
    retreatLoss: 0.15,
    /** Bilan affiché au-dessus du lieu (s) ; caché quand la carte est vue de plus loin que ce zoom. */
    summarySeconds: 4,
    summaryMinZoom: 0.45,
    /** Une armée qui entre en bataille sur un gué s'y bat mal : sa force effective × fordMult (≈ ×1,33 pour celui qui
     *  tient la rive). Se combine avec la montagne (`defense`), sous le même plafond. */
    fordMult: 0.75,
  },

  /** Carte politique : affichage du territoire (calculé par la simulation, voir `territory`). */
  politics: {
    /** Tache d'encre de chaque royaume. Opacité du lavis au cœur de la zone (et de la bordure sur la minimap). */
    alpha: 0.2,
    /** Encre qui bave au-delà du trait : largeur (u), flou (pixels de texture), opacité. */
    bleedU: 22,
    bleedBlur: 3,
    bleedAlpha: 0.3,
    /** Aquarelle le long de la frontière, à l'intérieur : largeur (unités du monde), opacité cumulée au bord en
     *  `bandSteps` passes de plus en plus étroites (la couleur s'estompe vers l'intérieur) ; filet de pigment plus
     *  soutenu au bord (opacité, part de la largeur) ; motif héraldique peint sur cette part de la largeur. */
    bandU: 90,
    bandAlpha: 0.4,
    bandSteps: 7,
    edgeAlpha: 0.45,
    edgePart: 0.12,
    patternPart: 0.45,
    /** Grain du papier qui retire du pigment (tuile en pixels de texture, opacité retirée au plus). */
    grainTile: 128,
    grainAlpha: 0.35,
    /** Encre qui coule : à chaque changement du territoire, l'encre part des lieux qui ont changé de main et recouvre
     *  les cases gagnées (ou se retire des cases perdues). Vitesse du front (u/s), retard au plus (s), bord du front
     *  bruité (échelle et amplitude du bruit, u), état des cases lu à travers une déformation (échelle, amplitude, u)
     *  pour que rien ne suive la grille. Derrière le front, sur les cases gagnées, l'encre est humide : teinte du
     *  royaume assombrie (× wetDark, opacité wetAlpha), puis elle sèche en `drySeconds` (plus ou moins vite par
     *  flaques de `poolU` u) jusqu'à la tache d'encre. Filet foncé du front (largeur u, assombrissement) et trait
     *  d'encre sur le front (demi-largeur u). */
    /** Opacité de la carte politique selon le zoom : pleine jusqu'à `fromZoom`, puis − `perZoom` par unité de zoom,
     *  jamais sous `min` (les taches d'encre restent lisibles de près). */
    /** Trous enclavés montrés comme au royaume qui les entoure (affichage seulement) : au plus ce nombre de cases. */
    holeMaxCells: 80,
    zoomFade: { fromZoom: 0.3, perZoom: 1.6, min: 0.65 },
    flow: { speedU: 420, maxDelay: 4, noiseU: 140, noiseAmpU: 160, warpU: 150, warpAmpU: 70, drySeconds: 6, wetDark: 0.55, wetAlpha: 0.78, poolU: 80, rimU: 30, rimDark: 0.35, lineU: 6 },
    /** Tremblé de la plume sur les frontières : amplitude (u), échelle du bruit (u), graine. */
    wobbleU: 7,
    wobbleScale: 90,
    wobbleSeed: 1789,
    border: 0.75,
    minimapAlpha: 0.3,
    /** Frontières (pixels à l'écran) : liseré du royaume, trait d'encre de la frontière exacte (épaisseur, opacité). */
    borderPx: 2,
    /** Mon royaume : filigrane de copiste à l'intérieur de ma frontière (pixels à l'écran : retrait, épaisseur,
     *  tiret, vide ; couleurs vermillon et bleu). */
    filigree: { red: 0xa8301c, redInsetPx: 4, redPx: 1.6, redDashPx: 7, redGapPx: 4, blue: 0x2d3a6e, blueInsetPx: 8.5, bluePx: 2.6, blueGapPx: 7 },
    inkPx: 1.6,
    inkAlpha: 0.85,
    /** Sous-frontières entre les sous-zones de deux châteaux d'un même royaume : pointillé d'encre fin (pixels à
     *  l'écran : épaisseur, tiret, vide ; opacité), masqué sous ce zoom (vue très lointaine). */
    subBorderPx: 1,
    subBorderDash: 5,
    subBorderGap: 5,
    subBorderAlpha: 0.45,
    subBorderMinZoom: 0.2,
    /** Survol d'un château ou d'un village : ce qui partirait avec lui (remplissage, contour, anneau des bâtiments). */
    takeawayFill: 0.16,
    takeawayLine: 0.85,
    /** Aperçu de construction : cases gagnées recalculées au plus toutes les N s quand la souris bouge. */
    previewEvery: 0.05,
    /** Nom du royaume au centre de sa zone (pixels à l'écran), selon sa puissance relative au plus fort. */
    nameMinPx: 12,
    nameMaxPx: 34,
    /** Au-delà de ce zoom (vue rapprochée), les noms de royaume s'effacent. */
    nameHideZoom: 0.6,
    /** Tailles essayées (part de la taille selon la puissance) pour qu'un nom tienne entièrement dans sa zone ; s'il
     *  ne tient à aucune, la taille où il en couvre le plus. */
    nameFit: [1, 0.85, 0.7],
  },

  /** Rendu des murs de frontière (`client/src/render/walls.ts`) : épaisseur `width` u (au moins `minPx` px à
   *  l'écran), pierre `stone`, un créneau toutes les `merlonEvery` épaisseurs, une tour tous les `towerEvery` u et aux
   *  bouts (rayon `towerR` épaisseurs). */
  wallLook: { width: 20, minPx: 9, stone: 0xd4c4a0, merlonEvery: 1.1, towerEvery: 170, towerR: 0.9 },
  /** Armées en « nuée de chevaliers » (rendu, `client/src/render/crowd.ts`). Une gélule debout pour `menPerPill`
   *  hommes, au plus `maxPills` par colonne ; au-delà, la nuée s'élargit (rayon ∝ √hommes). Gélule de `widthPx` ×
   *  `heightPx` pixels à l'écran, × `nearScale` à partir du zoom `bigZoom`, sans rapetisser sous le zoom `minZoom`.
   *  Style (`style`) : « gelule » (la gélule seule), « chevalier » (casque et visière), « lancier » (chevalier et lance),
   *  « banniere » (chevaliers, un fanion pour `look.pennantEvery` gélules). Places sur une spirale d'angle d'or : rayon
   *  √(rang + 0,5) × `spacingPx`, aplatie en perspective (× `flatX` en largeur, × `flatY` en hauteur). Chaque gélule
   *  rejoint sa place avec un ressort de `lagMin` à `lagMax` par image à 60 images/s ; `lagFront` : part de ce facteur
   *  donnée par la place dans la nuée (l'avant part, l'arrière suit), le reste tiré au hasard. Flottement (`floatPx`,
   *  à la fréquence `floatHz`) au repos, en marche, en bataille ; en marche et en bataille, petit saut |sin(t ×
   *  `bounce.speed`)| × `bounce.px` ; inclinaison `tilt` rad dans le sens de la marche ; `ease` : vitesse des
   *  changements d'allure. Ombre d'encre (`shadow`) sous chaque gélule. Le tri en profondeur est refait toutes les
   *  `sortEvery` images. Hors de vue (troupe estimée), opacité `fogAlpha`. Sous le zoom `diskZoom`, un disque plein de
   *  `diskPxPer100` × √(hommes / 100) pixels de rayon à l'écran, au moins `diskMinPx`. Traits d'encre des morts :
   *  `fallSeconds` s. */
  crowd: {
    menPerPill: 1, maxPills: 400,
    style: 'chevalier' as 'gelule' | 'chevalier' | 'lancier' | 'banniere',
    widthPx: 7, heightPx: 12, nearScale: 1.4, bigZoom: 0.8, minZoom: 0.12,
    spacingPx: 4.8, flatX: 1.15, flatY: 0.62,
    lagMin: 0.04, lagMax: 0.1, lagFront: 0.6,
    floatPx: { idle: 0.25, march: 0.4, fight: 1.6 }, floatHz: { idle: 0.6, march: 1.2, fight: 3 },
    bounce: { px: 1.1, speed: 9 }, tilt: 0.12, ease: 6,
    shadow: { alpha: 0.22, widthPx: 7, heightPx: 2.6 },
    sortEvery: 1, fogAlpha: 0.6,
    diskZoom: 0.16, diskPxPer100: 9, diskMinPx: 2.5, fallSeconds: 6,
    /** Apparence : `shades` nuances par couleur, clarté et saturation ± `tintJitter` ; filet d'encre (`outline`,
     *  `outlinePx` pixels à l'écran) ; opacité du reflet, du casque (encre) et de la visière ; lance et fanion
     *  (hauteur au-dessus de la gélule, pixels). */
    /** Régiment sur la route (rework « routes », docs/prototypes/regiments.html) : écart entre files et entre rangs
     *  (pixels à l'écran ; les rangs s'écartent assez pour couvrir la longueur du corps, `routes.body`), ressort vers la
     *  place (par image à 60 i/s), pas cadencé (rad/s, déphasage par rang, saut en pixels), inclinaison en marche,
     *  agitation en bataille, bannière (pixels). Au gué et hors route, rangs resserrés × `slowSqueeze`. */
    regiment: {
      maxPills: 1000, colPx: 5, rowPx: 6, spring: 0.22, cadence: 8, rowPhase: 0.55, bobPx: 1, lean: 0.05, slowSqueeze: 0.8,
      fightHz: 14, fightBobPx: 0.8, fightLeanHz: 11, fightLean: 0.15,
      flag: { offsetPx: 2, footPx: 8, polePx: 24, widthPx: 10, heightPx: 7, waveHz: 6, wavePx: 1.5 },
      /** Mêlée (le nombre compte, Paul 2026-12-15) : en bataille, les hommes au contact (`routes.combat`, `contactMen`)
       *  quittent leur rang et se placent en arc autour de l'ennemi, de face d'abord puis sur les côtés jusqu'à
       *  l'encercler, à `ringGap` u au-delà de son corps (`lieuRing` u du centre d'un lieu), un homme tous les
       *  `spacing` u (au moins l'écart entre files à l'écran), en cercles successifs ; les autres resserrent leurs rangs
       *  derrière. Le camp le moins nombreux se serre (écarts × `squeeze`). Après la bataille, le ressort les ramène en
       *  régiment. Assaut d'un fort ou d'un château (`routes.combat.siegeFront`) : pas d'encerclement, le premier rang
       *  se range au pied des murs (à `siegeRing` u du centre du lieu) sur un arc de `siegeArc` radians face à l'armée (les rangs suivants derrière lui),
       *  les autres attendent en file, en rangs serrés (écarts × `siegeSqueeze`). */
      /** Bataille à plusieurs fronts (`routes.combat.fronts`) : le camp attaqué se serre en disque sur lui-même (premier
       *  cercle de `circleR` u, écarts × `circleSqueeze` s'il est encerclé) ; chaque attaquant forme un arc de
       *  `frontArc` radians face à lui, à √(hommes du défenseur) × `circleStep` + `circleR` + `ringGap` u de son centre. */
      melee: { ringGap: 4, lieuRing: 26, spacing: 4.6, squeeze: 0.7, siegeRing: 32, siegeArc: 1.4, siegeSqueeze: 0.75, circleR: 4, circleSqueeze: 0.8, circleStep: 2.2, frontArc: 1.6 },
      /** Embuscade (`routes.ambush`) : les hommes, accroupis (hauteur × `squash`), plus sombres (couleur × `shade`), en
       *  rangs serrés (× `squeeze`) le long de la route, à côté d'elle ; une icône au-dessus (`iconPx` à l'écran). */
      ambush: { squash: 0.72, shade: 0.62, squeeze: 0.75, iconPx: 9, iconColor: 0x4e6b3a },
    },
    look: { shades: 8, tintJitter: 0.08, outline: '#3b2d20', outlinePx: 0.75, highlight: 0.28, helmet: 0.55, visor: 0.6, lancePx: 6, pennantPx: 7, pennantEvery: 37 },
  },

  /** Affichage des armées entre deux vues (client seulement, 2026-12-15, bug des à-coups signalé par Paul) : on
   *  interpole sur une horloge de ticks lissée, pas sur l'heure d'arrivée des vues (qui arrivent par 1 ou 2 ticks, de
   *  façon irrégulière : une armée semblait buter toutes les 2 à 3 s). L'horloge avance au rythme mesuré des ticks
   *  (sur les `rateWindow` dernières vues), affichée `delayTicks` derrière la dernière vue, rattrape doucement son
   *  écart (`correctSeconds`) et saute si elle a plus de `snapTicks` de retard ou d'avance. */
  interp: { delayTicks: 1.5, rateWindow: 16, correctSeconds: 3, snapTicks: 6 },
  camera: {
    /** Dézoom maximal : la carte entière occupe cette part du plus petit côté de l'écran (le reste : hors-carte). */
    minFit: 0.6,
    maxZoom: 2.2,
    /** Le centre de la vue peut sortir de la carte de cette marge (pixels à l'écran), pour centrer un château du bord
     *  même quand un panneau le cache. */
    edgePadPx: 160,
    /** Hors-carte : fond (table sous le parchemin), ombre portée de la carte (pixels à l'écran, opacité) et filet
     *  d'encre sur le bord de la carte (pixels à l'écran, opacité). */
    outside: 0x2a2218,
    shadowPx: 18,
    shadowAlpha: 0.35,
    framePx: 1.5,
    frameColor: 0x3b2d20,
    frameAlpha: 0.9,
  },

  /** Interface de la partie B (maquette validée par Paul, 2026-12-16, `docs/maquettes/interface-b.html`) : écran vide
   *  par défaut, panneaux de parchemin bordés de bois. */
  hud: {
    /** Barre du haut à droite : pause (0) et vitesses de la partie locale. */
    speeds: [0, 1, 2, 4],
    /** Classement compact : les `rankTop` premiers (par lieux), plus moi si je n'y suis pas. */
    rankTop: 3,
    /** Indicateur de la quantité courante (panneau contextuel, retour de jeu de Paul du 2026-12-17 : ce n'est plus le
     *  moyen principal de la régler) : arc de la part en % autour des hommes qui partiraient, rayon `outer` px, trait
     *  de `width` px. Un clic passe à la part suivante de `pcts`, la molette au-dessus règle de `hud.gauge.pctStep`. */
    ring: { pcts: [25, 50, 75, 100], outer: 40, width: 9 },
    /** Jauge d'envoi (Paul, 2026-12-17) : clic droit maintenu sur une cible avec une sélection, la molette règle la
     *  quantité de `pctStep` % en `pctStep` % (d'un homme à la fois tant qu'il en part moins de `fineBelow`), lâcher
     *  envoie ; lâcher à plus de `cancelPx` px d'écran du point d'appui annule. Clic droit rapide : la dernière
     *  quantité. Au survol d'une cible, les hommes qui partiraient s'affichent au curseur (décalés de `offsetPx`). */
    gauge: { pctStep: 5, fineBelow: 20, cancelPx: 40, offsetPx: 18 },
    /** Fil des événements (bas gauche) : `max` lignes au plus, chacune s'efface seule en `seconds` s. Les alertes
     *  (haut centre : attaques, propositions, trahisons, trêves) : `alertMax` au plus. */
    feed: { max: 4, seconds: 8, alertMax: 3 },
    /** B3 : clic droit maintenu `holdMs` ms sans bouger (au-delà de 6 px, c'est la caméra) ni tourner la molette (c'est
     *  la jauge d'envoi), sur un carrefour : menu circulaire de rayon `r` (px), centre `inner` (lâcher dedans : annuler). */
    radial: { holdMs: 300, r: 100, inner: 30 },
    /** B3 : souris à moins de `px` du bord de l'écran, la caméra défile de `speed` px par ms. */
    edgePan: { enabled: true, px: 14, speed: 0.9 },
    /** B4 : zones de clic des forts et châteaux (au moins `lieuPx` px d'écran de rayon) et des armées (au moins `armyPx`
     *  px), et au moins `pad` × leur dessin : elles grandissent quand on dézoome. Chevauchement : le plus proche du
     *  curseur gagne. Les villages gardent `lieux.pick.minRadius`. */
    hit: { lieuPx: 34, armyPx: 26, pad: 1.5 },
    /** B5 : noms de royaume sur la carte, « Royaume de X » (le mien : `mine`) en blanc cerné d'encre `ink` sur
     *  `strokePx` px, opacité `alpha`. Survol d'un territoire : étiquette (blason, nom, forts, hommes, relation) et
     *  frontière soulignée de `borderPx` px. */
    /** B6 : trajets des armées vues, trait plein de `widthPx` px à la couleur du royaume cerné d'encre (+`inkPx`),
     *  opacité au moins `alpha`, chevrons `chevron` tous les `chevronGap` px qui avancent de `chevronSpeed` px/s ;
     *  vers un de mes lieux : `threatPx` px, cerne +`threatInkPx`, pointe de flèche de `arrowPx` px arrêtée
     *  `arrowBack` px avant la cible. */
    paths: { widthPx: 5, inkPx: 3, alpha: 0.7, chevron: 0xfff3dc, chevronGap: 26, chevronSpeed: 22, threatPx: 7, threatInkPx: 6, arrowPx: 16, arrowBack: 22, threatReach: 40 },
    names: { font: '"Segoe UI", "Noto Sans", "Helvetica Neue", Arial, sans-serif', ink: 0x2a1d10, strokePx: 5, alpha: 0.95, mine: 'Mon royaume', borderPx: 4 },
    /** Marge de la minicarte au coin bas droite (px). */
    minimapMargin: 18,
  },

  /** Puissance estimée (classement) : soldats + revenu + niveaux des châteaux, arrondie pour les autres. */
  /** Effets sonores (client, fichiers dans client/public/sfx). Volume et coupure : barre du haut (touche M), mémorisés. */
  sound: {
    /** Volume général au premier lancement (0 à 1). */
    defaultVolume: 0.6,
    /** Sons ponctuels joués en même temps, au plus (boucles de bataille et de marche à part). Au-delà, un son plus
     *  important coupe le moins important en cours ; sinon le nouveau n'est pas joué. */
    maxVoices: 6,
    /** Un même son : au plus `maxSame` exemplaires à la fois, et pas deux départs à moins de `sameGapMs` ms. */
    maxSame: 2,
    sameGapMs: 160,
    /** Vitesse de lecture tirée dans 1 ± `pitchJitter` (évite la répétition à l'identique). */
    pitchJitter: 0.07,
    /** Ce qui arrive aux autres royaumes ne s'entend que dans l'écran (plus `marginPx` pixels autour) et si le zoom
     *  est d'au moins `minZoom` ; volume ×`othersGain`, de 1 au centre de l'écran à `edgeGain` au bord, réduit en
     *  dessous du zoom `fullZoom`. Ce qui me touche (mes lieux, mes colonnes, ma diplomatie) s'entend partout. */
    nearby: { marginPx: 120, minZoom: 0.22, fullZoom: 0.6, edgeGain: 0.35, othersGain: 0.7 },
    /** Boucle de mêlée : jouée tant qu'une bataille est à portée d'oreille (mêmes règles), volume `gain` × proximité ;
     *  fondu de `fadeMs` ms. Chocs d'armes au hasard pendant ce temps, un toutes les `clashEvery` s (intervalle), dont
     *  une part `arrowShare` de flèches quand une garnison se défend. */
    battleLoop: { gain: 0.32, fadeMs: 500, clashEvery: [0.8, 2.2] as [number, number], clashGain: 0.55, arrowShare: 0.35 },
    /** Boucle de marche : tant qu'une de mes colonnes marche dans l'écran. */
    marchLoop: { gain: 0.12, fadeMs: 600 },
    /** Cloche d'alarme : au plus une fois toutes les `alarmGapSeconds` s pour un même lieu. */
    alarmGapSeconds: 25,
    /** Survol d'un bouton : au plus un son toutes les `hoverGapMs` ms. */
    hoverGapMs: 120,
    /** Volume de base (0 à 1) et importance (0 à 3, pour la limite de sons simultanés) de chaque son. */
    sounds: {
      ui_click: [0.45, 0], ui_hover: [0.15, 0], ui_confirm: [0.5, 1], ui_cancel: [0.45, 1], ui_error: [0.5, 1],
      ui_panel_open: [0.4, 0], ui_panel_close: [0.4, 0], ui_select_unit: [0.45, 1], ui_notification: [0.5, 1],
      ui_scroll_open: [0.6, 2], ui_coins: [0.5, 1],
      castle_placed: [0.7, 2], castle_captured: [0.85, 3], village_captured: [0.6, 2], bell_alarm: [0.75, 3],
      horn_war: [0.75, 3], troops_send: [0.55, 1], troops_arrive: [0.5, 1], troops_recruited: [0.5, 1],
      sword_clash_1: [0.5, 1], sword_clash_2: [0.5, 1], sword_clash_3: [0.5, 1], arrow: [0.45, 1], arrow_volley: [0.55, 1],
      build_hammer: [0.55, 1], building_destroyed: [0.7, 2], alliance_formed: [0.7, 2], alliance_broken: [0.75, 3],
      fanfare_victory: [0.9, 3], fanfare_defeat: [0.9, 3], battle_loop: [1, 0], troops_march_loop: [1, 0],
    } as Record<string, [number, number]>,
  },
  power: {
    perSoldier: 1,
    perIncome: 25,
    perCastleLevel: 40,
    /** Chiffres significatifs gardés pour la puissance des autres joueurs. */
    digits: 2,
  },

  /** Bonus défensifs (multiplicateurs de force, combinés puis plafonnés). */
  defense: {
    mountain: 1.3,
    cap: 1.6,
  },

  /** Rework « routes et régiments » (docs/rework-routes.md, Paul 2026-12-14). Le réseau de routes est généré avec la
   *  carte ; au-dessus de `offroadMax` hommes, une armée suit les routes (plus court chemin, en temps de marche) ; en
   *  dessous, elle peut aller hors route. Vitesses : `speed.base` × la taille (`army.speedBySize`) × le facteur de ce
   *  qu'elle foule (`speed` ci-dessous ; hors route, aussi × le terrain). Une armée par bâtiment militaire (Paul,
   *  2026-12-15) : chaque fort et le château ont au plus une armée dehors (limite : forts + 1) ; elle porte sa bannière
   *  et libère sa place en mourant ou en entrant dans un de ses forts ou son château. Une levée envoie au moins `minArmy`
   *  hommes. Échelle des effectifs (Paul, 2026-12-15) : 1 homme vaut 5 hommes d'avant. */
  routes: {
    enabled: true,
    offroadMax: 16,
    minArmy: 10,
    speed: { road: 1, bridge: 1, ford: 0.45, off: 0.55 },
    /** Vitesse selon l'effectif : [effectif, multiplicateur de `speed.base`], interpolé. Retour de partie de Paul
     *  (2026-12-15, A3, remplace [[1, 1,7], [2, 1,5], [5, 1,2], [10, 1], [20, 0,72], [40, 0,55], [80, 0,45]]) : base
     *  plus haute (× 1,15 à 10 hommes) et pénalité de taille faible, un petit groupe reste un peu plus rapide. */
    speedBySize: [[1, 1.3], [10, 1.15], [20, 1.08], [50, 1.0], [100, 0.95], [200, 0.9]] as [number, number][],
    /** Désertion d'un fort ou d'un château au-dessus de son plafond (remplace `lieux.desertion` sur le réseau) : chaque
     *  seconde, `perSecond` des hommes en trop, au moins `min` homme ; l'excédent fond en une vingtaine de secondes. */
    desertion: { perSecond: 0.1, min: 0.5 },
    /** Fusion (Paul 2026-12-15) : deux armées d'un même royaume qui se rejoignent (l'une a reçu l'ordre de rejoindre
     *  l'autre, ou elles sont postées à moins de `at` u l'une de l'autre, au même carrefour ou village) n'en font plus
     *  qu'une : la plus grosse garde sa bannière et sa maison ; le fort ou le château de l'autre récupère sa place.
     *  Une armée dehors ne déserte pas et n'a pas de plafond, sauf `max` hommes (sécurité : au-delà, pas de fusion). */
    merge: { at: 24, max: 2000 },
    /** Ravitaillement (retour de partie de Paul, 2026-12-15, A2) : un fort ou le château envoie des renforts à une de
     *  ses armées (clic droit sur elle), même si sa propre armée est dehors ; la colonne de renfort ne compte pas comme
     *  une armée (pas de place prise), au moins `min` hommes. Elle suit l'armée (trajet recalculé), la rejoint même en
     *  bataille et fusionne avec elle ; on peut l'intercepter et la couper. Si l'armée meurt, elle rentre chez elle. */
    supply: { enabled: true, min: 3 },
    /** Ralliement des villages (retour de partie de Paul, 2026-12-15, A4 ; remplace « un village neutre le reste jusqu'à
     *  ce qu'on le prenne ») : un village neutre dont le fort ou le château le plus proche par la route (son fief) est à
     *  un royaume se rallie à lui en `seconds` s, sauf pendant qu'une armée d'un autre royaume est postée dessus (le
     *  compte s'arrête). Une armée le prend toujours aussitôt. Fort pris : ses villages redeviennent neutres, puis se
     *  rallient au nouveau maître avec ce délai. */
    villageJoin: { enabled: true, seconds: 60 },
    /** Embuscade (Paul 2026-12-15) : une armée envoyée « en embuscade » à un carrefour s'y poste au bord de la route, à
     *  `offset` u du carrefour, du côté le plus libre. Les colonnes ennemies qui passent l'ignorent (sauf celle qui la
     *  vise) ; quand une colonne ennemie qui marche a passé le carrefour sur `frac` de sa longueur, elle charge et la
     *  coupe là (`combat.cutRows`, `cutMinMen` ; sinon elle l'attaque entière). Elle n'est plus embusquée ensuite. */
    ambush: { offset: 18, frac: 0.5 },
    /** Case de l'index des tracés (u), pour trouver la route la plus proche d'un point ; une armée hors du réseau s'y
     *  raccroche au point de route le plus proche, à `snap` u au plus. */
    indexCell: 200,
    snap: 800,
    /** Génération (remplacée par `maps.<type>.routes`) : coût d'une cellule pour un tracé par terrain (sommets, lacs et
     *  rivières hors des places de pont : infranchissables), coût d'une cellule déjà en route (× `reuse`) ; part des
     *  arêtes de Gabriel hors de l'arbre couvrant ajoutées (`loops`, des boucles), jusqu'à `maxEdge` u ; une place de pont
     *  tous les `bridgeEvery` u de rivière, à `bridgeGap` u au moins d'un gué, sur la largeur de la rivière + `bridgeRadius`
     *  u (cherchée le long de la rivière par pas de `bridgeStep` u) ; chaque place de pont relie le lieu le plus proche de chaque rive, à `bridgeReach` u au plus (un gué coûte plus
     *  qu'un pont : il est lent) ; `smooth` passes de lissage du tracé. */
    gen: {
      cost: { plain: 1, forest: 1.4, mountain: 2.6, ford: 2.2, bridge: 1.2 },
      reuse: 0.35,
      loops: 0.3,
      maxEdge: 900,
      bridgeEvery: 450,
      bridgeReach: 600,
      bridgeStep: 20,
      bridgeGap: 80,
      bridgeRadius: 30,
      smooth: 2,
      /** Un carrefour à moins de `mergeBelow` u (par la route) d'un autre nœud s'y fond. */
      mergeBelow: 70,
    },
    /** Forts (à la place des villes) : `perPlayer` par joueur, chacun avec `villages` villages (au plus, entre
     *  `villageDistance` u de lui). */
    forts: { perPlayer: 1.75, villages: [2, 3] as [number, number], villageDistance: [130, 260] as [number, number] },
    /** Corps d'un régiment, pour son dessin et (plus tard) sa coupe : `width` hommes de front (√hommes / `widthDiv`, entre
     *  `width[0]` et `width[1]`), un rang tous les `rowGap` u, une file tous les `colGap` u (docs/prototypes/routes.html), `maxRows` rangs au plus (au-delà, un rang compte plus
     *  d'hommes). */
    body: { width: [2, 5] as [number, number], widthDiv: 2, rowGap: 6.2, colGap: 5.2, maxRows: 40 },
    /** Combat (étape 2 ; docs/prototypes/routes.html ; le nombre compte, Paul 2026-12-15) : au contact, chaque camp fait
     *  combattre `front` hommes, et le plus nombreux déborde : min(effectif, `front` × (effectif / effectif ennemi) ^
     *  `flank`) (la garnison d'abord, puis les armées) ; devant un fort ou un château, les murs empêchent d'encercler :
     *  `siegeFront` hommes au plus de chaque côté, le surnombre attend au pied des murs et remplace les morts ; chacun tue `kill` homme par seconde (× `garrisonMult` pour la
     *  garnison d'un fort ou d'un château jusqu'à son plafond : au-dessus, le bonus se dilue, × 1 + (`garrisonMult` − 1)
     *  × plafond / garnison ; × le terrain pour une armée). Contact : la tête d'une armée qui marche arrive à
     *  `contact` u du corps d'une armée ennemie (plus la demi-largeur de celle-ci). Village ennemi dont le fort tient :
     *  pillé, il ne produit plus pendant `pillage` s. Château pris : il devient `castleBecomes`. Pertes d'une armée :
     *  la part d'homme de chaque instant est tirée au sort (`randomLoss`), sinon deux camps égaux s'annulent. Une armée
     *  postée à `contact` u d'une bataille où se bat son camp la rejoint ; celle d'un tiers attend la fin de la bataille. */
    combat: {
      front: 8, flank: 0.4, siegeFront: 8, kill: 0.15, randomLoss: true, garrisonMult: 1.3, contact: 8, pillage: 30, castleBecomes: 'fort' as LieuKind,
      /** Flèches : un fort ou un château d'un royaume, avec une garnison, tire sur les hommes ennemis à portée (`range`
       *  u, par sorte) : min(`max`, `base` + garnison / `perMen`) flèches par seconde, chacune sur un homme tiré au sort
       *  parmi ceux à portée, en vol `flight` s, qui tue si elle touche (`hit`). */
      arrows: { range: { fort: 145, castle: 165 } as Partial<Record<LieuKind, number>>, base: 0.3, perMen: 25, max: 1.5, hit: 0.26, flight: 0.7 },
      /** Coupe (étape 3, docs/prototypes/regiments.html) : la tête d'une armée touche une colonne ennemie qui marche à
       *  plus de `cutRows` rangs de sa tête et de sa queue (chaque morceau garde au moins `cutMinMen` hommes) : l'avant
       *  continue vers sa cible, l'arrière s'arrête et se bat ; s'il gagne, il reprend la même route. */
      cutRows: 1, cutMinMen: 4,
      /** Bataille à plusieurs fronts (Paul, 2026-12-15) : chaque armée du camp qui attaque arrivée d'une autre direction
       *  (écart de plus de `sameAngle` degrés avec les fronts déjà ouverts) ouvre son front ; les armées venues du même
       *  côté se cumulent sur le même front. Le camp attaqué répartit ses hommes entre les fronts, au prorata des
       *  attaquants de chacun ; sur chaque front, hommes au contact comme d'habitude (`front`, `flank`). Attaqué par
       *  `minFronts` fronts ou plus, il est encerclé : sa force au contact × `encircled`. Devant un fort ou un château
       *  (`sieges`), chaque front a son front fixe au pied des murs (`siegeFront` de chaque côté) et la garnison se
       *  répartit de même, mais sans malus : les murs protègent de tous les côtés (`siegeEncircled`, Paul, 2026-12-16). */
      fronts: { sameAngle: 50, minFronts: 2, encircled: 0.6, siegeEncircled: 1, sieges: true },
    },
    /** Charrettes de recrues (étape 3) : un village possédé amasse ses recrues et les envoie toutes les `every` s au fort
     *  ou au château de son seigneur le plus proche par la route, à `speed` u/s (× le pont ou le gué) ; une armée ennemie
     *  dont le corps passe à moins de `pillage` u (plus sa demi-largeur) la pille et garde ses recrues. */
    carts: { every: 20, speed: 66, pillage: 12 },
    /** Ponts (étape 3) : on brûle un pont dans sa vision ; il reste fermé `burn` s, ne se rebrûle pas avant `cooldown` s
     *  (depuis l'incendie) et le joueur ne brûle plus rien pendant `playerCooldown` s. Les armées et les charrettes dont
     *  la route y passait la recalculent ; sans route, elles s'arrêtent. `enabled: false` (Paul, 2026-12-15) : on ne
     *  brûle plus les ponts (ordre refusé, bots qui ne le tentent plus). */
    bridges: { enabled: false, burn: 35, cooldown: 60, playerCooldown: 45 },
    /** Plus de gués sur le réseau (Paul, 2026-12-15) : chaque passage à gué du tracé devient un pont, de toute la
     *  largeur de l'eau (rivières et bras de mer entre les îles : les continents restent reliés), à la vitesse d'un pont ;
     *  les pierres des gués ne sont plus dessinées. */
    fordsAsBridges: true,
    /** Bot du rework (étape 4, `bots/routier.ts`), par difficulté : il envoie `margin` × les hommes qu'il faut pour
     *  prendre un lieu d'après sa simulation de l'assaut (front, garnison × `combat.garrisonMult`, flèches) ; il garde
     *  `castleKeep` de son château et `fortKeep` de ses forts ; il vise ce qui est à moins de `reach` u de marche par la
     *  route (un gué compte pour 1 / `speed.ford`) ; `squad` hommes pour prendre un village neutre ; il intercepte une
     *  armée qui vise un de ses forts ou son château avec une armée d'au moins `intercept` × ses hommes ; il brûle les
     *  ponts (`burn`) et pille les villages ennemis (`pillage`) ; il suit un royaume cible `focus` s ; pour défendre, il
     *  envoie ce qui arrive au plus `defendSlack` s après l'ennemi. */
    bots: {
      easy: { margin: 1.5, castleKeep: 0.5, fortKeep: 0.3, reach: 1400, squad: 10, intercept: 0.9, burn: false, pillage: false, focus: 90, defendSlack: 0 },
      normal: { margin: 1.25, castleKeep: 0.4, fortKeep: 0.25, reach: 1900, squad: 10, intercept: 0.6, burn: true, pillage: true, focus: 150, defendSlack: 10 },
      hard: { margin: 1.12, castleKeep: 0.35, fortKeep: 0.2, reach: 2400, squad: 10, intercept: 0.5, burn: true, pillage: true, focus: 240, defendSlack: 20 },
    } as Record<Difficulty, RouteBotLimits>,
    /** Bot du rework, réglages communs : il brûle un pont que franchira dans moins de `burnAhead` s une armée ennemie
     *  d'au moins `burnMin` hommes qui marche vers un de ses lieux ; il ne garde pas une armée postée sans ordre plus de
     *  `idleWait` s (elle rentre au plus proche de ses forts ou à son château) ; il pille un village avec une troupe de
     *  `pillageSquad` hommes au plus ; un lieu vaut `value` (fort : plus `fortVillage` par village de son fief, château :
     *  plus `castleLieu` par lieu de son maître ; `blocker` de plus par lieu qu'un fort lui cache sur la route) ; une
     *  attaque laisse au moins `survivors` de la garnison en survivants (au moins `minSurvivors`) ; un fort plein
     *  envoie son surplus (au moins `overflow` hommes) vers son lieu le plus proche des rivaux ; il rassemble au plus
     *  `gatherSeconds` s avant de lancer l'assaut d'un fort ou d'un château ; après une recherche d'attaque sans rien de
     *  faisable, il n'en refait pas avant `searchEvery` s. Une petite mission (village, pillage) ne part pas en levée s'il
     *  ne reste que `reserveSlots` bâtiments militaires sans armée dehors (dès qu'il en a deux), ni pendant un
     *  rassemblement ; une vague décidée compte comme en route pendant `waveSeconds` s ; un rassemblement se prolonge
     *  tant que des vagues arrivent, `gatherMax` s au plus, et son lieu n'envoie pas de vague à un autre pendant
     *  `rallyMemory` s ; l'assaut prêt dont le lieu de rassemblement a son armée dehors la rappelle (une fois toutes les
     *  `freeEvery` s). Toutes les `retargetEvery` s, il revérifie la cible de chacune de ses armées (déjà prise, plus
     *  prenable, en feu, en paix, plus de route, déjà visée par une autre de ses armées plus proche) et la réaffecte. */
    bot: {
      burnAhead: 40, burnMin: 8, idleWait: 6, pillageSquad: 10,
      value: { village: 1, pillage: 0.4, fort: 2.5, fortVillage: 0.6, castle: 4, castleLieu: 0.6, blocker: 0.5 },
      survivors: 0.25, minSurvivors: 3, overflow: 6, gatherSeconds: 90, searchEvery: 2, reserveSlots: 1, waveSeconds: 20, freeEvery: 10, gatherMax: 180, rallyMemory: 120, retargetEvery: 2,
      /** Rassemblement sur un carrefour (Paul, 2026-12-15) : les armées attendent postées (elles ne désertent pas) sur un
       *  carrefour ou un village (sans garnison, on s'y poste sans y toucher) à `gap` à `maxFrom` u de route de la cible, hors de portée des flèches de tout fort ou château qui
       *  n'est pas à soi (+ `arrowMargin` u), parmi ceux dont le détour (route depuis son fort le plus proche + route
       *  jusqu'à la cible) dépasse le meilleur de `slack` au plus ; le plus proche de la cible. Postées à `at` u du
       *  carrefour au plus, elles comptent comme arrivées. Sans tel carrefour : rassemblement dans un fort, comme avant. */
      field: { enabled: true, gap: 0, maxFrom: 900, arrowMargin: 40, slack: 1.25, at: 30 },
      /** Pince (Paul, 2026-12-15, bataille à plusieurs fronts) : contre une cible qui demande au moins `minNeed` hommes,
       *  le rassemblement sur un carrefour se fait sur deux carrefours dont les routes entrent dans la cible par deux
       *  routes différentes (le second au plus `slack` × le meilleur détour, à au moins `apart` u du premier) ; chaque
       *  vague va au moins garni ; l'assaut part des deux à la fois. */
      pincer: { enabled: true, minNeed: 30, slack: 1.6, apart: 120 },
      /** Ravitaillement (A2) : toutes les `every` s, une armée qui assiège un fort ou un château, ou se bat depuis au
       *  moins `battleSec` s, reçoit des renforts de ses forts et château à moins de `maxSec` s de marche, si son camp
       *  a au moins `notLosing` × les hommes d'en face : `share` de leur garnison au-dessus de `keep` hommes, au moins
       *  `min` ; pas plus d'une colonne en route par armée. */
      supply: { enabled: true, every: 8, battleSec: 10, maxSec: 35, notLosing: 0.7, share: 0.6, keep: 8, min: 6 },
      /** Embuscade (Paul, 2026-12-15) : contre une armée ennemie d'au moins `minFoe` hommes qui marche vers son château
       *  (ou, toutes les `guardEvery` s, qui se tient à moins de `watch` u de lui), une armée dehors (ou levée d'un autre
       *  fort) d'au moins `share` × l'ennemie se poste en embuscade sur sa route vers le château, au carrefour le plus
       *  proche du château qu'elle atteint `lead` s avant l'ennemie ; une seule à la fois. Elle coupe l'arrière, et
       *  l'avant arrive seul au pied des murs. Postée sans charger, elle rentre après `keep` s. */
      ambush: { enabled: true, minFoe: 30, share: 0.3, lead: 2, keep: 90, watch: 900, guardEvery: 10 },
      /** Portée d'attaque (Paul, 2026-12-15 : « trop loin » en fin de partie) : `bots.<difficulté>.reach` u de route,
       *  × (1 + `perMin` par minute après `from` s), sans limite après `freeAt` s. */
      reachGrow: { from: 300, perMin: 0.1, freeAt: 900 },
      /** Décapitation (Paul, 2026-12-15 : un royaume ne tombe qu'avec son château). À chaque recherche, le château
       *  ennemi à portée le moins cher (hommes pour le prendre, plus ceux des forts qui bloquent sa route, × le temps de
       *  marche) est le château visé ; s'il peut réunir de quoi le prendre, ce château (ou le premier fort qui barre sa
       *  route) passe avant toute autre cible. Après `from` s, un fort n'est attaqué que s'il barre la route du château
       *  visé ou s'il est à moins de `guard` u de route de son propre château.
       *  Rang : dans les `top` premiers royaumes (par lieux), posture offensive : pas d'interception pour un fort, et il
       *  ne défend que son château et ses forts à moins de `guard` u de route de lui.
       *  Défense d'un fort : seulement contre au moins `minThreat` hommes, si ce qui manque coûte moins que `defendRatio`
       *  × ce qu'il perdrait (sa garnison et les hommes pour le reprendre), et pas plus d'un ordre par lieu toutes les
       *  `defendEvery` s.
       *  Fort pris : il le garde (le défend) s'il a au moins `keepFief` villages ou s'il est près de son château ; sinon,
       *  ou s'il barrait la route du château visé, il continue en n'y laissant que `leave` hommes environ, et ne le
       *  défend plus. Un fort sans valeur perdu depuis moins de `retakeWait` s n'est pas repris. */
      decap: { enabled: true, from: 900, top: 3, guard: 700, minThreat: 12, defendRatio: 1, defendEvery: 15, keepFief: 3, leave: 5, retakeWait: 300 },
    },
    /** Dessin (client ; docs/prototypes/routes.html) : chaussée (`width` u, `fill`), bord (`edge`), pointillé central ;
     *  pont (tablier `bridgeWidth` u, dépassant de `bridgeOver` u sur chaque rive, planches tous les `plank` u) ; gué
     *  (lit clair, pierres tous les `stoneEvery` u) ; trajets des armées (pixels à l'écran) et aperçu d'un ordre. */
    look: {
      width: 14, fill: 0xd6c49c, edgeWidth: 19, edge: 0x8a6a44, edgeAlpha: 0.55, centerWidth: 1.5, center: 0xb59a6a, dash: 6, gap: 8,
      bridgeWidth: 24, bridgeOver: 12, plank: 6, deck: 0x8a6a44, plankLine: 0x6d5232, rail: 0x4e3a24,
      fordWidth: 16, fordBed: 0xc8b996, stoneEvery: 11, stone: [5, 3.2] as [number, number], stoneColor: 0xa99c7f,
      routeWidthPx: 2.5, routeDashPx: 4, routeGapPx: 8, routeDotPx: 4, routeAlpha: 0.55, routeAlphaChosen: 0.85,
      /** Ravitaillement : trajet d'une colonne de renfort (largeur × `supplyWidth`, tirets courts), bannière × `supplyFlag`. */
      supplyWidth: 0.45, supplyDashPx: 2, supplyGapPx: 5, supplyFlag: 0.7,
      previewWidthPx: 3.5, previewDashPx: 9, previewGapPx: 6,
      /** Bataille à plusieurs fronts : une flèche par front, de `out` px au-delà du nuage de bataille jusqu'à `in` × son
       *  rayon, trait de `width` px cerné d'encre, pointe de `head` px, opacité `alpha` ; elle bat de ± `pulse` si l'ennemi
       *  est encerclé ; la poussière de la bataille y est plus légère (`dust`, 0,5 d'ordinaire). */
      fronts: { out: 34, in: 1.05, width: 2.5, head: 11, alpha: 0.85, pulse: 0.06, dust: 0.22 },
      /** Un clic droit à moins de ce rayon (pixels à l'écran) d'un carrefour le vise ; plus loin, le point du terrain. */
      nodePickPx: 14,
      /** Combat (étape 2) : flèche (`arrowLen` u, partie de `arrowTop` u au-dessus du fort, arc de `arrowArc` u),
       *  flammes et fumée d'un village pillé, réticule rouge sur mes lieux visés, portée de tir et fief du fort choisi ;
       *  épaisseurs en pixels, de loin comme au zoom `minZoom`. */
      /** Étape 3 : un clic droit à moins de `bridgePickPx` pixels d'un pont le vise ; pont brûlé (tablier `burnt`,
       *  flammes) ; charrette (`cart` u de long, bois `cartWood`, roues `cartWheel`, cheval `cartHorse`). */
      bridgePickPx: 16, burnt: 0x3d3026, cart: 14, cartWood: 0x7a5a36, cartWheel: 0x3a2f22, cartHorse: 0x6b4a2e,
      /** Une armée par fort ou château (Paul, 2026-12-15) : sa bannière flotte au faîte du donjon, à la place du fanion
       *  du dessin, × `flagScale` celle d'un régiment ; déserteurs (au plus `max` à l'écran, `speed` u/s, s'effacent en
       *  `seconds` s). */
      army: {
        flagScale: 1.4, desert: { max: 300, speed: 26, seconds: 3.5, color: 0x9a9184 },
        /** Traces d'une armée lente (Paul, 2026-12-15) : toutes les `every` s, au gué un rond dans l'eau (`ford`, qui
         *  s'élargit de `rippleSpeed` u/s), hors route deux empreintes (`dust`) ; elles s'effacent en `seconds` s, `max`
         *  à l'écran. Son pas y est plus court et plus lent (× la vitesse du tronçon, `routes.speed`). */
        trace: { every: 0.3, seconds: 3, max: 400, rippleSpeed: 7, ford: 0xe8f4f8, dust: 0x6b5236 },
      },
      /** Village dont le fort ou le château est plein (il ne produit rien) : dessiné en `color`, opacité `alpha`. */
      /** Village à moi dont le fort ou le château est plein (A4, remplace le grisage) : une charrette arrêtée à côté de
       *  lui (`dx`, `dy` × son rayon, × `scale` une charrette), vue de moi seul. Village neutre qui se rallie : sa
       *  couleur passe du neutre à celle du royaume, et un arc fin (`joinRing` u au-delà de son rayon) se remplit. */
      waitCart: { dx: 1.2, dy: 0.5, scale: 0.8, alpha: 0.85 },
      joinRing: 9,
      fx: { arrowLen: 10, arrowTop: 26, arrowArc: 55, flame: 0xf59628, smoke: 0x5a5048, reticle: 0xc81e1e, range: 0x2a58a8, fief: 0xf2c84a, minZoom: 0.4 },
    },
  },

  /** Refonte « Lieux, colonnes et châteaux » (docs/rework.md). Une seule ressource : les hommes. Chaque lieu garde
   *  ses hommes, en produit tout seul jusqu'à son plafond et les envoie en colonnes ; une colonne ne se bat qu'à
   *  l'arrivée, ou contre une colonne ennemie qu'elle vise. Valeurs de départ, à régler. Le rayon (dessin, contact) et
   *  la vision de chaque sorte sont dans `buildings`. */
  lieux: {
    /** Par sorte : production (hommes/s, avant le facteur de fertilité ; 0 : ne produit pas), plafond (la production
     *  s'arrête au-delà ; un renfort peut le dépasser), garnison d'un lieu neutre (fixe, ne grossit pas), défense de base
     *  de la garnison, rayon d'influence (territoire). */
    kinds: {
      village: { production: 0.065, cap: 12, neutral: 2, defense: 1, influence: 250, slots: 0 },
      bourg: { production: 0.8, cap: 100, neutral: 25, defense: 1.1, influence: 320, slots: 1 },
      ville: { production: 1.2, cap: 160, neutral: 40, defense: 1.25, influence: 400, slots: 1 },
      /** Fort (rework routes) : ne produit rien, stocke (plafond, désertion au-dessus) ; ses villages le nourrissent. */
      fort: { production: 0, cap: 60, neutral: 8, defense: 1.25, influence: 400, slots: 0 },
      castle: { production: 0.3, cap: 50, neutral: 0, defense: 1.5, influence: 520, slots: 2 },
    } as Record<LieuKind, LieuStats>,
    /** Hommes du château de départ. */
    startGarrison: 20,
    /** Influence d'un château (jouabilité, point 1b) : `base` + `perLieu` par lieu de son maître (châteaux
     *  compris), au plus `kinds.castle.influence`. Un royaume qui s'étend voit ses châteaux couvrir plus loin. */
    castleInfluence: { base: 300, perLieu: 20 },
    /** Interrupteurs `enabled` (rallye des villages, encerclement, désertion, remparts, caserne, mur, ban, engin,
     *  diplomatie) : toujours vrais dans la partie normale ; une partie personnalisée peut couper un système. */
    /** Encerclement (jouabilité 2a) : un lieu dont la zone ne touche que des terres ennemies ne recrute plus et perd un
     *  homme toutes les `lossEvery` s ; les colonnes de son maître n'y entrent plus ; vide, il passe au royaume autour. */
    encircle: { enabled: false, lossEvery: 3 },
    /** Villages qui suivent leur seigneur (Paul, 2026-12-12) : un lieu de sorte `kinds` qui appartient à un royaume ne
     *  se prend plus en bataille (levée, ban et colonne refusés). Il suit le royaume dont un bourg, une ville ou un château
     *  (pas un autre village) a l'influence la plus forte sur lui, par le terrain : quand un royaume qui
     *  n'est ni son allié ni en paix avec lui le dépasse pendant `delay` s, le village passe à lui, vide, et sa garnison
     *  rentre en colonne au plus proche des lieux de son ancien maître. Un village neutre se prend encore par bataille.
     *  Pas pendant la trêve. Recalculé une fois par seconde. */
    rally: { enabled: false, kinds: ['village'] as LieuKind[], delay: 10 },
    /** Mur de frontière (décision de Paul, 2026-12-12 ; remplace la palissade et la tour de guet). On le peint le long de
     *  sa frontière d'influence : des cases du territoire (50 u) à soi qui touchent par un côté une terre qui n'est pas à
     *  soi, d'un seul tenant, de `minCells` à `maxCells` cases, pas déjà murées. Prix : `menPerCell` hommes par case,
     *  pris dans ses lieux hors bataille à moins de `payReach` u du mur, du plus proche au plus lointain. `buildSeconds` s
     *  de chantier sans effet. Achevé : personne ne le franchit, ni son maître ni ses alliés (leurs chemins le
     *  contournent, une colonne sans autre chemin rentre au plus proche des siens), et l'influence des autres royaumes
     *  ne passe pas ses cases (ce qui est derrière reste à son maître). Une colonne d'un autre royaume qui l'atteint
     *  ouvre une brèche : la case touchée et ses voisines murées (`breachRadius`), chacune de solidité `solidity` × son
     *  prix ; `breachRate` points par seconde, un homme perdu par point. Les chemins des autres le comptent comme
     *  `enemyPathSeconds` s de marche (ils le contournent si c'est plus court). Son maître le rase quand il veut,
     *  gratuitement. Une case qui n'est plus à son maître s'écroule. Les cellules de navigation bloquées : celles qui
     *  touchent une case murée agrandie de `navPad` u (pas de fente en diagonale). `brush` : rayon du pinceau (u).
     *  `smallAvoid` (P1, décision de Paul du 2026-12-14) : une colonne trop petite pour percer le mur là où elle le
     *  toucherait (ses hommes ne dépassent pas les points de la brèche) le compte comme infranchissable : elle le
     *  contourne, sinon elle s'arrête à son pied et cherche de nouveau un chemin toutes les `stopRepath` s. */
    wall: { enabled: false, menPerCell: 5, minCells: 2, maxCells: 24, payReach: 900, buildSeconds: 30, solidity: 4, breachRate: 3, breachRadius: 1, enemyPathSeconds: 60, navPad: 10, brush: 70, smallAvoid: true, stopRepath: 5 },
    /** Murs des bots, après la trêve (P2, décision de Paul du 2026-12-14 : murer avant de tomber, pas pendant) : quand
     *  ils n'ont perdu aucun lieu depuis `calmSeconds` s, face à un voisin qui a au moins `threat` fois leurs lieux et
     *  dont les terres touchent leur frontière à moins de `guard` u d'une de leurs villes ou d'un de leurs châteaux. Ils
     *  murent ce tronçon seulement, `maxCells` cases au plus, `perLieu` cases murées par lieu tenu en tout, et seulement
     *  s'ils ont `keep` fois le prix en hommes dans les lieux qui paient. */
    botWall: { threat: 1.2, calmSeconds: 60, guard: 400, maxCells: 12, perLieu: 1, keep: 2 },
    /** Ban (jouabilité 2b) : toutes les `every` s (le premier à la fin de la trêve), un château libre lève une colonne de
     *  `men` hommes qui ne sortent d'aucune garnison. Elle ne vise qu'un lieu neutre ou ennemi et se disperse
     *  `afterArrival` s après son arrivée devant lui, ou `lifeMax` s après son départ ; si elle prend le lieu, ses
     *  survivants y restent en garnison. Vue de tous et annoncée. */
    ban: { enabled: false, every: 240, men: 100, afterArrival: 90, lifeMax: 150 },
    /** Ban des bots (jouabilité 2b) : dès qu'il est prêt, depuis leur château libre le plus proche, vers le lieu le plus
     *  prenable à leur portée que le ban suffit à prendre (estimation comme une attaque, colonnes en route déduites) ;
     *  un lieu déjà attaqué sans succès compte × `triedBias`. */
    botBan: { triedBias: 0.5 },
    /** Facteur de production selon la fertilité du sol, en ligne droite : `fertility.min` → [0], `fertility.max` → [1]. */
    fertilityFactor: [0.8, 1.25] as [number, number],
    /** Défense d'une garnison : base × remparts, au plus N. Les colonnes gardent les effets de position (`defense`,
     *  `battle.fordMult`), la garnison non. */
    defenseCap: 2,
    /** Lieux neutres : N par joueur, à `spacing` u au moins les uns des autres et des châteaux, à `edge` u du bord,
     *  sur la terre reliée aux départs ; répartition des tailles. `start.villages` villages près de chaque départ (entre
     *  `start.distance` u, plus près de lui que de tout autre départ de `start.margin` u) : le début est le même pour tous.
     *  Les villes vont de préférence entre deux royaumes et près des passages (gués, cols), à `passageReach` u au plus. */
    perPlayer: 9,
    spacing: 250,
    edge: 150,
    mix: { village: 0.6, bourg: 0, ville: 0.4 },
    start: { villages: 3, distance: [300, 480] as [number, number], margin: 120 },
    passageReach: 220,
    /** Interception : pas (u) entre les points essayés le long de la route de la colonne visée. */
    interceptStep: 40,
    /** Candidats tirés pour chaque lieu posé (le mieux placé l'emporte). */
    candidates: 60,
    /** Aménagements (étape 3), payés en hommes pris dans la garnison du lieu, actifs après `buildSeconds` s de
     *  chantier. Un par emplacement (`kinds.*.slots`), une seule fois chaque sorte par lieu ; un nouvel aménagement
     *  remplace l'ancien. Remparts : niveaux 1 puis 2 (coût et défense de chaque niveau ; la défense du lieu reste
     *  plafonnée à `defenseCap`). Caserne : production × `production` (la tour de guet a été retirée, Paul 2026-12-12). Un lieu pris perd un niveau de
     *  chaque aménagement (un chantier en cours est perdu). */
    structures: {
      buildSeconds: 20,
      remparts: { enabled: false, cost: [30, 60], defense: [1.3, 1.6] },
      caserne: { enabled: false, cost: 40, production: 1.5 },
    },
    /** Nouveau château (Paul, 2026-12-11) : après la trêve, un lieu de `kinds` (une ville depuis le 2026-12-14) devient un château.
     *  Coût pris dans sa garnison : `cost` + `perCastle` par château déjà tenu en plus du premier ; `buildSeconds` s de
     *  chantier (le lieu reste ce qu'il est ; pris avant la fin, le chantier est perdu). Un royaume qui n'a plus de
     *  château est éliminé : protéger ses arrières a un prix.
     *  D2 (Paul, 2026-12-11 ; adouci à 20 et 90 s le même jour) : + `perLost` par château perdu depuis le début de la partie, et aucun nouveau château
     *  pendant `lostWait` s après en avoir perdu un. */
    raise: { cost: 120, perCastle: 80, perLost: 20, lostWait: 90, buildSeconds: 60, kinds: ['ville'] as LieuKind[] },
    /** Château pris (Paul, 2026-12-11, piste a) : il devient un lieu de sorte `becomes` et ne garde que son meilleur
     *  aménagement (après la perte d'un niveau). Pour tenir plusieurs châteaux, il faut les élever (`raise`). */
    castleTaken: { becomes: 'ville' as LieuKind },
    /** Un royaume tombé (dernier château pris) se partage (proposition 1 de Paul, 2026-12-14, qui remplace « celui qui
     *  prend le dernier château reçoit tous ses lieux ») : `split`, chaque ville ou château du perdant va au royaume
     *  dont une ville ou un château a l'influence la plus forte sur lui, puis chaque village à qui le tient ; sans
     *  influence, il redevient neutre (garnison d'un neutre de sa sorte). Sans `split` : tout à celui qui l'a pris. */
    fall: { split: true },
    /** Désertion (Paul, 2026-12-11, changement 2) : hors bataille, un lieu possédé au-dessus de son plafond perd chaque
     *  seconde `perSecond` des hommes en trop (un renfort peut toujours dépasser le plafond, mais n'y reste pas). */
    desertion: { enabled: true, perSecond: 0.01 },
    /** Trahison (Paul, 2026-12-12 : la rompre doit coûter et durer) : qui rompt un pacte de non-agression porte la marque
     *  du traître pendant `seconds` s : tous ses lieux recrutent × `recruitMult`, et chacun perd tout de suite `loss` de sa
     *  garnison. Visible de tous (garnisons grisées, marque sur le blason). */
    betrayal: { seconds: 240, recruitMult: 0.5, loss: 0 },
    /** Engin de siège (étape 4) : bâti dans un château à partir de `from` s de jeu (`cost` hommes de la garnison,
     *  `buildSeconds` s), un par château à la fois. Il part avec une colonne levée depuis ce château, si on le demande,
     *  et la ralentit (× `slow`). Visible de tous. À l'arrivée sur un lieu ennemi ou neutre, il abat tous ses remparts
     *  et tue `kill` de sa garnison avant la bataille, puis il est consommé ; détruit si sa colonne périt. */
    engine: { enabled: false, from: 600, cost: 80, buildSeconds: 45, slow: 0.6, kill: 0.3 },
    /** Diplomatie (étape 4) : pacte de non-agression de `napSeconds` s (renouvelable, il expire seul), propositions
     *  valables `offerSeconds` s. Les alliances sont supprimées (Paul, 2026-12-12) : seul le pacte reste. */
    diplomacy: { enabled: true, napSeconds: 300, offerSeconds: 60 },
    /** L'accéléré de fin de partie (étape 5) : une image toutes les `every` s de jeu (maître de chaque lieu, territoire
     *  avec une case sur `stride`), rejouées en `seconds` s environ. */
    replay: { every: 5, seconds: 20, stride: 2 },
    /** Interface seulement (passage UI, aucune règle) : un royaume est marqué « En guerre » avec moi si l'un de nous a
     *  attaqué l'autre depuis moins de `warSeconds` s ; liseré de relation sur la carte (pixels à l'écran : épaisseur,
     *  tiret, vide) ; annonce d'une proposition reçue affichée `offerToastSeconds` s au plus. */
    /** Menaces sur mes lieux (client, affichage seulement : rien que ce qu'on voit). Une colonne ennemie vue menace un de
     *  mes lieux si elle l'attaque, ou si elle marche vers lui (cap mesuré sur `headingSeconds` s, à `coneDeg` degrés
     *  près ou en le frôlant) et l'atteint en `seconds` s au plus à son allure, ou si, arrêtée, elle est à moins de
     *  `near` u. Allure en dessous de `minSpeed` u/s : arrêtée. */
    threat: { seconds: 60, coneDeg: 20, near: 220, headingSeconds: 2, minSpeed: 4 },
    /** Lieux dessinés (images de `client/public/lieux/`, affichage seulement) : plus grande dimension de l'image en
     *  rayons du lieu, par sorte, et point d'ancrage vertical (0 en haut, 1 en bas) posé sur le centre du lieu ; halo d'encre dessous (taille,
     *  décalage vers le bas en part de l'image, opacité) pour détacher le lieu du terrain. */
    /** Lieux dessinés à l'encre (client, `render/lieuInk.ts`) : épaisseurs du trait (unités), trait fin du détail (au
     *  moins 0,6 px d'écran) et son opacité, zoom à partir duquel le détail fin est tracé. */
    ink: { line: 2.4, thin: 1.4, hair: 0.8, hairAlpha: 0.55, fineZoom: 0.35 },
    sprites: { enabled: false, castle: 3.2, village: 2.6, bourg: 2.8, ville: 3.2, anchorY: 0.6, haloScale: 1.1, haloDrop: 0.02, haloAlpha: 0.55 },
    /** Réservoirs (affichage seulement) : repérer d'un coup d'œil ses lieux les plus pleins. Sous chacun de ses lieux qui a au
     *  moins `markFrom` hommes, une tache de sa couleur qui dépasse le lieu de `markPer` u par racine d'homme (au plus
     *  `markMax` u, opacité `markAlpha`) ; chiffre de garnison agrandi d'un point par `labelStep` hommes (au plus
     *  `labelMax` points de plus) ; liste « Mes réservoirs » (touche R) de `listMax` lieux au plus. */
    reservoir: { markFrom: 4, markPer: 3.6, markMax: 44, markAlpha: 0.3, labelStep: 20, labelMax: 6, listMax: 40 },
    ui: { warSeconds: 180, relationPx: 4, relationDash: 10, relationGap: 7, warTickLen: 11, warTickGap: 9, warTickPx: 2.2, offerToastSeconds: 20 },
    /** Zone de clic d'un lieu (client, pixels d'écran) : son disque, au moins `minRadius` px, plus `tolerance` px autour ;
     *  et sa pastille de garnison, dessinée dessous (± `labelHalfWidth` px, jusqu'à `labelBelow` px sous le lieu). */
    pick: { minRadius: 14, tolerance: 8, labelHalfWidth: 24, labelBelow: 32 },
    /** Observation d'une partie personnalisée (client seulement, sans effet sur la partie) : vitesses proposées
     *  (0 : pause) ; panneau Stats rafraîchi toutes les `statsEvery` ms, recrues par minute mesurées sur les
     *  `rateWindow` dernières s de partie ; calques : trait de `linePx` px d'écran, cercles d'influence à `influenceAlpha`,
     *  lavis de la portée des bots à `reachAlpha`. */
    observe: { speeds: [0, 1, 2, 4, 8, 16], statsEvery: 500, rateWindow: 60, linePx: 2, influenceAlpha: 0.55, reachAlpha: 0.12 },
    /** Dessin des routes (client) : axe des bandes de route simplifié (écart toléré `simplify` cellule) puis lissé
     *  `smooth` fois (Chaikin) ; bouts de moins de `minCells` cellules non dessinés. */
    roadDraw: { smooth: 3, minCells: 3, simplify: 0.9 },
    /** Trêve du début (s), après le placement : seuls les lieux neutres sont attaquables. */
    truce: 150,
    /** Trêve des châteaux (Paul, 2026-12-11) : jusqu'à `castleTruce` s de partie, aucun château d'un royaume n'est
     *  attaquable (ni levée, ni ban, ni chute par encerclement) ; les autres lieux le sont dès la fin de `truce`.
     *  360 → 480 s le 2026-12-16 (Paul : parties trop courtes après le ralliement des villages). */
    castleTruce: 480,
    /** Placement (jouabilité, point 1) : `seconds` s avant la partie, carte entière visible, rien ne bouge. On choisit
     *  un emplacement parmi ceux de N + `extraSpots` joueurs (chacun avec ses villages de départ ; sans eux, écarté s'il
     *  en reste au moins N) ; on peut changer d'avis. À la fin, qui n'a pas choisi reçoit le meilleur emplacement restant : score = fertilité + `waterBonus` si
     *  l'eau est à moins de `waterReach` u + `lieuBonus` par lieu neutre à moins de `near` u. Les bots choisissent un à
     *  un, à un moment tiré dans `botDelay` s, le meilleur restant selon le même score plus un goût personnel (au plus
     *  `botTaste`). Infos au survol : lieux à moins de `near` u, distance à l'eau et au gué (jusqu'à `infoReach` u). */
    placement: { seconds: 20, extraSpots: 4, near: 650, waterReach: 400, waterBonus: 0.25, lieuBonus: 0.03, botDelay: [3, 15] as [number, number], botTaste: 0.15, infoReach: 1500 },
    /** Limite de sécurité des mesures (`npm run sim`) : arrêt à N min, classement par nombre de lieux. */
    safetyMinutes: 45,
    /** Pourcentages d'envoi proposés en raccourci (touches 1 à 4 ; les bots s'en tiennent aux mêmes). Le joueur peut
     *  aussi choisir toute part de 1 à 100 % (curseur, Maj + molette). */
    sendPercents: [25, 50, 75, 100],
    /** Envoi (client) : pas de Maj + molette, en points de pourcentage ; choix de tous ses lieux d'une ou plusieurs sortes
     *  (bouton ou touche ; Maj ajoute la sorte au choix, ou l'en retire si tous y sont déjà). Point 3 : une part par
     *  sorte dans le panneau « Envoi » ; jusqu'à `maxTargets` cibles (Maj + clic droit), réparties selon `split` par
     *  défaut (`shares` : parts réglables, égales au départ ; `nearest` : chaque source à la cible la plus proche). */
    send: {
      wheelStep: 5,
      maxTargets: 3,
      split: 'shares' as 'shares' | 'nearest',
      groups: [
        { name: 'Villages', key: 'KeyX', kinds: ['village'] },
        { name: 'Villes', key: 'KeyC', kinds: ['bourg', 'ville'] },
        { name: 'Châteaux', key: 'KeyB', kinds: ['castle'] },
      ],
    },
    /** Guide du début (client) : les `count` neutres les plus faciles à moins de `reach` u du château sont mis en
     *  évidence avec la consigne, jusqu'à `count` lieux pris ou `seconds` s de jeu. */
    guide: { count: 3, reach: 700, seconds: 240 },
    /** Bots (bots/seigneur.ts) : supériorité exigée (force envoyée ≥ margin × défense estimée), part des hommes gardée
     *  dans chaque lieu (`castleKeep` au château), portée d'une attaque depuis le lieu source (u), lieux du leader
     *  préférés (score × `leaderBias`, plus petit = plus prioritaire) quand il tient `leaderAbove` × la moyenne des lieux
     *  ou plus. Rythme, attention et délais de réaction : `bots.human`. */
    bots: {
      easy: { margin: 1.6, keep: 0.4, castleKeep: 0.5, reach: 900, leaderBias: 0.85, worksEvery: 60, sources: 3, focus: 60, engines: false, diploEvery: 60, betray: 0, gatherSeconds: 40, grandKeep: 0.4, grandEvery: 180 },
      normal: { margin: 1.3, keep: 0.3, castleKeep: 0.4, reach: 1100, leaderBias: 0.7, worksEvery: 30, sources: 5, focus: 150, engines: true, diploEvery: 30, betray: 0.15, gatherSeconds: 60, grandKeep: 0.25, grandEvery: 90 },
      hard: { margin: 1.15, keep: 0.25, castleKeep: 0.35, reach: 1300, leaderBias: 0.6, worksEvery: 20, sources: 6, focus: 240, engines: true, diploEvery: 20, betray: 0.3, gatherSeconds: 75, grandKeep: 0.2, grandEvery: 60 },
    } as Record<Difficulty, LieuBotLimits>,
    /** Grande levée des bots contre un château ennemi (par difficulté dans `bots`) : au plus une toutes les `grandEvery`
     *  s, essayée avant les chantiers et l'attaque ordinaire, qui ne choisit presque jamais un château plein.
     *  Changement A (Paul, 2026-12-11) : rassemblement d'abord. Tous les lieux libres à moins de `gatherSeconds` s de
     *  marche (ligne droite à `speed.base`) du lieu de rassemblement (notre lieu le plus proche du château, à `reach`)
     *  y envoient leurs hommes (part gardée `grandKeep`, `castleKeep` aux châteaux), en vagues toutes les `step` s, les
     *  plus loin d'abord, pour arriver ensemble ; puis le lieu de rassemblement lance tout (il garde `keep` × son
     *  plafond), avec son engin si c'est un château qui en a un de prêt. On ne rassemble et ne lance que le besoin ×
     *  `surplus` (les sources les plus proches d'abord) : le reste déserterait dans le lieu pris. Abandon si tout n'est
     *  pas arrivé `wait` s après l'arrivée prévue de la dernière vague, ou s'il manque plus que (1 − `launch`) du
     *  besoin (qui compte déjà la marge `margin`). Lieu de rassemblement (2026-12-14, demande de Paul) : la ville ou le
     *  château le plus proche du château visé, s'il en est à `cityExtra` u au plus de plus que notre lieu le plus proche
     *  (un village déserte au-delà de 60 hommes, une ville de 160, un château de 250) ; sinon ce lieu. */
    botGather: { step: 10, wait: 30, surplus: 1.25, launch: 0.85, cityExtra: 600 },
    /** Bots, étape 4 (par difficulté dans `bots` : `sources`, `focus`, `engines`, `diploEvery`, `betray`).
     *  - Une levée part des `sources` lieux libres les plus proches de la cible au plus.
     *  - Cible : le leader s'il est à portée, sinon le royaume de leur première attaque contre un royaume, devient leur
     *    cible pendant `focus` s (ses lieux : score × `focusBias`, son château × `castleBias` en plus) ; un lieu manqué
     *    `tries` fois est laissé `triesReset` s. Un royaume tombé à `finishAt` lieux ou moins après en avoir tenu le double :
     *    ses lieux × `finishBias` (on achève).
     *  - Engins (si `engines`) : bâtis dans un château à l'arrière du front quand il garde `botWorks.spare` × son
     *    plafond ; emmenés contre un lieu de défense `engineDefense` ou plus (remparts, château) quand l'engin fait gagner
     *    au moins `engineGain` × les hommes nécessaires.
     *  - Diplomatie, une décision au plus toutes les `diploEvery` s : ils refusent tout du leader et des royaumes à
     *    `trust` trahisons ou plus ; acceptent un pacte de non-agression d'un royaume qui n'est pas leur cible, et une
     *    alliance s'il y a un leader qui n'est ni eux ni l'autre ; proposent un pacte de non-agression à un voisin (lieu à
     *    moins de `napReach` u) qui n'est pas leur cible, `maxNaps` à la fois, et l'alliance au plus fort voisin du leader
     *    quand il y en a un. Plus de pacte de non-agression (ni proposé ni accepté) quand il ne reste
     *    plus que `napAlive` royaumes ou moins après des éliminations : la fin se joue. Trahison : un allié ou un partenaire devenu leader, avec `betrayAbove` × nos lieux ou
     *    plus, est trahi avec la probabilité `betray` à chaque décision.
     *  - Pactes (Paul, 2026-12-15 : trop de pactes) : `maxNaps` pacte actif au plus, en proposant comme en acceptant ;
     *    jamais avec le leader ni avec un voisin direct (lieu à moins de `napReach` u) qui a moins de lieux qu'eux ; pas
     *    de nouveau pacte avec le même royaume pendant `napCooldown` s après la fin du précédent (un pacte dure
     *    `diplomacy.napSeconds`) ; un partenaire qui masse au moins `napBreakMen` hommes devant leur château (à moins de
     *    `botThreat.radius` u, plus de `botThreat.ratio` × sa garnison) voit son pacte rompu. */
    botDiplo: { focusBias: 0.6, castleBias: 0.5, lastCastleBias: 0.4, finishAt: 3, finishBias: 0.5, betrayAbove: 1.5, tries: 3, triesReset: 180, engineDefense: 1.25, engineGain: 0.25, trust: 2, napReach: 1000, maxNaps: 1, napAlive: 6, napCooldown: 240, napBreakMen: 40 },
    /** Nouveau château des bots (Paul, 2026-12-11) : à partir de `minLieux` lieux ils veulent un second château, puis
     *  un de plus tous les `perLieux` lieux ; ils élèvent le bourg ou la ville la plus loin du front qui a les hommes
     *  (ordre de chantier, même rythme que les autres). Le dernier château d'un rival compte × `botDiplo.lastCastleBias`
     *  dans le choix de leurs cibles (il vaut tout son royaume). */
    botRaise: { minLieux: 8, perLieux: 10 },
    /** Fin de partie des bots (audit du 2026-12-12) : quand il ne reste que `alive` royaumes ou moins, leur portée contre
     *  un château (grande levée et rassemblement) vaut `reachMult` × `bots.<difficulté>.reach` : ils vont chercher le
     *  dernier château d'un rival même loin (sur une autre île), au lieu d'y renoncer. */
    botFinish: { alive: 3, reachMult: 3 },
    /** Chantiers des bots (étape 3), un ordre au plus toutes les `worksEvery` s (par difficulté), après la trêve, et
     *  seulement si le lieu garde ensuite `spare` × son plafond. Un lieu est « au front » si un lieu d'un autre royaume
     *  est à moins de `front` u, ou un gué à moins de `fordNear` u : remparts (niveau 2 au château). Un lieu « à
     *  l'arrière » (aucun lieu d'un autre royaume à moins de `back` u), château, ville ou bourg : caserne. */
    botWorks: { front: 700, fordNear: 180, back: 1000, spare: 0.3 },
    leaderAbove: 1.5,
    /** Regroupement : un lieu plein à `regroupAt` × son plafond, sans cible à portée, envoie `regroupPct` % vers le
     *  lieu des siens le plus proche de l'ennemi. */
    regroupAt: 0.9,
    regroupPct: 50,
    /** Débordement des bots (audit du 2026-12-12) : un lieu au-dessus de son plafond d'au moins `minExcess` hommes envoie
     *  ce surplus (qui déserterait) vers leur rassemblement en cours, sinon vers leur lieu le plus proche d'un rival s'il
     *  en est plus près d'au moins `frontGain` u. */
    botOverflow: { enabled: true, minExcess: 30, frontGain: 100 },
    /** Menace mesurée en hommes (proposition 2 de Paul, 2026-12-14 ; bots seulement). `byMen` : le leader des bots est
     *  le royaume qui a le plus d'hommes estimés (garnisons vues, ou dernière vue plus la production, ou ce qu'un
     *  lieu jamais vu a pu recruter depuis le début, au plus son plafond ; colonnes vues depuis moins de `columnMemory` s), s'il en a `leaderAbove` × la moyenne
     *  des royaumes en vie (les hommes sont moins inégaux que les lieux ; sans `byMen` : le plus de lieux, au moins
     *  `lieux.leaderAbove` × la moyenne, comme avant). Un château non protégé par la trêve est menacé quand les hommes vus d'un
     *  royaume ni allié ni en paix à moins de `radius` u (colonnes et garnisons) sont au moins `minMen` et dépassent
     *  `ratio` × sa garnison × sa défense : au plus une fois toutes les `every` s par château, le bot y envoie des renforts (jusqu'à égaler
     *  ces hommes), marque ce royaume comme menace pendant `mark` s (ses lieux visés comme ceux du leader) et cherche
     *  la paix ailleurs. */
    /** Coalition qui agit (proposition 3 de Paul, 2026-12-14 ; bots seulement). Tant qu'un bot cible le leader : ses
     *  grandes levées vont d'abord contre les châteaux du leader à portée ; une attaque ordinaire prend le lieu du leader
     *  le moins cher tant qu'il coûte au plus `costMult` × les hommes de la meilleure autre cible. Coordination, d'après
     *  ce que l'on voit seulement : la colonne d'un tiers d'au moins `minColumn` hommes dont le cap (à `heading` près,
     *  cosinus) mène sur un château du leader, qu'elle atteint en moins de `horizon` s, entraîne une levée depuis tous nos
     *  lieux (part gardée `grandKeep`) qui arrivent à `window` s près en même temps qu'elle, assez pour prendre le château après elle (au moins
     *  `minShare` du besoin), une fois par château toutes les `every` s. */
    botCoalition: { enabled: true, costMult: 2, minColumn: 100, heading: 0.95, horizon: 180, window: 60, minShare: 0.3, every: 60 },
    botThreat: { enabled: true, byMen: true, leaderAbove: 1.3, columnMemory: 60, radius: 700, minMen: 200, ratio: 1.5, every: 30, mark: 150 },
  },

  bots: {
    /** Délai moyen entre deux décisions (s) : le temps de réaction. */
    thinkInterval: 2,
    /** Qualité des décisions, 0 (brouillon) à 1 (précis) : échantillonnage, estimation des forces. */
    quality: 0.75,
    /** Difficulté (menu, ?difficulty=) : qualité des décisions, force exigée avant d'attaquer (× attackRatio), début des
     *  attaques (min ajoutées à attackFrom). « Normal » est le réglage des parties de contrôle. */
    difficulty: {
      easy: { quality: 0.5, attackRatio: 1.2, attackDelay: 2 },
      normal: { quality: 0.75, attackRatio: 1, attackDelay: 0 },
      hard: { quality: 0.95, attackRatio: 0.92, attackDelay: -1 },
    } as Record<Difficulty, { quality: number; attackRatio: number; attackDelay: number }>,
    /** Limites humaines, par difficulté (le bot ne voit et n'agit que comme un joueur derrière son écran) :
     *  - reaction : délai (s, tiré entre min et max) entre la perception d'un événement et la réaction ;
     *  - focusZones / focusRadius : zones surveillées activement à la fois (la « caméra »), et leur rayon ;
     *  - glance : durée (s) avant de déplacer son attention ailleurs ;
     *  - discovery : hors de ces zones, délai (s) avant de remarquer un événement (mini-carte, coup d'œil) ;
     *    une alerte qui le concerne (siège, pillage…) est remarquée plus vite (× alertNotice) ;
     *  - actionGap : au plus un ordre toutes les N s ; outbox : ordres prévus au plus (le reste est redécidé) ;
     *  - commit : un plan (armée en marche) est tenu N s avant d'être remis en cause, sauf menace grave ;
     *  - strengthError : erreur relative typique sur les forces adverses estimées ;
     *  - timingError : erreur relative sur le bon moment (début des attaques, attente au ralliement). */
    human: {
      easy: { reaction: [6, 12], focusZones: 1, focusRadius: 600, glance: [10, 18], discovery: [15, 40], alertNotice: 0.4, actionGap: 5, outbox: 3, commit: 60, strengthError: 0.3, timingError: 0.35 },
      normal: { reaction: [3, 8], focusZones: 2, focusRadius: 650, glance: [7, 14], discovery: [8, 25], alertNotice: 0.3, actionGap: 3, outbox: 4, commit: 40, strengthError: 0.15, timingError: 0.2 },
      hard: { reaction: [1.5, 4], focusZones: 2, focusRadius: 750, glance: [5, 10], discovery: [4, 12], alertNotice: 0.25, actionGap: 2, outbox: 5, commit: 25, strengthError: 0.07, timingError: 0.1 },
    } as Record<Difficulty, HumanLimits>,
    /** Menace grave (lève l'engagement) : au moins N ennemis perçus à moins de `graveRange` d'un de nos châteaux,
     *  ou une alerte de siège sur un de nos châteaux depuis moins de `graveAlert` s. */
    graveCount: 12,
    graveRange: 400,
    graveAlert: 30,
    /** Fréquence de la perception (s) : le bot regarde son écran ; il décide au plus toutes les `thinkInterval` s,
     *  ou dès qu'un événement perçu appelle une réaction. */
    perceiveInterval: 1,
    /** Nombre de bots par défaut en partie locale (?bots=N dans l’URL) : 14 joueurs avec vous. */
    defaultCount: 13,
    maxCount: 49,
    /** Affiche la personnalité au-dessus des châteaux des bots (?debug=0 pour masquer). */
    debugLabels: false,
    /** Portée maximale d'une attaque de château (unités), qui s'allonge de N par minute de jeu. */
    attackRange: 1300,
    attackRangePerMinute: 40,
    /** Plus petit contingent tiré d'une armée stationnée ou d'un village pour une campagne (pas de compte-gouttes). */
    minContingent: 20,
    /** Regroupement : point de ralliement à N unités de la cible, côté attaquant. */
    gatherDistance: 450,
    gatherRadius: 220,
    /** Attente maximale au ralliement avant de lancer quand même (si ≥ 70 % du besoin), puis abandon (s). */
    gatherWait: 50,
    gatherAbort: 120,
    /** Pactes (diplomates, marchands) : partenaire cherché dans ce rayon (rythme : `diplo`). */
    pactRange: 1800,
    /** Rythme diplomatique (pactes, échanges, demandes de passage) : aucune proposition avant `firstAt` s de jeu, plus un
     *  décalage propre à chaque bot (0 à `firstSpread` s) ; ensuite au plus une proposition toutes les `cooldown` s
     *  (tiré entre les deux bornes), jamais deux à la fois au même royaume. Un pacte n'est proposé (ou accepté) que s'il
     *  a un sens : intérêt ≥ `minInterest` (voisin +1, ennemi commun ou voisin menaçant commun +2, commerce +1…).
     *  Refus d'un pacte avec un royaume plus de `tooStrong` fois plus puissant (sauf ennemi commun). */
    diplo: { firstAt: 120, firstSpread: 90, cooldown: [120, 180] as [number, number], minInterest: 2, tooStrong: 2 },
    /** Après un refus, pas de nouvelle proposition du même genre au même royaume avant N s. */
    offerRetry: 240,
    /** Commerce : réflexion sur les routes toutes les N s, cible de pillage de caravanes dans ce rayon (pillards). */
    tradeEvery: 15,
    caravanHuntRange: 900,
    /** Placement : poids des villes libres autour d'un emplacement (voir `expandRange`), gain d'intérêt minimal pour
     *  déplacer son château, et moment (s après le début du placement, tiré entre les bornes) où il y réfléchit. */
    placeTownWeight: 1,
    placeMoveGain: 60,
    placeThink: [5, 18] as [number, number],
    /** Placement : poids d'une ressource spéciale à moins de N du château. */
    resourceRange: 450,
    /** Un bot n'attaque pas un village qui lui rapporterait moins que cette part de la production pleine (distance). */
    villageMinValue: 0.35,
    /** Un bot n'envoie pas assiéger moins que cette part de `siege.fullArmy` (en plus de ce qu'il faut pour battre
     *  une garnison) : un siège à 35 % de l'effectif plein dure ~2,3 fois plus longtemps. */
    siegeMinShare: 0.35,
    /** Marge sur la force jugée nécessaire pour prendre un château (tir pendant le siège compris). */
    castleMargin: 1.3,
    /** Expansion sur les villes libres (avant la guerre) : villes à moins de `expandRange` d'un de nos châteaux ; score =
     *  valeur / (force nécessaire + 20) × 100 − distance × `expandDistCost` − royaumes tiers traversés × `crossCost`.
     *  Valeur : revenu de la ville sur 5 min, production du village, `richCastleValue` pour une ville riche (un
     *  château), `passageValue` pour une ville de passage. Une ville dont un château étranger est plus proche que
     *  `townYield` × notre distance lui revient (sauf riche ou de passage : disputées). Au-delà de `townCampaign`
     *  soldats, rassemblement puis assaut en un bloc. Tant qu'une ville libre intéressante reste à portée, pas
     *  d'attaque de château avant `attackFrom` + `expandGrace` min. */
    expandRange: 1300,
    expandDistCost: 1,
    richCastleValue: 1500,
    passageValue: 200,
    townYield: 0.7,
    townCampaign: 70,
    expandGrace: 4,
    /** Cible déjà visée et toujours pas à nous (ville libre, village ou château ; l'armée précédente a échoué) : chaque
     *  nouvel essai dans les `retryWindow` s exige (1 + `retryNeedStep` × essais précédents) fois le besoin ; après
     *  `retryMax` essais, on la laisse jusqu'à la fin de la fenêtre. */
    retryWindow: 300,
    retryMax: 3,
    retryNeedStep: 1,
    /** Cohérence géographique du choix de cible. Voisins : royaumes dont un château connu est à moins de
     *  max(neighborMin, neighborFactor × distance du royaume étranger le plus proche) de l'un des nôtres. */
    neighborMin: 900,
    neighborFactor: 1.6,
    /** Score d'une cible : − distance × targetDistCost, + neighborBonus pour un voisin, − crossCost par royaume tiers
     *  dont il faudrait traverser les terres (moitié si nous y avons le droit de passage) ; chaque tiers traversé
     *  ajoute crossNeed soldats au besoin (danger). Tiers : château à moins de crossWidth du trajet. */
    targetDistCost: 3,
    neighborBonus: 800,
    crossCost: 700,
    crossNeed: 15,
    crossWidth: 380,
    /** Conquête lointaine (non-voisin) : seulement si aucun voisin hostile, ou si la cible est très faible (puissance
     *  < farWeakShare × la nôtre) et affaiblie (pertes récentes ≥ farWeakMin) ; jamais si un voisin hostile pèse
     *  plus de exposedShare × notre puissance (nos châteaux resteraient exposés). */
    farWeakShare: 0.35,
    farWeakMin: 30,
    exposedShare: 0.5,
    profiles: {
      seigneur: { fieldsEarly: 3, fieldsLate: 7, villages: 5, towers: 1, upgradeFrom: 4, attackFrom: 4, attackRatio: 1.0, neutralsFrom: 0, raidSize: 0, wantsCenter: true, opportunist: false, risk: 0.25, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 1, farTrade: false, caravanHunter: false, pacts: 'accept' },
      tortue: { fieldsEarly: 4, fieldsLate: 8, villages: 1, towers: 4, upgradeFrom: 1.5, attackFrom: 7, attackRatio: 1.15, neutralsFrom: 0, raidSize: 0, wantsCenter: false, opportunist: false, risk: 0.1, reserveBase: 25, reservePerMin: 0, reserveMax: 25 , routes: 1, farTrade: false, caravanHunter: false, pacts: 'accept' },
      pillard: { fieldsEarly: 2, fieldsLate: 4, villages: 1, towers: 0, upgradeFrom: 3, attackFrom: 4, attackRatio: 1.05, neutralsFrom: 0, raidSize: 12, wantsCenter: false, opportunist: false, risk: 0.25, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 0, farTrade: false, caravanHunter: true, pacts: 'never' },
      rusher: { fieldsEarly: 1, fieldsLate: 4, villages: 1, towers: 0, upgradeFrom: 0, attackFrom: 2.5, attackRatio: 1.25, neutralsFrom: 0, raidSize: 0, wantsCenter: false, opportunist: false, risk: 0.1, reserveBase: 8, reservePerMin: 0.5, reserveMax: 15 , routes: 0, farTrade: false, caravanHunter: false, pacts: 'never' },
      avide: { fieldsEarly: 9, fieldsLate: 14, villages: 1, towers: 1, upgradeFrom: 5, attackFrom: 5, attackRatio: 1.05, neutralsFrom: 0, raidSize: 0, wantsCenter: false, opportunist: false, risk: 0.15, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 2, farTrade: false, caravanHunter: false, pacts: 'accept' },
      opportuniste: { fieldsEarly: 4, fieldsLate: 7, villages: 2, towers: 1, upgradeFrom: 3, attackFrom: 3, attackRatio: 1.05, neutralsFrom: 0, raidSize: 0, wantsCenter: false, opportunist: true, risk: 0.3, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 1, farTrade: false, caravanHunter: true, pacts: 'never' },
      diplomate: { fieldsEarly: 4, fieldsLate: 7, villages: 3, towers: 1, upgradeFrom: 3, attackFrom: 5, attackRatio: 1.1, neutralsFrom: 0, raidSize: 0, wantsCenter: false, opportunist: false, risk: 0.15, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25, routes: 2, farTrade: false, caravanHunter: false, pacts: 'seek' },
      marchand: { fieldsEarly: 3, fieldsLate: 6, villages: 2, towers: 1, upgradeFrom: 4, attackFrom: 6, attackRatio: 1.15, neutralsFrom: 0, raidSize: 0, wantsCenter: false, opportunist: false, risk: 0.1, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25, routes: 5, farTrade: true, caravanHunter: false, pacts: 'seek' },
    } as Record<Personality, BotProfile>,
  },
};

export type GameConfig = typeof CONFIG;

export type Difficulty = 'easy' | 'normal' | 'hard';
/** Limites humaines d'un bot (voir `bots.human`). */
export interface HumanLimits {
  reaction: [number, number]; focusZones: number; focusRadius: number; glance: [number, number]; discovery: [number, number];
  alertNotice: number; actionGap: number; outbox: number; commit: number; strengthError: number; timingError: number;
}

export type MapType = 'continent' | 'archipel' | 'fleuve' | 'montagnes' | 'plaines';
export const MAP_TYPES: MapType[] = ['continent', 'archipel', 'fleuve', 'montagnes', 'plaines'];
export const MAP_NAMES: Record<MapType, string> = { continent: 'Continent', archipel: 'Archipel', fleuve: 'Grand fleuve', montagnes: 'Montagnes', plaines: 'Plaines' };
/** « Aléatoire » : un type tiré de la graine (la même graine donne toujours le même type). */
export function resolveMapType(type: MapType | 'random', seed: number): MapType {
  if (type !== 'random') return type;
  return MAP_TYPES[(Math.imul(seed | 0, 0x9e3779b1) >>> 0) % MAP_TYPES.length];
}
export const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];

/** Réglages de référence (20 joueurs) : la carte et les neutres s'y ramènent en proportion. */

/** Taille de carte « équilibrée » pour `players` joueurs : marge aux bords + √joueurs × espacement
 *  (`mapSize.balancedSpacing`), 3000 u à 20 joueurs. Une carte où l'eau prend plus de place est agrandie d'autant. */
export function worldSizeFor(players: number, map: MapType | 'random' = 'continent'): number {
  return roundSize(sizeFor(players, CONFIG.mapSize.balancedSpacing, map));
}

/** Plus petite carte où tous les châteaux tiennent (espacement `mapSize.minSpacing`). */
export function minWorldSize(players: number, map: MapType | 'random' = 'continent'): number {
  return Math.max(CONFIG.mapSize.min, Math.ceil(sizeFor(players, CONFIG.mapSize.minSpacing, map) / 100) * 100);
}

function sizeFor(players: number, spacing: number, map: MapType | 'random') {
  const scale = map === 'random' ? 1 : ((CONFIG.maps[map] as { worldScale?: number }).worldScale ?? 1);
  return (2 * CONFIG.mapSize.margin + Math.sqrt(Math.max(2, players)) * spacing) * scale;
}
const roundSize = (s: number) => Math.round(s / 100) * 100;

/** Distance entre voisins ramenée à une carte sans surplus d'eau (l'archipel est agrandi pour sa mer). */
export function landNearest(nearest: number, map: MapType | 'random' = 'continent'): number {
  const scale = map === 'random' ? 1 : ((CONFIG.maps[map] as { worldScale?: number }).worldScale ?? 1);
  return nearest / scale;
}

/** Densité de la partie d'après la distance moyenne au plus proche voisin (u). */
export function densityLabel(nearest: number, map: MapType | 'random' = 'continent'): 'Serré' | 'Équilibré' | 'Espacé' {
  const D = CONFIG.mapSize.density, n = landNearest(nearest, map);
  return n < D.tight ? 'Serré' : n > D.loose ? 'Espacé' : 'Équilibré';
}

/** Adapte la taille de la carte : taille donnée, sinon équilibrée pour `players` (les villes libres se comptent par
 *  joueur). À appeler avant de générer le terrain. */
export function scaleWorld(players: number, map: MapType = 'continent', size?: number) {
  CONFIG.world.size = Math.max(minWorldSize(players, map), Math.min(CONFIG.mapSize.max, size ?? worldSizeFor(players, map)));
}

/** Garnison affichée de loin : ~30, ~200 (arrondie à 10 sous 100, à 50 au-delà). */
export function approxGarrison(n: number): number {
  if (n <= 0) return 0;
  return n < 100 ? Math.max(10, Math.round(n / 10) * 10) : Math.round(n / 50) * 50;
}

export function secToTicks(seconds: number): number {
  return Math.round(seconds * CONFIG.tickRate);
}

export const armyRadius = (count: number) => CONFIG.army.radiusBase + Math.sqrt(Math.max(0, count)) * CONFIG.army.radiusPerSqrt;

/** Multiplicateur de vitesse selon l'effectif (courbe interpolée ; rework « routes » : `routes.speedBySize`, à son
 *  échelle d'effectifs). */
export function sizeSpeed(count: number): number {
  const c = CONFIG.routes.enabled ? CONFIG.routes.speedBySize : CONFIG.army.speedBySize;
  if (count <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (count <= c[i][0]) {
      const [x0, y0] = c[i - 1], [x1, y1] = c[i];
      return y0 + ((y1 - y0) * (count - x0)) / (x1 - x0);
    }
  }
  return c[c.length - 1][1];
}

/** Prix du prochain château quand on en possède déjà `owned` (le premier se pose gratuitement au placement). */
export function castleCost(owned: number): number {
  const C = CONFIG.castles;
  return owned <= 0 ? 0 : Math.round(C.extraCost * Math.pow(C.growth, owned - 1));
}

/** Prix du prochain champ quand on en possède déjà `owned`. */
export function fieldCost(owned: number): number {
  return Math.round(CONFIG.economy.fieldCost * (1 + CONFIG.economy.fieldCostGrowth * owned));
}
