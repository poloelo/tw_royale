# Le leader et la coalition contre lui, dans une série de mesures (journal complet ; propositions 2 et 3, 2026-12-14).
# Usage : python3 docs/mesures/leader.py docs/mesures/sim/<dossier> [carte...]
# - « plus fort » : le royaume qui a le plus d'hommes (garnisons + colonnes, `-royaumes.csv`, toutes les 10 s) ;
# - leader désigné par les bots (`-decisions-bots.jsonl`, toutes les 30 s) : est-ce le plus fort en hommes ? en lieux ?
# - levées (sans les neutres) contre le plus fort, dont contre ses châteaux, grandes levées, réactions à une menace
#   (raison « menace ») et levées de coalition (raison « coalition ») ;
# - prises sur le plus fort (hors villages qui suivent leur seigneur), châteaux perdus par lui ;
# - lieux des royaumes tombés : à qui prend le dernier château, aux autres, redevenus neutres ;
# - victoires et durée.
import collections, glob, json, os, re, statistics, sys

def load(path):
    with open(path) as f:
        return [json.loads(l) for l in f if l.strip()]

def kingdoms(path):
    rows = collections.defaultdict(dict)
    with open(path) as f:
        head = f.readline().strip().split(';')
        for line in f:
            v = dict(zip(head, line.strip().split(';')))
            m = float(v['minute'].replace(',', '.'))
            rows[m][v['royaume']] = (int(v['lieux']), int(v['hommes_garnison']) + int(v['hommes_colonnes']))
    return rows

def analyse(base):
    k = kingdoms(base + '-royaumes.csv')
    times = sorted(k)
    def at(m):
        i = 0
        for j, t in enumerate(times):
            if t <= m: i = j
            else: break
        return k[times[i]]
    def strongest(m, by=1):
        r = at(m)
        return max(r, key=lambda n: r[n][by]) if r else None
    S = collections.Counter()
    for d in load(base + '-decisions-bots.jsonl'):
        S['decisions'] += 1
        if not d.get('leader'): continue
        S['leader_designe'] += 1
        if d['leader'] == strongest(d['minute']): S['leader_plus_fort_hommes'] += 1
        if d['leader'] == strongest(d['minute'], 0): S['leader_plus_de_lieux'] += 1
    ev = load(base + '-evenements.jsonl')
    elim = [e for e in ev if e['type'] == 'elimination']
    players = len(at(0))
    S['victoire'] = 1 if len(elim) >= players - 1 else 0
    S['duree'] = max(e['minute'] for e in elim) if S['victoire'] else 45
    for e in ev:
        t = e['type']
        if t == 'levee' and e.get('hommes', 0) > 0:
            why = e.get('raison', '')
            if why.startswith('menace'): S['reactions_menace'] += 1; S['hommes_menace'] += e['hommes']
            if 'coalition' in why: S['levees_coalition'] += 1
            if why.startswith('coalition : la colonne'): S['coalition_suivie'] += 1
            c = e.get('cible') or {}
            if c.get('maitre') in (None, 'neutre') or e['minute'] < 2.5: continue
            S['levees_contre_un_royaume'] += 1
            if c.get('maitre') == strongest(e['minute']) and c.get('maitre') != e['royaume']:
                S['levees_contre_plus_fort'] += 1
                S['hommes_contre_plus_fort'] += e['hommes']
                if c.get('sorte') == 'castle': S['levees_contre_chateaux_plus_fort'] += 1
                if 'grande levée' in why or 'rassemblement' in why: S['grandes_levees_contre_plus_fort'] += 1
        elif t == 'prise' and e['ancien_maitre'] not in ('neutre', None) and e.get('par') != 'ralliement':
            S['prises_sur_royaumes'] += 1
            if e['ancien_maitre'] == strongest(e['minute']): S['prises_sur_plus_fort'] += 1
        elif t == 'elimination':
            S['lieux_des_tombes'] += e.get('lieux_passes', 0)
            S['tombes_au_vainqueur'] += e.get('au_vainqueur', e.get('lieux_passes', 0))
            S['tombes_neutres'] += e.get('neutres', 0)
        elif t == 'chateau_perdu' and e['ancien_maitre'] == strongest(e['minute']):
            S['chateaux_perdus_par_plus_fort'] += 1
    return S

def main():
    d = sys.argv[1]
    maps = sys.argv[2:] or ['archipel', 'fleuve']
    for carte in maps:
        bases = sorted({re.sub(r'-evenements\.jsonl$', '', p) for p in glob.glob(os.path.join(d, f'{carte}-s*-evenements.jsonl')) if '-perso-' not in p},
                       key=lambda p: int(re.search(r'-s(\d+)', p).group(1)))
        if not bases: continue
        all_ = [analyse(b) for b in bases]
        n = len(all_)
        T = collections.Counter()
        for s in all_: T.update(s)
        dur = [s['duree'] for s in all_ if s['victoire']]
        pct = lambda a, b: f"{100 * a / b:.0f} %" if b else '—'
        print(f'== {carte} : {n} parties ({os.path.basename(d.rstrip("/"))})')
        print(f"victoires {T['victoire']} / {n} ; dans 25-35 min {sum(1 for x in dur if 25 <= x <= 35)} ; durée médiane {statistics.median(dur) if dur else 0:.1f} min ({min(dur, default=0):.1f} à {max(dur, default=0):.1f})")
        print(f"leader désigné par les bots : {pct(T['leader_designe'], T['decisions'])} des décisions ; c'est le plus fort en hommes {pct(T['leader_plus_fort_hommes'], T['leader_designe'])}, celui qui a le plus de lieux {pct(T['leader_plus_de_lieux'], T['leader_designe'])}")
        print(f"levées contre un royaume (après 2,5 min) par partie {T['levees_contre_un_royaume'] / n:.0f} ; contre le plus fort {T['levees_contre_plus_fort'] / n:.1f} ({pct(T['levees_contre_plus_fort'], T['levees_contre_un_royaume'])}), {T['hommes_contre_plus_fort'] / n:.0f} hommes ; contre ses châteaux {T['levees_contre_chateaux_plus_fort'] / n:.1f} ; grandes levées {T['grandes_levees_contre_plus_fort'] / n:.1f}")
        print(f"prises sur un royaume par partie {T['prises_sur_royaumes'] / n:.0f} ; sur le plus fort {T['prises_sur_plus_fort'] / n:.1f} ({pct(T['prises_sur_plus_fort'], T['prises_sur_royaumes'])}) ; châteaux perdus par le plus fort {T['chateaux_perdus_par_plus_fort'] / n:.1f}")
        print(f"lieux des royaumes tombés par partie {T['lieux_des_tombes'] / n:.0f} : à qui prend le dernier château {T['tombes_au_vainqueur'] / n:.0f}, aux autres {(T['lieux_des_tombes'] - T['tombes_au_vainqueur'] - T['tombes_neutres']) / n:.0f}, neutres {T['tombes_neutres'] / n:.0f}")
        print(f"réactions à une menace par partie {T['reactions_menace'] / n:.1f} ({T['hommes_menace'] / n:.0f} hommes) ; levées de coalition {T['levees_coalition'] / n:.1f}, dont à la suite d'une colonne d'un tiers {T['coalition_suivie'] / n:.1f}")
        print()

main()
