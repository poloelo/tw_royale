# Murs de frontière et désertion dans une série de mesures (journal complet).
# Usage : python3 docs/mesures/murs.py docs/mesures/sim/<dossier> [perso=<nom>] [carte...]
# Sans `perso=`, seules les parties normales ; avec, celles de ce préréglage (`<carte>-s<graine>-perso-<nom>`).
# Murs (événements `mur` et `breche`) : chantiers, cases et hommes payés, achevés ou tombés en chantier, minute de pose,
# durée de vie et cause de chute, brèches (issue, hommes perdus, durée), sort du royaume qui mure (éliminé ensuite ?).
# Désertion (événements `desertion`) : hommes perdus par sorte de lieu et par tranche de minutes, lieux qui désertent
# le plus (pour le point 5, le bâtiment de stockage).
import collections, glob, json, os, re, statistics, sys

def load(path):
    with open(path) as f:
        return [json.loads(l) for l in f if l.strip()]

def med(v):
    return statistics.median(v) if v else 0

def tranche(m):
    return '0-5' if m < 5 else '5-10' if m < 10 else '10-20' if m < 20 else '20+'

def analyse(files):
    n = len(files)
    C = collections.Counter()
    start_min = collections.Counter(); life = []; fall_cause = collections.Counter(); fall_built = collections.Counter()
    breach_res = collections.Counter(); breach_lost = 0; breach_dur = []; breach_men = []
    owner_elim = []; owner_elim_3 = 0; walls_total = 0
    des_kind = collections.Counter(); des_min = collections.Counter(); des_lieu = collections.Counter(); des_total = 0
    cells = []
    for path in files:
        ev = load(path)
        elim = {e['royaume']: e['minute'] for e in ev if e['type'] == 'elimination'}
        state = {}  # mur -> {'start': minute, 'built': minute|None, 'owner': nom, 'cells': n}
        for e in ev:
            t = e['type']
            if t == 'mur':
                a = e['action']; w = e['mur']
                if a == 'chantier':
                    state[w] = {'start': e['minute'], 'built': None, 'owner': e['royaume'], 'cells': e['cases']}
                    C['chantiers'] += 1; C['cases'] += e['cases']; C['hommes'] += e.get('hommes', 0)
                    cells.append(e['cases']); start_min[tranche(e['minute'])] += 1
                    walls_total += 1
                    m = elim.get(e['royaume'])
                    if m is not None and m >= e['minute']:
                        owner_elim.append(m - e['minute'])
                        if m - e['minute'] <= 3: owner_elim_3 += 1
                elif a == 'acheve':
                    C['acheves'] += 1
                    if w in state: state[w]['built'] = e['minute']
                elif a == 'breche':
                    C['murs_perces'] += 1
                elif a == 'tombe':
                    s = state.get(w)
                    built = s is not None and s['built'] is not None
                    fall_cause[(e.get('cause') or '?')] += 1
                    fall_built['acheve' if built else 'en_chantier'] += 1
                    if built and e.get('vie_s') is not None: life.append(e['vie_s'])
                    state.pop(w, None)
            elif t == 'breche':
                breach_res[e['resultat']] += 1
                breach_lost += e['hommes_perdus']; breach_dur.append(e['duree_s']); breach_men.append(e['hommes_avant'])
            elif t == 'desertion':
                des_kind[e['sorte']] += e['hommes']; des_min[tranche(e['de_la_minute'])] += e['hommes']; des_total += e['hommes']
                des_lieu[(os.path.basename(path), e['lieu'], e['sorte'])] += e['hommes']
        C['debout_fin'] += sum(1 for s in state.values() if s['built'] is not None)
    out = []
    p = lambda x: f'{x / n:.1f}'
    out.append(f'  murs par partie : {p(C["chantiers"])} chantiers ({p(C["cases"])} cases, {p(C["hommes"])} hommes ; médiane {med(cells):.0f} cases par mur), '
               f'{p(C["acheves"])} achevés ({100 * C["acheves"] / max(1, C["chantiers"]):.0f} %), {p(C["debout_fin"])} encore debout à la fin')
    out.append('  pose (minute du chantier) : ' + ', '.join(f'{k} min {start_min[k] / n:.1f}' for k in ['0-5', '5-10', '10-20', '20+']))
    out.append(f'  chutes : en chantier {p(fall_built["en_chantier"])}, achevés {p(fall_built["acheve"])} ; causes ' +
               ', '.join(f'{k} {v / n:.1f}' for k, v in fall_cause.most_common()) +
               f' ; vie d\'un mur achevé médiane {med(life):.0f} s (quartiles {statistics.quantiles(life, n=4)[0]:.0f}-{statistics.quantiles(life, n=4)[2]:.0f} s)' if len(life) > 3 else '')
    out.append(f'  brèches par partie : {sum(breach_res.values()) / n:.1f} (' + ', '.join(f'{k} {v / n:.1f}' for k, v in breach_res.most_common()) +
               f'), {breach_lost / n:.0f} hommes perdus devant les murs ; colonne médiane {med(breach_men):.0f} hommes, durée médiane {med(breach_dur):.1f} s ; murs percés {p(C["murs_perces"])}')
    out.append(f'  royaume qui mure : éliminé ensuite pour {100 * len(owner_elim) / max(1, walls_total):.0f} % des murs (médiane {med(owner_elim):.1f} min après la pose ; '
               f'{100 * owner_elim_3 / max(1, walls_total):.0f} % dans les 3 min)')
    out.append(f'  désertion : {des_total / n:.0f} hommes par partie ; par sorte ' + ', '.join(f'{k} {v / n:.0f}' for k, v in des_kind.most_common()) +
               ' ; par tranche ' + ', '.join(f'{k} min {des_min[k] / n:.0f}' for k in ['0-5', '5-10', '10-20', '20+']))
    top = des_lieu.most_common()
    k10 = max(1, len(top) // 10)
    out.append(f'  désertion concentrée : {len(top) / n:.0f} lieux qui désertent par partie ; les 10 % qui désertent le plus font {100 * sum(v for _, v in top[:k10]) / max(1, des_total):.0f} % des hommes perdus ; '
               'les 5 premiers : ' + ', '.join(f'{s} {v}' for (_, _, s), v in top[:5]))
    return out

def main():
    d = sys.argv[1]
    rest = sys.argv[2:]
    perso = next((a.split('=', 1)[1] for a in rest if a.startswith('perso=')), None)
    rest = [a for a in rest if not a.startswith('perso=')]
    suffix = f'-perso-{re.escape(perso)}' if perso else ''
    pat = re.compile(r'^(.+)-s\d+' + suffix + r'-evenements\.jsonl$')
    names = sorted(os.path.basename(p) for p in glob.glob(os.path.join(d, '*-evenements.jsonl')))
    names = [x for x in names if pat.match(x)]
    maps = rest or sorted({pat.match(x).group(1) for x in names})
    for m in maps:
        files = [os.path.join(d, x) for x in names if pat.match(x).group(1) == m]
        if not files: continue
        print(f'== {m} ({len(files)} parties)' + (f', préréglage {perso}' if perso else ''))
        print('\n'.join(analyse(files)))

main()
