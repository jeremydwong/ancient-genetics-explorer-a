// charts.js
//
// Two kinds of picture for the side panel:
//   1. the time chart: one dot per person, time across, the current Value up, with binned averages
//   2. bar rows built as plain HTML (frequencies, and dot-and-whisker rows for test results)

// ---------------------------------------------------------------- the time chart

var Chart = {
  canvas: null, ctx: null, width: 0, height: 210,
  people: [], px: [], py: [],                 // the dots, in screen coordinates
  means: [],                                  // { x, y, lo, hi, value, se, count, bp_lo, bp_hi }
  left: 44, right: 10, top: 10, bottom: 26,
  t_max: 1, y_lo: 0, y_hi: 1,
};

function chart_people() {
  var out = [];
  for (var i = 0; i < Samples.count; i++) {
    if (Value.v[i] !== Value.v[i]) continue;
    if (!View.kind_on[Samples.kind[i]] || !coverage_ok(i)) continue;
    if (!in_region(i, View.region)) continue;
    out.push(i);
  }
  return out;
}

// Split people (sorted old to young) into groups of similar size and average each.
// Living people always form their own group: there are thousands of them and they would swamp the rest.
function chart_bins(people) {
  var ancient = people.filter(function (i) { return Samples.bp[i] > 0; });
  var living = people.filter(function (i) { return Samples.bp[i] <= 0; });
  ancient.sort(function (a, b) { return Samples.bp[b] - Samples.bp[a]; });
  var lists = [], bin_count = Math.max(1, Math.min(12, Math.floor(ancient.length / 12)));
  for (var b = 0; b < bin_count && ancient.length; b++) {
    lists.push(ancient.slice(Math.floor(b * ancient.length / bin_count), Math.floor((b + 1) * ancient.length / bin_count)));
  }
  if (living.length) lists.push(living);

  return lists.filter(function (l) { return l.length >= 3; }).map(function (list) {
    var sum = 0, sum_sq = 0, weight = 0, bp_sum = 0, n = list.length;
    for (var k = 0; k < n; k++) {
      var i = list[k], v = Value.v[i];
      // for a carried variant, a complete genome is two observations and a single read is one
      var w = Value.scale === 'carrier' && Samples.diploid[i] ? 2 : 1;
      sum += w * v; sum_sq += w * v * v; weight += w; bp_sum += Samples.bp[i];
    }
    var mean = sum / weight, variance = Math.max(0, sum_sq / weight - mean * mean);
    var se = Value.scale === 'carrier' ? Math.sqrt(Math.max(mean * (1 - mean), 0.25 / weight) / weight) : Math.sqrt(variance / n);
    return { value: mean, se: se, count: n, bp: bp_sum / n, bp_lo: Samples.bp[list[n - 1]], bp_hi: Samples.bp[list[0]] };
  });
}

