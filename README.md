# Ancient DNA Globe

An interactive explorer of ancient and present-day human genomes: a globe you can spin, a time
bar, and real population-genetic statistics computed in the browser.

- 21,000 ancient and sequenced people from the Allen Ancient DNA Resource (AADR) v66, plus
  living people typed on the Human Origins array as a second dataset
- filters for how each genome was read (complete genome, light shotgun, 1240K capture, Twist capture)
- four-population (f4), three-population (f3) and FST experiments, with block-jackknife error bars
- sweeps that compute one statistic for every person, shown across the globe and through time
- well-known trait variants and a height polygenic score, with their caveats
- an ice-age slider: ice sheets and sea level for the last 50,000 years, and a scale bar that follows the zoom
- every claim carries a numbered source; point at the number to see it

## Running it

It is a static site with no build step. Serve the folder with any web server:

```bash
python3 -m http.server 8000
```

then open http://localhost:8000. Opening `index.html` straight from disk will not work, because
the page fetches its data files.

## Layout

| Path | What it holds |
|------|---------------|
| `index.html` | markup and all the CSS |
| `js/content.js` | everything the page says, as data: stories, experiments, glossary, sources |
| `js/state.js` | the global tables and small helpers |
| `js/genetics.js` | f4, f3, FST, jackknife (no dependencies; tested against numpy) |
| `js/globe.js` | the software-rendered globe |
| `js/view.js`, `js/charts.js`, `js/panels.js`, `js/main.js` | drawing, the side panel, and the two switchboards for clicks and changes |
| `data/` | sample table, reference-population allele frequencies, genome packs, map, ice and sea level |
| `pipeline/` | the scripts that build `data/` from the public sources; `update.py` runs them against the newest release |

The code is written in a plain, data-driven style: global tables, free functions, no classes and no framework.

## Where the genetic data lives

Everything the page shows is in `data/`, as static files built ahead of time. The page never
contacts an outside server for genetic data, and it holds no raw sequence: only genotypes, that is,
which allele each person carries at chosen SNPs.

| File | What it holds | When the page fetches it |
|------|---------------|--------------------------|
| `data/samples_1.json`, `samples_2.json` | one row per person: place, date, data type, haplogroups, and the genotype at each trait variant | at start (dataset 2 on request) |
| `data/ref/<population>.json` | allele counts of one reference population at 96,000 SNPs | the first time an experiment or sweep uses that population |
| `data/geno/a000.json` … | packs of 96 individual genomes at 16,000 SNPs, 2 bits per genotype | the first time a person in that pack is selected or compared; a sweep fetches all of them |
| `data/panel.json` | the SNP panel's blocks, the list of packs and references, trait definitions, the release name | at start |
| `data/harvard.json` | where each person's record sits inside the release files at Harvard Dataverse, and where this page's SNPs sit inside a record | the first time a whole record is asked for |

So clicking a person does fetch that person's genome on demand, but from this site's own `data/geno/`
folder, and only for the roughly 5,500 people whose genomes were packed. For the rest the page uses
the best-covered member of the same group as a stand-in and says so.

## Whole records, live from Harvard Dataverse

The release's genotype files hold one fixed-size record per person: 2,142,271 positions at two bits
each, 536 KB. Dataverse accepts ranged requests from other sites, so the Compare tab can ask it for
one person's slice of the 12 GB file ("Fetch whole record from Harvard"). The page then uses that
person's own data instead of a stand-in, on a 96,000-SNP panel instead of 16,000, in comparisons,
experiments and sweeps. This works for all 25,600 people, not only the 5,500 whose genomes the site
carries. The Glossary tab can also ask Dataverse which release is the newest.

Nothing is fetched from Harvard until a visitor presses one of those buttons. The page refuses any
reply that is not the exact slice of the exact file it was built from, so after a new release the
buttons report that the site needs rebuilding. Hosts that forbid pages from contacting other
servers (Claude's artifact viewer is one) show a message instead.

## Updating the data

`pipeline/update.py` asks Harvard Dataverse whether a newer AADR release exists, and if so downloads
it, rebuilds `data/`, checks the result and reports what changed.

```bash
python3 pipeline/update.py --check
```

```bash
python3 pipeline/update.py
```

`--check` makes one small request and needs only Python (exit code 10 means a newer release is out).
The full run needs numpy, about 20 GB of free disk and a few minutes after the download; the
release is kept in `pipeline/work/`, which git ignores, and an interrupted download resumes. It does
not publish anything: look at the site locally, then commit and push `data/`.

New releases tend to rename files, move annotation columns and rename groups. The script stops
before touching `data/` when that happens and says which table to edit (`WANTED` in `update.py`,
the column numbers in `common.py`, or the group patterns in `tables.py`).

The map, ice sheets and sea level (`world.json`, `depth.png`, `paleo.json`) do not depend on the
release; `make_land_mask.py` and `stage_d.py` built them.

## Data and sources

- **Genomes:** Allen Ancient DNA Resource v66 (Mallick et al. 2024, *Scientific Data*), released by
  David Reich's laboratory under CC0. This page carries a subset: allele frequencies of 57 reference
  populations at 96,000 SNPs and about 5,500 individual genomes at 16,000 SNPs.
- **Height weights:** PGS Catalog score PGS005281 (Yengo et al. 2022, *Nature*).
- **Ice sheets:** margins of PaleoMIST 1.0 (Gowan et al. 2021, *Nature Communications*), taken from
  https://github.com/evangowan/icesheet, which is licensed GPL-3.0.
- **Sea level:** Spratt & Lisiecki 2016, *Climate of the Past*.
- **Sea-floor depth:** ETOPO5 (NOAA).

The full list of papers, with links, is at the bottom of the page itself.

## Known limits

- Results agree in direction with the published ones but have wider error bars, because only a subset of SNPs is carried.
- Sea level is a simple lowering of today's sea floor. It ignores the sagging and rebound of the crust
  under the ice, so coasts near the former ice sheets are wrong. Ice outlines change every 2,500 years.
- The scale bar is true at the centre of the view.
