// Messages échangés entre la simulation (serveur / hôte local) et les clients.
import type { BuildableKind, BuildingKind, EntityId, GamePhase, Personality, PlayerId, ResourceKind, StructureKind, TownKind, Vec } from './types';
import type { TerritoryGrid } from './sim/territory';
import type { PositionMod } from './sim/combat';

// ---- Commandes (client → serveur) -----------------------------------------

/** Cible d'un ordre : un lieu, une colonne (`site`, l'emplacement d'un fortin, est refusé : fortin retiré, Paul 2026-12-12). */
export type TargetRef = { t: 'building' | 'army'; id: EntityId } | { t: 'site'; x: number; y: number };

export type Command =
  /** Levée (refonte) : chaque lieu de `from` envoie `pct` % de ses hommes, en une colonne, vers `target` (un lieu : le
   *  prendre, ou le renforcer s'il est à soi ; une colonne ennemie : l'intercepter). */
  | { t: 'levy'; from: EntityId[]; pct: number; target: TargetRef; engine?: boolean; /** Rework « routes » : se poster en embuscade au carrefour visé. */ ambush?: boolean }
  /** Aménagement (refonte, étape 3) : `kind` dans l'emplacement `slot` de son lieu `at` (remplace ce qui s'y trouve ;
   *  les mêmes remparts y passent au niveau 2). Le coût est pris dans la garnison. */
  | { t: 'structure'; at: EntityId; slot: number; kind: StructureKind }
  | { t: 'engine'; at: EntityId }
  | { t: 'raiseCastle'; at: EntityId }
  /** Mur de frontière (`lieux.wall`) : des cases de sa frontière (index de la grille du territoire), payées par ses
   *  lieux les plus proches. */
  | { t: 'wall'; cells: number[] }
  /** Raser un de ses murs (gratuit, tout de suite). */
  | { t: 'razeWall'; id: EntityId }
  /** Ban (jouabilité 2b) : une colonne de `lieux.ban.men` hommes part du château `from` vers un lieu. */
  | { t: 'ban'; from: EntityId; target: TargetRef }
  /** Nouvel ordre (refonte) : ses colonnes `armies`, hors bataille, partent vers `target` (mêmes cibles que la levée). */
  | { t: 'redirect'; armies: EntityId[]; target: TargetRef; /** Rework « routes » : se poster en embuscade au carrefour visé. */ ambush?: boolean }
  /** Rework « routes » (étape 3) : brûler un pont (arête du réseau) dans sa vision. */
  | { t: 'burnBridge'; edge: number }
  /** Placement (jouabilité) : choisir l'emplacement de départ n° `spot` (on peut en changer jusqu'à la fin). */
  | { t: 'pickSpot'; spot: number }
  | { t: 'placeCastle'; x: number; y: number }
  | { t: 'build'; kind: BuildableKind; x: number; y: number }
  | { t: 'upgrade'; id: EntityId }
  | { t: 'demolish'; id: EntityId }
  /** Envoie une armée de `count` soldats (pris dans la réserve) depuis l'un de ses châteaux. */
  | { t: 'send'; from: EntityId; count: number; x: number; y: number; target?: TargetRef }
  | { t: 'move'; army: EntityId; x: number; y: number; target?: TargetRef }
  | { t: 'split'; army: EntityId }
  | { t: 'recall'; army: EntityId }
  | { t: 'hold'; army: EntityId }
  /** Pacte (null : retirer la proposition) ; rompre ses pactes vaut l'étiquette « Traître ». */
  | { t: 'pact'; to: PlayerId | null }
  | { t: 'acceptPact'; from: PlayerId }
  | { t: 'breakPact' }
  /** Refonte (étape 4) : proposer ou renouveler un pacte de non-agression ; le rompre (trahison) ; quitter son
   *  alliance (trahison). L'alliance se propose avec `pact`, et l'on répond aux deux avec `answer`. */
  | { t: 'nap'; to: PlayerId }
  | { t: 'breakNap'; with: PlayerId }
  | { t: 'leaveAlliance' }
  /** Ouvre ou ferme le commerce avec un royaume (les caravanes ne circulent que s'il est ouvert des deux côtés). */
  | { t: 'trade'; with: PlayerId; open: boolean }
  /** Propose un échange commercial (ouvre son commerce) ou demande le droit de passage sur ses terres. */
  | { t: 'offer'; kind: 'trade' | 'passage'; to: PlayerId }
  /** Accepte ou refuse une proposition reçue. */
  | { t: 'answer'; kind: OfferKind; from: PlayerId; accept: boolean; reason?: string }
  /** Ouvre ou ferme ses terres et ses routes à un royaume. */
  | { t: 'passage'; with: PlayerId; open: boolean };

