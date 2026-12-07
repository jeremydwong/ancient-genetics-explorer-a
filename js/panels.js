// panels.js
//
// The right-hand side of the page. Each tab is one function that returns HTML for the
// current state. Buttons carry data-action attributes; main.js routes them to the
// functions here. After any change we simply render the tab again.

// ---------------------------------------------------------------- the frame around every tab

var TAB_HTML = {};        // tab key -> function returning that tab's HTML; filled in below

function panel_render() {
  $('tabs').innerHTML = TABS.map(function (tab) {
    return '<button role="tab" aria-selected="' + (tab.key === Tab.current) + '" data-action="tab" data-tab="' + tab.key + '">' + tab.name + '</button>';
  }).join('');
  $('picked').innerHTML = picked_slot_html('a', 'A') + picked_slot_html('b', 'B');
  $('tab_body').innerHTML = TAB_HTML[Tab.current]();
  chart_time_draw();
}

function tab_open(key) {
  if (Tab.current !== key) { Tab.current = key; $('tab_body').scrollTop = 0; }
  if (location.hash !== '#' + key) history.replaceState(null, '', '#' + key);
  if (key === 'experiments' && !Lab.result && !Lab.busy && !Lab.error) lab_run(); else panel_render();
}

function picked_slot_html(slot, letter) {
  var i = Picked[slot];
  var who = i < 0 ? 'Slot ' + letter + ' is empty' : Samples.id[i];
  var what = i < 0 ? (Picked.armed === slot ? 'your next click on the globe goes here' : 'click here, then a dot') : Samples.group[i] + ' · ' + years_ago_text(Samples.bp[i]);
  return '<button class="' + (Picked.armed === slot ? 'armed' : '') + '" data-action="arm" data-slot="' + slot + '" title="Select slot ' + letter + '">' +
         '<span class="badge ' + slot + '">' + letter + '</span><span class="who">' + esc(who) + '</span><span class="what">' + esc(what) + '</span></button>';
}

function back_link_html() {
  if (!Tab.back_to_story) return '';
  var story = story_by_key(Tab.back_to_story);
  return '<p><button class="btn quiet" data-action="back-to-story">← Back to “' + esc(story.title) + '”</button></p>';
}

function person_pick(i) {
  site_list_hide();
  Picked[Picked.armed] = i;
  Picked.armed = Picked.armed === 'a' ? 'b' : 'a';
  if (Tab.current === 'glossary' || (Tab.current === 'stories' && !Tab.story)) Tab.current = 'explore';
  if (Lab.result === null && Tab.current === 'experiments') lab_run(); else panel_render();
  redraw();
}

// ---------------------------------------------------------------- the Value: one number per person

function value_begin(settings) {
  Value.active = true;
  Value.title = settings.title; Value.scale = settings.scale; Value.format = settings.format;
  Value.low = settings.low || ''; Value.high = settings.high || '';
  Value.source = settings.source;
  Value.v = new Float32Array(Samples.count).fill(NaN);
  Value.se = new Float32Array(Samples.count).fill(NaN);
}

function value_clear() {
  Value.active = false; Value.source = null;
  View.color = 'kind';
  view_changed(); panel_render();
}

// Values that come straight from the sample table are refilled whenever people are added.
function value_fill() {
  var source = Value.source, i, k;
  if (!Value.active || !source) return;
  if (source.kind === 'height') {
    for (i = 0; i < Samples.count; i++) Value.v[i] = Samples.height[i];
  } else if (source.kind === 'trait') {
    var positions = source.keys.map(function (key) { return Trait_index[key]; });
    for (i = 0; i < Samples.count; i++) {
      var sum = 0, read = 0;
      for (k = 0; k < positions.length; k++) {
        var f = trait_fraction(i, positions[k]);
        if (f === f) { sum += f; read++; }
      }
      Value.v[i] = read ? sum / read : NaN;
    }
  }
}

function value_show() {
  value_fill(); value_refresh();
  View.color = 'value';
  view_changed();
}

function value_number_text(v, is_error) {
  if (v !== v) return 'no data';
  if (Value.format === 'percent') return (v * 100).toFixed(v > 0 && v < 0.1 ? 1 : 0) + '%';
  if (Value.format === 'milli') return is_error ? (v * 1000).toFixed(2) : signed(v * 1000, 2);
  return is_error ? v.toFixed(2) : signed(v, 2);
}

function value_text(i) {
  var v = Value.v[i];
  if (v !== v) return 'not read in this person';
  if (Value.scale === 'carrier') return genotype_text(i, v);
  var text = value_number_text(v);
  if (Value.se && Value.se[i] === Value.se[i]) text += ' ± ' + value_number_text(Value.se[i], true);
  return Value.title + ': ' + text;
}

// How we say what one person carries at one variant.
function genotype_text(person, fraction) {
  if (fraction !== fraction) return 'not read';
  if (Samples.diploid[person]) return (fraction * 2) + ' of 2 copies';
  return fraction > 0 ? 'seen (1 read)' : 'not seen (1 read)';
}

// ---------------------------------------------------------------- regions

function region_select_html() {
  var current = View.region ? View.region.name : 'Whole world';
  var html = '<label class="note">Region for the chart <select data-change="region">';
  REGIONS.forEach(function (r) { html += '<option' + (r.name === current ? ' selected' : '') + '>' + esc(r.name) + '</option>'; });
  ['a', 'b'].forEach(function (slot) {
    if (Picked[slot] < 0 || Samples.lat[Picked[slot]] !== Samples.lat[Picked[slot]]) return;
    var name = 'Within 1,000 km of ' + slot.toUpperCase();
    html += '<option' + (name === current ? ' selected' : '') + ' value="near:' + slot + '">' + name + '</option>';
  });
  return html + '</select></label>';
}

function region_set(region, fly) {
  View.region = region;
  if (fly && region) globe_fly_to(region.lon, region.lat, Math.max(1, Math.min(7, 0.9 / Math.sin(Math.min(1.5, region.km / EARTH_RADIUS_KM)))));
  redraw();
}

function region_from_choice(choice) {
  if (choice.indexOf('near:') === 0) {
    var slot = choice.slice(5), i = Picked[slot];
    return { name: 'Within 1,000 km of ' + slot.toUpperCase(), lon: Samples.lon[i], lat: Samples.lat[i], km: 1000 };
  }
  return region_by_name(choice);
}

// ---------------------------------------------------------------- choosing a population
//
// One chooser serves the lab and the sweeps. A choice is written into the <select> as text:
//     ref:yamnaya     person:1234     group:England_N     custom

function pop_from_choice(choice) {
  var cut = choice.indexOf(':'), kind = choice.slice(0, cut), rest = choice.slice(cut + 1);
  if (kind === 'ref') return { ref: rest };
  if (kind === 'person') return { person: +rest };
  if (kind === 'group') return { group: rest };
  return { group: '' };                       // "custom": the text box fills it in
}

function pop_choice(pop) {
  if (pop.ref) return 'ref:' + pop.ref;
  if (pop.person >= 0) return 'person:' + pop.person;
  var is_pick = (Picked.a >= 0 && Samples.group[Picked.a] === pop.group) || (Picked.b >= 0 && Samples.group[Picked.b] === pop.group);
  return is_pick ? 'group:' + pop.group : 'custom';
}

function pop_select_html(owner, slot, pop) {
  var current = pop_choice(pop), listed = false;
  function option(value, label) {
    if (value === current) listed = true;
    return '<option value="' + esc(value) + '"' + (value === current ? ' selected' : '') + '>' + esc(label) + '</option>';
  }
  var living = '', ancient = '', picks = '';
  Panel.refs.forEach(function (ref) {
    var line = option('ref:' + ref.key, ref.name);
    if (ref.bp === 0) living += line; else ancient += line;
  });
  ['a', 'b'].forEach(function (s) {
    var i = Picked[s];
    if (i < 0) return;
    picks += option('person:' + i, 'Person ' + s.toUpperCase() + ': ' + Samples.id[i]);
    picks += option('group:' + Samples.group[i], 'Group of ' + s.toUpperCase() + ': ' + Samples.group[i]);
  });
  if (pop.person >= 0 && !listed) picks += option('person:' + pop.person, 'Person: ' + Samples.id[pop.person]);
  picks += option('custom', 'Another group…');

  var html = '<select data-change="pop" data-owner="' + owner + '" data-slot="' + slot + '">' +
             '<optgroup label="Living populations">' + living + '</optgroup>' +
             '<optgroup label="Ancient populations">' + ancient + '</optgroup>' +
             '<optgroup label="From the globe">' + picks + '</optgroup></select>';
  if (current === 'custom') {
    html += '<input list="group_names" placeholder="Type a group label, e.g. England_BellBeaker" value="' + esc(pop.group) + '" data-change="pop-custom" data-owner="' + owner + '" data-slot="' + slot + '">';
  }
  return html;
}

