# Remparts dans une série de mesures (journal complet) : où les bots les bâtissent, ce qu'ils coûtent, ce qu'ils changent.
# Usage : python3 docs/mesures/remparts.py docs/mesures/sim/<dossier> [carte...]
# Par carte : chantiers par sorte de lieu, distance au lieu rival le plus proche, lieux fortifiés attaqués, batailles
# devant un lieu d'un royaume avec et sans remparts (part prise, assaillants par défenseur quand il tombe), remparts
# « décisifs » (la garnison tient alors que l'assaillant aurait gagné sans eux), pertes en plus pour les assaillants
# (garnison × gain de défense : estimation haute, bataille menée jusqu'au bout), durée de vie, pertes par cause.
# Défenses recopiées de CONFIG.lieux (kinds, structures.remparts, defenseCap) : à tenir à jour.
import collections, glob, json, os, statistics, sys

BASE = {'village': 1.0, 'bourg': 1.1, 'ville': 1.25, 'castle': 1.5}
MULT = [1.0, 1.3, 1.6]
CAP = 2.0
COST = [0, 30, 60]

def dfn(kind, lv):
    return min(CAP, BASE.get(kind, 1.0) * MULT[lv])

def load(path):
    with open(path) as f:
        return [json.loads(l) for l in f if l.strip()]

