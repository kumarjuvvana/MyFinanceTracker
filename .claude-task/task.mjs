import fs from 'node:fs';
const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
const clip = (s, n = 420) => (s.length > n ? s.slice(0, n) + '…' : s);
function find(label, re, max = 200) {
  console.log(`\n=== ${label} (${re}) ===`);
  let c = 0;
  css.forEach((l, i) => { if (c < max && re.test(l)) { console.log(`${i + 1}: ${clip(l)}`); c++; } });
  console.log(`-- ${c} shown`);
}
find('rider-fleet', /rider-fleet/, 220);
find('pagination', /database-pagination|vehicle-profile-pagination/, 60);
find('toolbar base', /^\.toolbar|\.filter-toolbar|\.search-wrap/, 40);
find('fleet misc', /fleet-connection-bar|fleet-technical|vehicle-profile-/, 60);