// Every group label that has at least one genome in the subset, for the text box to suggest.
function group_datalist_html() {
  var html = '<datalist id="group_names">';
  Groups.names.forEach(function (name) {
    var genomes = Groups.members[name].filter(person_has_genome_file).length;
    if (genomes) html += '<option value="' + esc(name) + '">' + genomes + ' genomes</option>';
  });
  return html + '</datalist>';
}

function pop_slot_set(owner, slot, pop) {
  if (owner === 'lab') { Lab.pops[slot] = pop; Lab.title = ''; Lab.reading = ''; Lab.vary = null; lab_run(); }
  else if (owner === 'sweep') { SweepUI.custom[slot] = pop; SweepUI.done = false; panel_render(); }
  else if (owner === 'focal') { SweepUI.focal = pop; SweepUI.done = false; panel_render(); }
}

function pop_note(pop) {
  if (pop.ref) return Refs.by_key[pop.ref].note;
  if (pop.group) return pop_people(pop).length + ' genomes with this label in the subset';
  if (pop.person >= 0) return Samples.group[pop.person] + ', ' + years_ago_text(Samples.bp[pop.person]);
  return '';
}

// ---------------------------------------------------------------- tab: stories

function story_by_key(key) {
  for (var k = 0; k < STORIES.length; k++) if (STORIES[k].key === key) return STORIES[k];
  return null;
}

TAB_HTML.stories = function () {
  var story = Tab.story ? story_by_key(Tab.story) : null;
  if (!story) {
    return '<h2>What old bones say</h2><p class="lede">' + PANEL_TEXT.stories + '</p>' +
      STORIES.map(function (s) {
        return '<button class="story" data-action="story-open" data-story="' + s.key + '"><b>' + esc(s.title) + '</b><span>' + esc(s.lede) + '</span></button>';
      }).join('') +
      '<p class="note">Or explore freely: spin the globe, drag the time bar, click any dot. Dotted words such as ' + term('ancient_dna', 'ancient DNA') + ' open a definition.</p>';
  }
  var index = STORIES.indexOf(story), next = STORIES[(index + 1) % STORIES.length];
  return '<p><button class="btn quiet" data-action="story-close">← All stories</button></p>' +
    '<h2>' + esc(story.title) + '</h2><p class="lede">' + esc(story.lede) + '</p>' +
    '<div class="read">' + story.text.map(function (p) { return '<p>' + rich(p) + '</p>'; }).join('') + '</div>' +
    '<div class="steps">' + story.steps.map(function (step, k) {
      return '<button class="btn" data-action="story-step" data-story="' + story.key + '" data-step="' + k + '">' + esc(step.label) + '</button>';
    }).join('') + '</div>' +
    '<h3>Next</h3><button class="story" data-action="story-open" data-story="' + next.key + '"><b>' + esc(next.title) + '</b><span>' + esc(next.lede) + '</span></button>';
};

// A story step is data (see content.js). This is the one place that acts on it.
function story_step_run(story_key, step_index) {
  var step = story_by_key(story_key).steps[step_index];
  Tab.back_to_story = story_key;
  View.playing = false;
  if (step.time) time_set(step.time[0], step.time[1]);
  if (step.view) globe_fly_to(step.view.lon, step.view.lat, step.view.zoom);
  if (step.color) { View.color = step.color; view_changed(); }
  if (step.region) region_set(region_by_name(step.region), !step.view);

  if (step.experiment) { lab_preset(step.experiment); tab_open('experiments'); }
  else if (step.vary) { lab_preset(step.vary); tab_open('experiments'); lab_vary('living'); }
  else if (step.fst) { tab_open('experiments'); lab_fst_run(step.fst); }
  else if (step.sweep) { SweepUI.mode = 'preset'; SweepUI.preset = step.sweep; tab_open('sweep'); sweep_run(); }
  else if (step.trait) { TraitUI.selected = [step.trait]; TraitUI.multi = false; TraitUI.height = false; trait_show(); tab_open('traits'); }
  else if (step.height) { TraitUI.height = true; trait_show(); tab_open('traits'); }
  else { Tab.back_to_story = null; panel_render(); }
}

// ---------------------------------------------------------------- tab: compare A and B

var Compare = { key: '', busy: false, pair: null, groups: null, error: '', packs: [], deep: false };    // packs: { pack, was_here } for A's and B's genomes

function person_card_html(slot, letter) {
  var i = Picked[slot];
  if (i < 0) return '<div class="card"><div class="head"><span class="badge ' + slot + '">' + letter + '</span><span class="note">Empty. Click a dot on the globe.</span></div></div>';
  var kind = KINDS[Samples.kind[i]], stand_in = person_stand_in(i);
  var coverage = Samples.coverage[i] === Samples.coverage[i] ? Samples.coverage[i].toFixed(Samples.coverage[i] < 1 ? 2 : 1) + '×' : 'not reported';
  var place = [Samples.locality[i], Samples.country[i]].filter(Boolean).join(', ');
  var doi = Pubs[Samples.pub[i]];
  var facts = [
    [term('population', 'Group label'), esc(Samples.group[i])],
    ['Found', esc(place || 'unknown')],
    [term('bp', 'Lived'), years_ago_text(Samples.bp[i]) + (Samples.bp[i] > 0 ? ' <span class="note">(' + esc(Samples.date_text[i]) + ')</span>' : '')],
    ['Data', term(kind.term, kind.name) + note_link(Samples.kind[i]) + (Samples.diploid[i] ? ', ' + term('diploid', 'both copies read') : ', ' + term('pseudo_haploid', 'one read per position'))],
    [term('coverage', 'Read depth'), coverage + ' · ' + number_text(Samples.snps[i]) + ' ' + term('snp', 'SNPs') + ' read'],
    ['Sex', Samples.sex[i] === 'M' ? 'male' : Samples.sex[i] === 'F' ? 'female' : 'undetermined'],
    [term('haplogroup', 'Haplogroups'), (Samples.y_hg[i] ? 'Y: ' + esc(Samples.y_hg[i]) + ' · ' : '') + (Samples.mt_hg[i] ? 'mt: ' + esc(Samples.mt_hg[i]) : 'mt: not reported')],
    ['Quality', ['passes all checks', 'provisional', 'questionable: treat with care'][Samples.quality[i]]],
    ['Source', doi ? '<a href="' + esc(doi.trim()) + '" target="_blank" rel="noopener">' + esc(Samples.pub[i]) + '</a>' : esc(Samples.pub[i] || 'unpublished')],
  ];
  if (Samples.height[i] === Samples.height[i]) facts.push([term('polygenic', 'Height score'), signed(Samples.height[i], 2)]);
  var from_harvard = Harvard.facts[i];
  if (from_harvard) facts.push(['From Harvard', fill(PANEL_TEXT.harvard_fact, {
    read: number_text(from_harvard.read), snps: number_text(from_harvard.snps), share: Math.round(100 * from_harvard.read / from_harvard.snps) + '%',
    bytes: bytes_text(from_harvard.bytes), seconds: (from_harvard.ms / 1000).toFixed(1) })]);

  var note = '';
  if (stand_in < 0) note = '<p class="warn">No genome-wide data for this person or their group in the subset, so genome comparisons are unavailable. Trait variants still work.</p>';
  else if (stand_in !== i) note = '<p class="note">' + rich(PANEL_TEXT.subset).replace('{stand_in}', '<span class="mono">' + esc(Samples.id[stand_in]) + '</span>') + '</p>';

  return '<div class="card"><div class="head"><span class="badge ' + slot + '">' + letter + '</span><span class="id">' + esc(Samples.id[i]) + '</span></div>' +
    '<dl class="facts">' + facts.map(function (f) { return '<dt>' + f[0] + '</dt><dd>' + f[1] + '</dd>'; }).join('') + '</dl>' + note +
    '<div class="flow" style="margin-top:8px">' +
      '<button class="mini" data-action="fly-person" data-slot="' + slot + '">Show on globe</button>' +
      (stand_in >= 0 ? '<button class="mini" data-action="sweep-closest" data-slot="' + slot + '">Who is closest to ' + letter + '?</button>' : '') +
      (from_harvard ? '' : '<button class="mini" data-action="harvard-fetch" data-slot="' + slot + '"' + (Harvard.busy ? ' disabled' : '') + '>' + PANEL_TEXT.harvard_button + '</button>') +
      '<button class="mini" data-action="pick-clear" data-slot="' + slot + '">Clear</button></div></div>';
}

