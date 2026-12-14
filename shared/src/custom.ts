// Partie personnalisée (bac à sable) : chaque option change une clé de CONFIG pour une partie seulement, sans règle
// dupliquée. Le catalogue ne garde que les clés lues par le jeu actuel (lieux et colonnes), vérifiées par
// `npm run config-usage -w server` (docs/mesures/config-usage.txt) ; les clés des anciens systèmes n'y sont pas.
// Par défaut, tout redonne exactement la partie normale.
import { CONFIG, DIFFICULTIES, MAP_NAMES, MAP_TYPES, type Difficulty, type MapType } from './config';

/** Valeur d'une option : nombre, oui/non, choix, ou ensemble de choix. */
export type CustomValue = number | boolean | string | string[];

export type CustomTab = 'carte' | 'lieux' | 'depart' | 'regles' | 'amenagements' | 'diplomatie' | 'bots' | 'observation';

export const CUSTOM_TABS: { id: CustomTab; label: string }[] = [
  { id: 'carte', label: 'Carte et terrain' },
  { id: 'lieux', label: 'Lieux' },
  { id: 'depart', label: 'Départ et trêve' },
  { id: 'regles', label: 'Combat et territoire' },
  { id: 'amenagements', label: 'Aménagements et outils' },
  { id: 'diplomatie', label: 'Diplomatie' },
  { id: 'bots', label: 'Bots' },
  { id: 'observation', label: 'Observation' },
];

export interface CustomOption {
  /** Chemin de la clé dans CONFIG (indices de tableau compris : `lieux.start.distance.0`). */
  key: string;
  tab: CustomTab;
  /** Titre du bloc dans l'onglet. */
  group: string;
  /** Sous-bloc (difficulté des bots), si le bloc en a. */
  sub?: string;
  label: string;
  /** Infobulle, une phrase. */
  tip: string;
  kind: 'number' | 'bool' | 'choice' | 'set';
  min?: number;
  max?: number;
  step?: number;
  /** Nombre entier. */
  int?: boolean;
  unit?: string;
  choices?: { value: string; label: string }[];
  /** N'agit qu'en mesure (`npm run sim`), pas dans le navigateur. */
  simOnly?: boolean;
  /** Interrupteur d'un système : les options du même bloc n'agissent que s'il est coché. */
  toggle?: boolean;
}

// ------------------------------------------------------------------ valeurs par défaut

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Copie profonde de données de réglage (objets, tableaux, nombres dont Infinity, chaînes, booléens). */
function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clone) as T;
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) as T;
  return v;
}

/** Copie de CONFIG au chargement du module, avant toute partie : la partie normale. */
export const CONFIG_DEFAULTS: typeof CONFIG = clone(CONFIG);

/** Remet CONFIG aux valeurs de la partie normale, en place (les objets gardés par les modules restent les mêmes). */
export function resetConfig() {
  restore(CONFIG as unknown as Record<string, unknown>, CONFIG_DEFAULTS as unknown as Record<string, unknown>);
}

function restore(into: Record<string, unknown> | unknown[], from: Record<string, unknown> | unknown[]) {
  if (Array.isArray(into) && Array.isArray(from)) {
    if (into.length !== from.length) { into.length = 0; for (const v of from) into.push(clone(v)); return; }
    for (let i = 0; i < from.length; i++) {
      const a = into[i], b = from[i];
      if ((isObj(a) && isObj(b)) || (Array.isArray(a) && Array.isArray(b))) restore(a, b);
      else into[i] = clone(b);
    }
    return;
  }
  const t = into as Record<string, unknown>, f = from as Record<string, unknown>;
  for (const k of Object.keys(t)) if (!(k in f)) delete t[k];
  for (const [k, b] of Object.entries(f)) {
    const a = t[k];
    if ((isObj(a) && isObj(b)) || (Array.isArray(a) && Array.isArray(b))) restore(a, b);
    else t[k] = clone(b);
  }
}

/** Valeur d'une clé (chemin à points) dans un objet. */
export function getPath(root: unknown, key: string): unknown {
  let o: unknown = root;
  for (const part of key.split('.')) {
    if (o === null || typeof o !== 'object') return undefined;
    o = (o as Record<string, unknown>)[part];
  }
  return o;
}

function setPath(root: unknown, key: string, value: unknown) {
  const parts = key.split('.');
  let o = root as Record<string, unknown>;
  for (const part of parts.slice(0, -1)) {
    const next = o[part];
    if (next === null || typeof next !== 'object') throw new Error(`Clé inconnue : ${key}`);
    o = next as Record<string, unknown>;
  }
  o[parts[parts.length - 1]] = Array.isArray(value) ? [...value] : value;
}

/** Valeur de la partie normale pour une option. */
export const defaultValue = (key: string): CustomValue => getPath(CONFIG_DEFAULTS, key) as CustomValue;

/** Valeur en cours (CONFIG). */
export const currentValue = (key: string): CustomValue => getPath(CONFIG, key) as CustomValue;

export function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i]);
  return a === b;
}

// ------------------------------------------------------------------ catalogue

type Opt = Omit<CustomOption, 'tab' | 'group'>;
const n = (key: string, label: string, tip: string, min: number, max: number, step: number, unit = ''): Opt =>
  ({ key, label, tip, kind: 'number', min, max, step, int: Number.isInteger(step) && Number.isInteger(min), ...(unit ? { unit } : {}) });
const on = (key: string, label: string, tip: string): Opt => ({ key, label, tip, kind: 'bool', toggle: true });
const yes = (key: string, label: string, tip: string): Opt => ({ key, label, tip, kind: 'bool' });
const block = (tab: CustomTab, group: string, opts: Opt[], sub?: string): CustomOption[] =>
  opts.map((o) => ({ ...o, tab, group, ...(sub ? { sub } : {}) }));

const KIND_NAMES = { village: 'Villages', bourg: 'Bourgs', ville: 'Villes', castle: 'Châteaux' } as const;
const KIND_CHOICES = [{ value: 'village', label: 'Village' }, { value: 'bourg', label: 'Bourg' }, { value: 'ville', label: 'Ville' }];
export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: 'Facile', normal: 'Normal', hard: 'Difficile' };

