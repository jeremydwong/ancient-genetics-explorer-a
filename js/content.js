// content.js
//
// Everything the page says, as data. Change the words here, not in the code.
// In any text, {key} or {key|words shown} links to a glossary entry,
// and [key] or [key,key] puts raised numbers that lead to entries of SOURCES (bottom of this file).

// ---------------------------------------------------------------- kinds of data

var KINDS = [
  { name: 'Complete genome',       color: '#338ced', term: 'diploid', suffix: '.DG',
    about: 'Sequenced deeply enough to read both copies of every chromosome. Mostly living people, plus a few exceptional ancient individuals.',
    note: [
      'The whole genome, sequenced so deeply (typically 20 to 40 times over) that every position was read many times. With that many reads the two copies a person carries, one from each parent, can be told apart, so at each SNP we know the full genotype: AA, AG or GG.',
      'Nearly all of these are living people from large public projects such as the 1000 Genomes Project and the Simons Genome Diversity Project.[kg2015,mallick2016] A handful are ancient: bones so well preserved that a complete genome could be afforded, among them the Altai Neanderthal, the Denisovan, and the 45,000-year-old man from Ust\'-Ishim in Siberia.[prufer2014,meyer2012,fu2014]',
      'On this page a complete genome counts as two chromosomes in every statistic, and trait variants are reported as 0, 1 or 2 copies. It is the gold standard, and for ancient bone it is rare, because most of the DNA in an old bone belongs to microbes and reading past them thirty times over is expensive.',
    ] },
  { name: 'Shotgun, light',        color: '#e76624', term: 'shotgun', suffix: '.SG',
    about: 'All the DNA in the bone was sequenced at random, but only thinly: each position was read once or not at all.',
    note: [
      'The laboratory sequenced whatever DNA fragments came out of the bone, at random, with no attempt to pick out particular positions. "Shotgun" is the name for that scattershot approach. "Light" means it was not done many times over: typically somewhere between a tenth of the genome and three times the genome, so most positions were read once or not at all.',
      'One read cannot show both of a person\'s copies. So at each SNP the analysts keep a single read, chosen at random, and record the one allele it shows. The result is called pseudo-haploid: it looks like one chromosome\'s worth of data from a person who had two.',
      'Its strength is that it is unbiased. Nothing decided in advance which positions would be seen, so it treats every allele alike and can be reused for any future question. Its weakness is cost: when only one fragment in a hundred is human, ninety-nine reads in a hundred are thrown away. On this page a shotgun genome counts as one chromosome, and a trait variant is reported as seen or not seen in a single read.',
    ] },
  { name: '1240K capture',         color: '#00a888', term: 'capture', suffix: '.AG',
    about: 'Molecular bait fished out 1.24 million informative positions before sequencing. The workhorse method of the Reich lab.',
    note: [
      'Instead of sequencing everything, the laboratory first goes fishing. Short synthetic strands of DNA, the baits, are made to match the sequence around about 1.24 million chosen SNPs (hence "1240K"). Mixed into the extract, they stick to the matching human fragments, which are pulled out and sequenced. The microbial DNA is washed away.',
      'This made ancient DNA tens to hundreds of times cheaper per useful position, and it is the main reason the field went from a few dozen ancient genomes in 2014 to many thousands today. It was introduced in 2015 and became the workhorse of David Reich\'s laboratory.[mathieson2015,fu2015] Most ancient people on this globe were read this way.',
      'The price is that you see only the positions you fished for, and the baits catch one allele slightly better than the other at some SNPs.[rohland2022] Mixing capture data with shotgun data can therefore create small false signals, which is why this page computes its statistics on a "compatibility" set of SNPs that behave the same in both. Like light shotgun data, capture data is pseudo-haploid: one read, one chromosome.',
    ] },
  { name: 'Twist capture',         color: '#e24d8b', term: 'twist', suffix: '.TW',
    about: 'A newer, commercially made bait set for the same positions as 1240K plus extras. It catches both alleles more evenly.',
    note: [
      'Twist capture fishes for the same positions as 1240K capture but with a different set of baits, made by the company Twist Bioscience and tested against the original by the Reich laboratory in 2022.[rohland2022] It differs from 1240K in three ways.',
      'Evenness. The 1240K baits catch some positions far more readily than others, and at some SNPs they catch one allele a little better than the other. In the head-to-head test the Twist baits gave the highest and most even coverage and almost no preference for either allele, so their data sit closer to what shotgun sequencing would give.',
      'Content. The Twist set aims at the same 1.24 million positions and adds more, among them variants linked to traits and disease and positions for tracing the Y chromosome.',
      'Availability. The reagent is sold to any laboratory, which the original 1240K baits for years were not. Expect its share of the globe to grow in future releases.',
      'In the statistics on this page the two kinds of capture are treated alike: pseudo-haploid, one chromosome per person. They are kept apart as filters because data from different bait sets can differ slightly at the same SNP, so you can check that a result does not hinge on which was used.',
    ] },
  { name: 'Genotyping array',      color: '#9887ef', term: 'array', suffix: '.HO',
    about: 'Living people typed on the Human Origins chip: 600,000 chosen positions, both copies read.',
    note: [
      'A genotyping array is a glass chip that tests a fixed list of SNPs in fresh, plentiful DNA, such as a blood or saliva sample. No sequencing is involved. The Human Origins array tests about 600,000 positions, chosen in a carefully documented way so that population comparisons are not skewed by how the list was drawn up.[patterson2012]',
      'It was used to type thousands of living people from hundreds of populations around the world, many of them not covered by any sequencing project.[lazaridis2014] These people are dataset 2 on this page. Both copies are read, so each person counts as two chromosomes.',
      'The limit is the list: a variant that is not on the chip was simply never tested. That is why some trait variants show no reading for anyone in dataset 2.',
    ] },
  { name: 'Other',                 color: '#8d99a6', term: 'coverage', suffix: '',
    about: 'Exome capture, immune-gene capture and reference genomes.',
    note: [
      'A few dozen samples fit none of the kinds above: capture experiments aimed at the protein-coding part of the genome or at immune genes, and reference sequences such as the chimpanzee genome, which serves as the outside yardstick in many tests.',
    ] },
];

var COVERAGE_STEPS = [
  { label: 'any depth', min: 0 },
  { label: '0.1× or more', min: 0.1 },
  { label: '1× or more', min: 1 },
  { label: '5× or more', min: 5 },
  { label: '20× or more', min: 20 },
];

// ---------------------------------------------------------------- time and place shortcuts

var ERAS = [
  { name: 'All time',            lo: 0,     hi: 1e9 },
  { name: 'Today',               lo: 0,     hi: 0 },
  { name: 'Last 2,000 years',    lo: 1,     hi: 2000 },
  { name: 'Bronze and Iron Age', lo: 2000,  hi: 5000 },
  { name: 'First farmers',       lo: 5000,  hi: 10000 },
  { name: 'Ice Age foragers',    lo: 10000, hi: 50000 },
  { name: 'Archaic humans',      lo: 50000, hi: 1e9 },
];

var REGIONS = [
  { name: 'Britain',          lon: -2,  lat: 54,  km: 600 },
  { name: 'Central Europe',   lon: 14,  lat: 49,  km: 700 },
  { name: 'Iberia',           lon: -4,  lat: 40,  km: 650 },
  { name: 'Scandinavia',      lon: 15,  lat: 60,  km: 800 },
  { name: 'Steppe',           lon: 52,  lat: 50,  km: 1400 },
  { name: 'Anatolia & Levant', lon: 35, lat: 36,  km: 900 },
  { name: 'Iran & Central Asia', lon: 60, lat: 36, km: 1300 },
  { name: 'South Asia',       lon: 76,  lat: 26,  km: 1600 },
  { name: 'East Asia',        lon: 114, lat: 36,  km: 1800 },
  { name: 'Japan',            lon: 138, lat: 37,  km: 900 },
  { name: 'Pacific islands',  lon: 168, lat: -16, km: 1800 },
  { name: 'East Africa',      lon: 37,  lat: 0,   km: 1400 },
  { name: 'Americas',         lon: -85, lat: 10,  km: 7500 },
  { name: 'Whole world',      lon: 20,  lat: 30,  km: 21000 },
];

// ---------------------------------------------------------------- glossary