// Runs in the background the first time a new pair is shown, then re-renders.
async function compare_run() {
  var key = compare_key();
  Compare.key = key; Compare.busy = true; Compare.pair = null; Compare.groups = null; Compare.error = ''; Compare.packs = []; Compare.deep = false;
  try {
    var a = person_stand_in(Picked.a), b = person_stand_in(Picked.b);
    if (a >= 0 && b >= 0 && a !== b) {
      [a, b].forEach(function (person) {
        var pack = Samples.pack[person];
        if (pack < 0 || Harvard.deep[person]) return;      // this genome did not come from one of the site's files
        if (!Compare.packs.some(function (p) { return p.pack === pack; })) Compare.packs.push({ pack: pack, was_here: Packs.state[pack] === 2 });
      });
      await genomes_load([a, b]);
      Compare.deep = !!(Harvard.deep[a] && Harvard.deep[b]);
      Compare.pair = Compare.deep ? pair_mismatch(Harvard.deep[a], Harvard.deep[b], Panel.deep_snps)
                                  : pair_mismatch(Samples.genome[a], Samples.genome[b], Panel.light_snps);
    }
    var group_a = Samples.group[Picked.a], group_b = Samples.group[Picked.b];
    if (group_a !== group_b && pop_people({ group: group_a }).length && pop_people({ group: group_b }).length) {
      var counts_a = await pop_counts({ group: group_a }, false), counts_b = await pop_counts({ group: group_b }, false);
      var fst = stat_fst(counts_a, counts_b, Blocks.light, Blocks.count);
      if (fst.snps >= 2000 && fst.se === fst.se) Compare.groups = fst;
    }
  } catch (error) { Compare.error = error.message; }
  if (Compare.key !== key) return;
  Compare.busy = false;
  if (Tab.current === 'explore') panel_render();
}

// A comparison is redone when either person changes, or when a whole record arrives from Harvard.
function compare_key() { return Picked.a + ':' + Picked.b + ':' + Harvard.records; }

async function harvard_fetch_slots(slots) {
  Harvard.busy = true; Harvard.error = '';
  panel_render();
  try { for (var k = 0; k < slots.length; k++) if (Picked[slots[k]] >= 0) await harvard_fetch(Picked[slots[k]]); }
  catch (error) { Harvard.error = error.message; }
  Harvard.busy = false;
  panel_render();
}

async function harvard_release_ask() {
  Harvard.busy = true; Harvard.error = '';
  panel_render();
  try { await harvard_release(); }
  catch (error) { Harvard.error = error.message; }
  Harvard.busy = false;
  panel_render();
}

// The offer to fetch both whole records, its progress, its failure, or what it achieved.
function harvard_offer_html() {
  var have_a = !!Harvard.deep[Picked.a], have_b = !!Harvard.deep[Picked.b];
  var numbers = { snps: number_text(Panel.light_snps), deep: number_text(Panel.deep_snps) };
  if (Harvard.busy) return '<p class="note">' + PANEL_TEXT.harvard_busy + '</p>';
  var html = Harvard.error ? '<p class="warn">' + esc(Harvard.error) + '</p>' : '';
  if (have_a && have_b) return html + '<p class="note">' + fill(PANEL_TEXT.harvard_done, numbers) + '</p>';
  return html + '<p class="note">' + fill(PANEL_TEXT.harvard_why, numbers) + '</p>' +
         '<p><button class="btn" data-action="harvard-fetch" data-slot="both">' + PANEL_TEXT.harvard_both + '</button></p>';
}

function compare_html() {
  var a = Picked.a, b = Picked.b;
  if (Compare.key !== compare_key()) { compare_run(); }
  var html = '<h3>How different are their genomes?</h3>';
  if (Compare.busy) return html + '<p class="note">Fetching their genomes' + (Compare.packs.length ? ': ' + Compare.packs.map(function (p) { return Panel.packs[p.pack]; }).join(', ') : '') + '…</p>';
  if (Compare.error) return html + '<p class="warn">' + esc(Compare.error) + '</p>';

  if (Compare.pair && Compare.pair.sites >= 300) {
    var rows = Panel.distance_scale.map(function (d) { return { name: d.label, value: d.value, se: 0, text: (d.value * 100).toFixed(1) + '%' }; });
    rows.push({ name: 'A and B', value: Compare.pair.rate, se: Math.sqrt(0.25 / Compare.pair.sites), text: (Compare.pair.rate * 100).toFixed(1) + '%', sig: true });
    rows.sort(function (x, y) { return x.value - y.value; });
    html += '<div class="result"><div class="formula">mismatch rate over ' + number_text(Compare.pair.sites) + ' SNPs both were read at</div>' +
            '<div class="big">' + (Compare.pair.rate * 100).toFixed(1) + '% <small>± ' + (Math.sqrt(0.25 / Compare.pair.sites) * 100).toFixed(1) + ' of sampled alleles differ</small></div></div>' +
            bars_whisker_html(rows) + '<p class="note" style="margin-top:6px">' + rich(PANEL_TEXT.explore_pair) + '</p>';
  } else if (a === b || person_stand_in(a) === person_stand_in(b)) {
    html += '<p class="note">A and B are the same genome here. Pick a different person for one of them.</p>';
  } else {
    html += '<p class="note">Too few positions were read in both people to compare them directly.</p>';
  }

  if (Compare.groups) {
    var f = Compare.groups, nearest = FST_SCALE[0];
    FST_SCALE.forEach(function (s) { if (Math.abs(s.value - f.value) < Math.abs(nearest.value - f.value)) nearest = s; });
    html += '<h3>And their groups?</h3><div class="result"><div class="formula">' + term('fst', 'FST') + '(' + esc(Samples.group[a]) + ', ' + esc(Samples.group[b]) + ')</div>' +
            '<div class="big">' + f.value.toFixed(3) + ' <small>± ' + f.se.toFixed(3) + '</small></div>' +
            '<p class="note">For scale, ' + esc(nearest.label) + ' today: ' + nearest.value.toFixed(3) + '.</p></div>';
  }
  html += harvard_offer_html();
  html += compare_source_html();
  html += '<p><button class="btn" data-action="lab-use-picks">Test A and B in an experiment →</button></p>';
  return html;
}

// Which of the things on screen were already in the browser, which were fetched for this pair,
// which were computed here, and which are not on the site at all.
function compare_source_html() {
  var genomes = 0, table_bytes = 0, k;
  for (k = 0; k < Samples.count; k++) if (Samples.pack[k] >= 0) genomes++;
  Datasets.forEach(function (d) { if (d.loaded) table_bytes += Fetched.size[d.file] || 0; });

  var steps = [fill(PANEL_TEXT.source_record, { people: number_text(Samples.count), table_size: bytes_text(table_bytes) })];
  if (Compare.packs.length) {
    var files = Compare.packs.map(function (p) {
      var name = Panel.packs[p.pack];
      return 'the file <span class="mono">' + esc(name) + '</span> (' + bytes_text(Fetched.size['data/geno/' + name]) + ', ' +
             (p.was_here ? 'already here from earlier' : 'fetched for this comparison') + ')';
    }).join(' and ');
    var genome = fill(PANEL_TEXT.source_genome, { snps: number_text(Panel.light_snps), genome_size: bytes_text(Panel.light_snps / 4), packs: files });
    ['a', 'b'].forEach(function (slot) {
      var person = Picked[slot], stand_in = person_stand_in(person);
      if (stand_in >= 0 && stand_in !== person) genome += ' ' + fill(PANEL_TEXT.source_stand_in, {
        id: '<span class="mono">' + esc(Samples.id[person]) + '</span>', carried: number_text(genomes), stand_in: '<span class="mono">' + esc(Samples.id[stand_in]) + '</span>' });
    });
    steps.push(genome);
  }
  var from_harvard = ['a', 'b'].filter(function (slot) { return Harvard.facts[Picked[slot]]; });
  if (from_harvard.length) {
    var first = Harvard.facts[Picked[from_harvard[0]]];
    steps.push(fill(PANEL_TEXT.source_harvard, {
      who: from_harvard.map(function (slot) { var f = Harvard.facts[Picked[slot]]; return '<span class="mono">' + esc(Samples.id[Picked[slot]]) + '</span> (' + bytes_text(f.bytes) + ')'; }).join(' and '),
      file_size: (first.file_bytes / 1e9).toFixed(1) + ' GB', snps: number_text(first.snps), deep: number_text(Panel.deep_snps) }));
  }
  if (Compare.pair && Compare.pair.sites >= 300) {
    steps.push(fill(PANEL_TEXT.source_compute, { sites: number_text(Compare.pair.sites) }));
    steps.push(PANEL_TEXT.source_ready);
  }
  if (Compare.groups) steps.push(PANEL_TEXT.source_groups);
  steps.push(PANEL_TEXT.source_absent);

  return '<details class="source" open><summary>' + PANEL_TEXT.source_title + '</summary><ol>' +
         steps.map(function (step) { return '<li>' + rich(step) + '</li>'; }).join('') + '</ol>' +
         '<p class="note">' + data_ledger_text() + '</p></details>';
}

