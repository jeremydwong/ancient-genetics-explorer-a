// Turn Natural Earth (world-atlas) into two plain files:
//   land polygons as GeoJSON (for the Python rasterizer) and
//   coast + border polylines, quantized and delta-encoded, for the browser.
const fs = require('fs');
const topojson = require('topojson-client');
const world = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json'));
const land = topojson.feature(world, world.objects.land);
fs.writeFileSync('../build/land.geojson', JSON.stringify(land));

const mesh = topojson.mesh(world, world.objects.countries);   // every arc once
const lines = [];      // flat: [point_count, lon0, lat0, dlon, dlat, ...] in 1/100 degree
let point_total = 0;
for (const line of mesh.coordinates) {
  const q = [];
  let last_x = null, last_y = null;
  for (const [lon, lat] of line) {
    const x = Math.round(lon * 100), y = Math.round(lat * 100);
    if (x === last_x && y === last_y) continue;
    q.push([x, y]); last_x = x; last_y = y;
  }
  if (q.length < 2) continue;
  lines.push(q.length, q[0][0], q[0][1]);
  for (let i = 1; i < q.length; i++) lines.push(q[i][0] - q[i-1][0], q[i][1] - q[i-1][1]);
  point_total += q.length;
}
fs.writeFileSync('../build/world_lines.json', JSON.stringify(lines));
console.log('lines', mesh.coordinates.length, 'points', point_total, 'bytes', JSON.stringify(lines).length);
