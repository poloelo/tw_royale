// Journal complet d'une partie de mesure (`npm run sim`, option `log=full`, par défaut ; `log=off` pour s'en passer).
// Trois fichiers à côté du relevé de la partie (champs décrits dans docs/mesures/README.md) :
// - <carte>-s<graine>-royaumes.csv : toutes les 10 s, une ligne par royaume en vie ;
// - <carte>-s<graine>-evenements.jsonl : levées, batailles, prises, châteaux, bans, diplomatie, éliminations,
//   désertions (une ligne JSON par événement, avec la minute) ;
// - <carte>-s<graine>-decisions-bots.jsonl : toutes les 30 s, l'état d'esprit de chaque bot (`SeigneurBot.explain`).
// Lecture seule : le journal regarde le monde et les commandes, il ne change rien à la partie.
// Dans shared (sans accès aux fichiers) pour servir aussi au client : bouton « Télécharger le journal ». Les fichiers sont
// écrits par server/src/journal.ts.
import { CONFIG } from './config';
import { isLieu, lieuCap, productionRate } from './sim/lieux';
import { structureCost } from './sim/structures';
import { NEUTRAL, type EntityId, type PlayerId } from './types';
import type { Building } from './sim/state';
import type { Command } from './messages';
import type { Game } from './game';

/** Une bataille plus petite (hommes engagés des deux camps) est seulement comptée, par minute ; une bataille devant un
 *  château est toujours écrite. */
const SMALL_BATTLE = 50;
const KINGDOM_EVERY = 10;
const MIND_EVERY = 30;

interface Track {
  start: number; x: number; y: number;
  lieu: EntityId | null; lieuKind: string; remparts: number;
  owners: [PlayerId, PlayerId];
  /** Camp de la garnison (le défenseur), s'il y en a une. */
  gSide: 0 | 1 | null;
  peak: [number, number];
  live: [number, number];
}

type Line = Record<string, unknown>;

export class Journal {
  private kingdoms: string[] = ['minute;royaume;lieux;chateaux;hommes_garnison;hommes_colonnes;recrues_min;allies;pactes;trahisons;rang'];
  private events: string[] = [];
  private minds: string[] = [];
  private pending: { owner: PlayerId; cmd: Extract<Command, { t: 'levy' }>; why: string; target: Line | null; tag: Record<string, string> }[] = [];
  private battles = new Map<EntityId, Track>();
  private engineAt = new Map<EntityId, number>();
  private bans = new Map<EntityId, { min: number; owner: PlayerId; target: EntityId; kind: string; targetOwner: string }>();
  private small = { minute: 0, n: 0, men: 0 };
  /** Remparts de chaque lieu au pas précédent (niveau actif, niveau en chantier, maître, sorte), et lieux dont une
   *  bataille vient de finir (cause d'une perte de remparts). */
  private walls = new Map<EntityId, { lv: number; next: number; owner: PlayerId; kind: string }>();
  private ended = new Set<EntityId>();
  /** Murs de frontière (`lieux.wall`) : naissance de chacun, et brèches en cours (colonne → début, hommes, mur). */
  private borderWalls = new Map<EntityId, { built: number | null; cells: number; owner: PlayerId }>();
  private breaches = new Map<EntityId, { tick: number; men: number; wall: EntityId; wallOwner: PlayerId; owner: PlayerId }>();
  /** Lieux et hommes de chaque royaume à la dernière seconde (pour une élimination, avant la chute). */
  private last = new Map<PlayerId, { lieux: number; men: number }>();

  /** `custom` : nom de la partie personnalisée (préréglage) ; ses options changées ouvrent le journal des événements. */
  constructor(private g: Game, custom?: string) {
    if (custom !== undefined || g.changes.length) {
      this.push('partie_personnalisee', { nom: custom ?? null, options: g.changes.map((c) => ({ option: c.label, cle: c.key, valeur: c.value, normal: c.def })) }, 0);
    }
  }

