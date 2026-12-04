# Shared loaders for the AADR files. Plain functions, plain arrays.
import csv, os, numpy as np

# Where things live. Override with environment variables; update.py sets them for a rebuild.
#   ADNA_WORK   scratch folder: raw/ holds the downloaded release (about 17 GB), build/ the intermediate arrays
#   ADNA_SITE   where the finished data files are written (the site's data/ folder)
HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('ADNA_WORK', os.path.join(HERE, 'work'))
RAW = os.path.join(WORK, 'raw', '')
BUILD = os.path.join(WORK, 'build', '')
SITE = os.path.join(os.environ.get('ADNA_SITE', os.path.join(HERE, '..', 'data')), '')

# What the page calls the release it was built from, and how update.py recognises it later.
RELEASE = os.environ.get('ADNA_RELEASE', 'AADR v66.p1 (June 2026)')
RELEASE_TAG = os.environ.get('ADNA_RELEASE_TAG', 'v66.p1')
SOURCE_VERSION = os.environ.get('ADNA_SOURCE_VERSION', '14.0')     # the Dataverse version of the dataset

# column numbers in the .anno file
A_ID, A_INDIV, A_PUB, A_DOI = 0, 2, 6, 7
A_BP, A_BP_SD, A_FULLDATE = 10, 11, 12
A_GROUP, A_LOCALITY, A_COUNTRY, A_LAT, A_LON = 14, 15, 16, 17, 18
A_SUFFIX, A_DATATYPE, A_COVERAGE = 20, 21, 23
A_HITS_2M, A_HITS_1240K, A_HITS_COMPAT_HO = 25, 26, 29
A_SEX, A_Y, A_MT, A_ASSESS = 30, 35, 38, 47
A_Y_TERMINAL = 34

# The annotation file has no stable column names, only long descriptions, and its columns have
# moved between releases. Each column we read must still contain these words in its heading.
EXPECTED_COLUMNS = [
    (A_ID, 'Genetic ID'), (A_INDIV, 'Individual ID'), (A_PUB, 'Publication'), (A_DOI, 'doi'),
    (A_BP, 'Date mean in BP'), (A_FULLDATE, 'Full Date'), (A_GROUP, 'Group ID'), (A_LOCALITY, 'Locality'),
    (A_COUNTRY, 'Political Entity'), (A_LAT, 'Latitude'), (A_LON, 'Longitude'), (A_SUFFIX, 'Suffices'),
    (A_COVERAGE, 'coverage'), (A_HITS_1240K, '1240k'), (A_HITS_COMPAT_HO, 'Compatibili'),
    (A_SEX, 'Molecular Sex'), (A_Y_TERMINAL, 'Y haplogroup'), (A_MT, 'mtDNA haplogroup'), (A_ASSESS, 'ASSESSMENT'),
]

def columns_moved(path):
    # returns a list of complaints; empty means the column numbers above still fit this file
    header = open(path, encoding='utf-8', errors='replace').readline().rstrip('\n').split('\t')
    wrong = []
    for column, words in EXPECTED_COLUMNS:
        found = header[column] if column < len(header) else '(no such column)'
        if words.lower() not in found.lower():
            now_at = [i for i, h in enumerate(header) if words.lower() in h.lower()]
            wrong.append('column %d should be "%s" but is "%s"%s' % (column, words, found[:50],
                         '; it looks like it moved to column %s' % now_at if now_at else ''))
    return wrong

def read_anno(path):
    f = open(path, encoding='utf-8', errors='replace')
    r = csv.reader(f, delimiter='\t', quoting=csv.QUOTE_NONE)
    header = next(r)
    rows = [x for x in r if len(x) >= 48]
    return header, rows

def read_ind(path):
    ids = []
    for line in open(path):
        p = line.split()
        if p: ids.append(p[0])
    return ids

def read_snp(path):
    names, chrom, gpos, pos, ref, alt = [], [], [], [], [], []
    for line in open(path):
        p = line.split()
        names.append(p[0]); chrom.append(int(p[1])); gpos.append(float(p[2]))
        pos.append(int(p[3])); ref.append(p[4]); alt.append(p[5])
    return dict(name=names, chrom=np.array(chrom, np.int16), gpos=np.array(gpos),
                pos=np.array(pos, np.int64), ref=ref, alt=alt)

def open_tgeno(path, ind_count, snp_count):
    # "transpose packed" eigenstrat: 48 byte header, then one record per individual,
    # 2 bits per SNP, first SNP in the high bits of each byte.
    record = max(48, (snp_count + 3) // 4)
    m = np.memmap(path, dtype=np.uint8, mode='r')
    assert m[:5].tobytes() == b'TGENO', m[:8].tobytes()
    assert len(m) == 48 + record * ind_count, (len(m), record, ind_count)
    return m, record

def extract(m, record, ind_index, snp_index):
    # genotype = number of copies of the reference allele (0,1,2); 3 = missing
    start = 48 + record * ind_index
    rec = np.asarray(m[start:start + record])
    byte = rec[snp_index >> 2]
    shift = (6 - 2 * (snp_index & 3)).astype(np.uint8)
    return (byte >> shift) & 3

def num(s, default=0.0):
    try: return float(s)
    except ValueError: return default
