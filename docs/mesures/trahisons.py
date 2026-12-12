# Trahisons de pacte de non-agression dans une série de mesures (journal complet) : que gagne le traître ?
# Usage : python3 docs/mesures/trahisons.py docs/mesures/sim/<dossier>
# Pour chaque rupture de pacte : lieux du traître et de la victime au moment de la rupture, lieux pris par le traître
# à la victime dans les 3 min, lieux du traître 3 min plus tard, victime éliminée dans les 5 min (et par qui).
import csv, glob, json, os, statistics, sys

D = sys.argv[1]
rows = []
for ev in sorted(glob.glob(os.path.join(D, '*-evenements.jsonl'))):
    base = ev[: -len('-evenements.jsonl')]
    lieux = {}
    with open(base + '-royaumes.csv') as f:
        for r in csv.DictReader(f, delimiter=';'):
            lieux.setdefault(r['royaume'], []).append((float(r['minute'].replace(',', '.')), int(r['lieux'])))
    def at(k, t):
        v = 0
        for m, n in lieux.get(k, []):
            if m <= t + 1e-6: v = n
            else: break
        return v
    evs = [json.loads(l) for l in open(ev)]
    for e in evs:
        if e.get('type') != 'diplomatie' or e.get('action') != 'trahison' or e.get('traite') != 'pacte': continue
        t, who, vic = e['minute'], e['qui'], e['avec'][0]
        took = sum(1 for p in evs if p.get('type') == 'prise' and t <= p['minute'] <= t + 3 and p['nouveau_maitre'] == who and p['ancien_maitre'] == vic)
        elim = next((p for p in evs if p.get('type') == 'elimination' and p['royaume'] == vic and t <= p['minute'] <= t + 5), None)
        rows.append(dict(t=t, who_l=at(who, t), vic_l=at(vic, t), who_l3=at(who, t + 3), took=took, elim=bool(elim), elim_by_traitor=bool(elim and elim['par'] == who)))
games = len(glob.glob(os.path.join(D, '*-evenements.jsonl')))
print(f'{D} : {len(rows)} ruptures de pacte en {games} parties ({len(rows) / max(1, games):.1f} par partie)')
if rows:
    med = lambda k: statistics.median(r[k] for r in rows)
    print(f'  au moment : traître {med("who_l")} lieux, victime {med("vic_l")} (médianes) ; minute médiane {med("t"):.1f}')
    print(f'  3 min après : lieux du traître {med("who_l3")} (gain médian {statistics.median(r["who_l3"] - r["who_l"] for r in rows)}), lieux pris à la victime {med("took")} (moyenne {statistics.mean(r["took"] for r in rows):.1f})')
    weak = [r for r in rows if r['vic_l'] <= 4]
    print(f'  victime éliminée dans les 5 min : {sum(r["elim"] for r in rows)}, dont par le traître {sum(r["elim_by_traitor"] for r in rows)} ; victimes presque mortes (4 lieux ou moins) : {len(weak)}, achevées par le traître {sum(r["elim_by_traitor"] for r in weak)}')