function release_ask_html() {
  if (Harvard.busy) return '<p class="note">' + PANEL_TEXT.harvard_busy + '</p>';
  var html = Harvard.error ? '<p class="warn">' + esc(Harvard.error) + '</p>' : '';
  if (Harvard.release) html += '<p class="note">' + esc(fill(Harvard.release.is_newer ? PANEL_TEXT.release_newer : PANEL_TEXT.release_same, Harvard.release)) + '</p>';
  return html + '<p><button class="mini" data-action="harvard-release">' + PANEL_TEXT.release_button + '</button></p>';
}

// One line on what this tab holds right now.
function data_ledger_text() {
  var genomes = 0, packs_loaded = 0, k;
  for (k = 0; k < Samples.count; k++) if (Samples.genome[k]) genomes++;
  for (k = 0; k < Packs.state.length; k++) if (Packs.state[k] === 2) packs_loaded++;
  return fill(PANEL_TEXT.data_ledger, {
    people: number_text(Samples.count), packs_loaded: packs_loaded, packs_total: Panel.packs.length, genomes: number_text(genomes),
    refs_loaded: Object.keys(Refs.deep).length, refs_total: Panel.refs.length, fetched: bytes_text(Fetched.bytes),
    harvard: Harvard.records ? fill(PANEL_TEXT.data_ledger_harvard, { records: Harvard.records, bytes: bytes_text(Harvard.bytes) }) : '' });
}

function trait_compare_html() {
  var a = Picked.a, b = Picked.b, by_group = TraitUI.compare_groups;
  var group_a = Groups.members[Samples.group[a]], group_b = Groups.members[Samples.group[b]];
  var html = '<h3>Trait variants: same or different?</h3><div class="flow" style="margin-bottom:6px">' +
    '<button class="mini" aria-pressed="' + !by_group + '" data-action="trait-compare" data-groups="0">The two people</button>' +
    '<button class="mini" aria-pressed="' + by_group + '" data-action="trait-compare" data-groups="1">Their groups (' + group_a.length + ' and ' + group_b.length + ' people)</button></div>' +
    '<div class="scroll-x"><table class="grid"><tr><th>Variant</th><th>A</th><th>B</th><th></th></tr>';

  Panel.traits.forEach(function (trait, position) {
    var cell_a, cell_b, verdict = '', css = 'cell-same';
    if (by_group) {
      var fa = trait_frequency(group_a, position), fb = trait_frequency(group_b, position);
      cell_a = fa.chromosomes ? Math.round(fa.freq * 100) + '%' : '–';
      cell_b = fb.chromosomes ? Math.round(fb.freq * 100) + '%' : '–';
      if (fa.chromosomes >= 4 && fb.chromosomes >= 4) {
        var gap = Math.abs(fa.freq - fb.freq);
        verdict = gap >= 0.3 ? 'different' : gap <= 0.1 ? 'similar' : '';
        if (gap >= 0.3) css = 'cell-diff';
      }
    } else {
      var va = trait_fraction(a, position), vb = trait_fraction(b, position);
      cell_a = va === va ? (Samples.diploid[a] ? va * 2 + '/2' : va > 0 ? 'yes' : 'no') : '–';
      cell_b = vb === vb ? (Samples.diploid[b] ? vb * 2 + '/2' : vb > 0 ? 'yes' : 'no') : '–';
      if (va === va && vb === vb) {
        var differ = (va > 0) !== (vb > 0);
        verdict = differ ? 'different' : 'same';
        if (differ) css = 'cell-diff';
      }
    }
    html += '<tr><td><button class="term" data-action="trait" data-key="' + trait.key + '" data-open="1" title="' + esc(trait.text) + '">' + esc(trait.name) + '</button></td>' +
            '<td>' + cell_a + '</td><td>' + cell_b + '</td><td class="' + css + '">' + verdict + '</td></tr>';
  });
  html += '</table></div><p class="note" style="margin-top:6px">' +
    (by_group ? 'Share of chromosomes in each group carrying the tracked version. A dash means too little data.'
              : 'Whether each person carries the tracked version. "1/2" is one of two copies in a ' + term('diploid', 'complete genome') + '; "yes" or "no" is a single read from a ' + term('pseudo_haploid', 'thinly read genome') + ', which cannot show the second copy. A dash means not read.') +
    ' Click a name to map it.</p>';
  return html;
}

TAB_HTML.explore = function () {
  var html = '<h2>Compare two people</h2>';
  if (Picked.a < 0 && Picked.b < 0) return html + '<p class="lede">' + PANEL_TEXT.explore_empty + '</p>';
  html += person_card_html('a', 'A') + person_card_html('b', 'B');
  if (Picked.a < 0 || Picked.b < 0) return html + '<p class="note">Pick a second person to compare them.</p>';
  return html + compare_html() + trait_compare_html();
};

// ---------------------------------------------------------------- tab: experiments

function lab_mode() {
  for (var k = 0; k < LAB_MODES.length; k++) if (LAB_MODES[k].key === Lab.mode) return LAB_MODES[k];
  return LAB_MODES[0];
}
function experiment_by_key(key) {
  for (var k = 0; k < EXPERIMENTS.length; k++) if (EXPERIMENTS[k].key === key) return EXPERIMENTS[k];
  return null;
}

function lab_preset(key) {
  var preset = experiment_by_key(key);
  Lab.mode = preset.mode;
  preset.pops.forEach(function (ref, k) { Lab.pops[k] = { ref: ref }; });
  Lab.fst = null; Lab.vary = null; Lab.vary_slot = lab_mode().vary;
  Lab.title = preset.title; Lab.reading = preset.reading;
  lab_run();
}

var Lab_run_id = 0;

async function lab_run() {
  var mode = lab_mode(), pops = Lab.pops.slice(0, mode.slots.length), id = ++Lab_run_id;
  Lab.busy = true; Lab.error = ''; Lab.result = null;
  panel_render();
  try {
    for (var k = 0; k < pops.length; k++) {
      if (pops[k].group === '') throw new Error('Type a group label for slot ' + mode.slots[k] + '.');
      for (var j = 0; j < k; j++) if (pop_same(pops[j], pops[k])) throw new Error('Slots ' + mode.slots[j] + ' and ' + mode.slots[k] + ' hold the same population. Each slot needs a different one.');
    }
    var deep = pops.every(pop_has_deep), counts = [];
    for (k = 0; k < pops.length; k++) counts.push(await pop_counts(pops[k], deep));
    var result = lab_stat(mode.key, counts, deep);
    if (!(result.snps >= 500) || result.se !== result.se) {
      throw new Error(mode.key === 'f4' ? 'Too few SNPs are read in all four to give an answer.'
        : 'Too few usable SNPs. ' + (mode.key === 'f3' ? 'Slot C' : 'Each side') + ' needs at least two chromosomes: a group, or a complete genome, not a single thinly read person.');
    }
    result.deep = deep;
    if (id === Lab_run_id) Lab.result = result;
  } catch (error) {
    if (id === Lab_run_id) Lab.error = error.message;
  }
  if (id !== Lab_run_id) return;
  Lab.busy = false;
  panel_render();
}

function lab_stat(mode_key, counts, deep) {
  var blocks = deep ? Blocks.deep : Blocks.light;
  if (mode_key === 'f4') return stat_f4(counts[0], counts[1], counts[2], counts[3], blocks, Blocks.count);
  if (mode_key === 'f3') return stat_f3(counts[0], counts[1], counts[2], blocks, Blocks.count);
  return stat_fst(counts[0], counts[1], blocks, Blocks.count);
}

// Plain-language reading of a result. Returns { verdict, strong, text }.
function lab_reading(mode_key, pops, result) {
  var name = pops.map(pop_short), z = result.z;
  if (mode_key === 'fst') {
    var nearest = FST_SCALE[0];
    FST_SCALE.forEach(function (s) { if (Math.abs(s.value - result.value) < Math.abs(nearest.value - result.value)) nearest = s; });
    return { verdict: '', strong: false, text: 'About as far apart as ' + nearest.label + ' today (' + nearest.value.toFixed(3) + ').' };
  }
  if (mode_key === 'f4') {
    if (Math.abs(z) < 3) return { verdict: 'No reliable difference from zero', strong: false,
      text: 'The data are consistent with ' + name[0] + ' and ' + name[1] + ' forming one pair and ' + name[2] + ' and ' + name[3] + ' the other: ' + name[1] + ' is not detectably closer to either ' + name[2] + ' or ' + name[3] + '.' };
    var near = z > 0 ? 3 : 2, far = z > 0 ? 2 : 3;
    if (pop_is_outgroup(pops[0])) return { verdict: (z > 0 ? 'Positive' : 'Negative') + ', and reliably so', strong: true,
      text: name[1] + ' shares more alleles with ' + name[near] + ' than with ' + name[far] + '. Since ' + name[0] + ' is an outgroup, this means ancestry related to ' + name[1] + ' flowed into ' + name[near] + ' (or the reverse), or ' + name[far] + ' carries ancestry from some more distant lineage.' };
    return { verdict: (z > 0 ? 'Positive' : 'Negative') + ', and reliably so', strong: true,
      text: 'The simple tree is wrong. There is extra allele sharing between ' + name[0] + ' and ' + name[far] + ', or between ' + name[1] + ' and ' + name[near] + '; this test alone cannot say which. Put an outgroup in slot A to pin it down.' };
  }
  if (pop_is_outgroup(pops[0])) return { verdict: 'Outgroup f3: shared history', strong: false,
    text: 'With an outgroup in slot C this measures how much history ' + name[1] + ' and ' + name[2] + ' share. One number means little alone: swap one of them for other populations and compare. Bigger is closer.' };
  if (z <= -3) return { verdict: 'Negative: proof of mixture', strong: true,
    text: name[0] + ' has allele frequencies in between those of ' + name[1] + ' and ' + name[2] + '. It descends from a mixture of populations related to both.' };
  return { verdict: 'Not negative: no proof of mixture', strong: false,
    text: 'This does not show that ' + name[0] + ' is a mixture of populations like ' + name[1] + ' and ' + name[2] + '. It does not rule it out either: genetic drift in ' + name[0] + ' since any mixing can hide the signal.' };
}

