// ============================================================================
//  Jeu de châteaux — TOUS les chiffres d'équilibrage sont ici.
//  Unités : distances en unités monde, temps en secondes, vitesses en unités/s.
// ============================================================================
import type { BuildingKind, Personality } from './types';

export interface BuildingStats {
  cost: number;
  /** Rayon de collision. */
  radius: number;
  hp: number;
  vision: number;
}

/** Comportement d'une personnalité de bot (minutes de jeu pour les dates). */
export interface BotProfile {
  /** Nombre de champs visé (début → fin de partie). */
  fieldsEarly: number;
  fieldsLate: number;
  villages: number;
  towers: number;
  walls: boolean;
  /** Minute à partir de laquelle il améliore son château. */
  upgradeFrom: number;
  /** Minute de la première attaque contre un château. */
  attackFrom: number;
  /** Supériorité estimée exigée avant d'attaquer un château. */
  attackRatio: number;
  /** Part de ses soldats envoyée dans une attaque. */
  attackShare: number;
  /** Minute à partir de laquelle il prend les sites neutres (Infinity = jamais). */
  neutralsFrom: number;
  /** Taille des raids contre les champs (0 = pas de raids). */
  raidSize: number;
  /** Préférence pour les sites riches du centre. */
  wantsCenter: boolean;
  /** Attend qu'un voisin soit affaibli pour frapper. */
  opportunist: boolean;
  /** Probabilité (par minute de vassalité) de se rebeller quand le seigneur faiblit. */
  rebelliousness: number;
  /** Prise de risque : attaque même avec (1 − risk) × la force jugée nécessaire. */
  risk: number;
  /** Propension (par minute) à prêter allégeance à un voisin bien plus fort. */
  fealty: number;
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

