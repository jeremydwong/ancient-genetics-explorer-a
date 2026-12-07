# Stage B: build every data file the page loads.
import numpy as np, collections, json, re, base64, gzip, pickle, os, sys
from common import *
from tables import REFS, TRAITS, TRAIT_CATEGORIES
from fstats import *

DEEP_SNPS, LIGHT_STEP, BLOCK_CM = 96000, 6, 5.0
PACK_SIZE = 96

def b64(a): return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
def write_json(name, obj):
    json.dump(obj, open(SITE + name, 'w'), separators=(',', ':'), ensure_ascii=False)
def write_rows(name, head, rows):
    # one record per line, so the file diffs and greps well
    with open(SITE + name, 'w') as f:
        f.write(head)
        f.write(',\n'.join(json.dumps(r, separators=(',', ':'), ensure_ascii=False) for r in rows))
        f.write('\n]}' if head.rstrip().endswith('[') and head.lstrip().startswith('{') else '\n]')

KIND_OF_SUFFIX = {'DG': 0, 'SG': 1, 'AG': 2, 'TW': 3, 'HO': 4}
def person_record(x):
    suffix = x[A_SUFFIX].split('.')[0]
    bp = num(x[A_BP])
    date_text = re.sub(r'\s*\([^)]*\)', '', x[A_FULLDATE].strip('"')).strip()
    lat, lon = x[A_LAT], x[A_LON]
    has_place = lat not in ('..', '') and lon not in ('..', '')
    cov = x[A_COVERAGE]
    y = x[A_Y_TERMINAL] if not x[A_Y_TERMINAL].startswith('n/a') and x[A_Y_TERMINAL] != '..' else ''
    mt = x[A_MT] if not x[A_MT].startswith('n/a') and x[A_MT] != '..' else ''
    qc = 0 if x[A_ASSESS].upper() in ('PASS', 'MERGE_PASS') else (1 if 'PROVISIONAL_PASS' in x[A_ASSESS].upper() else 2)
    return dict(id=x[A_ID], group=x[A_GROUP], locality=x[A_LOCALITY] if x[A_LOCALITY] != '..' else '',
                country=x[A_COUNTRY] if x[A_COUNTRY] != '..' else '',
                lat=round(float(lat), 3) if has_place else None, lon=round(float(lon), 3) if has_place else None,
                bp=int(round(max(bp, 0))), date=date_text if bp > 0 else 'present',
                kind=KIND_OF_SUFFIX.get(suffix, 5), cov=round(num(cov), 3) if cov not in ('..', '') else None,
                snps=int(num(x[A_HITS_1240K])), sex=x[A_SEX] if x[A_SEX] in ('M', 'F') else '',
                y=y, mt=mt, pub=x[A_PUB], doi=x[A_DOI] if x[A_DOI].startswith('http') else '',
                qc=qc, diploid=1 if suffix in ('DG', 'HO') else 0, hits=num(x[A_HITS_COMPAT_HO]))

# ============================================================ dataset 1: people
header, rows = read_anno(RAW + '2M.anno')
ind_ids = read_ind(RAW + '2M.ind')
ind_index_of = {g: i for i, g in enumerate(ind_ids)}
best = {}
for x in rows:
    if 'CRITICAL' in x[A_ASSESS].upper(): continue
    if x[A_GROUP] in ('hg19ref', 'Ancestor', 'Gorilla') or x[A_GROUP].startswith('Ignore'): continue
    key = x[A_INDIV]
    if key not in best or num(x[A_HITS_COMPAT_HO]) > num(best[key][A_HITS_COMPAT_HO]): best[key] = x
people = [person_record(x) for x in best.values()]
people.sort(key=lambda p: (p['group'], p['id']))
for p in people: p['geno_row'] = ind_index_of[p['id']]
print('dataset 1 people', len(people))

# ============================================================ reference populations
ref_members = {}
for key, name, patterns, note in REFS:
    members = [i for i, p in enumerate(people)
               if any(re.fullmatch(pat, p['group']) for pat in patterns) and (p['hits'] >= 10000 or p['kind'] == 5)]
    members.sort(key=lambda i: -people[i]['hits'])
    ref_members[key] = members[:100]
    if not members: print('!! EMPTY REF', key)
ref_group_labels = set(people[i]['group'] for m in ref_members.values() for i in m)

# ============================================================ who gets a genome shipped
by_group = collections.defaultdict(list)
for i, p in enumerate(people): by_group[p['group']].append(i)
light = []
for g, members in by_group.items():
    if g in ref_group_labels:
        good = sorted([i for i in members if people[i]['hits'] >= 30000 or people[i]['kind'] == 5], key=lambda i: -people[i]['hits'])
        light += good[:8]
    else:
        good = sorted([i for i in members if people[i]['hits'] >= 100000], key=lambda i: -people[i]['hits'])
        n = len(good)
        cap = n if n <= 1 else (2 if n < 7 else 3)
        light += good[:cap]
