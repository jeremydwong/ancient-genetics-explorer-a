# Reference implementation of the statistics the browser computes. Same formulas, numpy.
import numpy as np

def group_counts(G, rows, diploid):
    # returns (ref_allele_count, chromosome_count) per SNP for a set of individuals.
    # pseudo-haploid people contribute one chromosome, diploid people two.
    count = np.zeros(G.shape[1]); total = np.zeros(G.shape[1])
    for r in rows:
        g = G[r]; seen = g != 3
        if diploid[r]: count += np.where(seen, g, 0); total += 2 * seen
        else:          count += np.where(seen, g / 2, 0); total += seen
    return count, total

def jackknife(num, den, block):
    # weighted block jackknife of sum(num)/sum(den); returns estimate, standard error
    nb = block.max() + 1
    N = np.bincount(block, num, nb); D = np.bincount(block, den, nb)
    keep = D > 0; N = N[keep]; D = D[keep]
    total_n, total_d = N.sum(), D.sum()
    est = total_n / total_d
    leave = (total_n - N) / (total_d - D)
    h = total_d / D
    pseudo = h * est - (h - 1) * leave
    jack = (est - leave).sum() + (D / total_d * leave).sum()
    var = np.mean((pseudo - jack) ** 2 / (h - 1))
    return est, np.sqrt(var)

def f4(a, b, c, d, block):
    ok = (a[1] > 0) & (b[1] > 0) & (c[1] > 0) & (d[1] > 0)
    pa, pb, pc, pd = [x[0][ok] / x[1][ok] for x in (a, b, c, d)]
    est, se = jackknife((pa - pb) * (pc - pd), np.ones(ok.sum()), block[ok])
    return est, se, est / se, int(ok.sum())

def f3(c, a, b, block):
    # f3(C; A, B): negative means C looks like a mixture of A-like and B-like people
    ok = (a[1] > 0) & (b[1] > 0) & (c[1] > 1)
    pa, pb, pc = [x[0][ok] / x[1][ok] for x in (a, b, c)]
    nc = c[1][ok]
    het = pc * (1 - pc) * nc / (nc - 1)
    est, se = jackknife((pc - pa) * (pc - pb) - het / nc, np.ones(ok.sum()), block[ok])
    return est, se, est / se, int(ok.sum())

def fst(a, b, block):
    # Hudson's estimator (Bhatia et al. 2013), ratio of sums
    ok = (a[1] > 1) & (b[1] > 1)
    pa, pb = a[0][ok] / a[1][ok], b[0][ok] / b[1][ok]
    na, nb = a[1][ok], b[1][ok]
    num = (pa - pb) ** 2 - pa * (1 - pa) / (na - 1) - pb * (1 - pb) / (nb - 1)
    den = pa * (1 - pb) + pb * (1 - pa)
    est, se = jackknife(num, den, block[ok])
    return est, se, est / se, int(ok.sum())
