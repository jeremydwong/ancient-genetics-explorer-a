# Shared loaders for the AADR files. Plain functions, plain arrays.
import csv, numpy as np

RAW = '/home/user/adna/raw/'
BUILD = '/home/user/adna/build/'

# column numbers in the .anno file
A_ID, A_INDIV, A_PUB, A_DOI = 0, 2, 6, 7
A_BP, A_BP_SD, A_FULLDATE = 10, 11, 12
A_GROUP, A_LOCALITY, A_COUNTRY, A_LAT, A_LON = 14, 15, 16, 17, 18
A_SUFFIX, A_DATATYPE, A_COVERAGE = 20, 21, 23
A_HITS_2M, A_HITS_1240K, A_HITS_COMPAT_HO = 25, 26, 29
A_SEX, A_Y, A_MT, A_ASSESS = 30, 35, 38, 47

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