export type OfferKind = 'pact' | 'trade' | 'passage' | 'nap';

// ---- Événements ------------------------------------------------------------

export interface Side { owner: PlayerId; count: number }

export type GameEvent =
  /** Fin d'une bataille : bilan (soldats engagés de chaque camp, survivants). */
  | { e: 'combat'; x: number; y: number; a: Side; b: Side; winner: PlayerId | null; left: number; fronts?: number; seconds?: number }
  | { e: 'destroyed'; x: number; y: number; kind: BuildingKind; owner: PlayerId; by: PlayerId | null }
  | { e: 'captured'; x: number; y: number; id: EntityId; from: PlayerId; by: PlayerId }
  | { e: 'shot'; x: number; y: number; tx: number; ty: number; owner: PlayerId }
  | { e: 'raided'; x: number; y: number; owner: PlayerId; by: PlayerId; gold: number }
  | { e: 'neutralTaken'; x: number; y: number; kind: BuildingKind; by: PlayerId; gold: number; town?: TownKind; id?: EntityId }
  /** Château détruit ; `left` : châteaux qui restent à son propriétaire (0 : éliminé). */
  | { e: 'castleFell'; x: number; y: number; owner: PlayerId; by: PlayerId; left: number; gold: number; buildings: number }
  | { e: 'castleBuilt'; x: number; y: number; owner: PlayerId; id: EntityId }
  /** Siège d'un de ses bâtiments (au début, puis régulièrement) : alerte cliquable du propriétaire. */
  | { e: 'loot'; to: PlayerId; from: PlayerId | null; gold: number; x: number; y: number }
  | { e: 'siegeAlert'; owner: PlayerId; by: PlayerId; id: EntityId; kind: BuildingKind; x: number; y: number; count: number }
  /** Une armée sort d'un château (effet visuel de sortie en file). */
  | { e: 'levied'; owner: PlayerId; x: number; y: number; army: EntityId; count: number }
  /** Deux armées d'un joueur fusionnent. */
  | { e: 'ambush'; x: number; y: number; by: PlayerId; owner: PlayerId; count: number; target: number; /** La colonne a été coupée. */ cut: boolean }
  | { e: 'merged'; owner: PlayerId; x: number; y: number; count: number; /** Rework « routes » : l'armée absorbée et le bâtiment qui récupère sa place (sa bannière y retourne). */ army?: EntityId; home?: EntityId; into?: EntityId }
  | { e: 'eliminated'; player: PlayerId; by: PlayerId | null; cause: string }
  | { e: 'victory'; players: PlayerId[]; how: VictoryKind }
  | { e: 'pactBroken'; player: PlayerId }
  /** Charrette de grain interceptée (cargaison volée). */
  | { e: 'convoyLooted'; x: number; y: number; by: PlayerId; owner: PlayerId; gold: number }
  | { e: 'pactOffer'; from: PlayerId; to: PlayerId }
  | { e: 'pact'; a: PlayerId; b: PlayerId }
  /** Un royaume ouvre ou ferme son commerce avec un autre. */
  | { e: 'trade'; from: PlayerId; to: PlayerId; open: boolean }
  /** Proposition d'échange ou demande de passage, et réponse. */
  | { e: 'offer'; kind: 'trade' | 'passage' | 'nap'; from: PlayerId; to: PlayerId }
  /** Refonte (étape 4) : pacte de non-agression conclu, expiré ; trahison (pacte rompu ou alliance quittée). */
  | { e: 'nap'; a: PlayerId; b: PlayerId; seconds: number }
  | { e: 'napEnd'; a: PlayerId; b: PlayerId }
  | { e: 'betrayal'; player: PlayerId; with: PlayerId[]; kind: 'nap' | 'alliance' }
  | { e: 'offerAnswer'; kind: OfferKind; from: PlayerId; to: PlayerId; accept: boolean; reason?: string }
  /** Un royaume ouvre ou ferme ses terres à un autre. */
  | { e: 'passage'; from: PlayerId; to: PlayerId; open: boolean }
  /** Armée entrée sans droit de passage sur les terres de `owner` : acte hostile annoncé (`war` : pas alliés). */
  | { e: 'trespass'; owner: PlayerId; by: PlayerId; x: number; y: number; count: number; war: boolean }
  /** Une grande armée se met en marche (visible de tous). */
  | { e: 'march'; owner: PlayerId; count: number; x: number; y: number; tx: number; ty: number }
  /** Tour de guet : une troupe ennemie passe en vue (journal du propriétaire). */
  | { e: 'towerAlert'; owner: PlayerId; by: PlayerId; count: number; x: number; y: number; tower: EntityId }
  | { e: 'error'; player: PlayerId; msg: string }
  /** Un lieu change de main (pris à un royaume ou à des neutres) ; `garrison` : les survivants qui le tiennent. */
  | { e: 'lieuTaken'; id: EntityId; kind: BuildingKind; x: number; y: number; from: PlayerId; by: PlayerId; garrison: number }
  /** Rework « routes » : fort pris, les `villages` de son fief redeviennent neutres. */
  | { e: 'villageJoined'; id: EntityId; x: number; y: number; by: PlayerId }
  | { e: 'fiefFreed'; id: EntityId; x: number; y: number; from: PlayerId; by: PlayerId; villages: number }
  /** Rework « routes » : village pillé (son fort tient) ; il brûle `seconds` s. */
  | { e: 'pillaged'; id: EntityId; x: number; y: number; owner: PlayerId; by: PlayerId; seconds: number }
  /** Rework « routes » (étape 3) : une colonne de `owner` coupée par `by` ; `front` hommes continuent, `rear` s'arrêtent et se battent. */
  | { e: 'cut'; x: number; y: number; owner: PlayerId; by: PlayerId; front: number; rear: number; /** L'armée de l'arrière (mesures). */ rearId?: EntityId }
  /** Rework « routes » (étape 3) : pont brûlé par `by`, fermé `seconds` s. */
  | { e: 'bridgeBurnt'; edge: number; x: number; y: number; by: PlayerId; seconds: number }
  /** Rework « routes » (étape 3) : charrette de `owner` pillée par une armée de `by`, qui garde ses `men` recrues. */
  | { e: 'cartPillaged'; x: number; y: number; owner: PlayerId; by: PlayerId; men: number }
  /** Une colonne attaque un lieu : bataille contre sa garnison. */
  | { e: 'assault'; id: EntityId; kind: BuildingKind; x: number; y: number; owner: PlayerId; by: PlayerId; count: number }
  /** Une colonne rattrape la colonne ennemie qu'elle visait. */
  | { e: 'intercept'; x: number; y: number; by: PlayerId; owner: PlayerId; count: number; target: number }
  /** Mur de frontière : chantier commencé, achevé, brèche ouverte (par `by`), ou tombé (ses terres perdues, percé de
   *  part en part, rasé par son maître). */
  | { e: 'wall'; what: 'started' | 'built' | 'opened' | 'fell'; id: EntityId; owner: PlayerId; x: number; y: number; why?: 'terres' | 'breche' | 'rase'; by?: PlayerId }
  /** Une colonne de `owner` commence une brèche dans un mur de `by`. */
  | { e: 'breach'; army: EntityId; owner: PlayerId; by: PlayerId; x: number; y: number }
  /** Colonne trop petite pour percer un mur, arrêtée à son pied (P1) : `need`, les points de la brèche. */
  | { e: 'wallStop'; army: EntityId; owner: PlayerId; by: PlayerId; count: number; need: number; x: number; y: number }
  /** Aménagement, engin ou château achevé (refonte, étape 3). */
  | { e: 'built'; id: EntityId; kind: StructureKind | 'engine' | 'castle'; level: number; x: number; y: number; owner: PlayerId }
  /** Un royaume perd son dernier château : il est éliminé, ses `lieux` lieux passent à `by` (Paul, 2026-12-11). */
  | { e: 'kingdomFell'; player: PlayerId; by: PlayerId; lieux: number; x: number; y: number;
    /** Partage (`lieux.fall.split`) : lieux reçus par celui qui a pris le dernier château, redevenus neutres, et par
     *  royaume. */
    toBy?: number; neutral?: number; shares?: Record<PlayerId, number> }
  /** Encerclement (jouabilité 2a) : commence, cesse, ou le lieu vidé passe à celui qui l'encercle. */
  | { e: 'encircled'; id: EntityId; kind: BuildingKind; x: number; y: number; owner: PlayerId; by: PlayerId }
  | { e: 'encircleEnd'; id: EntityId; kind: BuildingKind; x: number; y: number; owner: PlayerId }
  /** Village qui suit son seigneur (`lieux.rally`) : un autre royaume y devient plus influent (il passera à `to` dans
   *  `seconds` s), cela cesse, ou il passe à lui (`men` : la garnison qui rentre chez son ancien maître). */
  | { e: 'rallyStart'; id: EntityId; kind: BuildingKind; x: number; y: number; owner: PlayerId; to: PlayerId; seconds: number }
  | { e: 'rallyEnd'; id: EntityId; kind: BuildingKind; x: number; y: number; owner: PlayerId }
  | { e: 'rallied'; id: EntityId; kind: BuildingKind; x: number; y: number; from: PlayerId; by: PlayerId; men: number }
  | { e: 'encircleFall'; id: EntityId; kind: BuildingKind; x: number; y: number; owner: PlayerId; by: PlayerId }
  /** Engin de siège (étape 4), annoncé à tous : il part (vers `tx`, `ty`), il frappe un lieu, il est détruit. */
  | { e: 'engineOut'; army: EntityId; owner: PlayerId; x: number; y: number; tx: number; ty: number; target: EntityId | null }
  | { e: 'engineStrike'; id: EntityId; kind: BuildingKind; x: number; y: number; owner: PlayerId; by: PlayerId; killed: number; walls: number }
  | { e: 'engineLost'; x: number; y: number; owner: PlayerId }
  /** Ban (jouabilité 2b), annoncé à tous : il part d'un château vers un lieu ; il se disperse (`count` hommes). */
  | { e: 'banOut'; army: EntityId; owner: PlayerId; x: number; y: number; target: EntityId; kind: BuildingKind; tx: number; ty: number; targetOwner: PlayerId }
  | { e: 'banEnd'; x: number; y: number; owner: PlayerId; count: number }
  /** Il ne reste que des alliés : les alliances tombent (un seul vainqueur), sans compter comme trahison. */
  | { e: 'alliancesEnd'; players: PlayerId[] };

