# Stage A: choose individuals, pull their genotypes at the "compatibility HO" SNPs.
import numpy as np, collections, random, pickle
from common import *

random.seed(7)
header, rows = read_anno(RAW + '2M.anno.now')
ind_ids = read_ind(RAW + '2M.ind.now')
ind_index_of = {g: i for i, g in enumerate(ind_ids)}
print('anno rows', len(rows), 'ind', len(ind_ids))

# ---- one record per individual: the version with the most SNPs covered
best = {}
for x in rows:
    if 'CRITICAL' in x[A_ASSESS]: continue
    if x[A_ID] not in ind_index_of: continue
    hits = num(x[A_HITS_COMPAT_HO])
    key = x[A_INDIV]
    if key not in best or hits > num(best[key][A_HITS_COMPAT_HO]): best[key] = x
people = list(best.values())
print('individuals', len(people))

# ---- who gets genotypes shipped: the best-covered few of every group
by_group = collections.defaultdict(list)
for x in people:
    is_modern = num(x[A_BP]) <= 0
    suffix = x[A_SUFFIX].split('.')[0]
    if suffix in ('REF',): continue
    if x[A_GROUP].startswith('Ignore'): continue
    if num(x[A_HITS_COMPAT_HO]) < 100000: continue
    by_group[x[A_GROUP]].append(x)

ALWAYS = ['Chimp.REF', 'Altai_Neanderthal.DG', 'Vindija_Neanderthal.DG', 'Denisova.DG', 'Chagyrskaya_Neanderthal.DG']
chosen = []
for g, members in by_group.items():
    members.sort(key=lambda x: -num(x[A_HITS_COMPAT_HO]))
    cap = min(10, max(2, int(round(1.2 * len(members) ** 0.5))))
    chosen += members[:cap]
chosen_ids = set(x[A_ID] for x in chosen)
for x in people:   # archaic humans and the chimp, whatever their coverage
    g = x[A_GROUP]
    if x[A_ID] in chosen_ids: continue
    if x[A_ID] in ALWAYS or 'Neanderthal' in g or 'Denisova' in g or g in ('Chimp', 'Ancestor', 'Gorilla'):
        if num(x[A_HITS_COMPAT_HO]) >= 30000 or x[A_SUFFIX] == 'REF':
            chosen.append(x); chosen_ids.add(x[A_ID])
print('chosen', len(chosen), 'ancient', sum(1 for x in chosen if num(x[A_BP]) > 0),
      'groups', len(set(x[A_GROUP] for x in chosen)))

# ---- SNPs: the compatibility-HO panel, autosomes
snp2m = read_snp(RAW + '2M.snp')
compat = read_snp(RAW + 'HOcompat.snp')
where = {(c, p): i for i, (c, p) in enumerate(zip(snp2m['chrom'].tolist(), snp2m['pos'].tolist()))}
snp_index = np.array([where[(c, p)] for c, p in zip(compat['chrom'].tolist(), compat['pos'].tolist()) if c <= 22])
print('compat autosomal snps', len(snp_index), 'sorted', bool(np.all(np.diff(snp_index) > 0)))

m, record = open_tgeno(RAW + '2M.geno', len(ind_ids), len(snp2m['name']))
G = np.zeros((len(chosen), len(snp_index)), np.uint8)
for k, x in enumerate(chosen):
    G[k] = extract(m, record, ind_index_of[x[A_ID]], snp_index)
    if k % 500 == 0: print(k, x[A_ID], x[A_GROUP], np.bincount(G[k], minlength=4))
np.save(BUILD + 'G_compat.npy', G)
np.save(BUILD + 'snp_index_compat.npy', snp_index)
pickle.dump(dict(chosen=chosen, people=people, header=header), open(BUILD + 'stage_a.pkl', 'wb'))