var GLOSSARY = {
  genome: { term: 'Genome', text: 'All of a person\'s DNA: about 3 billion letters (A, C, G, T), in two copies, one from each parent.' },
  genome_size: { term: 'How big is a genome?', text: 'One copy is about 3.1 billion letters; at two bits a letter that is about 775 megabytes, and a person has two copies. The raw output of a sequencing machine is far larger, tens of gigabytes, because every position is read many times in short overlapping pieces. But any two people are the same at about 999 letters in 1,000, so population studies keep only chosen positions where people differ. In the release this page is built from, a person is 2.1 million positions: about half a megabyte. The page itself carries 16,000 of them per person: 4 kilobytes.' },
  ancient_dna: { term: 'Ancient DNA', text: 'DNA recovered from old bones and teeth. It survives as short, chemically damaged fragments mixed with DNA from soil microbes, so recovering it takes clean rooms and special methods. The dense bone around the inner ear preserves it best.' },
  snp: { term: 'SNP', text: 'Pronounced "snip". A position in the genome where people differ by a single letter. Any two people are identical at about 999 positions in 1,000; SNPs are the rest. This page uses 96,000 of them for population comparisons and 16,000 for comparing individuals.' },
  allele: { term: 'Allele', text: 'One of the alternative versions of a SNP. If some people have a G where others have an A, then G and A are the two alleles.' },
  genotype: { term: 'Genotype', text: 'The pair of alleles a person carries at a SNP: one inherited from each parent. AA, AG and GG are the three possible genotypes for an A/G SNP.' },
  allele_frequency: { term: 'Allele frequency', text: 'The fraction of chromosomes in a population that carry a given allele. If 30 of 100 chromosomes carry A, its frequency is 30%. Every statistic on this page is built from differences in allele frequency between populations.' },
  coverage: { term: 'Coverage', text: 'How many times, on average, each position was read. At 30× coverage every position is read about thirty times and both copies can be called confidently. At 0.5× most positions were read once or never. Most ancient genomes are below 2×.' },
  shotgun: { term: 'Shotgun sequencing', text: 'Sequencing whatever DNA fragments are in the sample, at random. Simple and unbiased, but in most old bones more than 95% of the DNA is microbial, so reading the human genome deeply this way is expensive.' },
  capture: { term: 'Capture (1240K)', text: 'A shortcut. Synthetic DNA "baits" stick to human fragments covering about 1.24 million chosen SNPs and fish them out of the microbial soup before sequencing. It made ancient DNA affordable at scale: most samples on this globe were produced this way. Its known flaw is that at some SNPs the baits catch one allele a little better than the other.' },
  twist: { term: 'Twist capture', text: 'Capture with a newer set of baits, made by Twist Bioscience. It fishes for the same 1.24 million SNPs as 1240K plus extra ones, covers them more evenly, and shows almost no preference for one allele over the other. Sample names ending in .TW were read this way.' },
  array: { term: 'Genotyping array', text: 'A chip that reads a fixed list of SNPs from fresh DNA. Cheap and accurate, but it only works on living people. The Human Origins array reads about 600,000 SNPs.' },
  diploid: { term: 'Diploid genotype', text: 'Both copies of each chromosome were read, so we know whether the person is AA, AG or GG. This needs high coverage, roughly 20× or more.' },
  pseudo_haploid: { term: 'Pseudo-haploid', text: 'With low coverage we often see only one DNA fragment at a SNP, so we cannot tell AA from AG. The standard fix is to record one randomly chosen fragment per SNP and treat the person as contributing a single chromosome. It throws away information but avoids bias. Most ancient genomes here are pseudo-haploid.' },
  bp: { term: 'Years ago (BP)', text: 'Dates here are in years before the present. Archaeologists fix "the present" at 1950 CE, the year radiocarbon dating began. So 4,500 years ago is about 2550 BCE.' },
  radiocarbon: { term: 'Radiocarbon dating', text: 'Living things absorb radioactive carbon-14, which then decays at a known rate after death. Measuring what is left in a bone dates it, with an uncertainty of a few decades to a few centuries. Samples without a direct date are dated from their archaeological context.' },
  population: { term: 'Population (group)', text: 'A set of individuals analysed together, usually people buried at the same place in the same period, or living people who share an ethnic label. Group names such as "England_BellBeaker" come from the dataset and follow the pattern Country_Site_Period_Culture. A group is a convenience, not a claim that its members were a sealed unit.' },
  drift: { term: 'Genetic drift', text: 'Random change in allele frequencies from one generation to the next, simply because not everyone has the same number of children. Two populations that stop exchanging mates drift apart, and the amount of drift they share measures how long they were one population.' },
  admixture: { term: 'Admixture', text: 'Mixture between populations that had been separate. The mixed population\'s allele frequencies land between those of its sources, which is the footprint the f3 and f4 tests look for.' },
  outgroup: { term: 'Outgroup', text: 'A population that split off before all the others in a comparison, so it is equally unrelated to each of them. Chimpanzees are an outgroup to all humans. Mbuti foragers of central Africa are often used as an outgroup to everyone outside Africa.' },
  f4: { term: 'f4 statistic (4-population test)', text: 'Take four populations and ask whether they pair up as (A, B) and (C, D). At each SNP multiply the frequency difference A minus B by the difference C minus D, then average. If the pairing is right, the two differences arose on separate branches and are unrelated, so the average is zero. If not, some population shares extra history across the pairs. Positive: A goes with C and B with D. Negative: A goes with D and B with C.' },
  f3: { term: 'f3 statistic (3-population test)', text: 'f3(C; A, B) averages (C minus A) times (C minus B). If C is a mixture of A-like and B-like ancestors, its frequencies fall between theirs, the two differences have opposite signs, and the average goes negative. A clearly negative value proves mixture. A positive value proves nothing: heavy drift in C can hide a mixture.' },
  outgroup_f3: { term: 'Shared drift (outgroup f3)', text: 'f3(Outgroup; A, B) measures how much history A and B share after their ancestors parted from the outgroup. Larger means more closely related. It is the standard way to rank populations by similarity to a given genome.' },
  fst: { term: 'FST', text: 'Of all the genetic variation in two populations pooled together, the fraction that lies between them rather than within them. Zero means one freely mixing population. Among living humans the largest values, between continents, are around 0.1 to 0.2: most human variation is found inside every population.' },
  z_score: { term: 'Z-score', text: 'A statistic divided by its standard error: how many error bars it sits from zero. By convention in this field, an absolute Z above 3 is taken as a real signal, and below 3 as "cannot tell from zero".' },
  jackknife: { term: 'Block jackknife', text: 'Neighbouring SNPs are inherited together, so they are not independent measurements. To get an honest error bar the genome is cut into 712 blocks, and the statistic is recomputed 712 times, leaving one block out each time. The spread of those answers is the standard error.' },
  panel: { term: 'Deep and light panels', text: 'To fit in a browser, this page carries a subset of the full data. The 57 named reference populations have allele frequencies at 96,000 SNPs (the deep panel), computed from every member in the full dataset. About 5,500 individual genomes are stored at 16,000 SNPs (the light panel). Tests between reference populations use the deep panel and are more precise.' },
  haplogroup: { term: 'Haplogroup', text: 'A branch on the family tree of the Y chromosome (passed father to son) or of mitochondrial DNA (passed mother to child). It traces one single line of ancestors out of thousands, so it is a tiny, vivid slice of ancestry, not a summary of it.' },
  polygenic: { term: 'Polygenic score', text: 'Height, like most traits, is influenced by thousands of SNPs, each nudging it by a hair. A polygenic score adds up those nudges for one person. The weights come from studies of living people, mostly Europeans, and they predict poorly in populations and environments unlike the ones studied.' },
  monogenic: { term: 'Single-gene variant', text: 'A change at one position that has a large, well-understood effect, such as the sickle-cell variant. Most traits and most common diseases are not like this.' },
  selection: { term: 'Natural selection', text: 'When carriers of an allele leave more descendants, its frequency rises faster than drift alone would move it. Ancient DNA lets us watch this directly, as a frequency climbing through time.' },
  damage: { term: 'DNA damage', text: 'Over thousands of years the letter C chemically decays so that it reads as T (and, on the opposite strand, G reads as A). A single ancient person who seems to carry a C-to-T variant may be showing damage, not inheritance. Trust the pattern across many samples, not one dot.' },
  effect_allele: { term: 'The version shown', text: 'For each trait SNP this page tracks one allele: the one linked to the named effect. A pseudo-haploid person is recorded as carrying it or not. A diploid person has 0, 1 or 2 copies.' },
  ghost: { term: 'Ghost population', text: 'A population that no longer exists in unmixed form and whose existence was inferred from its genetic traces in other groups, sometimes before any of its bones were found.' },
};

// ---------------------------------------------------------------- experiments
//
// pops are keys of reference populations (see panel.json), in the order the test takes them.
//   f4: [A, B, C, D]      f3: [target, source1, source2]

