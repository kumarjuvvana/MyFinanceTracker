import fs from 'node:fs';
const app = fs.readFileSync('src/App.tsx', 'utf8').split('\n');
const css = fs.readFileSync('src/styles.css', 'utf8').split('\n');
const clip = (s, n = 1100) => (s.length > n ? s.slice(0, n) + '…' : s);
function range(lines, label, a, b, n) {
  console.log(`\n=== ${label} lines ${a}-${b} ===`);
  for (let i = a - 1; i < Math.min(b, lines.length); i++) console.log(`${i + 1}: ${clip(lines[i], n)}`);
}
function find(lines, label, re, max = 60, n = 400) {
  console.log(`\n=== ${label} (${re}) ===`);
  let c = 0;
  lines.forEach((l, i) => { if (c < max && re.test(l)) { console.log(`${i + 1}: ${clip(l, n)}`); c++; } });
}
range(app, 'APP credentials render tail', 18934, 18975, 1500);
range(app, 'APP reminder page header and toolbar', 4751, 4790, 1200);
find(css, 'CSS table-card|mobile-card-table|document-subnav|document-table|compact-filter-toolbar', /table-card|mobile-card-table|document-subnav|document-table|compact-filter-toolbar|\.data-table\{/, 40, 350);
find(css, 'CSS credential (rest)', /credential/, 40, 300);
