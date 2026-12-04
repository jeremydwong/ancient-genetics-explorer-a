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
| `pipeline/` | the scripts that built `data/` from the public sources. Paths inside them are those of the machine they ran on |

The code is written in a plain, data-driven style: global tables, free functions, no classes and no framework.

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