function lab_formula(mode_key, pops) {
  var name = pops.map(pop_short);
  if (mode_key === 'f4') return 'f4(' + name[0] + ', ' + name[1] + '; ' + name[2] + ', ' + name[3] + ')';
  if (mode_key === 'f3') return 'f3(' + name[0] + '; ' + name[1] + ', ' + name[2] + ')';
  return 'FST(' + name[0] + ', ' + name[1] + ')';
}

// A small drawing of what the test found.
function lab_diagram_svg(mode_key, pops, result) {
  function label(text, x, y, anchor) {
    var short = text.length > 20 ? text.slice(0, 19) + '…' : text;
    return '<text x="' + x + '" y="' + y + '" text-anchor="' + anchor + '" font-size="12" fill="#e7eef5">' + esc(short) + '</text>';
  }
  var name = pops.map(pop_short), strong = Math.abs(result.z) >= 3, svg = '';
  if (mode_key === 'f4') {
    // the tree being tested: (A, B) on the left, (C, D) on the right
    var tip = [[20, 26], [20, 104], [300, 26], [300, 104]];
    svg += '<path d="M24 26 L120 65 L24 104 M120 65 L200 65 M296 26 L200 65 L296 104" fill="none" stroke="#74879a" stroke-width="2"/>';
    if (strong) {
      var links = result.z > 0 ? [[0, 2], [1, 3]] : [[0, 3], [1, 2]];
      if (pop_is_outgroup(pops[0])) links = [links[1]];
      links.forEach(function (link) {
        var p = tip[link[0]], q = tip[link[1]], bend = p[1] === q[1] ? (p[1] < 65 ? -16 : 16) : 0;
        svg += '<path d="M' + (p[0] + 8) + ' ' + p[1] + ' Q160 ' + ((p[1] + q[1]) / 2 + bend * 1.2) + ' ' + (q[0] - 8) + ' ' + q[1] + '" fill="none" stroke="#ffcf5c" stroke-width="2" stroke-dasharray="5 4"/>';
      });
    }
    svg += label(name[0], 16, 16, 'start') + label(name[1], 16, 122, 'start') + label(name[2], 304, 16, 'end') + label(name[3], 304, 122, 'end');
    return '<svg viewBox="0 0 320 130" width="100%" role="img" aria-label="Tree diagram of the test">' + svg + '</svg>' +
           '<p class="note">Grey: the tree being tested. ' + (strong ? 'Dashed yellow: where the extra shared alleles are.' : 'No extra sharing was detected across it.') + '</p>';
  }
  if (mode_key === 'f3') {
    var mixed = result.z <= -3 && !pop_is_outgroup(pops[0]);
    var stroke = mixed ? '#ffcf5c' : '#74879a', dash = mixed ? '' : ' stroke-dasharray="5 4"';
    svg += '<path d="M60 30 L150 92 M260 30 L170 92" fill="none" stroke="' + stroke + '" stroke-width="2"' + dash + '/>' +
           '<circle cx="160" cy="98" r="6" fill="' + stroke + '"/>' +
           label(name[1], 60, 20, 'middle') + label(name[2], 260, 20, 'middle') + label(name[0], 160, 122, 'middle');
    return '<svg viewBox="0 0 320 130" width="100%" role="img" aria-label="Mixture diagram">' + svg + '</svg>';
  }
  return '';
}

function lab_result_html() {
  var mode = lab_mode(), pops = Lab.pops.slice(0, mode.slots.length);
  if (Lab.busy) return '<div class="result"><p class="note">Computing…</p></div>';
  if (Lab.error) return '<div class="result"><p class="warn">' + esc(Lab.error) + '</p></div>';
  if (!Lab.result) return '';
  var r = Lab.result, reading = lab_reading(mode.key, pops, r), is_fst = mode.key === 'fst';
  var digits = is_fst ? 3 : 4, scale = is_fst ? 1 : 1000;
  return '<div class="result">' + (Lab.title ? '<p><b>' + esc(Lab.title) + '</b></p>' : '') +
    '<div class="formula">' + esc(lab_formula(mode.key, pops)) + '</div>' +
    '<div class="big">' + (is_fst ? r.value.toFixed(3) : signed(r.value * scale, 2)) + ' <small>± ' + (r.se * scale).toFixed(is_fst ? 3 : 2) + (is_fst ? '' : ' (× 1/1000)') +
      (is_fst ? '' : ' &nbsp;·&nbsp; ' + term('z_score', 'Z') + ' = ' + signed(r.z, 1)) + '</small></div>' +
    (reading.verdict ? '<div class="verdict ' + (reading.strong ? 'yes' : 'no') + '">' + esc(reading.verdict) + '</div>' : '') +
    '<p>' + esc(reading.text) + '</p>' +
    (Lab.reading ? '<p class="note">' + rich(Lab.reading) + '</p>' : '') +
    lab_diagram_svg(mode.key, pops, r) +
    '<p class="note">' + number_text(r.snps) + ' SNPs, error from a ' + term('jackknife', 'block jackknife') + '. ' +
      (r.deep ? '' : 'An individual or custom group is involved, so the smaller 16,000-SNP panel was used and the error is larger. For a single person, fetching the whole record from Harvard in the Compare tab lifts this to 96,000.') + '</p></div>';
}

// Swap one slot for every reference population in turn.
async function lab_vary(scope) {
  var mode = lab_mode(), pops = Lab.pops.slice(0, mode.slots.length), slot = Lab.vary_slot, id = Lab_run_id;
  Lab.vary = { scope: scope, slot: slot, rows: null };
  panel_render();
  try {
    var deep = pops.every(function (p, k) { return k === slot || pop_has_deep(p); }), counts = [], rows = [];
    for (var k = 0; k < pops.length; k++) counts.push(k === slot ? null : await pop_counts(pops[k], deep));
    for (var r = 0; r < Panel.refs.length; r++) {
      var ref = Panel.refs[r], candidate = { ref: ref.key };
      if (scope === 'living' && (ref.bp !== 0 || ref.key === 'chimp')) continue;
      if (pops.some(function (p, k) { return k !== slot && pop_same(p, candidate); })) continue;
      counts[slot] = await pop_counts(candidate, deep);
      var result = lab_stat(mode.key, counts, deep);
      if (result.se === result.se && result.snps >= 500) rows.push({ name: pop_short(candidate), title: ref.name, value: result.value, se: result.se, z: result.z });
    }
    rows.sort(function (x, y) { return y.value - x.value; });
    if (id === Lab_run_id && Lab.vary) Lab.vary.rows = rows;
  } catch (error) { Lab.vary = null; Lab.error = error.message; }
  panel_render();
}

function lab_vary_html() {
  var mode = lab_mode(), pops = Lab.pops.slice(0, mode.slots.length);
  if (!Lab.result) return '';
  var slot = Lab.vary_slot;
  var html = '<h3>Try every population in slot <select data-change="lab-vary-slot" aria-label="Slot to vary">' + mode.slots.map(function (letter, k) {
      return '<option value="' + k + '"' + (k === slot ? ' selected' : '') + '>' + letter + '</option>';
    }).join('') + '</select></h3><div class="flow">' +
    '<button class="mini" aria-pressed="' + (!!Lab.vary && Lab.vary.scope === 'living') + '" data-action="lab-vary" data-scope="living">Living populations</button>' +
    '<button class="mini" aria-pressed="' + (!!Lab.vary && Lab.vary.scope === 'all') + '" data-action="lab-vary" data-scope="all">All 57, ancient too</button></div>';
  if (!Lab.vary) return html;
  if (!Lab.vary.rows) return html + '<p class="note">Computing…</p>';
  var is_fst = mode.key === 'fst', scale = is_fst ? 1 : 1000;
  var rows = Lab.vary.rows.map(function (row) {
    return { name: row.name, title: row.title, value: row.value * scale, se: row.se * scale,
             sig: is_fst ? false : (mode.key === 'f3' ? row.z <= -3 : Math.abs(row.z) >= 3),
             text: is_fst ? row.value.toFixed(3) : 'Z ' + signed(row.z, 1) };
  });
  var formula = lab_formula(mode.key, pops.map(function (p, k) { return k === slot ? { group: 'X' } : p; }));
  return html + '<p class="note" style="margin-top:8px"><span class="mono">' + esc(formula) + '</span> for each population X. Dot: the value. Line: ± 2 standard errors. ' +
    (is_fst ? '' : 'Yellow dots are ' + (mode.key === 'f3' ? 'reliably negative (Z ≤ −3)' : 'reliably different from zero (|Z| ≥ 3)') + '.') + '</p>' + bars_whisker_html(rows);
}