/** Clés de `terrain` (base de toutes les cartes) et leurs bornes ; reprises pour les préréglages des cartes. */
const TERRAIN: Record<string, [string, string, number, number, number, string?]> = {
  lakeShare: ['Lacs et mer', 'Part de la carte sous l’eau (lacs, mer).', 0, 0.7, 0.01],
  mountainShare: ['Montagnes', 'Part de la terre en montagne : marche lente, colonnes plus fortes au combat.', 0, 0.6, 0.01],
  peakShare: ['Pics', 'Part des sommets infranchissables au cœur des montagnes.', 0, 0.3, 0.005],
  forestMoisture: ['Seuil des forêts', 'Humidité au-dessus de laquelle une plaine devient forêt : plus bas, plus de forêts.', 0.2, 0.95, 0.01],
  elevationScale: ['Échelle du relief', 'Taille des massifs et des bassins : plus grand, reliefs plus étendus.', 200, 3000, 50, 'u'],
  moistureScale: ['Échelle de l’humidité', 'Taille des zones humides et sèches, donc des massifs forestiers.', 200, 2500, 50, 'u'],
  rivers: ['Rivières', 'Nombre de rivières tracées depuis les hauteurs.', 0, 20, 1],
  riverWidth: ['Largeur des rivières', 'Largeur d’une rivière, infranchissable hors des gués.', 10, 120, 2, 'u'],
  minRiverLength: ['Longueur minimale d’une rivière', 'Une rivière plus courte n’est pas gardée.', 100, 4000, 50, 'u'],
  fordEvery: ['Espacement des gués', 'Un gué toutes les N unités de rivière.', 100, 3000, 20, 'u'],
  fordRadius: ['Taille des gués', 'Rayon d’un gué, où une colonne se bat mal.', 10, 100, 2, 'u'],
};
const FERTILITY: Record<string, [string, string, number, number, number, string?]> = {
  min: ['Fertilité minimale', 'Fertilité du sol le plus pauvre, où les lieux produisent le moins (facteur de production pauvre).', 0, 2, 0.05],
  max: ['Fertilité maximale', 'Fertilité du sol le plus riche, où les lieux produisent le plus (facteur de production riche).', 0.5, 4, 0.05],
  waterRange: ['Portée du bonus de l’eau', 'Le sol est plus riche jusqu’à cette distance d’une rivière ou d’un lac.', 0, 1200, 10, 'u'],
  richFrom: ['Seuil des plaines riches', 'Plus bas, plus de plaines riches loin de l’eau.', 0, 1, 0.01],
};

function mapPresetOptions(): CustomOption[] {
  const out: CustomOption[] = [];
  for (const m of MAP_TYPES) {
    const p = CONFIG_DEFAULTS.maps[m], name = MAP_NAMES[m];
    const add = (o: Opt) => out.push({ ...o, tab: 'carte', group: 'Préréglages des cartes', sub: name });
    const scale = (p as { worldScale?: number }).worldScale;
    if (scale !== undefined) add(n(`maps.${m}.worldScale`, 'Agrandissement', `${name} : la carte est agrandie d’autant (même terre par joueur malgré l’eau).`, 0.5, 2, 0.05, '×'));
    for (const k of Object.keys(p.terrain ?? {})) {
      const [label, tip, min, max, step, unit] = TERRAIN[k];
      add(n(`maps.${m}.terrain.${k}`, label, `${name} : ${tip.charAt(0).toLowerCase()}${tip.slice(1)} Remplace la valeur de base.`, min, max, step, unit));
    }
    for (const k of Object.keys(p.fertility ?? {})) {
      const [label, tip, min, max, step, unit] = FERTILITY[k];
      add(n(`maps.${m}.fertility.${k}`, label, `${name} : ${tip.charAt(0).toLowerCase()}${tip.slice(1)} Remplace la valeur de base.`, min, max, step, unit));
    }
    if (p.water?.minRegion !== undefined) add(n(`maps.${m}.water.minRegion`, 'Île reliée par un gué', `${name} : une île d’au moins N cellules de 20 u est reliée au reste par un gué.`, 5, 400, 5));
    if (p.river) {
      add(n(`maps.${m}.river.halfWidth`, 'Demi-largeur du grand fleuve', `${name} : demi-largeur du fleuve qui coupe la carte.`, 20, 250, 5, 'u'));
      add(n(`maps.${m}.river.meander`, 'Méandres', `${name} : amplitude des méandres, en part de la carte.`, 0, 0.3, 0.01));
      add(n(`maps.${m}.river.fordEvery`, 'Gués du fleuve', `${name} : un gué toutes les N unités de fleuve.`, 200, 4000, 50, 'u'));
    }
  }
  return out;
}

function kindOptions(): CustomOption[] {
  const out: CustomOption[] = [];
  for (const k of ['village', 'bourg', 'ville', 'castle'] as const) {
    const opts: Opt[] = [
      n(`lieux.kinds.${k}.production`, 'Production', 'Hommes produits par seconde (avant la fertilité), jusqu’au plafond.', 0, 5, 0.05, 'h/s'),
      n(`lieux.kinds.${k}.cap`, 'Plafond', 'La production s’arrête au plafond ; un renfort peut le dépasser, les hommes en trop désertent.', 10, 1000, 5, 'h'),
    ];
    if (k !== 'castle') opts.push(n(`lieux.kinds.${k}.neutral`, 'Garnison neutre', 'Hommes d’un lieu neutre de cette sorte, fixes.', 0, 400, 1, 'h'));
    opts.push(
      n(`lieux.kinds.${k}.defense`, 'Défense', 'Force de la garnison × N (remparts en plus, sous le plafond de défense).', 0.5, 3, 0.05, '×'),
      n(`lieux.kinds.${k}.influence`, k === 'castle' ? 'Influence maximale' : 'Rayon d’influence',
        k === 'castle' ? 'Rayon d’influence d’un château au plus (base + par lieu du royaume).' : 'Portée de son territoire, qui suit le terrain.', 100, 1200, 10, 'u'),
      n(`lieux.kinds.${k}.slots`, 'Emplacements', 'Aménagements possibles dans ce lieu (remparts, caserne).', 0, 2, 1),
    );
    out.push(...block('lieux', KIND_NAMES[k], opts));
  }
  return out;
}