light = sorted(set(light))
print('light genomes, dataset 1:', len(light), 'groups', len(set(people[i]['group'] for i in light)))

# ============================================================ SNP panels
snp2m = read_snp(RAW + '2M.snp')
where2m = {(c, p): i for i, (c, p) in enumerate(zip(snp2m['chrom'].tolist(), snp2m['pos'].tolist()))}
compat_index = np.load(BUILD + 'snp_index_compat.npy')
G_probe = np.load(BUILD + 'G_compat.npy', mmap_mode='r')
probe = pickle.load(open(BUILD + 'stage_a.pkl', 'rb'))['chosen']
probe_ancient = np.array([x[A_SUFFIX] != 'DG' for x in probe])
cover = np.zeros(len(compat_index))
for k in np.flatnonzero(probe_ancient)[::3]: cover += (G_probe[k] != 3)
ok = np.flatnonzero(cover >= np.quantile(cover, 0.20))
deep_in_compat = ok[(np.arange(DEEP_SNPS) * (len(ok) / DEEP_SNPS)).astype(int)]
deep = compat_index[deep_in_compat]                 # indices into the 2M panel
light_snps = deep[::LIGHT_STEP]
chrom, gpos = snp2m['chrom'][deep], snp2m['gpos'][deep]
block = np.zeros(DEEP_SNPS, np.int32); base = 0
for c in range(1, 23):
    m = chrom == c
    local = (gpos[m] * 100 / BLOCK_CM).astype(int); block[m] = base + local; base += local.max() + 1
_, block = np.unique(block, return_inverse=True)
assert np.all(np.diff(block) >= 0)
print('deep snps', DEEP_SNPS, 'light snps', len(light_snps), 'blocks', block.max() + 1)

m2, rec2 = open_tgeno(RAW + '2M.geno', len(ind_ids), len(snp2m['name']))