var EXPERIMENTS = [
  { key: 'neanderthal', mode: 'f4', pops: ['chimp', 'neanderthal', 'yoruba', 'french'],
    title: 'Do Europeans carry Neanderthal DNA?',
    reading: 'If modern humans never mixed with Neanderthals, a Neanderthal should be equally distant from a Yoruba and a French person, and the result would be zero. It is clearly positive: Neanderthals share more alleles with the French. This is the test that revealed Neanderthal ancestry in everyone outside Africa in 2010.[green2010] Try swapping French for Han or Papuan.' },
  { key: 'denisovan', mode: 'f4', pops: ['chimp', 'denisovan', 'han', 'papuan'],
    title: 'Who carries Denisovan DNA?',
    reading: 'Positive: the Denisovan genome, from a cave in Siberia, shares more alleles with New Guineans than with Chinese. Papuan ancestors met and mixed with Denisovans somewhere on their way to New Guinea, thousands of kilometres from the cave.[reich2010]' },
  { key: 'europe_mixture', mode: 'f3', pops: ['french', 'anatolia_n', 'yamnaya'],
    title: 'Are the French a mixture of farmers and steppe herders?',
    reading: 'Strongly negative. French allele frequencies sit between those of Anatolian farmers and Yamnaya herders, which can only happen through mixture. Neither source population exists today in unmixed form.[lazaridis2014,haak2015]' },
  { key: 'britain', mode: 'f4', pops: ['mbuti', 'yamnaya', 'britain_n', 'britain_beaker'],
    title: 'Did the Stonehenge builders become the Bronze Age British?',
    reading: 'If Beaker-period Britons descended simply from Neolithic Britons, steppe herders would be equally related to both and the result would be zero. It is far from zero: the Beaker-period people carry a large dose of steppe ancestry that the Neolithic farmers lacked. Within a few centuries about 90% of Britain\'s ancestry had been replaced.[olalde2018]' },
  { key: 'britain_farmers', mode: 'f4', pops: ['mbuti', 'whg', 'anatolia_n', 'britain_n'],
    title: 'Did Europe\'s farmers absorb the foragers they met?',
    reading: 'Positive: Neolithic Britons share more with western hunter-gatherers than the first Anatolian farmers do. On their 2,000-year journey across Europe the farmers mixed with local foragers.[brace2019]' },
  { key: 'ghost_f3', mode: 'f3', pops: ['french', 'sardinian', 'karitiana'],
    title: 'The puzzle: are the French part Native American?',
    reading: 'Negative, so the French look like a mixture of Sardinian-like and Karitiana-like people. Nobody crossed the Atlantic. In 2012 this result led Reich\'s group to predict a vanished "ghost" population of northern Eurasia that contributed both to Europeans and to Native Americans.[patterson2012]' },
  { key: 'ghost_f4', mode: 'f4', pops: ['mbuti', 'ma1', 'han', 'karitiana'],
    title: 'The ghost found: who is the Mal\'ta boy related to?',
    reading: 'A year after the prediction, a 24,000-year-old boy from Mal\'ta in Siberia was sequenced. Positive: he is closer to Amazonian Karitiana than to Han Chinese, although he lived in Asia. He belongs to the predicted ghost population, the Ancient North Eurasians.[raghavan2014,lazaridis2014]' },
  { key: 'ghost_europe', mode: 'f4', pops: ['mbuti', 'ma1', 'whg', 'ehg'],
    title: 'How did Mal\'ta ancestry reach Europe?',
    reading: 'Positive: eastern hunter-gatherers carry far more of it than western ones. It reached the rest of Europe later, inside the steppe herders, who were part eastern hunter-gatherer.[haak2015]' },
  { key: 'yamnaya_origin', mode: 'f3', pops: ['yamnaya', 'ehg', 'chg'],
    title: 'Where did the Yamnaya themselves come from?',
    reading: 'Negative: the steppe herders were themselves a mixture, of eastern hunter-gatherers and people related to Caucasus hunter-gatherers. Mixtures of mixtures, all the way back.[jones2015]' },
  { key: 'sintashta', mode: 'f4', pops: ['mbuti', 'anatolia_n', 'yamnaya', 'sintashta'],
    title: 'Did migration only go one way?',
    reading: 'Positive: the Sintashta people of the steppe, a thousand years after the Yamnaya, carry more Anatolian-farmer ancestry than the Yamnaya did. People with European farmer ancestry had moved back east onto the steppe.[narasimhan2019]' },
  { key: 'india_north', mode: 'f3', pops: ['punjabi', 'onge', 'yamnaya'],
    title: 'Is a North Indian population a mixture?',
    reading: 'Negative: Punjabi allele frequencies lie between those of two populations that could hardly be more different, one related to Andaman islanders and one related to steppe herders.[reich2009,narasimhan2019]' },
  { key: 'india_south', mode: 'f3', pops: ['telugu', 'onge', 'iran_n'],
    title: 'And a South Indian population?',
    reading: 'Negative again. Reich\'s 2009 study found that nearly every group in India descends from a mixture of two very different ancestral populations, in differing proportions.[reich2009]' },
  { key: 'swat', mode: 'f3', pops: ['swat', 'indus_periphery', 'sintashta'],
    title: 'When did steppe ancestry reach South Asia?',
    reading: 'Negative: by the Iron Age, people of the Swat Valley were a mixture of an Indus-related population and steppe people like the Sintashta. Samples from before 2000 BCE lack the steppe part.[narasimhan2019]' },
  { key: 'pacific_f4', mode: 'f4', pops: ['mbuti', 'papuan', 'lapita', 'vanuatu_recent'],
    title: 'Are today\'s Pacific islanders the descendants of the first settlers?',
    reading: 'Hugely positive: later people of Vanuatu share far more with Papuans than the first settlers did. The Lapita pioneers of 3,000 years ago had almost no Papuan ancestry. A second migration followed them and largely replaced them.[skoglund2016,lipson2018]' },
  { key: 'pacific_f3', mode: 'f3', pops: ['vanuatu_recent', 'lapita', 'papuan'],
    title: 'Is later Vanuatu a mixture of both waves?',
    reading: 'Negative: later islanders are a mixture of the Lapita first settlers and Papuan-related newcomers.[lipson2018]' },
  { key: 'africa_herders', mode: 'f3', pops: ['kenya_pastoral', 'mota', 'levant_n'],
    title: 'Who were East Africa\'s first herders?',
    reading: 'Negative: they were a mixture of local foragers, like the 4,500-year-old Mota man, and people related to the early farmers of the Levant. Migration ran back into Africa as well as out of it.[gallego2015,prendergast2019]' },
  { key: 'africa_bantu', mode: 'f3', pops: ['luhya', 'yoruba', 'kenya_pastoral'],
    title: 'What happened when Bantu-speaking farmers reached East Africa?',
    reading: 'Negative: the Luhya of Kenya are a mixture of West African-related farmers, who spread across the continent in the last 3,000 years, and the East African herders already living there.[skoglund2017]' },
  { key: 'japan', mode: 'f3', pops: ['japanese', 'jomon', 'han'],
    title: 'Are the Japanese a mixture?',
    reading: 'Strongly negative: present-day Japanese are a mixture of Jomon foragers, who had lived in the islands for more than 10,000 years, and rice farmers who arrived from the mainland about 3,000 years ago.[cooke2021]' },
  { key: 'finland', mode: 'f4', pops: ['mbuti', 'amur_n', 'french', 'finnish'],
    title: 'Why are Finns a little different from other Europeans?',
    reading: 'Positive: Finns share more with Neolithic people of the Amur River, in far eastern Asia, than the French do. Ancestry from Siberia reached northeastern Europe about 3,500 years ago, probably with the ancestors of Uralic languages.[lamnidis2018]' },
  { key: 'americas', mode: 'f4', pops: ['mbuti', 'anzick', 'han', 'karitiana'],
    title: 'Is a 12,700-year-old child from Montana related to living Native Americans?',
    reading: 'Strongly positive: the Anzick child is far closer to Amazonian Karitiana than to Han Chinese. The first peoples of the Americas are the direct ancestors of Native Americans today.[rasmussen2014]' },
  { key: 'tianyuan', mode: 'f4', pops: ['mbuti', 'tianyuan', 'french', 'han'],
    title: 'How old is the split between East and West Eurasians?',
    reading: 'Positive: a man who lived near Beijing 40,000 years ago is already closer to Han Chinese than to the French. East and West Eurasians had gone separate ways by then.[yang2017]' },
];

// ---------------------------------------------------------------- sweeps: one number per person
//
//   f4 sweeps compute f4(p1, p2; p3, X) for every person X.
//   With p3 an outgroup this is a tug of war: positive means X leans toward p2, negative toward p1.