const BOT_LIMITS: Record<string, [string, string, number, number, number, string?] | [string, string]> = {
  margin: ['Supériorité exigée', 'Le bot n’attaque que si sa force envoyée vaut N × la défense estimée.', 1, 3, 0.05, '×'],
  keep: ['Part gardée', 'Part des hommes gardée dans chaque lieu à chaque levée.', 0, 0.9, 0.05],
  castleKeep: ['Part gardée au château', 'Part des hommes gardée dans un château à chaque levée.', 0, 0.9, 0.05],
  reach: ['Portée d’une attaque', 'Distance au plus entre un lieu source et sa cible.', 300, 3000, 50, 'u'],
  leaderBias: ['Préférence pour le leader', 'Score des lieux du leader × N : plus petit, plus visé.', 0.2, 1.5, 0.05, '×'],
  worksEvery: ['Rythme des chantiers', 'Au plus un château, engin, mur ou aménagement toutes les N s.', 5, 300, 5, 's'],
  sources: ['Lieux par levée', 'Une levée ordinaire part de N lieux au plus.', 1, 20, 1],
  focus: ['Durée de la cible', 'Un royaume choisi comme cible est suivi N s.', 0, 900, 10, 's'],
  engines: ['Engins de siège', 'Le bot bâtit et emmène des engins de siège.'],
  diploEvery: ['Rythme diplomatique', 'Au plus une décision diplomatique toutes les N s.', 5, 300, 5, 's'],
  betray: ['Probabilité de trahir', 'Chance de rompre le pacte d’un partenaire devenu leader, à chaque décision.', 0, 1, 0.05],
  gatherSeconds: ['Rayon du rassemblement', 'Avant une grande levée, rassemble les lieux à moins de N s de marche.', 0, 300, 5, 's'],
  grandKeep: ['Part gardée (grande levée)', 'Part des hommes gardée dans chaque lieu qui rejoint une grande levée.', 0, 0.9, 0.05],
  grandEvery: ['Rythme des grandes levées', 'Au plus une grande levée contre un château toutes les N s.', 10, 600, 10, 's'],
};
const HUMAN: Record<string, [string, string, number, number, number, string?]> = {
  'reaction.0': ['Réaction (min.)', 'Délai le plus court entre voir un événement et y réagir.', 0, 30, 0.5, 's'],
  'reaction.1': ['Réaction (max.)', 'Délai le plus long entre voir un événement et y réagir.', 0, 60, 0.5, 's'],
  focusZones: ['Zones surveillées', 'Endroits de la carte regardés à la fois (sa « caméra »).', 1, 6, 1],
  focusRadius: ['Rayon d’une zone', 'Taille de chaque zone surveillée.', 200, 2000, 25, 'u'],
  'glance.0': ['Attention (min.)', 'Temps le plus court avant de regarder ailleurs.', 1, 60, 0.5, 's'],
  'glance.1': ['Attention (max.)', 'Temps le plus long avant de regarder ailleurs.', 1, 90, 0.5, 's'],
  'discovery.0': ['Découverte (min.)', 'Délai le plus court pour remarquer un événement hors de ses zones.', 0, 120, 1, 's'],
  'discovery.1': ['Découverte (max.)', 'Délai le plus long pour remarquer un événement hors de ses zones.', 0, 180, 1, 's'],
  alertNotice: ['Alerte remarquée', 'Une alerte qui le touche est remarquée en N × le délai de découverte.', 0.05, 1, 0.05, '×'],
  actionGap: ['Rythme des ordres', 'Au plus un ordre toutes les N s.', 0.5, 30, 0.5, 's'],
  outbox: ['Ordres prévus', 'Ordres en attente au plus (le reste est redécidé).', 1, 10, 1],
  commit: ['Engagement', 'Un plan est tenu N s avant d’être remis en cause, sauf menace grave.', 0, 300, 5, 's'],
};

function botOptions(): CustomOption[] {
  const out: CustomOption[] = [];
  for (const d of DIFFICULTIES) {
    const sub = DIFFICULTY_NAMES[d];
    out.push(...block('bots', 'Limites par difficulté', Object.entries(BOT_LIMITS).map(([k, v]) =>
      v.length === 2 ? yes(`lieux.bots.${d}.${k}`, v[0], v[1]) : n(`lieux.bots.${d}.${k}`, v[0], v[1], v[2], v[3], v[4], v[5])), sub));
    out.push(...block('bots', 'Limites humaines par difficulté', Object.entries(HUMAN).map(([k, v]) =>
      n(`bots.human.${d}.${k}`, v[0], v[1], v[2], v[3], v[4], v[5])), sub));
  }
  return out;
}

