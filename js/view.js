// view.js
//
// The left half of the page: which samples are shown, how they are coloured,
// the globe's frame loop and mouse handling, and the time bar.

// ---------------------------------------------------------------- the time scale
//
// Most samples are from the last 10,000 years but the oldest are over 100,000 years old,
// so the slider is stretched: position t in 0..1 maps to years ago exponentially.
// t = 0.5 is 5,000 years ago; t = 1 is 50,000 and means "50,000 or older".

var TIME_K = 4.394, TIME_C = 625, TIME_OLDEST = 50000;
function time_to_bp(t) { return TIME_C * (Math.exp(TIME_K * t) - 1); }
function bp_to_time(bp) { return Math.max(0, Math.min(1, Math.log(bp / TIME_C + 1) / TIME_K)); }

// ---------------------------------------------------------------- colours

var AGE_BINS = [
  { upto: 0,     label: 'today',                color: '#fff3dc' },
  { upto: 1000,  label: 'last 1,000 years',     color: '#ffdca6' },
  { upto: 2500,  label: '1,000 to 2,500',       color: '#fbc173' },
  { upto: 5000,  label: '2,500 to 5,000',       color: '#f29f45' },
  { upto: 10000, label: '5,000 to 10,000',      color: '#e07a24' },
  { upto: 50000, label: '10,000 to 50,000',     color: '#c2540f' },
  { upto: 1e12,  label: 'older than 50,000',    color: '#e24d8b' },
];
var NO_VALUE_STYLE = { color: 'rgba(150,166,182,0.75)', radius: 0.6, ring: null };
var CARRIER_STYLES = [
  { color: '#338ced', radius: 1.0, ring: 'rgba(0,0,0,.4)', label: 'does not carry it' },
  { color: '#f3b18a', radius: 1.15, ring: 'rgba(0,0,0,.4)', label: 'one copy of two' },
  { color: '#e76624', radius: 1.3, ring: 'rgba(0,0,0,.45)', label: 'carries it' },
];
var SEQUENTIAL_RAMP = ['#3d5878', '#3f6ea8', '#338ced', '#6aabf1', '#a9cffa', '#f2f8ff'];
var DIVERGING_RAMP = ['#2f7fe0', '#6aa5ea', '#a8c3e0', '#b4b9be', '#e8b3aa', '#e9756f', '#dc3c3d'];

var Styles = [];          // what globe_draw_points draws with, in drawing order

function percentile(sorted, q) {
  if (!sorted.length) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))];
}

// Decide the colour limits for the current Value from the data itself.
function value_refresh() {
  if (!Value.active) return;
  value_fill();
  if (Value.scale === 'carrier' || Value.scale === 'fraction') { Value.lo = 0; Value.hi = 1; return; }
  var finite = [];
  for (var i = 0; i < Samples.count; i++) if (Value.v[i] === Value.v[i]) finite.push(Value.v[i]);
  finite.sort(function (a, b) { return a - b; });
  if (Value.scale === 'diverging') {
    var reach = Math.max(Math.abs(percentile(finite, 0.04)), Math.abs(percentile(finite, 0.96))) || 1;
    Value.lo = -reach; Value.hi = reach;
  } else {
    Value.lo = percentile(finite, 0.05); Value.hi = percentile(finite, 0.97);
    if (!(Value.hi > Value.lo)) Value.hi = Value.lo + 1;
  }
}

function colors_update() {
  var n = Samples.count, bucket = Samples.bucket, i;
  if (View.color === 'value' && !Value.active) View.color = 'kind';

  if (View.color === 'kind') {
    Styles = KINDS.map(function (k) { return { color: k.color, radius: 1, ring: 'rgba(0,0,0,.35)' }; });
    for (i = 0; i < n; i++) bucket[i] = Samples.kind[i];
  } else if (View.color === 'age') {
    Styles = AGE_BINS.map(function (b) { return { color: b.color, radius: 1, ring: 'rgba(0,0,0,.4)' }; });
    for (i = 0; i < n; i++) {
      var bin = 0;
      while (Samples.bp[i] > AGE_BINS[bin].upto) bin++;
      bucket[i] = bin;
    }
  } else if (Value.scale === 'carrier') {
    Styles = [NO_VALUE_STYLE].concat(CARRIER_STYLES);
    for (i = 0; i < n; i++) { var v = Value.v[i]; bucket[i] = v !== v ? 0 : (v >= 0.75 ? 3 : v >= 0.25 ? 2 : 1); }
  } else {
    var ramp = Value.scale === 'diverging' ? DIVERGING_RAMP : SEQUENTIAL_RAMP;
    Styles = [NO_VALUE_STYLE].concat(ramp.map(function (c, k) {
      var emphasis = Value.scale === 'diverging' ? Math.abs(k - 3) / 3 : k / 5;
      return { color: c, radius: 1 + 0.35 * emphasis, ring: 'rgba(0,0,0,.4)' };
    }));
    var steps = ramp.length, span = Value.hi - Value.lo;
    for (i = 0; i < n; i++) {
      var x = Value.v[i];
      if (x !== x) { bucket[i] = 0; continue; }
      var step = Math.floor((x - Value.lo) / span * steps);
      bucket[i] = 1 + Math.max(0, Math.min(steps - 1, step));
    }
  }
  legend_render();
}