  world: {
    size: 4800,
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

  /** Multiplicateurs de vitesse par terrain (0 = infranchissable). */
  speed: {
    base: 58,
    plain: 1,
    forest: 0.6,
    mountain: 0.4,
    ford: 0.55,
    /** Routes commerciales : toute armée y circule plus vite. */
    road: 1.6,
  },

  /** Trêve du début : les châteaux des joueurs sont inattaquables pendant N s de jeu (camps et sites neutres, oui). */
  truce: {
    seconds: 120,
  },
  placement: {
    duration: 20,
    minCastleDistance: 450,
    /** Distance minimale entre un château et un site neutre. */
    neutralClearance: 260,
  },

  economy: {
    startGold: 140,
    /** Or par seconde produit par le château, selon son niveau. */
    castleIncome: [1.5, 2.5, 3.5],
    fieldCost: 50,
    /** Chaque champ possédé augmente le prix du suivant (+25 %). */
    fieldCostGrowth: 0.25,
    /** Grain produit par seconde par un champ de fertilité 1 (multiplié par la fertilité du sol). */
    fieldIncome: 1.0,
    /** Un champ neuf ne produit qu'après ce délai. */
    fieldGrowTime: 45,
    /** Or par seconde et par soldat (garnisons + armées). À 0 or, plus de production de soldats. */
    upkeepPerSoldier: 0.01,
    /** Caisse vide : part des soldats impayés (déficit / entretien par soldat) qui désertent chaque seconde. */
    desertion: 0.05,
    /** Pillage d'un champ : le pillard emporte le grain stocké, plus cette part du trésor du propriétaire
     *  (au moins raidMinGold, au plus raidMaxGold, jamais plus que la caisse). */
    raidGoldShare: 0.08,
    raidMinGold: 20,
    raidMaxGold: 250,
    demolishRefund: 0.25,
  },

  castle: {
    /** Garnison à la pose du château. */
    startGarrison: 30,
    upgradeCost: [200, 450],
    /** PV après la garnison : faibles, c'est la garnison qui défend (une garnison battue = château vite pris). */
    hp: [60, 100, 150],
    vision: [460, 540, 620],
    /** Soldats produits par seconde. */
    production: [0.85, 1.25, 1.8],
    garrisonCap: [120, 220, 320],
    /** Bonus défensif de la garnison : nul au niveau 1, modéré après améliorations. */
    defense: [1.0, 1.15, 1.3],
  },

  /** Levée locale : les soldats produits vont dans la réserve du royaume (hors carte), une fois la garde fixe de chaque
   *  lieu remplie. Lever une armée dans un château ou un village prend 'baseSeconds' + 'perSoldier' × effectif : les
   *  soldats y apparaissent peu à peu. Effectif d'une levée borné par la capacité du lieu et la réserve. La garde fixe
   *  ne sort jamais ; une armée qui rentre dans un lieu y reste stationnée (elle compte pour sa défense) et repart en priorité. */
  levy: {
    baseSeconds: 3,
    perSoldier: 0.05,
    cap: { castle: [150, 250, 400], village: 50 },
    guard: { castle: [20, 30, 40], village: 10 },
    /** Réserve du royaume à la pose du château. */
    startReserve: 30,
  },

  village: {
    production: 0.25,
    garrisonCap: 60,
    captureHp: 0.5,
    defense: 1.2,
  },

  /** Tours de guet : vision et alertes avant tout ; tir lent, moins loin que la vue, ignore les petits groupes. */
  tower: {
    /** Portée de tir (la vue est `buildings.tower.vision`). */
    range: 150,
    /** Un tir toutes les N s, qui tue `damage` soldats. */
    shotEvery: 2.5,
    damage: 1,
    /** Les groupes de moins de N soldats ne sont ni visés ni signalés. */
    minTarget: 15,
    /** Alerte « troupe ennemie en vue » au propriétaire, au plus une fois toutes les N s par tour. */
    alertSeconds: 30,
    /** Distance minimale entre deux tours d'un même joueur (1,5 × la portée de tir). */
    minSpacing: 225,
  },

  wall: {
    maxLength: 320,
    minLength: 40,
    thickness: 12,
    costPerUnit: 0.25,
    hpPerUnit: 1.5,
    siegePathCost: 30,
    vision: 90,
  },

  buildings: {
    castle: { cost: 0, radius: 44, hp: 60, vision: 460 },
    field: { cost: 50, radius: 30, hp: 40, vision: 150 },
    market: { cost: 120, radius: 26, hp: 80, vision: 180 },
    tower: { cost: 90, radius: 17, hp: 100, vision: 420 },
    wall: { cost: 0, radius: 0, hp: 0, vision: 90 },
    village: { cost: 200, radius: 28, hp: 80, vision: 320 },
    camp: { cost: 0, radius: 24, hp: 60, vision: 150 },
    site: { cost: 0, radius: 26, hp: 80, vision: 200 },
  } as Record<BuildingKind, BuildingStats>,

  /** Sites neutres, deux sortes seulement : le camp (prime en or, puis détruit) et le site (revenu continu). */
  neutrals: {
    camps: 16,
    sites: 12,
    minSpacing: 320,
    /** Bonus défensif des garnisons neutres. */
    defense: 1.2,
    camp: { garrison: [10, 24], reward: 110 },
    /** Camps de départ : quelques petits camps autour de chaque château, posés à la fin du placement (action dès la 1re minute). */
    startCamps: { perPlayer: 2, minDistance: 280, maxDistance: 520, garrison: [5, 10], reward: 60 },
    site: { garrison: [8, 16], income: 0.8, garrisonCap: 40, defense: 1.1 },
    /** Sites riches (même règle, plus gros) : N, placés autour du centre. */
    centerSpread: 450,
    richSites: 2,
    richSite: { garrison: 110, income: 4.5, garrisonCap: 180, defense: 1.4, radius: 38, hp: 170 },
  },

  /** Prise de château : absorption et vassalité. */
  conquest: {
    /** Part de l'or du vaincu prise par le vainqueur. */
    goldShare: 0.6,
    /** Part du revenu brut du vassal versée à son seigneur. */
    tribute: 0.3,
    /** Le vassal repart avec un petit camp : château, garnison et or de départ. */
    respawnGarrison: 12,
    respawnGold: 60,
    respawnMinDistance: 600,
  },

  /** Rébellion encadrée. Un rebelle dont le château retombe est éliminé définitivement. */
  rebellion: {
    /** Délai (s) après la vassalisation pendant lequel la rébellion est impossible. */
    lockSeconds: 180,
    /** L'armée totale du vassal doit dépasser cette part de celle de son seigneur. */
    minArmyShare: 0.6,
  },

  /** Engins de siège : un siège prolongé ignore progressivement le bonus défensif de la garnison. */
  siege: {
    /** Secondes de siège avant que les engins n'entrent en action. */
    assaultDelay: 15,
    /** Secondes pour passer de 0 à 100 % d'effet. */
    assaultRamp: 30,
    /** À plein effet, dégâts aux PV multipliés par (1 + N). */
    assaultHpBonus: 1.0,
  },

  /** Victoire par domination : un royaume (seigneur + vassaux) qui rassemble cette part des joueurs en vie. */
  /** Victoire par domination : un royaume (seigneur + vassaux) qui rassemble cette part des joueurs en vie gagne. */
  domination: {
    share: 0.6,
    /** Quand il ne reste que `lateKingdoms` royaumes ou moins, le seuil devient `lateShare` (égal à `share` : pas de changement). */
    lateKingdoms: 7,
    lateShare: 0.6,
  },

  /** Diplomatie : allégeance volontaire. */
  fealty: {
    /** Durée de validité d'une proposition d'allégeance (s). */
    offerSeconds: 60,
    /** Délai minimal entre deux alertes « votre vassal est attaqué » pour un même vassal (s). */
    alertSeconds: 20,
  },

  /** Mercenaires : très chers, après une certaine minute, avec temps de recharge. */
  mercs: {
    fromMinute: 10,
    costPerSoldier: 10,
    minSoldiers: 30,
    maxSoldiers: 250,
    cooldown: 420,
    /** Délai de rassemblement avant l'apparition sur le bord de la carte (s). */
    muster: 15,
    /** Durée de vie de la compagnie après son apparition (s). */
    lifetime: 180,
    /** Distance au bord de la carte du point d'apparition. */
    edgeMargin: 60,
  },

  /** Feu : un champ pillé prend feu, et le feu gagne les champs voisins (l'entassement se paie). */
  fire: {
    /** Interrupteur : false = pas de feu du tout (un champ pillé est simplement détruit) ; le code reste en place. */
    enabled: false,
    /** Taille d'une case de feu (unités monde). */
    cell: 40,
    /** Durée de combustion d'une case (s). */
    burnSeconds: 20,
    /** Un champ en feu enflamme les champs à moins de N unités après N s. */
    fieldSpread: 110,
    fieldSpreadSeconds: 1.5,
    /** Part minimale de forêt dans une case (grille de terrain du feu). */
    forestShare: 0.5,
    /** Un champ brûlé ne peut reprendre feu avant N s. */
    regrowSeconds: 300,
    /** Dégâts aux bâtiments par seconde ; les châteaux et garnisons ne descendent pas sous cette part de leurs PV. */
    buildingDps: 4,
    garrisonedHpFloor: 0.25,
    /** Soldats perdus par seconde par une armée ennemie du pillard dans le feu. */
    armyDps: 1,
    /** Une armée au contact éteint une case en N s. */
    extinguishSeconds: 3,
  },

  /** Filet de sécurité : à cette minute, le royaume le plus puissant (même puissance que le classement) l'emporte. */
  score: {
    at: 30,
    /** Le HUD annonce la victoire au score à partir de cette minute. */
    announceFrom: 20,
  },

  army: {
    radiusBase: 9,
    radiusPerSqrt: 2.0,
    /** Vitesse selon l'effectif : [effectif, multiplicateur], interpolé linéairement. */
    speedBySize: [[1, 1.7], [10, 1.5], [25, 1.2], [50, 1.0], [100, 0.72], [200, 0.55], [400, 0.45]] as [number, number][],
    /** Armées en campagne au plus par joueur (hors mercenaires) ; deux armées du même joueur qui se touchent fusionnent. */
    maxCampaign: 6,
    /** Effectif minimal pour attaquer un bâtiment (ou un champ) et pour piller un convoi : en deçà, on ne fait que repérer. */
    minAttack: 25,
    vision: 220,
    forestRevealRange: 110,
    /** Les grosses armées se voient de plus loin : + N unités par soldat, plafonné. */
    visibilityPerSoldier: 0.8,
    visibilityMax: 160,
    siegeDamagePerSoldier: 1.0,
    /** Une armée d'au moins N soldats en marche est signalée à tous (flèche), et annoncée si elle vise un bâtiment ennemi… */
    marchAnnounce: 80,
    /** …au plus une fois toutes les N s par joueur. */
    marchAnnounceEvery: 30,
    chaseRepath: 1,
  },

  /** Pactes entre seigneurs : pas d'attaque entre alliés, portes ouvertes, vision partagée, commerce. */
  pacts: {
    /** Seigneurs au plus dans une même alliance. */
    maxMembers: 3,
    /** Durée de validité d'une proposition (s). */
    offerSeconds: 60,
    /** Étiquette « Traître » visible par tous après la rupture d'un pacte (s). */
    traitorSeconds: 300,
  },

  /** Commerce : une route entre deux marchés est parcourue par des convois de marchandises qui rapportent de l'or. */
  trade: {
    /** Or apporté par un convoi à chaque arrivée : N × (longueur / 1000)^exposant, versé à chaque propriétaire
     *  des deux marchés (une route avec un autre joueur rapporte aux deux). Un départ toutes les N s, alternativement
     *  de chaque marché. */
    goldPer1000: 17,
    exponent: 1.1,
    caravanEvery: 12,
    /** Proposition de route à un joueur qui n'est pas allié : validité (s). */
    offerSeconds: 60,
    /** Largeur (unités) de la bande où les armées vont plus vite. */
    roadWidth: 30,
  },

  /** Lisibilité : le macro visible, le micro caché. */
  fog: {
    /** Au-delà de la vision, dans ce rayon supplémentaire, une armée est vue avec un effectif arrondi (hors forêt). */
    farExtra: 650,
    /** Tranches d'effectif affichées de loin (~20, ~50…). */
    buckets: [20, 50, 100, 200, 500, 1000, 2000],
    /** Opacité du voile hors vision (le terrain reste lisible). */
    shade: 0.3,
  },

  /** Couleurs des joueurs : attribution selon le voisinage (fin du placement). */
  colors: {
    /** Deux châteaux plus proches que ce rayon comptent comme voisins. */
    neighborRadius: 1700,
    /** Échelle d'écart perceptif (OKLab) : en dessous, deux couleurs se confondent. */
    contrast: 0.12,
    /** Pénalité de réutilisation d'une couleur (répartit la palette sur toute la carte). */
    reusePenalty: 0.02,
    /** Motif de zone seulement si un voisin a une couleur plus proche que cet écart (sinon zone unie). */
    patternBelow: 0.2,
  },

  /** Territoire : chaque case appartient au bâtiment le plus influent (1 − distance / rayon).
   *  Sa propre zone : on y construit et on y voit tout. */
  territory: {
    radius: { castle: 520, village: 320, tower: 260, site: 260 } as Record<string, number>,
    /** Rayon de territoire d'un site riche. */
    richSiteRadius: 340,
    /** Le rayon du château grandit de N par niveau (×). */
    castleLevelGrowth: 0.15,
    /** Taille des cases (unités) ; recalcul au plus toutes les N s (et à chaque construction ou destruction). */
    cell: 50,
    refresh: 1,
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
    /** Vitesse hors route (× terrain) et sur route. */
    speed: 24,
    roadSpeed: 75,
    /** Convoi de grain pillé : nouveau départ du champ après N s. */
    respawn: 20,
    /** Trajet recalculé toutes les N s (routes neuves). */
    repath: 60,
  },

  /** Routes : tracées entre deux de ses bâtiments (ou d'un allié ; ou deux marchés), visibles de tous ; convois et
   *  armées y vont vite. Prix : base + N par unité de longueur. */
  roads: {
    base: 20,
    perUnit: 0.05,
    maxLength: 2000,
    /** Routes au plus par bâtiment. */
    maxPerBuilding: 3,
    /** Route automatique : un champ, un village ou un marché posé est relié au dépôt ou au bâtiment routier le plus
     *  proche (à moins de N), prix inclus dans celui du bâtiment. */
    autoMaxLength: 1200,
    /** Après N passages de convois, une route est pavée : × N de vitesse en plus (armées et convois). */
    paveAfter: 25,
    pavedSpeed: 1.4,
  },

  /** Convois (grain des champs, marchandises des marchés) : mêmes règles. Une armée ennemie d'au moins army.minAttack
   *  soldats à moins de N du convoi le pille. Pas d'escorte : on protège ses convois en tenant ses terres. */
  convoys: {
    lootRadius: 30,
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
    /** Pâturage (plaine fertile) : pas d'or, mais la production de soldats du château ou village le plus proche × (1 + N). */
    /** Pâturage : +N de production de soldats pour le château ou village le plus proche (affiché sur le bâtiment). */
    pasture: { production: 0.3 },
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
    /** Bilan affiché au-dessus du lieu (s). */
    summarySeconds: 4,
  },

  /** Carte politique : affichage du territoire (calculé par la simulation, voir `territory`). */
  politics: {
    /** Opacité du remplissage de la zone (et de la bordure sur la minimap). */
    alpha: 0.16,
    border: 0.75,
    minimapAlpha: 0.3,
    /** Frontières (pixels à l'écran) : liseré du royaume, liseré d'un vassal, trait sombre de la frontière exacte. */
    borderPx: 3.5,
    vassalBorderPx: 1.6,
    inkPx: 1,
    /** Part de la nuance du vassal dans le remplissage de sa zone (1 : la nuance telle quelle, déjà dérivée du seigneur). */
    vassalTint: 1,
    /** Limite intérieure entre un vassal et son seigneur : affichée seulement à partir de ce zoom. */
    vassalBorderZoom: 0.4,
    /** Rafraîchissement (s). */
    refresh: 1,
    /** Nom du royaume au centre de sa zone (pixels à l'écran), selon sa puissance relative au plus fort. */
    nameMinPx: 12,
    nameMaxPx: 34,
    /** Au-delà de ce zoom (vue rapprochée), les noms de royaume s'effacent. */
    nameHideZoom: 0.6,
  },

  /** Puissance estimée (classement) : soldats + revenu + vassaux, arrondie pour les autres. */
  power: {
    perSoldier: 1,
    perIncome: 25,
    perVassal: 80,
    perCastleLevel: 40,
    /** Chiffres significatifs gardés pour la puissance des autres joueurs. */
    digits: 2,
  },

  /** Bonus défensifs (multiplicateurs de force, combinés puis plafonnés). */
  defense: {
    behindWall: 1.15,
    wallProximity: 45,
    mountain: 1.3,
    cap: 1.6,
  },

  bots: {
    /** Délai moyen entre deux décisions (s) : le temps de réaction. */
    thinkInterval: 2,
    /** Château jamais observé de près : garnison supposée (part du plafond de son niveau). */
    unseenCastleGuess: 0.6,
    /** Qualité des décisions, 0 (brouillon) à 1 (précis) : échantillonnage, estimation des forces. */
    quality: 0.75,
    /** Nombre de bots par défaut en partie locale (?bots=N dans l'URL). */
    defaultCount: 15,
    maxCount: 49,
    /** Affiche la personnalité au-dessus des châteaux des bots (?debug=0 pour masquer). */
    debugLabels: false,
    /** Une menace ne fait rentrer les troupes que si elle dépasse cette part de la défense du château. */
    threatShare: 0.5,
    /** Les armées en marche ne sont rappelées que si la menace dépasse la défense (× N) et qu'elles sont à moins de… */
    recallShare: 1.0,
    recallDistance: 250,
    /** Portée maximale d'une attaque de château (unités), qui s'allonge de N par minute de jeu. */
    attackRange: 1300,
    attackRangePerMinute: 40,
    /** Sous le brouillard, un bot suppose au plus N secondes de production depuis sa dernière observation. */
    fogGrowthSeconds: 45,
    /** Secondes estimées sous le feu de chaque tour pendant l'approche d'un château. */
    towerExposure: 8,
    /** Plus petit contingent tiré d'une armée stationnée ou d'un village pour une campagne (pas de compte-gouttes). */
    minContingent: 20,
    /** Les vassaux rejoignent la cible marquée par leur seigneur avec au moins N soldats disponibles. */
    joinLordMin: 10,
    /** Regroupement : point de ralliement à N unités de la cible, côté attaquant. */
    gatherDistance: 450,
    gatherRadius: 220,
    /** Attente maximale au ralliement avant de lancer quand même (si ≥ 70 % du besoin), puis abandon (s). */
    gatherWait: 50,
    gatherAbort: 120,
    /** Allégeance : un bot libre propose son allégeance s'il est menacé par des armées ≥ N × toute sa force… */
    fealtyThreat: 2.5,
    /** …ou si un royaume voisin (château à moins de N unités) compte au moins `fealtyDwarf` fois plus de membres. */
    fealtyNeighbor: 1100,
    fealtyDwarf: 3,
    fealtyFrom: 10,
    /** Mercenaires : le bot garde une réserve d'or et frappe les cibles hors de portée ou trop solides. */
    mercsReserve: 250,
    /** Mercenaires : au plus un achat toutes les N s par bot, cible observée de près il y a moins de N s,
     *  et une marge de sécurité sur l'effectif nécessaire. */
    mercsEvery: 900,
    /** Pactes (diplomates, marchands) : partenaire cherché dans ce rayon, au plus une proposition toutes les N s. */
    pactRange: 1800,
    pactEvery: 30,
    /** Commerce : réflexion sur les routes toutes les N s, cible de pillage de caravanes dans ce rayon (pillards). */
    tradeEvery: 15,
    caravanHuntRange: 900,
    /** Une route commerciale plus longue que N mérite une escorte (Marchand) ; en deçà, les autres la préfèrent. */
    /** Une route commerciale plus longue que N est jugée exposée (moins attractive). */
    longRouteFrom: 900,
    /** Routes simples : un champ à plus de N d'une garnison mérite une route ; N routes au plus par bot. */
    roadFrom: 300,
    roadsMax: 4,
    /** Placement : poids d'une ressource spéciale à moins de N du château. */
    resourceRange: 450,
    /** Champs : éviter d'en avoir plus de N à portée de propagation du feu. */
    fieldCluster: 2,
    mercsFresh: 120,
    mercsMargin: 2,
    profiles: {
      seigneur: { fieldsEarly: 3, fieldsLate: 7, villages: 5, towers: 1, walls: false, upgradeFrom: 4, attackFrom: 4, attackRatio: 1.0, attackShare: 0.8, neutralsFrom: 2, raidSize: 0, wantsCenter: true, opportunist: false, rebelliousness: 0.25, risk: 0.25, fealty: 0.1, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 1, farTrade: false, caravanHunter: false, pacts: 'accept' },
      tortue: { fieldsEarly: 4, fieldsLate: 8, villages: 1, towers: 4, walls: true, upgradeFrom: 1.5, attackFrom: 7, attackRatio: 1.15, attackShare: 0.8, neutralsFrom: 6, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.1, risk: 0.1, fealty: 0.5, reserveBase: 25, reservePerMin: 0, reserveMax: 25 , routes: 1, farTrade: false, caravanHunter: false, pacts: 'accept' },
      pillard: { fieldsEarly: 2, fieldsLate: 4, villages: 1, towers: 0, walls: false, upgradeFrom: 3, attackFrom: 4, attackRatio: 1.05, attackShare: 0.7, neutralsFrom: 1, raidSize: 12, wantsCenter: false, opportunist: false, rebelliousness: 0.4, risk: 0.25, fealty: 0.25, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 0, farTrade: false, caravanHunter: true, pacts: 'never' },
      rusher: { fieldsEarly: 1, fieldsLate: 4, villages: 1, towers: 0, walls: false, upgradeFrom: 0, attackFrom: 2.5, attackRatio: 1.25, attackShare: 0.8, neutralsFrom: 7, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.5, risk: 0.1, fealty: 0.05, reserveBase: 8, reservePerMin: 0.5, reserveMax: 15 , routes: 0, farTrade: false, caravanHunter: false, pacts: 'never' },
      avide: { fieldsEarly: 9, fieldsLate: 14, villages: 1, towers: 1, walls: false, upgradeFrom: 5, attackFrom: 5, attackRatio: 1.05, attackShare: 0.8, neutralsFrom: 4, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.2, risk: 0.15, fealty: 0.5, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 2, farTrade: false, caravanHunter: false, pacts: 'accept' },
      opportuniste: { fieldsEarly: 4, fieldsLate: 7, villages: 2, towers: 1, walls: false, upgradeFrom: 3, attackFrom: 3, attackRatio: 1.05, attackShare: 0.85, neutralsFrom: 3, raidSize: 0, wantsCenter: false, opportunist: true, rebelliousness: 0.35, risk: 0.3, fealty: 0.3, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25 , routes: 1, farTrade: false, caravanHunter: true, pacts: 'never' },
      diplomate: { fieldsEarly: 4, fieldsLate: 7, villages: 3, towers: 1, walls: false, upgradeFrom: 3, attackFrom: 5, attackRatio: 1.1, attackShare: 0.8, neutralsFrom: 2, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.2, risk: 0.15, fealty: 0.2, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25, routes: 2, farTrade: false, caravanHunter: false, pacts: 'seek' },
      marchand: { fieldsEarly: 3, fieldsLate: 6, villages: 2, towers: 1, walls: false, upgradeFrom: 4, attackFrom: 6, attackRatio: 1.15, attackShare: 0.75, neutralsFrom: 2, raidSize: 0, wantsCenter: false, opportunist: false, rebelliousness: 0.2, risk: 0.1, fealty: 0.3, reserveBase: 10, reservePerMin: 1.2, reserveMax: 25, routes: 5, farTrade: true, caravanHunter: false, pacts: 'seek' },
    } as Record<Personality, BotProfile>,
  },
};

export type GameConfig = typeof CONFIG;

export function secToTicks(seconds: number): number {
  return Math.round(seconds * CONFIG.tickRate);
}

export const armyRadius = (count: number) => CONFIG.army.radiusBase + Math.sqrt(Math.max(0, count)) * CONFIG.army.radiusPerSqrt;

/** Multiplicateur de vitesse selon l'effectif (courbe interpolée). */
export function sizeSpeed(count: number): number {
  const c = CONFIG.army.speedBySize;
  if (count <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (count <= c[i][0]) {
      const [x0, y0] = c[i - 1], [x1, y1] = c[i];
      return y0 + ((y1 - y0) * (count - x0)) / (x1 - x0);
    }
  }
  return c[c.length - 1][1];
}

/** Prix de la prochaine tour quand on en possède déjà `owned`. */

/** Prix du prochain champ quand on en possède déjà `owned`. */
export function fieldCost(owned: number): number {
  return Math.round(CONFIG.economy.fieldCost * (1 + CONFIG.economy.fieldCostGrowth * owned));
}