/** Toutes les options de la partie personnalisée, dans l'ordre d'affichage. */
export const CUSTOM_OPTIONS: CustomOption[] = [
  // 1. Carte et terrain (type, graine, taille et rivaux : menu)
  ...block('carte', 'Taille de la carte', [
    n('mapSize.margin', 'Marge au bord', 'Terre comptée entre le bord et les royaumes dans la taille équilibrée.', 0, 800, 10, 'u'),
    n('mapSize.balancedSpacing', 'Espacement équilibré', 'Distance entre royaumes visée par la taille équilibrée : plus grand, carte plus vaste.', 400, 2000, 10, 'u'),
    n('mapSize.minSpacing', 'Espacement minimal', 'Sous cet espacement entre royaumes, la carte est agrandie même si la taille choisie est plus petite.', 300, 1500, 10, 'u'),
  ]),
  ...block('carte', 'Terrain (base de toutes les cartes)', Object.entries(TERRAIN).map(([k, [label, tip, min, max, step, unit]]) =>
    n(`terrain.${k}`, label, tip, min, max, step, unit))),
  ...mapPresetOptions(),
  ...block('carte', 'Fertilité', Object.entries(FERTILITY).map(([k, [label, tip, min, max, step, unit]]) =>
    n(`fertility.${k}`, label, tip, min, max, step, unit))),
  ...block('carte', 'Vitesse de marche', [
    n('speed.base', 'Vitesse de base', 'Vitesse d’une colonne de 50 hommes en plaine, hors route.', 10, 200, 1, 'u/s'),
    n('speed.plain', 'Plaine', 'Multiplicateur de vitesse en plaine.', 0.05, 3, 0.05, '×'),
    n('speed.forest', 'Forêt', 'Multiplicateur de vitesse en forêt.', 0.05, 3, 0.05, '×'),
    n('speed.mountain', 'Montagne', 'Multiplicateur de vitesse en montagne.', 0.05, 3, 0.05, '×'),
    n('speed.ford', 'Gué', 'Multiplicateur de vitesse sur un gué.', 0.05, 3, 0.05, '×'),
  ]),

  // 2. Lieux
  ...block('lieux', 'Nombre et répartition', [
    n('lieux.perPlayer', 'Lieux neutres par joueur', 'Villages, bourgs et villes posés pour chaque joueur, villages de départ compris.', 0, 30, 1),
    n('lieux.spacing', 'Espacement des lieux', 'Distance minimale entre deux lieux, et avec les châteaux.', 100, 800, 10, 'u'),
    n('lieux.edge', 'Marge au bord', 'Aucun lieu à moins de N unités du bord de la carte.', 0, 600, 10, 'u'),
    n('lieux.mix.village', 'Part de villages', 'Part des villages parmi les lieux neutres ; les villes prennent le reste après les bourgs.', 0, 1, 0.05),
    n('lieux.mix.bourg', 'Part de bourgs', 'Part des bourgs parmi les lieux neutres.', 0, 1, 0.05),
  ]),
  ...kindOptions(),
  ...block('lieux', 'Défense et production', [
    n('lieux.defenseCap', 'Plafond de défense', 'Défense d’une garnison au plus (sorte × remparts).', 1, 5, 0.05, '×'),
    n('lieux.fertilityFactor.0', 'Production sur sol pauvre', 'Facteur de production d’un lieu à la fertilité minimale.', 0, 2, 0.05, '×'),
    n('lieux.fertilityFactor.1', 'Production sur sol riche', 'Facteur de production d’un lieu à la fertilité maximale.', 0, 3, 0.05, '×'),
  ]),
  ...block('lieux', 'Influence et prise des châteaux', [
    n('lieux.castleInfluence.base', 'Influence de base', 'Rayon d’influence d’un château, avant le bonus par lieu.', 0, 1200, 10, 'u'),
    n('lieux.castleInfluence.perLieu', 'Influence par lieu', 'Chaque lieu du royaume ajoute N unités à l’influence de ses châteaux, jusqu’à l’influence maximale.', 0, 200, 5, 'u'),
    { key: 'lieux.castleTaken.becomes', label: 'Château pris devient', tip: 'Sorte d’un château pris : tenir plusieurs châteaux suppose d’en élever.', kind: 'choice', choices: KIND_CHOICES },
    yes('lieux.fall.split', 'Royaume tombé partagé', 'Coché : un royaume tombé se partage entre ses voisins, chacun prend ce qu’il tient déjà sous son influence. Décoché : celui qui prend son dernier château reçoit tous ses lieux.'),
  ]),

  // 3. Départ et trêve (placement imposé : option de partie, `CustomSettings.placement`)
  ...block('depart', 'Départ', [
    n('lieux.startGarrison', 'Garnison du château', 'Hommes du château de départ.', 0, 500, 5, 'h'),
    n('lieux.start.villages', 'Villages de départ', 'Villages posés près de chaque départ, les mêmes pour tous.', 0, 8, 1),
    n('lieux.start.distance.0', 'Distance min. des villages de départ', 'Les villages de départ sont au moins à N unités du château.', 100, 1000, 10, 'u'),
    n('lieux.start.distance.1', 'Distance max. des villages de départ', 'Les villages de départ sont au plus à N unités du château.', 150, 1200, 10, 'u'),
    n('lieux.start.margin', 'Avance sur les voisins', 'Un village de départ est plus près de son château que de tout autre départ, d’au moins N unités.', 0, 500, 10, 'u'),
  ]),
  ...block('depart', 'Placement', [
    n('lieux.placement.seconds', 'Durée du placement', 'Temps pour choisir son emplacement avant la partie.', 5, 120, 1, 's'),
    n('lieux.placement.extraSpots', 'Emplacements en plus', 'On choisit parmi les emplacements de N + ce nombre de joueurs.', 0, 20, 1),
    n('lieux.placement.waterBonus', 'Bonus de l’eau', 'Ajouté au score d’un emplacement qui a de l’eau proche (choix des bots, emplacement imposé).', 0, 2, 0.05),
    n('lieux.placement.waterReach', 'Portée de l’eau', 'L’eau compte pour le bonus jusqu’à N unités.', 0, 1500, 25, 'u'),
    n('lieux.placement.lieuBonus', 'Bonus par lieu proche', 'Ajouté au score d’un emplacement pour chaque lieu neutre proche.', 0, 0.3, 0.005),
    n('lieux.placement.near', 'Portée des lieux proches', 'Un lieu neutre compte comme proche jusqu’à N unités.', 100, 1500, 25, 'u'),
  ]),
  ...block('depart', 'Trêves', [
    n('lieux.truce', 'Trêve', 'Après le placement, seuls les lieux neutres sont attaquables pendant N s.', 0, 900, 10, 's'),
    n('lieux.castleTruce', 'Trêve des châteaux', 'Jusqu’à N s de partie, aucun château d’un royaume n’est attaquable.', 0, 1800, 10, 's'),
  ]),

  // 4. Règles de combat et de territoire
  ...block('regles', 'Villages qui suivent leur seigneur', [
    on('lieux.rally.enabled', 'Villages qui suivent leur seigneur', 'Décoché : un village d’un royaume se prend en bataille comme les autres lieux.'),
    { key: 'lieux.rally.kinds', label: 'Sortes concernées', tip: 'Lieux d’un royaume qui ne se prennent pas en bataille mais suivent l’influence la plus forte.', kind: 'set', choices: KIND_CHOICES },
    n('lieux.rally.delay', 'Délai', 'Un rival doit l’emporter N s avant que le village passe à lui.', 0, 120, 1, 's'),
  ]),
  ...block('regles', 'Encerclement', [
    on('lieux.encircle.enabled', 'Encerclement', 'Décoché : un lieu entouré de terres ennemies recrute et reçoit ses colonnes comme les autres.'),
    n('lieux.encircle.lossEvery', 'Perte', 'Un lieu encerclé perd un homme toutes les N s.', 0.5, 60, 0.5, 's'),
  ]),
  ...block('regles', 'Désertion', [
    on('lieux.desertion.enabled', 'Désertion au-dessus du plafond', 'Décoché : un lieu garde sans perte les hommes au-dessus de son plafond.'),
    n('lieux.desertion.perSecond', 'Taux', 'Part des hommes en trop qui désertent chaque seconde.', 0, 0.2, 0.001, '/s'),
  ]),
  ...block('regles', 'Batailles', [
    n('battle.seconds', 'Durée', 'Deux forces comparables se battent environ N s.', 1, 60, 0.5, 's'),
    n('battle.minRate', 'Pertes minimales', 'Perte minimale de force par seconde : les petits accrochages se règlent vite.', 0, 20, 0.5, '/s'),
    n('battle.fordMult', 'Combat sur un gué', 'Force d’une colonne qui se bat sur un gué.', 0.2, 1.5, 0.05, '×'),
    n('defense.mountain', 'Combat en montagne', 'Force d’une colonne qui se bat en montagne.', 1, 2.5, 0.05, '×'),
    n('defense.cap', 'Plafond des effets de terrain', 'Les effets de terrain d’une colonne se multiplient sous ce plafond.', 1, 3, 0.05, '×'),
  ]),
  ...block('regles', 'Colonnes', [
    ...CONFIG_DEFAULTS.army.speedBySize.map(([men], i) =>
      n(`army.speedBySize.${i}.1`, `Vitesse à ${men} homme${men > 1 ? 's' : ''}`, `Multiplicateur de vitesse d’une colonne de ${men} homme${men > 1 ? 's' : ''}, interpolé entre les paliers.`, 0.1, 3, 0.05, '×')),
    n('army.vision', 'Vision d’une colonne', 'Distance à laquelle une colonne voit autour d’elle.', 50, 1000, 10, 'u'),
  ]),
  ...block('regles', 'Envoi', CONFIG_DEFAULTS.lieux.sendPercents.map((_, i) =>
    n(`lieux.sendPercents.${i}`, `Part n° ${i + 1} (touche ${i + 1})`, `Part des hommes de chaque lieu choisi qui part avec la touche ${i + 1} ; les bots s’en tiennent aux mêmes parts.`, 1, 100, 1, '%'))),
  ...block('regles', 'Mesures', [
    { ...n('lieux.safetyMinutes', 'Limite des mesures', 'En mesure seulement (npm run sim), la partie s’arrête à N min ; sans effet dans le navigateur.', 5, 180, 1, 'min'), simOnly: true },
  ]),

  // 5. Aménagements et outils
  ...block('amenagements', 'Remparts', [
    on('lieux.structures.remparts.enabled', 'Remparts', 'Décoché : aucun lieu ne peut en bâtir.'),
    n('lieux.structures.remparts.cost.0', 'Coût, niveau I', 'Hommes pris dans la garnison pour les remparts I.', 0, 300, 5, 'h'),
    n('lieux.structures.remparts.cost.1', 'Coût, niveau II', 'Hommes pris dans la garnison pour les remparts II.', 0, 300, 5, 'h'),
    n('lieux.structures.remparts.defense.0', 'Défense, niveau I', 'Défense de la garnison × N avec les remparts I.', 1, 3, 0.05, '×'),
    n('lieux.structures.remparts.defense.1', 'Défense, niveau II', 'Défense de la garnison × N avec les remparts II.', 1, 3, 0.05, '×'),
  ]),
  ...block('amenagements', 'Caserne', [
    on('lieux.structures.caserne.enabled', 'Caserne', 'Décoché : aucun lieu ne peut en bâtir.'),
    n('lieux.structures.caserne.cost', 'Coût', 'Hommes pris dans la garnison pour la caserne.', 0, 300, 5, 'h'),
    n('lieux.structures.caserne.production', 'Production', 'Production du lieu × N avec une caserne.', 1, 4, 0.05, '×'),
  ]),
  ...block('amenagements', 'Chantiers', [
    n('lieux.structures.buildSeconds', 'Durée d’un chantier', 'Un aménagement agit N s après avoir été payé.', 0, 300, 5, 's'),
  ]),
  ...block('amenagements', 'Mur de frontière', [
    on('lieux.wall.enabled', 'Mur de frontière', 'Décoché : personne ne peut peindre de mur.'),
    n('lieux.wall.menPerCell', 'Prix par case', 'Hommes par case de 50 u, pris dans les lieux proches.', 0, 50, 1, 'h'),
    n('lieux.wall.minCells', 'Mur le plus court', 'Un mur a au moins N cases.', 1, 24, 1),
    n('lieux.wall.maxCells', 'Mur le plus long', 'Un mur a au plus N cases.', 2, 100, 1),
    n('lieux.wall.payReach', 'Portée du paiement', 'Seuls vos lieux à moins de N unités du mur paient.', 100, 3000, 50, 'u'),
    n('lieux.wall.buildSeconds', 'Durée du chantier', 'Un mur arrête les colonnes N s après avoir été payé.', 0, 300, 5, 's'),
    n('lieux.wall.solidity', 'Solidité', 'Chaque case tient N × son prix en points de brèche.', 0.5, 20, 0.5, '×'),
    n('lieux.wall.breachRate', 'Vitesse de la brèche', 'Points de brèche par seconde ; un homme perdu par point.', 0.5, 20, 0.5, '/s'),
    n('lieux.wall.breachRadius', 'Largeur de la brèche', 'Cases voisines entamées avec la case touchée.', 0, 3, 1),
    n('lieux.wall.enemyPathSeconds', 'Détour des autres', 'Les chemins des autres royaumes comptent le mur comme N s de marche.', 0, 600, 5, 's'),
    n('lieux.wall.navPad', 'Épaisseur du blocage', 'Les cellules de marche à moins de N unités d’une case murée sont bloquées.', 0, 40, 1, 'u'),
    on('lieux.wall.smallAvoid', 'Les petites colonnes contournent', 'Une colonne trop petite pour percer le mur le contourne, ou s’arrête à son pied. Décoché : elle s’y jette et meurt.'),
    n('lieux.wall.stopRepath', 'Colonne arrêtée au mur', 'Une colonne arrêtée au pied d’un mur cherche un chemin toutes les N s.', 1, 60, 1, 's'),
    n('lieux.wall.brush', 'Pinceau', 'Rayon du pinceau qui peint le mur (interface).', 20, 200, 5, 'u'),
  ]),
  ...block('amenagements', 'Ban', [
    on('lieux.ban.enabled', 'Ban', 'Décoché : aucun royaume ne lève le ban.'),
    n('lieux.ban.every', 'Fréquence', 'Un ban toutes les N s par royaume, le premier à la fin de la trêve.', 30, 1200, 10, 's'),
    n('lieux.ban.men', 'Hommes', 'Hommes du ban, qui ne sortent d’aucune garnison.', 10, 500, 5, 'h'),
    n('lieux.ban.afterArrival', 'Durée devant le lieu', 'Le ban se disperse N s après son arrivée.', 10, 600, 5, 's'),
    n('lieux.ban.lifeMax', 'Durée de vie', 'Le ban se disperse au plus tard N s après son départ.', 30, 900, 5, 's'),
  ]),
  ...block('amenagements', 'Engin de siège', [
    on('lieux.engine.enabled', 'Engins de siège', 'Décoché : aucun château ne bâtit d’engin.'),
    n('lieux.engine.from', 'Disponible à partir de', 'Un engin se bâtit après N s de partie.', 0, 2400, 30, 's'),
    n('lieux.engine.cost', 'Coût', 'Hommes pris dans la garnison du château.', 0, 500, 5, 'h'),
    n('lieux.engine.buildSeconds', 'Durée du chantier', 'Un engin est prêt N s après avoir été payé.', 0, 300, 5, 's'),
    n('lieux.engine.slow', 'Ralentissement', 'Vitesse de la colonne qui l’emmène × N.', 0.1, 1, 0.05, '×'),
    n('lieux.engine.kill', 'Pertes infligées', 'Part de la garnison tuée à l’arrivée, après la chute des remparts.', 0, 1, 0.05),
  ]),
  ...block('amenagements', 'Nouveau château', [
    n('lieux.raise.cost', 'Coût', 'Hommes pris dans la garnison pour élever un château.', 0, 1000, 10, 'h'),
    n('lieux.raise.perCastle', 'Par château tenu', 'Ajouté au coût pour chaque château déjà tenu en plus du premier.', 0, 500, 5, 'h'),
    n('lieux.raise.perLost', 'Par château perdu', 'Ajouté au coût pour chaque château perdu depuis le début de la partie.', 0, 500, 5, 'h'),
    n('lieux.raise.lostWait', 'Attente après une perte', 'Aucun nouveau château pendant N s après en avoir perdu un.', 0, 900, 10, 's'),
    n('lieux.raise.buildSeconds', 'Durée du chantier', 'Le lieu devient château N s après avoir été payé.', 0, 600, 5, 's'),
    { key: 'lieux.raise.kinds', label: 'Sortes qui deviennent château', tip: 'Lieux qui peuvent être élevés en château, après la trêve.', kind: 'set', choices: KIND_CHOICES },
  ]),

  // 6. Diplomatie
  ...block('diplomatie', 'Pacte de non-agression', [
    on('lieux.diplomacy.enabled', 'Diplomatie', 'Décoché : aucun pacte, chacun contre tous.'),
    n('lieux.diplomacy.napSeconds', 'Durée d’un pacte', 'Un pacte de non-agression expire seul après N s.', 30, 1800, 10, 's'),
    n('lieux.diplomacy.offerSeconds', 'Délai de réponse', 'Une proposition reste valable N s.', 5, 300, 5, 's'),
  ]),
  ...block('diplomatie', 'Trahison', [
    n('lieux.betrayal.seconds', 'Durée de la marque', 'Qui rompt un pacte porte la marque du traître pendant N s.', 0, 1200, 10, 's'),
    n('lieux.betrayal.recruitMult', 'Recrues du traître', 'Pendant la marque, tous ses lieux recrutent × N.', 0, 1, 0.05, '×'),
    n('lieux.betrayal.loss', 'Pertes immédiates', 'Part de chaque garnison du traître perdue au moment de la trahison.', 0, 1, 0.05),
  ]),

  // 7. Bots (difficulté de chaque rival : option de partie, `CustomSettings.difficulties`)
  ...botOptions(),
  ...block('bots', 'Rassemblement avant une grande levée', [
    n('lieux.botGather.step', 'Vagues', 'Les lieux rassemblés partent par vagues toutes les N s, les plus loin d’abord.', 2, 60, 1, 's'),
    n('lieux.botGather.wait', 'Attente', 'Abandon si tout n’est pas arrivé N s après l’arrivée prévue.', 0, 300, 5, 's'),
    n('lieux.botGather.surplus', 'Surplus', 'On rassemble et lance le besoin × N.', 1, 3, 0.05, '×'),
    n('lieux.botGather.launch', 'Lancement', 'Lancé seulement si N du besoin est arrivé.', 0.3, 1, 0.05),
    n('lieux.botGather.cityExtra', 'Rassembler dans une ville', 'Une ville ou un château plutôt qu’un village, s’il est au plus N unités plus loin du château visé.', 0, 2000, 50, 'u'),
  ]),
  ...block('bots', 'Cibles et diplomatie des bots', [
    n('lieux.botDiplo.focusBias', 'Royaume cible', 'Score des lieux du royaume cible × N (plus petit = plus visé).', 0.1, 1.5, 0.05, '×'),
    n('lieux.botDiplo.castleBias', 'Château de la cible', 'Le château du royaume cible × N en plus.', 0.1, 1.5, 0.05, '×'),
    n('lieux.botDiplo.lastCastleBias', 'Dernier château', 'Le dernier château d’un rival × N : il vaut tout son royaume.', 0.1, 1.5, 0.05, '×'),
    n('lieux.botDiplo.finishAt', 'Achever à', 'Un royaume tombé à N lieux ou moins, après en avoir tenu le double, est achevé.', 0, 20, 1),
    n('lieux.botDiplo.finishBias', 'Achèvement', 'Les lieux d’un royaume à achever × N.', 0.1, 1.5, 0.05, '×'),
    n('lieux.botDiplo.betrayAbove', 'Trahir au-dessus de', 'Un partenaire qui tient N × leurs lieux peut être trahi.', 1, 5, 0.05, '×'),
    n('lieux.botDiplo.tries', 'Essais', 'Un lieu manqué N fois est laissé de côté.', 1, 10, 1),
    n('lieux.botDiplo.triesReset', 'Oubli des essais', 'Un lieu laissé de côté est repris N s plus tard.', 10, 900, 10, 's'),
    n('lieux.botDiplo.engineDefense', 'Engin contre', 'Un engin est emmené contre un lieu de défense N ou plus.', 1, 3, 0.05),
    n('lieux.botDiplo.engineGain', 'Gain d’un engin', 'Un engin est emmené s’il épargne au moins N des hommes nécessaires.', 0, 1, 0.05),
    n('lieux.botDiplo.trust', 'Confiance', 'Refus de tout royaume à N trahisons ou plus.', 1, 10, 1),
    n('lieux.botDiplo.napReach', 'Portée des pactes', 'Un pacte est proposé à un voisin dont un lieu est à moins de N unités.', 200, 3000, 50, 'u'),
    n('lieux.botDiplo.maxNaps', 'Pactes à la fois', 'Pactes de non-agression proposés à la fois au plus.', 0, 10, 1),
    n('lieux.botDiplo.napAlive', 'Fin des pactes', 'Plus de pacte quand il ne reste que N royaumes ou moins.', 0, 20, 1),
  ]),
  ...block('bots', 'Châteaux, chantiers et murs des bots', [
    n('lieux.botRaise.minLieux', 'Second château à', 'Un second château quand le royaume tient N lieux.', 1, 40, 1),
    n('lieux.botRaise.perLieux', 'Puis un tous les', 'Un château de plus tous les N lieux.', 1, 40, 1),
    n('lieux.botWorks.front', 'Front', 'Un lieu est au front si un lieu d’un autre royaume est à moins de N unités : remparts.', 100, 2000, 25, 'u'),
    n('lieux.botWorks.fordNear', 'Près d’un gué', 'Un lieu à moins de N unités d’un gué compte comme au front.', 0, 600, 10, 'u'),
    n('lieux.botWorks.back', 'Arrière', 'Un lieu sans lieu d’un autre royaume à moins de N unités est à l’arrière : caserne.', 200, 3000, 25, 'u'),
    n('lieux.botWorks.spare', 'Réserve après chantier', 'Un chantier seulement si le lieu garde ensuite N × son plafond.', 0, 1, 0.05),
    n('lieux.botWall.threat', 'Menace', 'Mur face à un voisin qui tient au moins N × leurs lieux et borde une de leurs villes ou un de leurs châteaux.', 0.5, 5, 0.05, '×'),
    n('lieux.botWall.calmSeconds', 'Calme avant de murer', 'Un bot ne mure que s’il n’a perdu aucun lieu depuis N s.', 0, 600, 10, 's'),
    n('lieux.botWall.guard', 'Tronçon gardé', 'Un bot mure sa frontière à moins de N unités d’une de ses villes ou de ses châteaux.', 100, 1500, 50, 'u'),
    n('lieux.botWall.maxCells', 'Longueur', 'Cases par mur au plus.', 2, 50, 1),
    n('lieux.botWall.perLieu', 'Cases par lieu', 'Cases murées au plus par lieu tenu.', 0, 5, 0.5),
    n('lieux.botWall.keep', 'Réserve', 'Un mur seulement si les lieux qui paient ont N × son prix.', 0, 5, 0.1, '×'),
    n('lieux.botBan.triedBias', 'Ban sur un lieu déjà attaqué', 'Un lieu attaqué sans succès × N dans le choix du ban.', 0.1, 1.5, 0.05, '×'),
  ]),
  ...block('bots', 'Comportement général', [
    yes('lieux.botThreat.byMen', 'Leader mesuré en hommes', 'Décoché : le leader des bots est celui qui tient le plus de lieux.'),
    n('lieux.botThreat.leaderAbove', 'Leader (hommes)', 'Le leader est un royaume qui a N × la moyenne des hommes estimés ou plus.', 1, 5, 0.05, '×'),
    n('lieux.leaderAbove', 'Leader (lieux)', 'Sans « leader mesuré en hommes » : un royaume qui tient N × la moyenne des lieux ou plus.', 1, 5, 0.05, '×'),
    n('lieux.botThreat.columnMemory', 'Mémoire des colonnes', 'Une colonne ennemie vue compte dans ses hommes pendant N s.', 0, 300, 5, 's'),
    on('lieux.botCoalition.enabled', 'Coalition contre le leader', 'Décoché : un bot qui cible le leader ne le préfère pas plus que d’habitude et ne suit pas les colonnes des autres.'),
    n('lieux.botCoalition.costMult', 'Coalition : coût accepté', 'Un lieu du leader est préféré s’il coûte au plus N × les hommes de la meilleure autre cible.', 1, 10, 0.1, '×'),
    n('lieux.botCoalition.minColumn', 'Coalition : colonne suivie', 'Colonne d’un tiers qui entraîne les autres : au moins N hommes.', 0, 2000, 10),
    n('lieux.botCoalition.heading', 'Coalition : cap', 'Cosinus entre le cap de la colonne et le château du leader, au moins.', 0.5, 1, 0.01),
    n('lieux.botCoalition.horizon', 'Coalition : horizon', 'La colonne atteint le château en moins de N s.', 10, 600, 10, 's'),
    n('lieux.botCoalition.window', 'Coalition : même moment', 'Nos hommes arrivent à N s près en même temps qu’elle.', 5, 300, 5, 's'),
    n('lieux.botCoalition.minShare', 'Coalition : part du besoin', 'Au moins N × les hommes qu’il faudrait seul.', 0, 1, 0.05, '×'),
    n('lieux.botCoalition.every', 'Coalition : intervalle', 'Une levée de coalition par château au plus toutes les N s.', 5, 600, 5, 's'),
    on('lieux.botThreat.enabled', 'Réaction à une menace', 'Décoché : un bot ne renforce pas un château menacé par des hommes massés près de lui.'),
    n('lieux.botThreat.radius', 'Menace : rayon', 'Hommes d’un royaume comptés à moins de N unités d’un château.', 100, 2000, 50, 'u'),
    n('lieux.botThreat.minMen', 'Menace : au moins', 'Une menace compte au moins N hommes d’un même royaume.', 0, 2000, 10),
    n('lieux.botThreat.ratio', 'Menace : seuil', 'Château menacé quand ces hommes dépassent N × sa garnison × sa défense.', 0.5, 5, 0.1, '×'),
    n('lieux.botThreat.every', 'Menace : intervalle', 'Une réaction par château au plus toutes les N s.', 5, 300, 5, 's'),
    n('lieux.botThreat.mark', 'Menace : durée', 'Royaume marqué comme menace pendant N s (ses lieux visés comme ceux du leader).', 0, 600, 10, 's'),
    n('lieux.regroupAt', 'Regroupement à', 'Un lieu plein à N × son plafond, sans cible, envoie des hommes vers le front.', 0.3, 1.5, 0.05, '×'),
    n('lieux.regroupPct', 'Part regroupée', 'Part des hommes envoyée au regroupement.', 5, 100, 5, '%'),
    n('bots.perceiveInterval', 'Regard sur la carte', 'Un bot regarde la carte toutes les N s.', 0.2, 10, 0.1, 's'),
  ]),
  // 8. Observation (affichage seulement, sans effet sur la partie)
  ...block('observation', 'Affichage des armées', [
    { key: 'crowd.style', label: 'Style des armées', tip: 'Dessin des gélules de chaque colonne : seules, casquées, avec une lance, ou avec un fanion de temps en temps.', kind: 'choice',
      choices: [{ value: 'gelule', label: 'Gélule' }, { value: 'chevalier', label: 'Chevalier' }, { value: 'lancier', label: 'Lancier' }, { value: 'banniere', label: 'Bannière' }] },
  ]),
];