// A table of FST between every pair in a list of reference populations.
async function lab_fst_run(keys) {
  Lab.fst = { keys: keys, cells: null };
  panel_render();
  var cells = [], counts = [];
  for (var k = 0; k < keys.length; k++) counts.push(await pop_counts({ ref: keys[k] }, true));
  for (var i = 0; i < keys.length; i++) {
    cells.push([]);
    for (var j = 0; j < keys.length; j++) cells[i].push(i === j ? null : j < i ? cells[j][i] : stat_fst(counts[i], counts[j], Blocks.deep, Blocks.count));
  }
  if (Lab.fst && Lab.fst.keys === keys) { Lab.fst.cells = cells; panel_render(); }
}

function lab_fst_html() {
  var fst = Lab.fst;
  if (!fst) return '';
  var html = '<div class="result"><div class="flow" style="justify-content:space-between"><b>How far apart? ' + term('fst', 'FST') + ' between each pair</b>' +
             '<button class="mini" data-action="lab-fst-close">Close</button></div>';
  if (!fst.cells) return html + '<p class="note">Computing…</p></div>';
  var names = fst.keys.map(function (key) { return pop_short({ ref: key }); });
  var letters = fst.keys.map(function (key, k) { return String.fromCharCode(97 + k); });
  html += '<div class="scroll-x" style="margin-top:8px"><table class="grid"><tr><th></th>' + letters.map(function (letter, k) { return '<th title="' + esc(names[k]) + '">' + letter + '</th>'; }).join('') + '</tr>';
  fst.cells.forEach(function (row, i) {
    html += '<tr><td title="' + esc(Refs.by_key[fst.keys[i]].name) + '"><span class="mono">' + letters[i] + '</span> &nbsp;' + esc(names[i]) + '</td>';
    row.forEach(function (cell, j) {
      if (!cell) { html += '<td></td>'; return; }
      var strength = Math.max(0, Math.min(1, cell.value / 0.16));
      html += '<td style="background:rgba(51,140,237,' + (0.08 + 0.62 * strength).toFixed(2) + ');color:#fff" title="' + esc(names[i] + ' and ' + names[j] + ': ' + cell.value.toFixed(3) + ' ± ' + cell.se.toFixed(3)) + '">' + cell.value.toFixed(3) + '</td>';
    });
    html += '</tr>';
  });
  html += '</table></div><p class="note" style="margin-top:8px">Brighter is further apart. For scale, today: ' +
    FST_SCALE.map(function (s) { return esc(s.label) + ' ' + s.value.toFixed(3); }).join(' · ') + '.</p></div>';
  return html;
}

TAB_HTML.experiments = function () {
  var mode = lab_mode(), pops = Lab.pops.slice(0, mode.slots.length);
  var html = back_link_html() + '<h2>Run an experiment</h2>' + lab_fst_html() +
    '<div class="flow" style="margin:8px 0">' + LAB_MODES.map(function (m) {
      return '<button class="mini" aria-pressed="' + (m.key === Lab.mode) + '" data-action="lab-mode" data-mode="' + m.key + '">' + m.name + '</button>';
    }).join('') + '</div>';

  pops.forEach(function (pop, k) {
    html += '<div class="slot"><span class="letter">' + mode.slots[k] + '</span><div>' + pop_select_html('lab', k, pop) +
            '<div class="note">' + esc(pop_note(pop)) + '</div></div></div>';
  });
  html += group_datalist_html() + lab_result_html() + lab_vary_html();

  html += '<details' + (Lab.result ? '' : ' open') + '><summary>How to read this test</summary><div class="read" style="margin-top:8px">' +
    mode.help.map(function (p) { return '<p>' + rich(p) + '</p>'; }).join('') + '</div></details>';

  html += '<h3>Ready-made experiments</h3><div class="exp-list">' + EXPERIMENTS.map(function (e) {
    return '<button data-action="lab-preset" data-key="' + e.key + '"><span class="tag">' + e.mode + '</span>' + esc(e.title) + '</button>';
  }).join('') + '</div>';
  return html;
};

// ---------------------------------------------------------------- tab: traits

function trait_by_key(key) { return Panel.traits[Trait_index[key]]; }

// Put the current trait choice on the globe.
function trait_show() {
  if (TraitUI.height) {
    value_begin({ title: 'Height score', scale: 'diverging', format: 'sd', low: 'scores shorter', high: 'scores taller', source: { kind: 'height' } });
  } else if (TraitUI.selected.length === 1) {
    var trait = trait_by_key(TraitUI.selected[0]);
    value_begin({ title: trait.name, scale: 'carrier', format: 'percent', source: { kind: 'trait', keys: TraitUI.selected.slice() } });
  } else {
    value_begin({ title: 'Share of ' + TraitUI.selected.length + ' chosen versions carried', scale: 'fraction', format: 'percent', low: 'none', high: 'all', source: { kind: 'trait', keys: TraitUI.selected.slice() } });
  }
  value_show();
}

function trait_pick(key) {
  TraitUI.height = false;
  if (!TraitUI.multi) TraitUI.selected = [key];
  else {
    var at = TraitUI.selected.indexOf(key);
    if (at < 0) TraitUI.selected.push(key);
    else if (TraitUI.selected.length > 1) TraitUI.selected.splice(at, 1);
  }
  trait_show();
}

// Mean of the current Value in each reference population: [{ name, value, se, count }].
function value_by_ref() {
  var rows = [];
  Panel.refs.forEach(function (ref) {
    var people = ref_people(ref.key), sum = 0, sum_sq = 0, weight = 0, n = 0;
    people.forEach(function (i) {
      var v = Value.v[i];
      if (v !== v) return;
      var w = Value.scale === 'carrier' && Samples.diploid[i] ? 2 : 1;
      sum += w * v; sum_sq += w * v * v; weight += w; n++;
    });
    if (weight < 4) return;
    var mean = sum / weight;
    rows.push({ name: pop_short({ ref: ref.key }), title: ref.name + ' (' + n + ' people)', value: mean, se: Math.sqrt(Math.max(0, sum_sq / weight - mean * mean) / n), count: n });
  });
  return rows;
}