// ---- Vue envoyée à un joueur (déjà filtrée par le brouillard) ------------

export interface BuildingView {
  id: EntityId;
  owner: PlayerId;
  kind: BuildingKind;
  x: number;
  y: number;
  r: number;
  level: number;
  garrison: number;
  /** Or/s produit (champs du joueur uniquement). */
  income: number;
  /** Champ : avancement de la pousse (0..1, 1 = productif). */
  growth: number;
  /** Champ : fertilité du sol, ressource spéciale exploitée ; grain stocké et ravitaillement (champs du joueur). */
  fertility?: number;
  resource?: ResourceKind;
  grain?: number;
  supplied?: boolean;
  /** Château hors de vue (toujours visible) : état inconnu. */
  stale?: boolean;
  /** Ville libre (ou ce qu'elle est devenue une fois prise) : sa sorte. Une ville libre non prise est toujours visible,
   *  sa garnison exacte aussi (les gens du pays la connaissent) ; l'interface l'arrondit de loin. */
  town?: TownKind;
  /** Château en chantier : secondes de travaux restantes. */
  build?: number;
  /** Lieu conquis récemment : secondes de consolidation restantes (il rapporte moins). */
  consolid?: number;
  /** Siège en cours : par qui, avancement (0..1). */
  /** p : progression 0–1 ; left : secondes restantes estimées à l'effectif actuel (null : siège arrêté). */
  siege?: { by: PlayerId; p: number; left: number | null };
  /** Château assiégé : aucune armée ne peut en sortir (`siege.blocksSending`). */
  blocked?: boolean;
  /** Bâtiment d'un joueur (hors château achevé) : château dont il dépend, avec qui il part s'il tombe (territory.ts). */
  home?: EntityId;
  /** Village : soldats/s qu'il apporterait à la réserve de son propriétaire hors rendements décroissants (distance au
   *  château le plus proche comprise), et part de la production pleine (1 = près d'un château). */
  production?: number;
  distanceFactor?: number;
  /** Champ occupé par une armée ennemie : pillé, ne produit plus. */
  raided?: boolean;
  /** Lieu : plafond de garnison (la production s'arrête au-delà), défense de la garnison (multiplicateur), facteur de
   *  production tiré du sol, bataille en cours devant lui. Hors de vue, un lieu d'un royaume a `garrison` −1 et `stale`. */
  cap?: number;
  defense?: number;
  prodMult?: number;
  battle?: EntityId;
  /** Lieu : ses emplacements d'aménagement (null : vide ; `level` actif, `next` en chantier pour `left` s). Visibles de
   *  tous, comme le lieu. */
  structures?: ({ kind: StructureKind; level: number; next: number; left: number } | null)[];
  /** Château : engin de siège (s de chantier restantes, 0 : prêt), visible de tous. */
  engine?: number;
  /** Lieu encerclé (visible de tous) : par qui, et dans combien de secondes il passe à lui (garnison connue seulement). */
  encircled?: { by: PlayerId; left?: number };
  /** Village d'un royaume (`lieux.rally`) : il suit l'influence et ne se prend pas en bataille. `rally` : il passe à
   *  `to` dans `left` s ; `heldBy` : le lieu de son maître le plus influent sur lui (visible de tous). */
  rally?: { to: PlayerId; left: number };
  heldBy?: EntityId;
  /** Rework « routes » : village pillé, secondes où il brûle encore. */
  burning?: number;
  /** Rework « routes » : village, le fort ou le château où vont ses recrues (son fief). */
  seat?: EntityId;
  /** Rework « routes » : village neutre qui se rallie à `to` (`f` : part faite, de 0 à 1 ; `paused` : une armée d'un autre royaume y est postée). */
  join?: { to: PlayerId; f: number; paused?: boolean };
  /** Village à moi dont le fort ou le château est plein : sa charrette attend (vu de son maître seulement). */
  waiting?: boolean;
  /** Rework « routes » (une armée par bâtiment militaire) : fort ou château dont l'armée est dehors (son id ; mât vide). */
  out?: EntityId;
  /** Rework « routes » : fort ou château au-dessus de son plafond, hommes qui le quittent par seconde. */
  deserting?: number;
  /** Bourg ou ville qui devient un château (visible de tous) : secondes de chantier restantes. */
  raise?: number;
}