const BY_KEY = new Map(CUSTOM_OPTIONS.map((o) => [o.key, o]));
export const customOption = (key: string) => BY_KEY.get(key);

// ------------------------------------------------------------------ réglages d'une partie

/** Réglages d'une partie personnalisée : clés de CONFIG changées, et les options de la partie elle-même. */
export interface CustomSettings {
  v: 1;
  /** Nom du préréglage (« Normal », « Mes réglages 1 »…). */
  name?: string;
  /** Clé de CONFIG → valeur, seulement celles qui changent. */
  config: Record<string, CustomValue>;
  /** Difficulté de chaque bot, dans l'ordre des rivaux (absente ou null : celle du menu). */
  difficulties?: (Difficulty | null)[];
  /** false : placement imposé (pas de phase de placement, chacun reçoit d'office un emplacement). */
  placement?: boolean;
  /** Partie (menu) : carte, graine, taille, rivaux, difficulté, spectateur ; repris pour rejouer la même partie. */
  game?: { map?: MapType | 'random'; seed?: number; size?: number | null; bots?: number; difficulty?: Difficulty; watch?: boolean };
  /** Observation en partie (client : vision totale, calques, vitesses…) ; sans effet sur la partie. */
  observe?: Record<string, boolean | number>;
}

export const emptyCustom = (): CustomSettings => ({ v: 1, config: {} });

