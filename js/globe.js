// globe.js
//
// A small software renderer for the Earth. No libraries.
//
// The sphere is drawn pixel by pixel: for each pixel inside the disc we work out which
// latitude/longitude it is looking at and read "sea or land" from a bitmap.
// Coastlines, borders and the sample dots are then drawn on top as vectors.
//
// Orientation is two numbers (the longitude and latitude facing the viewer) plus a zoom.
// From them we build three perpendicular unit vectors, and everything else is dot products:
//     east  -> screen x      north -> screen y      out -> toward the viewer

var DEG = 180 / Math.PI, RAD = Math.PI / 180;
var EARTH_RADIUS_KM = 6371;

var Globe = {
  canvas: null, ctx: null,
  width: 0, height: 0, dpr: 1,                 // size in CSS pixels, and device pixel ratio
  cx: 0, cy: 0, radius: 100,                   // disc centre and radius, CSS pixels
  lon: 20, lat: 30, zoom: 1,
  east: [0, 0, 0], north: [0, 0, 0], out: [0, 0, 0],

  land: null, land_w: 0, land_h: 0,            // today: 1 = land, 0 = sea, equirectangular
  depth: null,                                 // metres of water over each sea pixel today (255 = deep); loaded later
  surface: null, surface_version: 0,           // what is drawn: SEA, LAND, DRY_SEA_FLOOR or ICE for every pixel
  line_xyz: null, line_first: null,            // coast + border polylines as unit vectors
  raster_canvas: null, raster_ctx: null, raster_image: null,
  raster_view: '', raster_quality: 0,           // what the raster currently holds, so an unchanged view is not recomputed
  shade_table: null,                           // [surface][brightness] -> packed pixel
};

// Surface colours, as [r, g, b]. Index = kind of surface + 4 * on_grid_line.
var SEA = 0, LAND = 1, DRY_SEA_FLOOR = 2, ICE = 3;
var GLOBE_SURFACE = [
  [18, 38, 58],     // sea
  [58, 72, 84],     // land
  [104, 100, 78],   // sea floor that was dry land when the sea was lower
  [176, 198, 216],  // ice sheet
  [30, 52, 74],     // the same four, on a grid line
  [70, 84, 96],
  [116, 112, 90],
  [190, 210, 226],
];
var GLOBE_SHADE_STEPS = 32;

function globe_init(canvas, world) {
  Globe.canvas = canvas;
  Globe.ctx = canvas.getContext('2d');
  Globe.raster_canvas = document.createElement('canvas');
  Globe.raster_ctx = Globe.raster_canvas.getContext('2d');

  // ---- land bitmap: run lengths (sea, land, sea, ...) packed as varints in base64
  var w = world.mask_width, h = world.mask_height;
  var land = new Uint8Array(w * h);
  var bytes = bytes_from_base64(world.mask_runs);
  var at = 0, value = 0, i = 0;
  while (i < bytes.length) {
    var run = 0, shift = 0, byte;
    do { byte = bytes[i++]; run |= (byte & 127) << shift; shift += 7; } while (byte & 128);
    if (value) land.fill(1, at, at + run);
    at += run; value ^= 1;
  }
  Globe.land = land; Globe.land_w = w; Globe.land_h = h;
  Globe.surface = land.slice();

  // ---- polylines: [n, lon0, lat0, dlon, dlat, ...] in hundredths of a degree
  var flat = world.lines, firsts = [], xyz = [], p = 0;
  while (p < flat.length) {
    var n = flat[p++], lon = 0, lat = 0;
    firsts.push(xyz.length / 3);
    for (var k = 0; k < n; k++) {
      lon += flat[p++]; lat += flat[p++];
      var la = lat * 0.01 * RAD, lo = lon * 0.01 * RAD;
      xyz.push(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la));
    }
  }
  firsts.push(xyz.length / 3);
  Globe.line_xyz = new Float32Array(xyz);
  Globe.line_first = new Int32Array(firsts);

  // ---- brightness table: the disc is darker toward its rim, which reads as a sphere
  Globe.shade_table = [];
  for (var surface = 0; surface < GLOBE_SURFACE.length; surface++) {
    var row = new Uint32Array(GLOBE_SHADE_STEPS);
    for (var step = 0; step < GLOBE_SHADE_STEPS; step++) {
      var light = 0.62 + 0.38 * (step / (GLOBE_SHADE_STEPS - 1));
      var c = GLOBE_SURFACE[surface];
      row[step] = (255 << 24) | ((c[2] * light) << 16) | ((c[1] * light) << 8) | (c[0] * light);
    }
    Globe.shade_table.push(row);
  }
}

