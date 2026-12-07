// state.js
//
// All of the page's state, as plain data, and the functions that load data into it.
// Nothing here draws. Drawing code reads these tables; panels change them and ask for a redraw.

// ---------------------------------------------------------------- the tables

// One entry per person. Parallel arrays ("struct of arrays"): Samples.lat[i] is person i's latitude.
var Samples = {
  count: 0,
  id: [], group: [], locality: [], country: [], date_text: [], sex: [], y_hg: [], mt_hg: [], pub: [], traits: [],
  lat: new Float32Array(0), lon: new Float32Array(0),          // NaN when unknown
  ux: new Float32Array(0), uy: new Float32Array(0), uz: new Float32Array(0),   // position as a unit vector
  bp: new Float32Array(0),                                     // years before present; 0 = living
  kind: new Uint8Array(0),                                     // index into KINDS
  coverage: new Float32Array(0),                               // NaN when not reported
  snps: new Int32Array(0),
  quality: new Uint8Array(0),                                  // 0 pass, 1 provisional, 2 questionable
  diploid: new Uint8Array(0),
  pack: new Int16Array(0),                                     // which genome file holds this person; -1 = none
  height: new Float32Array(0),                                 // height polygenic score; NaN = none
  dataset: new Uint8Array(0),                                  // 1 or 2
  genome: [],                                                  // packed 2-bit genotypes once loaded

  // recomputed by the view
  shown: new Uint8Array(0), bucket: new Uint8Array(0),
  screen_x: new Float32Array(0), screen_y: new Float32Array(0),
};

var Groups = { names: [], members: {} };       // group label -> list of person indices

var Panel = null;                              // panel.json as loaded, plus:
var Blocks = { deep: null, light: null, count: 0 };   // jackknife block of every SNP
var Refs = { by_key: {}, deep: {}, light: {} };       // reference populations and their loaded counts
var Packs = { state: [], waiting: {} };               // 0 not loaded, 1 loading, 2 loaded
var Pubs = {};
var Datasets = [
  { name: 'Ancient and sequenced genomes', file: 'data/samples_1.json', loaded: false, loading: false, people: 0 },
  { name: 'Living peoples on the Human Origins array', file: 'data/samples_2.json', loaded: false, loading: false, people: 0 },
];

// What the globe is showing.
var View = {
  time_lo: 0, time_hi: 1e9,                    // years before present
  kind_on: [true, true, true, true, true, true],
  coverage_min: 0,
  color: 'kind',                               // 'kind' | 'age' | 'value'
  region: null,                                // the focus circle, one of REGIONS or a custom {name, lon, lat, km}
  spin: true, playing: false,
};

// The ice-age world: which moment's coastlines and ice sheets the globe shows.
var Paleo = {
  ready: false, failed: '',
  follow: true,                                // take the moment from the middle of the time window
  bp: 0,                                       // years before present being shown
  sea_step: 1000, sea: [0],                    // global sea level in metres, every sea_step years from today back
  ice_step: 2500, ice: [],                     // an ice mask (run lengths) every ice_step years from today back
  drop: 0, frame: 0,                           // what the globe surface was last built with
};

// The two selected people.
var Picked = { a: -1, b: -1, armed: 'a' };

// One number per person, set by a trait or a sweep, drawn as colour on the globe and as a time chart.
var Value = {
  active: false, title: '', scale: 'carrier',  // 'carrier' | 'fraction' | 'diverging' | 'sequential'
  format: 'percent',                           // how a number is written: 'percent' | 'milli' (x 1/1000) | 'sd'
  low: '', high: '',                           // what the two ends of the scale mean
  source: null,                                // where it came from: { kind: 'trait', keys } | { kind: 'height' } | { kind: 'sweep' }
  v: new Float32Array(0), se: null, lo: 0, hi: 1,
};

var Tab = { current: 'stories', story: null, back_to_story: null };
var Lab = { mode: 'f4', pops: [{ ref: 'mbuti' }, { ref: 'yamnaya' }, { ref: 'britain_n' }, { ref: 'britain_beaker' }],
            result: null, reading: '', title: '', vary: null, vary_slot: 3, fst: null, busy: false, error: '' };
var TraitUI = { selected: ['lct'], multi: false, height: false, compare_groups: false };
var SweepUI = { mode: 'preset', preset: 'farmers_vs_steppe', focal: { ref: 'yamnaya' }, outgroup: 'mbuti',
                custom: [{ ref: 'anatolia_n' }, { ref: 'yamnaya' }, { ref: 'mbuti' }], spec: null, busy: false, progress: 0, done: false, error: '' };