/** Valeur nettoyée (bornée, arrondie, choix connus), ou undefined si elle ne convient pas à l'option. */
export function cleanValue(o: CustomOption, v: unknown): CustomValue | undefined {
  if (o.kind === 'bool') return typeof v === 'boolean' ? v : undefined;
  if (o.kind === 'choice') return typeof v === 'string' && o.choices!.some((c) => c.value === v) ? v : undefined;
  if (o.kind === 'set') {
    if (!Array.isArray(v)) return undefined;
    return o.choices!.map((c) => c.value).filter((c) => v.includes(c));
  }
  const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(x)) return undefined;
  const y = Math.max(o.min ?? -Infinity, Math.min(o.max ?? Infinity, x));
  // le pas ne sert qu'au curseur : une valeur tapée entre deux pas est gardée (au plus 6 décimales)
  return o.int ? Math.round(y) : Number(y.toFixed(6));
}

/** Réglages nettoyés : clés connues seulement, valeurs bornées, celles qui valent le défaut retirées (gardées avec
 *  `keepDefaults`). */
export function cleanCustom(c: Partial<CustomSettings> | null | undefined, keepDefaults = false): { custom: CustomSettings; ignored: string[] } {
  const out: CustomSettings = emptyCustom(), ignored: string[] = [];
  if (!c || typeof c !== 'object') return { custom: out, ignored };
  if (typeof c.name === 'string' && c.name.trim()) out.name = c.name.trim().slice(0, 60);
  for (const [k, v] of Object.entries(c.config ?? {})) {
    const o = BY_KEY.get(k);
    const x = o ? cleanValue(o, v) : undefined;
    if (x === undefined) { ignored.push(k); continue; }
    if (keepDefaults || !sameValue(x, defaultValue(k))) out.config[k] = x;
  }
  if (Array.isArray(c.difficulties) && c.difficulties.some((d) => d && DIFFICULTIES.includes(d))) {
    out.difficulties = c.difficulties.map((d) => (d && DIFFICULTIES.includes(d) ? d : null));
  }
  if (c.placement === false) out.placement = false;
  if (c.game && typeof c.game === 'object') out.game = { ...c.game };
  if (c.observe && typeof c.observe === 'object') {
    const o = Object.fromEntries(Object.entries(c.observe).filter(([, v]) => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))));
    if (Object.keys(o).length) out.observe = o;
  }
  return { custom: out, ignored };
}

