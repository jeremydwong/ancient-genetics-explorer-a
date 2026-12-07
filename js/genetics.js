// genetics.js
//
// The statistics. Everything here is a plain function over plain arrays.
// Nothing in this file touches the page.
//
// One idea runs through all of it: a population is described, at each SNP, by two numbers,
//     count[s] = how many of the chromosomes we looked at carry the reference allele
//     total[s] = how many chromosomes we looked at (0 means "no data at this SNP")
// A diploid person contributes two chromosomes. A pseudo-haploid person (most ancient DNA)
// contributes one, because only one randomly chosen DNA read was recorded per SNP.
// From count/total we get an allele frequency p = count/total, and every statistic below
// is an average, over many SNPs, of a simple product of frequency differences.

// ---------------------------------------------------------------- decoding

function bytes_from_base64(text) {
  var binary = atob(text);
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// A genome on the light panel is stored 2 bits per SNP, 4 SNPs per byte, low bits first.
// The 2-bit value is the number of reference alleles (0, 1, 2); 3 means missing.
function genome_at(packed, snp) {
  return (packed[snp >> 2] >> ((snp & 3) * 2)) & 3;
}

// A whole record from the release file is also 2 bits per SNP, but HIGH bits first, and it covers
// every SNP of the release, not only this page's. These two functions bridge the formats.
function record_genotype(record, snp) {
  return (record[snp >> 2] >> (6 - 2 * (snp & 3))) & 3;
}

// Pick every step-th SNP of index out of a record and pack it the way the page's genome files are.
function record_to_packed(record, index, step) {
  var n = Math.floor((index.length + step - 1) / step);
  var packed = new Uint8Array((n + 3) >> 2).fill(255);           // 255 = four missing genotypes
  for (var k = 0; k < n; k++) {
    var shift = (k & 3) * 2;
    packed[k >> 2] = (packed[k >> 2] & ~(3 << shift)) | (record_genotype(record, index[k * step]) << shift);
  }
  return packed;
}

// A rising list of whole numbers stored as the gaps between them, each gap as a varint.
function varint_deltas_decode(bytes) {
  var out = [], value = 0, gap = 0, shift = 0;
  for (var i = 0; i < bytes.length; i++) {
    gap |= (bytes[i] & 127) << shift;
    if (bytes[i] & 128) { shift += 7; continue; }
    value += gap; out.push(value); gap = 0; shift = 0;
  }
  return Uint32Array.from(out);
}

function counts_make(snp_count) {
  return { count: new Float32Array(snp_count), total: new Float32Array(snp_count) };
}

// Add one person's alleles to a population's counts.
function counts_add_genome(counts, packed, is_diploid) {
  var count = counts.count, total = counts.total, n = count.length;
  for (var s = 0; s < n; s++) {
    var g = (packed[s >> 2] >> ((s & 3) * 2)) & 3;
    if (g === 3) continue;
    if (is_diploid) { count[s] += g;      total[s] += 2; }
    else            { count[s] += g >> 1; total[s] += 1; }
  }
}

// Reference populations arrive as byte arrays on the deep panel. The light panel is
// every step-th SNP of the deep panel, so thinning is just striding.
function counts_from_bytes(count_bytes, total_bytes, step) {
  var n = Math.floor((count_bytes.length + step - 1) / step);
  var counts = counts_make(n);
  for (var s = 0; s < n; s++) {
    counts.count[s] = count_bytes[s * step];
    counts.total[s] = total_bytes[s * step];
  }
  return counts;
}

// ---------------------------------------------------------------- block jackknife
//
// Neighbouring SNPs are inherited together, so they are not independent measurements.
// To get an honest error bar we cut the genome into blocks (5 centimorgans each), then
// recompute the statistic many times, each time leaving one block out. How much the
// answer wobbles tells us the standard error. (Weighted version: Busing et al. 1999.)
//
// Every statistic here is a ratio  sum(numerator) / sum(denominator)  over SNPs, so the
// caller hands us per-block sums and we do the leave-one-out arithmetic.

function jackknife(block_num, block_den) {
  var blocks = block_num.length;
  var sum_num = 0, sum_den = 0, used = 0, b;
  for (b = 0; b < blocks; b++) { sum_num += block_num[b]; sum_den += block_den[b]; if (block_den[b] > 0) used++; }
  if (used < 2 || sum_den === 0) return { value: NaN, se: NaN, z: NaN };

  var value = sum_num / sum_den;
  var jack = 0;
  for (b = 0; b < blocks; b++) {
    if (block_den[b] <= 0) continue;
    var leave_out = (sum_num - block_num[b]) / (sum_den - block_den[b]);
    jack += (value - leave_out) + (block_den[b] / sum_den) * leave_out;
  }
  var variance = 0;
  for (b = 0; b < blocks; b++) {
    if (block_den[b] <= 0) continue;
    var leave = (sum_num - block_num[b]) / (sum_den - block_den[b]);
    var h = sum_den / block_den[b];
    var pseudo = h * value - (h - 1) * leave;
    variance += (pseudo - jack) * (pseudo - jack) / (h - 1);
  }
  var se = Math.sqrt(variance / used);
  return { value: value, se: se, z: value / se };
}

// ---------------------------------------------------------------- f4
//
// f4(A, B; C, D) = average over SNPs of (a - b) * (c - d)
//
// If the true family tree pairs A with B and C with D, then whatever random drift
// separated A from B happened on a different branch from whatever separated C from D,
// so the two differences are unrelated and the average is zero.
// A value reliably different from zero means that tree is wrong: genes flowed across it.
//   positive: A goes with C, and B goes with D
//   negative: A goes with D, and B goes with C

function stat_f4(a, b, c, d, block_of_snp, block_count) {
  var num = new Float64Array(block_count), den = new Float64Array(block_count);
  var n = a.count.length, snps = 0;
  for (var s = 0; s < n; s++) {
    if (a.total[s] === 0 || b.total[s] === 0 || c.total[s] === 0 || d.total[s] === 0) continue;
    var pa = a.count[s] / a.total[s], pb = b.count[s] / b.total[s];
    var pc = c.count[s] / c.total[s], pd = d.count[s] / d.total[s];
    var block = block_of_snp[s];
    num[block] += (pa - pb) * (pc - pd);
    den[block] += 1;
    snps++;
  }
  var result = jackknife(num, den);
  result.snps = snps;
  return result;
}

// ---------------------------------------------------------------- f3
//
// f3(C; A, B) = average over SNPs of (c - a) * (c - b)
//
// Used two ways.
// Admixture test: if C is a mixture of an A-like and a B-like population, its allele
//   frequencies sit between theirs, (c - a) and (c - b) have opposite signs, and f3 goes
//   negative. A clearly negative f3 is proof of mixture. (Positive proves nothing.)
// Outgroup f3: if C is a distant outgroup, f3 measures how much history A and B shared
//   after they both left C. Bigger = more closely related.
//
// The subtraction corrects for C being a small sample: with few chromosomes the
// frequency c is noisy, and the noise would otherwise inflate (c-a)*(c-b).

function stat_f3(c, a, b, block_of_snp, block_count) {
  var num = new Float64Array(block_count), den = new Float64Array(block_count);
  var n = a.count.length, snps = 0;
  for (var s = 0; s < n; s++) {
    if (a.total[s] === 0 || b.total[s] === 0 || c.total[s] < 2) continue;
    var pa = a.count[s] / a.total[s], pb = b.count[s] / b.total[s], pc = c.count[s] / c.total[s];
    var block = block_of_snp[s];
    num[block] += (pc - pa) * (pc - pb) - pc * (1 - pc) / (c.total[s] - 1);
    den[block] += 1;
    snps++;
  }
  var result = jackknife(num, den);
  result.snps = snps;
  return result;
}

// ---------------------------------------------------------------- FST
//
// FST answers: of all the genetic variation in two populations put together, what
// fraction is *between* them rather than within them? 0 = one freely mixing population.
// Present-day French vs Han Chinese is about 0.11.
// Hudson's estimator, as recommended by Bhatia et al. 2013: ratio of sums.

function stat_fst(a, b, block_of_snp, block_count) {
  var num = new Float64Array(block_count), den = new Float64Array(block_count);
  var n = a.count.length, snps = 0;
  for (var s = 0; s < n; s++) {
    if (a.total[s] < 2 || b.total[s] < 2) continue;
    var pa = a.count[s] / a.total[s], pb = b.count[s] / b.total[s];
    var block = block_of_snp[s];
    num[block] += (pa - pb) * (pa - pb) - pa * (1 - pa) / (a.total[s] - 1) - pb * (1 - pb) / (b.total[s] - 1);
    den[block] += pa * (1 - pb) + pb * (1 - pa);
    snps++;
  }
  var result = jackknife(num, den);
  result.snps = snps;
  return result;
}

// ---------------------------------------------------------------- two people
//
// Pick one allele at random from each person: how often do the two alleles differ?
// Works the same for diploid and pseudo-haploid genomes.

function pair_mismatch(packed_a, packed_b, snp_count) {
  var differ = 0, sites = 0;
  for (var s = 0; s < snp_count; s++) {
    var ga = (packed_a[s >> 2] >> ((s & 3) * 2)) & 3;
    var gb = (packed_b[s >> 2] >> ((s & 3) * 2)) & 3;
    if (ga === 3 || gb === 3) continue;
    var pa = ga * 0.5, pb = gb * 0.5;
    differ += pa * (1 - pb) + pb * (1 - pa);
    sites++;
  }
  return { rate: sites ? differ / sites : NaN, sites: sites };
}

// ---------------------------------------------------------------- sweeps: one number per person
//
// Both sweeps are the same kernel:  value(X) = average over SNPs of  e[s] * (p3[s] - x[s])
// where e is a fixed difference between two populations and x is person X's allele.
//
//   f4(P1, P2; P3, X)      -> e = p1 - p2
//   outgroup f3(O; F, X)   -> e = o - f, p3 = o, plus the small-sample correction for O
//
// sweep_prepare builds e, p3 and the correction once; sweep_person runs one genome.

function sweep_prepare_f4(p1, p2, p3) {
  var n = p1.count.length;
  var e = new Float32Array(n), base = new Float32Array(n), fix = new Float32Array(n);
  for (var s = 0; s < n; s++) {
    if (p1.total[s] === 0 || p2.total[s] === 0 || p3.total[s] === 0) { e[s] = NaN; continue; }
    e[s] = p1.count[s] / p1.total[s] - p2.count[s] / p2.total[s];
    base[s] = p3.count[s] / p3.total[s];
  }
  return { e: e, base: base, fix: fix };
}

function sweep_prepare_outgroup_f3(outgroup, focal) {
  var n = outgroup.count.length;
  var e = new Float32Array(n), base = new Float32Array(n), fix = new Float32Array(n);
  for (var s = 0; s < n; s++) {
    if (outgroup.total[s] === 0 || focal.total[s] === 0) { e[s] = NaN; continue; }
    var o = outgroup.count[s] / outgroup.total[s];
    e[s] = o - focal.count[s] / focal.total[s];
    base[s] = o;
    // a single reference chromosome (the chimpanzee) has no sampling noise to correct for
    fix[s] = outgroup.total[s] > 1 ? o * (1 - o) / (outgroup.total[s] - 1) : 0;
  }
  return { e: e, base: base, fix: fix };
}

function sweep_person(prepared, packed, block_of_snp, block_count, scratch_num, scratch_den) {
  var e = prepared.e, base = prepared.base, fix = prepared.fix, n = e.length;
  scratch_num.fill(0); scratch_den.fill(0);
  for (var s = 0; s < n; s++) {
    var g = (packed[s >> 2] >> ((s & 3) * 2)) & 3;
    if (g === 3) continue;
    var es = e[s];
    if (es !== es) continue;                       // NaN: a fixed population has no data here
    var block = block_of_snp[s];
    scratch_num[block] += es * (base[s] - g * 0.5) - fix[s];
    scratch_den[block] += 1;
  }
  return jackknife(scratch_num, scratch_den);
}

if (typeof module !== 'undefined') module.exports = {
  bytes_from_base64, genome_at, record_genotype, record_to_packed, varint_deltas_decode, counts_make, counts_add_genome, counts_from_bytes, jackknife,
  stat_f4, stat_f3, stat_fst, pair_mismatch, sweep_prepare_f4, sweep_prepare_outgroup_f3, sweep_person };