// ---------------------------------------------------------------- small helpers

function $(id) { return document.getElementById(id); }

function esc(text) {
  return String(text).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}

// "{snp}" and "{snp|the words shown}" become glossary links.
// "[haak2015]" and "[haak2015,olalde2018]" become raised numbers that lead to the source list.
function rich(text) {
  return text.replace(/\{([a-z_0-9]+)(?:\|([^}]*))?\}/g, function (all, key, words) {
    var entry = GLOSSARY[key];
    if (!entry) return words || key;
    return '<button class="term" data-term="' + key + '">' + (words || entry.term.toLowerCase()) + '</button>';
  }).replace(/\[([a-z0-9_,]+)\]/g, function (all, keys) {
    return keys.split(',').every(function (key) { return key in Source_index; }) ? cite(keys) : all;
  });
}
function term(key, words) { return rich('{' + key + '|' + words + '}'); }

// The same text with the links taken out, for places that cannot hold them.
function plain(text) {
  return text.replace(/\{([a-z_0-9]+)(?:\|([^}]*))?\}/g, function (all, key, words) {
    return words || (GLOSSARY[key] ? GLOSSARY[key].term.toLowerCase() : key);
  }).replace(/\[([a-z0-9_,]+)\]/g, function (all, keys) {
    return keys.split(',').every(function (key) { return key in Source_index; }) ? '' : all;
  });
}

// Sources are numbered after the notes on kinds of data, in the order of the SOURCES table.
var Source_index = {};
SOURCES.forEach(function (source, position) { Source_index[source.key] = position; });

function source_number(key) { return KINDS.length + 1 + Source_index[key]; }
function source_url(source) { return source.doi ? 'https://doi.org/' + source.doi : ''; }

function cite(keys) {
  return '<sup class="fn">' + keys.split(',').map(function (key) {
    var source = SOURCES[Source_index[key]], n = source_number(key);
    return '<a href="#source_' + key + '" data-cite="' + key + '" aria-label="Source ' + n + ': ' + esc(source.who) + ', ' + source.year + '">' + n + '</a>';
  }).join(',') + '</sup>';
}

// A small raised number after a kind of data, leading to its note at the bottom of the page.
// Hovering shows the start of the note; clicking goes to it.
function note_link(kind) {
  var n = kind + 1;
  return '<sup class="fn"><a href="#note_' + n + '" data-note="' + kind + '" aria-label="Note ' + n + ': ' + esc(KINDS[kind].name) + '">' + n + '</a></sup>';
}

function number_text(n) { return Math.round(n).toLocaleString('en-US'); }

