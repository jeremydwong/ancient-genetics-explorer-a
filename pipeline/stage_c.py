# Stage C: a yardstick for "how different are two people?", added to panel.json.
import pickle, json, numpy as np, itertools
from common import *
B = pickle.load(open(BUILD + 'stage_b.pkl', 'rb')); people = B['people']; light_snps = B['light_snps']
snp = read_snp(RAW + '2M.snp'); ids = read_ind(RAW + '2M.ind'); m, rec = open_tgeno(RAW + '2M.geno', len(ids), len(snp['name']))
def genomes(group, n=6):
    rows = [p for p in people if p['group'] == group and p['pack'] >= 0][:n]
    return [extract(m, rec, p['geno_row'], light_snps) for p in rows]
def mismatch(a, b):
    ok = (a != 3) & (b != 3); pa = a[ok] / 2; pb = b[ok] / 2
    return float(np.mean(pa * (1 - pb) + pb * (1 - pa)))
def between(g1, g2):
    A, Bq = genomes(g1), genomes(g2)
    pairs = list(itertools.combinations(A, 2)) if g1 == g2 else list(itertools.product(A, Bq))
    return round(float(np.mean([mismatch(a, b) for a, b in pairs])), 4)
scale = [dict(label=l, value=between(a, b)) for l, a, b in [
    ('two French people', 'French', 'French'),
    ('French and Sardinian', 'French', 'Sardinian'),
    ('French and Punjabi', 'French', 'PJL'),
    ('French and Han Chinese', 'French', 'Han'),
    ('French and Yoruba', 'French', 'Yoruba'),
    ('Han Chinese and Yoruba', 'Han', 'Yoruba'),
    ('Yoruba and Mbuti', 'Yoruba', 'Mbuti'),
    ('a person and a Neanderthal', 'French', 'Altai_Neanderthal'),
]]
print(scale)
panel = json.load(open('/home/user/adna/site/data/panel.json'))
panel['distance_scale'] = scale
json.dump(panel, open('/home/user/adna/site/data/panel.json', 'w'), separators=(',', ':'), ensure_ascii=False)