export interface ArmyView {
  id: EntityId;
  owner: PlayerId;
  count: number;
  x: number;
  y: number;
  r: number;
  holding: boolean;
  sieging: EntityId | null;
  /** Trajet restant (armées du joueur ; rework « routes » : toute armée vue de près). */
  path?: Vec[];
  /** Rework « routes » : sommets du trajet derrière la tête (corps du régiment), du plus ancien au plus récent. */
  trail?: Vec[];
  /** Vue de loin : effectif arrondi par tranches, position seulement. */
  approx?: boolean;
  /** Engagée dans une bataille (immobilisée). */
  battle?: EntityId;
  /** Colonne du joueur : sa cible et son lieu de départ. */
  target?: TargetRef;
  source?: EntityId;
  /** Elle emmène un engin de siège : vue de tous, avec le point qu'elle vise (flèche d'annonce). */
  engine?: { tx: number; ty: number };
  /** Colonne du ban : vue de tous, avec le lieu qu'elle vise et les secondes avant qu'elle se disperse. */
  ban?: { tx: number; ty: number; left: number };
  /** Ronge un mur ennemi. */
  breach?: boolean;
  /** Rework « routes » : fort ou château d'où elle est partie (visible de tous) ; elle a le porte-drapeau ; sa maison
   *  est tombée (bannière déchirée). */
  home?: EntityId;
  standard?: boolean;
  torn?: boolean;
  /** Rework « routes » : en embuscade (`false` : en route vers sa place, `true` : elle guette au bord de la route). */
  ambush?: boolean;
  /** Rework « routes » : marche plus lente sur ce tronçon (gué ou hors route) : pas plus court et traces. */
  slow?: 'ford' | 'off';
  /** Arrêtée au pied d'un mur ennemi trop solide pour elle : les hommes qu'il faudrait pour la brèche. */
  wallStop?: number;
  /** Rework « routes » (ravitaillement) : colonne de renfort, et l'armée qu'elle rejoint. */
  supply?: EntityId;
}

