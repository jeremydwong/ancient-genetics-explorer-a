// Check the browser statistics against the numpy reference on the real files.
// usage: node test_genetics.js [data folder]
const fs = require('fs'); const path = require('path');
const G = require(path.join(__dirname, '..', 'js', 'genetics.js'));
const D = path.join(process.argv[2] || path.join(__dirname, '..', 'data'), '/');
const panel = JSON.parse(fs.readFileSync(D + 'panel.json'));
const block_deep = new Uint16Array(panel.deep_snps); let k = 0;
panel.block_sizes.forEach((size, b) => { for (let i = 0; i < size; i++) block_deep[k++] = b; });
const block_light = new Uint16Array(panel.light_snps);
for (let s = 0; s < panel.light_snps; s++) block_light[s] = block_deep[s * panel.light_step];
const B = panel.block_sizes.length;
function ref(key, step) { const j = JSON.parse(fs.readFileSync(D + 'ref/' + key + '.json')); return G.counts_from_bytes(G.bytes_from_base64(j.count), G.bytes_from_base64(j.total), step); }
function show(name, r) { console.log(name, r.value.toFixed(5), 'Z', r.z.toFixed(1), 'n', r.snps); }
show('f4(chimp,neanderthal;yoruba,french)', G.stat_f4(ref('chimp',1), ref('neanderthal',1), ref('yoruba',1), ref('french',1), block_deep, B));
show('f4(mbuti,yamnaya;britain_n,britain_beaker)', G.stat_f4(ref('mbuti',1), ref('yamnaya',1), ref('britain_n',1), ref('britain_beaker',1), block_deep, B));
show('f3(french;anatolia_n,yamnaya)', G.stat_f3(ref('french',1), ref('anatolia_n',1), ref('yamnaya',1), block_deep, B));
show('fst(whg,iran_n)', G.stat_fst(ref('whg',1), ref('iran_n',1), block_deep, B));
show('fst(french,han)', G.stat_fst(ref('french',1), ref('han',1), block_deep, B));
show('LIGHT f4(mbuti,yamnaya;britain_n,britain_beaker)', G.stat_f4(ref('mbuti',6), ref('yamnaya',6), ref('britain_n',6), ref('britain_beaker',6), block_light, B));
// sweep on a pack
const pack = JSON.parse(fs.readFileSync(D + 'geno/' + panel.packs[10]));
const samples = JSON.parse(fs.readFileSync(D + 'samples_1.json'));
const prep = G.sweep_prepare_f4(ref('anatolia_n',6), ref('yamnaya',6), ref('mbuti',6));
const num = new Float64Array(B), den = new Float64Array(B);
let t0 = Date.now();
for (const [row, text] of pack.slice(0, 8)) { const r = G.sweep_person(prep, G.bytes_from_base64(text), block_light, B, num, den); console.log(samples.rows[row][0], samples.rows[row][1], r.value.toFixed(4), 'se', r.se.toFixed(4)); }
console.log('ms per person', (Date.now() - t0) / 8);