# ============================================================ reference population allele counts
refs_index = []
os.makedirs(SITE + 'ref', exist_ok=True)
ref_counts = {}
for key, name, patterns, note in REFS:
    members = ref_members[key]
    count = np.zeros(DEEP_SNPS, np.int32); total = np.zeros(DEEP_SNPS, np.int32)
    for i in members:
        g = extract(m2, rec2, people[i]['geno_row'], deep).astype(np.int32); seen = g != 3
        if people[i]['diploid']: count += np.where(seen, g, 0); total += 2 * seen
        else:                    count += np.where(seen, g // 2, 0); total += seen
    assert total.max() <= 255
    ref_counts[key] = (count.astype(float), total.astype(float))
    write_json('ref/' + key + '.json', dict(count=b64(count.astype(np.uint8)), total=b64(total.astype(np.uint8))))
    lat = [people[i]['lat'] for i in members if people[i]['lat'] is not None]
    lon = [people[i]['lon'] for i in members if people[i]['lon'] is not None]
    refs_index.append(dict(key=key, name=name, note=note, people=len(members),
                           bp=int(np.median([people[i]['bp'] for i in members])),
                           lat=round(float(np.mean(lat)), 2) if lat else None, lon=round(float(np.mean(lon)), 2) if lon else None,
                           groups=sorted(set(people[i]['group'] for i in members)),
                           covered=round(float((total > 0).mean()), 3)))
    print('ref', key, len(members), 'people; SNPs with data', round(float((total > 0).mean()), 3))
pickle.dump(dict(ref_counts=ref_counts, block=block), open(BUILD + 'refs.pkl', 'wb'))

# ============================================================ light genomes -> packs
def pack_genotypes(g):
    g = np.concatenate([g, np.full((-len(g)) % 4, 3, np.uint8)]).reshape(-1, 4)
    return (g[:, 0] | (g[:, 1] << 2) | (g[:, 2] << 4) | (g[:, 3] << 6)).astype(np.uint8)

for p in people: p['pack'] = -1
pack_files = []
def write_packs(prefix, row_list, geno_of_row):
    for start in range(0, len(row_list), PACK_SIZE):
        chunk = row_list[start:start + PACK_SIZE]
        name = '%s%03d.json' % (prefix, len(pack_files))
        write_rows('geno/' + name, '[\n', [[r, b64(pack_genotypes(geno_of_row(r)))] for r in chunk])
        pack_files.append(name)
        yield len(pack_files) - 1, chunk
os.makedirs(SITE + 'geno', exist_ok=True)
for f in os.listdir(SITE + 'geno'): os.remove(SITE + 'geno/' + f)
for pack, chunk in write_packs('a', light, lambda r: extract(m2, rec2, people[r]['geno_row'], light_snps)):
    for r in chunk: people[r]['pack'] = pack
packs_dataset1 = len(pack_files)

# ============================================================ traits, everyone in dataset 1
trait_index = np.array([where2m[(t[2], t[3])] for t in TRAITS])
trait_effect_is_ref = np.array([snp2m['ref'][i] == t[4] for i, t in zip(trait_index, TRAITS)])
order = np.argsort(trait_index); undo = np.argsort(order)
CODE = np.frombuffer(b'012-', dtype='S1')
def trait_string(geno_row_fn):
    g = geno_row_fn()                                  # copies of ref allele, 3 missing
    eff = np.where(g == 3, 3, np.where(trait_effect_is_ref, g, 2 - g))
    return b''.join(CODE[eff]).decode()
for p in people:
    r = p['geno_row']
    p['traits'] = trait_string(lambda: extract(m2, rec2, r, trait_index[order])[undo])

# ============================================================ height polygenic score
pgs_rows = [l.rstrip('\n').split('\t') for l in gzip.open(RAW + 'PGS005281.txt.gz', 'rt') if not l.startswith('#')][1:]
pgs_index, pgs_beta, pgs_effect_is_ref = [], [], []
AMBIG = {('A', 'T'), ('T', 'A'), ('C', 'G'), ('G', 'C')}
for r in pgs_rows:
    try: key = (int(r[8]), int(r[9]))
    except ValueError: continue
    i = where2m.get(key)
    if i is None: continue
    ref, alt, eff = snp2m['ref'][i], snp2m['alt'][i], r[3]
    if (ref, alt) in AMBIG or eff not in (ref, alt): continue
    pgs_index.append(i); pgs_beta.append(float(r[4])); pgs_effect_is_ref.append(eff == ref)
o = np.argsort(pgs_index)
pgs_index = np.array(pgs_index)[o]; pgs_beta = np.array(pgs_beta)[o]; pgs_effect_is_ref = np.array(pgs_effect_is_ref)[o]
print('height score SNPs on panel:', len(pgs_index), 'of', len(pgs_rows))
D = np.full((len(people), len(pgs_index)), np.nan, np.float32)      # effect-allele fraction
for k, p in enumerate(people):
    g = extract(m2, rec2, p['geno_row'], pgs_index).astype(np.float32)
    frac = np.where(pgs_effect_is_ref, g, 2 - g) / 2
    D[k] = np.where(g == 3, np.nan, frac)
mean_frac = np.nanmean(D, axis=0)
covered = (~np.isnan(D)).sum(1)
raw = np.nansum((D - mean_frac) * pgs_beta, axis=1) / np.maximum(covered, 1)
EUROPE_TODAY = {'CEU', 'GBR', 'FIN', 'TSI', 'IBS', 'French', 'English', 'Spanish', 'Sardinian', 'Basque', 'Orcadian', 'Italian_North', 'Russian'}
eur = np.array([p['group'] in EUROPE_TODAY and p['kind'] == 0 for p in people])
mu, sd = raw[eur].mean(), raw[eur].std()
print('europeans today in height reference:', eur.sum())
for k, p in enumerate(people):
    p['height'] = round(float((raw[k] - mu) / sd), 2) if covered[k] >= 0.25 * len(pgs_index) else None
pickle.dump(dict(raw=raw, covered=covered), open(BUILD + 'pgs.pkl', 'wb'))

# ============================================================ dataset 2: present-day people on the Human Origins array
ho_header, ho_rows = read_anno(RAW + 'HO.anno')
ho_ids = read_ind(RAW + 'HO.ind'); ho_index_of = {g: i for i, g in enumerate(ho_ids)}
snpho = read_snp(RAW + 'HO.snp')
whereho = {(c, p): i for i, (c, p) in enumerate(zip(snpho['chrom'].tolist(), snpho['pos'].tolist()))}
mh, rech = open_tgeno(RAW + 'HO.geno', len(ho_ids), len(snpho['name']))
light_in_ho = np.array([whereho[(c, p)] for c, p in zip(snp2m['chrom'][light_snps].tolist(), snp2m['pos'][light_snps].tolist())])
assert np.all(np.diff(light_in_ho) > 0)
people2 = [person_record(x) for x in ho_rows
           if x[A_SUFFIX] == 'HO' and not x[A_GROUP].startswith('Ignore') and 'CRITICAL' not in x[A_ASSESS].upper()]
people2.sort(key=lambda p: (p['group'], p['id']))
trait_in_ho = [whereho.get((t[2], t[3])) for t in TRAITS]
for p in people2:
    p['geno_row'] = ho_index_of[p['id']]; p['pack'] = -1; p['height'] = None
    s = ''
    for t, j, eff_is_ref in zip(TRAITS, trait_in_ho, trait_effect_is_ref):
        if j is None: s += '-'; continue
        g = int(extract(mh, rech, p['geno_row'], np.array([j]))[0])
        s += '-' if g == 3 else str(g if eff_is_ref else 2 - g)
    p['traits'] = s
by_group2 = collections.defaultdict(list)
for i, p in enumerate(people2): by_group2[p['group']].append(i)
light2 = sorted(i for members in by_group2.values() for i in members[:(2 if len(members) >= 10 else 1)])
first_pack2 = len(pack_files)
for pack, chunk in write_packs('b', light2, lambda r: extract(mh, rech, people2[r]['geno_row'], light_in_ho)):
    for r in chunk: people2[r]['pack'] = pack
print('dataset 2 people', len(people2), 'light genomes', len(light2), 'traits on array', sum(j is not None for j in trait_in_ho))

# ============================================================ write tables
COLUMNS = ['id', 'group', 'locality', 'country', 'lat', 'lon', 'bp', 'date', 'kind', 'cov', 'snps', 'sex', 'y', 'mt', 'pub', 'qc', 'diploid', 'pack', 'height', 'traits']
pubs = {}
for p in people + people2:
    if p['doi']: pubs[p['pub']] = p['doi']
def table(name, plist):
    head = '{"columns":' + json.dumps(COLUMNS) + ',\n"rows":[\n'
    write_rows(name, head, [[p[c] for c in COLUMNS] for p in plist])
table('samples_1.json', people)
table('samples_2.json', people2)
write_json('pubs.json', pubs)

block_sizes = np.bincount(block).tolist()
write_json('panel.json', dict(
    deep_snps=DEEP_SNPS, light_step=LIGHT_STEP, light_snps=len(light_snps), block_sizes=block_sizes, block_cm=BLOCK_CM,
    packs=pack_files, packs_dataset1=packs_dataset1,
    refs=refs_index,
    traits=[dict(key=t[0], rsid=t[1], chrom=t[2], pos=t[3], effect=t[4], gene=t[5], category=t[6], name=t[7],
                 allele_name=t[8], text=t[9], on_array=trait_in_ho[k] is not None,
                 other=(snp2m['alt'][trait_index[k]] if trait_effect_is_ref[k] else snp2m['ref'][trait_index[k]]),
                 damage_prone=((snp2m['alt'][trait_index[k]] if trait_effect_is_ref[k] else snp2m['ref'][trait_index[k]]) + t[4]) in ('CT', 'GA')) for k, t in enumerate(TRAITS)],
    trait_categories=[dict(key=k, name=n) for k, n in TRAIT_CATEGORIES],
    height=dict(snps=len(pgs_index), source='PGS Catalog PGS005281 (12,111 height variants from Yengo et al. 2022)'),
    release=RELEASE, release_tag=RELEASE_TAG, source_version=SOURCE_VERSION))

# ============================================================ how to fetch one person's whole record from Dataverse
#
# A release .geno file is a 48-byte header and then one fixed-size record per person, so a browser
# can ask Dataverse for the bytes of a single person. harvard.json says which bytes those are, and
# where the page's deep-panel SNPs sit inside a record. update.py adds the Dataverse file ids.
def varint_deltas(index):
    assert np.all(np.diff(index) > 0)
    out = bytearray(); last = 0
    for value in index.tolist():
        gap = value - last; last = value
        while gap >= 128: out.append((gap & 127) | 128); gap >>= 7
        out.append(gap)
    return base64.b64encode(bytes(out)).decode()
deep_in_ho = np.array([whereho[(c, p)] for c, p in zip(snp2m['chrom'][deep].tolist(), snp2m['pos'][deep].tolist())])
write_json('harvard.json', dict(
    host='https://dataverse.harvard.edu', dataset='doi:10.7910/DVN/FFIDCW', release_tag=RELEASE_TAG, header_bytes=48,
    files=[dict(raw='2M.geno', record_bytes=int(rec2), snps=len(snp2m['name']), rows=[p['geno_row'] for p in people], deep_index=varint_deltas(deep)),
           dict(raw='HO.geno', record_bytes=int(rech), snps=len(snpho['name']), rows=[p['geno_row'] for p in people2], deep_index=varint_deltas(deep_in_ho))]))

pickle.dump(dict(people=people, people2=people2, light=light, light2=light2, light_snps=light_snps, deep=deep), open(BUILD + 'stage_b.pkl', 'wb'))
os.system('du -sh ' + SITE + ' ' + SITE + 'geno ' + SITE + 'ref; ls ' + SITE + 'geno | wc -l; ls -la ' + SITE)