/** Mur de frontière, vu de tous : ses cases du territoire et leur solidité (`build` : secondes de chantier restantes). */
export interface WallView { id: EntityId; owner: PlayerId; cells: number[]; hp: number[]; build?: number }

/** Charrette de grain (vue si dans la vision). */
/** Pont (rework « routes », étape 3) : arête du réseau, secondes avant sa réouverture (0 : ouvert) et avant de
 *  pouvoir le brûler de nouveau. */
export interface BridgeView { edge: number; left: number; cool: number }

/** Charrette de recrues (rework « routes », étape 3) ; `dx`, `dy` : sa direction. */
export interface WagonView { id: EntityId; owner: PlayerId; x: number; y: number; men: number; dx: number; dy: number }

export interface CartView {
  id: EntityId;
  owner: PlayerId;
  x: number;
  y: number;
  /** Chargée (à l'aller) ou à vide (retour). */
  loaded: boolean;
}

/** Bataille en cours : effectifs actuels et engagés de chaque camp. */
/** Un camp d'une bataille vu par le client. `mods` : effets de position actifs dans ce camp (montagne, gué), chacun
 *  avec sa valeur effective (après plafond, pour une garnison qui a déjà un bonus propre). */
export interface BattleSideView {
  owner: PlayerId; count: number; engaged: number; mods: PositionMod[];
  /** Camp d'une garnison : le lieu défendu et sa défense (multiplicateur, plafonné). */
  lieu?: EntityId;
  defense?: number;
}