var SWEEPS = [
  { key: 'farmers_vs_steppe', p1: 'anatolia_n', p2: 'yamnaya', p3: 'mbuti',
    title: 'Anatolian farmers or steppe herders?', low: 'more like Anatolian farmers', high: 'more like Yamnaya herders',
    about: 'Each person is placed between two source populations. Watch Europe before and after 3000 BCE.' },
  { key: 'foragers_vs_farmers', p1: 'whg', p2: 'anatolia_n', p3: 'mbuti',
    title: 'Hunter-gatherers or farmers?', low: 'more like western hunter-gatherers', high: 'more like Anatolian farmers',
    about: 'The first great turnover in Europe, 8,500 to 6,000 years ago.' },
  { key: 'west_vs_east', p1: 'french', p2: 'han', p3: 'mbuti',
    title: 'West or East Eurasian?', low: 'more like the French', high: 'more like Han Chinese',
    about: 'Try it on the steppe through time: Scythians, Huns, Avars and Mongols all moved along this corridor.' },
  { key: 'asia_vs_papua', p1: 'han', p2: 'papuan', p3: 'mbuti',
    title: 'East Asian or Papuan?', low: 'more like Han Chinese', high: 'more like Papuans',
    about: 'The two ancestries of the Pacific.' },
  { key: 'forager_vs_levant', p1: 'mota', p2: 'levant_n', p3: 'chimp',
    title: 'East African forager or Levantine farmer?', low: 'more like Mota man', high: 'more like Levant farmers',
    about: 'Shows Eurasian ancestry flowing back into Africa.' },
  { key: 'mainland_vs_jomon', p1: 'han', p2: 'jomon', p3: 'mbuti',
    title: 'Mainland farmer or Jomon forager?', low: 'more like Han Chinese', high: 'more like Jomon',
    about: 'The two ancestries of Japan.' },
  { key: 'archaic', p1: 'chimp', p2: 'neanderthal', p3: 'yoruba',
    title: 'Extra Neanderthal sharing', low: 'no more than a Yoruba person', high: 'more Neanderthal alleles',
    about: 'Single genomes are noisy for this faint signal. Look at the overall difference between Africa and everywhere else, not at individual dots.' },
];

// ---------------------------------------------------------------- stories
//
// Each step is a button. Its action is data too:
//   { view: {lon, lat, zoom}, time: [lo, hi], color: 'kind' }
//   { experiment: key }      { fst: [ref keys] }      { vary: experiment key }
//   { sweep: key, region: name }      { trait: key, region: name }      { height: true, region: name }

var STORIES = [
  { key: 'migration', title: 'Nobody is from here',
    lede: 'Europe was peopled three times over. The same turns out to be true almost everywhere.',
    text: [
      'For most of the twentieth century it was reasonable to guess that the people living in a place descend mainly from the people who lived there before. {ancient_dna|Ancient DNA} showed that this is usually wrong.[reich2018]',
      'Ten thousand years ago Europe belonged to hunter-gatherers. From about 8,500 years ago farmers whose ancestors came from Anatolia spread across the continent and largely replaced them. Then, about 5,000 years ago, herders from the steppe north of the Black Sea, the Yamnaya, moved west with wagons and horses. Today\'s Europeans are a blend of all three, and none of the three still exists unmixed.[lazaridis2014,haak2015]',
      'Turn the globe to Europe and step through time, then test the claim yourself.',
    ],
    steps: [
      { label: 'Show Europe, 9,000 to 3,000 years ago', view: { lon: 15, lat: 49, zoom: 2.6 }, time: [3000, 9000], color: 'kind' },
      { label: 'Test: are the French a mixture?', experiment: 'europe_mixture' },
      { label: 'Sweep central Europe through time', sweep: 'farmers_vs_steppe', region: 'Central Europe' },
      { label: 'Where did the Yamnaya come from?', experiment: 'yamnaya_origin' },
    ] },

  { key: 'britain', title: 'The people of Stonehenge',
    lede: 'Its builders left almost no descendants in Britain.',
    text: [
      'Farmers reached Britain about 6,000 years ago and raised its great stone monuments. Around 2450 BCE a new style of pottery, the Bell Beaker, appeared. Archaeologists argued for a century over whether pots had spread or people had.',
      'In 2018 the Reich lab and colleagues sequenced 400 ancient Europeans to settle it.[olalde2018] In Britain the answer was people: within a few hundred years about 90% of the ancestry had been replaced by newcomers carrying {admixture|steppe ancestry}.',
    ],
    steps: [
      { label: 'Show Britain, 6,000 to 3,000 years ago', view: { lon: -2, lat: 54, zoom: 6 }, time: [3000, 6000], color: 'kind' },
      { label: 'Run the four-population test', experiment: 'britain' },
      { label: 'Sweep Britain through time', sweep: 'farmers_vs_steppe', region: 'Britain' },
      { label: 'And the farmers before them?', experiment: 'britain_farmers' },
    ] },

  { key: 'strangers', title: 'Strangers next door',
    lede: 'Ten thousand years ago, neighbours in the Near East were as different as Europeans and East Asians are now.',
    text: [
      'It is tempting to picture the deep past as today\'s map with fewer people on it. The genomes say otherwise. Around the time farming began, western Eurasia held at least four populations that had been apart for tens of thousands of years: hunter-gatherers of western Europe, hunter-gatherers of eastern Europe, the first farmers of Anatolia and the Levant, and the first farmers of the Zagros mountains of Iran.[lazaridis2016]',
      '{fst|FST} measures how different two populations are. Between present-day French and Han Chinese it is 0.11. Between Balkan foragers and Zagros farmers, who lived about 2,500 km apart, it was 0.13. Between the Natufians of the Levant and the Zagros farmers, closer still, 0.13.',
      'Then they mixed. Farmers from Anatolia moved west, farmers from Iran moved east and north, steppe herders moved everywhere. The differences collapsed: French against English is 0.001 today. The populations we see now are recent blends, and the groupings of the past do not map onto them.',
    ],
    steps: [
      { label: 'Show the Near East at the dawn of farming', view: { lon: 40, lat: 38, zoom: 2.6 }, time: [7000, 15000], color: 'kind' },
      { label: 'Measure the distances: then', fst: ['whg', 'ehg', 'chg', 'anatolia_n', 'natufian', 'iran_n'] },
      { label: 'Measure the distances: now', fst: ['french', 'english', 'sardinian', 'druze', 'punjabi', 'han'] },
      { label: 'Then and now together', fst: ['whg', 'anatolia_n', 'iran_n', 'french', 'punjabi', 'han', 'yoruba'] },
    ] },

  { key: 'ghost', title: 'A ghost in the data',
    lede: 'A vanished people was predicted from statistics, then dug up.',
    text: [
      'In 2012 Reich\'s group ran a {f3|three-population test} and got a result that looked absurd: northern Europeans appeared to be a mixture of people like Sardinians and people like Native Americans.[patterson2012]',
      'Their explanation was a {ghost|ghost population}: a people who once lived across northern Eurasia and contributed ancestry both to Europeans and, across the Bering land bridge, to the first Americans, before disappearing as a separate group.',
      'A year later a 24,000-year-old skeleton of a boy from Mal\'ta, near Lake Baikal, was sequenced. He matched the prediction.[raghavan2014]',
    ],
    steps: [
      { label: 'The puzzling result', experiment: 'ghost_f3' },
      { label: 'Find the Mal\'ta boy on the globe', view: { lon: 103, lat: 53, zoom: 2.2 }, time: [20000, 30000], color: 'kind' },
      { label: 'Test who he is related to', experiment: 'ghost_f4' },
      { label: 'How it reached Europe', experiment: 'ghost_europe' },
    ] },

  { key: 'archaic', title: 'Other kinds of human',
    lede: 'Our ancestors met Neanderthals and Denisovans, and had children with them.',
    text: [
      'Neanderthals lived across western Eurasia until about 40,000 years ago. Denisovans are known from a finger bone, a few teeth and a jaw. Both genomes have been read from bone.[prufer2014,meyer2012]',
      'The {f4|four-population test} was invented for this question.[green2010,patterson2012] Use a chimpanzee as the yardstick and ask whether a Neanderthal is equally related to two living people. If our ancestors never mixed with Neanderthals, the answer must be zero.',
    ],
    steps: [
      { label: 'Neanderthals: Yoruba against French', experiment: 'neanderthal' },
      { label: 'Try every living population', vary: 'neanderthal' },
      { label: 'Denisovans: Han against Papuan', experiment: 'denisovan' },
      { label: 'Try every living population', vary: 'denisovan' },
    ] },

  { key: 'india', title: 'India, a subcontinent of mixtures',
    lede: 'Nearly every group in India descends from two populations that were once profoundly different.',
    text: [
      'In 2009 Reich and Indian colleagues found that Indian groups, from the highest castes to tribal communities, lie along a single line of mixture between two ancestral populations. One was related to West Eurasians. The other was related, distantly, to the foragers of the Andaman Islands, and exists nowhere today in unmixed form.[reich2009]',
      'Ancient DNA has since added dates. Steppe ancestry arrived in the north between 2000 and 1500 BCE, after the decline of the Indus Valley cities.[narasimhan2019]',
    ],
    steps: [
      { label: 'Show South Asia', view: { lon: 76, lat: 26, zoom: 2.4 }, time: [0, 6000], color: 'kind' },
      { label: 'Test a northern population', experiment: 'india_north' },
      { label: 'Test a southern population', experiment: 'india_south' },
      { label: 'Steppe ancestry in Iron Age Swat', experiment: 'swat' },
    ] },

  { key: 'pacific', title: 'First to the far Pacific',
    lede: 'The pioneers who reached Vanuatu and Tonga were not the main ancestors of the people living there now.',
    text: [
      'About 3,000 years ago people making Lapita pottery sailed into the empty Pacific. Because islanders of Vanuatu today look genetically much like Papuans, it was assumed the Lapita voyagers did too.',
      'Their skeletons said otherwise. The first settlers were almost entirely East Asian in ancestry, descended from farmers who had left Taiwan. Papuan ancestry arrived in a second wave and largely replaced the first, while the languages of the first wave survived.[skoglund2016,lipson2018]',
    ],
    steps: [
      { label: 'Show the Pacific islands', view: { lon: 168, lat: -14, zoom: 2.4 }, time: [0, 3500], color: 'kind' },
      { label: 'Test first settlers against later islanders', experiment: 'pacific_f4' },
      { label: 'Is later Vanuatu a mixture?', experiment: 'pacific_f3' },
      { label: 'Sweep the islands through time', sweep: 'asia_vs_papua', region: 'Pacific islands' },
    ] },

  { key: 'africa', title: 'Back into Africa',
    lede: 'Migration did not only run outward from Africa.',
    text: [
      'Africa holds more human genetic diversity than the rest of the world put together, and its ancient DNA record is thin because heat destroys DNA. What exists already overturns simple stories.',
      'Mota man, who died in the Ethiopian highlands 4,500 years ago, has no Eurasian ancestry. The herders who appear in Kenya and Tanzania soon afterwards do: part of their ancestry traces to the farmers of the Levant. Later still, Bantu-speaking farmers from West Africa spread across the continent and mixed with them.[gallego2015,prendergast2019,skoglund2017]',
    ],
    steps: [
      { label: 'Show East Africa', view: { lon: 37, lat: 2, zoom: 2.6 }, time: [0, 9000], color: 'kind' },
      { label: 'Who were the first herders?', experiment: 'africa_herders' },
      { label: 'Sweep East Africa through time', sweep: 'forager_vs_levant', region: 'East Africa' },
      { label: 'The Bantu expansion', experiment: 'africa_bantu' },
    ] },

  { key: 'selection', title: 'Evolution, caught in the act',
    lede: 'With genomes from many periods we can watch natural selection happen.',
    text: [
      'Before ancient DNA, {selection|natural selection} in humans had to be inferred from living people. Now an {allele|allele} can be followed through time like a stock price.',
      'The ability to digest milk as an adult is the clearest case. Europeans kept cattle for 4,000 years before the genetic change became common.[mathieson2015] Light skin in Europe is a second: the hunter-gatherers of western Europe had dark skin and blue eyes, a combination that hardly exists today.[olalde2014]',
      'One caution applies throughout. A single {snp|SNP} is not a person\'s trait, and a single ancient sample can be wrong because of {damage|DNA damage}. Look at frequencies across many people.',
    ],
    steps: [
      { label: 'Milk digestion in Britain through time', trait: 'lct', region: 'Britain' },
      { label: 'Lighter skin (SLC45A2) in central Europe', trait: 'slc45a2', region: 'Central Europe' },
      { label: 'Blue eyes across Europe', trait: 'herc2', region: 'Central Europe' },
      { label: 'Malaria defence: Duffy-null worldwide', trait: 'duffy', region: 'Whole world' },
    ] },

  { key: 'height', title: 'What a polygenic score can and cannot say',
    lede: 'Adding up thousands of tiny effects works within a population and misleads between them.',
    text: [
      'Most traits are not set by one gene. Height is shaped by many thousands of {snp|SNPs} and by food and health in childhood. A {polygenic|polygenic score} adds up the genetic nudges. This page computes one from 7,435 height-associated SNPs.[yengo2022]',
      'Within Europe through time it tells a coherent story that skeletons partly confirm: steppe herders score high, early farmers low.[mathieson2015]',
      'Across continents it fails. It scores East Africans and Native Americans far below Europeans, yet the Dinka of South Sudan are among the tallest people on Earth. The weights were learned in Europeans; elsewhere the tagged SNPs track different causal variants, and environments differ. The score is measuring distance from the study population as much as height.[martin2019]',
      'This is why the page offers no score for intelligence or schooling. Such scores exist, but they are weaker than height\'s, they partly capture family environment, and between-population comparisons with them are not scientifically interpretable. Showing them on a world map would teach the wrong lesson.',
    ],
    steps: [
      { label: 'Height score in central Europe through time', height: true, region: 'Central Europe' },
      { label: 'Height score on the steppe', height: true, region: 'Steppe' },
      { label: 'Now look worldwide, today', height: true, region: 'Whole world', time: [0, 0], view: { lon: 20, lat: 15, zoom: 1 } },
    ] },
];