// ---------------------------------------------------------------- which samples are shown

function coverage_ok(i) {
  if (View.coverage_min <= 0) return true;
  if (Samples.kind[i] === 0 || Samples.kind[i] === 4) return true;      // complete genomes and arrays
  return Samples.coverage[i] >= View.coverage_min;                      // NaN fails, as it should
}
function time_ok(i) {
  var bp = Samples.bp[i];
  return bp >= View.time_lo && (bp <= View.time_hi || View.time_hi >= TIME_OLDEST);
}
function filter_update() {
  var shown_count = 0;
  for (var i = 0; i < Samples.count; i++) {
    var ok = Samples.ux[i] === Samples.ux[i] && View.kind_on[Samples.kind[i]] && coverage_ok(i) && time_ok(i);
    Samples.shown[i] = ok ? 1 : 0;
    if (ok) shown_count++;
  }
  $('count_line').innerHTML = '<b>' + number_text(shown_count) + '</b> of ' + number_text(Samples.count) + ' people shown';
}

// ---------------------------------------------------------------- the frame loop

var Frame = { dirty: true, sharp: false, last_change: 0, last_time: 0, point_size: 2 };

function redraw() { Frame.dirty = true; }
function view_changed() { filter_update(); colors_update(); timeline_draw(); redraw(); }

function globe_frame(now) {
  var dt = Math.min(0.1, (now - Frame.last_time) / 1000 || 0);
  Frame.last_time = now;
  if (View.spin) { globe_set_view(Globe.lon + dt * 5, Globe.lat, Globe.zoom); Frame.dirty = true; }
  if (View.playing) time_play_step(dt);

  if (Frame.dirty) {
    globe_paint(0.5);                           // moving: half resolution keeps the frame rate up
    Frame.dirty = false; Frame.sharp = false; Frame.last_change = now;
  } else if (!Frame.sharp && now - Frame.last_change > 160) {
    globe_paint(Math.min(Globe.dpr, 1.25));     // nothing is moving: one careful pass
    Frame.sharp = true;
  }
  requestAnimationFrame(globe_frame);
}

function globe_paint(quality) {
  globe_set_view(Globe.lon, Globe.lat, Globe.zoom);
  globe_draw_sphere(quality);
  globe_draw_lines();
  if (View.region && Value.active) globe_draw_circle(View.region.lon, View.region.lat, View.region.km, 'rgba(255,255,255,0.65)');
  Frame.point_size = globe_draw_points(Samples.count, Samples.ux, Samples.uy, Samples.uz, Samples.shown, Samples.bucket, Styles, Samples.screen_x, Samples.screen_y);
  marker_draw(Picked.a, 'A', '#ffcf5c');
  marker_draw(Picked.b, 'B', '#b9f27c');
  scale_bar_update();
}

// ---------------------------------------------------------------- the length scale
//
// On a globe seen from afar, a kilometre takes up the most screen at the centre of the view
// and less toward the rim. The bar is true at the centre.

var SCALE_LENGTHS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];     // km
var Scale_shown = 0;

function scale_bar_update() {
  var km_per_pixel = EARTH_RADIUS_KM / Globe.radius, km = SCALE_LENGTHS[0];
  for (var k = 0; k < SCALE_LENGTHS.length; k++) if (SCALE_LENGTHS[k] / km_per_pixel <= 130) km = SCALE_LENGTHS[k];
  var width = Math.round(km / km_per_pixel);
  if (km * 10000 + width === Scale_shown) return;
  Scale_shown = km * 10000 + width;
  var miles = km * 0.621371;
  $('scale_line').style.width = width + 'px';
  $('scale_text').textContent = number_text(km) + ' km · ' + (miles < 10 ? miles.toFixed(1) : number_text(miles >= 100 ? Math.round(miles / 10) * 10 : miles)) + ' mi';
}