function trait_detail_html() {
  var html = '';
  if (TraitUI.height) {
    html += '<h3>Now showing: height polygenic score</h3><p>' + rich(PANEL_TEXT.height_caveat) + '</p><p class="note">' + PANEL_TEXT.no_iq + '</p>';
  } else if (TraitUI.selected.length === 1) {
    var trait = trait_by_key(TraitUI.selected[0]);
    html += '<h3>Now showing: ' + esc(trait.name) + '</h3><p>' + esc(trait.text) + '</p>' +
      '<dl class="facts"><dt>Gene</dt><dd>' + esc(trait.gene) + '</dd>' +
      '<dt>' + term('snp', 'SNP') + '</dt><dd class="mono">' + esc(trait.rsid) + ' · chr' + trait.chrom + ':' + number_text(trait.pos) + '</dd>' +
      '<dt>' + term('effect_allele', 'Tracked version') + '</dt><dd>' + esc(trait.effect) + ', the ' + esc(trait.allele_name) + ' (the other is ' + esc(trait.other) + ')</dd></dl>' +
      (trait.damage_prone ? '<p class="warn" style="margin-top:6px">' + rich(PANEL_TEXT.damage) + '</p>' : '') +
      (trait.on_array ? '' : '<p class="note" style="margin-top:6px">Not on the Human Origins ' + term('array', 'array') + ', so the people in dataset 2 have no reading here.</p>');
  } else {
    html += '<h3>Now showing: ' + TraitUI.selected.length + ' variants combined</h3><p class="note">' + PANEL_TEXT.traits_multi + ' Chosen: ' +
      TraitUI.selected.map(function (key) { return esc(trait_by_key(key).name); }).join('; ') + '.</p>';
  }

  if (!Value.active || !Value.source || Value.source.kind === 'sweep') return html + '<p><button class="btn" data-action="trait-show">Colour the globe by this</button></p>';

  var picks = ['a', 'b'].filter(function (slot) { return Picked[slot] >= 0; }).map(function (slot) {
    return '<span class="badge ' + slot + '" style="vertical-align:middle">' + slot.toUpperCase() + '</span> ' + esc(Value.scale === 'carrier' ? genotype_text(Picked[slot], Value.v[Picked[slot]]) : value_number_text(Value.v[Picked[slot]]));
  });
  if (picks.length) html += '<p style="margin-top:8px">' + picks.join(' &nbsp; ') + '</p>';

  var is_height = TraitUI.height, region_name = View.region ? View.region.name : 'Whole world';
  html += '<h3>Through time</h3>' + region_select_html() +
    chart_time_html('Each small square is one person in ' + esc(region_name) + (is_height ? '.' : ', placed by how much of the tracked version they carry.') +
      ' White line: the average of neighbouring people in time, ± 1 standard error. Shaded band: the period chosen on the time bar.');

  var rows = value_by_ref();
  html += '<h3>In the reference populations</h3>';
  if (is_height) {
    rows.sort(function (x, y) { return y.value - x.value; });
    html += bars_whisker_html(rows.map(function (r) { return { name: r.name, title: r.title, value: r.value, se: r.se, text: signed(r.value, 2) }; })) +
            '<p class="note" style="margin-top:6px">Mean score ± 2 standard errors. Remember: comparisons within Europe are meaningful, comparisons between continents are not.</p>';
  } else {
    rows.sort(function (x, y) { return y.value - x.value; });
    html += bars_fill_html(rows.map(function (r) { return { name: r.name, title: r.title, value: r.value, text: Math.round(r.value * 100) + '%' }; }), 1) +
            '<p class="note" style="margin-top:6px">Share of chromosomes carrying the tracked version. Hover a row for the sample size; small samples give rough numbers.</p>';
  }
  return html;
}

TAB_HTML.traits = function () {
  var html = back_link_html() + '<h2>Traits you may have heard of</h2><p class="note">' + PANEL_TEXT.traits + '</p>' +
    trait_detail_html() +
    '<h3>Choose a variant</h3><div class="flow" style="margin:8px 0"><button class="mini" aria-pressed="' + !!TraitUI.multi + '" data-action="trait-multi">Combine several into a score</button>' +
    (Value.active ? '<button class="mini" data-action="value-clear">Clear globe colours</button>' : '') + '</div>';

  Panel.trait_categories.forEach(function (category) {
    html += '<div class="trait-cat"><span class="bar-label">' + esc(category.name) + '</span><div class="flow" style="margin-top:3px">';
    Panel.traits.forEach(function (trait) {
      if (trait.category !== category.key) return;
      var on = !TraitUI.height && TraitUI.selected.indexOf(trait.key) >= 0;
      html += '<button class="mini" aria-pressed="' + on + '" data-action="trait" data-key="' + trait.key + '" title="' + esc(trait.text) + '">' + esc(trait.name) + '</button>';
    });
    html += '</div></div>';
  });
  html += '<div class="trait-cat"><span class="bar-label">Many genes at once</span><div class="flow" style="margin-top:3px">' +
          '<button class="mini" aria-pressed="' + !!TraitUI.height + '" data-action="trait-height">Height polygenic score</button></div></div>';
  return html;
};

// ---------------------------------------------------------------- tab: sweeps

function sweep_by_key(key) {
  for (var k = 0; k < SWEEPS.length; k++) if (SWEEPS[k].key === key) return SWEEPS[k];
  return null;
}

// What to compute, from the controls: { kind, pops, title, low, high, about }.
function sweep_spec() {
  if (SweepUI.mode === 'preset') {
    var preset = sweep_by_key(SweepUI.preset);
    return { kind: 'f4', pops: [{ ref: preset.p1 }, { ref: preset.p2 }, { ref: preset.p3 }], title: preset.title, low: preset.low, high: preset.high, about: preset.about };
  }
  if (SweepUI.mode === 'custom') {
    var c = SweepUI.custom;
    return { kind: 'f4', pops: c, title: pop_short(c[0]) + ' or ' + pop_short(c[1]) + '?', low: 'more like ' + pop_short(c[0]), high: 'more like ' + pop_short(c[1]), about: '' };
  }
  return { kind: 'closest', pops: [{ ref: SweepUI.outgroup }, SweepUI.focal], title: 'Closeness to ' + pop_short(SweepUI.focal), low: 'more distant', high: 'closer', about: '' };
}

var Sweep_run_id = 0;

async function sweep_run() {
  var spec = sweep_spec(), id = ++Sweep_run_id;
  SweepUI.busy = true; SweepUI.done = false; SweepUI.error = ''; SweepUI.progress = 0; SweepUI.spec = spec;
  panel_render();
  try {
    spec.pops.forEach(function (pop) { if (pop.group === '') throw new Error('Type a group label first.'); });
    await genomes_load_all(function (fraction) { SweepUI.progress = fraction * 0.4; sweep_progress_show(); });
    var counts = [];
    for (var k = 0; k < spec.pops.length; k++) counts.push(await pop_counts(spec.pops[k], false));
    var prepared = spec.kind === 'f4' ? sweep_prepare_f4(counts[0], counts[1], counts[2]) : sweep_prepare_outgroup_f3(counts[0], counts[1]);

    // the people who make up the fixed populations would only be compared with themselves
    var skip = {};
    spec.pops.forEach(function (pop) { (pop.ref ? ref_people(pop.ref) : pop_people(pop)).forEach(function (i) { skip[i] = true; }); });
    if (spec.kind === 'closest' && SweepUI.focal.person >= 0) skip[SweepUI.focal.person] = true;

    value_begin({ title: spec.title, scale: spec.kind === 'f4' ? 'diverging' : 'sequential', format: 'milli', low: spec.low, high: spec.high, source: { kind: 'sweep' } });
    var num = new Float64Array(Blocks.count), den = new Float64Array(Blocks.count), done = 0;
    for (var i = 0; i < Samples.count; i++) {
      if (!Samples.genome[i] || (spec.kind === 'closest' && skip[i])) continue;
      var result = sweep_person(prepared, Samples.genome[i], Blocks.light, Blocks.count, num, den);
      var sites = 0;
      for (var b = 0; b < Blocks.count; b++) sites += den[b];
      if (sites >= 2500 && result.se === result.se) { Value.v[i] = result.value; Value.se[i] = result.se; }
      if (++done % 300 === 0) {
        SweepUI.progress = 0.4 + 0.6 * i / Samples.count; sweep_progress_show();
        await next_frame();
        if (id !== Sweep_run_id) return;
      }
    }
    SweepUI.done = true;
    value_refresh(); View.color = 'value'; view_changed();
  } catch (error) { SweepUI.error = error.message; }
  if (id !== Sweep_run_id) return;
  SweepUI.busy = false;
  panel_render();
}

function sweep_progress_show() {
  var bar = $('sweep_progress');
  if (bar) bar.style.width = Math.round(SweepUI.progress * 100) + '%';
}

// Average the sweep within each group label, among the people now shown on the globe.
function sweep_group_rows() {
  var sums = {}, rows = [];
  for (var i = 0; i < Samples.count; i++) {
    if (!Samples.shown[i] || Value.v[i] !== Value.v[i] || !in_region(i, View.region)) continue;
    var g = sums[Samples.group[i]] || (sums[Samples.group[i]] = { sum: 0, var_sum: 0, n: 0, bp: 0 });
    g.sum += Value.v[i]; g.var_sum += Value.se[i] * Value.se[i]; g.n++; g.bp += Samples.bp[i];
  }
  Object.keys(sums).forEach(function (name) {
    var g = sums[name];
    rows.push({ name: name, title: name + ': ' + g.n + ' genomes, ' + years_ago_text(g.bp / g.n), value: g.sum / g.n * 1000, se: Math.sqrt(g.var_sum) / g.n * 1000, text: signed(g.sum / g.n * 1000, 2) });
  });
  rows.sort(function (x, y) { return y.value - x.value; });
  return rows;
}