// ---------------------------------------------------------------- a ruler for FST
//
// Measured on this page's panel between living populations, for comparison.

var FST_SCALE = [
  { label: 'French and English', value: 0.001 },
  { label: 'French and Sardinian', value: 0.010 },
  { label: 'French and Punjabi', value: 0.030 },
  { label: 'French and Han Chinese', value: 0.111 },
  { label: 'French and Yoruba', value: 0.156 },
  { label: 'Papuan and Karitiana', value: 0.289 },
];

// ---------------------------------------------------------------- about the data

var ABOUT = [
  'Genotypes and sample information come from the Allen Ancient DNA Resource (AADR), released by David Reich\'s laboratory at Harvard under a CC0 public-domain dedication.[mallick2024] The release this page was built from is named under these paragraphs. It compiles published genomes from hundreds of studies; each sample here links to its source paper.',
  'The full resource holds 23,000 samples at up to 2 million SNPs, about 12 GB. This page carries every sample\'s location, date and trait variants, but only a subset of genome-wide data: allele frequencies for 57 reference populations at 96,000 SNPs, and about 5,500 individual genomes at 16,000 SNPs (the best-covered two or three individuals of every group). Results agree in direction with the published ones but have wider error bars.',
  'SNPs were taken from the release\'s "compatibility" panel, chosen by its authors to behave consistently across capture, shotgun and array data. Samples flagged as contaminated were left out. Where one individual appears more than once, the version with the most data was kept.',
  'Height weights are score PGS005281 from the PGS Catalog, the 12,111 height variants of Yengo et al. 2022;[yengo2022] 7,435 of them are on the panel. Scores are in units of the spread among present-day Europeans.',
  'The statistics are f4, f3 and outgroup f3 as defined by Patterson and colleagues,[patterson2012] and FST by the estimator of Hudson.[bhatia2013] Error bars come from a weighted block jackknife over 712 blocks of 5 centimorgans.[busing1999]',
  'The ice-age slider redraws the surface of the globe. Ice-sheet outlines are those of the PaleoMIST 1.0 reconstruction, in steps of 2,500 years back to 80,000 years ago.[gowan2021] Sea level is one worldwide figure per thousand years, from a stack of ocean-sediment records.[spratt2016] The dry sea floor is every part of today\'s sea bed shallower than that drop, on a depth grid with cells of about 9 km.[etopo5] This is a first approximation: it ignores the way the crust sagged under the ice and rose again afterwards, so coasts near the former ice sheets (Hudson Bay, the Baltic) are wrong, and small mountain glaciers such as those of the Alps are not drawn.',
  'Coordinates mark burial sites or sampling locations. Many people share a site, so one dot can hide dozens of samples.',
];

// ---------------------------------------------------------------- the side panel's own words