export interface BattleView {
  id: EntityId;
  x: number;
  y: number;
  a: BattleSideView;
  b: BattleSideView;
  /** Secondes écoulées. */
  since: number;
  /** Rework « routes », bataille à plusieurs fronts (Paul, 2026-12-15) : direction de chaque front du camp qui attaque
   *  (radians, vers d'où il vient), quel camp est attaqué (`core`), et s'il est encerclé. Absent : un seul front. */
  fronts?: number[];
  core?: 'a' | 'b';
  encircled?: boolean;
}

/** Ressource spéciale (visible de tous dès le départ). */
export interface ResourceView {
  id: EntityId;
  kind: ResourceKind;
  x: number;
  y: number;
}

/** Lien commercial entre deux marchés (mêmes royaumes, ou commerce ouvert des deux côtés ; visible de tous). */
export interface RouteView {
  id: EntityId;
  a: EntityId;
  b: EntityId;
  ownerA: PlayerId;
  ownerB: PlayerId;
  /** Positions des deux marchés (lignes dorées du commerce). */
  ax: number; ay: number; bx: number; by: number;
  length: number;
  /** Or apporté par chaque caravane, à chaque bout. */
  gold: number;
  /** Maturité : multiplicateur (×1 → ×trade.maxMult) et part atteinte (0–1). */
  mult: number;
  mature: number;
}

