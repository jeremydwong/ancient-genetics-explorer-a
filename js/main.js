// main.js
//
// Start-up, and the two switchboards that connect the page to the code:
//   a click on anything with data-action="name"   -> action_run(name, its data-* values)
//   a change on anything with data-change="name"  -> change_run(name, its value, its data-* values)
// No element has its own handler; to see everything the page can do, read these two functions.

function action_run(name, data) {
  switch (name) {
    // top bar, legend, time bar
    case 'dataset':       dataset_load(+data.which); break;
    case 'kind':          View.kind_on[+data.kind] = !View.kind_on[+data.kind]; topbar_render(); view_changed(); chart_time_draw(); break;
    case 'color':         View.color = data.mode; view_changed(); break;
    case 'era':           View.playing = false; time_set(ERAS[+data.era].lo, ERAS[+data.era].hi); time_settled(); break;
    case 'time-play':     time_play_toggle(); break;
    case 'paleo-follow':  Paleo.follow = !Paleo.follow; paleo_update(); break;

    // picking people
    case 'site-close':    site_list_hide(); break;
    case 'pick':          person_pick(+data.person); break;
    case 'arm':           Picked.armed = data.slot; Tab.back_to_story = null; tab_open('explore'); break;
    case 'pick-clear':    Picked[data.slot] = -1; Picked.armed = data.slot; panel_render(); redraw(); break;
    case 'fly-person':    person_fly_to(Picked[data.slot]); break;

    // tabs and stories
    case 'tab':           Tab.back_to_story = null; tab_open(data.tab); break;
    case 'story-open':    Tab.story = data.story; $('tab_body').scrollTop = 0; panel_render(); break;
    case 'story-close':   Tab.story = null; panel_render(); break;
    case 'story-step':    story_step_run(data.story, +data.step); break;
    case 'back-to-story': Tab.story = Tab.back_to_story; Tab.back_to_story = null; tab_open('stories'); break;

    // experiments
    case 'lab-mode':      Lab.mode = data.mode; Lab.vary_slot = lab_mode().vary; Lab.title = ''; Lab.reading = ''; Lab.vary = null; lab_run(); break;
    case 'lab-preset':    lab_preset(data.key); $('tab_body').scrollTop = 0; break;
    case 'lab-vary':      lab_vary(data.scope); break;
    case 'lab-fst-close': Lab.fst = null; panel_render(); break;
    case 'lab-use-picks': lab_use_picks(); break;
    case 'harvard-fetch': harvard_fetch_slots(data.slot === 'both' ? ['a', 'b'] : [data.slot]); break;
    case 'harvard-release': harvard_release_ask(); break;

    // traits
    case 'trait':         trait_pick(data.key); if (!TraitUI.multi) $('tab_body').scrollTop = 0; if (data.open) { Tab.back_to_story = null; tab_open('traits'); } else panel_render(); break;
    case 'trait-multi':   TraitUI.multi = !TraitUI.multi; if (!TraitUI.multi) TraitUI.selected = TraitUI.selected.slice(0, 1); trait_show(); panel_render(); break;
    case 'trait-height':  TraitUI.height = true; trait_show(); $('tab_body').scrollTop = 0; panel_render(); break;
    case 'trait-show':    trait_show(); panel_render(); break;
    case 'trait-compare': TraitUI.compare_groups = data.groups === '1'; panel_render(); break;
    case 'value-clear':   SweepUI.done = false; value_clear(); break;

    // sweeps
    case 'sweep-mode':    SweepUI.mode = data.mode; panel_render(); break;
    case 'sweep-preset':  SweepUI.preset = data.key; sweep_run(); break;
    case 'sweep-run':     sweep_run(); break;
    case 'sweep-closest': Tab.back_to_story = null; SweepUI.mode = 'closest'; SweepUI.focal = { person: Picked[data.slot] }; tab_open('sweep'); sweep_run(); break;
  }
}

function change_run(name, value, data) {
  switch (name) {
    case 'coverage':       View.coverage_min = +value; view_changed(); chart_time_draw(); break;
    case 'paleo':          paleo_slider_moved(+value); break;
    case 'region':         region_set(region_from_choice(value), true); panel_render(); break;
    case 'pop':            pop_slot_set(data.owner, +data.slot, pop_from_choice(value)); break;
    case 'pop-custom':     pop_slot_set(data.owner, +data.slot, { group: value.trim() }); break;
    case 'lab-vary-slot':  Lab.vary_slot = +value; Lab.vary = null; panel_render(); break;
    case 'sweep-outgroup': SweepUI.outgroup = value; SweepUI.done = false; panel_render(); break;
  }
}

function person_fly_to(i) {
  if (i < 0 || Samples.lat[i] !== Samples.lat[i]) return;
  if (!time_ok(i)) time_set(0, 1e9);
  globe_fly_to(Samples.lon[i], Samples.lat[i], Math.max(Globe.zoom, 3));
}

// "Is some third population closer to A or to B?" set up from the two picked people.
function lab_use_picks() {
  var third = Lab.pops[1].ref ? Lab.pops[1] : { ref: 'yamnaya' };
  Lab.mode = 'f4';
  Lab.pops = [{ ref: 'mbuti' }, third, { person: Picked.a }, { person: Picked.b }];
  Lab.vary_slot = 1; Lab.vary = null; Lab.fst = null; Tab.back_to_story = null;
  Lab.title = 'Is ' + pop_short(third) + ' closer to person A or to person B?';
  Lab.reading = 'Change slot B to ask the same question about any other population, or use the chart below to ask it about all of them at once.';
  tab_open('experiments');
  lab_run();
}