var TABS = [
  { key: 'stories',     name: 'Stories' },
  { key: 'explore',     name: 'Compare A & B' },
  { key: 'experiments', name: 'Experiments' },
  { key: 'traits',      name: 'Traits' },
  { key: 'sweep',       name: 'Sweeps' },
  { key: 'glossary',    name: 'Glossary' },
];

// slots: the letter shown beside each population chooser, in the order the statistic takes them.
// vary: which slot the "try every population" chart swaps out.
var LAB_MODES = [
  { key: 'f4', name: 'f4: four populations', slots: ['A', 'B', 'C', 'D'], vary: 3,
    help: [
      'The {f4|four-population test} asks one question: do A and B form one pair, and C and D another, with no gene flow across?[patterson2012]',
      'At each {snp|SNP} it multiplies two differences in {allele_frequency|allele frequency}: (A − B) × (C − D). If the pairs really are separate, whatever made A differ from B has nothing to do with what made C differ from D, and the products average out to zero.',
      'A result far from zero means the simple tree is wrong. Positive: A shares extra alleles with C, or B with D. Negative: A with D, or B with C. Put an {outgroup} such as the Mbuti or the chimpanzee in slot A and only B can be responsible, which makes the answer easy to read.',
      'How far is "far from zero"? The {z_score|Z score} divides the result by its uncertainty. The field treats |Z| of 3 or more as real.',
    ] },
  { key: 'f3', name: 'f3: is C a mixture?', slots: ['C', 'A', 'B'], vary: 0,
    help: [
      'The {f3|three-population test} asks whether C is a mixture of populations related to A and B.[patterson2012]',
      'At each SNP it multiplies (C − A) × (C − B). If C is a blend, its allele frequencies sit between those of A and B, so one difference is positive and the other negative, and the average is below zero.',
      'A clearly negative result (Z of −3 or lower) is proof of {admixture|mixture}; nothing else produces it. A positive result proves nothing either way: {drift|genetic drift} in C after the mixing can hide the signal.',
      'Put an {outgroup} in slot C and the same formula becomes {outgroup_f3|outgroup f3}: a measure of how much history A and B share. Bigger means more closely related.',
    ] },
  { key: 'fst', name: 'FST: how far apart?', slots: ['A', 'B'], vary: 1,
    help: [
      '{fst|FST} measures how different two populations are, from 0 (one freely mixing population) toward 1 (no shared variation).[bhatia2013]',
      'It needs at least two chromosomes from each side, so a single ancient person read once cannot be used; pick a group instead.',
    ] },
];

var SWEEP_MODES = [
  { key: 'preset',  name: 'Ready-made' },
  { key: 'custom',  name: 'Your own tug of war' },
  { key: 'closest', name: 'Who is closest to…' },
];

var SOURCES_TEXT = {
  title: 'Sources',
  lede: 'The papers and datasets behind the claims on this page. Point at a raised number anywhere above to see its source; click it to come here. Titles open the paper.',
};

var NOTES_TEXT = {
  title: 'Notes: how each sample was read',
  lede: 'Every dot on the globe is a person whose DNA was read by one of these methods. The method decides how much of the genome we see, whether we see one or both of a person\'s two copies, and how far a single result can be trusted. The small numbers beside these terms elsewhere on the page lead here.',
};

var PANEL_TEXT = {
  stories: 'Ten short lessons from ancient DNA. Each has buttons that move the globe and run the real analysis.',
  explore_empty: 'Click a dot on the globe to select a person. The first click fills slot A, the second fills slot B. Then this tab compares their genomes and their trait variants. Every person\'s record is already in your browser; a person\'s genome is fetched from this site when you pick them, and the tab will show you which file it came from.',
  // %words% are filled in by the page
  source_title: 'Where did this come from?',
  source_record: '<b>Already in your browser.</b> Each person\'s record (place, date, how the genome was read, haplogroups, trait variants) arrived when the page opened, in one table of %people% people (%table_size%). The cards above and the trait table below use only that.',
  source_genome: '<b>Fetched when you picked them.</b> A genome on this page is a person\'s alleles at %snps% {snp|SNPs}, two bits each: about %genome_size% per person. Genomes are kept in files of up to 96 people, so this comparison needed %packs%.',
  source_stand_in: '%id% has no genome among the %carried% this site carries, so %stand_in%, the best-read member of the same group, stands in.',
  source_compute: '<b>Worked out in your browser.</b> At each of the %sites% SNPs read in both people, the page draws one allele from each and counts how often the two differ. No server does any arithmetic. The site is only files.',
  source_ready: '<b>Came ready-made.</b> The grey comparison pairs, such as two French people, were computed once when the data was built and arrived with the page.',
  source_groups: '<b>The group comparison</b> uses every genome this site carries from each of the two groups, which can mean fetching a few more files.',
  source_absent: '<b>Not on this site at all.</b> The DNA sequence itself, and the other two million positions of each genome. Those are in the full release, about 12 GB, at Harvard Dataverse. The page can fetch one person\'s slice of it when you ask. ({genome_size|How big is a genome?})',
  source_harvard: '<b>Fetched from Harvard Dataverse.</b> %who%: the person\'s whole record in the release, asked for as one slice of a %file_size% file. A record holds %snps% positions at two bits each. The page keeps the %deep% positions its statistics are calibrated on, six times as many as its own genome files carry, and uses the person\'s own data in place of any stand-in.',
  data_ledger: 'In this tab now: records of %people% people · %packs_loaded% of %packs_total% genome files · %refs_loaded% of %refs_total% reference populations · %genomes% genomes in all · about %fetched% fetched from this site%harvard%. Nothing is saved on your device beyond the browser\'s ordinary cache. Reload and it starts again.',
  data_ledger_harvard: ' · %records% whole records (%bytes%) fetched from Harvard Dataverse',
  harvard_button: 'Fetch whole record from Harvard',
  harvard_both: 'Fetch both whole records from Harvard',
  harvard_why: 'This comparison used the %snps% SNPs the site carries for each person. Harvard Dataverse holds each person\'s whole record, about half a megabyte. Fetching both lets the page compare them on %deep% SNPs, with their own data.',
  harvard_done: 'Both whole records came from Harvard Dataverse, so this comparison uses the %deep%-SNP panel.',
  harvard_busy: 'Asking Harvard Dataverse…',
  harvard_blocked: 'Could not reach Harvard Dataverse. Either the connection failed, or this copy of the page is not allowed to contact other servers (Claude\'s artifact viewer blocks it). The copy on its own web address can.',
  harvard_changed: 'The file at Harvard Dataverse is not the one this site was built from, so the record could not be read safely. The site needs rebuilding from the new release.',
  harvard_fact: 'whole record: read at %read% of %snps% positions (%share%) · %bytes% in %seconds% s',
  release_button: 'Ask Harvard for the newest release',
  release_same: 'Newest release at Harvard Dataverse: %tag%, published %date%. This page was built from it.',
  release_newer: 'Newest release at Harvard Dataverse: %tag%, published %date% (Dataverse version %version%). This page was built from an earlier one; run pipeline/update.py to rebuild it.',
  explore_pair: 'Pick one allele at random from each person at a {snp|SNP}. How often do the two differ? The fewer mismatches, the more recently the two people share ancestors. The SNPs on this page were chosen because they vary, so even close relatives mismatch often; what matters is the comparison with the reference pairs. The axis does not start at zero. Two genomes on a few thousand SNPs give an answer good to about half a percentage point (the line through the yellow dot): enough to tell continents apart, not neighbours. For finer questions, run an experiment.',
  traits: 'Single DNA letters with well-understood effects. Choose one to colour everyone on the globe by whether they carried it, and to see how common it was in each period and population. These are real genotypes; a dash means that position was not read in that person.',
  traits_multi: 'With several chosen, each person gets the average fraction of the tracked versions they carry: a simple hand-made score.',
  height_caveat: 'A {polygenic|polygenic score} for height: 7,435 SNPs, each weighted by its small measured effect in present-day Europeans.[yengo2022] Zero is the present-day European average and one unit is the spread among them. Within Europe over time it is informative. Between continents it is not: the weights do not transfer.[martin2019] See the story "What a polygenic score can and cannot say".',
  no_iq: 'There is no score here for intelligence or years of schooling. Comparing groups with such scores is not scientifically meaningful, for the reasons the height example shows, only more so.',
  sweep: 'A sweep computes the same statistic for every person with genome-wide data, so you can see it across the globe and through time.',
  sweep_custom: 'Computes {f4}(P1, P2; O, X) for every person X. Negative means X shares more alleles with P1, positive with P2. O should be an {outgroup}.',
  sweep_closest: 'Computes {outgroup_f3|outgroup f3}(O; focus, X) for every person X: how much history X shares with your focus since both parted from the outgroup O. Brighter means closer.',
  damage: 'Caution: this variant looks like a C→T or G→A change, which is exactly the {damage|chemical damage} old DNA suffers. A few ancient "carriers" read only once may be damage, not real.',
  subset: 'This person\'s genome-wide data is not in the subset this page carries, so comparisons use {stand_in}, from the same group.',
};