// ---------------------------------------------------------------- ice sheets and sea level
//
// The slider under the time bar picks a moment. From it we look up how far the sea stood below
// today's level and which ice-sheet outline applies, and rebuild the globe's surface.

function paleo_sea_level(bp) {
  var at = Math.min(bp / Paleo.sea_step, Paleo.sea.length - 1), k = Math.min(Math.floor(at), Paleo.sea.length - 2);
  if (k < 0) return Paleo.sea[0];
  return Paleo.sea[k] + (Paleo.sea[k + 1] - Paleo.sea[k]) * (at - k);
}

// In "follow" mode the moment is the middle of the time window; a window open at both ends means today.
function paleo_moment() {
  if (!Paleo.follow) return Paleo.bp;
  var everything = View.time_lo <= 0 && View.time_hi >= TIME_OLDEST;
  if (everything || View.time_hi <= 0) return 0;
  var middle = (bp_to_time(View.time_lo) + bp_to_time(Math.min(View.time_hi, TIME_OLDEST))) / 2;
  return round_years(time_to_bp(middle));
}

function paleo_update() {
  Paleo.bp = paleo_moment();
  if (Paleo.ready) {
    var drop = Math.max(0, Math.round(-paleo_sea_level(Paleo.bp)));
    var frame = Math.min(Paleo.ice.length - 1, Math.round(Paleo.bp / Paleo.ice_step));
    if (drop !== Paleo.drop || frame !== Paleo.frame) {
      Paleo.drop = drop; Paleo.frame = frame;
      globe_surface_build(drop, Paleo.ice[frame]);
      redraw();
    }
  }
  paleo_render();
}

function paleo_render() {
  var slider = $('paleo_slider'), text;
  slider.disabled = !Paleo.ready;
  slider.value = Math.round((1 - bp_to_time(Paleo.bp)) * 1000);
  if (Paleo.failed) text = 'Ice and sea-level data could not be loaded.';
  else if (!Paleo.ready) text = 'loading…';
  else {
    var ice_years = Paleo.frame * Paleo.ice_step;
    text = '<b>' + (Paleo.bp <= 0 ? 'Today' : number_text(Paleo.bp) + ' years ago') + '</b> · sea ' +
           (Paleo.drop === 0 ? 'at today\'s level' : Paleo.drop + ' m lower') +
           ' · <span class="swatch" style="background:rgb(' + GLOBE_SURFACE[ICE].join(',') + ')"></span>ice sheets' +
           (ice_years !== Paleo.bp ? ' (as of ' + number_text(ice_years) + ')' : '') + cite('gowan2021') +
           ' <span class="swatch" style="background:rgb(' + GLOBE_SURFACE[DRY_SEA_FLOOR].join(',') + ')"></span>dry sea floor' + cite('spratt2016,etopo5');
  }
  $('paleo_text').innerHTML = text;
  $('paleo_follow').setAttribute('aria-pressed', Paleo.follow);
}

function paleo_slider_moved(value) {
  Paleo.follow = false;
  Paleo.bp = round_years(Math.min(TIME_OLDEST, time_to_bp(1 - value / 1000)));
  paleo_update();
}

// The sea-floor depths arrive as a greyscale picture: one pixel per map cell, brightness = metres.
function image_bytes(path) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onload = function () {
      var canvas = document.createElement('canvas');
      canvas.width = img.width; canvas.height = img.height;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      var rgba = ctx.getImageData(0, 0, img.width, img.height).data, out = new Uint8Array(img.width * img.height);
      for (var i = 0; i < out.length; i++) out[i] = rgba[i * 4];
      resolve(out);
    };
    img.onerror = function () { reject(new Error('Could not load ' + path)); };
    img.src = path;
  });
}

async function paleo_load() {
  try {
    var loaded = await Promise.all([fetch_json('data/paleo.json'), image_bytes('data/depth.png')]);
    var file = loaded[0], depth = loaded[1], sum = 0;
    if (file.width !== Globe.land_w || depth.length !== Globe.land.length) throw new Error('The depth map does not match the land map.');
    for (var i = 0; i < depth.length; i++) sum += depth[i];
    if (sum !== file.depth_check) throw new Error('The depth map was altered on the way in.');   // a browser that recolours images would spoil it
    Globe.depth = depth;
    Paleo.sea_step = file.sea_step_years; Paleo.sea = file.sea_metres;
    Paleo.ice_step = file.ice_step_years; Paleo.ice = file.ice_frames.map(bytes_from_base64);
    Paleo.ready = true; Paleo.drop = -1;          // force the first build: today has ice sheets too
  } catch (error) {
    Paleo.failed = error.message;
  }
  paleo_update();
}