/** Remet CONFIG à la partie normale, puis applique les réglages. Renvoie les clés ignorées (inconnues ou invalides). */
export function applyCustomConfig(c: Partial<CustomSettings> | null | undefined): string[] {
  resetConfig();
  const { custom, ignored } = cleanCustom(c, true);
  for (const [k, v] of Object.entries(custom.config)) setPath(CONFIG, k, v);
  return ignored;
}

export interface CustomChange { key: string; label: string; value: string; def: string }

const show = (v: unknown, o?: CustomOption): string => {
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (Array.isArray(v)) return v.length ? v.map((x) => o?.choices?.find((c) => c.value === x)?.label ?? String(x)).join(', ') : 'aucune';
  if (typeof v === 'string') return o?.choices?.find((c) => c.value === v)?.label ?? v;
  if (typeof v === 'number') return `${String(Number(v.toFixed(4))).replace('.', ',')}${o?.unit ? ` ${o.unit}` : ''}`;
  return String(v);
};

/** Nom complet d'une option : bloc, sous-bloc, libellé. */
export const optionTitle = (o: CustomOption) =>
  `${o.group}${o.sub ? ` · ${o.sub}` : ''}${o.label === o.group ? '' : ` · ${o.label}`}`;

/** Options changées par rapport à la partie normale (pour l'écran de fin et le journal). `difficulty` : celle du menu
 *  (un rival réglé sur elle n'est pas un changement). */