/** Convoi de marchandises en chemin (visible de tous). */
export interface CaravanView {
  id: EntityId;
  route: EntityId;
  owner: PlayerId;
  x: number;
  y: number;
}

/** Grande armée en marche, signalée à tous même dans le brouillard (effectif arrondi). */
export interface MarchView {
  id: EntityId;
  owner: PlayerId;
  count: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
}

export interface PlayerView {
  id: PlayerId;
  name: string;
  color: number;
  /** Motif de la zone politique (0 = uni). */
  pattern: number;
  alive: boolean;
  isBot: boolean;
  rank: number | null;
  allies: PlayerId[];
  /** Ce joueur a ouvert le commerce avec moi ; m'ouvre ses terres. */
  tradeWithMe: boolean;
  passageForMe: boolean;
  /** Personnalité (bots, pour l'étiquette de débogage). */
  personality: Personality | null;
  /** À qui ce joueur propose un pacte (visible du destinataire et de lui-même). */
  pactTo: PlayerId | null;
  /** A rompu un pacte récemment (étiquette « Traître »). */
  traitor: boolean;
  /** Marque du traître (`lieux.betrayal`) : secondes restantes de recrutement réduit (absent : aucune). */
  traitorLeft?: number;
  /** Puissance estimée (soldats + revenu + châteaux), arrondie sauf pour soi. Refonte : le nombre de lieux. */
  power: number;
  /** Lieux possédés (visibles de tous sur la carte politique). */
  lieux: number;
  /** Trahisons (refonte) : pactes rompus et alliances quittées, pour toute la partie. */
  betrayals: number;
  /** Secondes restantes du pacte de non-agression entre ce royaume et moi (absent : aucun). */
  nap?: number;
}

export interface IncomeView {
  castle: number;
  fields: number;
  holdings: number;
  /** Revenu moyen du commerce (or apporté par les caravanes). */
  trade: number;
  /** Dépenses par seconde : entretien des soldats, recrutement (tant que la réserve se remplit). */
  upkeep: number;
  recruit: number;
}

export interface MeView {
  id: PlayerId;
  gold: number;
  /** Plafond du trésor (selon les châteaux) ; or perdu au-delà depuis le début de la partie. */
  goldCap: number;
  goldLost: number;
  /** Châteaux perdus récemment : pas de nouveau château à moins de `castles.rebuildBan.radius` (secondes restantes). */
  castleBans: { x: number; y: number; left: number }[];
  /** Revenu net par seconde (dépenses déduites) et son détail. */
  income: number;
  breakdown: IncomeView;
  /** Prix du prochain champ. */
  fieldCost: number;
  alive: boolean;
  /** Premier château (le seul au début). */
  castleId: EntityId | null;
  /** Emplacement de départ : pendant le placement, le château se déplace à moins de `placement.moveRadius` de lui. */
  home?: Vec;
  /** Soldats en tout : réserve et armées. Refonte : hommes dans les lieux et les colonnes. */
  soldiers: number;
  /** Lieux possédés ; hommes dans les lieux (garnisons) et en colonnes. */
  lieux: number;
  men: number;
  /** Réserve (hors carte), plafond et production (soldats/s, 0 au-dessus du plafond). */
  reserve: number;
  reserveCap: number;
  production: number;
  /** Armées en campagne et limite (`army.perCastle` par château, `army.maxCampaign` au plus). */
  maxArmies: number;
  campaign: number;
  inArmies: number;
  /** Châteaux possédés et prix du prochain (en hommes, `lieux.raise`) ; secondes avant de pouvoir en élever un après
   *  une perte (0 : possible) ; châteaux perdus depuis le début. */
  castles: number;
  nextCastle: number;
  raiseIn?: number;
  castlesLost?: number;
  rank: number | null;
  cause: string | null;
  survivedTicks: number;
  /** Royaumes avec qui j'ai ouvert le commerce ; à qui j'ouvre mes terres. */
  tradeOpen: PlayerId[];
  passageOpen: PlayerId[];
  /** Propositions reçues (secondes restantes) et envoyées. */
  offers: { kind: OfferKind; from: PlayerId; left: number }[];
  offersSent: { kind: OfferKind; to: PlayerId }[];
  /** Ban (jouabilité 2b) : secondes avant le prochain (0 : prêt). */
  banIn?: number;
}