// A mouse can point at things without clicking them; a finger cannot.
var CAN_HOVER = window.matchMedia('(hover: hover)').matches;

function events_init() {
  document.addEventListener('click', function (ev) {
    // inside the card: "read the full note", "in the source list"
    var go = ev.target.closest('[data-go]');
    if (go) { ev.preventDefault(); entry_open(go.dataset.go, Pop.anchor); return; }
    if (ev.target.closest('[data-note-back]')) { ev.preventDefault(); entry_back(); return; }

    // A raised number: with a mouse the card is already showing, so a click goes to the entry.
    // On a touch screen there is no pointing, so a tap opens the card.
    var number = ev.target.closest('[data-note], [data-cite]');
    if (number) {
      ev.preventDefault();
      if (!CAN_HOVER) pop_open(number);
      else entry_open(number.dataset.cite ? 'source_' + number.dataset.cite : 'note_' + (+number.dataset.note + 1), number);
      return;
    }
    var word = ev.target.closest('[data-term]');
    if (word) { pop_open(word); return; }
    if (!ev.target.closest('#term_pop')) pop_hide();

    var button = ev.target.closest('[data-action]');
    if (button && !button.disabled) { action_run(button.dataset.action, button.dataset); return; }
    if (ev.target.id === 'time_chart') chart_click(ev);
  });

  document.addEventListener('change', function (ev) {
    var control = ev.target.closest('[data-change]');
    if (control) change_run(control.dataset.change, control.value, control.dataset);
  });
  $('paleo_slider').addEventListener('input', function (ev) { change_run('paleo', ev.target.value, {}); });   // while dragging, not only on release
  $('coverage_select').dataset.change = 'coverage';

  // glossary words and raised numbers show their card while pointed at or focused;
  // the card stays while the pointer is on it
  ['mouseover', 'focusin'].forEach(function (type) {
    document.addEventListener(type, function (ev) {
      if (!ev.target.closest) return;
      var anchor = ev.target.closest(POP_ANCHORS);
      if (anchor) { if (type === 'focusin') pop_open(anchor); else pop_open_soon(anchor); }
      else if (ev.target.closest('#term_pop')) pop_stay();
    });
  });
  ['mouseout', 'focusout'].forEach(function (type) {
    document.addEventListener(type, function (ev) {
      if (ev.target.closest && ev.target.closest(POP_ANCHORS + ', #term_pop')) pop_hide_soon();
    });
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') { pop_hide(); site_list_hide(); }
  });
  window.addEventListener('scroll', pop_hide, { passive: true });

  // the time chart is redrawn with its tab, so its mouse handling lives on the tab body
  $('tab_body').addEventListener('pointermove', function (ev) {
    if (ev.target.id === 'time_chart') chart_hover(ev);
    else if ($('chart_tip')) $('chart_tip').style.display = 'none';
  });
  $('tab_body').addEventListener('pointerleave', function () { if ($('chart_tip')) $('chart_tip').style.display = 'none'; });
  $('tab_body').addEventListener('scroll', pop_hide);

  window.addEventListener('hashchange', function () {
    var key = location.hash.slice(1);
    if (TAB_HTML[key] && key !== Tab.current) tab_open(key);
  });
  window.addEventListener('resize', chart_time_draw);
}

async function main() {
  $('tab_body').innerHTML = '<p class="note">Loading the map and the people…</p>';
  try {
    var files = await Promise.all([fetch_json('data/world.json'), fetch_json('data/panel.json'), fetch_json('data/pubs.json')]);
    var world = files[0];
    Panel = files[1]; Pubs = files[2];

    // which jackknife block each SNP belongs to, on both panels
    Blocks.count = Panel.block_sizes.length;
    Blocks.deep = new Uint16Array(Panel.deep_snps);
    var snp = 0;
    Panel.block_sizes.forEach(function (size, block) { for (var k = 0; k < size; k++) Blocks.deep[snp++] = block; });
    Blocks.light = new Uint16Array(Panel.light_snps);
    for (var s = 0; s < Panel.light_snps; s++) Blocks.light[s] = Blocks.deep[s * Panel.light_step];

    Panel.refs.forEach(function (ref) { Refs.by_key[ref.key] = ref; });
    Panel.traits.forEach(function (trait, position) { Trait_index[trait.key] = position; });
    Packs.state = Panel.packs.map(function () { return 0; });

    globe_init($('globe'), world);
    globe_resize();
    globe_set_view(18, 28, 1);
    View.spin = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    globe_input_init();
    timeline_init();
    events_init();

    var from_hash = location.hash.slice(1);
    if (TAB_HTML[from_hash]) Tab.current = from_hash;

    topbar_render(); time_buttons_render(); view_changed(); panel_render(); paleo_render();
    requestAnimationFrame(globe_frame);
    paleo_load();

    await dataset_load(0);
    if (Tab.current === 'experiments') lab_run();
  } catch (error) {
    $('tab_body').innerHTML = '<p class="warn">Could not start: ' + esc(error.message) + '</p>';
    throw error;
  }
}

main();