  private get w() { return this.g.match.world; }
  private min(tick = this.w.tick) { return Math.round((tick / CONFIG.tickRate / 60) * 100) / 100; }
  private name(pid: PlayerId | null | undefined) { return !pid ? null : pid === NEUTRAL ? 'neutre' : this.w.players.get(pid)?.name ?? pid; }
  private push(type: string, data: Line, tick = this.w.tick) { this.events.push(JSON.stringify({ minute: this.min(tick), type, ...data })); }
  private idRe: RegExp | null = null;
  /** Les phrases des bots nomment les royaumes par leur identifiant : on écrit leur nom. */
  private names(text: string) {
    this.idRe ??= new RegExp(`\\b(${[...this.w.players.keys(), NEUTRAL].sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');
    return text.replace(this.idRe, (id) => this.name(id) ?? id);
  }

  /** Branché sur `runner.onCommand` (et, dans le navigateur, sur les ordres du joueur) : levées (comptées après le pas) et diplomatie, avec la raison du bot. */
  onCommand(owner: PlayerId, cmd: Command) {
    if (this.w.tick < 0) return;
    const bot = this.g.bots.find((b) => b.id === owner);
    // un ordre qui ne vient pas d'un bot est celui du joueur (partie dans le navigateur)
    const why = bot ? this.names(bot.why.get(cmd) ?? '') : 'joueur';
    // bot des routes : catégorie de l'ordre et rang du royaume vu par lui (vides sinon)
    const tag = { ...(bot?.motifs.get(cmd) ? { motif: bot.motifs.get(cmd) } : {}), ...(bot?.status() ? { statut: bot.status() } : {}) };
    if (cmd.t === 'levy') {
      const t = cmd.target.t === 'building' ? this.w.buildings.get(cmd.target.id) : undefined;
      const target = t ? { lieu: t.id, sorte: t.kind, maitre: this.name(t.owner) } : cmd.target.t === 'army' ? { colonne: cmd.target.id } : { site: [Math.round((cmd.target as { x: number }).x), Math.round((cmd.target as { y: number }).y)] };
      this.pending.push({ owner, cmd, why, target, tag });
      return;
    }
    const who = this.name(owner);
    // nouvel ordre à des armées déjà dehors (réaffectation d'un bot, ou ordre du joueur), avec sa raison
    if (cmd.t === 'redirect') {
      const t = cmd.target.t === 'building' ? this.w.buildings.get(cmd.target.id) : undefined;
      const cible = t ? { lieu: t.id, sorte: t.kind, maitre: this.name(t.owner) } : cmd.target.t === 'army' ? { colonne: cmd.target.id } : { site: [Math.round((cmd.target as { x: number }).x), Math.round((cmd.target as { y: number }).y)] };
      const armees = cmd.armies.map((id) => ({ id, hommes: Math.round(this.w.armies.get(id)?.count ?? 0) }));
      this.push('ordre_armee', { royaume: who, armees, cible, raison: why, ...tag });
      return;
    }
    if (cmd.t === 'nap') this.push('diplomatie', { action: 'propose_pacte', qui: who, avec: this.name(cmd.to), raison: why });
    else if (cmd.t === 'pact') this.push('diplomatie', { action: 'propose_alliance', qui: who, avec: this.name(cmd.to), raison: why });
    else if (cmd.t === 'answer' && (cmd.kind === 'nap' || cmd.kind === 'pact')) {
      const what = cmd.kind === 'nap' ? 'pacte' : 'alliance';
      this.push('diplomatie', { action: cmd.accept ? `accepte_${what}` : 'refus', proposition: what, qui: who, avec: this.name(cmd.from), raison: cmd.reason ?? why });
    } else if (cmd.t === 'leaveAlliance') this.push('diplomatie', { action: 'rupture', traite: 'alliance', qui: who, avec: [...(this.w.players.get(owner)?.allies ?? [])].map((p) => this.name(p)), raison: why });
    else if (cmd.t === 'breakNap') this.push('diplomatie', { action: 'rupture', traite: 'pacte', qui: who, avec: this.name(cmd.with), raison: why });
  }

  /** À appeler après chaque `match.step()`. */
  tick() {
    const w = this.w;
    if (w.tick < 0) { this.pending = []; return; }
    this.levies();
    this.trackBattles();
    this.readEvents();
    this.wallsTick();
    this.breachTick();
    if (w.tick % CONFIG.tickRate === 0) this.second();
    if (w.tick % (60 * CONFIG.tickRate) === 0) this.minute();
    if (w.tick % (KINGDOM_EVERY * CONFIG.tickRate) === 0) this.kingdomRows();
    if (w.tick % (MIND_EVERY * CONFIG.tickRate) === 0) this.botMinds();
  }

  /** Levées décidées ce pas : hommes réellement partis (événements `levied` de leurs lieux), ou refus. */
  private levies() {
    if (!this.pending.length) return;
    const w = this.w;
    for (const p of this.pending) {
      const from = new Set(p.cmd.from.map((id) => { const b = w.buildings.get(id); return b ? `${Math.round(b.x)},${Math.round(b.y)}` : ''; }));
      let men = 0, cols = 0;
      for (const e of w.events) if (e.e === 'levied' && e.owner === p.owner && from.has(`${e.x},${e.y}`)) { men += e.count; cols++; }
      const err = w.events.find((e) => e.e === 'error' && e.player === p.owner);
      this.push('levee', {
        royaume: this.name(p.owner), depuis: p.cmd.from, colonnes: cols, part: p.cmd.pct, hommes: men, cible: p.target,
        ...(p.cmd.engine ? { engin: true } : {}), raison: p.why, ...p.tag, ...(cols === 0 && err && err.e === 'error' ? { refusee: err.msg } : {}),
      });
    }
    this.pending = [];
  }

  /** Suit chaque bataille en cours (camps, plus forts effectifs vus) ; à sa fin, l'écrit avec son bilan. */
  private trackBattles() {
    const w = this.w;
    for (const bt of w.battles.values()) {
      let t = this.battles.get(bt.id);
      const gk = bt.sides[0].garrison !== null ? 0 : bt.sides[1].garrison !== null ? 1 : null;
      if (!t) {
        t = { start: bt.start, x: bt.x, y: bt.y, lieu: null, lieuKind: '', remparts: 0, owners: [bt.sides[0].owner, bt.sides[1].owner], gSide: null, peak: [0, 0], live: [0, 0] };
        this.battles.set(bt.id, t);
      }
      if (t.gSide === null && gk !== null) {
        const L = w.buildings.get(bt.sides[gk].garrison!);
        if (L) {
          t.gSide = gk; t.lieu = L.id; t.lieuKind = L.kind;
          t.remparts = L.structures.reduce((m, s) => (s && s.kind === 'remparts' ? Math.max(m, s.level) : m), 0);
        }
      }
      for (const k of [0, 1] as const) {
        const s = bt.sides[k];
        let n = 0;
        for (const id of s.armies) { const a = w.armies.get(id); if (a && !a.dead) n += a.count; }
        const gb = s.garrison !== null ? w.buildings.get(s.garrison) : undefined;
        if (gb) n += Math.floor(gb.garrison);
        t.live[k] = n;
        t.peak[k] = Math.max(t.peak[k], n, s.engaged);
      }
    }
    this.ended.clear();
    for (const [id, t] of this.battles) {
      if (w.battles.has(id)) continue;
      this.battles.delete(id);
      if (t.lieu !== null) this.ended.add(t.lieu);
      const c = w.events.find((e) => e.e === 'combat' && e.x === t.x && e.y === t.y);
      const winner = c && c.e === 'combat' ? c.winner : null;
      const after: [number, number] = winner === t.owners[0] && c && c.e === 'combat' ? [c.left, 0]
        : winner === t.owners[1] && c && c.e === 'combat' ? [0, c.left] : [...t.live];
      const total = t.peak[0] + t.peak[1];
      const castle = t.lieuKind === 'castle';
      // une bataille devant un lieu fortifié est toujours écrite (mesure des remparts)
      if (total <= SMALL_BATTLE && !castle && t.remparts === 0) { this.smallBattle(total); continue; }
      const def = t.gSide, att = def === null ? 0 : def === 0 ? 1 : 0;
      const taken = t.lieu !== null && w.events.some((e) => e.e === 'lieuTaken' && e.id === t.lieu);
      const engine = t.lieu !== null && (this.engineAt.get(t.lieu) ?? -1e9) >= t.start - 5 * CONFIG.tickRate;
      const base = {
        debut: this.min(t.start), duree_s: Math.round((w.tick - t.start) / CONFIG.tickRate),
        attaquant: this.name(t.owners[att]), defenseur: this.name(def === null ? t.owners[1] : t.owners[def]),
        hommes_attaquant: { avant: t.peak[att], apres: after[att] },
        hommes_defenseur: { avant: t.peak[def ?? 1], apres: after[def ?? 1] },
        remparts: t.remparts, engin: engine, gagnant: this.name(winner) ?? 'aucun',
      };
      if (castle) {
        this.push('chateau_attaque', {
          chateau: t.lieu, maitre: base.defenseur, garnison: t.peak[def!], assaillant: base.attaquant, hommes_engages: t.peak[att],
          ...base, resultat: taken ? 'pris' : winner === t.owners[def!] ? 'tenu' : 'sans issue',
        });
      } else {
        this.push('bataille', { lieu: t.lieu, sorte: def === null ? 'colonnes' : t.lieuKind, ...base, ...(t.lieu !== null ? { pris: taken } : {}) });
      }
    }
  }

  /**
   * Remparts de chaque lieu comparés au pas précédent : chantier commencé (coût en hommes, ennemi le plus proche),
   * perte d'un niveau ou d'un chantier, avec sa cause : engin, encerclement (le lieu vidé passe sans bataille),
   * influence (village qui suit son seigneur, passé au plus influent), bataille (perdue par la garnison), sans combat
   * (lieu vide pris par une colonne), remplacé (un autre aménagement à sa place), lieu disparu, autre. Les remparts achevés sont écrits à l'événement `built`.
   */
  private wallsTick() {
    const w = this.w;
    const ev = (e: string, id: EntityId) => w.events.some((o) => o.e === e && (o as { id?: EntityId }).id === id);
    const seen = new Set<EntityId>();
    for (const b of w.buildings.values()) {
      if (!isLieu(b)) continue;
      seen.add(b.id);
      let lv = 0, next = 0, other = false;
      for (const s of b.structures) {
        if (!s) continue;
        if (s.kind === 'remparts') { lv = Math.max(lv, s.level); next = Math.max(next, s.next); } else other = true;
      }
      const prev = this.walls.get(b.id);
      const cur = { lv, next, owner: b.owner, kind: b.kind };
      this.walls.set(b.id, cur);
      if (!prev) continue;
      if (next > 0 && prev.next === 0) {
        this.push('remparts_chantier', { lieu: b.id, sorte: b.kind, royaume: this.name(b.owner), niveau: next, cout: structureCost('remparts', next), ennemi_le_plus_proche_u: this.enemyDist(b) });
      }
      const lostLevel = lv < prev.lv, lostWork = prev.next > 0 && next === 0 && lv < prev.next;
      if (!lostLevel && !lostWork) continue;
      const cause = ev('engineStrike', b.id) ? 'engin'
        : ev('encircleFall', b.id) ? 'encerclement'
        : ev('rallied', b.id) ? 'influence'
        : ev('lieuTaken', b.id) ? (this.ended.has(b.id) ? 'bataille' : 'sans_combat')
        : b.owner === prev.owner && other ? 'remplace' : 'autre';
      this.push('remparts_perdus', {
        lieu: b.id, sorte: prev.kind, maitre: this.name(prev.owner), ...(b.owner !== prev.owner ? { nouveau_maitre: this.name(b.owner) } : {}),
        niveau_avant: prev.lv, niveau_apres: lv, ...(lostWork ? { chantier_perdu: prev.next } : {}), cause,
      });
    }
    for (const [id, prev] of this.walls) {
      if (seen.has(id)) continue;
      this.walls.delete(id);
      if (prev.lv > 0 || prev.next > 0) this.push('remparts_perdus', { lieu: id, sorte: prev.kind, maitre: this.name(prev.owner), niveau_avant: prev.lv, niveau_apres: 0, cause: 'lieu_detruit' });
    }
  }

  /** Distance (u) au lieu le plus proche d'un autre royaume (neutres exclus). */
  private enemyDist(b: Building) {
    let d = Infinity;
    for (const o of this.w.buildings.values()) if (isLieu(o) && o.owner !== b.owner && o.owner !== NEUTRAL) d = Math.min(d, Math.hypot(o.x - b.x, o.y - b.y));
    return Number.isFinite(d) ? Math.round(d) : null;
  }

  private smallBattle(men: number) {
    const m = Math.floor(this.min());
    if (m !== this.small.minute) this.flushSmall();
    this.small.minute = m;
    this.small.n++;
    this.small.men += men;
  }

  private flushSmall() {
    if (this.small.n) this.push('petites_batailles', { de_la_minute: this.small.minute, nombre: this.small.n, hommes: this.small.men, seuil: SMALL_BATTLE });
    this.small = { minute: Math.floor(this.min()), n: 0, men: 0 };
  }

  private readEvents() {
    const w = this.w;
    for (const e of w.events) {
      switch (e.e) {
        case 'lieuTaken': {
          const enc = w.events.some((o) => o.e === 'encircleFall' && o.id === e.id);
          const ral = w.events.some((o) => o.e === 'rallied' && o.id === e.id);
          this.push('prise', { lieu: e.id, sorte: e.kind, ancien_maitre: this.name(e.from), nouveau_maitre: this.name(e.by), garnison: e.garrison, ...(enc ? { par: 'encerclement' } : ral ? { par: 'ralliement' } : {}) });
          if (e.kind === 'castle' && e.from !== NEUTRAL) this.push('chateau_perdu', { chateau: e.id, ancien_maitre: this.name(e.from), nouveau_maitre: this.name(e.by), devient: CONFIG.lieux.castleTaken.becomes });
          break;
        }
        case 'built':
          if (e.kind === 'castle') this.push('chateau_construit', { chateau: e.id, royaume: this.name(e.owner) });
          if (e.kind === 'remparts') this.push('remparts_construits', { lieu: e.id, sorte: w.buildings.get(e.id)?.kind ?? '?', royaume: this.name(e.owner), niveau: e.level });
          break;
        case 'engineStrike': this.engineAt.set(e.id, w.tick); break;
        case 'wall': {
          // mur de frontière : chantier, achevé, brèche ouverte, tombé (avec sa cause et sa durée de vie)
          const wl = w.walls.get(e.id), rec = this.borderWalls.get(e.id);
          if (e.what === 'started') this.borderWalls.set(e.id, { built: null, cells: wl?.cells.length ?? 0, owner: e.owner });
          if (e.what === 'built' && rec) rec.built = w.tick;
          const life = rec?.built != null ? Math.round((w.tick - rec.built) / CONFIG.tickRate) : null;
          this.push('mur', { action: { started: 'chantier', built: 'acheve', opened: 'breche', fell: 'tombe' }[e.what], mur: e.id, royaume: this.name(e.owner), cases: rec?.cells ?? wl?.cells.length ?? 0, ...(e.what === 'started' ? { hommes: (wl?.cells.length ?? 0) * CONFIG.lieux.wall.menPerCell } : {}), ...(e.what === 'fell' ? { cause: e.why ?? null, vie_s: life } : {}), ...(e.by ? { par: this.name(e.by) } : {}) });
          if (e.what === 'fell') this.borderWalls.delete(e.id);
          break;
        }
        case 'breach': {
          const a = w.armies.get(e.army);
          if (a && a.breach != null) this.breaches.set(e.army, { tick: w.tick, men: a.count, wall: a.breach, wallOwner: e.by, owner: a.owner });
          break;
        }
        case 'wallStop':
          this.push('mur_arret', { colonne: e.army, royaume: this.name(e.owner), mur_de: this.name(e.by), hommes: e.count, breche: e.need });
          break;
        case 'cut':
          this.push('coupe', { royaume: this.name(e.owner), par: this.name(e.by), avant: e.front, arriere: e.rear, x: e.x, y: e.y });
          break;
        case 'bridgeBurnt':
          this.push('pont_brule', { par: this.name(e.by), arete: e.edge, duree_s: e.seconds, x: e.x, y: e.y });
          break;
        case 'cartPillaged':
          this.push('charrette_pillee', { royaume: this.name(e.owner), par: this.name(e.by), hommes: e.men, x: e.x, y: e.y });
          break;
        case 'banOut':
          this.bans.set(e.army, { min: this.min(), owner: e.owner, target: e.target, kind: e.kind, targetOwner: this.name(e.targetOwner) ?? '-' });
          break;
        case 'nap': this.push('diplomatie', { action: 'pacte', qui: this.name(e.a), avec: this.name(e.b), duree_s: e.seconds }); break;
        case 'napEnd': this.push('diplomatie', { action: 'fin_pacte', qui: this.name(e.a), avec: this.name(e.b) }); break;
        case 'pact': this.push('diplomatie', { action: 'alliance', qui: this.name(e.a), avec: this.name(e.b) }); break;
        case 'betrayal': this.push('diplomatie', { action: 'trahison', qui: this.name(e.player), avec: e.with.map((p) => this.name(p)), traite: e.kind === 'nap' ? 'pacte' : 'alliance' }); break;
        case 'alliancesEnd': this.push('diplomatie', { action: 'fin_alliances', qui: e.players.map((p) => this.name(p)) }); break;
        case 'eliminated': {
          const before = this.last.get(e.player);
          const fell = w.events.find((o) => o.e === 'kingdomFell' && o.player === e.player);
          this.push('elimination', {
            royaume: this.name(e.player), par: this.name(e.by), cause: e.cause,
            lieux: before?.lieux ?? 0, hommes: before?.men ?? 0, ...(fell && fell.e === 'kingdomFell' ? { lieux_passes: fell.lieux, ...(fell.shares ? { au_vainqueur: fell.toBy ?? 0, neutres: fell.neutral ?? 0, partage: Object.fromEntries(Object.entries(fell.shares).map(([p, k]) => [this.name(p) ?? p, k])) } : {}) } : {}),
          });
          break;
        }
      }
    }
  }

  /** Brèches finies (mur ouvert, colonne morte, ou arrêtée par une bataille) : durée et hommes perdus. */
  private breachTick() {
    const w = this.w;
    for (const [id, b] of this.breaches) {
      const a = w.armies.get(id);
      if (a && !a.dead && a.breach === b.wall) continue;
      this.breaches.delete(id);
      const opened = w.events.some((e) => e.e === 'wall' && e.what === 'opened' && e.id === b.wall && e.by === a?.owner);
      this.push('breche', {
        colonne: id, royaume: this.name(b.owner), mur: b.wall, mur_de: this.name(b.wallOwner), duree_s: Math.round(((w.tick - b.tick) / CONFIG.tickRate) * 10) / 10,
        hommes_avant: b.men, hommes_perdus: a && !a.dead ? b.men - a.count : b.men, resultat: !a || a.dead ? 'colonne_morte' : opened ? 'ouverte' : 'interrompue',
      });
    }
  }

  /** Chaque seconde : bans terminés, lieux et hommes de chaque royaume. */
  private second() {
    const w = this.w;
    for (const [id, b] of this.bans) {
      const a = w.armies.get(id);
      if (a && !a.dead) continue;
      this.bans.delete(id);
      const L = w.buildings.get(b.target);
      this.push('ban', { royaume: this.name(b.owner), depart: b.min, cible: { lieu: b.target, sorte: b.kind, maitre: b.targetOwner }, resultat: L && L.owner === b.owner ? 'pris' : 'echec' });
    }
    const m = new Map<PlayerId, { lieux: number; men: number }>();
    for (const b of w.buildings.values()) {
      if (!isLieu(b) || b.owner === NEUTRAL) continue;
      const r = m.get(b.owner) ?? { lieux: 0, men: 0 };
      r.lieux++; r.men += Math.floor(b.garrison);
      m.set(b.owner, r);
    }
    for (const a of w.armies.values()) {
      if (a.dead) continue;
      const r = m.get(a.owner) ?? { lieux: 0, men: 0 };
      r.men += a.count;
      m.set(a.owner, r);
    }
    this.last = m;
  }

  /** Chaque minute : désertions par lieu (cumul de la minute), petites batailles. */
  private minute() {
    const w = this.w, by = w.stats.desertedAt;
    if (by) {
      for (const [id, n] of Object.entries(by)) {
        if (n < 1) continue;
        const b = w.buildings.get(Number(id));
        this.push('desertion', { de_la_minute: Math.floor(this.min()) - 1, lieu: Number(id), sorte: b?.kind ?? '?', maitre: this.name(b?.owner), hommes: Math.round(n) });
      }
      w.stats.desertedAt = {};
    }
    this.flushSmall();
  }

  private kingdomRows() {
    const w = this.w;
    const fighting = new Set<EntityId>();
    for (const bt of w.battles.values()) for (const s of bt.sides) if (s.garrison !== null) fighting.add(s.garrison);
    const rows = new Map<PlayerId, { lieux: number; castles: number; g: number; c: number; rate: number }>();
    for (const p of w.players.values()) if (p.alive) rows.set(p.id, { lieux: 0, castles: 0, g: 0, c: 0, rate: 0 });
    for (const b of w.buildings.values()) {
      const r = rows.get(b.owner);
      if (!r || !isLieu(b)) continue;
      r.lieux++;
      if (b.kind === 'castle') r.castles++;
      r.g += Math.floor(b.garrison);
      if (!fighting.has(b.id) && !b.encircled && b.garrison < lieuCap(b)) r.rate += productionRate(b) * 60;
    }
    for (const a of w.armies.values()) { const r = rows.get(a.owner); if (r && !a.dead) r.c += a.count; }
    const ranked = [...rows.entries()].sort((a, b) => b[1].lieux - a[1].lieux || (b[1].g + b[1].c) - (a[1].g + a[1].c));
    const dec = (v: number) => v.toFixed(1).replace('.', ',');
    ranked.forEach(([pid, r], i) => {
      const p = w.players.get(pid)!;
      const naps = [...p.naps.entries()].filter(([, until]) => until > w.tick).map(([o]) => this.name(o));
      this.kingdoms.push([dec(this.min()), p.name, r.lieux, r.castles, r.g, r.c, Math.round(r.rate), [...p.allies].map((o) => this.name(o)).join('|'), naps.join('|'), p.betrayals, i + 1].join(';'));
    });
  }

  private botMinds() {
    for (const bot of this.g.bots) {
      if (!this.w.players.get(bot.id)?.alive) continue;
      const mind = bot.explain();
      if (mind) this.minds.push(JSON.stringify({ minute: this.min(), royaume: this.name(bot.id), ...mind }));
    }
  }

  /** Fin de partie (ou à tout moment, côté client) : petites batailles en cours, puis les trois textes. */
  texts(): { royaumes: string; evenements: string; decisions: string } {
    this.flushSmall();
    return { royaumes: this.kingdoms.join('\n') + '\n', evenements: this.events.join('\n') + '\n', decisions: this.minds.join('\n') + '\n' };
  }
}