/** Emplacement de départ pendant le placement : qui l'a pris, et ce qu'on en montre au survol. */
export interface SpotView {
  x: number;
  y: number;
  by: PlayerId | null;
  fertility: number;
  /** Lieux neutres à moins de `lieux.placement.near` u. */
  lieux: { village: number; bourg: number; ville: number };
  /** Distance à l'eau et au gué le plus proche (u, plafonnées à `lieux.placement.infoReach`). */
  water: number;
  ford: number;
}

/** Flèche en vol : de (`x0`, `y0`) vers l'homme de l'armée `army` à (`dx`, `dy`) de sa tête au départ ; tirée au tick
 *  `shot`, elle tombe au tick `land`. */
export interface ArrowView { x0: number; y0: number; army: EntityId; dx: number; dy: number; shot: number; land: number; hit: boolean }

export interface WorldView {
  tick: number;
  phase: GamePhase;
  /** Ticks restants pour placer son château. */
  placementLeft: number;
  /** Placement : les emplacements de départ (vide ensuite). */
  spots: SpotView[];
  /** Spectateur : aucun royaume, toute la carte visible. */
  spectator: boolean;
  me: MeView;
  players: PlayerView[];
  buildings: BuildingView[];
  armies: ArmyView[];
  /** Rework « routes » : flèches en vol vues (tirées d'un fort ou d'un château). */
  arrows?: ArrowView[];
  /** Rework « routes » (étape 3) : ponts brûlés (`left` : secondes avant réouverture) et ponts en recharge (`cool`). */
  bridges?: BridgeView[];
  /** Rework « routes » (étape 3) : secondes avant que je puisse brûler un pont. */
  burnIn?: number;
  /** Rework « routes » (étape 3) : charrettes de recrues vues. */
  wagons?: WagonView[];
  walls: WallView[];
  /** Grandes armées en marche (flèches visibles de tous). */
  marches: MarchView[];
  routes: RouteView[];
  /** Routes émergentes (visibles de tous) : cellule de navigation × 4 + intensité (1 à 3). */
  roads: number[];
  caravans: CaravanView[];
  carts: CartView[];
  battles: BattleView[];
  resources: ResourceView[];
  /** Territoire de chaque royaume (grille partagée, ne pas modifier). */
  territory: TerritoryGrid;
  events: GameEvent[];
  winners: PlayerId[];
  /** Camps restants (joueurs seuls ou alliances). */
  kingdoms: number;
  /** Comment la partie a été gagnée (null tant qu'elle dure). */
  victory: VictoryKind | null;
  /** Domination par la puissance : `lord` représente le camp le plus puissant, `share` sa part de la puissance de tous
   *  les royaumes en vie (%), `mine` celle du camp du joueur (%). Seuil et début : CONFIG.domination. */
  domination: { lord: PlayerId | null; share: number; mine: number };
  /** Trêve du début : secondes restantes pendant lesquelles les châteaux sont inattaquables (0 : finie). */
  truce: number;
  /** Trêve des châteaux : secondes restantes pendant lesquelles aucun château n'est attaquable (0 : finie). */
  castleTruce?: number;
}

export type VictoryKind = 'kingdom' | 'domination' | 'score';