function globe_resize() {
  var box = Globe.canvas.getBoundingClientRect();
  Globe.dpr = Math.min(window.devicePixelRatio || 1, 2);
  Globe.width = Math.max(50, box.width);
  Globe.height = Math.max(50, box.height);
  Globe.canvas.width = Math.round(Globe.width * Globe.dpr);
  Globe.canvas.height = Math.round(Globe.height * Globe.dpr);
}

function globe_set_view(lon, lat, zoom) {
  Globe.lon = ((lon + 540) % 360) - 180;
  Globe.lat = Math.max(-89, Math.min(89, lat));
  Globe.zoom = Math.max(0.7, Math.min(14, zoom));
  var lo = Globe.lon * RAD, la = Globe.lat * RAD;
  Globe.east  = [-Math.sin(lo), Math.cos(lo), 0];
  Globe.north = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
  Globe.out   = [ Math.cos(la) * Math.cos(lo),  Math.cos(la) * Math.sin(lo), Math.sin(la)];
  Globe.cx = Globe.width / 2;
  Globe.cy = Globe.height / 2;
  Globe.radius = Math.min(Globe.width, Globe.height) * 0.46 * Globe.zoom;
}

function unit_vector(lon, lat) {
  var lo = lon * RAD, la = lat * RAD;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

// Great-circle distance between two unit vectors, in km.
function distance_km(ax, ay, az, bx, by, bz) {
  var dot = ax * bx + ay * by + az * bz;
  return Math.acos(Math.max(-1, Math.min(1, dot))) * EARTH_RADIUS_KM;
}

// The point on the sphere under a screen position, or null if it misses the disc.
function globe_unproject(sx, sy) {
  var x = (sx - Globe.cx) / Globe.radius, y = -(sy - Globe.cy) / Globe.radius;
  var rr = x * x + y * y;
  if (rr >= 1) return null;
  var z = Math.sqrt(1 - rr), e = Globe.east, n = Globe.north, o = Globe.out;
  var vx = x * e[0] + y * n[0] + z * o[0], vy = x * e[1] + y * n[1] + z * o[1], vz = x * e[2] + y * n[2] + z * o[2];
  return { lon: Math.atan2(vy, vx) * DEG, lat: Math.asin(vz) * DEG };
}

// ---------------------------------------------------------------- the sphere itself

function globe_draw_sphere(quality) {
  var R = Globe.radius, cx = Globe.cx, cy = Globe.cy;
  var x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(Globe.width, Math.ceil(cx + R));
  var y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(Globe.height, Math.ceil(cy + R));
  var w = Math.max(1, Math.round((x1 - x0) * quality)), h = Math.max(1, Math.round((y1 - y0) * quality));

  // The per-pixel pass below is the expensive part of a frame. When only the dots changed
  // (a new time window, new colours) the surface is the same picture as last time: reuse it.
  var view = [Globe.lon, Globe.lat, Globe.zoom, Globe.width, Globe.height, Globe.surface_version].join(' ');
  var reuse = view === Globe.raster_view && Globe.raster_quality >= quality;
  if (!reuse) globe_raster(x0, y0, x1, y1, w, h);
  if (!reuse) { Globe.raster_view = view; Globe.raster_quality = quality; }

  var ctx = Globe.ctx;
  ctx.setTransform(Globe.dpr, 0, 0, Globe.dpr, 0, 0);
  ctx.clearRect(0, 0, Globe.width, Globe.height);

  // a faint halo, so the disc sits in space rather than on a flat page
  var halo = ctx.createRadialGradient(cx, cy, R * 0.98, cx, cy, R * 1.09);
  halo.addColorStop(0, 'rgba(120,170,220,0.22)');
  halo.addColorStop(1, 'rgba(120,170,220,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(cx, cy, R * 1.09, 0, 2 * Math.PI); ctx.fill();

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(Globe.raster_canvas, x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = 'rgba(140,180,220,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
}

// The surface at another time: lower the sea by `drop` metres, then lay an ice sheet over it.
// ice_runs is a run-length list (blank, ice, blank, ...) packed as varints, or null for no ice.
function globe_surface_build(drop, ice_runs) {
  var land = Globe.land, depth = Globe.depth, surface = Globe.surface, n = land.length, i;
  if (depth && drop > 0) {
    for (i = 0; i < n; i++) surface[i] = land[i] ? LAND : (depth[i] <= drop ? DRY_SEA_FLOOR : SEA);
  } else {
    surface.set(land);
  }
  if (ice_runs) {
    var at = 0, is_ice = false;
    i = 0;
    while (i < ice_runs.length) {
      var run = 0, shift = 0, byte;
      do { byte = ice_runs[i++]; run |= (byte & 127) << shift; shift += 7; } while (byte & 128);
      if (is_ice) surface.fill(ICE, at, at + run);
      at += run; is_ice = !is_ice;
    }
  }
  Globe.surface_version++;
}

// Colour every pixel of the disc: find the point of the Earth under it, look up land or sea.
function globe_raster(x0, y0, x1, y1, w, h) {
  var R = Globe.radius, cx = Globe.cx, cy = Globe.cy;
  if (Globe.raster_canvas.width !== w || Globe.raster_canvas.height !== h) {
    Globe.raster_canvas.width = w; Globe.raster_canvas.height = h;
    Globe.raster_image = Globe.raster_ctx.createImageData(w, h);
  }
  var pixels = new Uint32Array(Globe.raster_image.data.buffer);
  var step_x = (x1 - x0) / w, step_y = (y1 - y0) / h;

  var e = Globe.east, n = Globe.north, o = Globe.out;
  var ex = e[0], ey = e[1], nx = n[0], ny = n[1], nz = n[2], ox = o[0], oy = o[1], oz = o[2];
  var land = Globe.surface, LW = Globe.land_w, LH = Globe.land_h;
  var lon_scale = LW / (2 * Math.PI), lat_scale = LH / Math.PI, half_pi = Math.PI / 2;
  var table = Globe.shade_table;
  var grid_half_width = 0.55 * DEG / R;            // grid lines about one pixel wide, in degrees
  var grid_spacing = Globe.zoom > 3.5 ? 10 : 30, grid_half = grid_spacing / 2;
  var top_shade = GLOBE_SHADE_STEPS - 1;

  var i = 0;
  for (var py = 0; py < h; py++) {
    var y = -((y0 + (py + 0.5) * step_y) - cy) / R, yy = y * y;
    for (var px = 0; px < w; px++) {
      var x = ((x0 + (px + 0.5) * step_x) - cx) / R;
      var rr = x * x + yy;
      if (rr >= 1) { pixels[i++] = 0; continue; }
      var z = Math.sqrt(1 - rr);
      var vx = x * ex + y * nx + z * ox;
      var vy = x * ey + y * ny + z * oy;
      var vz =          y * nz + z * oz;
      var lat = Math.asin(vz), lon = Math.atan2(vy, vx);
      var u = ((lon + Math.PI) * lon_scale) | 0; if (u >= LW) u = LW - 1;
      var v = ((half_pi - lat) * lat_scale) | 0; if (v >= LH) v = LH - 1;
      var surface = land[v * LW + u];

      var lat_deg = lat * DEG, lon_deg = lon * DEG;
      var d_lat = Math.abs((lat_deg + 90 + grid_half) % grid_spacing - grid_half);
      var d_lon = Math.abs((lon_deg + 180 + grid_half) % grid_spacing - grid_half) * Math.sqrt(1 - vz * vz);
      if ((d_lat < grid_half_width || d_lon < grid_half_width) && lat_deg > -85 && lat_deg < 85) surface += 4;

      pixels[i++] = table[surface][(z * top_shade) | 0];
    }
  }
  Globe.raster_ctx.putImageData(Globe.raster_image, 0, 0);
}

function globe_draw_lines() {
  var ctx = Globe.ctx, xyz = Globe.line_xyz, first = Globe.line_first;
  var e = Globe.east, n = Globe.north, o = Globe.out, R = Globe.radius, cx = Globe.cx, cy = Globe.cy;
  var W = Globe.width, H = Globe.height;
  ctx.beginPath();
  for (var line = 0; line + 1 < first.length; line++) {
    var pen_down = false;
    for (var k = first[line]; k < first[line + 1]; k++) {
      var x = xyz[k * 3], y = xyz[k * 3 + 1], z = xyz[k * 3 + 2];
      var depth = x * o[0] + y * o[1] + z * o[2];
      if (depth <= 0.02) { pen_down = false; continue; }          // behind the horizon
      var sx = cx + R * (x * e[0] + y * e[1]);
      var sy = cy - R * (x * n[0] + y * n[1] + z * n[2]);
      if (sx < -50 || sx > W + 50 || sy < -50 || sy > H + 50) { pen_down = false; continue; }
      if (pen_down) ctx.lineTo(sx, sy); else { ctx.moveTo(sx, sy); pen_down = true; }
    }
  }
  ctx.strokeStyle = 'rgba(196,214,230,0.30)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
}

// ---------------------------------------------------------------- points
//
// ux/uy/uz: unit vectors of the points.   shown[i]: draw it or not.
// bucket[i]: index into `styles`, each { color, radius, ring }.
// Fills screen_x / screen_y (NaN when not drawn) so picking can reuse the projection.

function globe_draw_points(count, ux, uy, uz, shown, bucket, styles, screen_x, screen_y) {
  var ctx = Globe.ctx;
  var e = Globe.east, n = Globe.north, o = Globe.out, R = Globe.radius, cx = Globe.cx, cy = Globe.cy;
  var W = Globe.width, H = Globe.height;
  var size = Math.max(1.1, Math.min(3, 0.9 + 0.5 * Math.sqrt(Globe.zoom) * Math.min(W, H) / 600));

  for (var i = 0; i < count; i++) {
    screen_x[i] = NaN;
    if (!shown[i]) continue;
    var depth = ux[i] * o[0] + uy[i] * o[1] + uz[i] * o[2];
    if (depth <= 0.03) continue;
    var sx = cx + R * (ux[i] * e[0] + uy[i] * e[1]);
    var sy = cy - R * (ux[i] * n[0] + uy[i] * n[1] + uz[i] * n[2]);
    if (sx < -5 || sx > W + 5 || sy < -5 || sy > H + 5) continue;
    screen_x[i] = sx; screen_y[i] = sy;
  }

  // one path per style: thousands of dots, a handful of fills
  for (var b = 0; b < styles.length; b++) {
    var style = styles[b], r = size * style.radius;
    ctx.beginPath();
    var any = false;
    for (i = 0; i < count; i++) {
      if (bucket[i] !== b || screen_x[i] !== screen_x[i]) continue;
      ctx.moveTo(screen_x[i] + r, screen_y[i]);
      ctx.arc(screen_x[i], screen_y[i], r, 0, 6.2832);
      any = true;
    }
    if (!any) continue;
    // a dark rim separates neighbouring dots; drawn first so the fill covers its inner half,
    // and skipped when dots are so small the rim would be most of the dot
    if (style.ring && r >= 1.7) { ctx.strokeStyle = style.ring; ctx.lineWidth = 1.2; ctx.stroke(); }
    ctx.fillStyle = style.color;
    ctx.fill();
  }
  return size;
}

function globe_project(x, y, z) {
  var e = Globe.east, n = Globe.north, o = Globe.out;
  return {
    x: Globe.cx + Globe.radius * (x * e[0] + y * e[1]),
    y: Globe.cy - Globe.radius * (x * n[0] + y * n[1] + z * n[2]),
    visible: x * o[0] + y * o[1] + z * o[2] > 0.03,
  };
}

// A circle on the sphere: every point at a fixed great-circle distance from a centre.
function globe_draw_circle(center_lon, center_lat, radius_km, stroke) {
  var ctx = Globe.ctx;
  var c = unit_vector(center_lon, center_lat);
  var a = unit_vector(center_lon + 90, 0);                       // any vector perpendicular to c...
  var b = [c[1] * a[2] - c[2] * a[1], c[2] * a[0] - c[0] * a[2], c[0] * a[1] - c[1] * a[0]];
  var a2 = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
  var angle = Math.min(Math.PI, radius_km / EARTH_RADIUS_KM), ca = Math.cos(angle), sa = Math.sin(angle);
  ctx.beginPath();
  var pen_down = false;
  for (var k = 0; k <= 120; k++) {
    var t = k / 120 * 2 * Math.PI, ct = Math.cos(t), st = Math.sin(t);
    var p = globe_project(ca * c[0] + sa * (ct * a2[0] + st * b[0]),
                          ca * c[1] + sa * (ct * a2[1] + st * b[1]),
                          ca * c[2] + sa * (ct * a2[2] + st * b[2]));
    if (!p.visible) { pen_down = false; continue; }
    if (pen_down) ctx.lineTo(p.x, p.y); else { ctx.moveTo(p.x, p.y); pen_down = true; }
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}

// Nearest drawn point to a screen position, within `reach` pixels. -1 if none.
function globe_pick(count, screen_x, screen_y, sx, sy, reach) {
  var best = -1, best_d = reach * reach;
  for (var i = 0; i < count; i++) {
    var x = screen_x[i];
    if (x !== x) continue;
    var dx = x - sx, dy = screen_y[i] - sy, d = dx * dx + dy * dy;
    if (d < best_d) { best_d = d; best = i; }
  }
  return best;
}