// ---------------------------------------------------------------- sources
//
// Cited in the text above as [key]. They are numbered in this order, after the notes on kinds of data.
//   who: authors   where: journal or publisher   doi: opened as https://doi.org/<doi>
//   gist: what the source showed, in a sentence or two, for the pop-up card

var SOURCES = [
  { key: 'mallick2024', who: 'Mallick, Micco, Mah et al.', year: 2024, where: 'Scientific Data 11, 182', doi: '10.1038/s41597-024-03031-7',
    title: 'The Allen Ancient DNA Resource (AADR): a curated compendium of ancient human genomes',
    gist: 'Describes the dataset this page is built on: every published ancient human genome, re-processed in one uniform way by David Reich\'s laboratory and released for anyone to use.' },
  { key: 'reich2018', who: 'Reich', year: 2018, where: 'Pantheon Books; Oxford University Press', doi: '',
    title: 'Who We Are and How We Got Here: Ancient DNA and the New Science of the Human Past',
    gist: 'David Reich\'s own account, for general readers, of what ancient DNA has overturned. Most of the stories on this page are told there at length.' },
  { key: 'patterson2012', who: 'Patterson, Moorjani, Luo et al.', year: 2012, where: 'Genetics 192, 1065–1093', doi: '10.1534/genetics.112.145037',
    title: 'Ancient admixture in human history',
    gist: 'Defines the f3 and f4 statistics and the Human Origins array. Its three-population test on northern Europeans gave the odd Native American signal that led to the prediction of a vanished north Eurasian population.' },
  { key: 'bhatia2013', who: 'Bhatia, Patterson, Sankararaman, Price', year: 2013, where: 'Genome Research 23, 1514–1521', doi: '10.1101/gr.154831.113',
    title: 'Estimating and interpreting FST: the impact of rare variants',
    gist: 'Compares ways of estimating FST and recommends Hudson\'s estimator computed as a ratio of averages, which does not depend on sample sizes. That is the estimator used here.' },
  { key: 'busing1999', who: 'Busing, Meijer, van der Leeden', year: 1999, where: 'Statistics and Computing 9, 3–8', doi: '10.1023/A:1008800423698',
    title: 'Delete-m jackknife for unequal m',
    gist: 'The weighted jackknife for blocks of unequal size. It is the standard way to put error bars on statistics computed along a genome.' },
  { key: 'green2010', who: 'Green, Krause, Briggs et al.', year: 2010, where: 'Science 328, 710–722', doi: '10.1126/science.1188021',
    title: 'A draft sequence of the Neandertal genome',
    gist: 'The first Neanderthal genome. Neanderthals turned out to share more alleles with people outside Africa than with people in sub-Saharan Africa: evidence that the two groups mixed, shown with a four-population test.' },
  { key: 'reich2010', who: 'Reich, Green, Kircher et al.', year: 2010, where: 'Nature 468, 1053–1060', doi: '10.1038/nature09710',
    title: 'Genetic history of an archaic hominin group from Denisova Cave in Siberia',
    gist: 'A finger bone from a Siberian cave gave the genome of a previously unknown archaic group, the Denisovans, who contributed about 4 to 6% of the ancestry of present-day New Guineans.' },
  { key: 'meyer2012', who: 'Meyer, Kircher, Gansauge et al.', year: 2012, where: 'Science 338, 222–226', doi: '10.1126/science.1224344',
    title: 'A high-coverage genome sequence from an archaic Denisovan individual',
    gist: 'A new laboratory method read the Denisovan genome about thirty times over, as completely as a living person\'s.' },
  { key: 'prufer2014', who: 'Prüfer, Racimo, Patterson et al.', year: 2014, where: 'Nature 505, 43–49', doi: '10.1038/nature12886',
    title: 'The complete genome sequence of a Neanderthal from the Altai Mountains',
    gist: 'A high-coverage genome of a Neanderthal woman from Denisova Cave. It is one of the three Neanderthals used in the tests on this page.' },
  { key: 'fu2014', who: 'Fu, Li, Moorjani et al.', year: 2014, where: 'Nature 514, 445–449', doi: '10.1038/nature13810',
    title: 'Genome sequence of a 45,000-year-old modern human from western Siberia',
    gist: 'The Ust\'-Ishim man: the oldest modern human with a complete genome. He was about equally related to later East and West Eurasians and left no clear descendants.' },
  { key: 'kg2015', who: 'The 1000 Genomes Project Consortium', year: 2015, where: 'Nature 526, 68–74', doi: '10.1038/nature15393',
    title: 'A global reference for human genetic variation',
    gist: 'Genomes of 2,504 living people from 26 populations. Several of the present-day reference populations on this page come from this project.' },
  { key: 'mallick2016', who: 'Mallick, Li, Lipson et al.', year: 2016, where: 'Nature 538, 201–206', doi: '10.1038/nature18964',
    title: 'The Simons Genome Diversity Project: 300 genomes from 142 diverse populations',
    gist: 'Complete genomes from 142 populations chosen to cover as much human diversity as possible, including many small groups absent from larger projects.' },
  { key: 'raghavan2014', who: 'Raghavan, Skoglund, Graf et al.', year: 2014, where: 'Nature 505, 87–91', doi: '10.1038/nature12736',
    title: 'Upper Palaeolithic Siberian genome reveals dual ancestry of Native Americans',
    gist: 'The 24,000-year-old boy from Mal\'ta near Lake Baikal. He was related both to western Eurasians and to Native Americans, and not closely to East Asians: the vanished population that had been predicted from statistics.' },
  { key: 'lazaridis2014', who: 'Lazaridis, Patterson, Mittnik et al.', year: 2014, where: 'Nature 513, 409–413', doi: '10.1038/nature13673',
    title: 'Ancient human genomes suggest three ancestral populations for present-day Europeans',
    gist: 'Europeans descend from at least three very different populations: western hunter-gatherers, early farmers, and Ancient North Eurasians related to the Mal\'ta boy. Also publishes the Human Origins genotypes of more than 2,000 living people.' },
  { key: 'haak2015', who: 'Haak, Lazaridis, Patterson et al.', year: 2015, where: 'Nature 522, 207–211', doi: '10.1038/nature14317',
    title: 'Massive migration from the steppe was a source for Indo-European languages in Europe',
    gist: 'Sixty-nine ancient Europeans show that Yamnaya herders from the steppe moved into central Europe about 4,500 years ago. Corded Ware people there drew about three quarters of their ancestry from them.' },
  { key: 'jones2015', who: 'Jones, Gonzalez-Fortes, Connell et al.', year: 2015, where: 'Nature Communications 6, 8912', doi: '10.1038/ncomms9912',
    title: 'Upper Palaeolithic genomes reveal deep roots of modern Eurasians',
    gist: 'Genomes of Caucasus hunter-gatherers, a fourth ancestral strand of Europeans. They were one of the two sources of the Yamnaya.' },
  { key: 'lazaridis2016', who: 'Lazaridis, Nadel, Rollefson et al.', year: 2016, where: 'Nature 536, 419–424', doi: '10.1038/nature19310',
    title: 'Genomic insights into the origin of farming in the ancient Near East',
    gist: 'The first farmers of the Levant, Anatolia and Iran were as different from one another as Europeans and East Asians are today. Farming spread among already distinct peoples, who then mixed.' },
  { key: 'mathieson2015', who: 'Mathieson, Lazaridis, Rohland et al.', year: 2015, where: 'Nature 528, 499–503', doi: '10.1038/nature16152',
    title: 'Genome-wide patterns of selection in 230 ancient Eurasians',
    gist: 'The first large study to use capture of 1.24 million SNPs. It tracks natural selection through time at genes for milk digestion, skin colour and immunity, and finds signs of selection on height.' },
  { key: 'fu2015', who: 'Fu, Hajdinjak, Moldovan et al.', year: 2015, where: 'Nature 524, 216–219', doi: '10.1038/nature14558',
    title: 'An early modern human from Romania with a recent Neanderthal ancestor',
    gist: 'Describes the capture probes from which the 1240K set is drawn. The man studied, about 40,000 years old, had a Neanderthal ancestor only four to six generations back.' },
  { key: 'rohland2022', who: 'Rohland, Mallick, Mah, Maier, Patterson, Reich', year: 2022, where: 'Genome Research 32, 2068–2078', doi: '10.1101/gr.276728.122',
    title: 'Three assays for in-solution enrichment of ancient human DNA at more than a million SNPs',
    gist: 'Compares the original 1240K reagent with two commercial ones on the same 27 libraries. The Twist assay gave the highest and most even coverage and almost no preference for one allele over the other.' },
  { key: 'olalde2014', who: 'Olalde, Allentoft, Sánchez-Quinto et al.', year: 2014, where: 'Nature 507, 225–228', doi: '10.1038/nature12960',
    title: 'Derived immune and ancestral pigmentation alleles in a 7,000-year-old Mesolithic European',
    gist: 'A hunter-gatherer from La Braña in Spain carried the ancestral, dark-skin versions of the main European pigmentation genes together with the variant for blue eyes.' },
  { key: 'olalde2018', who: 'Olalde, Brace, Allentoft et al.', year: 2018, where: 'Nature 555, 190–196', doi: '10.1038/nature25738',
    title: 'The Beaker phenomenon and the genomic transformation of northwest Europe',
    gist: 'Four hundred ancient Europeans. On the continent the Beaker style spread partly as an idea, but in Britain it came with people, who replaced about 90% of the gene pool within a few hundred years.' },
  { key: 'brace2019', who: 'Brace, Diekmann, Booth et al.', year: 2019, where: 'Nature Ecology & Evolution 3, 765–771', doi: '10.1038/s41559-019-0871-9',
    title: 'Ancient genomes indicate population replacement in Early Neolithic Britain',
    gist: 'Britain\'s first farmers descended mostly from Aegean farmers who had come by the Mediterranean route and mixed with foragers on the continent. They largely replaced the hunter-gatherers of Britain.' },
  { key: 'reich2009', who: 'Reich, Thangaraj, Patterson, Price, Singh', year: 2009, where: 'Nature 461, 489–494', doi: '10.1038/nature08365',
    title: 'Reconstructing Indian population history',
    gist: 'Nearly all Indian groups are mixtures, in varying proportions, of two ancestral populations: one related to West Eurasians, the other related distantly to Andaman islanders.' },
  { key: 'narasimhan2019', who: 'Narasimhan, Patterson, Moorjani et al.', year: 2019, where: 'Science 365, eaat7487', doi: '10.1126/science.aat7487',
    title: 'The formation of human populations in South and Central Asia',
    gist: 'Genomes of 523 ancient people. Steppe ancestry reached South Asia in the first half of the second millennium BCE and mixed with people of the Indus region to form the ancestors of present-day groups.' },
  { key: 'skoglund2016', who: 'Skoglund, Posth, Sirak et al.', year: 2016, where: 'Nature 538, 510–513', doi: '10.1038/nature19844',
    title: 'Genomic insights into the peopling of the Southwest Pacific',
    gist: 'The first Lapita settlers of Vanuatu and Tonga, about 3,000 years ago, had little or no Papuan ancestry. It reached the islands later.' },
  { key: 'lipson2018', who: 'Lipson, Skoglund, Spriggs et al.', year: 2018, where: 'Current Biology 28, 1157–1165', doi: '10.1016/j.cub.2018.02.051',
    title: 'Population turnover in Remote Oceania shortly after initial settlement',
    gist: 'In Vanuatu the first settlers were almost completely replaced by about 2,300 years ago by people of Papuan ancestry from the Bismarck Archipelago, while the first settlers\' languages stayed.' },
  { key: 'gallego2015', who: 'Gallego Llorente, Jones, Eriksson et al.', year: 2015, where: 'Science 350, 820–822', doi: '10.1126/science.aad2879',
    title: 'Ancient Ethiopian genome reveals extensive Eurasian admixture in Eastern Africa',
    gist: 'Mota man, who died in the Ethiopian highlands 4,500 years ago, predates the flow of Eurasian ancestry back into East Africa. The paper\'s wider claim, of Eurasian ancestry all across Africa, was withdrawn in a correction.' },
  { key: 'skoglund2017', who: 'Skoglund, Thompson, Prendergast et al.', year: 2017, where: 'Cell 171, 59–71', doi: '10.1016/j.cell.2017.08.049',
    title: 'Reconstructing prehistoric African population structure',
    gist: 'Sixteen ancient Africans show forager populations that farmers and herders later displaced or absorbed, and trace the spread of herders with Levant-related ancestry and of Bantu-speaking farmers.' },
  { key: 'prendergast2019', who: 'Prendergast, Lipson, Sawchuk et al.', year: 2019, where: 'Science 365, eaaw6275', doi: '10.1126/science.aaw6275',
    title: 'Ancient DNA reveals a multistep spread of the first herders into sub-Saharan Africa',
    gist: 'Forty-one ancient East Africans. The first herders of Kenya and Tanzania carried ancestry from northeastern Africa and the Levant mixed with that of local foragers.' },
  { key: 'cooke2021', who: 'Cooke, Mattiangeli, Cassidy et al.', year: 2021, where: 'Science Advances 7, eabh2419', doi: '10.1126/sciadv.abh2419',
    title: 'Ancient genomics reveals tripartite origins of Japanese populations',
    gist: 'Present-day Japanese carry Jomon forager ancestry together with ancestry from the mainland. This study argues that the mainland part came in two waves, not one.' },
  { key: 'lamnidis2018', who: 'Lamnidis, Majander, Jeong et al.', year: 2018, where: 'Nature Communications 9, 5018', doi: '10.1038/s41467-018-07483-5',
    title: 'Ancient Fennoscandian genomes reveal origin and spread of Siberian ancestry in Europe',
    gist: 'Siberian ancestry was present in northeastern Europe by 3,500 years ago. It is found today in the Saami, Finns and other speakers of Uralic languages.' },
  { key: 'rasmussen2014', who: 'Rasmussen, Anzick, Waters et al.', year: 2014, where: 'Nature 506, 225–229', doi: '10.1038/nature13025',
    title: 'The genome of a Late Pleistocene human from a Clovis burial site in western Montana',
    gist: 'The Anzick child, buried about 12,600 years ago with Clovis tools, belonged to a population directly ancestral to many Native Americans of Central and South America.' },
  { key: 'yang2017', who: 'Yang, Gao, Theunert et al.', year: 2017, where: 'Current Biology 27, 3202–3208', doi: '10.1016/j.cub.2017.09.030',
    title: '40,000-year-old individual from Asia provides insight into early population structure in Eurasia',
    gist: 'The Tianyuan man from near Beijing was already more closely related to present-day East Asians than to Europeans.' },
  { key: 'yengo2022', who: 'Yengo, Vedantam, Marouli et al.', year: 2022, where: 'Nature 610, 704–712', doi: '10.1038/s41586-022-05275-y',
    title: 'A saturated map of common genetic variants associated with human height',
    gist: 'A study of 5.4 million people found 12,111 SNPs associated with height. They account for much of the inherited variation in height among Europeans and far less in other ancestries.' },
  { key: 'martin2019', who: 'Martin, Kanai, Kamatani, Okada, Neale, Daly', year: 2019, where: 'Nature Genetics 51, 584–591', doi: '10.1038/s41588-019-0379-x',
    title: 'Clinical use of current polygenic risk scores may exacerbate health disparities',
    gist: 'Polygenic scores built from studies of Europeans predict several times less well in other populations, least well in people of African ancestry.' },
  { key: 'gowan2021', who: 'Gowan, Zhang, Khosravi et al.', year: 2021, where: 'Nature Communications 12, 1199', doi: '10.1038/s41467-021-21469-w',
    title: 'A new global ice sheet reconstruction for the past 80 000 years',
    gist: 'PaleoMIST 1.0: the extent and thickness of the world\'s ice sheets every 2,500 years, reconstructed from geological evidence of their margins. The ice outlines on this globe are its margins.' },
  { key: 'spratt2016', who: 'Spratt, Lisiecki', year: 2016, where: 'Climate of the Past 12, 1079–1092', doi: '10.5194/cp-12-1079-2016',
    title: 'A Late Pleistocene sea level stack',
    gist: 'Combines seven reconstructions of global sea level over the last 800,000 years into one curve. At the peak of the last ice age, about 24,000 years ago, the sea stood about 130 m below today\'s level.' },
  { key: 'etopo5', who: 'National Geophysical Data Center, NOAA', year: 1993, where: 'NOAA National Centers for Environmental Information', doi: '10.7289/V5D798BF',
    title: '5-minute Gridded Global Relief Data (ETOPO5)',
    gist: 'Land heights and sea-floor depths for the whole Earth on a grid of one twelfth of a degree. An old and coarse grid, used here only to decide which sea floor falls dry when the sea is lowered.' },
];