def analyse(files):
    n = len(files)
    C = collections.Counter()
    chantier_sorte = collections.Counter(); chantier_niv = collections.Counter(); men_sorte = collections.Counter()
    dist = []; built = collections.Counter(); lost = collections.Counter(); lost_sorte = collections.Counter()
    fights = collections.defaultdict(lambda: [0, 0])  # (sorte, fortifié, gros) -> [n, pris]
    decisive = 0; extra = 0.0; dec_s = collections.Counter(); extra_s = collections.Counter(); wall_battles = 0; engine_battles = 0
    attacked_lieux = 0; fortified_lieux = 0; never = 0
    minutes = []
    ratio = collections.defaultdict(list)  # (sorte, fortifié) -> A/G des lieux pris
    life = []; alive_end = 0; nbuilt = 0
    for path in files:
        ev = load(path)
        fort = {}  # lieu -> niveau actif
        open_ = {}  # lieu -> [(minute, niveau)] remparts achevés pas encore perdus
        ever_fortified = set(); fought_while_fortified = set()
        for e in ev:
            t = e['type']
            if t == 'remparts_chantier':
                chantier_sorte[e['sorte']] += 1; chantier_niv[e['niveau']] += 1; men_sorte[e['sorte']] += e['cout']
                minutes.append(e['minute'])
                if e['ennemi_le_plus_proche_u'] is not None: dist.append(e['ennemi_le_plus_proche_u'])
            elif t == 'remparts_construits':
                built[(e['sorte'], e['niveau'])] += 1; ever_fortified.add(e['lieu'])
                open_.setdefault(e['lieu'], []).append((e['minute'], e['niveau'])); nbuilt += 1
            elif t == 'remparts_perdus':
                lost[e['cause']] += 1; lost_sorte[(e['cause'], e['sorte'])] += 1
                keep = []
                for (t0, lv0) in open_.get(e['lieu'], []):
                    if e['niveau_apres'] < lv0: life.append(e['minute'] - t0)
                    else: keep.append((t0, lv0))
                open_[e['lieu']] = keep
            elif t in ('bataille', 'chateau_attaque'):
                lieu = e.get('lieu') if t == 'bataille' else e.get('chateau')
                if lieu is None: continue
                sorte = e.get('sorte', 'castle') if t == 'bataille' else 'castle'
                if e['defenseur'] == 'neutre': continue
                A = e['hommes_attaquant']['avant']; G = e['hommes_defenseur']['avant']
                taken = e['pris'] if t == 'bataille' else e['resultat'] == 'pris'
                lv = e['remparts']
                if e.get('engin'): engine_battles += 1
                big = A + G > 50
                if taken and G > 0 and big: ratio[(sorte, lv > 0)].append(A / G)
                k = fights[(sorte, lv > 0, big)]; k[0] += 1; k[1] += taken
                if lv > 0:
                    wall_battles += 1; fought_while_fortified.add(lieu)
                    d1, d0 = dfn(sorte, lv), dfn(sorte, 0)
                    extra += G * (d1 - d0)  # pertes de l'assaillant en plus (bataille menée jusqu'au bout)
                    extra_s[(sorte, lv)] += G * (d1 - d0)
                    if not taken and e['gagnant'] == e['defenseur'] and A > G * d0: decisive += 1; dec_s[(sorte, lv)] += 1
        alive_end += sum(len(v) for v in open_.values())
        fortified_lieux += len(ever_fortified); attacked_lieux += len(ever_fortified & fought_while_fortified)
    out = []
    tot = sum(chantier_sorte.values())
    out.append(f"{n} parties ; chantiers de remparts par partie {tot / n:.1f} (niveau I {chantier_niv[1] / n:.1f}, II {chantier_niv[2] / n:.1f}), hommes {sum(men_sorte.values()) / n:.0f}")
    out.append('  par sorte (chantiers / hommes par partie) : ' + ', '.join(f"{s} {chantier_sorte[s] / n:.1f} / {men_sorte[s] / n:.0f}" for s in ('village', 'bourg', 'ville', 'castle')))
    if dist:
        q = statistics.quantiles(dist, n=4)
        out.append(f"  distance au lieu rival le plus proche au début du chantier : médiane {statistics.median(dist):.0f} u (quartiles {q[0]:.0f}-{q[2]:.0f}) ; minute médiane {statistics.median(minutes):.1f}")
    out.append('  achevés par partie : ' + ', '.join(f"{s} {lv} {built[(s, lv)] / n:.1f}" for s in ('village', 'bourg', 'ville', 'castle') for lv in (1, 2) if built[(s, lv)]))
    out.append(f"  lieux fortifiés (au moins une fois) par partie {fortified_lieux / n:.1f}, dont attaqués avec leurs remparts debout {attacked_lieux / n:.1f} ({100 * attacked_lieux / max(1, fortified_lieux):.0f} %)")
    out.append('  batailles devant un lieu d\'un royaume, plus de 50 hommes (par partie, % pris) :')
    for s in ('bourg', 'ville', 'castle', 'village'):
        a, b = fights[(s, True, True)], fights[(s, False, True)]
        if a[0] or b[0]:
            out.append(f"    {s:7s} avec remparts {a[0] / n:5.1f} ({100 * a[1] / max(1, a[0]):3.0f} %)   sans {b[0] / n:5.1f} ({100 * b[1] / max(1, b[0]):3.0f} %)")
    small = sum(fights[(s, True, False)][0] for s in BASE)
    out.append(f"  batailles devant un lieu fortifié par partie {wall_battles / n:.1f} (dont 50 hommes ou moins {small / n:.1f}) ; remparts décisifs (garnison qui tient alors que l'assaillant aurait gagné sans) {decisive / n:.1f}")
    out.append(f"  pertes en plus pour les assaillants (garnison × gain de défense, par partie) {extra / n:.0f} hommes, pour {sum(men_sorte.values()) / n:.0f} payés")
    out.append('  assaillants par défenseur quand le lieu est pris (médiane, plus de 50 hommes) : ' + ', '.join(
        f"{s} {statistics.median(ratio[(s, True)]):.2f} avec / {statistics.median(ratio[(s, False)]):.2f} sans" for s in ('bourg', 'ville', 'castle') if ratio[(s, True)] and ratio[(s, False)]))
    if life:
        out.append(f"  remparts achevés : {nbuilt / n:.1f} par partie ; perdus ensuite {len(life) / n:.1f} (au bout de {statistics.median(life):.1f} min en médiane), encore debout à la fin {alive_end / n:.1f}")
    out.append('  par sorte et niveau (décisifs / pertes en plus / hommes payés, par partie) : ' + ', '.join(
        f"{s} {lv} {dec_s[(s, lv)] / n:.1f} / {extra_s[(s, lv)] / n:.0f} / {built[(s, lv)] * COST[lv] / n:.0f}" for s in ('village', 'bourg', 'ville', 'castle') for lv in (1, 2) if built[(s, lv)]))
    out.append(f"  batailles où un engin a frappé {engine_battles / n:.1f}")
    out.append('  remparts perdus par partie : ' + ', '.join(f"{c} {v / n:.1f}" for c, v in lost.most_common()))
    out.append('    par sorte : ' + ', '.join(f"{c}/{s} {v / n:.1f}" for (c, s), v in sorted(lost_sorte.items(), key=lambda x: -x[1])))
    return '\n'.join(out)

d = sys.argv[1]
maps = sys.argv[2:] or sorted({os.path.basename(p).split('-s')[0] for p in glob.glob(os.path.join(d, '*-evenements.jsonl'))})
for m in maps:
    files = sorted(glob.glob(os.path.join(d, f'{m}-s*-evenements.jsonl')))
    if files:
        print(f"== {m}")
        print(analyse(files))