function round_years(bp) {
  if (bp >= 20000) return Math.round(bp / 1000) * 1000;
  if (bp >= 2000) return Math.round(bp / 100) * 100;
  return Math.round(bp / 10) * 10;
}
function years_ago_text(bp) {
  if (bp <= 0) return 'today';
  return number_text(round_years(bp)) + ' years ago';
}
function calendar_text(bp) {
  var year = 1950 - bp;
  if (year > 0) return Math.round(year) + ' CE';
  return number_text(round_years(1 - year)) + ' BCE';
}
function signed(x, digits) { return (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(digits); }

// Every data file comes through here, so we can say afterwards what was fetched and how big it was.
var Fetched = { bytes: 0, size: {} };     // size: path -> bytes

async function fetch_json(path) {
  var response = await fetch(path);
  if (!response.ok) throw new Error('Could not load ' + path + ' (' + response.status + ')');
  var text = await response.text();
  Fetched.size[path] = text.length;
  Fetched.bytes += text.length;
  return JSON.parse(text);
}

function bytes_text(n) {
  if (!(n >= 0)) return 'size unknown';
  return n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(1) + ' MB';
}

// "%people% people" with { people: '21,102' } becomes "21,102 people".
function fill(text, values) {
  return text.replace(/%([a-z_]+)%/g, function (all, name) { return name in values ? values[name] : all; });
}
function next_frame() { return new Promise(function (resolve) { requestAnimationFrame(resolve); }); }

// ---------------------------------------------------------------- loading people

function grow(typed, new_length, fill) {
  var bigger = new typed.constructor(new_length);
  bigger.set(typed);
  if (fill !== undefined) bigger.fill(fill, typed.length);
  return bigger;
}

function samples_add(table, dataset_number) {
  var col = {};
  table.columns.forEach(function (name, k) { col[name] = k; });
  var rows = table.rows, first = Samples.count, total = first + rows.length;

  ['lat', 'lon', 'ux', 'uy', 'uz', 'bp', 'coverage', 'height', 'screen_x', 'screen_y'].forEach(function (f) { Samples[f] = grow(Samples[f], total, NaN); });
  ['kind', 'quality', 'diploid', 'dataset', 'shown', 'bucket'].forEach(function (f) { Samples[f] = grow(Samples[f], total, 0); });
  Samples.snps = grow(Samples.snps, total, 0);
  Samples.pack = grow(Samples.pack, total, -1);
  Value.v = grow(Value.v, total, NaN);
  if (Value.se) Value.se = grow(Value.se, total, NaN);

  for (var r = 0; r < rows.length; r++) {
    var row = rows[r], i = first + r;
    Samples.id.push(row[col.id]);           Samples.group.push(row[col.group]);
    Samples.locality.push(row[col.locality].replace(/^"|"$/g, '')); Samples.country.push(row[col.country]);
    Samples.date_text.push(row[col.date]);  Samples.sex.push(row[col.sex]);
    Samples.y_hg.push(row[col.y]);          Samples.mt_hg.push(row[col.mt]);
    Samples.pub.push(row[col.pub]);         Samples.traits.push(row[col.traits]);
    Samples.genome.push(null);
    var lat = row[col.lat], lon = row[col.lon];
    if (lat !== null && lon !== null) {
      var u = unit_vector(lon, lat);
      Samples.lat[i] = lat; Samples.lon[i] = lon; Samples.ux[i] = u[0]; Samples.uy[i] = u[1]; Samples.uz[i] = u[2];
    }
    Samples.bp[i] = row[col.bp];
    Samples.kind[i] = row[col.kind];
    Samples.coverage[i] = row[col.cov] === null ? NaN : row[col.cov];
    Samples.snps[i] = row[col.snps];
    Samples.quality[i] = row[col.qc];
    Samples.diploid[i] = row[col.diploid];
    Samples.pack[i] = row[col.pack];
    Samples.height[i] = row[col.height] === null ? NaN : row[col.height];
    Samples.dataset[i] = dataset_number;
  }
  Samples.count = total;

  Groups.members = {};
  for (i = 0; i < total; i++) {
    var g = Samples.group[i];
    if (!Groups.members[g]) Groups.members[g] = [];
    Groups.members[g].push(i);
  }
  Groups.names = Object.keys(Groups.members).sort();
  return first;
}

var Dataset2_first_row = -1;

async function dataset_load(which) {
  var d = Datasets[which];
  if (d.loaded || d.loading) return;
  d.loading = true; topbar_render();
  var table = await fetch_json(d.file);
  var first = samples_add(table, which + 1);
  if (which === 1) Dataset2_first_row = first;
  d.people = table.rows.length; d.loaded = true; d.loading = false;
  value_refresh();
  topbar_render(); view_changed(); panel_render();
}

// ---------------------------------------------------------------- loading genomes

function person_has_genome_file(i) { return Samples.pack[i] >= 0 || !!Harvard.deep[i]; }

// A person without a genome in this subset is represented by a group-mate who has one.
function person_stand_in(i) {
  if (i < 0) return -1;
  if (Samples.pack[i] >= 0 || Harvard.deep[i]) return i;
  var mates = Groups.members[Samples.group[i]] || [], best = -1, best_gap = 1e18;
  for (var k = 0; k < mates.length; k++) {
    var m = mates[k];
    if (Samples.pack[m] < 0) continue;
    var gap = Math.abs(Samples.bp[m] - Samples.bp[i]);
    if (gap < best_gap) { best_gap = gap; best = m; }
  }
  return best;
}

async function pack_load(pack) {
  if (Packs.state[pack] === 2) return;
  if (Packs.state[pack] === 1) return Packs.waiting[pack];
  Packs.state[pack] = 1;
  Packs.waiting[pack] = (async function () {
    var rows = await fetch_json('data/geno/' + Panel.packs[pack]);
    var offset = pack >= Panel.packs_dataset1 ? Dataset2_first_row : 0;
    for (var k = 0; k < rows.length; k++) Samples.genome[offset + rows[k][0]] = bytes_from_base64(rows[k][1]);
    Packs.state[pack] = 2;
  })();
  return Packs.waiting[pack];
}

async function genomes_load(people) {
  var needed = {};
  for (var k = 0; k < people.length; k++) if (Samples.pack[people[k]] >= 0) needed[Samples.pack[people[k]]] = true;
  await Promise.all(Object.keys(needed).map(function (p) { return pack_load(+p); }));
}

// Every genome file for the datasets currently loaded, six at a time, reporting progress 0..1.
async function genomes_load_all(on_progress) {
  var list = [];
  for (var p = 0; p < Panel.packs.length; p++) {
    var is_second = p >= Panel.packs_dataset1;
    if (is_second && !Datasets[1].loaded) continue;
    if (Packs.state[p] !== 2) list.push(p);
  }
  var done = 0, next = 0;
  async function worker() {
    while (next < list.length) {
      var p = list[next++];
      await pack_load(p);
      done++;
      on_progress(done / list.length);
    }
  }
  var workers = [];
  for (var w = 0; w < 6; w++) workers.push(worker());
  await Promise.all(workers);
  on_progress(1);
}

// ---------------------------------------------------------------- populations
//
// A "pop" is a small description, one of:
//     { ref: 'yamnaya' }        a named reference population (deep panel available)
//     { group: 'England_N' }    every loaded genome carrying that group label
//     { person: 1234 }          one individual
// pop_counts turns any of them into allele counts on the deep or the light panel.

function pop_label(pop) {
  if (pop.ref) return Refs.by_key[pop.ref].name;
  if (pop.group) return pop.group;
  if (pop.person >= 0) return Samples.id[pop.person];
  return '?';
}
function pop_short(pop) {
  var label = pop_label(pop), cut = label.indexOf(' (');
  return cut > 0 ? label.slice(0, cut) : label;
}
function pop_same(a, b) { return a.ref === b.ref && a.group === b.group && a.person === b.person; }
function pop_is_outgroup(pop) { return pop.ref === 'chimp' || pop.ref === 'mbuti'; }

function pop_people(pop) {
  if (pop.group) return (Groups.members[pop.group] || []).filter(person_has_genome_file);
  if (pop.person >= 0) { var s = person_stand_in(pop.person); return s >= 0 ? [s] : []; }
  return [];
}

async function ref_load(key) {
  if (Refs.deep[key]) return;
  var file = await fetch_json('data/ref/' + key + '.json');
  var count = bytes_from_base64(file.count), total = bytes_from_base64(file.total);
  Refs.deep[key] = counts_from_bytes(count, total, 1);
  Refs.light[key] = counts_from_bytes(count, total, Panel.light_step);
}

// The deep panel is available for reference populations, and for a person whose whole record was fetched.
function pop_has_deep(pop) { return !!pop.ref || (pop.person >= 0 && !!Harvard.deep[pop.person]); }

async function pop_counts(pop, deep) {
  if (pop.ref) { await ref_load(pop.ref); return deep ? Refs.deep[pop.ref] : Refs.light[pop.ref]; }
  if (deep && pop_has_deep(pop)) {
    var own = counts_make(Panel.deep_snps);
    counts_add_genome(own, Harvard.deep[pop.person], Samples.diploid[pop.person]);
    return own;
  }
  var people = pop_people(pop);
  if (!people.length) throw new Error('No genomes for ' + pop_label(pop) + ' in this subset.');
  await genomes_load(people);
  var counts = counts_make(Panel.light_snps);
  for (var k = 0; k < people.length; k++) counts_add_genome(counts, Samples.genome[people[k]], Samples.diploid[people[k]]);
  return counts;
}

// ---------------------------------------------------------------- whole records, straight from Harvard Dataverse
//
// The release keeps one fixed-size record per person, so we can ask Dataverse for one person's slice
// of a 12 GB file. data/harvard.json says which file, which slice, and where this page's SNPs sit in it.

var Harvard = {
  info: null,
  deep: {},        // person -> their genome on the deep panel, packed like the light one
  facts: {},       // person -> { read, snps, bytes, ms }
  records: 0, bytes: 0,
  busy: false, error: '',
  release: null,   // the newest release, once asked for: { tag, version, date, is_newer }
};

async function harvard_info() {
  if (!Harvard.info) {
    var info = await fetch_json('data/harvard.json');
    info.files.forEach(function (file) { file.deep = varint_deltas_decode(bytes_from_base64(file.deep_index)); });
    Harvard.info = info;
  }
  return Harvard.info;
}

async function harvard_request(url, options) {
  try { return await fetch(url, options); }
  catch (error) { throw new Error(PANEL_TEXT.harvard_blocked); }
}

async function harvard_fetch(person) {
  if (Harvard.deep[person]) return;
  var info = await harvard_info();
  var second = Samples.dataset[person] === 2;
  var file = info.files[second ? 1 : 0], row = file.rows[person - (second ? Dataset2_first_row : 0)];
  var start = info.header_bytes + file.record_bytes * row, started = performance.now();

  var response = await harvard_request(info.host + '/api/access/datafile/' + file.file_id,
                                       { headers: { Range: 'bytes=' + start + '-' + (start + file.record_bytes - 1) } });
  var whole_file = +((response.headers.get('content-range') || '').split('/')[1] || file.file_bytes);
  if (response.status !== 206 || whole_file !== file.file_bytes) {
    if (response.body) response.body.cancel();          // never read a reply that is not the slice we asked for
    throw new Error(PANEL_TEXT.harvard_changed);
  }
  var record = new Uint8Array(await response.arrayBuffer());
  if (record.length !== file.record_bytes) throw new Error(PANEL_TEXT.harvard_changed);

  var read = 0;
  for (var s = 0; s < file.snps; s++) if (record_genotype(record, s) !== 3) read++;
  Harvard.deep[person] = record_to_packed(record, file.deep, 1);
  Samples.genome[person] = record_to_packed(record, file.deep, Panel.light_step);
  Harvard.facts[person] = { read: read, snps: file.snps, bytes: record.length, file_bytes: file.file_bytes, ms: performance.now() - started };
  Harvard.records++; Harvard.bytes += record.length;
}

// Ask Dataverse which release is the newest. The release's name is the start of its file names: "v66.p1_...".
async function harvard_release() {
  var info = await harvard_info();
  var response = await harvard_request(info.host + '/api/datasets/:persistentId/?persistentId=' + info.dataset);
  if (!response.ok) throw new Error(PANEL_TEXT.harvard_blocked);
  var version = (await response.json()).data.latestVersion, tally = {}, tag = '?';
  version.files.forEach(function (f) {
    var m = /^(v\d+(?:\.[A-Za-z0-9]+)*)_/.exec(f.dataFile.filename);
    if (m) { tally[m[1]] = (tally[m[1]] || 0) + 1; if (tag === '?' || tally[m[1]] > tally[tag]) tag = m[1]; }
  });
  var number = version.versionNumber + '.' + version.versionMinorNumber;
  Harvard.release = { tag: tag, version: number, date: (version.releaseTime || '').slice(0, 10),
                      is_newer: tag !== Panel.release_tag || number !== Panel.source_version };
}

// ---------------------------------------------------------------- traits

var Trait_index = {};      // trait key -> position in each person's trait string

// Copies of the tracked version as a fraction: 0, 0.5 or 1. NaN when not read.
function trait_fraction(person, trait_position) {
  var c = Samples.traits[person].charCodeAt(trait_position);
  if (c === 45) return NaN;                 // '-'
  return (c - 48) / 2;
}

// Frequency of a trait version among a list of people: { freq, chromosomes }.
function trait_frequency(people, trait_position) {
  var have = 0, total = 0;
  for (var k = 0; k < people.length; k++) {
    var f = trait_fraction(people[k], trait_position);
    if (f !== f) continue;
    if (Samples.diploid[people[k]]) { have += f * 2; total += 2; }
    else { have += f; total += 1; }
  }
  return { freq: total ? have / total : NaN, chromosomes: total };
}

function ref_people(key) {
  var out = [], labels = Refs.by_key[key].groups;
  for (var g = 0; g < labels.length; g++) {
    var members = Groups.members[labels[g]] || [];
    for (var k = 0; k < members.length; k++) out.push(members[k]);
  }
  return out;
}

// ---------------------------------------------------------------- regions

function region_by_name(name) {
  for (var k = 0; k < REGIONS.length; k++) if (REGIONS[k].name === name) return REGIONS[k];
  return null;
}
function in_region(person, region) {
  if (!region) return true;
  if (Samples.ux[person] !== Samples.ux[person]) return false;
  var c = region._unit || (region._unit = unit_vector(region.lon, region.lat));
  return distance_km(Samples.ux[person], Samples.uy[person], Samples.uz[person], c[0], c[1], c[2]) <= region.km;
}
