import json, sys, glob, os, statistics as st, csv
from collections import defaultdict
W = 2.0  # minutes
def lieux_at(rows, k, t):
    best = None
    for m, n in rows.get(k, []):
        if m <= t: best = n
        else: break
    return best or 0
res = defaultdict(list)
for d in sys.argv[1:]:
    for f in sorted(glob.glob(os.path.join(d, '*-evenements.jsonl'))):
        carte = os.path.basename(f).split('-')[0]
        rows = defaultdict(list)
        with open(f.replace('-evenements.jsonl', '-royaumes.csv')) as fh:
            r = csv.reader(fh, delimiter=';'); next(r)
            for x in r: rows[x[1]].append((float(x[0].replace(',', '.')), int(x[2])))
        losses = defaultdict(list); elim = {}
        for line in open(f):
            e = json.loads(line)
            if e['type'] == 'prise' and e['ancien_maitre'] not in ('neutre',) and e['ancien_maitre'] != e['nouveau_maitre']:
                losses[e['ancien_maitre']].append((e['minute'], e['nouveau_maitre']))
            elif e['type'] == 'elimination': elim[e['royaume']] = e['minute']
        for k, L in losses.items():
            t0 = None
            for i, (t, _) in enumerate(L):
                if t < 6.5: continue  # après la trêve des châteaux
                by = defaultdict(int)
                for t2, who in L:
                    if t <= t2 < t + W: by[who] += 1
                if sum(1 for v in by.values() if v >= 2) >= 2 and lieux_at(rows, k, t) >= 5:
                    t0 = t; break
            if t0 is None: continue
            n0 = lieux_at(rows, k, t0); n3 = lieux_at(rows, k, t0 + 3)
            res[carte].append((k, t0, n0, n3, elim.get(k)))
for carte, L in res.items():
    surv = [ (e - t0) if e else None for _, t0, _, _, e in L]
    died = [s for s in surv if s is not None]
    print(f"{carte}: {len(L)} royaumes pris en sandwich (≥2 lieux perdus face à 2 voisins en 2 min, ≥5 lieux), "
          f"éliminés ensuite {len(died)} ; temps tenu après (médiane) {st.median(died):.1f} min ; "
          f"lieux 3 min après / avant (médiane) {st.median([n3/max(1,n0) for _,_,n0,n3,_ in L]):.2f} ; éliminés en moins de 3 min {sum(1 for s in died if s < 3)}")