export function customChanges(c: Partial<CustomSettings> | null | undefined, difficulty: Difficulty = c?.game?.difficulty ?? 'normal'): CustomChange[] {
  const { custom } = cleanCustom(c);
  const out: CustomChange[] = [];
  for (const [k, v] of Object.entries(custom.config)) {
    const o = BY_KEY.get(k)!;
    out.push({ key: k, label: optionTitle(o), value: show(v, o), def: show(defaultValue(k), o) });
  }
  if (custom.placement === false) out.push({ key: 'placement', label: 'Départ · Placement imposé', value: 'oui', def: 'non' });
  custom.difficulties?.forEach((d, i) => {
    if (d && d !== difficulty) out.push({ key: `difficulties.${i}`, label: `Bots · Difficulté du rival ${i + 1}`, value: DIFFICULTY_NAMES[d], def: DIFFICULTY_NAMES[difficulty] });
  });
  return out;
}

/** Une partie est-elle personnalisée (au moins une option changée) ? */
export const isCustom = (c: Partial<CustomSettings> | null | undefined, difficulty?: Difficulty) => customChanges(c, difficulty).length > 0;

/** Valeur de base remplacée par le préréglage d'une carte (`maps.<type>`) pendant la génération, s'il y en a une. */
export function mapOverride(key: string, map: MapType): { key: string; value: number } | undefined {
  const m = /^(terrain|fertility|water)\.(\w+)$/.exec(key);
  if (!m) return undefined;
  const p = CONFIG.maps[map] as Record<string, Record<string, number> | undefined>;
  const v = p[m[1]]?.[m[2]];
  return v === undefined ? undefined : { key: `maps.${map}.${m[1]}.${m[2]}`, value: v };
}

// ------------------------------------------------------------------ partage (texte, URL, fichier)

/** Réglages en texte JSON lisible (copier-coller, fichier `presets/<nom>.json` pour `npm run sim`). */
export const customToJson = (c: CustomSettings) => JSON.stringify(c, null, 2);

/** Lit des réglages en JSON ; lève une erreur lisible si le texte n'en est pas. */
export function customFromJson(text: string): { custom: CustomSettings; ignored: string[] } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('Texte illisible : ce n’est pas du JSON'); }
  if (!raw || typeof raw !== 'object' || typeof (raw as CustomSettings).config !== 'object') throw new Error('Ce ne sont pas des réglages de partie personnalisée');
  return cleanCustom(raw as CustomSettings);
}

// base64url sans dépendance (navigateur et Node) ; le texte passe en UTF-8 par encodeURIComponent
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toB64Url(s: string): string {
  const bin = encodeURIComponent(s).replace(/%([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  let out = '';
  for (let i = 0; i < bin.length; i += 3) {
    const a = bin.charCodeAt(i), b = bin.charCodeAt(i + 1), c = bin.charCodeAt(i + 2);
    const x = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += B64[(x >> 18) & 63] + B64[(x >> 12) & 63] + (i + 1 < bin.length ? B64[(x >> 6) & 63] : '') + (i + 2 < bin.length ? B64[x & 63] : '');
  }
  return out;
}
function fromB64Url(s: string): string {
  let bin = '', bits = 0, acc = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error('base64');
    acc = (acc << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; bin += String.fromCharCode((acc >> bits) & 255); acc &= (1 << bits) - 1; }
  }
  return decodeURIComponent(bin.replace(/[\s\S]/g, (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`));
}

/** Réglages pour l'URL (`?custom=…`). */
export const customToUrl = (c: CustomSettings) => toB64Url(JSON.stringify(c));

export function customFromUrl(s: string): { custom: CustomSettings; ignored: string[] } {
  let text: string;
  try { text = fromB64Url(s); } catch { throw new Error('Lien de réglages abîmé'); }
  return customFromJson(text);
}