function sweep_result_html() {
  if (SweepUI.busy) return '<div class="result"><p class="note">Loading every genome in the subset, then computing one by one…</p><div class="progress"><i id="sweep_progress" style="width:' + Math.round(SweepUI.progress * 100) + '%"></i></div></div>';
  if (SweepUI.error) return '<div class="result"><p class="warn">' + esc(SweepUI.error) + '</p></div>';
  if (!SweepUI.done || !Value.active || Value.source.kind !== 'sweep') return '';
  var spec = SweepUI.spec, errors = [];
  for (var i = 0; i < Samples.count; i++) if (Value.v[i] === Value.v[i]) errors.push(Value.se[i]);
  errors.sort(function (x, y) { return x - y; });
  var with_value = errors.length, typical_error = (percentile(errors, 0.5) * 1000).toFixed(1);
  var names = spec.pops.map(pop_short);
  var formula = spec.kind === 'f4' ? 'f4(' + names[0] + ', ' + names[1] + '; ' + names[2] + ', X)' : 'f3(' + names[0] + '; ' + names[1] + ', X)';
  var region_name = View.region ? View.region.name : 'Whole world';

  var html = '<div class="result"><p><b>' + esc(spec.title) + '</b></p><div class="formula">' + esc(formula) + ' for each person X, × 1000</div>' +
    (spec.about ? '<p class="note" style="margin-top:6px">' + rich(spec.about) + '</p>' : '') +
    '<p class="note" style="margin-top:6px">The globe is now coloured by the result for ' + number_text(with_value) + ' people. Small grey dots have no genome-wide data in this subset. One genome on 16,000 SNPs is a rough measurement (typical error ± ' + typical_error + '), so trust clusters and averages over single dots.</p></div>';

  html += '<h3>Through time</h3>' + region_select_html() +
    chart_time_html('Each small square is one person in ' + esc(region_name) + '. ' + (spec.kind === 'f4' ? 'Up: ' + esc(spec.high) + '. Down: ' + esc(spec.low) + '. ' : 'Higher is closer. ') +
      'White line: the average of neighbouring people in time, ± 1 standard error.');

  var rows = sweep_group_rows(), few = 8;
  if (rows.length) {
    var top = rows.slice(0, few), bottom = rows.length > few * 2 ? rows.slice(-few) : rows.slice(few);
    html += '<h3>Highest and lowest groups now on the globe</h3>' + bars_whisker_html(top.concat(bottom)) +
            '<p class="note" style="margin-top:6px">Group averages among the people currently shown' + (View.region ? ' in ' + esc(region_name) : '') + ', ± 2 standard errors. Change the time bar or the region and this list follows.</p>';
  }
  return html;
}

TAB_HTML.sweep = function () {
  var html = back_link_html() + '<h2>Sweep everyone at once</h2><p class="note">' + PANEL_TEXT.sweep + '</p>' +
    '<div class="flow" style="margin:8px 0">' + SWEEP_MODES.map(function (m) {
      return '<button class="mini" aria-pressed="' + (m.key === SweepUI.mode) + '" data-action="sweep-mode" data-mode="' + m.key + '">' + m.name + '</button>';
    }).join('') + (Value.active ? '<button class="mini" data-action="value-clear">Clear globe colours</button>' : '') + '</div>';

  if (SweepUI.mode === 'preset') {
    html += '<div class="exp-list">' + SWEEPS.map(function (s) {
      var on = s.key === SweepUI.preset && (SweepUI.done || SweepUI.busy);
      return '<button data-action="sweep-preset" data-key="' + s.key + '"' + (on ? ' style="color:var(--accent)"' : '') + '>' + esc(s.title) + '</button>';
    }).join('') + '</div>';
  } else if (SweepUI.mode === 'custom') {
    html += '<p class="note">' + rich(PANEL_TEXT.sweep_custom) + '</p>';
    ['P1', 'P2', 'O'].forEach(function (letter, k) {
      html += '<div class="slot"><span class="letter">' + letter + '</span><div>' + pop_select_html('sweep', k, SweepUI.custom[k]) + '</div></div>';
    });
    html += group_datalist_html() + '<p><button class="btn solid" data-action="sweep-run"' + (SweepUI.busy ? ' disabled' : '') + '>Run the sweep</button></p>';
  } else {
    html += '<p class="note">' + rich(PANEL_TEXT.sweep_closest) + '</p>' +
      '<div class="slot"><span class="letter">to</span><div>' + pop_select_html('focal', 0, SweepUI.focal) + '</div></div>' +
      '<div class="slot"><span class="letter">O</span><div><select data-change="sweep-outgroup">' +
        ['mbuti', 'chimp', 'yoruba'].map(function (key) { return '<option value="' + key + '"' + (key === SweepUI.outgroup ? ' selected' : '') + '>' + esc(Refs.by_key[key].name) + '</option>'; }).join('') +
      '</select></div></div>' + group_datalist_html() +
      '<p><button class="btn solid" data-action="sweep-run"' + (SweepUI.busy ? ' disabled' : '') + '>Run the sweep</button></p>';
  }
  return html + sweep_result_html();
};

// ---------------------------------------------------------------- tab: glossary

TAB_HTML.glossary = function () {
  var keys = Object.keys(GLOSSARY).sort(function (x, y) { return GLOSSARY[x].term.localeCompare(GLOSSARY[y].term); });
  return '<h2>Words, defined</h2><dl class="gloss">' + keys.map(function (key) {
      return '<dt id="gloss_' + key + '">' + esc(GLOSSARY[key].term) + '</dt><dd>' + esc(GLOSSARY[key].text) + '</dd>';
    }).join('') + '</dl>' +
    '<h3>The kinds of data</h3><dl class="gloss">' + KINDS.map(function (kind, k) {
      return '<dt><span class="dot" style="background:' + kind.color + '"></span> ' + esc(kind.name) + note_link(k) + '</dt><dd>' + esc(kind.about) + '</dd>';
    }).join('') + '</dl>' +
    '<h3>About the data</h3><div class="read">' + ABOUT.map(function (p) { return '<p style="font-size:14px">' + rich(p) + '</p>'; }).join('') + '</div>' +
    '<p class="note">' + esc(Panel.release) + ' · <a href="https://doi.org/10.7910/DVN/FFIDCW" target="_blank" rel="noopener">Harvard Dataverse</a></p>' +
    '<p class="note">' + data_ledger_text() + '</p>' + release_ask_html();
};

// ---------------------------------------------------------------- definitions that pop up

// ---------------------------------------------------------------- the pop-up card
//
// One card serves glossary words, note numbers and source numbers. It opens when its anchor is
// pointed at, focused or tapped, and stays open while the pointer is on the anchor or on the
// card itself, so the links inside it can be used.

var POP_ANCHORS = '[data-term], [data-note], [data-cite]';
var POP_OPEN_DELAY = 140, POP_CLOSE_DELAY = 320;   // milliseconds

var Pop = { anchor: null, timer: 0, came_from: null };

function pop_html(anchor) {
  var data = anchor.dataset;
  if (data.term !== undefined) {
    var entry = GLOSSARY[data.term];
    return entry ? '<h4>' + esc(entry.term) + '</h4><p>' + esc(entry.text) + '</p>' : '';
  }
  if (data.note !== undefined) {
    var kind = KINDS[+data.note], n = +data.note + 1;
    return '<h4>' + n + '. ' + esc(kind.name) + '</h4><p>' + esc(plain(kind.note[0])) + '</p>' +
           '<p class="more"><a href="#note_' + n + '" data-go="note_' + n + '">Read the full note ↓</a></p>';
  }
  var source = SOURCES[Source_index[data.cite]], url = source_url(source);
  return '<p class="byline">' + source_number(data.cite) + '. ' + esc(source.who) + ' · ' + source.year + '</p>' +
         '<h4>' + (url ? '<a href="' + url + '" target="_blank" rel="noopener">' + esc(source.title) + '</a>' : esc(source.title)) + '</h4>' +
         '<p class="where">' + esc(source.where) + '</p><p>' + esc(source.gist) + '</p>' +
         '<p class="more">' + (url ? '<a href="' + url + '" target="_blank" rel="noopener">Open the paper ↗</a> · ' : '') +
         '<a href="#source_' + source.key + '" data-go="source_' + source.key + '">In the source list ↓</a></p>';
}

function pop_open(anchor) {
  var html = pop_html(anchor);
  clearTimeout(Pop.timer);
  if (!html || Pop.anchor === anchor) return;
  Pop.anchor = anchor;
  $('term_pop').innerHTML = html;
  pop_place(anchor);
}
function pop_open_soon(anchor) {
  clearTimeout(Pop.timer);
  if (Pop.anchor !== anchor) Pop.timer = setTimeout(function () { pop_open(anchor); }, POP_OPEN_DELAY);
}
function pop_stay() { clearTimeout(Pop.timer); }
function pop_hide_soon() { clearTimeout(Pop.timer); Pop.timer = setTimeout(pop_hide, POP_CLOSE_DELAY); }
function pop_hide() { clearTimeout(Pop.timer); Pop.anchor = null; $('term_pop').style.display = 'none'; }

// Put the card just under whatever was pointed at, or above it when there is no room below.
function pop_place(anchor) {
  var pop = $('term_pop');
  pop.style.display = 'block';
  var box = anchor.getBoundingClientRect();
  var x = Math.max(12, Math.min(box.left - 8, window.innerWidth - pop.offsetWidth - 12));
  var y = box.bottom + 4;
  if (y + pop.offsetHeight > window.innerHeight - 8) y = Math.max(8, box.top - pop.offsetHeight - 4);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
}