function chart_time_draw() {
  var canvas = $('time_chart');
  if (!canvas || !Value.active) return;
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  Chart.canvas = canvas; Chart.ctx = canvas.getContext('2d');
  Chart.width = canvas.getBoundingClientRect().width;
  canvas.width = Math.round(Chart.width * dpr); canvas.height = Math.round(Chart.height * dpr);
  var ctx = Chart.ctx, W = Chart.width, H = Chart.height;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  var people = chart_people(), i, k;
  Chart.people = people; Chart.px = new Float32Array(people.length); Chart.py = new Float32Array(people.length);
  var plot_w = W - Chart.left - Chart.right, plot_h = H - Chart.top - Chart.bottom;

  ctx.font = '11px "IBM Plex Sans", sans-serif';
  if (people.length === 0) {
    ctx.fillStyle = '#a3b3c3'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('No one in this region has a result yet.', W / 2, H / 2);
    Chart.means = [];
    return;
  }

  // across: time on the same stretched scale as the time bar, oldest on the left
  var oldest = 0;
  for (k = 0; k < people.length; k++) oldest = Math.max(oldest, Samples.bp[people[k]]);
  Chart.t_max = Math.max(bp_to_time(Math.min(oldest, TIME_OLDEST)) * 1.03, bp_to_time(1500));
  function x_of(bp) { return Chart.left + (1 - bp_to_time(bp) / Chart.t_max) * plot_w; }

  // up: the value
  var is_carrier = Value.scale === 'carrier', is_fraction = Value.scale === 'fraction';
  if (is_carrier || is_fraction) { Chart.y_lo = 0; Chart.y_hi = 1; }
  else {
    var sorted = people.map(function (p) { return Value.v[p]; }).sort(function (a, b) { return a - b; });
    var lo = percentile(sorted, 0.01), hi = percentile(sorted, 0.99);
    if (Value.scale === 'diverging') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    var margin = (hi - lo) * 0.08 || 1;
    Chart.y_lo = lo - margin; Chart.y_hi = hi + margin;
  }
  function y_of(v) { return Chart.top + (1 - (Math.max(Chart.y_lo, Math.min(Chart.y_hi, v)) - Chart.y_lo) / (Chart.y_hi - Chart.y_lo)) * plot_h; }

  // the time window chosen on the globe
  var win_lo = x_of(Math.min(View.time_hi, TIME_OLDEST)), win_hi = x_of(View.time_lo);
  ctx.fillStyle = 'rgba(255,207,92,0.07)';
  ctx.fillRect(Math.max(Chart.left, win_lo), Chart.top, Math.min(win_hi, W - Chart.right) - Math.max(Chart.left, win_lo), plot_h);

  // axes: quiet
  ctx.strokeStyle = '#263b52'; ctx.lineWidth = 1; ctx.fillStyle = '#a3b3c3';
  ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
  var y_ticks = is_carrier || is_fraction ? [0, 0.5, 1] : chart_nice_ticks(Chart.y_lo, Chart.y_hi, 4);
  y_ticks.forEach(function (v) {
    var y = Math.round(y_of(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(Chart.left, y); ctx.lineTo(W - Chart.right, y); ctx.stroke();
    ctx.fillText(chart_axis_text(v), Chart.left - 6, y);
  });
  if (Value.scale === 'diverging') {
    ctx.strokeStyle = '#74879a';
    ctx.beginPath(); ctx.moveTo(Chart.left, Math.round(y_of(0)) + 0.5); ctx.lineTo(W - Chart.right, Math.round(y_of(0)) + 0.5); ctx.stroke();
  }
  ctx.textBaseline = 'top';
  TIME_TICKS.forEach(function (bp) {
    if (bp_to_time(bp) > Chart.t_max) return;
    var x = x_of(bp);
    ctx.textAlign = bp === 0 ? 'right' : 'center';
    ctx.fillText(bp === 0 ? 'today' : number_text(bp), bp === 0 ? W - Chart.right : x, H - Chart.bottom + 7);
    ctx.fillStyle = '#263b52'; ctx.fillRect(Math.round(x), H - Chart.bottom, 1, 4); ctx.fillStyle = '#a3b3c3';
  });

  // one dot per person; carriers are spread a little so stacked dots can be seen
  ctx.globalAlpha = people.length > 1500 ? 0.35 : 0.6;
  for (k = 0; k < people.length; k++) {
    i = people[k];
    var spread = is_carrier ? (((i * 2654435761) >>> 0) / 4294967296 - 0.5) * 0.09 : 0;
    var x = x_of(Samples.bp[i]) + (Samples.bp[i] <= 0 ? -(((i * 40503) >>> 0) % 9) : 0);
    var y = Math.max(Chart.top + 1, Math.min(H - Chart.bottom - 1, y_of(Value.v[i]) + spread * plot_h));
    Chart.px[k] = x; Chart.py[k] = y;
    ctx.fillStyle = Styles[Samples.bucket[i]] ? Styles[Samples.bucket[i]].color : '#8d99a6';
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  ctx.globalAlpha = 1;

  // averages of neighbouring people in time
  var bins = chart_bins(people);
  Chart.means = bins.map(function (b) {
    return { x: x_of(b.bp), y: y_of(b.value), lo: y_of(b.value - b.se), hi: y_of(b.value + b.se), value: b.value, se: b.se, count: b.count, bp_lo: b.bp_lo, bp_hi: b.bp_hi };
  });
  ctx.strokeStyle = '#e7eef5'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  ctx.beginPath();
  Chart.means.forEach(function (m, n) { if (n === 0) ctx.moveTo(m.x, m.y); else ctx.lineTo(m.x, m.y); });
  ctx.stroke();
  Chart.means.forEach(function (m) {
    ctx.strokeStyle = '#e7eef5'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(m.x, m.lo); ctx.lineTo(m.x, m.hi); ctx.stroke();
    ctx.beginPath(); ctx.arc(m.x, m.y, 4, 0, 2 * Math.PI);
    ctx.fillStyle = '#e7eef5'; ctx.fill();
    ctx.strokeStyle = '#111f2e'; ctx.lineWidth = 2; ctx.stroke();
  });
}

function chart_nice_ticks(lo, hi, wanted) {
  var raw = (hi - lo) / wanted, power = Math.pow(10, Math.floor(Math.log10(raw))), unit = raw / power;
  var step = (unit < 1.5 ? 1 : unit < 3.5 ? 2 : unit < 7.5 ? 5 : 10) * power, out = [];
  for (var v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-6 ? 0 : v);
  return out;
}

function chart_axis_text(v) {
  if (Value.format === 'percent') return Math.round(v * 100) + '%';
  if (Value.format === 'milli') return (v * 1000).toFixed(Math.abs(Chart.y_hi - Chart.y_lo) < 0.004 ? 1 : 0);
  return String(+v.toFixed(2));
}

// What is under the mouse: an average marker if one is close, otherwise the nearest dot.
function chart_hit(sx, sy) {
  for (var m = 0; m < Chart.means.length; m++) {
    var dx = Chart.means[m].x - sx, dy = Chart.means[m].y - sy;
    if (dx * dx + dy * dy < 64) return { mean: Chart.means[m] };
  }
  var best = -1, best_d = 100;
  for (var k = 0; k < Chart.people.length; k++) {
    var ex = Chart.px[k] - sx, ey = Chart.py[k] - sy, d = ex * ex + ey * ey;
    if (d < best_d) { best_d = d; best = k; }
  }
  return best >= 0 ? { person: Chart.people[best], x: Chart.px[best], y: Chart.py[best] } : null;
}

function chart_hover(ev) {
  var tip = $('chart_tip'), box = Chart.canvas.getBoundingClientRect();
  var sx = ev.clientX - box.left, sy = ev.clientY - box.top, hit = chart_hit(sx, sy);
  if (!hit) { tip.style.display = 'none'; Chart.canvas.style.cursor = 'default'; return; }
  var html;
  if (hit.mean) {
    var m = hit.mean;
    html = '<b>Average of ' + m.count + ' people</b><br><span class="sub">' +
           (m.bp_hi <= 0 ? 'living today' : number_text(round_years(m.bp_hi)) + ' to ' + number_text(round_years(m.bp_lo)) + ' years ago') + '</span><br>' +
           esc(value_number_text(m.value)) + ' <span class="sub">± ' + esc(value_number_text(m.se, true)) + '</span>';
  } else {
    var i = hit.person;
    html = '<b>' + esc(Samples.group[i]) + '</b><br><span class="sub">' + esc(Samples.id[i]) + ' · ' + years_ago_text(Samples.bp[i]) + '</span><br>' + esc(value_text(i)) +
           '<br><span class="sub">Click to select.</span>';
  }
  Chart.canvas.style.cursor = hit.mean ? 'default' : 'pointer';
  tip.innerHTML = html; tip.style.display = 'block';
  var x = Math.min(sx + 12, Chart.width - tip.offsetWidth - 2), y = sy + 14;
  if (y + tip.offsetHeight > Chart.height) y = sy - tip.offsetHeight - 8;
  tip.style.left = Math.max(0, x) + 'px'; tip.style.top = y + 'px';
}

function chart_click(ev) {
  var box = Chart.canvas.getBoundingClientRect();
  var hit = chart_hit(ev.clientX - box.left, ev.clientY - box.top);
  if (hit && hit.person !== undefined) person_pick(hit.person);
}

// The markup for a time chart; chart_time_draw fills it in after it is on the page.
function chart_time_html(caption) {
  return '<div class="chart-wrap"><canvas class="chart" id="time_chart" aria-label="' + esc(caption) + '"></canvas><div id="chart_tip" class="chart-tip"></div></div>' +
         '<p class="note">' + caption + '</p>';
}

// ---------------------------------------------------------------- bar rows
//
// rows: [{ name, value, text, title }]            a filled bar from 0 to max
function bars_fill_html(rows, max, color) {
  var html = '<div class="bars">';
  rows.forEach(function (r) {
    var width = r.value === r.value ? Math.max(0, Math.min(100, r.value / max * 100)) : 0;
    html += '<div class="row" title="' + esc(r.title || r.name) + '"><span class="name">' + esc(r.name) + '</span>' +
            '<span class="track">' + (r.value === r.value ? '<span class="fill" style="width:' + width.toFixed(1) + '%;' + (r.color || color ? 'background:' + (r.color || color) : '') + '"></span>' : '') + '</span>' +
            '<span class="num">' + esc(r.text) + '</span></div>';
  });
  return html + '</div>';
}

// rows: [{ name, value, se, text, sig, title }]   a dot with a ±2 SE whisker on a shared scale; zero is marked when in range
function bars_whisker_html(rows) {
  var lo = Infinity, hi = -Infinity;
  rows.forEach(function (r) { lo = Math.min(lo, r.value - 2 * r.se); hi = Math.max(hi, r.value + 2 * r.se); });
  if (lo > 0 && lo < (hi - lo) * 2) lo = 0;
  if (hi < 0 && -hi < (hi - lo) * 2) hi = 0;
  var pad = (hi - lo) * 0.05 || 1; lo -= pad; hi += pad;
  function at(v) { return ((v - lo) / (hi - lo) * 100).toFixed(1) + '%'; }

  var html = '<div class="bars">';
  rows.forEach(function (r) {
    html += '<div class="row" title="' + esc(r.title || r.name) + '"><span class="name">' + esc(r.name) + '</span><span class="track">' +
            (lo < 0 && hi > 0 ? '<span class="zero" style="left:' + at(0) + '"></span>' : '') +
            '<span class="whisker" style="left:' + at(r.value - 2 * r.se) + ';width:' + ((4 * r.se) / (hi - lo) * 100).toFixed(1) + '%"></span>' +
            '<span class="mark' + (r.sig ? ' sig' : '') + '" style="left:' + at(r.value) + '"></span></span>' +
            '<span class="num">' + esc(r.text) + '</span></div>';
  });
  return html + '</div>';
}