function marker_draw(person, letter, color) {
  if (person < 0 || Samples.ux[person] !== Samples.ux[person]) return;
  var p = globe_project(Samples.ux[person], Samples.uy[person], Samples.uz[person]);
  if (!p.visible) return;
  var ctx = Globe.ctx;
  ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, 2 * Math.PI);
  ctx.strokeStyle = '#0a1420'; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(p.x + 12, p.y - 12, 8, 0, 2 * Math.PI);
  ctx.fillStyle = color; ctx.fill();
  ctx.fillStyle = '#0a1420'; ctx.font = '600 11px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(letter, p.x + 12, p.y - 11.5);
}

function globe_fly_to(lon, lat, zoom) {
  View.spin = false;
  globe_set_view(lon, lat, zoom);
  redraw();
}

// ---------------------------------------------------------------- mouse, touch, keys

var Pointer = { down: {}, count: 0, moved: 0, last_x: 0, last_y: 0, pinch: 0 };

function globe_input_init() {
  var canvas = Globe.canvas;

  canvas.addEventListener('pointerdown', function (ev) {
    canvas.setPointerCapture(ev.pointerId);
    Pointer.down[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
    Pointer.count = Object.keys(Pointer.down).length;
    Pointer.moved = 0; Pointer.last_x = ev.clientX; Pointer.last_y = ev.clientY; Pointer.pinch = 0;
    View.spin = false;
    canvas.classList.add('dragging');
    site_list_hide();
  });

  canvas.addEventListener('pointermove', function (ev) {
    var box = canvas.getBoundingClientRect();
    if (!Pointer.down[ev.pointerId]) { hover_at(ev.clientX - box.left, ev.clientY - box.top); return; }
    Pointer.down[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
    if (Pointer.count >= 2) {
      var ids = Object.keys(Pointer.down), p = Pointer.down[ids[0]], q = Pointer.down[ids[1]];
      var spread = Math.hypot(p.x - q.x, p.y - q.y);
      if (Pointer.pinch) globe_set_view(Globe.lon, Globe.lat, Globe.zoom * spread / Pointer.pinch);
      Pointer.pinch = spread; Pointer.moved += 10;
      redraw(); return;
    }
    var dx = ev.clientX - Pointer.last_x, dy = ev.clientY - Pointer.last_y;
    Pointer.last_x = ev.clientX; Pointer.last_y = ev.clientY;
    Pointer.moved += Math.abs(dx) + Math.abs(dy);
    var degrees_per_pixel = DEG / Globe.radius;
    globe_set_view(Globe.lon - dx * degrees_per_pixel / Math.max(0.3, Math.cos(Globe.lat * RAD)), Globe.lat + dy * degrees_per_pixel, Globe.zoom);
    tooltip_hide();
    redraw();
  });

  function release(ev) {
    if (!Pointer.down[ev.pointerId]) return;
    delete Pointer.down[ev.pointerId];
    Pointer.count = Object.keys(Pointer.down).length;
    if (Pointer.count === 0) {
      canvas.classList.remove('dragging');
      if (Pointer.moved < 5) {
        var box = canvas.getBoundingClientRect();
        click_at(ev.clientX - box.left, ev.clientY - box.top);
      }
    }
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('pointerleave', tooltip_hide);

  canvas.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    View.spin = false;
    globe_set_view(Globe.lon, Globe.lat, Globe.zoom * Math.exp(-ev.deltaY * 0.0016));
    redraw();
  }, { passive: false });

  canvas.addEventListener('keydown', function (ev) {
    var step = 12 / Globe.zoom, used = true;
    if (ev.key === 'ArrowLeft') globe_set_view(Globe.lon - step, Globe.lat, Globe.zoom);
    else if (ev.key === 'ArrowRight') globe_set_view(Globe.lon + step, Globe.lat, Globe.zoom);
    else if (ev.key === 'ArrowUp') globe_set_view(Globe.lon, Globe.lat + step, Globe.zoom);
    else if (ev.key === 'ArrowDown') globe_set_view(Globe.lon, Globe.lat - step, Globe.zoom);
    else if (ev.key === '+' || ev.key === '=') globe_set_view(Globe.lon, Globe.lat, Globe.zoom * 1.25);
    else if (ev.key === '-') globe_set_view(Globe.lon, Globe.lat, Globe.zoom / 1.25);
    else used = false;
    if (used) { ev.preventDefault(); View.spin = false; redraw(); }
  });

  window.addEventListener('resize', function () { globe_resize(); timeline_resize(); redraw(); });
}

// Everyone drawn within a few pixels of a screen position: the people buried at one site.
function people_near(sx, sy, reach) {
  var out = [];
  for (var i = 0; i < Samples.count; i++) {
    var x = Samples.screen_x[i];
    if (x !== x) continue;
    var dx = x - sx, dy = Samples.screen_y[i] - sy;
    if (dx * dx + dy * dy <= reach * reach) out.push(i);
  }
  return out;
}

function hover_at(sx, sy) {
  var i = globe_pick(Samples.count, Samples.screen_x, Samples.screen_y, sx, sy, 8);
  if (i < 0) { tooltip_hide(); return; }
  var here = people_near(Samples.screen_x[i], Samples.screen_y[i], 2.5).length;
  var html = '<b>' + esc(Samples.group[i]) + '</b><br><span class="sub">' + esc(Samples.locality[i] || Samples.country[i]) + ' · ' + years_ago_text(Samples.bp[i]) + '</span>';
  if (Value.active && View.color === 'value' && Value.v[i] === Value.v[i]) html += '<br><span class="sub">' + esc(value_text(i)) + '</span>';
  if (here > 1) html += '<br><span class="sub">' + here + ' people at this spot. Click to list them.</span>';
  tooltip_show(html, sx, sy);
}

function tooltip_show(html, sx, sy) {
  var tip = $('tooltip');
  tip.innerHTML = html; tip.style.display = 'block';
  var x = Math.min(sx + 14, Globe.width - tip.offsetWidth - 6), y = sy + 16;
  if (y + tip.offsetHeight > Globe.height - 4) y = sy - tip.offsetHeight - 10;
  tip.style.left = Math.max(4, x) + 'px'; tip.style.top = Math.max(4, y) + 'px';
}
function tooltip_hide() { $('tooltip').style.display = 'none'; }

function click_at(sx, sy) {
  var i = globe_pick(Samples.count, Samples.screen_x, Samples.screen_y, sx, sy, 9);
  if (i < 0) { site_list_hide(); return; }
  var here = people_near(Samples.screen_x[i], Samples.screen_y[i], 2.5);
  if (here.length === 1) { site_list_hide(); person_pick(i); return; }
  here.sort(function (a, b) { return Samples.bp[b] - Samples.bp[a]; });
  site_list_show(here, sx, sy);
}

function site_list_show(people, sx, sy) {
  var box = $('site_list'), limit = 150;
  var html = '<header><span>' + people.length + ' people here' + (people.length > limit ? ', oldest ' + limit + ' listed' : '') + '. Pick one.</span><button class="mini" data-action="site-close">Close</button></header>';
  for (var k = 0; k < Math.min(limit, people.length); k++) {
    var i = people[k];
    html += '<button class="row" data-action="pick" data-person="' + i + '"><span class="dot" style="background:' + KINDS[Samples.kind[i]].color + '"></span>' +
            '<span><span class="id">' + esc(Samples.id[i]) + '</span><br><span class="when">' + esc(Samples.group[i]) + '</span></span>' +
            '<span class="when">' + years_ago_text(Samples.bp[i]) + '</span></button>';
  }
  box.innerHTML = html; box.style.display = 'block'; box.scrollTop = 0;
  var x = Math.min(sx + 12, Globe.width - 310), y = Math.min(sy + 12, Globe.height - Math.min(320, box.offsetHeight) - 6);
  box.style.left = Math.max(6, x) + 'px'; box.style.top = Math.max(6, y) + 'px';
  tooltip_hide();
}
function site_list_hide() { $('site_list').style.display = 'none'; }

// ---------------------------------------------------------------- top bar and legend

var Kind_count = [0, 0, 0, 0, 0, 0];      // people loaded of each kind; kinds with none are left out of the lists

function topbar_render() {
  var html = '<span class="bar-label">Datasets</span>';
  Datasets.forEach(function (d, k) {
    var state = d.loaded ? number_text(d.people) + ' people' : d.loading ? 'loading…' : 'click to load';
    html += '<button class="chip" aria-pressed="' + d.loaded + '" data-action="dataset" data-which="' + k + '" title="' + esc(d.name) + '">' +
            (k + 1) + '. ' + esc(d.name) + ' <span class="n">' + state + '</span></button>';
  });
  $('dataset_buttons').innerHTML = html;

  var counts = Kind_count.fill(0);
  for (var i = 0; i < Samples.count; i++) counts[Samples.kind[i]]++;
  html = '<span class="bar-label">Show</span>';
  KINDS.forEach(function (kind, k) {
    if (!counts[k]) return;
    html += '<span class="chip-wrap"><button class="chip" aria-pressed="' + View.kind_on[k] + '" data-action="kind" data-kind="' + k + '">' +
            '<span class="dot" style="background:' + kind.color + '"></span>' + esc(kind.name) + ' <span class="n">' + number_text(counts[k]) + '</span></button>' + note_link(k) + '</span>';
  });
  $('kind_chips').innerHTML = html;

  $('coverage_select').innerHTML = COVERAGE_STEPS.map(function (s) {
    return '<option value="' + s.min + '"' + (s.min === View.coverage_min ? ' selected' : '') + '>' + s.label + '</option>';
  }).join('');
  notes_render(counts);
}

// ---------------------------------------------------------------- notes at the bottom of the page
//
// One numbered note per kind of data. note_link() makes the raised numbers that point here.

function notes_render(counts) {
  var html = '<div class="inner"><h2>' + NOTES_TEXT.title + '</h2><p class="lede">' + NOTES_TEXT.lede + '</p><ol>';
  KINDS.forEach(function (kind, k) {
    var tags = (kind.suffix ? '<span class="tag">sample names end in ' + kind.suffix + '</span>' : '') +
               (counts[k] ? '<span class="tag">' + number_text(counts[k]) + ' people loaded</span>' : '<span class="tag">none loaded yet</span>');
    html += '<li id="note_' + (k + 1) + '"><h3><span class="dot" style="background:' + kind.color + '"></span>' + esc(kind.name) + tags + '</h3>' +
            kind.note.map(function (p, n) {
              var back = n === kind.note.length - 1 ? ' <a class="back" href="#app" data-note-back="1" aria-label="Back to the globe">↩</a>' : '';
              return '<p>' + rich(p) + back + '</p>';
            }).join('') + '</li>';
  });
  html += '</ol><h2 id="sources">' + SOURCES_TEXT.title + '</h2><p class="lede">' + SOURCES_TEXT.lede + '</p><ol class="sources" start="' + (KINDS.length + 1) + '">';
  SOURCES.forEach(function (source) {
    var url = source_url(source);
    html += '<li id="source_' + source.key + '"><p>' + esc(source.who) + ' (' + source.year + '). ' +
            (url ? '<a class="title" href="' + url + '" target="_blank" rel="noopener">' + esc(source.title) + '</a>' : '<span class="title">' + esc(source.title) + '</span>') +
            '. <i>' + esc(source.where) + '</i>.</p><p class="gist">' + esc(source.gist) +
            ' <a class="back" href="#app" data-note-back="1" aria-label="Back to where you were">↩</a></p></li>';
  });
  $('notes').innerHTML = html + '</ol></div>';
}

// Go down to a note or a source at the bottom of the page, remembering where we came from.
function entry_open(id, from) {
  var entry = $(id);
  if (!entry) return;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (from) Pop.came_from = from;
  pop_hide();
  entry.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
  entry.classList.add('flash');
  setTimeout(function () { entry.classList.remove('flash'); }, 2200);
}

// The ↩ after each entry returns to the number that was clicked, if it is still on the page.
function entry_back() {
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var from = Pop.came_from;
  Pop.came_from = null;
  if (from && document.contains(from) && !from.closest('#notes')) {
    from.scrollIntoView({ block: 'center' });
    // on a wide screen the number sits inside the first screenful, so the page itself goes back to the top
    if (from.getBoundingClientRect().top + window.scrollY < window.innerHeight - 40) window.scrollTo(0, 0);
  } else window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
}

function legend_render() {
  var html = '<div class="flow"><span class="bar-label" style="align-self:center">Colour</span>';
  [['kind', 'data kind'], ['age', 'age']].concat(Value.active ? [['value', 'result']] : []).forEach(function (m) {
    html += '<button class="mini" aria-pressed="' + (View.color === m[0]) + '" data-action="color" data-mode="' + m[0] + '">' + m[1] + '</button>';
  });
  html += '</div>';

  if (View.color === 'kind') {
    html += '<div class="rows repeats-top-bar">' + KINDS.map(function (k, n) {
      return View.kind_on[n] && Kind_count[n] ? '<div class="row"><span class="dot" style="background:' + k.color + '"></span><span>' + term(k.term, k.name) + note_link(n) + '</span></div>' : '';
    }).join('') + '</div>';
  } else if (View.color === 'age') {
    html += '<div class="rows">' + AGE_BINS.map(function (b) {
      return '<div class="row"><span class="dot" style="background:' + b.color + '"></span>' + b.label + '</div>';
    }).join('') + '</div>';
  } else {
    html += '<div><b>' + esc(Value.title) + '</b></div>';
    if (Value.scale === 'carrier') {
      html += '<div class="rows">' + CARRIER_STYLES.slice().reverse().map(function (s) {
        return '<div class="row"><span class="dot" style="background:' + s.color + '"></span>' + s.label + '</div>';
      }).join('') + '<div class="row"><span class="dot" style="background:' + NO_VALUE_STYLE.color + '"></span>position not read</div></div>';
    } else {
      var ramp = Value.scale === 'diverging' ? DIVERGING_RAMP : SEQUENTIAL_RAMP;
      html += '<div class="ramp">' + ramp.map(function (c) { return '<span style="background:' + c + '"></span>'; }).join('') + '</div>' +
              '<div class="ends"><span>' + esc(Value.low) + '</span><span>' + esc(Value.high) + '</span></div>' +
              '<div class="row"><span class="dot" style="background:' + NO_VALUE_STYLE.color + '"></span>no result for this person</div>';
    }
  }
  $('legend').innerHTML = html;
}

// ---------------------------------------------------------------- the time bar

var Timeline = { canvas: null, ctx: null, width: 0, height: 66, pad: 14, drag: null, bins: null };
var TIME_TICKS = [0, 500, 1000, 2000, 5000, 10000, 20000, 50000];

function timeline_init() {
  Timeline.canvas = $('timeline');
  Timeline.ctx = Timeline.canvas.getContext('2d');
  timeline_resize();
  var c = Timeline.canvas;

  function t_at(ev) {
    var box = c.getBoundingClientRect();
    var x = (ev.clientX - box.left - Timeline.pad) / (Timeline.width - 2 * Timeline.pad);
    return Math.max(0, Math.min(1, 1 - x));              // past on the left, today on the right
  }
  c.addEventListener('pointerdown', function (ev) {
    c.setPointerCapture(ev.pointerId);
    View.playing = false; time_buttons_render();
    var t = t_at(ev), lo = bp_to_time(View.time_lo), hi = View.time_hi >= TIME_OLDEST ? 1 : bp_to_time(View.time_hi);
    var grab = 14 / (Timeline.width - 2 * Timeline.pad);
    if (Math.abs(t - lo) < grab && Math.abs(t - lo) <= Math.abs(t - hi)) Timeline.drag = { what: 'lo' };
    else if (Math.abs(t - hi) < grab) Timeline.drag = { what: 'hi' };
    else if (t > lo && t < hi) Timeline.drag = { what: 'both', from: t, lo: lo, hi: hi };
    else Timeline.drag = { what: Math.abs(t - lo) < Math.abs(t - hi) ? 'lo' : 'hi' };
    timeline_drag(t);
  });
  c.addEventListener('pointermove', function (ev) { if (Timeline.drag) timeline_drag(t_at(ev)); });
  c.addEventListener('pointerup', function () { Timeline.drag = null; time_settled(); });
  c.addEventListener('pointercancel', function () { Timeline.drag = null; });
}

function timeline_drag(t) {
  var lo = bp_to_time(View.time_lo), hi = View.time_hi >= TIME_OLDEST ? 1 : bp_to_time(View.time_hi), d = Timeline.drag;
  if (d.what === 'lo') lo = Math.min(t, hi);
  else if (d.what === 'hi') hi = Math.max(t, lo);
  else { var shift = Math.max(-d.lo, Math.min(1 - d.hi, t - d.from)); lo = d.lo + shift; hi = d.hi + shift; }
  time_set_t(lo, hi);
}

function time_set_t(lo, hi) {
  View.time_lo = lo <= 0.004 ? 0 : round_years(time_to_bp(lo));
  View.time_hi = hi >= 0.996 ? 1e9 : round_years(time_to_bp(hi));
  time_changed();
}
function time_set(lo_bp, hi_bp) { View.time_lo = lo_bp; View.time_hi = hi_bp; time_changed(); }
function time_changed() { filter_update(); timeline_draw(); time_buttons_render(); chart_time_draw(); paleo_update(); redraw(); }

function time_buttons_render() {
  var lo = View.time_lo, hi = View.time_hi, text;
  if (lo === 0 && hi >= TIME_OLDEST) text = 'All of time';
  else if (hi === 0) text = 'Living people only';
  else if (hi >= TIME_OLDEST) text = 'Older than ' + years_ago_text(lo).replace(' ago', '');
  else text = (lo === 0 ? 'Today' : number_text(lo)) + ' to ' + number_text(hi) + ' years ago';
  var small = (hi > 0 && hi < TIME_OLDEST) ? '<small>' + calendar_text(hi) + ' to ' + (lo === 0 ? 'now' : calendar_text(lo)) + '</small>' : '';
  $('time_text').innerHTML = text + small;

  $('era_buttons').innerHTML = ERAS.map(function (era, k) {
    var on = era.lo === lo && (era.hi === hi || (era.hi >= TIME_OLDEST && hi >= TIME_OLDEST));
    return '<button class="mini" aria-pressed="' + on + '" data-action="era" data-era="' + k + '">' + era.name + '</button>';
  }).join('');
  $('play_button').textContent = View.playing ? 'Pause' : 'Play through time';
  $('play_button').setAttribute('aria-pressed', View.playing);
}

// Lists that depend on who is shown are rebuilt once the dragging stops, not on every pixel.
function time_settled() {
  if (Tab.current === 'sweep' && SweepUI.done) panel_render();
}

// Slide a fixed-width window from the deep past to today.
var Play = { t: 1, width: 0.09 };
function time_play_toggle() {
  View.playing = !View.playing;
  if (View.playing) { Play.t = 1 - Play.width; View.spin = false; }
  time_buttons_render();
}
function time_play_step(dt) {
  Play.t -= dt / 26;
  if (Play.t <= 0) { Play.t = 0; View.playing = false; }
  time_set_t(Play.t, Play.t + Play.width);
  if (!View.playing) time_settled();
}

function timeline_resize() {
  var c = Timeline.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
  Timeline.width = c.getBoundingClientRect().width;
  c.width = Math.round(Timeline.width * dpr); c.height = Math.round(Timeline.height * dpr);
  Timeline.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  timeline_draw();
}

function timeline_draw() {
  var ctx = Timeline.ctx, W = Timeline.width, H = Timeline.height, pad = Timeline.pad;
  if (!ctx || W < 20) return;
  var inner = W - 2 * pad, base = H - 20, top = 4;
  function x_of(t) { return pad + (1 - t) * inner; }
  ctx.clearRect(0, 0, W, H);

  // how many samples of the enabled kinds fall in each slice of time
  var BINS = Math.max(40, Math.min(160, Math.floor(inner / 5)));
  var bins = new Float32Array(BINS), tallest = 1, i;
  for (i = 0; i < Samples.count; i++) {
    if (!View.kind_on[Samples.kind[i]] || !coverage_ok(i) || Samples.ux[i] !== Samples.ux[i]) continue;
    var b = Math.min(BINS - 1, Math.floor(bp_to_time(Samples.bp[i]) * BINS));
    bins[b]++;
  }
  for (i = 0; i < BINS; i++) tallest = Math.max(tallest, bins[i]);

  var lo = bp_to_time(View.time_lo), hi = View.time_hi >= TIME_OLDEST ? 1 : bp_to_time(View.time_hi);
  ctx.fillStyle = 'rgba(255,207,92,0.10)';
  ctx.fillRect(x_of(hi), top, x_of(lo) - x_of(hi), base - top);

  var bar = inner / BINS;
  for (i = 0; i < BINS; i++) {
    if (!bins[i]) continue;
    var t_mid = (i + 0.5) / BINS, inside = t_mid >= lo - 1e-6 && t_mid <= hi + 1e-6;
    var h = Math.max(1.5, Math.sqrt(bins[i] / tallest) * (base - top - 2));      // square-root scale: today's thousands would flatten the rest
    ctx.fillStyle = inside ? '#e7b95a' : '#3a5068';
    ctx.fillRect(x_of((i + 1) / BINS) + 0.5, base - h, Math.max(1, bar - 1), h);
  }

  ctx.fillStyle = '#263b52'; ctx.fillRect(pad, base, inner, 1);
  ctx.font = '11px "IBM Plex Sans", sans-serif'; ctx.textBaseline = 'top';
  TIME_TICKS.forEach(function (bp) {
    var x = x_of(bp_to_time(bp));
    ctx.fillStyle = '#263b52'; ctx.fillRect(Math.round(x), base, 1, 4);
    ctx.fillStyle = '#a3b3c3';
    ctx.textAlign = bp === 0 ? 'right' : bp === 50000 ? 'left' : 'center';
    ctx.fillText(bp === 0 ? 'today' : bp === 50000 ? '50,000+ years ago' : number_text(bp), bp === 0 ? pad + inner : x, base + 6);
  });

  [lo, hi].forEach(function (t) {
    var x = Math.round(x_of(t));
    ctx.fillStyle = '#ffcf5c'; ctx.fillRect(x - 1, top - 2, 2, base - top + 4);
    ctx.beginPath(); ctx.arc(x, top + 3, 5, 0, 2 * Math.PI); ctx.fill();
  });
}
